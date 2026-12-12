import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SHIFT_DAYS_AHEAD } from "@domain/lists";
import type { Page } from "@playwright/test";
import type { Sql } from "postgres";
import { afterEach, describe, expect, it } from "vitest";
import {
  AGREED_SCREENS,
  AGREEMENTS,
  agreementFinding,
  agreementOf,
  DRAWN_WITHIN_MS,
  expectedOf,
  pluralBranches,
  pluralCount,
  readAgreements,
  type Seen,
  type ShiftRow,
  shiftsExpected,
  templateNumber,
  unreadOf,
  visibleIn,
} from "./agree";
import { appWords } from "./app-words";
import type { RunFile } from "./run";
import { PREFIX, ZONE } from "./scale/ids";
import { SCREENS } from "./screens";
import { WORDS } from "./words";

const root = join(__dirname, "..");
const app = (path: string) => readFileSync(join(root, path), "utf8");
const words = appWords();

/** What `visibleIn` sees of an element: a stand-in with only the parts it asks. */
type Fake = {
  text?: string;
  attrs?: Record<string, string>;
  visible?: boolean;
  inChatList?: boolean;
  label?: string;
  value?: string;
  select?: Record<string, Fake[]>;
};

function element(fake: Fake): Element {
  const own = (selector: string) =>
    (fake.select?.[selector] ?? []).map(element);
  return {
    textContent: fake.text ?? "",
    checkVisibility: () => fake.visible ?? true,
    closest: (selector: string) =>
      selector === "[data-chat-list]"
        ? fake.inChatList
          ? {}
          : null
        : selector === "label" && fake.label !== undefined
          ? { textContent: fake.label }
          : null,
    getAttribute: (name: string) => fake.attrs?.[name] ?? null,
    querySelectorAll: own,
    querySelector: (selector: string) => own(selector)[0] ?? null,
    ...(fake.value === undefined ? {} : { value: fake.value }),
  } as unknown as Element;
}

const realDocument = (globalThis as { document?: unknown }).document;
function fakeDocument(select: Record<string, Fake[]>) {
  (globalThis as { document?: unknown }).document = element({ select });
}
afterEach(() => {
  (globalThis as { document?: unknown }).document = realDocument;
});

const seen = (over: Partial<Seen>): Seen => ({
  text: "",
  href: null,
  value: null,
  label: null,
  aria: null,
  ...over,
});

const RUN = {
  business: "5ca1e300-0000-4000-b000-000000000300",
  thisMonth: "2026-11",
  lastMonth: "2026-10",
  targets: { nextWeek: "2026-12-06", procedureDocument: "x" },
} as unknown as RunFile;

describe("reading the app's words", () => {
  it("finds a plural message's branches, braces inside them too", () => {
    expect(pluralBranches(words.app.chat.documents.send.count)).toEqual([
      { selector: "=0", text: "עוד לא נבחר אף אחד" },
      { selector: "one", text: "המסמך יגיע לאדם אחד" },
      { selector: "other", text: "המסמך יגיע ל-# אנשים" },
    ]);
    expect(pluralBranches("{a} {b}")).toEqual([]);
    expect(
      pluralBranches("{count, plural, one {x {name}} other {# y}}"),
    ).toEqual([
      { selector: "one", text: "x {name}" },
      { selector: "other", text: "# y" },
    ]);
  });

  it("reads the count a plural message says, by its words: =0, one, #", () => {
    const count = words.app.chat.documents.send.count;
    expect(pluralCount(count, "המסמך יגיע ל-299 אנשים")).toBe(299);
    expect(pluralCount(count, "המסמך יגיע לאדם אחד")).toBe(1);
    expect(pluralCount(count, "עוד לא נבחר אף אחד")).toBe(0);
    expect(pluralCount(count, "משהו אחר")).toBeNull();
    // Numbers grouped as the screen writes them.
    expect(pluralCount(count, "המסמך יגיע ל-1,000 אנשים")).toBe(1000);
    // Inside a longer text, after the tab's name.
    expect(
      pluralCount(words.ui.appShell.needsAction, "היום200, 200 דורשים טיפול"),
    ).toBe(200);
    expect(
      pluralCount(words.ui.appShell.needsAction, "היום, אחד דורש טיפול"),
    ).toBe(1);
    expect(pluralCount(words.ui.appShell.needsAction, "היום")).toBeNull();
    // A shift's choice: its day, its hours and its people.
    const hint = words.app.lists.send.shiftHint;
    expect(pluralCount(hint, "בוקר ראשון · 06:00–14:00 · 7 אנשים")).toBe(7);
    expect(pluralCount(hint, "ערב ראשון · 14:00–22:00 · אדם אחד")).toBe(1);
    expect(
      pluralCount(hint, "לילה ראשון · 22:00–06:00 · אין אף אחד במשמרת"),
    ).toBe(0);
  });

  it("reads a plain message's number, where its placeholder is", () => {
    expect(
      templateNumber(
        words.app.build.people,
        "משמרת בוקר. 12 מתוך 50 עובדים.",
        "assigned",
      ),
    ).toBe(12);
    expect(
      templateNumber(
        words.app.notifications.bellCountMore,
        "התראות, יותר מ-99 חדשות",
      ),
    ).toBe(99);
    expect(
      templateNumber(words.app.notifications.bellCountMore, "התראות, 5 חדשות"),
    ).toBeNull();
  });
});

describe("what the page shows, read in the page", () => {
  it("takes the visible matches, never the list of chats beside the page, with their text, link, value and label", () => {
    fakeDocument({
      'main a[href^="/team/5ca1e300"]': [
        { text: "נועה  בדיקה\n001", attrs: { href: "/team/5ca1e300-1" } },
        { text: "hidden", attrs: { href: "/team/5ca1e300-2" }, visible: false },
        { text: "in the list", inChatList: true },
      ],
      'input[name="shift"]': [
        { value: "id-1", label: "בוקר · 06:00–14:00 · 7 אנשים" },
      ],
    });
    expect(visibleIn({ selector: 'main a[href^="/team/5ca1e300"]' })).toEqual([
      {
        text: "נועה בדיקה 001",
        href: "/team/5ca1e300-1",
        value: null,
        label: null,
        aria: null,
      },
    ]);
    expect(visibleIn({ selector: 'input[name="shift"]' })).toEqual([
      {
        text: "",
        href: null,
        value: "id-1",
        label: "בוקר · 06:00–14:00 · 7 אנשים",
        aria: null,
      },
    ]);
  });

  it("looks only inside the visible sections headed as asked", () => {
    const row = (text: string): Fake => ({ text });
    fakeDocument({
      section: [
        {
          select: {
            "h2, h3": [{ text: " מי  בקבוצה " }],
            li: [row("א"), row("ב")],
          },
        },
        {
          select: { "h2, h3": [{ text: "קבצים" }], li: [row("ג")] },
        },
        {
          visible: false,
          select: { "h2, h3": [{ text: "מי בקבוצה" }], li: [row("ד")] },
        },
      ],
    });
    expect(
      visibleIn({ selector: "li", section: "מי בקבוצה" }).map(
        (one) => one.text,
      ),
    ).toEqual(["א", "ב"]);
    expect(visibleIn({ selector: "li", section: "אין כזה" })).toEqual([]);
  });

  it("is self-contained, as Playwright sends it", () => {
    const source = visibleIn.toString();
    expect(source).not.toMatch(/\b(require|import)\b/);
    // Only the page's own names.
    for (const name of ["AGREEMENTS", "pluralCount", "WORDS", "PREFIX"]) {
      expect(source, name).not.toContain(name);
    }
  });
});

describe("the checks, screen by screen", () => {
  const spec = (screen: string, name: string) => {
    const found = AGREEMENTS[screen]?.find((one) => one.name === name);
    if (!found) throw new Error(`${screen} ${name}`);
    return found;
  };

  it("are the plan's: members, pay rows, next week's shifts and people, the group, everyone, the notifications' two counts, the procedure's recipients and the embedded rows", () => {
    expect(
      Object.entries(AGREEMENTS).flatMap(([screen, specs]) =>
        specs.map((one) => `${screen}:${one.name}`),
      ),
    ).toEqual([
      "pay.this:payRows",
      "pay.last:payRows",
      "pay.owner:payRows",
      "build:buildShifts",
      "build:buildPlaced",
      "home.owner:clockConfirm",
      "home.scheduler:bell",
      "home.scheduler:clockConfirm",
      "home.lead:clockConfirm",
      "team:members",
      "documents.send:everyone",
      "notifications:homeTab",
      "documents.procedure:recipients",
      "chat.info:groupMembers",
      "lists.send:shiftPeople",
    ]);
    // Each a screen of the run, measured on the desktop, and named in the
    // report's words.
    for (const screen of AGREED_SCREENS) {
      const found = SCREENS.find((one) => one.key === screen);
      expect(found?.widths, screen).toContain("desktop");
      for (const one of AGREEMENTS[screen] ?? []) {
        expect(WORDS.he.agreements, one.name).toHaveProperty(one.name);
        expect(WORDS.en.agreements, one.name).toHaveProperty(one.name);
      }
    }
    // What is read after the press is what the press shows: the screen's
    // own press is made there.
    for (const [screen, specs] of Object.entries(AGREEMENTS)) {
      for (const one of specs) {
        if (one.when !== "press") continue;
        expect(
          SCREENS.find((s) => s.key === screen)?.interaction,
          screen,
        ).not.toBeNull();
      }
    }
  });

  it("counts each member's link once, the pay table's rows, and the builder's cards", () => {
    const members = spec("team", "members");
    expect(
      members.shown(
        [
          seen({ href: "/team/a" }),
          seen({ href: "/team/a" }),
          seen({ href: "/team/b" }),
        ],
        words,
      ).total,
    ).toBe(2);
    // Nothing on the page is no number: never a pass for 0.
    expect(members.shown([], words).total).toBeNull();
    expect(
      spec("pay.this", "payRows").shown([seen({}), seen({})], words),
    ).toMatchObject({ total: 2 });
    const placed = spec("build", "buildPlaced");
    expect(
      placed.shown(
        [
          seen({ text: "משמרת בוקר, יום ראשון 6.12. 12 מתוך 50 עובדים." }),
          seen({ text: "משמרת ערב, יום ראשון 6.12. 3 מתוך 4 עובדים." }),
        ],
        words,
      ).total,
    ).toBe(15);
    expect(
      placed.shown([seen({ text: "משמרת בוקר, יום ראשון 6.12." })], words)
        .total,
    ).toBeNull();
  });

  it("counts the team's members drawn and those the press under them says, past the first 40 (the heavy pages, step 4)", () => {
    const members = spec("team", "members");
    expect(members.collect(words).selector).toBe(
      `main a[href^="/team/${PREFIX}"], main [data-team-more="members"]`,
    );
    const links = (n: number) =>
      Array.from({ length: n }, (_, i) => seen({ href: `/team/${i}` }));
    // A team drawn whole: its links alone.
    expect(members.shown(links(301), words)).toEqual({ total: 301 });
    // Its first 40, and the press that says how many more.
    const press = seen({ text: "הצגת עוד 261 אנשים" });
    expect(members.shown([...links(40), press], words)).toEqual({
      total: 301,
    });
    // A press whose number can't be read is no number, with why.
    expect(
      members.shown([...links(40), seen({ text: "הצגת עוד" })], words),
    ).toEqual({
      total: null,
      note: "the press under the people said no number",
    });
    // A press alone is no member drawn: nothing read.
    expect(members.shown([press], words).total).toBeNull();
  });

  it("reads Today's clock row: the hours waiting for approval, 0 with no row, never a count hidden behind shifts to fix (F6)", () => {
    for (const screen of ["home.owner", "home.scheduler", "home.lead"]) {
      const check = spec(screen, "clockConfirm");
      expect(check.collect(words).selector).toBe('main a[href$="/clock/team"]');
      expect(
        check.shown(
          [seen({ text: "שעון נוכחות620 רישומים מחכים לאישור" })],
          words,
        ),
      ).toEqual({ total: 620 });
      expect(
        check.shown([seen({ text: "שעון נוכחותרישום אחד מחכה לאישור" })], words)
          .total,
      ).toBe(1);
      expect(check.shown([], words).total).toBe(0);
      expect(
        check.shown(
          [seen({ text: "שעון נוכחות3 משמרות צריכות תיקון" })],
          words,
        ),
      ).toEqual({
        total: null,
        note: "the row said shifts to fix, before the count",
      });
    }
  });

  it("reads the bell's name, '99+' as more than 99, and the Home tab's count, none as 0", () => {
    const bell = spec("home.scheduler", "bell");
    expect(
      bell.shown([seen({ aria: "התראות, יותר מ-99 חדשות" })], words),
    ).toMatchObject({ total: 99, more: true });
    expect(
      bell.shown([seen({ aria: "התראות, 5 חדשות" })], words),
    ).toMatchObject({
      total: 5,
    });
    expect(bell.shown([seen({ aria: "התראות" })], words).total).toBe(0);
    expect(bell.shown([], words).total).toBeNull();
    const tab = spec("notifications", "homeTab");
    expect(
      tab.shown([seen({ text: "היום200, 200 דורשים טיפול" })], words).total,
    ).toBe(200);
    expect(tab.shown([seen({ text: "היום" })], words).total).toBe(0);
  });

  it("reads 'everyone' from the line under the choice, and each shift's people by its id", () => {
    const everyone = spec("documents.send", "everyone");
    expect(
      everyone.shown([seen({ text: "המסמך יגיע ל-299 אנשים" })], words).total,
    ).toBe(299);
    expect(everyone.shown([seen({ text: "x" })], words).total).toBeNull();
    const shifts = spec("lists.send", "shiftPeople");
    const read = shifts.shown(
      [
        seen({ value: "A", label: "בוקר · 06:00–14:00 · 7 אנשים" }),
        seen({ value: "b", label: "ערב · 14:00–22:00 · אדם אחד" }),
      ],
      words,
    );
    expect(read.total).toBe(8);
    expect([...(read.items ?? [])]).toEqual([
      ["a", 7],
      ["b", 1],
    ]);
    // No upcoming shift is nothing to compare, said so.
    expect(shifts.shown([], words)).toMatchObject({ total: 0 });
    expect(
      shifts.shown([seen({ value: "a", label: "בוקר" })], words).total,
    ).toBeNull();
  });
});

describe("the verdict", () => {
  it("passes an equal number, 'more than' a smaller one, and each item equal; never a number not read", () => {
    expect(agreementOf("members", { total: 301 }, 301).ok).toBe(true);
    expect(agreementOf("members", { total: 300 }, 301)).toMatchObject({
      ok: false,
      shown: 300,
      database: 301,
    });
    expect(agreementOf("bell", { total: 99, more: true }, 620).ok).toBe(true);
    expect(agreementOf("bell", { total: 99, more: true }, 99).ok).toBe(false);
    expect(
      agreementOf("members", { total: null, note: "nothing" }, 300),
    ).toMatchObject({ ok: false, shown: null, note: "nothing" });
    const items = agreementOf(
      "shiftPeople",
      {
        total: 8,
        items: new Map([
          ["a", 7],
          ["b", 1],
        ]),
      },
      new Map([
        ["a", 7],
        ["b", 2],
      ]),
    );
    expect(items).toMatchObject({
      ok: false,
      items: 2,
      differ: 1,
      shown: 8,
      database: 9,
    });
    // A shift the page left out differs, every count shown right or not.
    const missing = agreementOf(
      "shiftPeople",
      { total: 7, items: new Map([["a", 7]]) },
      new Map([
        ["a", 7],
        ["b", 2],
      ]),
    );
    expect(missing).toMatchObject({
      ok: false,
      items: 2,
      differ: 1,
      shown: 7,
      database: 9,
    });
    // Nothing read, while the database has shifts ahead: a failure, never a
    // pass of 0 against 0.
    expect(
      agreementOf(
        "shiftPeople",
        { total: 0, items: new Map(), note: "no upcoming shift to read" },
        new Map([["a", 7]]),
      ),
    ).toMatchObject({ ok: false, items: 1, differ: 1, database: 7 });
    // None on either side: the page said there are none, and so does the
    // database.
    expect(
      agreementOf("shiftPeople", { total: 0, items: new Map() }, new Map()).ok,
    ).toBe(true);
  });

  it("asks of the shifts ahead those /lists/send showed and every one it should have, by the app's own window", () => {
    // Sunday 29 November 2026, 12:00 in Jerusalem.
    const now = new Date("2026-11-29T10:00:00.000Z");
    const shift = (over: Partial<ShiftRow>): ShiftRow => ({
      id: "a",
      day: "2026-11-29",
      name: "ערב",
      start: "14:00",
      end: "22:00",
      published: true,
      n: 7,
      ...over,
    });
    const rows = [
      shift({ id: "a" }),
      // Over at 11:00, not shown: not one to show.
      shift({ id: "b", start: "06:00", end: "11:00" }),
      // Tomorrow, not shown: missing.
      shift({ id: "c", day: "2026-11-30", n: 4 }),
      // A draft, and one past the week ahead: never.
      shift({ id: "d", day: "2026-12-01", published: false }),
      shift({ id: "e", day: "2026-12-07" }),
      // Shown and over since: asked as shown, whatever it is now.
      shift({ id: "f", start: "06:00", end: "11:00", n: 3 }),
      // Overnight, ending tomorrow at 06:00: ahead.
      shift({ id: "g", start: "22:00", end: "06:00", n: 2 }),
      // Upcoming 15 minutes ago and over now (at 12:00 itself too), not
      // shown: the page may have been drawn after it ended, never missing.
      shift({ id: "x", start: "06:00", end: "11:55" }),
      shift({ id: "y", start: "06:00", end: "12:00" }),
    ];
    expect([...shiftsExpected(rows, ["A", "F"], now)].sort()).toEqual([
      ["a", 7],
      ["c", 4],
      ["f", 3],
      ["g", 2],
    ]);
    // Just past midnight the week ahead takes in a day: a shift on it that
    // came in after the page may have been drawn is never missing.
    const midnight = new Date("2026-11-29T22:05:00.000Z");
    expect(DRAWN_WITHIN_MS).toBeGreaterThan(5 * 60_000);
    expect([
      ...shiftsExpected(
        [shift({ id: "h", day: "2026-12-07" })],
        [],
        midnight,
      ).keys(),
    ]).toEqual([]);
    expect([
      ...shiftsExpected(
        [shift({ id: "h", day: "2026-12-06" })],
        [],
        midnight,
      ).keys(),
    ]).toEqual(["h"]);
  });

  it("asks the database for the shifts around the window /lists/send reads, published or shown", async () => {
    const asked: string[] = [];
    const values: unknown[][] = [];
    // The shift shown, long over, and one the window around it brought
    // that is no shift to show: only the first is asked of.
    const rows: ShiftRow[] = [
      {
        id: "A",
        day: "2000-01-02",
        name: "בוקר",
        start: "06:00",
        end: "14:00",
        published: true,
        n: 7,
      },
      {
        id: "z",
        day: "2000-01-03",
        name: "ערב",
        start: "14:00",
        end: "22:00",
        published: true,
        n: 3,
      },
    ];
    const sql = Object.assign(
      (strings: TemplateStringsArray, ...given: unknown[]) => {
        asked.push(strings.join("?").replace(/\s+/g, " "));
        values.push(given);
        return Promise.resolve(rows);
      },
      { array: (values: unknown[]) => values },
    ) as unknown as Sql;
    const check = AGREEMENTS["lists.send"]?.[0];
    if (!check || !("items" in check.database)) throw new Error("no items");
    expect(
      await check.database.items(sql, { run: RUN, viewer: "v" }, ["a"]),
    ).toEqual(new Map([["a", 7]]));
    expect(asked[0]).toContain(
      "schedule_published_at is not null as published",
    );
    // The shown ones or any in the window, never only those shown: with
    // `and`, a shift missing from the page would never come back.
    expect(asked[0]).toContain(
      "(s.id = any(?::uuid[]) or s.day between (now() at time zone ?)::date - 1 and (now() at time zone ?)::date + ?::int)",
    );
    // The business, the ids shown, the zone and the week ahead and a day.
    expect(values[0]).toEqual([
      RUN.business,
      ["a"],
      ZONE,
      ZONE,
      SHIFT_DAYS_AHEAD + 1,
    ]);
    expect(SHIFT_DAYS_AHEAD + 1).toBe(8);
    expect(ZONE).toBe("Asia/Jerusalem");
  });

  it("says a difference as a finding, and nothing for an agreement", () => {
    expect(
      agreementFinding("team", agreementOf("members", { total: 301 }, 301)),
    ).toBeNull();
    expect(
      agreementFinding("team", agreementOf("members", { total: 300 }, 301)),
    ).toBe("team shows 300 for members, the database 301");
    expect(
      agreementFinding(
        "notifications",
        agreementOf("bell", { total: 99, more: true }, 50),
      ),
    ).toBe("notifications shows more than 99 for bell, the database 50");
    expect(
      agreementFinding(
        "team",
        agreementOf("members", { total: null, note: "x" }, 1),
      ),
    ).toBe("team could not be checked against the database (members): x");
  });

  it("counts the notifications as the app does: the bell's every line in the inbox, the tab's those that need action", () => {
    // `clock.confirm` needs action; `team.joined` doesn't; a chat's own
    // line is not in the inbox.
    expect(
      unreadOf([
        { kind: "clock.confirm", n: 600 },
        { kind: "team.joined", n: 30 },
        { kind: "chat.direct", n: 5 },
      ]),
    ).toEqual({ all: 630, action: 600 });
    expect(unreadOf([]).all).toBe(0);
  });
});

describe("reading the checks on a page", () => {
  it("reads each, judges it against what the database said before, and keeps a difference as the load's finding", async () => {
    fakeDocument({
      'main a[href^="/team/5ca1e300"], main [data-team-more="members"]': [
        { attrs: { href: "/team/5ca1e300-1" } },
        { attrs: { href: "/team/5ca1e300-2" } },
      ],
    });
    const page = {
      evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => fn(arg),
    } as unknown as Page;
    const findings: string[] = [];
    const read = await readAgreements(page, AGREEMENTS.team ?? [], {
      words,
      expected: new Map([["members", 3]]),
      sql: {} as Sql,
      context: { run: RUN, viewer: "v" },
      screen: "team",
      findings,
    });
    expect(read).toMatchObject([
      { name: "members", shown: 2, database: 3, ok: false },
    ]);
    expect(findings).toEqual(["team shows 2 for members, the database 3"]);
  });

  it("keeps a page that could not be read as a failed check, with why", async () => {
    const page = {
      evaluate: () => Promise.reject(new Error("Target closed\nmore")),
    } as unknown as Page;
    const findings: string[] = [];
    const read = await readAgreements(page, AGREEMENTS.team ?? [], {
      words,
      expected: new Map([["members", 3]]),
      sql: {} as Sql,
      context: { run: RUN, viewer: "v" },
      screen: "team",
      findings,
    });
    expect(read[0]).toMatchObject({
      ok: false,
      shown: null,
      note: "it could not be read: Target closed",
    });
    expect(findings).toHaveLength(1);
  });

  it("never reads a press's check when the press was not made, and says why instead of blaming the screen", async () => {
    // The page still shows what came before the press ("nobody chosen
    // yet", 0): never read.
    let evaluated = 0;
    const page = {
      evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => {
        evaluated += 1;
        return fn(arg);
      },
    } as unknown as Page;
    const options = {
      words,
      expected: new Map([["everyone", 299]]),
      sql: {} as Sql,
      context: { run: RUN, viewer: "v" },
      screen: "documents.send",
    };
    const findings: string[] = [];
    const read = await readAgreements(
      page,
      AGREEMENTS["documents.send"] ?? [],
      { ...options, findings, pressed: false },
    );
    expect(evaluated).toBe(0);
    expect(read).toMatchObject([
      {
        name: "everyone",
        ok: false,
        shown: null,
        database: 299,
        note: "it could not be read: the press was not made, so its result never showed",
      },
    ]);
    expect(findings).toEqual([
      "documents.send could not be checked against the database (everyone): it could not be read: the press was not made, so its result never showed",
    ]);
    // A load's own checks are read all the same: `pressed` is about a press's.
    const team: string[] = [];
    fakeDocument({
      'main a[href^="/team/5ca1e300"], main [data-team-more="members"]': [
        { attrs: { href: "/team/a" } },
      ],
    });
    await readAgreements(page, AGREEMENTS.team ?? [], {
      ...options,
      expected: new Map([["members", 1]]),
      screen: "team",
      findings: team,
      pressed: false,
    });
    expect(evaluated).toBe(1);
    expect(team).toEqual([]);
    // A check with a press of its own (the shift choice on /lists/send)
    // reads what that press shows: it is read all the same.
    const prepared = await readAgreements(
      {
        getByRole: () => {
          throw new Error("its own press was made");
        },
      } as unknown as Page,
      AGREEMENTS["lists.send"] ?? [],
      {
        ...options,
        expected: new Map(),
        screen: "lists.send",
        findings: [],
        pressed: false,
      },
    );
    expect(prepared).toMatchObject([
      {
        name: "shiftPeople",
        shown: null,
        note: "it could not be read: its own press was made",
      },
    ]);
    // The shift choice's own press waits for the choices, or the line that
    // says there are none, and a wait that never ends is the check's
    // failure, never read as a page of none.
    const evaluatedBefore = evaluated;
    const chain = (then: () => Promise<void>) => {
      const one = {
        filter: () => one,
        first: () => one,
        click: () => Promise.resolve(),
        waitFor: then,
      };
      return one;
    };
    const waited = await readAgreements(
      {
        getByRole: () => chain(() => Promise.resolve()),
        locator: () =>
          chain(() =>
            Promise.reject(
              new Error("locator.waitFor: Timeout 10000ms exceeded.\nmore"),
            ),
          ),
        evaluate: page.evaluate,
      } as unknown as Page,
      AGREEMENTS["lists.send"] ?? [],
      {
        ...options,
        expected: new Map(),
        screen: "lists.send",
        findings: [],
      },
    );
    expect(evaluated).toBe(evaluatedBefore);
    expect(waited).toMatchObject([
      {
        name: "shiftPeople",
        ok: false,
        shown: null,
        note: "it could not be read: locator.waitFor: Timeout 10000ms exceeded.",
      },
    ]);
    // The screens' reader passes on what the load says of its press.
    const run = app("measure/screen-run.ts");
    expect(run).toMatch(
      /async \(page: Page, findings: string\[\], pressed = true\): Promise<void> => \{/,
    );
    expect(run).toMatch(/screen: spec\.key,\n\s*findings,\n\s*pressed,\n/);
  });

  it("asks the database before the samples for every check but a list read item by item", async () => {
    const asked: string[] = [];
    const sql = ((strings: TemplateStringsArray) => {
      asked.push(strings.join("?").replace(/\s+/g, " ").trim());
      return Promise.resolve([{ n: 7, shifts: 200, placed: 787 }]);
    }) as unknown as Sql;
    const expected = await expectedOf(sql, AGREEMENTS.build ?? [], {
      run: RUN,
      viewer: "v",
    });
    expect([...expected]).toEqual([
      ["buildShifts", 200],
      ["buildPlaced", 787],
    ]);
    expect(asked.every((one) => one.includes("schedule_shifts"))).toBe(true);
    // The shifts on /lists/send are asked for the items shown, after.
    expect(
      await expectedOf(sql, AGREEMENTS["lists.send"] ?? [], {
        run: RUN,
        viewer: "v",
      }),
    ).toEqual(new Map());
  });

  it("fails a check whose database question fails, and measures the screen all the same", async () => {
    const broken = (() =>
      Promise.reject(
        new Error('column "x" does not exist\nmore'),
      )) as unknown as Sql;
    const expected = await expectedOf(broken, AGREEMENTS.team ?? [], {
      run: RUN,
      viewer: "v",
    });
    expect(expected.get("members")).toBe(
      'the database\'s number could not be asked: column "x" does not exist',
    );
    fakeDocument({
      'main a[href^="/team/5ca1e300"], main [data-team-more="members"]': [
        { attrs: { href: "/team/a" } },
      ],
    });
    const findings: string[] = [];
    const read = await readAgreements(
      {
        evaluate: (fn: (arg: unknown) => unknown, arg: unknown) => fn(arg),
      } as unknown as Page,
      AGREEMENTS.team ?? [],
      {
        words,
        expected,
        sql: broken,
        context: { run: RUN, viewer: "v" },
        screen: "team",
        findings,
      },
    );
    expect(read[0]).toMatchObject({ ok: false, shown: null });
    expect(read[0]?.note).toContain("could not be asked");
    expect(findings).toHaveLength(1);
  });
});

describe("what the checks read, in the app's own code", () => {
  it("finds each element where the app draws it", () => {
    // The builder's card, with its people for a screen reader.
    const card = app("app/(app)/schedule/build/shift-card.tsx");
    expect(card).toContain("data-shift-card={id}");
    expect(card).toMatch(
      /t\("people", \{\n\s*assigned: shift\.assignees\.length,/,
    );
    expect(words.app.build.people).toContain("{assigned}");
    // Each upcoming shift a choice, its id the value, its people the hint.
    const lists = app("app/(app)/lists/send/send-form.tsx");
    expect(lists).toMatch(/name="shift"\n\s*value=\{s\.id\}/);
    expect(lists).toContain('hint={t.rich("shiftHint", {');
    // The line under a document's audience.
    const send = app("app/(app)/chat/documents/send/send-form.tsx");
    expect(send).toContain('role="status"');
    expect(send).toContain('t("send.count", { count: people.length })');
    // The group's members and a document's recipients, under their headings.
    expect(app("app/(app)/chat/chat-details.tsx")).toContain(
      'title={t("details.members")}',
    );
    expect(app("app/(app)/chat/documents/[id]/document-screen.tsx")).toContain(
      'title={t("page.recipients")}',
    );
    // The bell on Today, and the Home tab with what needs action.
    expect(app("app/(app)/home/today-view.tsx")).toContain(
      'href={path("/notifications")}',
    );
    expect(app("app/(app)/layout.tsx")).toMatch(
      /href: "\/home",[\s\S]*?count: toAct > 0 \? toAct : undefined,/,
    );
    expect(app("packages/ui/app-shell.tsx")).toContain(
      "<CountWords value={item.count} />",
    );
    // The team's press under its first 40 members, with how many more, in
    // the lists and the table alike.
    const team = app("app/(app)/team/team-people.tsx");
    expect(team).toContain("data-team-more={which}");
    // Its words are app.team's (fix F8: each translator names its part).
    expect(team).toContain('const t = useTranslations("app.team");');
    expect(team).toContain(
      'label={t("members.showRest", { count: w.hidden })}',
    );
    expect(team).toContain(
      'label={t("members.showRest", { count: wm.hidden })}',
    );
    // The pay table: a row a person.
    expect(app("packages/ui/data-table.tsx")).toMatch(
      /<tbody>\n\s*\{rows\.map\(/,
    );
  });
});
