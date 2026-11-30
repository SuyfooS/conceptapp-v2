import { getAbsences } from "@db/absences";
import { getPayPeople } from "@db/payroll";
import { getEmploymentPeriods, getPayrollDetails } from "@db/payroll-details";
import {
  getPayrollMonthRecord,
  type PayrollMonthRecord,
} from "@db/payroll-months";
import { getWages, wagesByPerson } from "@db/wages";
import type { Absence, KindSpan } from "@domain/absences";
import { historyMonths, payrollHistory } from "@domain/holiday-pay";
import {
  awayInMonth,
  PAYROLL_ENGINE_VERSION,
  type PayrollInput,
  type PayrollMonth,
  type PayrollPerson,
  type PayrollSettings,
  type PersonPayroll,
  payrollMonth,
  payrollPeopleOf,
  payrollPersonOf,
  payrollRange,
  payrollReadRange,
  withoutAmounts,
} from "@domain/payroll";
import { payMonthFrom } from "@domain/payroll-access";
import { payrollCalendar } from "@domain/payroll-calendar";
import {
  closedReads,
  monthDifferences,
  type PersonDiff,
  readSnapshot,
} from "@domain/payroll-diff";
import { type BusinessPlace, shabbatPlaceOf } from "@domain/shabbat";
import { entryDate, monthOf, type TimeEntry } from "@domain/time-clock";
import { cache } from "react";
import { currentMember } from "../../member";
import { currentModuleSettings } from "../../modules";
import { payAccess } from "./pay-access";
import { payEntries } from "./pay-hours";

/**
 * What the hours engine reads for a month, from what payroll keeps: the
 * business's settings and city (its calendar of rest windows and holidays),
 * the people, their entries over the month's weeks and the history months
 * before (`payrollReadRange`), the history itself (holiday pay's average), and
 * the live days away over the month's weeks (known issue 19). Shared by the
 * pay holders' screens and the worker's own clock.
 */
export function payrollInputOf(args: {
  month: string;
  place: BusinessPlace;
  settings: PayrollSettings;
  entries: readonly TimeEntry[];
  people: readonly PayrollPerson[];
  absences: readonly KindSpan[];
  now: Date;
}): PayrollInput {
  const { month, place, settings, entries, people, absences, now } = args;
  const range = payrollRange(month);
  return {
    month,
    timeZone: place.timeZone,
    now,
    entries,
    people,
    settings,
    calendar: payrollCalendar(
      shabbatPlaceOf(place),
      range.from,
      range.to,
      settings,
    ),
    history: payrollHistory(entries, month, place.timeZone, now),
    absences,
  };
}

/** The live days away over a month's weeks, as the engine reads them. */
export async function payrollAbsences(
  businessId: string,
  month: string,
  userId?: string,
): Promise<Absence[]> {
  const range = payrollRange(month);
  return getAbsences(businessId, range.from, range.to, { userId });
}

/** The instants the engine reads a month's entries over, with its history. */
export function payrollReadOf(month: string, timeZone: string) {
  return payrollReadRange(month, timeZone, historyMonths(month).from);
}

/**
 * Everyone's month by the hours engine (payroll P6, plan §9.6), for the pay
 * screens P7 draws: each person's minutes at each rate, day by day, the pay
 * for days not worked, the estimate and what to check. Null when the person
 * may not open the pay screens. Reads under their own session, so RLS decides
 * whose hours, wages and details come back (pay holders: the business's).
 *
 * The entries reach from the first of the history months (holiday pay's
 * average) to the end of the month's last week (the weekly 42), and the
 * calendar is worked out for the business's city. While the business's
 * `payEstimate` is off (the team's switch; Orel, 10 November 2026), the month
 * comes back without any amount.
 */
export const currentPayrollMonth = cache(
  async (asked: string | undefined): Promise<PayrollMonth | null> => {
    const access = await payAccess();
    if (!access) return null;
    const month = payMonthFrom(asked, access.currentMonth, access.defaultMonth);
    const reads = await currentPayrollReads(month);
    if (!reads) return null;
    return reads.settings.payEstimate
      ? reads.result
      : withoutAmounts(reads.result);
  },
);

/**
 * Everything the hours engine read for a month (`month`, `YYYY-MM`, already
 * checked by the caller), with what it worked out, amounts and all: the pay
 * screens' month (`currentPayrollMonth`, which drops the amounts while
 * `payEstimate` is off) and the file for payroll (payroll P8, which never
 * holds one). Null when the person may not open the pay screens. Under their
 * own session, once per request.
 */
export const currentPayrollReads = cache(async (month: string) => {
  const access = await payAccess();
  const place = (await currentMember())?.membership?.business.place;
  if (!access || !place) return null;
  const read = payrollReadOf(month, access.timeZone);
  const [settings, people, entries, wages, details, periods, absences] =
    await Promise.all([
      currentModuleSettings("time_clock"),
      getPayPeople(access.businessId),
      // The request's one read of the hours: the month before's window
      // (its closed comparison) and the screen's month share it (F4).
      payEntries(access.businessId, read.from, read.to),
      getWages(access.businessId).then(wagesByPerson),
      getPayrollDetails(access.businessId),
      getEmploymentPeriods(access.businessId),
      payrollAbsences(access.businessId, month),
    ]);
  const inMonth = entries.filter(
    (entry) => monthOf(entryDate(entry, access.timeZone)) === month,
  );
  const now = new Date();
  // Someone with days away in the month is listed too, hours or not.
  const away = awayInMonth(absences, month);
  const payrollPeople = payrollPeopleOf(people, inMonth, away).map((userId) =>
    payrollPersonOf(
      userId,
      details.get(userId),
      periods.get(userId) ?? [],
      wages.get(userId) ?? [],
    ),
  );
  const result = payrollMonth(
    payrollInputOf({
      month,
      place,
      settings,
      entries,
      people: payrollPeople,
      absences,
      now,
    }),
  );
  return {
    access,
    place,
    settings,
    people,
    /** Every entry read: the month's weeks and the history months before. */
    entries,
    /** The month's own, by the business's day. */
    inMonth,
    details,
    /** Each person's wages, as the engine read them. */
    wages,
    /** The people as the engine read them: what a closed month keeps (payroll P9). */
    payrollPeople,
    /** The live days away over the month's weeks. */
    absences,
    now,
    result,
  };
});

/** Everything the hours engine read for a month (`currentPayrollReads`). */
export type PayrollReads = NonNullable<
  Awaited<ReturnType<typeof currentPayrollReads>>
>;

/** A month closed for payroll, as the pay screens and the next month's file read it (payroll P9). */
export type ClosedMonthState = {
  record: PayrollMonthRecord;
  /** Closed and not reopened since. */
  closed: boolean;
  /**
   * What changed in it since it closed, per person and day: the month worked
   * out again from its shifts now, with the settings, the business's place
   * and the people's details it closed with, against what it kept. Empty for
   * one reopened since.
   */
  differences: PersonDiff[];
  /** The hours engine is another version than the one it closed with. */
  engineChanged: boolean;
  /**
   * What it was worked out again from, so the next month's file names the
   * days that changed without reading the month and working it out again
   * (F4). Null when it wasn't: reopened since, or kept no snapshot.
   */
  reads: PayrollReads | null;
};

/**
 * A month (`YYYY-MM`, already checked) as it was closed for payroll, and what
 * changed in it since (payroll P9); null when it never was, or the person may
 * not open the pay screens. Under their own session, once per request.
 */
export const currentClosedMonth = cache(
  async (month: string): Promise<ClosedMonthState | null> => {
    const access = await payAccess();
    if (!access) return null;
    const record = await getPayrollMonthRecord(access.businessId, month);
    if (!record) return null;
    if (record.reopenedAt !== null) {
      return {
        record,
        closed: false,
        differences: [],
        engineChanged: false,
        reads: null,
      };
    }
    const snapshot = readSnapshot(record.snapshot);
    const reads = snapshot ? await currentPayrollReads(month) : null;
    if (!snapshot || !reads) {
      return {
        record,
        closed: true,
        differences: [],
        engineChanged: record.engineVersion !== PAYROLL_ENGINE_VERSION,
        reads: null,
      };
    }
    const again = payrollMonth(
      payrollInputOf({
        month,
        ...closedReads(snapshot, {
          place: reads.place,
          people: reads.payrollPeople,
        }),
        entries: reads.entries,
        absences: reads.absences,
        now: reads.now,
      }),
    );
    return {
      record,
      closed: true,
      differences: monthDifferences(snapshot.month, again),
      engineChanged: snapshot.month.engineVersion !== again.engineVersion,
      reads,
    };
  },
);

/**
 * One person's month by the hours engine, for their pay page: their entries,
 * wages, details and periods only, with the month's notes (how each week of a
 * business whose week isn't set was worked out, whether the minimum wage
 * table is behind). Null when the reader may not open the pay screens. No
 * amount while `payEstimate` is off.
 */
export const currentPayrollPerson = cache(
  async (
    month: string,
    userId: string,
  ): Promise<{
    person: PersonPayroll;
    notes: PayrollMonth["notes"];
  } | null> => {
    const access = await payAccess();
    const place = (await currentMember())?.membership?.business.place;
    if (!access || !place) return null;
    const read = payrollReadOf(month, access.timeZone);
    const [settings, entries, wages, details, periods, absences] =
      await Promise.all([
        currentModuleSettings("time_clock"),
        payEntries(access.businessId, read.from, read.to, userId),
        getWages(access.businessId, userId),
        getPayrollDetails(access.businessId, userId),
        getEmploymentPeriods(access.businessId, userId),
        payrollAbsences(access.businessId, month, userId),
      ]);
    const input = payrollInputOf({
      month,
      place,
      settings,
      entries,
      people: [
        payrollPersonOf(
          userId,
          details.get(userId),
          periods.get(userId) ?? [],
          wages,
        ),
      ],
      absences,
      now: new Date(),
    });
    const result = payrollMonth(input);
    const shown = settings.payEstimate ? result : withoutAmounts(result);
    const person = shown.people[0];
    return person ? { person, notes: shown.notes } : null;
  },
);
