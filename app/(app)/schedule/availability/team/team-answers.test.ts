import type { AvailabilityAnswer } from "@domain/availability";
import type { TeamMember } from "@domain/team";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TeamAvailabilityWeek } from "../../week";

// The team's availability as the page first draws it (the heavy pages, step
// 3), from one compact copy of the week: the hero, the phone's and the
// tablet's two lists, and the desktop's table, every person in each, with
// the words and the moments the server drew them with before. Drawn on the
// server, every message there; next/link is stood in for.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { TeamAnswers } = await import("./team-answers");
const { packTeamAnswers } = await import("./team-answers-pack");
const { teamAvailability } = await import("@domain/availability");
const { displayIsraeliMobile } = await import("@domain/phone");
const { buildTeam } = await import("@domain/team");
const { mergeWording } = await import("@domain/wording");
const { teamAnswers, teamInvites, teamMembers, teamToday } = await import(
  "@/app/design/shell/data"
);
const { demoWeek } = await import(
  "@/app/design/shell/schedule/availability/week"
);
const he = (await import("@/messages/he.json")).default;
const t = createTranslator({
  locale: "he",
  messages: he,
  namespace: "app.availability.team",
});

/** The twin's states (app/design/shell/schedule/availability/team/page.tsx). */
function twin(state?: string): TeamAvailabilityWeek {
  const { members } = buildTeam(teamMembers, teamInvites, teamToday);
  const answered = new Set(teamAnswers.map((answer) => answer.userId));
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
      state === "none" ? [] : teamAnswers,
      demoWeek.dueAt,
    ),
  };
}

/** The island for the week, every message there. */
function draw(data: TeamAvailabilityWeek, messages: object = he): string {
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
});
