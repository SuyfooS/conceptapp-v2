import type { AvailabilityAnswer } from "@domain/availability";
import type { TeamMember } from "@domain/team";
import type { MessageTree } from "@domain/wording";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";
import type { TeamAvailabilityWeek } from "../../week";

// The team's availability as the page first draws it (the heavy pages, step
// 3), from one compact copy of the week: the hero, the phone's and the
// tablet's two lists, and the desktop's table, every person in each, with
// the words and the moments the server drew them with before; a list of
// more than 41 its first 40 and a press for the rest, and the table as many
// as the two lists together. Drawn on the server, every message there;
// next/link is stood in for.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { FIRST_SHOWN, rowTarget, ShowRest, TeamAnswers } = await import(
  "./team-answers"
);
const { packTeamAnswers } = await import("./team-answers-pack");
const { teamAvailability } = await import("@domain/availability");
const { displayIsraeliMobile } = await import("@domain/phone");
const { buildTeam } = await import("@domain/team");
const { mergeWording } = await import("@domain/wording");
const { teamAnswers, teamInvites, teamMembers, teamToday } = await import(
  "@/app/design/shell/data"
);
const { crowd, crowdAnswers } = await import(
  "@/app/design/shell/schedule/availability/team/crowd"
);
const { demoWeek } = await import(
  "@/app/design/shell/schedule/availability/week"
);
const he = (await import("@/messages/he.json")).default;

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(app)/schedule/availability/team",
  he as MessageTree,
) as typeof he;
const t = createTranslator({
  locale: "he",
  messages: he,
  namespace: "app.availability.team",
});

/** The twin's states (app/design/shell/schedule/availability/team/page.tsx). */
function twin(state?: string): TeamAvailabilityWeek {
  const many = state === "many";
  const { members } = buildTeam(
    many ? [...teamMembers, ...crowd] : teamMembers,
    teamInvites,
    teamToday,
  );
  const answers = many ? [...teamAnswers, ...crowdAnswers] : teamAnswers;
  const answered = new Set(answers.map((answer) => answer.userId));
  const team =
    state === "empty"
      ? []
      : state === "all"
        ? members.filter((member) => answered.has(member.userId))
        : members;
  return {
    week: demoWeek,
    team: teamAvailability(
      team,
      state === "none" ? [] : answers,
      demoWeek.dueAt,
    ),
  };
}

/** The island for the week, every message there. */
function draw(
  data: TeamAvailabilityWeek,
  messages: object = routeWords,
): string {
  const missing: string[] = [];
  const provider = {
    locale: "he",
    timeZone: "Asia/Jerusalem",
    messages,
    onError: (error: Error) => {
      missing.push(error.message);
    },
  } as unknown as Parameters<typeof NextIntlClientProvider>[0];
  const html = renderToString(
    createElement(
      NextIntlClientProvider,
      provider,
      createElement(TeamAnswers, { pack: packTeamAnswers(data) }),
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

const count = (html: string, part: string) => html.split(part).length - 1;

/** What a part of the HTML reads as: its text, as the browser shows it. */
const text = (html: string) =>
  html
    .replaceAll("<!-- -->", "")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

/** From the first `start` to the first `end` after it, both included. */
function part(html: string, start: string, end: string): string {
  const at = html.indexOf(start);
  if (at < 0) throw new Error(`nothing has ${start}`);
  const to = html.indexOf(end, at);
  if (to < 0) throw new Error(`nothing ends ${start}`);
  return html.slice(at, to + end.length);
}

const missingList = (html: string) =>
  part(html, `<ul aria-label="${t("missing.title")}">`, "</ul>");
const sentList = (html: string) =>
  part(html, `<ul aria-label="${t("sent.title")}">`, "</ul>");
const tableBody = (html: string) => part(html, "<tbody>", "</tbody>");
/** Each row of the table's body, in order. */
const tableRows = (html: string) =>
  tableBody(html)
    .split("<tr>")
    .slice(1)
    .map((row) => row.slice(0, row.indexOf("</tr>")));
/** Each item of a list, in order. */
const items = (list: string) =>
  list
    .split("<li")
    .slice(1)
    .map((item) => item.slice(0, item.indexOf("</li>")));

/** The press of a window (`data-team-more`), its element up to its end. */
function pressElement(html: string, which: string): string {
  const found = new RegExp(
    `<button[^>]*data-team-more="${which}"[^>]*>[\\s\\S]*?</button>`,
  ).exec(html);
  if (!found) throw new Error(`no press ${which}`);
  return found[0];
}

/** What a window's press says. */
const press = (html: string, which: string) => text(pressElement(html, which));

/**
 * A team of `missing` who haven't sent and `sent` who have, in that order,
 * for the demo week.
 */
function teamOf(missing: number, sent: number): TeamAvailabilityWeek {
  const person = (userId: string): TeamMember => ({
    userId,
    name: `Name ${userId}`,
    phone: "+972501112233",
    role: "worker",
    photo: null,
    addressForm: null,
  });
  const members = [
    ...Array.from({ length: missing }, (_, i) => person(`m-${i + 1}`)),
    ...Array.from({ length: sent }, (_, i) => person(`s-${i + 1}`)),
  ];
  const answers: AvailabilityAnswer[] = members.slice(missing).map((one) => ({
    userId: one.userId,
    note: null,
    updatedAt: "2026-10-27T09:12:00.000Z",
    ranges: [{ day: "2026-11-01", start: "09:00", end: "17:00" }],
  }));
  return {
    week: demoWeek,
    team: teamAvailability(members, answers, demoWeek.dueAt),
  };
}

const SENT_BAR = '"h-1.5 min-w-0 flex-1 rounded-full bg-accent-ink"';
const MISSING_BAR = '"h-1.5 min-w-0 flex-1 rounded-full bg-accent-ink/30"';

const nameOf = (userId: string) =>
  teamMembers.find((member) => member.userId === userId)?.name ?? "";

describe("TeamAnswers", () => {
  it("draws every person in each shape: the lists, the table, the hero's bar", () => {
    const data = twin();
    const html = draw(data);
    const { missing, sent } = data.team;
    expect(missing.map((m) => m.userId)).toEqual(["omer", "shira"]);
    expect(sent).toHaveLength(5);
    expect(items(missingList(html))).toHaveLength(missing.length);
    expect(items(sentList(html))).toHaveLength(sent.length);
    const rows = tableRows(html);
    expect(rows).toHaveLength(missing.length + sent.length);
    // Everyone who hasn't sent first, then the answers, each in its order.
    expect(rows.map((row) => text(row))).toEqual(
      [...missing, ...sent].map((person) =>
        expect.stringContaining(person.name ?? ""),
      ),
    );
    rows.slice(0, missing.length).forEach((row) => {
      expect(row).toContain(t("notSent"));
    });
    items(missingList(html)).forEach((item, i) => {
      expect(text(item)).toContain(missing[i]?.name);
    });
    items(sentList(html)).forEach((item, i) => {
      expect(text(item)).toContain(sent[i]?.name);
    });
    expect(count(html, SENT_BAR)).toBe(sent.length);
    expect(count(html, MISSING_BAR)).toBe(missing.length);
  });

  it("switches the shapes by width as before", () => {
    const html = draw(twin());
    // The lists below 1280px, the table from it up; the missing list lifted
    // over the hero.
    expect(html).toContain("relative z-10 mx-3 -mt-11 xl:hidden");
    expect(count(html, "xl:hidden")).toBeGreaterThanOrEqual(2);
    expect(part(html, "<section", ">")).toContain("xl:hidden");
    expect(html).toMatch(/<section[^>]*class="[^"]*hidden xl:flex/);
    expect(html.indexOf(t("everyone"))).toBeGreaterThan(
      html.indexOf(sentList(html)),
    );
  });

  it("shows at most six faces of those who haven't sent", () => {
    const data = twin("none");
    expect(data.team.missing).toHaveLength(7);
    const html = draw(data);
    // The stack, up to the hero's bar: its faces are the only avatars there.
    const stack = part(
      html,
      "hidden shrink-0 xl:flex",
      'class="mt-4 flex gap-1"',
    );
    expect(count(stack, 'class="avatar ')).toBe(6);
  });

  it("says when each answer was sent, as the server read it in the business's zone", () => {
    const html = draw(twin());
    // Noa sent on 27 October at 09:12 UTC: 11:12 in Israel, winter time.
    const noa = items(sentList(html)).find((item) =>
      text(item).includes(nameOf("noa")),
    );
    expect(text(noa ?? "")).toContain(
      text(t.markup("sentAt", { date: "27.10", time: "11:12", ltr: (c) => c })),
    );
    // Yoav after the due moment: late, in the list and in the table.
    const yoav = items(sentList(html)).find((item) =>
      text(item).includes(nameOf("yoav")),
    );
    expect(text(yoav ?? "")).toContain(
      text(t.markup("sentAt", { date: "28.10", time: "21:05", ltr: (c) => c })),
    );
    expect(yoav).toContain(t("late"));
    const yoavRow = tableRows(html).find((row) =>
      text(row).includes(nameOf("yoav")),
    );
    expect(yoavRow).toContain(t("late"));
    expect(count(html, `>${t("late")}<`)).toBe(2);
    // The due moment in the hero: Wednesday 28 October at 18:00.
    expect(text(html)).toContain(
      text(
        t.markup("due", {
          day: he.app.availability.weekdays.wed,
          date: "28.10",
          time: "18:00",
          ltr: (c) => c,
        }),
      ),
    );
  });

  it("draws each day's hours, two on a day joined in the list, and a note in both shapes", () => {
    const html = draw(twin());
    const sent = sentList(html);
    expect(text(sent)).toContain("09:00–17:00");
    // Yoav's Monday: two ranges in a line.
    expect(text(sent)).toContain("12:00–16:00, 18:00–23:00");
    // The table stacks them, one under another.
    const yoavRow =
      tableRows(html).find((row) => text(row).includes(nameOf("yoav"))) ?? "";
    expect(text(yoavRow)).toContain("12:00–16:0018:00–23:00");
    // Maya sent no hours: the list says so, and each of the table's days.
    expect(text(sent)).toContain(t("noHours"));
    const mayaRow =
      tableRows(html).find((row) => text(row).includes(nameOf("maya"))) ?? "";
    expect(
      count(mayaRow, `<span class="sr-only">${t("noHoursDay")}</span>`),
    ).toBe(7);
    expect(count(mayaRow, '<span aria-hidden="true">–</span>')).toBe(7);
    // Noa's note, in the list and in the table.
    const note = t("note", { note: "מבחן ביום שלישי בבוקר" });
    expect(count(html, note)).toBe(2);
  });

  it("calls someone who hasn't sent, from the list and from the table", () => {
    const html = draw(twin());
    const shira = teamMembers.find((member) => member.userId === "shira");
    if (!shira?.phone || !shira.name) throw new Error("shira");
    const number = displayIsraeliMobile(shira.phone);
    const call = t("call", { name: shira.name });
    const item =
      items(missingList(html)).find((one) =>
        text(one).includes(shira.name ?? ""),
      ) ?? "";
    expect(item).toContain(`href="tel:${shira.phone}"`);
    expect(item).toContain(`aria-label="${call}"`);
    expect(item).toContain(`title="${call}"`);
    // Her role and her number under her name.
    expect(text(item)).toContain(`${he.app.team.roles.worker} · ${number}`);
    const row =
      tableRows(html).find((one) => text(one).includes(shira.name ?? "")) ?? "";
    expect(row).toContain(`href="tel:${shira.phone}"`);
    expect(row).toContain(
      `aria-label="${t("callNumber", { number, name: shira.name })}"`,
    );
    expect(row).not.toContain("title=");
    expect(text(row)).toContain(number);
  });

  it("names roles in the business's words, in both shapes", () => {
    const renamed = mergeWording(he as never, {
      "app.team.roles.worker": "צוות הבר",
    });
    const html = draw(twin(), renamed);
    const shiraItem =
      items(missingList(html)).find((one) =>
        text(one).includes(nameOf("shira")),
      ) ?? "";
    expect(text(shiraItem)).toContain("צוות הבר · ");
    const shiraRow =
      tableRows(html).find((one) => text(one).includes(nameOf("shira"))) ?? "";
    expect(text(shiraRow)).toContain("צוות הבר");
    const noaRow =
      tableRows(html).find((one) => text(one).includes(nameOf("noa"))) ?? "";
    expect(text(noaRow)).toContain("צוות הבר");
    expect(html).not.toContain(he.app.team.roles.worker);
  });

  it("says so when there is no team, and draws no list", () => {
    const html = draw(twin("empty"));
    expect(text(html)).toContain(t("noTeam"));
    expect(text(html)).toContain(t("noTeamHint"));
    expect(html).not.toContain("<ul");
    expect(html).not.toContain("<table");
    expect(html).not.toContain(SENT_BAR);
  });

  it("says when everyone sent", () => {
    const html = draw(twin("all"));
    expect(text(html)).toContain(t("missing.empty"));
    expect(text(html)).toContain(t("entry.allSent"));
    expect(html).not.toContain(`<ul aria-label="${t("missing.title")}">`);
    expect(tableRows(html)).toHaveLength(5);
  });

  it("says when nobody sent yet, in the card and under the table", () => {
    const html = draw(twin("none"));
    const empty = text(
      t.markup("sent.empty", {
        day: he.app.availability.weekdays.wed,
        time: "18:00",
        ltr: (c) => c,
      }),
    );
    expect(text(html).split(empty).length - 1).toBe(2);
    expect(html).not.toContain(`<ul aria-label="${t("sent.title")}">`);
    expect(tableRows(html)).toHaveLength(7);
  });

  it("draws a person with no name, a photo, and no phone as the server did", () => {
    const week = demoWeek;
    const members: TeamMember[] = [
      {
        userId: "a",
        name: null,
        phone: null,
        role: "worker",
        photo: "https://example.com/a.jpg",
        addressForm: null,
      },
      {
        userId: "b",
        name: null,
        phone: "+972501112233",
        role: "manager",
        photo: null,
        addressForm: null,
      },
    ];
    const answers: AvailabilityAnswer[] = [
      {
        userId: "b",
        note: null,
        updatedAt: "2026-10-27T09:12:00.000Z",
        ranges: [{ day: "2026-11-01", start: "22:00", end: "06:00" }],
      },
    ];
    const html = draw({
      week,
      team: teamAvailability(members, answers, week.dueAt),
    });
    const item = items(missingList(html))[0] ?? "";
    expect(text(item)).toContain(he.app.team.noName);
    expect(item).toContain("https://example.com/a.jpg");
    expect(item).not.toContain("tel:");
    expect(text(item)).toContain(he.app.team.roles.worker);
    expect(text(item)).not.toContain(" · ");
    expect(text(sentList(html))).toContain("22:00–06:00");
  });

  describe("long lists", () => {
    it("draws 40 of each list on the twin's many, and a press for the rest", () => {
      const data = twin("many");
      expect(data.team.counts).toEqual({ sent: 44, missing: 43 });
      const html = draw(data);
      expect(text(html)).toContain(
        he.app.availability.team.progress
          .replace("{sent}", "44")
          .replace("{total}", "87"),
      );
      expect(count(missingList(html), "data-team-row=")).toBe(40);
      expect(count(sentList(html), "data-team-row=")).toBe(40);
      expect(press(html, "missing")).toBe(t("missing.showRest", { count: 3 }));
      expect(press(html, "sent")).toBe(t("sent.showRest", { count: 4 }));
      expect(press(html, "missing")).toBe("הצגת עוד 3 שלא שלחו");
      expect(press(html, "sent")).toBe("הצגת עוד 4 תשובות");
      // The first of each list, in its order.
      const missing = items(missingList(html));
      data.team.missing.slice(0, 40).forEach((person, i) => {
        expect(missing[i]).toContain(`data-team-row="${person.userId}"`);
      });
      const sent = items(sentList(html));
      data.team.sent.slice(0, 40).forEach((person, i) => {
        expect(sent[i]).toContain(`data-team-row="${person.userId}"`);
      });
    });

    it("draws the twin's many in the table as the two lists together: the 43 who haven't sent, then 37 answers", () => {
      const data = twin("many");
      const html = draw(data);
      const rows = tableRows(html);
      expect(rows).toHaveLength(80);
      const order = [...data.team.missing, ...data.team.sent.slice(0, 37)];
      rows.forEach((row, i) => {
        expect(row).toContain(`data-team-row="${order[i]?.userId}"`);
        expect(row.includes(t("notSent"))).toBe(i < 43);
      });
      expect(press(html, "everyone")).toBe("הצגת עוד 7 תשובות");
    });

    it("puts each press in its own card, right under the last row drawn", () => {
      const html = draw(twin("many"));
      const missingEnd =
        html.indexOf(missingList(html)) + missingList(html).length;
      const sentEnd = html.indexOf(sentList(html)) + sentList(html).length;
      const tableEnd = html.indexOf("</table>") + "</table>".length;
      // Each press comes right after the end of its rows: only its own
      // wrapper between them.
      for (const [which, at] of [
        ["missing", missingEnd],
        ["sent", sentEnd],
        ["everyone", tableEnd],
      ] as const) {
        const between = html.slice(
          at,
          html.indexOf(`data-team-more="${which}"`),
        );
        expect(between, which).toMatch(/^<div class="[^"]*"><button[^>]*$/);
      }
      // A full-width press, 44 px tall (Button's md), and no aria-expanded.
      for (const which of ["missing", "sent", "everyone"]) {
        const button = pressElement(html, which);
        expect(button).toContain("min-h-11");
        expect(button).toContain("w-full");
      }
      expect(html).not.toContain("aria-expanded");
      // Not busy until pressed: no spinner, nothing dimmed.
      const idle = pressElement(html, "sent");
      expect(idle).not.toContain(" aria-disabled=");
      expect(idle).not.toContain(" aria-busy=");
      expect(idle).not.toContain("<svg");
    });

    it("keeps the press focusable while it draws: busy, dimmed, never disabled, as step 2's", () => {
      // `disabled` (Button's `loading`) would drop the focus to the page
      // until the rest are drawn: `aria-disabled` keeps it on the press.
      const label = t("sent.showRest", { count: 9 });
      const html = renderToString(
        createElement(ShowRest, {
          which: "sent",
          label,
          firstHidden: "someone",
          showing: true,
          onShow: () => {},
        }),
      );
      const button = pressElement(html, "sent");
      expect(button).toContain('aria-disabled="true"');
      expect(button).toContain('aria-busy="true"');
      expect(button).not.toContain(" disabled=");
      // Its spinner, then the same words.
      expect(button).toContain('<svg viewBox="0 0 24 24" aria-hidden="true"');
      expect(text(button)).toBe(label);
    });

    it("says how many of a big team's hidden rows haven't sent, early in the week", () => {
      const html = draw(teamOf(250, 49));
      expect(count(missingList(html), "data-team-row=")).toBe(40);
      expect(count(sentList(html), "data-team-row=")).toBe(40);
      expect(tableRows(html)).toHaveLength(80);
      expect(press(html, "everyone")).toBe(
        t("showEveryone", { count: 219, missing: 170 }),
      );
      expect(press(html, "everyone")).toBe(
        "הצגת עוד 219 מהצוות, 170 מהם עוד לא שלחו",
      );
      expect(press(html, "missing")).toBe("הצגת עוד 210 שלא שלחו");
      expect(press(html, "sent")).toBe("הצגת עוד 9 תשובות");
    });

    it("says how many haven't sent when nobody sent yet", () => {
      const html = draw(teamOf(60, 0));
      expect(tableRows(html)).toHaveLength(40);
      expect(press(html, "everyone")).toBe("הצגת עוד 20 שלא שלחו");
      expect(press(html, "missing")).toBe("הצגת עוד 20 שלא שלחו");
      expect(html).not.toContain('data-team-more="sent"');
    });

    it("draws a list of 41 whole, and puts 2 of 42 behind the press", () => {
      for (const [missing, sent, which] of [
        [42, 0, "missing"],
        [0, 42, "sent"],
      ] as const) {
        const html = draw(teamOf(missing, sent));
        const list = which === "missing" ? missingList(html) : sentList(html);
        expect(count(list, "data-team-row="), which).toBe(FIRST_SHOWN);
        expect(press(html, which)).toBe(t(`${which}.showRest`, { count: 2 }));
        expect(tableRows(html)).toHaveLength(40);
        expect(press(html, "everyone")).toBe(
          t(`${which}.showRest`, { count: 2 }),
        );
      }
      for (const [missing, sent] of [
        [41, 0],
        [0, 41],
        [41, 41],
      ] as const) {
        const html = draw(teamOf(missing, sent));
        expect(html, `${missing}+${sent}`).not.toContain("data-team-more");
        expect(tableRows(html)).toHaveLength(missing + sent);
      }
    });

    it("draws the pilot's teams whole, with no press: the 30 measuring's and 39 answers", () => {
      for (const [missing, sent] of [
        [3, 26],
        [0, 39],
        [2, 36],
      ] as const) {
        const html = draw(teamOf(missing, sent));
        expect(html, `${missing}+${sent}`).not.toContain("data-team-more");
        if (missing > 0) {
          expect(count(missingList(html), "data-team-row=")).toBe(missing);
        }
        expect(count(sentList(html), "data-team-row=")).toBe(sent);
        expect(tableRows(html)).toHaveLength(missing + sent);
      }
      for (const state of [undefined, "late", "none", "all", "empty"]) {
        expect(draw(twin(state)), String(state)).not.toContain(
          "data-team-more",
        );
      }
    });

    it("marks every row drawn, in the lists and the table, for the focus after a press", () => {
      for (const state of [undefined, "many"]) {
        const html = draw(twin(state));
        const lists = missingList(html) + sentList(html);
        expect(count(lists, "<li"), String(state)).toBe(
          count(lists, "data-team-row="),
        );
        expect(count(html, '<th scope="row"')).toBe(
          html.match(/<th scope="row"[^>]*data-team-row="/g)?.length,
        );
        expect(count(html, '<th scope="row"')).toBe(tableRows(html).length);
      }
    });

    it("finds a row by its id, whatever the id holds", () => {
      expect(rowTarget("noa")).toBe('[data-team-row="noa"]');
      expect(rowTarget('a"b\\c')).toBe('[data-team-row="a\\"b\\\\c"]');
      expect(rowTarget("68000000-0000-4000-a000-000000000006")).toBe(
        '[data-team-row="68000000-0000-4000-a000-000000000006"]',
      );
    });
  });
});
