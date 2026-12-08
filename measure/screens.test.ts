import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { firstShown } from "@domain/first-shown";
import type { Page } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { jobs, readRepoFile, withoutComments } from "../tooling/workflows";
import { appWords } from "./app-words";
import { READY_TIMEOUT_MS } from "./collect";
import type { Width } from "./result";
import type { RunFile } from "./run";
import { COUNTER_URL, readRunEnv } from "./run-env";
import { PREFIX } from "./scale/ids";
import { shape } from "./scale/shape";
import {
  CONTENT,
  deadlineFor,
  delayOf,
  ESTIMATE_MS,
  estimateMs,
  kindsOf,
  loadsDeadline,
  loadsDeadlineFor,
  loadsEstimate,
  OTHER_SCREENS,
  outOfTime,
  PASSES,
  PAY_SCREENS,
  pressedAt,
  pressesIn,
  runEstimate,
  SCREENS,
  SYNC_SCREEN,
  samplesOf,
  shapeTargets,
  shiftCardName,
} from "./screens";
import { WORDS } from "./words";
import {
  WRITE_OVERRUN_MS,
  WRITES,
  writesEstimateMs,
  writeTimeoutMs,
} from "./writes";

const WIDTHS: readonly Width[] = ["phone", "tablet", "desktop"];
const MINUTE = 60_000;

/**
 * What measure.yml gives the run, read as GitHub reads it: each part's job
 * (./part.ts, the matrix's `part`) with its timeout and its budget for
 * measuring, the samples it asks for, and the samples a run by hand
 * starts with. `timeout` and `budget` are the screens' job's.
 */
const WORKFLOW = (() => {
  const text = withoutComments(readRepoFile(".github/workflows/measure.yml"));
  const job = jobs(text).find((one) => one.key === "measure")?.body ?? "";
  const number = (from: string, pattern: RegExp) =>
    Number(pattern.exec(from)?.[1] ?? Number.NaN);
  /** One part's lines of the matrix's `include`. */
  const part = (name: string) => {
    const block =
      new RegExp(`^ {10}- part: ${name}\\n((?: {12}.+\\n)+)`, "m").exec(
        job,
      )?.[1] ?? "";
    return {
      timeout: number(block, /^ {12}timeout: (\d+)$/m),
      budget: number(block, /^ {12}budget: "(\d+)"$/m),
    };
  };
  const screens = part("screens");
  return {
    timeout: screens.timeout,
    budget: screens.budget,
    clock: part("clock"),
    // The job takes both from its part's line of the matrix.
    fromMatrix:
      /^ {4}timeout-minutes: \$\{\{ matrix\.timeout \}\}$/m.test(job) &&
      /^ {6}MEASURE_BUDGET_MINUTES: \$\{\{ matrix\.budget \}\}$/m.test(job) &&
      /^ {6}MEASURE_PART: \$\{\{ matrix\.part \}\}$/m.test(job) &&
      /^ {8}part: \[screens, clock\]$/m.test(job),
    samples: number(
      job,
      /^ {6}MEASURE_SAMPLES: \$\{\{ inputs\.samples \|\| '(\d+)' \}\}$/m,
    ),
    samplesByHand: number(
      text,
      /^ {6}samples:\n(?: {8}.*\n)*? {8}default: "(\d+)"$/m,
    ),
  };
})();

/** A run as setup writes it, for the paths. */
const RUN: RunFile = {
  run: "r",
  people: 300,
  months: 13,
  anchor: "2026-11-17T09:20:00.000Z",
  business: "5ca1e300-0000-4000-b000-000000000300",
  thisMonth: "2026-11",
  lastMonth: "2026-10",
  twoAgo: "2026-09",
  viewers: {
    owner: { id: "5ca1e300-0000-4000-a000-000000000001", email: "a@b.invalid" },
    scheduler: {
      id: "5ca1e300-0000-4000-a000-000000000002",
      email: "a@b.invalid",
    },
    lead: { id: "5ca1e300-0000-4000-a000-000000000006", email: "a@b.invalid" },
    worker: {
      id: "5ca1e300-0000-4000-a000-000000000100",
      email: "a@b.invalid",
    },
    accountant: {
      id: "5ca1e300-0000-4000-a000-000000900001",
      email: "a@b.invalid",
    },
    admin: { id: "5ca1e300-0000-4000-a000-000000900002", email: "a@b.invalid" },
  },
  targets: {
    teamConversation: "0b1f4c2e-7a51-4d8e-9a3b-2f6c1d9e8a70",
    procedureDocument: "5ca1e300-000c-4000-8000-000000000001",
    bigDepartment: {
      id: "5ca1e300-0008-4000-8000-000000000001",
      name: "מחלקה 01",
    },
    bigShift: { name: "בוקר 01", day: "2026-11-22", needed: 50 },
    nextWeek: "2026-11-22",
    person: "5ca1e300-0000-4000-a000-000000000100",
  },
};

describe("the screens", () => {
  it("are the plan's: /clock/pay first, then 2 to 20, the swaps once, the other viewers' /me last", () => {
    const keys = SCREENS.map((spec) => spec.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.slice(0, 3)).toEqual(["pay.this", "pay.last", "pay.owner"]);
    for (const key of [
      "build",
      "home.owner",
      "home.scheduler",
      "home.lead",
      "home.worker",
      "home.accountant",
      "chat.list",
      "chat.team.worker",
      "chat.team.scheduler",
      "team",
      "team.rest",
      "team.person",
      "console.business",
      "documents.send",
      "clock",
      "clock.team",
      "clock.team.rest",
      "clock.person",
      "schedule",
      "notifications",
      "departments",
      "me",
      "documents.procedure",
      "chat.info",
      "activity",
      "roles",
      "access",
      "availability",
      "lists.send",
      "console.home",
      "swaps",
      "insights",
    ]) {
      expect(keys, key).toContain(key);
    }
    expect(keys.slice(-4)).toEqual([
      "me.owner",
      "me.scheduler",
      "me.lead",
      "me.accountant",
    ]);
    // pay.measure.ts takes the pay screens, screens.measure.ts the rest.
    expect([...PAY_SCREENS, ...OTHER_SCREENS]).toHaveLength(SCREENS.length);
    expect(PAY_SCREENS.every((spec) => spec.key.startsWith("pay."))).toBe(true);
  });

  it("each has its name in the report's words, and so has each press", () => {
    for (const spec of SCREENS) {
      expect(WORDS.he.screens, spec.key).toHaveProperty(spec.key);
      expect(WORDS.en.screens, spec.key).toHaveProperty(spec.key);
      expect(WORDS.he.viewers, spec.viewer).toHaveProperty(spec.viewer);
      if (spec.interaction) {
        expect(WORDS.he.interactions, spec.key).toHaveProperty(
          spec.interaction.name,
        );
      }
    }
  });

  it("opens each as its viewer, at a path of the app, and makes each press from the run and the app's words", () => {
    const words = appWords();
    for (const spec of SCREENS) {
      expect(RUN.viewers, spec.key).toHaveProperty(spec.viewer);
      expect(spec.path(RUN), spec.key).toMatch(/^\//);
      for (const width of spec.widths) {
        const ready = spec.ready(width);
        expect(ready.selector.length, spec.key).toBeGreaterThan(0);
        if (spec.interaction && pressedAt(spec, width)) {
          const made = spec.interaction.make({ run: RUN, words, width });
          expect(made.shown.selector.length, spec.key).toBeGreaterThan(0);
          expect(typeof made.press, spec.key).toBe("function");
        }
      }
    }
    // A list that grows with the team is waited for by its last row, with
    // the seed's own ids where the rows carry them.
    const ready = (key: string, width: Width = "desktop") =>
      SCREENS.find((spec) => spec.key === key)?.ready(width).selector;
    expect(ready("team")).toBe(`a[href^="/team/${PREFIX}"]`);
    // The team again, as its press waits for it: never the press itself,
    // which a team of 30 has none of.
    expect(ready("team.rest", "phone")).toBe(`a[href^="/team/${PREFIX}"]`);
    expect(ready("console.business")).toBe(
      `a[href^="/admin/businesses/scale-test/people/${PREFIX}"]`,
    );
    expect(ready("build")).toBe("button[data-shift-card]");
    expect(ready("clock.team")).toBe("[data-confirm-target]");
    // The press that draws every entry waiting, once React mounted it.
    expect(ready("clock.team.rest", "phone")).toBe("[data-confirm-more]");
    expect(ready("pay.this", "phone")).toBe(`a[href^="/clock/pay/${PREFIX}"]`);
    // The tablet's is the same list's rows (fix F3), the column beside it
    // left out.
    expect(ready("pay.this", "tablet")).toBe(
      `a[href^="/clock/pay/${PREFIX}"]:not(section a)`,
    );
    expect(ready("pay.this", "desktop")).toBe("table tbody tr");
    expect(ready("home.worker")).toBe(CONTENT);
    expect(CONTENT).toBe("main :is(header h1, section, li, tr)");
  });

  it("waits for CONTENT, which no loading skeleton draws: no header, section, row or table row", () => {
    const root = join(__dirname, "..");
    const read = (file: string) => readFileSync(join(root, file), "utf8");
    const loadings = (
      readdirSync(join(root, "app"), { recursive: true }) as string[]
    )
      .filter((file) => basename(file) === "loading.tsx")
      .map((file) => join("app", file));
    expect(loadings.length).toBeGreaterThan(10);
    const skeletons = [
      "packages/ui/skeleton.tsx",
      "app/(app)/chat/chat-skeletons.tsx",
    ];
    // What a skeleton draws itself, and the components that draw one of them.
    const DRAWS =
      /<(header|section|li|tr|ul|ol|table|Page(Header|Section)|List(Row|Group)|PersonList|DataTable)[\s>/]/;
    for (const file of [...loadings, ...skeletons]) {
      expect(read(file), file).not.toMatch(DRAWS);
    }
    // A route's loading.tsx draws those skeletons, or is another route's.
    for (const file of loadings) {
      for (const [, from] of read(file).matchAll(/from\s+"([^"]+)"/g)) {
        expect(from, file).toMatch(
          /^(@ui\/skeleton|\.\/wording|(\.\.\/)+(chat-skeletons|loading|wording))$/,
        );
      }
    }
    // And the skeletons take nothing else that could draw one.
    const taken = skeletons.flatMap((file) =>
      [...read(file).matchAll(/import\s*\{([^}]*)\}/g)].flatMap((m) =>
        (m[1] ?? "")
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      ),
    );
    for (const name of taken) {
      expect(name).toMatch(
        /^(cn|PageBody|pageGlowClass|ImmersiveScreen|SkeletonBones|baseWording|translator)$/,
      );
    }
  });

  it("waits for a screen's own page, never for what a layout draws beside it in the same main", () => {
    const root = join(__dirname, "..");
    const read = (file: string) =>
      readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");
    // The layouts of the app (not of /design, which is never measured) that
    // draw their pages' `main` (PageBody) themselves, with something of
    // their own in it, streamed apart from the page under it.
    const layouts = (
      readdirSync(join(root, "app"), { recursive: true }) as string[]
    )
      .filter((file) => basename(file) === "layout.tsx")
      .map((file) => `app/${file.replace(/\\/g, "/")}`)
      .filter(
        (file) =>
          !file.startsWith("app/design/") &&
          /<(PageBody|main)[\s>]/.test(read(file)),
      );
    const talk = "app/(app)/chat/(talk)/layout.tsx";
    expect(layouts).toEqual([talk]);
    // The chat's: the list of chats beside every chat screen, which carries
    // `data-chat-list` and whose notice draws rows (`li`) of its own.
    expect(read(talk)).toMatch(/<InboxPane \/>\s*\{children\}/);
    expect(read("app/(app)/chat/inbox-pane.tsx")).toContain(
      'data-chat-list=""',
    );
    expect(read("app/(app)/chat/chat-notice.tsx")).toContain("<li ");
    // Only the conversation draws a log.
    const logs = ["app", "packages/ui"].flatMap((dir) =>
      (readdirSync(join(root, dir), { recursive: true }) as string[])
        .map((file) => `${dir}/${file.replace(/\\/g, "/")}`)
        .filter(
          (file) =>
            file.endsWith(".tsx") &&
            !file.startsWith("app/design/") &&
            read(file).includes('role="log"'),
        ),
    );
    expect(logs).toEqual(["app/(app)/chat/conversation-screen.tsx"]);
    // So every screen under it but the list itself (/chat, which is the
    // list) waits in the conversation's log or outside the list.
    const under = SCREENS.filter((spec) =>
      /^\/chat\/(?!documents(\/|\?|$))/.test(spec.path(RUN)),
    );
    expect(under.map((spec) => spec.key)).toEqual([
      "chat.team.worker",
      "chat.team.scheduler",
      "chat.info",
    ]);
    for (const spec of under) {
      for (const width of spec.widths) {
        const { selector } = spec.ready(width);
        expect(
          selector.startsWith('[role="log"] ') ||
            /:not\(\[data-chat-list\] [a-z]+\)$/.test(selector),
          `${spec.key} at ${width}: ${selector}`,
        ).toBe(true);
      }
    }
    expect(
      SCREENS.find((spec) => spec.key === "chat.info")?.ready("tablet")
        .selector,
    ).toBe("main li:not([data-chat-list] li)");
  });

  it("waits for CONTENT on the procedure's page and the activity log, whose rows are no list's rows where they show", () => {
    const root = join(__dirname, "..");
    const read = (file: string) =>
      readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n");
    const spec = (key: string) => {
      const one = SCREENS.find((s) => s.key === key);
      if (!one) throw new Error(key);
      return one;
    };
    // A row of ListGroup that leads nowhere is a `div`, its group a `div`.
    const row = read("packages/ui/list-row.tsx");
    expect(row).toContain(
      "return <div className={cn(row, className)}>{content}</div>;",
    );
    expect(row).toMatch(
      /export function ListGroup\([^)]*\) \{\n\s*return \(\n\s*<div\n/,
    );
    expect(row).not.toMatch(/<(li|ul|ol)[\s>]/);
    // The procedure's page: its recipients such rows, and no list anywhere
    // on it (its frame, documents/layout.tsx, draws nothing around it).
    const document = read("app/(app)/chat/documents/[id]/document-screen.tsx");
    const recipients = document.slice(document.indexOf("function Recipients("));
    expect(recipients).toMatch(/<ListGroup>\n\s*\{document\.recipients\.map\(/);
    expect(recipients).toMatch(
      /<ListRow\n\s*key=\{recipient\.personId\}\n\s*leading=/,
    );
    expect(recipients).not.toMatch(/\b(href|onClick)=/);
    expect(document).not.toMatch(
      /<(li|ul|ol|AttachmentList|PersonList|DataTable)[\s>/]/,
    );
    expect(read("app/(app)/chat/documents/layout.tsx")).toMatch(
      /return children;\n\}/,
    );
    // The activity log: below 1280px a ListGroup's rows, its table hidden.
    const activity = read("app/(app)/manage/activity/activity-view.tsx");
    expect(activity).toContain(
      '<ListGroup className="md:max-w-2xl xl:hidden">',
    );
    expect(activity).toMatch(
      /<div className="hidden [^"]*xl:block">\n\s*<table/,
    );
    expect(activity).not.toMatch(/<(li|ul|ol|PersonList)[\s>/]/);
    for (const width of WIDTHS) {
      expect(spec("documents.procedure").ready(width).selector, width).toBe(
        CONTENT,
      );
      expect(spec("activity").ready(width).selector, width).toBe(CONTENT);
    }
    // And the page before, once the address is its own.
    expect(
      spec("activity").interaction?.make({
        run: RUN,
        words: appWords(),
        width: "phone",
      }).shown,
    ).toEqual({ at: "/manage/activity?before=", selector: CONTENT });
  });

  it("waits for the team group's read the list's press sends, as the group's own screens do", () => {
    // What opens the group sends its read: the list's press does.
    for (const spec of SCREENS) {
      if (!spec.interaction) continue;
      const made = spec.interaction.make({
        run: RUN,
        words: appWords(),
        width: "desktop",
      });
      const opensGroup =
        made.shown.at === `/chat/${RUN.targets.teamConversation}`;
      expect(spec.interaction.actions === "chatRead", spec.key).toBe(
        opensGroup,
      );
      if (opensGroup) expect(spec.opens, spec.key).toBe("chatRead");
    }
    expect(
      SCREENS.find((spec) => spec.key === "chat.list")?.interaction?.actions,
    ).toBe("chatRead");
    // measureScreen expects it only while the viewer is behind, as the
    // group's own load does, read before the first sample.
    const run = readFileSync(join(__dirname, "screen-run.ts"), "utf8");
    expect(run).toMatch(
      /const before = sql \? await chatReadNow\(sql, read\) : null;[\s\S]*?actions:\s*spec\.interaction\.actions === "chatRead" && before\?\.behind\s*\?\s*1\s*:\s*0,[\s\S]*?for \(const \[index, kind\] of kinds\.entries\(\)\)/,
    );
  });

  it("puts back what it writes when it opens: the team group's read mark, by the group's own screens", () => {
    for (const spec of SCREENS) {
      // A screen that sends the group's read is one whose mark is put back.
      if (spec.actions === "chatRead")
        expect(spec.opens, spec.key).toBe("chatRead");
      if (spec.opens === "chatRead") {
        expect(spec.path(RUN).startsWith("/chat"), spec.key).toBe(true);
      }
    }
    const opens = (key: string) =>
      SCREENS.find((spec) => spec.key === key)?.opens;
    expect(opens("chat.team.worker")).toBe("chatRead");
    // The list's press opens the group.
    expect(opens("chat.list")).toBe("chatRead");
    expect(opens("pay.this")).toBe("payrollView");
    expect(opens("access")).toBe("payrollView");
    expect(opens("documents.procedure")).toBe("nothing");
  });

  it("opens the document's form by the office's way in, where the people to choose from are", () => {
    // Without `?to=people` an owner, who may send to the business too, gets
    // that form, with nobody to choose: its ready element would never come.
    const spec = SCREENS.find((one) => one.key === "documents.send");
    expect(spec?.path(RUN)).toBe("/chat/documents/send?to=people");
    expect(spec?.ready("phone").selector).toBe(
      'input[type="radio"][name$="-person"]',
    );
  });

  it("presses a department's people on the phone alone: from the tablet up they are open from the load", () => {
    const spec = SCREENS.find((one) => one.key === "departments");
    if (!spec) throw new Error("departments");
    expect(pressedAt(spec, "phone")).toBe(true);
    expect(pressedAt(spec, "tablet")).toBe(false);
    expect(pressedAt(spec, "desktop")).toBe(false);
  });

  it("presses for every answer on the phone alone: the answers past the first 40, drawn from the copy in the page (the heavy pages, step 3)", async () => {
    const spec = SCREENS.find((one) => one.key === "availability");
    if (!spec?.interaction) throw new Error("availability");
    expect(spec.interaction.name).toBe("answers");
    expect(pressedAt(spec, "phone")).toBe(true);
    expect(pressedAt(spec, "tablet")).toBe(false);
    expect(pressedAt(spec, "desktop")).toBe(false);
    // Ready as before, at the page's own last row.
    expect(spec.ready("phone").selector).toBe(CONTENT);
    const made = spec.interaction.make({
      run: RUN,
      words: appWords(),
      width: "phone",
    });
    // Shown once more of the lists' rows are drawn than before the press.
    expect(made.shown).toEqual({
      selector: "main li[data-team-row]",
      more: true,
    });
    const pressed: string[] = [];
    const self = {
      filter: () => self,
      first: () => self,
      click: async () => {},
    };
    const page = {
      locator: (selector: string) => {
        pressed.push(selector);
        return self;
      },
    };
    await made.press(page as unknown as Page);
    expect(pressed).toEqual(['[data-team-more="sent"]']);
  });

  it("presses for every answer from 100 people: at 30 every answer is drawn, with nothing behind a press", () => {
    const spec = SCREENS.find((one) => one.key === "availability");
    if (!spec?.interaction) throw new Error("availability");
    expect(spec.interaction.from).toBe(100);
    expect(pressedAt(spec, "phone", 30)).toBe(false);
    for (const people of [100, 300, 600]) {
      expect(pressedAt(spec, "phone", people), String(people)).toBe(true);
      expect(pressedAt(spec, "tablet", people), String(people)).toBe(false);
    }
    // The estimate, which knows no size, counts it.
    expect(pressedAt(spec, "phone")).toBe(true);
    // Every other press is made at every size, but the team's everyone,
    // windowed the same way (the heavy pages, step 4).
    for (const other of SCREENS) {
      if (!["availability", "team.rest"].includes(other.key)) {
        expect(other.interaction?.from, other.key).toBeUndefined();
      }
    }
    // The run asks at its own size.
    const run = readFileSync(join(__dirname, "screen-run.ts"), "utf8");
    expect(run).toContain(
      "spec.interaction && pressedAt(spec, width, run.people)",
    );
    // Next week's answers in the shape, against the window of the page's
    // lists (40, team-answers.tsx's FIRST_SHOWN): none held back at 30,
    // some at 100.
    const held = (people: 30 | 100) => {
      const s = shape({
        people,
        depth: "history",
        months: 2,
        chat: "ci",
        anchor: new Date("2026-11-17T09:20:00Z"),
      });
      const next = s.scale.weeks.find((week) => week.kind === "next");
      const sent = s.scale.availability.filter((one) => one.week === next?.id);
      return firstShown(sent, false, 40).hidden;
    };
    expect(held(30)).toBe(0);
    expect(held(100)).toBeGreaterThan(0);
  });

  it("presses for everyone on the team on the phone alone, from 100 people: the members past the first 40, drawn from the copy in the page (the heavy pages, step 4)", async () => {
    const spec = SCREENS.find((one) => one.key === "team.rest");
    if (!spec?.interaction) throw new Error("team.rest");
    expect(spec.viewer).toBe("owner");
    expect(spec.widths).toEqual(["phone"]);
    expect(spec.path(RUN)).toBe("/team");
    expect(spec.interaction.name).toBe("teamRest");
    // Right after the team's own screen.
    const keys = SCREENS.map((one) => one.key);
    expect(keys.indexOf("team.rest")).toBe(keys.indexOf("team") + 1);
    expect(spec.interaction.from).toBe(100);
    expect(pressedAt(spec, "phone", 30)).toBe(false);
    for (const people of [100, 300, 600]) {
      expect(pressedAt(spec, "phone", people), String(people)).toBe(true);
      expect(pressedAt(spec, "tablet", people), String(people)).toBe(false);
      expect(pressedAt(spec, "desktop", people), String(people)).toBe(false);
    }
    // The estimate, which knows no size, counts it.
    expect(pressedAt(spec, "phone")).toBe(true);
    const made = spec.interaction.make({
      run: RUN,
      words: appWords(),
      width: "phone",
    });
    // Shown once more of the lists' rows are drawn than before the press.
    expect(made.shown).toEqual({
      selector: "main li[data-team-row]",
      more: true,
    });
    const pressed: string[] = [];
    const self = {
      filter: () => self,
      first: () => self,
      click: async () => {},
    };
    const page = {
      locator: (selector: string) => {
        pressed.push(selector);
        return self;
      },
    };
    await made.press(page as unknown as Page);
    expect(pressed).toEqual(['[data-team-more="members"]']);
    // The shape's active members, as `activeMembers` counts them (the staff
    // who haven't left, and the accountant), against the window of the
    // team's lists (40, team-people.tsx's FIRST_SHOWN): none held back at
    // 30, some at 100.
    const held = (people: 30 | 100) => {
      const s = shape({
        people,
        depth: "history",
        months: 2,
        chat: "ci",
        anchor: new Date("2026-11-17T09:20:00Z"),
      });
      const active = s.scale.people.filter(
        (one) =>
          (one.kind === "staff" && one.leftOn === null) ||
          one.kind === "accountant",
      );
      return firstShown(active, false, 40).hidden;
    };
    expect(held(30)).toBe(0);
    expect(held(100)).toBe(61);
  });

  it("opens the pay screen's last person on the tablet and the desktop, never on the phone, the tablet's by the row its ready element waits for (fix F3)", async () => {
    const words = appWords();
    for (const key of ["pay.this", "pay.last", "pay.owner"]) {
      const spec = SCREENS.find((one) => one.key === key);
      if (!spec?.interaction) throw new Error(key);
      expect(spec.interaction.name, key).toBe("payPerson");
      expect(pressedAt(spec, "phone"), key).toBe(false);
      expect(pressedAt(spec, "desktop"), key).toBe(true);
      expect(pressedAt(spec, "tablet"), key).toBe(
        spec.widths.includes("tablet"),
      );
    }
    const spec = SCREENS.find((one) => one.key === "pay.this");
    if (!spec?.interaction) throw new Error("pay.this");
    // A stand-in page that writes down what each press looked for.
    const steps: string[] = [];
    const locator = (selector: string): unknown => {
      const self = {
        filter: ({ visible }: { visible: boolean }) => {
          steps.push(`visible ${visible}`);
          return self;
        },
        first: () => {
          steps.push("first");
          return self;
        },
        last: () => {
          steps.push("last");
          return self;
        },
        locator: (inner: string) => {
          steps.push(`in ${inner}`);
          return self;
        },
        click: async () => {
          steps.push(`click ${selector}`);
        },
      };
      return self;
    };
    const page = { locator } as unknown as Page;
    const tablet = spec.interaction.make({ run: RUN, words, width: "tablet" });
    await tablet.press(page);
    expect(steps).toEqual([
      "visible true",
      "last",
      `click ${spec.ready("tablet").selector}`,
    ]);
    // The column beside the list: its title changes to the person pressed.
    expect(tablet.shown).toEqual({
      selector: "main section h2",
      changed: true,
    });
    steps.length = 0;
    const desktop = spec.interaction.make({
      run: RUN,
      words,
      width: "desktop",
    });
    await desktop.press(page);
    expect(steps).toEqual([
      "visible true",
      "last",
      "in button",
      "first",
      "click table tbody tr",
    ]);
    expect(desktop.shown).toEqual({ selector: '[role="dialog"] *' });
    // The pay screen's tablet draws one `section`, the column beside the
    // list, after it (pay-people.tsx): the hero, the card before payroll
    // and the header draw none, and the list is in no section, so its rows
    // are the tablet's ready element, the column's link to the chosen
    // person's page left out.
    const read = (file: string) =>
      readFileSync(join(__dirname, "..", "app/(app)/clock/pay", file), "utf8");
    const view = read("pay-view.tsx");
    const people = read("pay-people.tsx");
    expect(view).not.toMatch(/<(PageSection|section)[\s>]/);
    expect(people.match(/<PageSection[\s>]/g)?.length).toBe(1);
    expect(people).not.toMatch(/<section[\s>]/);
    const column = people.indexOf("<PageSection");
    expect(people.indexOf("<ListGroup")).toBeLessThan(column);
    // The rows, whatever draws them (`PayRow`, ListRow memoized), before the
    // column and none in it.
    const row = /<(PayRow|ListRow)[\s>]/;
    expect(people.slice(people.indexOf("<ListGroup"), column)).toMatch(row);
    expect(people.slice(column)).not.toMatch(row);
  });

  it("times sending a list to the workers from the role's own press, not from the step before it", async () => {
    const spec = SCREENS.find((one) => one.key === "lists.send");
    if (!spec?.interaction) throw new Error("lists.send");
    const words = appWords();
    const steps: string[] = [];
    const locator = (role: string, name: string) => {
      const self = {
        filter: () => self,
        first: () => self,
        click: async () => {
          steps.push(`click ${role} ${name}`);
        },
        check: async () => {
          steps.push(`check ${role} ${name}`);
        },
      };
      return self;
    };
    const page = {
      getByRole: (role: string, { name }: { name: string }) =>
        locator(role, name),
      evaluate: async () => {
        steps.push("time from here");
      },
    };
    await spec.interaction
      .make({ run: RUN, words, width: "phone" })
      .press(page as unknown as Page);
    expect(steps).toEqual([
      `click button ${words.app.lists.send.kinds.role}`,
      "time from here",
      `check radio ${words.app.lists.send.roles.worker}`,
    ]);
  });

  it("finds the builder's card of a shift by its name and day, as the e2e tests do", () => {
    const name = shiftCardName(appWords(), {
      name: "בוקר 01",
      day: "2026-11-22",
    });
    expect(name.test("משמרת בוקר 01, יום ראשון 22.11, 30 מתוך 50")).toBe(true);
    expect(name.test("משמרת בוקר 01, יום שני 23.11")).toBe(false);
    expect(name.test("משמרת בוקר 010, יום ראשון 22.11")).toBe(false);
  });
});

describe("how many samples, so the run fits the workflow's timeout", () => {
  it("takes one a width, the phone's throttled, and more of the two screens the plan names for the phone", () => {
    const of = (key: string, width: Width) => {
      const spec = SCREENS.find((one) => one.key === key);
      if (!spec) throw new Error(key);
      return samplesOf(spec, width, 3);
    };
    const none = {
      warm: 0,
      throttled: 0,
      throttled6: 0,
      hosted15: 0,
      hosted40: 0,
      prefetch: 0,
    };
    expect(of("build", "phone")).toEqual({ ...none, throttled: 1 });
    expect(of("build", "tablet")).toEqual({ ...none, warm: 1 });
    // On the desktop, the screens of PASSES take the two hosted passes
    // and the prefetch measure too (part 2b).
    expect(of("build", "desktop")).toEqual({
      ...none,
      warm: 1,
      hosted15: 1,
      hosted40: 1,
      prefetch: 1,
    });
    for (const key of ["home.worker", "clock"]) {
      expect(of(key, "phone")).toEqual({
        ...none,
        throttled: 3,
        throttled6: 1,
      });
      expect(of(key, "desktop")).toEqual({
        ...none,
        warm: 3,
        hosted15: 1,
        hosted40: 1,
        prefetch: 1,
      });
    }
    // A screen without the passes takes its warm sample alone.
    expect(of("activity", "desktop")).toEqual({ ...none, warm: 1 });
    expect(of("pay.this", "desktop")).toEqual({ ...none, warm: 1 });
    // Not measured where a screen isn't.
    expect(of("swaps", "phone")).toEqual(none);
    expect(of("pay.last", "phone")).toEqual(none);
    expect(of("pay.owner", "tablet")).toEqual(none);
    expect(of("me.owner", "desktop")).toEqual({ ...none, warm: 1 });
    expect(of("me.owner", "phone")).toEqual(none);
    // In the order they are taken.
    expect(
      kindsOf({
        warm: 2,
        throttled: 1,
        throttled6: 1,
        hosted15: 1,
        hosted40: 1,
        prefetch: 1,
      }),
    ).toEqual([
      "warm",
      "warm",
      "throttled",
      "throttled6",
      "hosted15",
      "hosted40",
      "prefetch",
    ]);
    // Each kind's round trip at the counter, and whether it presses.
    expect(delayOf("hosted15")).toBe(15);
    expect(delayOf("hosted40")).toBe(40);
    expect(delayOf("warm")).toBe(0);
    expect(pressesIn("warm")).toBe(true);
    expect(pressesIn("throttled6")).toBe(true);
    for (const kind of ["hosted15", "hosted40", "prefetch", "due"] as const) {
      expect(pressesIn(kind), kind).toBe(false);
    }
  });

  it("chooses the screens of the hosted passes and the prefetch measure: the plan's named ones, never /clock/pay or a baseline", () => {
    for (const key of PASSES) {
      const spec = SCREENS.find((one) => one.key === key);
      expect(spec, key).toBeDefined();
      expect(spec?.weight, key).not.toBe("pay");
      expect(spec?.weight, key).not.toBe("baseline");
      expect(spec?.widths, key).toContain("desktop");
    }
    // The plan's first screens but /clock/pay, and the two for the phone.
    for (const key of [
      "build",
      "chat.team.worker",
      "team",
      "home.worker",
      "documents.send",
      "console.business",
      "clock",
    ]) {
      expect(PASSES, key).toContain(key);
    }
    expect(PASSES.some((key) => key.startsWith("pay."))).toBe(false);
  });

  it("is estimated inside measure.yml's budget for measuring at 300, which with the rest of the job and a load that is never ready at its end is inside its timeout", () => {
    expect(WORKFLOW.fromMatrix).toBe(true);
    expect(Number.isInteger(WORKFLOW.timeout)).toBe(true);
    expect(Number.isInteger(WORKFLOW.budget)).toBe(true);
    expect(Number.isInteger(WORKFLOW.samples)).toBe(true);
    // A run by hand takes the same samples as a labelled one.
    expect(WORKFLOW.samplesByHand).toBe(WORKFLOW.samples);
    const estimate = runEstimate(SCREENS, WORKFLOW.samples);
    // Part 3a's writes come last, in the same budget (measure/writes.ts).
    expect(estimate.writes).toBe(writesEstimateMs());
    expect(estimate.writes).toBeGreaterThan(10 * MINUTE);
    expect(estimate.total).toBe(
      estimate.setup +
        estimate.phone +
        estimate.tablet +
        estimate.desktop +
        estimate.writes,
    );
    expect(estimate.total).toBeLessThanOrEqual(WORKFLOW.budget * MINUTE);
    // The job's steps around the measuring at 300, as the two runs of part
    // 2a took them: the stack, Chromium, the build and the seed before it
    // (4.9 minutes in run 46235220229, 6.4 in run 46241127751), the clean,
    // the summary and the uploads after (under half a minute in both); 8
    // with room. Part 2b adds the database's log (seconds) and the test
    // business made again after the measuring (the nightly's seed at 300
    // took 114 s): 3 more.
    const AROUND = 11;
    // And the longest a screen started inside its width's time runs past
    // it: `outOfTime` asks only before it starts, and a screen ends at its
    // first load that is never ready, at that load's ready timeout.
    const OVERRUN = Math.ceil(
      Math.max(READY_TIMEOUT_MS.warm, READY_TIMEOUT_MS.throttled) / MINUTE,
    );
    expect(OVERRUN).toBe(3);
    // A write started inside the writes' time runs past it by its overrun
    // at most, the same 3: its test's timeout is its estimate and that.
    expect(WRITE_OVERRUN_MS).toBe(OVERRUN * MINUTE);
    for (const write of WRITES) {
      expect(writeTimeoutMs(write.key), write.key).toBe(
        write.ms + WRITE_OVERRUN_MS,
      );
    }
    expect(WORKFLOW.budget + AROUND + OVERRUN).toBeLessThanOrEqual(
      WORKFLOW.timeout,
    );
    // A run started without them (`pnpm measure` here) takes the same.
    const env = readRunEnv({
      MEASURE_RUN_ID: "r",
      NEXT_PUBLIC_SUPABASE_URL: COUNTER_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
      SUPABASE_SECRET_KEY: "sb_secret_local",
    });
    expect(env.MEASURE_BUDGET_MINUTES).toBe(WORKFLOW.budget);
    expect(env.MEASURE_SAMPLES).toBe(WORKFLOW.samples);
    // And it grows with the samples asked for.
    expect(runEstimate(SCREENS, WORKFLOW.samples + 2).total).toBeGreaterThan(
      estimate.total,
    );
  });

  it("gives part 3b's job its own budget and timeout, each part's job kept at 70 minutes or less", () => {
    // The same around and overrun as the screens' job: its stack, build,
    // seed, database log, second seed and clean, and a test that started
    // inside its time and runs 3 minutes past it.
    const AROUND = 11;
    const OVERRUN = 3;
    expect(WRITE_OVERRUN_MS).toBe(OVERRUN * MINUTE);
    const clock = loadsEstimate(WORKFLOW.samples);
    expect(clock.total).toBe(
      clock.setup + clock.database + clock.bursts + clock.clock,
    );
    expect(clock.setup).toBe(ESTIMATE_MS.setup);
    expect(Number.isInteger(WORKFLOW.clock.budget)).toBe(true);
    expect(Number.isInteger(WORKFLOW.clock.timeout)).toBe(true);
    expect(clock.total).toBeLessThanOrEqual(WORKFLOW.clock.budget * MINUTE);
    expect(WORKFLOW.clock.budget + AROUND + OVERRUN).toBeLessThanOrEqual(
      WORKFLOW.clock.timeout,
    );
    // Why there are two: in one job the run at 300 would pass 70 minutes.
    const one = runEstimate(SCREENS, WORKFLOW.samples).total;
    expect(
      (one + clock.total - clock.setup) / MINUTE + AROUND + OVERRUN,
    ).toBeGreaterThan(70);
    for (const timeout of [WORKFLOW.timeout, WORKFLOW.clock.timeout]) {
      expect(timeout).toBeLessThanOrEqual(70);
    }
    // Each part's share, from the run's start: the database first, the
    // clock's punches last, ending with the budget.
    const start = 1_000_000;
    const budget = WORKFLOW.clock.budget * MINUTE;
    const [database, bursts, punches] = (
      ["database", "bursts", "clock"] as const
    ).map((part) => loadsDeadlineFor(part, start, budget, clock));
    expect(database).toBeCloseTo(
      start + (budget * (clock.setup + clock.database)) / clock.total,
    );
    expect(bursts).toBeGreaterThan(database ?? 0);
    expect(punches).toBeCloseTo(start + budget);
    // A spec run on its own has no deadline.
    expect(
      loadsDeadline("clock", {
        MEASURE_BUDGET_MINUTES: 30,
        MEASURE_SAMPLES: 3,
      }),
    ).toBeNull();
    expect(
      loadsDeadline("clock", {
        MEASURE_STARTED_AT: start,
        MEASURE_BUDGET_MINUTES: WORKFLOW.clock.budget,
        MEASURE_SAMPLES: WORKFLOW.samples,
      }),
    ).toBeCloseTo(start + budget);
    // And the one punch takes the samples asked for.
    expect(loadsEstimate(WORKFLOW.samples + 2).total).toBeGreaterThan(
      clock.total,
    );
  });

  it("estimates a screen by its samples and its press, the pay screens' at their own length, and part 2b's loads and checks", () => {
    const build = SCREENS.find((spec) => spec.key === "build");
    const pay = SCREENS.find((spec) => spec.key === "pay.this");
    const me = SCREENS.find((spec) => spec.key === "me.owner");
    const list = SCREENS.find((spec) => spec.key === "chat.list");
    if (!build || !pay || !me || !list) throw new Error("missing");
    expect(estimateMs(build, "phone", 3)).toBe(
      ESTIMATE_MS.throttled + ESTIMATE_MS.interaction.throttled,
    );
    expect(estimateMs(build, "tablet", 3)).toBe(
      ESTIMATE_MS.warm + ESTIMATE_MS.interaction.warm,
    );
    // The desktop's: the hosted passes, the prefetch measure, the checks.
    expect(estimateMs(build, "desktop", 3)).toBe(
      ESTIMATE_MS.warm +
        ESTIMATE_MS.interaction.warm +
        2 * ESTIMATE_MS.hosted +
        ESTIMATE_MS.prefetch +
        ESTIMATE_MS.agreements,
    );
    // The pay screen's press is the tablet's and the desktop's (fix F3),
    // with the desktop's checks; none on the phone.
    expect(estimateMs(pay, "phone", 3)).toBe(ESTIMATE_MS.pay.throttled);
    expect(estimateMs(pay, "tablet", 3)).toBe(
      ESTIMATE_MS.pay.warm + ESTIMATE_MS.interaction.warm,
    );
    expect(estimateMs(pay, "desktop", 3)).toBe(
      ESTIMATE_MS.pay.warm +
        ESTIMATE_MS.interaction.warm +
        ESTIMATE_MS.agreements,
    );
    expect(estimateMs(me, "desktop", 3)).toBe(ESTIMATE_MS.warm);
    expect(estimateMs(me, "phone", 3)).toBe(0);
    // The chat's sync, on the list's first desktop sample.
    expect(estimateMs(list, "desktop", 3)).toBe(
      ESTIMATE_MS.warm + ESTIMATE_MS.interaction.warm + ESTIMATE_MS.sync,
    );
    expect(SYNC_SCREEN).toBe("chat.list");
    // The shift change's load, the desktop's after its screens.
    const without = SCREENS.reduce<number>(
      (sum, spec) => sum + estimateMs(spec, "desktop", 3),
      ESTIMATE_MS.project,
    );
    expect(runEstimate(SCREENS, 3).desktop).toBe(without + ESTIMATE_MS.refresh);
  });
  it("gives each width its share of the budget, from the run's start, and leaves out what would end past it", () => {
    const estimate = runEstimate(SCREENS, WORKFLOW.samples);
    const start = 1_000_000;
    const budget = WORKFLOW.budget * MINUTE;
    const deadlines = WIDTHS.map((width) =>
      deadlineFor(width, start, budget, estimate),
    );
    expect(deadlines[0]).toBeGreaterThan(start);
    expect(deadlines[1]).toBeGreaterThan(deadlines[0] ?? 0);
    expect(deadlines[2]).toBeGreaterThan(deadlines[1] ?? 0);
    // Part 3a's writes come after the last width and end with the budget:
    // the widths leave them their share.
    const writes = deadlineFor("writes", start, budget, estimate);
    expect(writes).toBeCloseTo(start + budget);
    expect(deadlines[2]).toBeCloseTo(
      start + (budget * (estimate.total - estimate.writes)) / estimate.total,
    );
    expect(writes - (deadlines[2] ?? 0)).toBeCloseTo(
      (budget * estimate.writes) / estimate.total,
    );
    // Setup's share comes before the phone's.
    expect(deadlines[0]).toBeCloseTo(
      start + (budget * (estimate.setup + estimate.phone)) / estimate.total,
    );
    expect(outOfTime(start, deadlines[0] ?? 0, 60_000)).toBe(false);
    expect(
      outOfTime((deadlines[0] ?? 0) - 30_000, deadlines[0] ?? 0, 60_000),
    ).toBe(true);
    // A spec run on its own has no start: nothing is left out.
    expect(outOfTime(Number.MAX_SAFE_INTEGER, null, 60_000)).toBe(false);
  });

  it("leaves a screen out for time before it loads anything, its part and its Hebrew reason first", () => {
    const run = readRepoFile("measure/screen-run.ts");
    // The width's deadline, from the run's start when there is one
    // (tooling/measure-guards.test.ts holds where the config sets it).
    expect(run).toMatch(
      /const deadline =\n\s*env\.MEASURE_STARTED_AT === undefined\n\s*\? null\n\s*: deadlineFor\(\n\s*width,\n\s*env\.MEASURE_STARTED_AT,\n\s*env\.MEASURE_BUDGET_MINUTES \* 60_000,\n\s*runEstimate\(SCREENS, env\.MEASURE_SAMPLES\),?\n\s*\);/,
    );
    // Out of time: a `skipped` part for the screen's line, then the skip,
    // whose reason the list of tests that did not run shows.
    expect(run).toMatch(
      /if \(outOfTime\(Date\.now\(\), deadline, need\)\) \{\n(\s*\/\/.*\n)*\s*await record\(testInfo, \{\n\s*kind: "skipped",[^}]*\}\);\n\s*test\.skip\(true, outOfTimeLine\(spec\.key, width, titlesOf\(\)\.he\)\);\n\s*\}/,
    );
    // Before any sample is loaded.
    const skip = run.indexOf("if (outOfTime(Date.now(), deadline, need))");
    expect(skip).toBeGreaterThan(0);
    expect(skip).toBeLessThan(run.indexOf("await measureLoad("));
  });
});

describe("what each sample asks of its load (measure/screen-run.ts)", () => {
  it("passes each kind its own: the round trip, the throttle, the press, the prefetches, the sync, the statements and the checks", () => {
    const run = readRepoFile("measure/screen-run.ts");
    const call = run.slice(
      run.indexOf("await measureLoad({"),
      run.indexOf("prepare: spec.camera"),
    );
    expect(call.length).toBeGreaterThan(0);
    for (const line of [
      "kind,",
      "throttle: throttleOf(kind),",
      // A hosted pass's round trip at the counter (measureLoad also fails
      // a load whose kind and delay disagree, `delayFinding`).
      "delayMs: delayOf(kind),",
      "interaction: pressesIn(kind) ? interaction : null,",
      'prefetch: kind === "prefetch",',
      'sync: first && width === "desktop" && spec.key === SYNC_SCREEN,',
      'statements: kind === "warm" ? statements : undefined,',
      'onLoad: checking ? reads("load") : undefined,',
    ]) {
      expect(call, line).toContain(`\n            ${line}\n`);
    }
    expect(call).toMatch(
      /\n\s*after:\n\s*checking && checks\.some\(\(check\) => check\.when === "press"\)\n\s*\? reads\("press"\)\n\s*: undefined,\n/,
    );
    // Each read of the checks kept as its own part at once, before any
    // later sample can fail.
    expect(run).toMatch(
      /const read = await readAgreements\([\s\S]*?\);\n\s*agreements\.push\(\.\.\.read\);\n(\s*\/\/.*\n)*\s*await record\(testInfo, \{\n\s*kind: "agreements",\n\s*screen: spec\.key,\n\s*width,\n\s*agreements: read,\n\s*\}\);/,
    );
    // The checks on the desktop alone, from its first warm sample.
    expect(run).toMatch(
      /const checks: readonly AgreementSpec\[\] =\n\s*width === "desktop" \? \(AGREEMENTS\[spec\.key\] \?\? \[\]\) : \[\];/,
    );
    expect(run).toContain('const firstWarm = kinds.indexOf("warm");');
    expect(run).toMatch(
      /const first = index === firstWarm;\n\s*const checking = first && checks\.length > 0;/,
    );
    // The shift change: its refreshes what it measures, against everyone
    // in the business.
    const refresh = run.slice(
      run.indexOf("export async function measureRefresh("),
    );
    expect(refresh).toContain('refreshes: "due",');
    expect(refresh).toContain(
      "const members = await activeMembers(db, run.business).finally(() =>",
    );
    expect(refresh).toContain("staff: members,");
  });
});

describe("the team screen's press", () => {
  it("opens the scheduler's page, a manager drawn among the first rows, and team.person keeps the worker's", () => {
    const team = SCREENS.find((spec) => spec.key === "team");
    for (const width of WIDTHS) {
      const made = team?.interaction?.make({
        run: RUN,
        words: appWords(),
        width,
      });
      expect(made?.shown, width).toEqual({
        at: `/team/${RUN.viewers.scheduler.id}`,
        selector: CONTENT,
      });
    }
    expect(RUN.viewers.scheduler.id).not.toBe(RUN.targets.person);
    expect(SCREENS.find((spec) => spec.key === "team.person")?.path(RUN)).toBe(
      `/team/${RUN.targets.person}`,
    );
  });

  it("the scheduler is a manager at 30 and at 300, and the team screen draws managers right after the owner", () => {
    for (const people of [30, 300] as const) {
      const s = shape({
        people,
        depth: "history",
        months: 2,
        chat: "ci",
        anchor: new Date("2026-11-17T09:20:00Z"),
      });
      const scheduler = s.scale.people.find(
        (one) => one.id === s.viewers.scheduler,
      );
      expect(scheduler?.role, String(people)).toBe("manager");
    }
  });
});

describe("what the screens open and press, from the shape", () => {
  it("finds the procedure, the biggest department, next week's biggest shift on its first day, and the worker", () => {
    const s = shape({
      people: 30,
      depth: "history",
      months: 2,
      chat: "ci",
      anchor: new Date("2026-11-17T09:20:00Z"),
    });
    const targets = shapeTargets(s);
    const procedure = s.scale.documents.find(
      (one) => one.category === "procedure",
    );
    expect(targets.procedureDocument).toBe(procedure?.id);
    expect(s.scale.departments.map((d) => d.id)).toContain(
      targets.bigDepartment.id,
    );
    expect(targets.bigDepartment.name).toMatch(/^מחלקה \d\d$/);
    expect(targets.person).toBe(s.viewers.worker);
    const next = s.scale.weeks.find((week) => week.kind === "next");
    expect(targets.bigShift?.day).toBe(next?.startsOn);
    // The week the builder opens, whose shifts are checked against the database.
    expect(targets.nextWeek).toBe(next?.startsOn);
    const firstDay =
      next?.shifts.filter((one) => one.day === next.startsOn) ?? [];
    expect(targets.bigShift?.needed).toBe(
      Math.max(...firstDay.map((one) => one.needed)),
    );
  });
});
