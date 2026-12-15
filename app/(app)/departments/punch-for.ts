import { addDays, instantIn } from "@domain/availability";

/** A clock entry as the department screen matches it to a shift. */
export type Punch = {
  id: string;
  userId: string;
  clockIn: string;
  clockOut: string | null;
};

/** A placement as stored: its day and its times of day ("HH:MM:SS"). */
export type StoredPlacement = {
  id: string;
  userId: string;
  departmentId: string | null;
  day: string;
  start: string;
  end: string;
};

/** A placement with its start and end as instants (ISO). */
export type Placement = Omit<StoredPlacement, "day">;

/** How long before a shift's start a clock-in still counts as its own. */
export const EARLY_MS = 2 * 3_600_000;

/**
 * The placements that touch the day from `from` to `to`, with their times
 * as instants in the business's time zone. A shift whose end is at or before
 * its start runs past midnight into the next day (as `rangeMinutes`), so
 * yesterday's late shift is today's too until it ends.
 */
export function placementsOfDay(
  stored: readonly StoredPlacement[],
  timeZone: string,
  from: Date,
  to: Date,
): Placement[] {
  return stored.flatMap(({ day, ...p }) => {
    const start = instantIn(day, p.start.slice(0, 5), timeZone);
    const endDay =
      p.end.slice(0, 5) <= p.start.slice(0, 5) ? addDays(day, 1) : day;
    const end = instantIn(endDay, p.end.slice(0, 5), timeZone);
    if (end <= from || start >= to) return [];
    return [{ ...p, start: start.toISOString(), end: end.toISOString() }];
  });
}

/**
 * The punch for each placement, by its id: the person's, clocked in from two
 * hours before the shift's start until its end. A clock-in that fits two of
 * their shifts back to back goes to the one whose start it is nearest, so
 * the later shift isn't left without its own; of a shift's clock-ins, the
 * earliest. No entry for a placement they haven't clocked in for.
 */
export function punchesFor<P extends Punch>(
  entries: readonly P[],
  placements: readonly Placement[],
): Map<string, P> {
  const out = new Map<string, P>();
  for (const entry of entries) {
    const at = Date.parse(entry.clockIn);
    const fits = placements.filter(
      (p) =>
        p.userId === entry.userId &&
        at >= Date.parse(p.start) - EARLY_MS &&
        at < Date.parse(p.end),
    );
    const nearest = fits.sort(
      (a, b) =>
        Math.abs(at - Date.parse(a.start)) - Math.abs(at - Date.parse(b.start)),
    )[0];
    if (!nearest) continue;
    const held = out.get(nearest.id);
    if (!held || at < Date.parse(held.clockIn)) out.set(nearest.id, entry);
  }
  return out;
}
