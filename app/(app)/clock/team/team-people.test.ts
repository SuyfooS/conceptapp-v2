import { formatHours } from "@domain/time-clock-format";
import type { MessageTree } from "@domain/wording";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";
import type { TeamHoursData } from "./team-types";

// Everyone's hours in the month on the team's hours (the heavy pages, step
// 2), drawn on the server as the page first is, from one compact copy of
// the people: the phone's and the tablet's list, and the desktop's table,
// each row leading to the person's month, with the words and numbers the
// server drew them with before. next/link is stood in for.

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onNavigate: _onNavigate,
    prefetch: _prefetch,
    ...rest
  }: {
    href: string;
    children: unknown;
    onNavigate?: unknown;
    prefetch?: unknown;
  }) => createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { TeamPeople } = await import("./team-people");
const { packTeamPeople } = await import("./team-pack");
const { demoTeamHours } = await import("@/app/design/shell/clock/team/data");
const he = (await import("@/messages/he.json")).default;

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(app)/clock/team",
  he as MessageTree,
) as typeof he;
const t = createTranslator({
  locale: "he",
  messages: he,
  namespace: "app.clock.team",
});

type Person = TeamHoursData["people"][number];

const provider = {
  locale: "he",
  timeZone: "Asia/Jerusalem",
  messages: routeWords,
} as unknown as Parameters<typeof NextIntlClientProvider>[0];

/** The people's part of the screen for a month, every message there. */
function draw(people: Person[], month: string): string {
  const missing: string[] = [];
  const html = renderToString(
    createElement(
      NextIntlClientProvider,
      {
        ...provider,
        onError: (error: Error) => {
          missing.push(error.message);
        },
      },
      createElement(TeamPeople, {
        pack: packTeamPeople(people),
        month,
        teamPath: "/clock/team",
      }),
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

const count = (html: string, part: string) => html.split(part).length - 1;

/** Text as React writes it into HTML. */
const escaped = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const FIXTURE: Person[] = [
  {
    userId: "00000000-0000-4000-a000-000000000004",
    name: "יואב לוי",
    former: false,
    minutes: 9_630,
    shifts: 22,
    breakMinutes: 330,
  },
  // Someone who left, with a month of hours.
  {
    userId: "00000000-0000-4000-a000-000000000009",
    name: "דנה לוי",
    former: true,
    minutes: 61,
    shifts: 1,
    breakMinutes: 0,
  },
  // Nobody named them, and nothing yet this month.
  {
    userId: "00000000-0000-4000-a000-000000000010",
    name: null,
    former: false,
    minutes: 0,
    shifts: 0,
    breakMinutes: 0,
  },
  {
    userId: "00000000-0000-4000-a000-000000000011",
    name: '"$1" <b>&',
    former: false,
    minutes: 480,
    shifts: 1,
    breakMinutes: 30,
  },
];

const MONTHS: [string, Person[], string][] = [
  ["the twin's", demoTeamHours.people, demoTeamHours.month],
  ["every edge", FIXTURE, "2026-10"],
];

describe("the team's people", () => {
  it("draw a link to each person's month in the list and in the table, and a table row each", () => {
    for (const [what, people, month] of MONTHS) {
      const html = draw(people, month);
      for (const person of people) {
        expect(
          count(html, `href="/clock/team/${person.userId}?month=${month}"`),
          `${what} ${person.userId}`,
        ).toBe(2);
      }
      expect(count(html, "<a "), what).toBe(people.length * 2);
      const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"));
      expect(count(body, "<tr"), what).toBe(people.length);
      expect(count(body, '<th scope="row"'), what).toBe(people.length);
      expect(html, what).toContain(
        `<caption class="sr-only">${t("title")}</caption>`,
      );
      expect(count(html, '<th scope="col"'), what).toBe(4);
      for (const column of ["name", "shifts", "breaks", "hours"] as const) {
        expect(html, `${what} ${column}`).toContain(
          `>${t(`columns.${column}`)}</th>`,
        );
      }
    }
  });

  it("say each person's name, whether they left or their shifts, their breaks and their hours", () => {
    for (const [what, people, month] of MONTHS) {
      const html = draw(people, month);
      for (const person of people) {
        const where = `${what} ${person.userId}`;
        const name = escaped(person.name ?? t("noName"));
        // Their name in the row and in the table's row header.
        expect(count(html, name), where).toBeGreaterThanOrEqual(2);
        // Their hours, read left to right, at the end of their own row in
        // the list (drawn first) and in their own row of the table.
        const link = `href="/clock/team/${person.userId}?month=${month}"`;
        const inList = html.indexOf(link);
        const inTable = html.indexOf(link, inList + 1);
        const hours = new RegExp(
          `<span dir="ltr"[^>]*>${formatHours(person.minutes)}</span>`,
        );
        expect(html.slice(inList, html.indexOf("</a>", inList)), where).toMatch(
          hours,
        );
        expect(
          html.slice(inTable, html.indexOf("</tr>", inTable)),
          where,
        ).toMatch(hours);
        expect(html, where).toContain(
          person.breakMinutes > 0
            ? `>${t("breakMinutes", { minutes: person.breakMinutes })}</td>`
            : `>${t("noBreak")}</td>`,
        );
        expect(html, where).toContain(`>${person.shifts}</td>`);
      }
      const former = people.filter((person) => person.former).length;
      // Who left, in the row's line and under their name in the table.
      expect(count(html, t("former")), what).toBe(former * 2);
      for (const person of people.filter((one) => !one.former)) {
        expect(html, `${what} ${person.userId}`).toContain(
          t("shifts", { count: person.shifts }),
        );
      }
    }
    // Nobody named: "בלי שם", twice.
    expect(count(draw(FIXTURE, "2026-10"), t("noName"))).toBe(2);
  });

  it("draw the list below the desktop and the table from it", () => {
    const html = draw(demoTeamHours.people, demoTeamHours.month);
    const list = /<div class="([^"]*)"[^>]*><a /.exec(html)?.[1] ?? "";
    expect(list.split(" ")).toContain("xl:hidden");
    expect(list.split(" ")).toContain("shadow-float");
    const table = html.slice(0, html.indexOf("<table"));
    const wrapper =
      /<div class="([^"]*)"[^>]*>$/.exec(table)?.[1]?.split(" ") ?? [];
    expect(wrapper).toContain("hidden");
    expect(wrapper).toContain("xl:block");
    expect(wrapper).not.toContain("xl:hidden");
  });

  it("draw nothing but the table's head for nobody", () => {
    const html = draw([], demoTeamHours.month);
    expect(count(html, "<a ")).toBe(0);
    expect(count(html, "<tbody></tbody>")).toBe(1);
  });
});
