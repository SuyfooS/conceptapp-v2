import type { TimeEntry } from "./time-clock";

/**
 * A business's hours read once for everything that asks on one request (the
 * measuring plan's fix F4): the pay screen's month, the hours engine's
 * window of it and of the month before (its closed comparison), Today's pay
 * card, the file for payroll. Each asks for [from, to) as
 * `getTimeEntries` (packages/db/time-clock.ts) answers it: the live entries
 * that start in it, after those still open that started before it, oldest
 * first by `clock_in` then `id`. Here the span asked is read only where no
 * earlier ask of the same request already reads it (`spansMissing`), and
 * every answer is cut from what was read, so a row is read once whatever the
 * asks overlap. Pure: the reads are given (`HoursReads`).
 */

/** An instant's span, `[from, to)`, in milliseconds. */
export type Span = { from: number; to: number };

/** What the window reads, each a read of the business's live entries (one person's, when the reads are). */
export type HoursReads = {
  /** Every entry still open, oldest first: at most one a person (`time_entries_no_overlap`). */
  open: () => Promise<readonly TimeEntry[]>;
  /** The entries that start in [from, to), oldest first by `clock_in` then `id`. */
  between: (from: Date, to: Date) => Promise<readonly TimeEntry[]>;
};

/**
 * The parts of `want` that none of `have` covers, oldest first. Spans are
 * half-open, so two that touch leave nothing between them; an empty or
 * backwards `want` misses nothing.
 */
export function spansMissing(have: readonly Span[], want: Span): Span[] {
  if (want.to <= want.from) return [];
  const missing: Span[] = [];
  let at = want.from;
  const sorted = [...have]
    .filter((span) => span.to > span.from)
    .sort((a, b) => a.from - b.from);
  for (const span of sorted) {
    if (span.from >= want.to) break;
    if (span.from > at) missing.push({ from: at, to: span.from });
    at = Math.max(at, span.to);
    if (at >= want.to) return missing;
  }
  if (at < want.to) missing.push({ from: at, to: want.to });
  return missing;
}

/** The shortest slice `slicesOf` cuts: a week, so a short span stays one read. */
export const LEAST_SLICE_MS = 7 * 24 * 3_600_000;

/**
 * `span` cut into slices read side by side (the measuring's fix F6): as many
 * as fit `least` each, at least one and at most `most`, of whole
 * milliseconds, half-open, one after the other, the last ending at
 * `span.to`. An entry starts in one slice alone, and at a slice's edge the
 * database (which keeps microseconds) and `startsIn` (which reads the
 * millisecond) put it on the same side, since the edge is a whole
 * millisecond. An empty or backwards span is no slice.
 */
export function slicesOf(
  span: Span,
  most: number,
  least = LEAST_SLICE_MS,
): Span[] {
  const length = span.to - span.from;
  if (length <= 0) return [];
  const cap = Number.isFinite(most) && most >= 1 ? Math.floor(most) : 1;
  const count = Math.max(1, Math.min(cap, Math.floor(length / least)));
  const size = Math.floor(length / count);
  return Array.from({ length: count }, (_, index) => ({
    from: span.from + index * size,
    to: index === count - 1 ? span.to : span.from + (index + 1) * size,
  }));
}

/** Whether an entry starts in [from, to): by its instant, as the database compares it with a whole millisecond. */
const startsIn = (entry: TimeEntry, from: number, to: number) => {
  const at = Date.parse(entry.clockIn);
  return at >= from && at < to;
};

/**
 * The entries of [from, to) as `getTimeEntries` answers them, from what was
 * read: those of `open` that started before the span (or before `to`, for a
 * span that ends before it starts), then the entries of `parts` that start
 * in it, the parts oldest first. Each part holds the entries that start in
 * its own span, so parts that don't overlap hold each entry once, and an
 * open entry that starts in the span is among them rather than `open`'s.
 * An entry that comes twice all the same (its start moved between two
 * reads) is kept once, as first read.
 */
export function entriesOfSpan(
  open: readonly TimeEntry[],
  parts: readonly { span: Span; entries: readonly TimeEntry[] }[],
  span: Span,
): TimeEntry[] {
  const before = Math.min(span.from, span.to);
  const earlier = open.filter((entry) => Date.parse(entry.clockIn) < before);
  const within = [...parts]
    .filter((part) => part.span.to > span.from && part.span.from < span.to)
    .sort((a, b) => a.span.from - b.span.from)
    .flatMap((part) =>
      part.entries.filter((entry) => startsIn(entry, span.from, span.to)),
    );
  const seen = new Set<string>();
  return [...earlier, ...within].filter((entry) => {
    if (seen.has(entry.id)) return false;
    seen.add(entry.id);
    return true;
  });
}

/**
 * The window: `entries(from, to)` answers as `getTimeEntries(from, to)`
 * does, reading only the spans no earlier ask started to read, and the open
 * entries once. Asks may come at once (`Promise.all`): each takes the reads
 * already started and starts the rest before it waits, so two asks never
 * read the same span. A read that fails fails every ask that waits on it.
 * With `slices`, each span not read yet is read as that many slices at most
 * (`slicesOf`), all started at once: a business's months of hours come in
 * parallel pages rather than one page after another (fix F6).
 */
export function hoursWindow(
  reads: HoursReads,
  { slices = 1 }: { slices?: number } = {},
): {
  entries: (from: Date, to: Date) => Promise<TimeEntry[]>;
} {
  const parts: { span: Span; entries: Promise<readonly TimeEntry[]> }[] = [];
  let open: Promise<readonly TimeEntry[]> | null = null;
  return {
    entries: async (from, to) => {
      const span = { from: from.getTime(), to: to.getTime() };
      open ??= reads.open();
      for (const gap of spansMissing(
        parts.map((part) => part.span),
        span,
      )) {
        for (const slice of slicesOf(gap, slices)) {
          parts.push({
            span: slice,
            entries: reads.between(new Date(slice.from), new Date(slice.to)),
          });
        }
      }
      const needed = parts.filter(
        (part) => part.span.to > span.from && part.span.from < span.to,
      );
      const [openNow, ...read] = await Promise.all([
        open,
        ...needed.map((part) => part.entries),
      ]);
      return entriesOfSpan(
        openNow,
        needed.map((part, index) => ({
          span: part.span,
          entries: read[index] ?? [],
        })),
        span,
      );
    },
  };
}
