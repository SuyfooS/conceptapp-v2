import { describe, expect, it } from "vitest";
import { firstShown, firstShownOfBoth } from "./first-shown";

// Long lists drawn in part (the heavy pages, step 3): the team's
// availability draws the first 40 of each list and of its table, the rest
// at one press, and a single one left over is drawn, never put behind a
// press that would take its place.

const FIRST = 40;

/** `n` items named by their place, from 1, with a prefix of their own. */
const items = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

describe("firstShown", () => {
  it("draws all of a list of up to one more than the first", () => {
    for (const n of [0, 1, FIRST, FIRST + 1]) {
      const list = items("p", n);
      expect(firstShown(list, false, FIRST), String(n)).toEqual({
        shown: list,
        hidden: 0,
        firstHidden: undefined,
      });
    }
  });

  it("draws the first of a longer list, the rest behind the press, at least 2", () => {
    const list = items("p", FIRST + 2);
    const { shown, hidden, firstHidden } = firstShown(list, false, FIRST);
    expect(shown).toEqual(list.slice(0, FIRST));
    expect(hidden).toBe(2);
    expect(firstHidden).toBe("p41");
    const long = firstShown(items("p", 270), false, FIRST);
    expect(long.shown).toHaveLength(FIRST);
    expect(long.hidden).toBe(230);
    expect(long.firstHidden).toBe("p41");
  });

  it("draws everything once open", () => {
    const list = items("p", 270);
    expect(firstShown(list, true, FIRST)).toEqual({
      shown: list,
      hidden: 0,
      firstHidden: undefined,
    });
  });

  it("does the same at another size", () => {
    expect(firstShown(items("p", 6), false, 5).hidden).toBe(0);
    const seven = firstShown(items("p", 7), false, 5);
    expect(seven.shown).toEqual(items("p", 5));
    expect(seven.hidden).toBe(2);
    expect(seven.firstHidden).toBe("p6");
    expect(firstShown(items("p", 7), true, 5).shown).toHaveLength(7);
  });
});

describe("firstShownOfBoth", () => {
  it("draws the measuring's 300 as the two lists do: everyone who hasn't sent, then 40 answers", () => {
    const missing = items("m", 29);
    const sent = items("s", 270);
    expect(firstShownOfBoth(missing, sent, false, FIRST)).toEqual({
      a: missing,
      b: sent.slice(0, 40),
      hidden: 230,
      hiddenA: 0,
      firstHidden: "s41",
    });
  });

  it("draws the twin's many: the 43 who haven't sent, then 37 answers", () => {
    const missing = items("m", 43);
    const sent = items("s", 44);
    expect(firstShownOfBoth(missing, sent, false, FIRST)).toEqual({
      a: missing,
      b: sent.slice(0, 37),
      hidden: 7,
      hiddenA: 0,
      firstHidden: "s38",
    });
  });

  it("draws as many as the lists early in a big team's week, all of them who haven't sent", () => {
    const missing = items("m", 250);
    const sent = items("s", 49);
    expect(firstShownOfBoth(missing, sent, false, FIRST)).toEqual({
      a: missing.slice(0, 80),
      b: [],
      hidden: 219,
      hiddenA: 170,
      firstHidden: "m81",
    });
  });

  it("draws the first 40 when nobody sent", () => {
    const missing = items("m", 300);
    const both = firstShownOfBoth(missing, [], false, FIRST);
    expect(both.a).toEqual(missing.slice(0, 40));
    expect(both.b).toEqual([]);
    expect(both.hidden).toBe(260);
    expect(both.hiddenA).toBe(260);
    expect(both.firstHidden).toBe("m41");
  });

  it("draws everything when neither list holds anything back", () => {
    for (const [m, s] of [
      [41, 41],
      [3, 26],
      [0, 39],
      [0, 0],
    ] as const) {
      const missing = items("m", m);
      const sent = items("s", s);
      expect(
        firstShownOfBoth(missing, sent, false, FIRST),
        `${m}+${s}`,
      ).toEqual({
        a: missing,
        b: sent,
        hidden: 0,
        hiddenA: 0,
        firstHidden: undefined,
      });
    }
  });

  it("draws everything once open", () => {
    const missing = items("m", 250);
    const sent = items("s", 49);
    expect(firstShownOfBoth(missing, sent, true, FIRST)).toEqual({
      a: missing,
      b: sent,
      hidden: 0,
      hiddenA: 0,
      firstHidden: undefined,
    });
  });

  it("holds back at least 2 whenever it holds back any, and draws as many as the two windows, in order", () => {
    for (let m = 0; m <= 90; m++) {
      for (let s = 0; s <= 90; s++) {
        const missing = items("m", m);
        const sent = items("s", s);
        const both = firstShownOfBoth(missing, sent, false, FIRST);
        const own =
          firstShown(missing, false, FIRST).shown.length +
          firstShown(sent, false, FIRST).shown.length;
        const where = `${m}+${s}`;
        expect(both.a.length + both.b.length, where).toBe(own);
        expect(both.hidden, where).toBe(m + s - own);
        expect(both.hidden === 0 || both.hidden >= 2, where).toBe(true);
        // Nothing held back exactly when neither list's own window does.
        expect(both.hidden === 0, where).toBe(m <= FIRST + 1 && s <= FIRST + 1);
        // Taken in order: all of `a` drawn before any of `b`.
        expect(both.a, where).toEqual(missing.slice(0, both.a.length));
        expect(both.b, where).toEqual(sent.slice(0, both.b.length));
        if (both.b.length > 0) expect(both.a.length, where).toBe(m);
        expect(both.hiddenA, where).toBe(m - both.a.length);
        // The first held back is the one right after the last drawn.
        expect(both.firstHidden, where).toBe(
          both.hidden === 0
            ? undefined
            : [...missing, ...sent][both.a.length + both.b.length],
        );
      }
    }
  });
});
