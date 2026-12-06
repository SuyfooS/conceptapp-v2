import { type ComponentProps, createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The team's filter of the hiring files, for a screen reader and a keyboard
// (the heavy pages, step 4, after the second review): a choice that shows
// nobody is said as it is made, since its press says only that it is
// pressed; and "הצגת את כולם", which goes with the card it is in, leaves the
// focus on "כולם", the choice it made, never the page's body.

// Where the card's press sends the focus once it went, as it asks
// `useFocusWhenGone` while it draws: kept here to read. On the server the
// hook does nothing more (its effects never run), so nothing drawn changes.
const whenGone = vi.hoisted(() => [] as (() => readonly unknown[])[]);
vi.mock("@ui/use-focus-after", () => ({
  useFocusWhenGone: (_ref: unknown, candidates?: () => readonly unknown[]) => {
    if (candidates) whenGone.push(candidates);
  },
}));

const { CHOSEN, FileFilter, FileFilterChoice, FileFiltered, saysNobody } =
  await import("./file-filter");
const { PAGE_TITLE, focusWhenGone } = await import("@ui/focus-after");
const he = (await import("@/messages/he.json")).default;

const filter = he.app.team.file.filter;

/** The filter as the Team screen draws it, opened on `initial`, with nobody to show. */
const drawn = (initial: "all" | "missing") =>
  renderToString(
    createElement(
      FileFilter,
      { counts: { missing: 0, form101: 0 }, initial } as ComponentProps<
        typeof FileFilter
      >,
      createElement(FileFilterChoice, {
        label: filter.label,
        options: [
          { value: "all", label: filter.all },
          { value: "missing", label: filter.missing },
        ],
      }),
      createElement(
        FileFiltered,
        {
          empty: { missing: filter.emptyMissing, form101: filter.emptyMissing },
          showAll: filter.showAll,
        } as ComponentProps<typeof FileFiltered>,
        "the lists",
      ),
    ),
  );

/**
 * Where `focusWhenGone` puts the focus on a page that holds only what
 * `found` names, and the title: the selector it found.
 */
function landedOn(candidates: readonly unknown[], found: readonly string[]) {
  const page = {
    activeElement: null as Element | null,
    body: null,
    querySelectorAll: (selector: string): Element[] => {
      if (selector !== PAGE_TITLE && !found.includes(selector)) return [];
      const element = {
        selector,
        isConnected: true,
        getClientRects: () => ({ length: 1 }),
        matches: () => false,
        closest: () => null,
        hasAttribute: () => false,
        setAttribute: () => {},
        focus: () => {
          page.activeElement = element as unknown as Element;
        },
      };
      return [element as unknown as Element];
    },
  };
  const to = focusWhenGone(candidates as string[], { doc: page });
  return (to as unknown as { selector: string } | null)?.selector ?? null;
}

describe("a choice of the filter that shows nobody", () => {
  it("is said as it is made, once, and no other choice is", () => {
    const counts = { missing: 0, form101: 3 };
    expect(saysNobody("all", "missing", counts)).toBe(true);
    expect(saysNobody("form101", "missing", counts)).toBe(true);
    expect(saysNobody("missing", "form101", { missing: 0, form101: 0 })).toBe(
      true,
    );
    // Drawn again with the same choice: the screen opened on it, or drawn
    // anew for anything else.
    expect(saysNobody("missing", "missing", counts)).toBe(false);
    // A choice that shows someone, and everyone: their rows are there.
    expect(saysNobody("all", "form101", counts)).toBe(false);
    expect(saysNobody("missing", "all", counts)).toBe(false);
  });

  it("sends the focus from its way back to everyone on to the choice it made, not the page", () => {
    whenGone.length = 0;
    const html = drawn("missing");
    expect(html).toContain(filter.emptyMissing);
    expect(html).toContain(filter.showAll);
    const asked = whenGone.map((candidates) => candidates());
    expect(asked).toEqual([[CHOSEN]]);
    // Once it went, "כולם" is the pressed choice (`CHOSEN`): the focus goes
    // there, and only with nothing found the page's title.
    expect(landedOn(asked[0] ?? [], [CHOSEN])).toBe(CHOSEN);
    expect(landedOn(asked[0] ?? [], [])).toBe(PAGE_TITLE);
    // Under "כולם" no card, so nothing waits for the focus.
    whenGone.length = 0;
    const all = drawn("all");
    expect(all).not.toContain(filter.showAll);
    expect(all).toMatch(
      new RegExp(`<fieldset[^>]*>.*aria-pressed="true"[^>]*>${filter.all}<`),
    );
    expect(whenGone).toEqual([]);
  });
});
