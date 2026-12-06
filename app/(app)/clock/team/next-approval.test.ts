import { describe, expect, it } from "vitest";
import {
  afterApproval,
  afterShowRest,
  CONFIRM_TITLE,
  entryTarget,
  refusalNow,
} from "./next-approval";

/*
 * Where a manager goes on once an entry they approved left the card with
 * the focus (accessibility, part 5): the next entry's words down, else the
 * nearest one up, else the card's title; never a "אישור", which Enter held
 * down would press too.
 */

describe("entryTarget", () => {
  it("finds an entry's words by its id", () => {
    expect(entryTarget("68000000-0000-4000-a000-000000000031")).toBe(
      '[data-confirm-target="68000000-0000-4000-a000-000000000031"]',
    );
  });

  it("keeps a quote or a backslash inside the attribute's value", () => {
    expect(entryTarget('a"b\\c')).toBe('[data-confirm-target="a\\"b\\\\c"]');
  });
});

describe("afterApproval", () => {
  it("tries the next entries down, then up, then the card's title", () => {
    expect(afterApproval(["a", "b", "c"], "b")).toEqual([
      entryTarget("c"),
      entryTarget("a"),
      CONFIRM_TITLE,
    ]);
    expect(afterApproval(["a", "b", "c"], "c")).toEqual([
      entryTarget("b"),
      entryTarget("a"),
      CONFIRM_TITLE,
    ]);
  });

  it("goes on to the next one down first, also one behind the press that draws the rest", () => {
    // The card draws the five oldest of eight (the heavy pages, step 2), and
    // its ids are every entry waiting: approving the fifth slides the sixth
    // in, in the same drawing, and the focus goes on to it, where it was.
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    expect(afterApproval(ids, "e")).toEqual([
      ...["f", "g", "h", "d", "c", "b", "a"].map(entryTarget),
      CONFIRM_TITLE,
    ]);
  });

  it("has only the card's title once the last one went", () => {
    // The card goes with it: the page's title takes the focus after this.
    expect(afterApproval(["a"], "a")).toEqual([CONFIRM_TITLE]);
  });
});

// The press that draws the rest, gone with the focus in it (the heavy
// pages, step 2): the entries that were behind it first, where it was.
describe("afterShowRest", () => {
  it("tries the first entry it drew, then the rest behind it, then up, then the card's title", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
    expect(afterShowRest(ids, 5)).toEqual([
      ...["f", "g", "h", "e", "d", "c", "b", "a"].map(entryTarget),
      CONFIRM_TITLE,
    ]);
  });

  it("goes on to the next one behind it once the first one behind it went too", () => {
    // Seven waiting, the focus on the press, and a list read again (the
    // app back in view) without "f", approved elsewhere: six are left, all
    // drawn, and the press goes. Its candidates are those of its last
    // drawing, the seven: "f" finds nothing, so "g", now where the press
    // was, has the focus, not the card's title five entries up.
    expect(afterShowRest(["a", "b", "c", "d", "e", "f", "g"], 5)).toEqual([
      ...["f", "g", "e", "d", "c", "b", "a"].map(entryTarget),
      CONFIRM_TITLE,
    ]);
  });

  it("has only the card's title with nothing waiting", () => {
    expect(afterShowRest([], 5)).toEqual([CONFIRM_TITLE]);
  });
});

// A refusal is said with the list it came back with (the third check): once
// the list is read again it is gone, so an old one is never drawn again
// where the card was, nor over another person's entry.
describe("refusalNow", () => {
  it("says why while the list it came back with is drawn", () => {
    const left: string[] = [];
    expect(refusalNow({ failure: "cancelled", list: left }, left)).toBe(
      "cancelled",
    );
  });

  it("says nothing once the list is read again, the same entries or others", () => {
    const refused = { failure: "cancelled", list: ["b"] };
    expect(refusalNow(refused, ["b"])).toBeNull();
    expect(refusalNow(refused, ["c"])).toBeNull();
    expect(refusalNow({ failure: "cancelled", list: [] }, [])).toBeNull();
  });

  it("says nothing with no refusal", () => {
    expect(refusalNow(null, [])).toBeNull();
  });
});
