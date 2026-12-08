import type { MessageTree } from "@domain/wording";
import { createElement, Fragment } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";

// The month's people on the pay screen (fix F3), drawn on the server as the
// page first is: one list for the phone and the tablet, each row a link to
// the person's own month, the tablet's column beside it, and the desktop's
// table, every shape read from one compact copy of the people. What a row
// and the column say is what they said when the server drew them from the
// people as they are: the same parts, the same words, the same numbers.
// next/link is stood in for, the row's `onNavigate` dropped, as a link's
// handler never reaches the HTML; and the address the screen is drawn at
// (`useSearchParams`), which alone chooses whom the column shows.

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

/** Whom the address the screen is drawn at names (`?person=`), if anyone. */
const address = vi.hoisted(() => ({ person: null as string | null }));

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      address.person === null ? {} : { person: address.person },
    ),
}));

const { PayPeople, chosenOf } = await import("./pay-people");
const { packPayPeople } = await import("./pay-pack");
const { PayDayList, PersonLine } = await import("./pay-parts");
const { dayRatesExtra, RatesList } = await import("./rates-parts");
const { payPaths } = await import("./pay-types");
const { demoPayMonth } = await import("@/app/design/shell/clock/pay/data");
const { NextIntlClientProvider, useTranslations } = await import("next-intl");
const he = (await import("@/messages/he.json")).default;

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(app)/clock/pay",
  he as MessageTree,
) as typeof he;

type Data = ReturnType<typeof demoPayMonth>;
type Person = Data["people"][number];

const provider = {
  locale: "he",
  timeZone: "Asia/Jerusalem",
  messages: routeWords,
} as unknown as Parameters<typeof NextIntlClientProvider>[0];

/** Something drawn as the browser's first HTML, every message there. */
function draw(node: ReturnType<typeof createElement>): string {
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
      node,
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

/**
 * The people's part of the screen, as the pay screen hands it the data, at an
 * address naming `person` (`?person=`), or nobody.
 */
function screen(data: Data, person: string | null = null): string {
  address.person = person;
  return draw(
    createElement(PayPeople, {
      pack: packPayPeople(data.people, data.month),
      month: data.month,
      amounts: data.amounts,
      restName: data.restName,
      paths: payPaths,
      hero: createElement("div", { "data-hero": "overlap" }),
      flatHero: createElement("div", { "data-hero": "flat" }),
    }),
  );
}

/** A row's line, drawn from the person as the server has them. */
function Line({ person, amounts }: { person: Person; amounts: boolean }) {
  const t = useTranslations("app.pay");
  return createElement(PersonLine, { person, t, amounts });
}

/** The column's rates and days, drawn from the person as the server has them. */
function Column({ person, amounts }: { person: Person; amounts: boolean }) {
  const t = useTranslations("app.pay");
  const tc = useTranslations("modules.time_clock");
  return createElement(
    Fragment,
    null,
    person.rates
      ? createElement(RatesList, {
          rates: person.rates,
          amounts,
          form: person.form,
          t,
          tc,
        })
      : null,
    createElement(PayDayList, {
      days: person.days,
      t,
      extra: person.rates
        ? dayRatesExtra(person.rates, person.days, t, tc)
        : undefined,
    }),
  );
}

const count = (html: string, part: string) => html.split(part).length - 1;

const MONTHS: [string, Data][] = [
  ["as it is", demoPayMonth()],
  ["amounts off", demoPayMonth(undefined, undefined, "off")],
  [
    "with days away",
    demoPayMonth(undefined, undefined, undefined, undefined, undefined, "1"),
  ],
];

describe("the pay screen's people", () => {
  it("draws one list for the phone and the tablet, a link to each person's month, and the table a row each", () => {
    for (const [what, data] of MONTHS) {
      const html = screen(data);
      expect(data.people.length, what).toBeGreaterThan(1);
      for (const person of data.people) {
        const href = `href="/clock/pay/${person.userId}?month=${data.month}"`;
        // Their row; and the chosen one's link to their page, beside it.
        expect(count(html, href), `${what} ${person.userId}`).toBe(
          person.userId === chosenOf(data.people, null)?.userId ? 2 : 1,
        );
      }
      // No row chooses by the address: the press does, from the tablet up.
      expect(html, what).not.toMatch(/href="[^"]*person=/);
      const body = html.slice(html.indexOf("<tbody"), html.indexOf("</tbody>"));
      expect(count(body, "<tr"), what).toBe(data.people.length);
      // The month's hero twice: over the list, and above the table.
      expect(count(html, 'data-hero="overlap"'), what).toBe(1);
      expect(count(html, 'data-hero="flat"'), what).toBe(1);
      // Nobody is said to be the current row until the page knows it is
      // beside the list: the server never says so (its bar is CSS's, below).
      expect(html, what).not.toContain("aria-current");
      // One column beside the list, which a phone never shows.
      expect(count(html, "<section"), what).toBe(1);
      expect(html, what).toMatch(/<section class="[^"]*hidden md:flex/);
    }
  });

  it("says on each row what it said when the server drew it from the people as they are", () => {
    for (const [what, data] of MONTHS) {
      const html = screen(data);
      for (const person of data.people) {
        const line = draw(
          createElement(Line, { person, amounts: data.amounts }),
        );
        expect(line.length, `${what} ${person.userId}`).toBeGreaterThan(20);
        expect(html, `${what} ${person.userId}`).toContain(
          `<span class="row-sub">${line}</span>`,
        );
      }
    }
  });

  it("shows beside the list the chosen person's rates and days, as the server drew them", () => {
    for (const [what, data] of MONTHS) {
      for (const person of data.people) {
        const html = screen(data, person.userId);
        const column = html.slice(html.indexOf("<section"));
        const drawn = draw(
          createElement(Column, { person, amounts: data.amounts }),
        );
        // Their every shift, its times among it.
        expect(person.days.length, `${what} ${person.userId}`).toBeGreaterThan(
          0,
        );
        const [day] = person.days;
        expect(drawn).toContain(`<span dir="ltr">${day?.in}–`);
        expect(column, `${what} ${person.userId}`).toContain(drawn);
        expect(column, `${what} ${person.userId}`).toContain(
          `href="/clock/pay/${person.userId}?month=${data.month}"`,
        );
      }
    }
  });

  it("chooses as the server does: the one asked for, else the first, and nobody with nobody listed", () => {
    const { people } = demoPayMonth();
    const [first, second] = people;
    if (!first || !second) throw new Error("people");
    expect(chosenOf(people, second.userId)).toBe(second);
    expect(chosenOf(people, "someone-else")).toBe(first);
    expect(chosenOf(people, null)).toBe(first);
    expect(chosenOf([], first.userId)).toBeNull();
    // A screen asked for nobody in its list shows the first beside it.
    const data = demoPayMonth();
    const html = screen(data, "someone-else");
    expect(html.slice(html.indexOf("<section"))).toContain(
      `href="/clock/pay/${first.userId}?month=${data.month}"`,
    );
  });

  it("shows beside the list whom the address names, and not the first", () => {
    // PayPeople takes no `selected` and keeps no person of its own: a page
    // drawn for one person and shown at an address naming another (Back
    // after another month, back from a person's page) is e2e's to prove
    // (payroll.spec.ts, the tablet's "whom the address names").
    const column = (html: string) => html.slice(html.indexOf("<section"));
    const data = demoPayMonth();
    const pageOf = (userId: string) =>
      `href="/clock/pay/${userId}?month=${data.month}"`;
    const [first, second] = data.people;
    if (!first || !second) throw new Error("people");
    const html = column(screen(data, second.userId));
    expect(html).toContain(pageOf(second.userId));
    expect(html).not.toContain(pageOf(first.userId));
  });

  it("marks the chosen person's row from the tablet up in the server's HTML, and only theirs", () => {
    // A row's opening tag: the stand-in link draws `href`, then
    // `aria-current` when there is one, then the class.
    const rowClass = (html: string, href: string) =>
      (
        html.match(new RegExp(`<a ${href}(?: [^>]*)? class="([^"]*)"`))?.[1] ??
        ""
      ).split(" ");
    // The bar (app/globals.css): row-current, and row-current-wide from md.
    const [bar, wideBar] = ["row-current", "row-current-wide"];
    for (const [what, data] of MONTHS) {
      const second = data.people[1];
      if (!second) throw new Error("people");
      for (const asked of [null, second.userId]) {
        const html = screen(data, asked);
        const chosen = chosenOf(data.people, asked);
        for (const person of data.people) {
          const href = `href="/clock/pay/${person.userId}\\?month=${data.month}"`;
          const row = rowClass(html, href);
          const where = `${what} ${asked} ${person.userId}`;
          // The row (the first link to their page) and its bar: from `md`
          // for the chosen one, by CSS, and never the bar everywhere.
          expect(row, where).toContain("list-row");
          expect(row.includes(wideBar), where).toBe(
            person.userId === chosen?.userId,
          );
          expect(row, where).not.toContain(bar);
        }
        // Still nobody said to be current: that waits for the page to know
        // the column is beside the list.
        expect(html, what).not.toContain("aria-current");
      }
    }
  });
});
