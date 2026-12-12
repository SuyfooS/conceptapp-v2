import { z } from "zod";
import { dayOfWeek, timeOfDay } from "./hours";

/**
 * What a business staffs: its positions (waiter, cook…) and its weekly
 * shift pattern (which shifts run on which days, and how many people each
 * needs). Names are the business's own data, in its language. Both live in
 * the scheduling module's settings and come from the business's template.
 */

const key = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, "Expected a lowercase key")
  .max(40);

const name = z.string().trim().min(1).max(40);

/** A week holds at most this many shifts; `save_week_schedule` says the same. */
export const MAX_SHIFTS_IN_A_WEEK = 200;

/**
 * A shift holds at most this many people, and needs at most as many: the
 * shift pattern, the builder and its action read it, and the database says
 * the same on every path that puts people on a shift
 * (`private.refuse_crowded_shifts`, 20261128000500_shift_cap.sql).
 */
export const MAX_PEOPLE_ON_A_SHIFT = 50;

/**
 * Whether a shift with this many people on it takes nobody more: the
 * builder's sheet stops offering "+" there and says why, rather than leaving
 * the save to refuse it.
 */
export function shiftIsFull(onIt: number): boolean {
  return onIt >= MAX_PEOPLE_ON_A_SHIFT;
}

/**
 * A department of the business, by its key. Placements and hours are for one
 * (departments D1): the shift pattern's, else the position's. A key the
 * business no longer has counts as none.
 */
const department = key;

export const position = z.object({
  key,
  name,
  /** The department this position works in, the builder's default. */
  department: department.optional(),
});

export type Position = z.infer<typeof position>;

/** Each key once. */
function uniqueKeys<T extends { key: string }>(items: T[]): boolean {
  return new Set(items.map((item) => item.key)).size === items.length;
}

export const positions = z
  .array(position)
  .max(30)
  .refine(uniqueKeys, { message: "Position keys must be unique" });

export const shiftPattern = z
  .object({
    key,
    name,
    /** The days this shift runs, 0 = Sunday. */
    days: z
      .array(dayOfWeek)
      .min(1)
      .refine((days) => new Set(days).size === days.length, {
        message: "Each day once",
      }),
    start: timeOfDay,
    /** At or before `start` means the shift ends after midnight. */
    end: timeOfDay,
    /** People the shift needs. */
    needed: z.int().min(1).max(MAX_PEOPLE_ON_A_SHIFT),
    /** The department this shift is for, before any position's. */
    department: department.optional(),
  })
  .refine((shift) => shift.start !== shift.end, {
    message: "Start and end must differ",
  });

export type ShiftPattern = z.infer<typeof shiftPattern>;

export const shiftPatterns = z
  .array(shiftPattern)
  .max(30)
  .refine(uniqueKeys, { message: "Shift keys must be unique" })
  .refine(
    (patterns) =>
      patterns.reduce((sum, shift) => sum + shift.days.length, 0) <=
      MAX_SHIFTS_IN_A_WEEK,
    { message: "More shifts than a week can hold" },
  );

/**
 * A key for a position or shift added on a screen. Nobody types it: names
 * change, and saved weeks keep pointing at the key.
 */
export function newStaffingKey(kind: "position" | "shift"): string {
  const [random = 0] = crypto.getRandomValues(new Uint32Array(1));
  return `${kind[0]}-${random.toString(16).padStart(8, "0")}`;
}

/**
 * The shifts that run on `day`, earliest first: the builder's week and the
 * availability form's suggested hours both read a day's shifts so.
 */
export function shiftsOn<P extends Pick<ShiftPattern, "days" | "start">>(
  patterns: readonly P[],
  day: number,
): P[] {
  return patterns
    .filter((shift) => shift.days.includes(day))
    .sort((a, b) => a.start.localeCompare(b.start));
}
