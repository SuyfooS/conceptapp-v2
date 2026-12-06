/**
 * A long list drawn in part: its first, and the rest one press away, drawn
 * from what the page already holds. The team's availability windows its two
 * lists and its table so (the heavy pages, step 3).
 */

/**
 * The first of a long list, the rest one press away. Everything while
 * `open`, or while the list holds at most `first + 1`: a single one left over
 * is drawn, never put behind a press that would take its place.
 */
export function firstShown<T>(
  list: readonly T[],
  open: boolean,
  first: number,
): { shown: readonly T[]; hidden: number; firstHidden: T | undefined } {
  if (open || list.length <= first + 1) {
    return { shown: list, hidden: 0, firstHidden: undefined };
  }
  return {
    shown: list.slice(0, first),
    hidden: list.length - first,
    firstHidden: list[first],
  };
}

/**
 * Two lists drawn one after the other, as a table's two groups: as many as
 * their own windows draw together (`firstShown` of each, closed), taken in
 * order, the first of `a` and then of `b`. So what a press adds always
 * starts right after the last row drawn, where the press was, and the two
 * shapes draw the same people whenever `a`'s own window holds nothing back.
 * Everything while `open`, or when neither window holds anything back; when
 * either does, at least 2 are held back, as each window holds back 2 or more.
 */
export function firstShownOfBoth<A, B>(
  a: readonly A[],
  b: readonly B[],
  open: boolean,
  first: number,
): {
  a: readonly A[];
  b: readonly B[];
  hidden: number;
  /** How many of the hidden are `a`'s. */
  hiddenA: number;
  firstHidden: A | B | undefined;
} {
  const drawn =
    firstShown(a, false, first).shown.length +
    firstShown(b, false, first).shown.length;
  const all = firstShown<A | B>([...a, ...b], open, drawn);
  const fromA = Math.min(all.shown.length, a.length);
  return {
    a: a.slice(0, fromA),
    b: b.slice(0, all.shown.length - fromA),
    hidden: all.hidden,
    hiddenA: a.length - fromA,
    firstHidden: all.firstHidden,
  };
}
