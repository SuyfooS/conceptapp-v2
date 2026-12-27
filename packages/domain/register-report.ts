import { addDays, weekdayOf } from "./availability";
import {
  type ByMethod,
  daySums,
  methodsAgorot,
  RECORDED_METHODS,
  type Sale,
} from "./register";

/**
 * The register's reports: the days they cover and what those days add up to.
 * Days are "2026-11-19" strings, as everywhere, so a range compares and
 * moves without a time zone.
 */

export type DayRange = { from: string; to: string };

/** How many days a range covers, both ends in it. */
export const rangeDays = ({ from, to }: DayRange): number =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;

export const RANGE_PRESETS = [
  "today",
  "yesterday",
  "thisWeek",
  "lastWeek",
  "thisMonth",
  "lastMonth",
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

/** The first day of the month `by` months from the one `day` is in. */
export function moveMonth(day: string, by: number): string {
  const at = new Date(`${monthStart(day)}T00:00:00Z`);
  at.setUTCMonth(at.getUTCMonth() + by);
  return at.toISOString().slice(0, 10);
}

/** The days a preset covers, never past today. A week starts on Sunday. */
export function presetRange(preset: RangePreset, today: string): DayRange {
  const sunday = addDays(today, -weekdayOf(today));
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday":
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case "thisWeek":
      return { from: sunday, to: today };
    case "lastWeek":
      return { from: addDays(sunday, -7), to: addDays(sunday, -1) };
    case "thisMonth":
      return { from: monthStart(today), to: today };
    case "lastMonth":
      return {
        from: moveMonth(today, -1),
        to: addDays(monthStart(today), -1),
      };
  }
}

/**
 * The range after a day is pressed: a first press is that day alone, and a
 * later day pressed next makes it the end. Any other press starts again.
 */
export const pickDay = (range: DayRange, day: string): DayRange =>
  range.from === range.to && day > range.from
    ? { from: range.from, to: day }
    : { from: day, to: day };

/** A month's weeks, Sunday first, null where another month's days would be. */
export function monthWeeks(day: string): (string | null)[][] {
  const first = monthStart(day);
  const next = moveMonth(first, 1);
  const cells: (string | null)[] = Array.from(
    { length: weekdayOf(first) },
    () => null,
  );
  for (let at = first; at < next; at = addDays(at, 1)) cells.push(at);
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );
}

/** One day as a report reads it. */
export type DayReport = {
  day: string;
  /** In less back, by how it was paid. */
  byMethod: ByMethod;
  refunded: number;
  count: number;
  deliveries: number;
  deliveriesAgorot: number;
  /** Counted less expected as it closed; null for a day still open. */
  gap: number | null;
};

/** What a day took, however it was paid. */
export const dayNet = (day: Pick<DayReport, "byMethod">): number =>
  methodsAgorot(day.byMethod);

/** A day's line from its sales. */
export function dayReport(
  day: string,
  sales: readonly Sale[],
  gap: number | null,
): DayReport {
  const { byMethod, refunded, count } = daySums(sales, 0);
  const sent = sales.filter((sale) => sale.kind === "delivery" && !sale.refund);
  return {
    day,
    byMethod,
    refunded,
    count,
    deliveries: sent.length,
    deliveriesAgorot: sent.reduce((sum, sale) => sum + sale.totalAgorot, 0),
    gap,
  };
}

export const daysIn = (
  days: readonly DayReport[],
  range: DayRange,
): DayReport[] =>
  days.filter((one) => one.day >= range.from && one.day <= range.to);

export type ReportSums = Omit<DayReport, "day" | "gap"> & { net: number };

export function reportSums(days: readonly DayReport[]): ReportSums {
  const sum = (key: "refunded" | "count" | "deliveries" | "deliveriesAgorot") =>
    days.reduce((total, one) => total + one[key], 0);
  const byMethod: ByMethod = {};
  for (const method of RECORDED_METHODS) {
    const taken = days.filter((one) => one.byMethod[method] !== undefined);
    if (taken.length > 0) {
      byMethod[method] = taken.reduce(
        (total, one) => total + (one.byMethod[method] ?? 0),
        0,
      );
    }
  }
  return {
    byMethod,
    net: methodsAgorot(byMethod),
    refunded: sum("refunded"),
    count: sum("count"),
    deliveries: sum("deliveries"),
    deliveriesAgorot: sum("deliveriesAgorot"),
  };
}
