import { addDays, weekdayOf } from "./availability";
import { addMonthsToDay } from "./holiday-pay";
import { lastDayOf } from "./wages";
import { addYears } from "./youth";

/*
 * Whether a month's pay owes pension, by the general extension order (צו
 * ההרחבה לפנסיה חובה, combined version of 2011, and the 2016 order on
 * raising the payments): from 21 for a man and 20 for a woman, after six
 * months at work, or from the first day for someone who came with a pension.
 * Pure. An industry's own order or a contract may give more, never less.
 */

/** Of the pay counted, from January 2017, in basis points: 18.5% together. */
export const PENSION_RATES = {
  employee: 600,
  employer: 650,
  severance: 600,
} as const;

export type PensionRates = Record<keyof typeof PENSION_RATES, number>;

export const PENSION_WAIT_MONTHS = 6;
/** Someone who came with a pension: paid from day one, after this many months or at the year's end. */
export const PENSION_FIRST_PAYMENT_MONTHS = 3;

export type PensionSex = "female" | "male";

export type PensionPerson = {
  birthDate: string | null;
  /** The order's age differs by it; null when the business hasn't said. */
  sex: PensionSex | null;
  /** The first day of the current period of work. */
  startedOn: string | null;
  /**
   * They came with an active pension (the file's answer "existing"); null
   * when the file has no answer, asked for while it decides the month.
   */
  hadPension: boolean | null;
  /** The contract's wait when shorter than the order's: 0 is from day one. */
  waitMonths?: number;
  /**
   * They retired at the mandatory age and draw a pension from earlier work
   * (National Insurance's doesn't count), so the order leaves them out. Asked
   * only from that age; null when the business hasn't said.
   */
  drawsPension: boolean | null;
};

/** The mandatory retirement age, for women and men. */
export const RETIREMENT_AGE = 67;

export type PensionDue =
  | {
      due: true;
      /** The wait, or the birthday, ended inside this month. */
      startsInMonth: string | null;
      /**
       * Came with a pension: the first payment, for every month since the
       * start, goes out by this day. Null when nothing is held.
       */
      heldUntil: string | null;
      /**
       * The hold ends this month: its payment is with those of every month
       * since this day. Null in any other month.
       */
      catchUpFrom: string | null;
    }
  | { due: false; why: "age" | "waiting"; from: string }
  | { due: false; why: "retired" }
  /** Something the answer rests on isn't known: which. */
  | {
      due: null;
      missing:
        | "birthDate"
        | "sex"
        | "startedOn"
        | "hadPension"
        | "drawsPension";
    };

/** Whether the month (`YYYY-MM`) owes pension for this person. */
export function pensionDueIn(month: string, person: PensionPerson): PensionDue {
  const last = lastDayOf(month);
  const first = `${month}-01`;
  if (person.birthDate === null) return { due: null, missing: "birthDate" };
  if (person.startedOn === null) return { due: null, missing: "startedOn" };
  if (addYears(person.birthDate, RETIREMENT_AGE) <= last) {
    if (person.drawsPension === null) {
      return { due: null, missing: "drawsPension" };
    }
    if (person.drawsPension) return { due: false, why: "retired" };
  }
  const woman = addYears(person.birthDate, 20);
  const man = addYears(person.birthDate, 21);
  // Under 20 it is owed to nobody, from 21 to everybody: only between them
  // does the order's age depend on the sex.
  if (person.sex === null && woman <= last && man > first) {
    return { due: null, missing: "sex" };
  }
  // With no sex known and under 20, the earliest it can be.
  const ageFrom =
    person.sex === "female" || (person.sex === null && woman > last)
      ? woman
      : man;
  const workFrom = person.hadPension
    ? person.startedOn
    : addMonthsToDay(
        person.startedOn,
        Math.min(person.waitMonths ?? PENSION_WAIT_MONTHS, PENSION_WAIT_MONTHS),
      );
  const waitsForAge = ageFrom > workFrom;
  const from = waitsForAge ? ageFrom : workFrom;
  if (from > last) {
    // Still waiting, and owed from the first day had they come with one.
    if (
      person.hadPension === null &&
      ageFrom <= last &&
      person.startedOn <= last
    ) {
      return { due: null, missing: "hadPension" };
    }
    return {
      due: false,
      why: waitsForAge ? "age" : "waiting",
      from,
    };
  }
  const byMonths = addMonthsToDay(
    person.startedOn,
    PENSION_FIRST_PAYMENT_MONTHS,
  );
  const yearEnd = `${person.startedOn.slice(0, 4)}-12-31`;
  const passesYear = byMonths > yearEnd;
  const held = passesYear ? yearEnd : byMonths;
  return {
    due: true,
    // Someone who starts work inside the month has nothing before it to count.
    startsInMonth: from > first && from !== person.startedOn ? from : null,
    heldUntil: person.hadPension === true && held > last ? held : null,
    catchUpFrom:
      person.hadPension === true &&
      held >= first &&
      held <= last &&
      from < first
        ? from
        : null,
  };
}

/**
 * The last day to pay a month's pension in: seven business days after the pay
 * went out, and never past the 15th of the next month. Sunday to Thursday
 * are counted as business days, holidays too: a holiday among them would only
 * give more time, so the day said here is never too late.
 */
export function pensionPayBy(month: string, paidOn: string | null): string {
  const latest = `${addDays(lastDayOf(month), 1).slice(0, 7)}-15`;
  if (paidOn === null) return latest;
  let day = paidOn;
  for (let left = 7; left > 0; ) {
    day = addDays(day, 1);
    const weekday = weekdayOf(day);
    if (weekday !== 5 && weekday !== 6) left -= 1;
  }
  return day < latest ? day : latest;
}
