/** A clock entry as the department screen matches it to a shift. */
export type Punch = {
  userId: string;
  clockIn: string;
  clockOut: string | null;
};

/** How long before a shift's start a clock-in still counts as its own. */
export const EARLY_MS = 2 * 3_600_000;

/**
 * The punch for one placement on the schedule: the person's, clocked in
 * from two hours before the shift's start until its end, the earliest.
 * Undefined when they haven't clocked in for it.
 */
export function punchFor<P extends Punch>(
  entries: readonly P[],
  placement: { userId: string; start: string; end: string },
): P | undefined {
  const start = Date.parse(placement.start);
  const end = Date.parse(placement.end);
  return entries
    .filter(
      (e) =>
        e.userId === placement.userId &&
        Date.parse(e.clockIn) >= start - EARLY_MS &&
        Date.parse(e.clockIn) < end,
    )
    .sort((a, b) => Date.parse(a.clockIn) - Date.parse(b.clockIn))[0];
}
