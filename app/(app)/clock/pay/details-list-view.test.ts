import type { MessageTree } from "@domain/wording";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";

// Everyone's details for payroll on one screen (closing the pilot, PR 22),
// drawn on the server as a page first is, in Hebrew and English, from rows
// the app's own `payDetailsList` works out. It holds what each reader gets:
// a field only where they may change it, a wage field only where no wage is
// set and they may set one (never their own, never an owner's for someone
// who isn't one), nothing to type or press in a view, and what is missing
// said before anything is asked: who worked in the month apart from the
// rest of the team, as the month's card counts them. What a press sends is
// @domain/pay-details-list's `rowPlan`, and how a press goes is
// ./details-press's, each with its own tests.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { PayDetailsView } = await import("./details-list-view");
const { payDetailsList } = await import("@domain/pay-details-list");
const { DEFAULT_DETAILS } = await import("@domain/payroll-details");
const { NextIntlClientProvider, createTranslator } = await import("next-intl");
const he = (await import("@/messages/he.json")).default;

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(app)/clock/pay",
  he as MessageTree,
) as typeof he;
const en = (await import("@/messages/en.json")).default;

type Messages = typeof he;
type Data = Parameters<typeof PayDetailsView>[0]["data"];

const URI = "00000000-0000-4000-a000-000000000001";
const NOA = "00000000-0000-4000-a000-000000000003";
const MAYA = "00000000-0000-4000-a000-000000000004";
const GALIT = "00000000-0000-4000-a000-000000000002";
const names = { [URI]: "Uri", [NOA]: "Noa", [MAYA]: "Maya" };

const person = (userId: keyof typeof names, role: "owner" | "worker") => ({
  userId,
  name: names[userId],
  photo: null,
  form: "x" as const,
  role,
  active: true,
});

/** October at a business on 5 November, read by `reader`; who worked in it. */
function data(
  reader: {
    userId: string;
    role: "owner" | "accountant";
    viewOnly?: boolean;
  },
  worked: string[] = [],
  team: "all" | "owner" = "all",
): Data {
  const list = payDetailsList({
    people: [
      person(URI, "owner"),
      ...(team === "all"
        ? [person(NOA, "worker"), person(MAYA, "worker")]
        : []),
      {
        userId: GALIT,
        name: "Galit",
        photo: null,
        form: "f" as const,
        role: "accountant" as const,
        active: true,
      },
    ],
    details: new Map([[NOA, { ...DEFAULT_DETAILS, payrollNumber: "102" }]]),
    wages: new Map([
      [
        NOA,
        [
          {
            id: "w1",
            agorot: 3800,
            from: "2026-10-01",
            setAt: "2026-09-28T07:00:00.000Z",
            setBy: URI,
            note: null,
          },
        ],
      ],
    ]),
    periods: new Map(),
    worked: new Set(worked),
    away: new Set(),
    closed: [],
    month: "2026-10",
    today: "2026-11-05",
    reader: { viewOnly: false, ...reader },
  });
  return {
    month: "2026-10",
    today: "2026-11-05",
    from: list.from,
    closed: [],
    rows: list.rows,
    counts: list.counts,
    viewOnly: reader.viewOnly ?? false,
  };
}

const PATHS = {
  pay: "/clock/pay",
  team: "/clock/team",
  clock: "/clock",
  settings: "/manage/time_clock",
  file: "/clock/pay/export",
  details: "/clock/pay/details",
};

const never = async () => {
  throw new Error("nothing is sent while the page is drawn");
};

/** The screen as the server draws it, with no message missing. */
function draw(screen: Data, messages: Messages = routeWords): string {
  const missing: string[] = [];
  const provider = {
    locale: messages === en ? "en" : "he",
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
      createElement(PayDetailsView, {
        data: screen,
        paths: PATHS,
        note: async () => {},
        setDetails: never,
        setWage: never,
      }),
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

const words = (messages: Messages) =>
  createTranslator({ locale: "he", messages, namespace: "app.pay" });

/** Text as React writes it into HTML. */
const escaped = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");

/** The table's field named for the person, by its words. */
const field = (messages: Messages, kind: "numberOf" | "wageOf", name: string) =>
  `aria-label="${escaped(words(messages)(`everyone.${kind}`, { name }))}"`;

describe("the screen of everyone's details", () => {
  it("gives the owner a field where each may be typed, and their own row reads only", () => {
    for (const messages of [he, en]) {
      const html = draw(data({ userId: URI, role: "owner" }), messages);
      const t = words(messages);
      // Maya has neither: a field for both.
      expect(html).toContain(field(messages, "numberOf", "Maya"));
      expect(html).toContain(field(messages, "wageOf", "Maya"));
      // Noa's number may change; her wage is set, and changes on her page.
      expect(html).toContain(field(messages, "numberOf", "Noa"));
      expect(html).not.toContain(field(messages, "wageOf", "Noa"));
      // The only owner's own: nobody sets it here.
      expect(html).not.toContain(field(messages, "numberOf", "Uri"));
      expect(html).not.toContain(field(messages, "wageOf", "Uri"));
      expect(html).toContain(escaped(t("details.can.soleOwner")));
      // What is missing, before it is asked: Maya's number, in the team's
      // words (she has no shifts in October), and her wage.
      expect(html).toContain(escaped(t("everyone.noNumber", { count: 1 })));
      expect(html).not.toContain(
        escaped(t("beforePayroll.noNumber", { count: 1 })),
      );
      // The one main action, with nothing typed yet.
      expect(html).toContain(escaped(t("everyone.save", { count: 0 })));
      // Every number field reads left to right, and is marked with its row
      // and field, for the keyboard after a press.
      for (const input of html.match(/<input[^>]*>/g) ?? []) {
        expect(input).toContain('dir="ltr"');
        expect(input).toMatch(/data-row="[^"]+"/);
        expect(input).toMatch(/data-field="(number|wage)"/);
      }
      // What the focus reaches in the rows comes into view clear of the
      // dock floating over them (WCAG 2.4.11).
      expect(html).toContain(
        escaped("max-xl:[&_:is(a,input)]:scroll-mb-[calc("),
      );
      expect(html).toContain(escaped("xl:[&_:is(a,input)]:scroll-mb-"));
    }
  });

  it("never offers the accountant the owner's number or wage", () => {
    const html = draw(data({ userId: GALIT, role: "accountant" }));
    const t = words(he);
    expect(html).not.toContain(field(he, "numberOf", "Uri"));
    expect(html).not.toContain(field(he, "wageOf", "Uri"));
    expect(html).toContain(escaped(t("details.can.ownerOnly")));
    expect(html).toContain(field(he, "wageOf", "Maya"));
  });

  it("reads everything in a view, with nothing to type or press", () => {
    for (const messages of [he, en]) {
      const html = draw(
        data({ userId: GALIT, role: "accountant", viewOnly: true }),
        messages,
      );
      const t = words(messages);
      expect(html).not.toContain("<input");
      expect(html).not.toContain(escaped(t("everyone.save", { count: 0 })));
      expect(html).toContain(escaped(t("details.can.viewOnly")));
      // The wage set still reads, and what is missing is still said.
      expect(html).toContain("38.00");
      expect(html).toContain(escaped(t("everyone.noNumber", { count: 1 })));
    }
  });

  it("counts apart who worked in the month, as its card does, and the rest of the team", () => {
    for (const messages of [he, en]) {
      const t = words(messages);
      // Maya worked in October: the month's file lacks her number.
      const worked = draw(
        data({ userId: URI, role: "owner" }, [MAYA]),
        messages,
      );
      expect(worked).toContain(
        escaped(
          t("everyone.noNumberWorked", {
            count: 1,
            month: messages === en ? "October 2026" : "אוקטובר 2026",
          }),
        ),
      );
      expect(worked).not.toContain(
        escaped(t("everyone.noNumber", { count: 1 })),
      );
      // Two more without one, with no shifts in it: said apart.
      const more = data({ userId: URI, role: "owner" }, [MAYA]);
      const both: Data = {
        ...more,
        counts: { ...more.counts, noNumber: 3 },
      };
      expect(draw(both, messages)).toContain(
        escaped(t("everyone.noNumberRest", { count: 2 })),
      );
    }
  });

  it("says when everyone has both, and what to do on an empty team", () => {
    const all = data({ userId: URI, role: "owner" });
    const done: Data = {
      ...all,
      counts: { noNumber: 0, noNumberWorked: 0, noWage: 0 },
    };
    expect(draw(done)).toContain(escaped(words(he)("everyone.allSet")));
    const empty: Data = { ...all, rows: [], counts: done.counts };
    const html = draw(empty);
    expect(html).toContain(escaped(words(he)("everyone.empty.body")));
    expect(html).not.toContain("<input");
  });

  it("says what to do next to a team of only its owner, never that everyone is set", () => {
    for (const messages of [he, en]) {
      const t = words(messages);
      const html = draw(
        data({ userId: URI, role: "owner" }, [], "owner"),
        messages,
      );
      expect(html).toContain(escaped(t("everyone.empty.title")));
      expect(html).toContain(escaped(t("everyone.empty.body")));
      expect(html).not.toContain(escaped(t("everyone.allSet")));
      // The owner's own row still reads, with nothing to type or save.
      expect(html).toContain(escaped(t("details.can.soleOwner")));
      expect(html).not.toContain("<input");
      expect(html).not.toContain(escaped(t("everyone.save", { count: 0 })));
    }
  });
});
