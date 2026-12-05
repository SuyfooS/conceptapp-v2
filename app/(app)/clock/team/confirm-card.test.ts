import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CONFIRM_TITLE, entryTarget } from "./next-approval";
import type { EntryToConfirm } from "./team-types";

// The entries waiting for approval as the page first draws them
// (accessibility, part 5): each entry's words carry what the focus goes on
// to once another one is approved (`entryTarget`), the person's name and
// what waits read together, and the card's title its own mark. With more
// than six waiting, the five oldest and the press that draws the rest (the
// heavy pages, step 2). Drawn on the server; nothing is sent.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { ConfirmCard } = await import("./confirm-card");
const { packToConfirm } = await import("./team-pack");
const { demoManyToConfirm } = await import(
  "@/app/design/shell/clock/team/data"
);
const he = (await import("@/messages/he.json")).default;
const t = createTranslator({ locale: "he", messages: he });

const rows: EntryToConfirm[] = [
  {
    entryId: "68000000-0000-4000-a000-000000000031",
    userId: "00000000-0000-4000-a000-000000000004",
    name: "יואב לוי",
    date: "2026-11-05",
    what: "in",
    time: "09:14",
  },
  {
    entryId: "68000000-0000-4000-a000-000000000032",
    userId: "00000000-0000-4000-a000-000000000003",
    name: "נועה כהן",
    date: "2026-11-04",
    what: "both",
    time: "16:00–23:42",
  },
];

function draw(waiting: EntryToConfirm[]): string {
  const provider = {
    locale: "he",
    timeZone: "Asia/Jerusalem",
    messages: he,
  } as unknown as Parameters<typeof NextIntlClientProvider>[0];
  return renderToString(
    createElement(
      NextIntlClientProvider,
      provider,
      createElement(ConfirmCard, {
        pack: packToConfirm(waiting),
        confirm: async () => ({ ok: true as const }),
        teamPath: "/clock/team",
        viewOnly: false,
      }),
    ),
  );
}

/** The element `selector` (an attribute's) finds, up to its first closing tag of `tag`. */
function found(html: string, selector: string, tag: string): string {
  const [, attribute = "", value = ""] =
    /^\[([\w-]+)(?:="(.*)")?\]$/.exec(selector) ?? [];
  const mark = value ? `${attribute}="${value}"` : `${attribute}=""`;
  const at = html.indexOf(mark);
  if (at < 0) throw new Error(`nothing has ${mark}`);
  return html.slice(at, html.indexOf(`</${tag}>`, at));
}

describe("ConfirmCard", () => {
  it("marks each entry's words, the person's name and what waits", () => {
    const html = draw(rows);
    for (const row of rows) {
      const words = found(html, entryTarget(row.entryId), "div");
      expect(words).toContain(row.name ?? "");
      expect(words).not.toContain("<button");
    }
  });

  it("marks the card's title, which counts what waits", () => {
    const html = draw(rows);
    expect(found(html, CONFIRM_TITLE, "h2")).toContain(
      t("app.clock.team.confirm.title", { count: 2 }),
    );
  });

  it("draws nothing when nothing waits", () => {
    expect(draw([])).not.toContain("data-confirm-title");
    expect(draw([])).not.toContain("data-confirm-more");
  });
});

/** The entries drawn, by their words' marks, in order. */
const drawnIds = (html: string) =>
  [...html.matchAll(/data-confirm-target="([^"]+)"/g)].map(([, id = ""]) => id);

/** The press that draws the rest, whole, if it is there. */
const more = (html: string) =>
  /<button[^>]*data-confirm-more=""[^>]*>[\s\S]*?<\/button>/.exec(html)?.[0];

describe("ConfirmCard's first entries", () => {
  it("draws the five oldest of eight, in order, and the press for the other three", () => {
    expect(demoManyToConfirm).toHaveLength(8);
    const html = draw(demoManyToConfirm);
    expect(drawnIds(html)).toEqual(
      demoManyToConfirm.slice(0, 5).map((row) => row.entryId),
    );
    // The title counts every entry waiting, drawn or not.
    expect(found(html, CONFIRM_TITLE, "h2")).toContain(
      t("app.clock.team.confirm.title", { count: 8 }),
    );
    const button = more(html) ?? "";
    expect(button).toContain(
      `>${t("app.clock.team.confirm.showRest", { count: 3 })}</button>`,
    );
    expect(html.split("data-confirm-more").length - 1).toBe(1);
    // Nothing folds again, so nothing says it is open or closed; and showing
    // the rest is reading, ready at once.
    expect(button).not.toContain("aria-expanded=");
    expect(button).not.toContain(' disabled=""');
    expect(button).not.toContain("aria-busy=");
    // Under the list, not in it.
    expect(html.indexOf("data-confirm-more")).toBeGreaterThan(
      html.indexOf("</ul>"),
    );
  });

  it("puts two of seven behind the press, and never one alone", () => {
    const seven = draw(demoManyToConfirm.slice(0, 7));
    expect(drawnIds(seven)).toHaveLength(5);
    expect(more(seven)).toContain(
      `>${t("app.clock.team.confirm.showRest", { count: 2 })}</button>`,
    );
    // Six: the sixth is drawn, never a press that takes its place.
    const six = draw(demoManyToConfirm.slice(0, 6));
    expect(drawnIds(six)).toEqual(
      demoManyToConfirm.slice(0, 6).map((row) => row.entryId),
    );
    expect(more(six)).toBeUndefined();
    const five = draw(demoManyToConfirm.slice(0, 5));
    expect(drawnIds(five)).toHaveLength(5);
    expect(more(five)).toBeUndefined();
  });

  it("names each entry's approval and fix as before, and opens its own month", () => {
    const html = draw(demoManyToConfirm);
    for (const row of demoManyToConfirm.slice(0, 5)) {
      const name = row.name ?? "";
      expect(html).toContain(
        `aria-label="${t("app.clock.team.confirm.approveLabel", { name })}"`,
      );
      expect(html).toContain(
        `aria-label="${t("app.clock.team.confirm.fixLabel", { name })}"`,
      );
      expect(html).toContain(
        `href="/clock/team/${row.userId}?month=${row.date.slice(0, 7)}"`,
      );
    }
    // The oldest is from last month, and its fix opens that month.
    const [oldest] = demoManyToConfirm;
    expect(oldest?.date.slice(0, 7)).toBe("2026-10");
    expect(html).toContain(
      `href="/clock/team/${oldest?.userId}?month=2026-10"`,
    );
  });
});
