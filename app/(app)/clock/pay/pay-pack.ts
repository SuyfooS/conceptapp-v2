import { ABSENCE_KINDS, type AbsenceKind } from "@domain/absences";
import type { PayDay, PaySource, PayTotals } from "@domain/pay-month";
import type { PersonRates, RatesDay } from "@domain/pay-rates";
import { BUCKETS, type Bucket, type Buckets } from "@domain/payroll";
import type { HolidayKey } from "@domain/payroll-calendar";
import type { RestDay } from "@domain/payroll-details";
import type { PayrollFlag } from "@domain/payroll-flags";
import { ADDRESS_FORMS } from "@domain/profile";
import type { ShiftCorrection } from "@domain/time-clock";
import type { MonthWage } from "@domain/wages";
import type { PayPerson } from "./pay-types";

/*
 * The month's people as the pay screen sends them to the browser (fix F3):
 * one compact copy, which its one client part reads back once and draws every
 * shape from. Positional where a field is on every person or every shift; the
 * rare, nested parts (a shift's correction and its times before, the month's
 * wages, the wage stretches, the pay for days not worked, the flags) stay the
 * domain's own objects, whole. Nothing is worked out here: every minute,
 * total and agora is the engine's own, packed and read back as it was. A
 * shift's id (its entry's uuid) is never sent: it reads back as
 * `<userId>:<index>`, unique in its person's month, which is all the screen
 * keys a shift by. Pure, for the server and the browser alike. A new
 * required field of a person, a shift or a rates day fails the typecheck in
 * unpack's typed objects; a new optional one doesn't, and is dropped until
 * packed here, which the round-trip tests catch once a month of theirs has it.
 */

/**
 * `true` when `List` holds every member of `All`, and a type nothing fits
 * when it misses one: `satisfies` checks only that what is listed belongs.
 */
export type ListsEvery<List extends readonly unknown[], All> = [
  Exclude<All, List[number]>,
] extends [never]
  ? true
  : never;

/**
 * A person's totals, in this order. Every key of `PayTotals` must be listed,
 * an optional one too: `_everyTotal` below fails the typecheck until it is.
 */
export const TOTAL_KEYS = [
  "minutes",
  "days",
  "shifts",
  "unpaidBreakMinutes",
  "corrected",
  "waiting",
  "ownerOnly",
  "open",
] as const satisfies readonly (keyof PayTotals)[];
const _everyTotal: ListsEvery<typeof TOTAL_KEYS, keyof PayTotals> = true;

/**
 * A shift's source, by its place here. Every `PaySource` must be listed:
 * `_everySource` below fails the typecheck until it is (packing a shift of an
 * unlisted source would throw).
 */
export const PAY_SOURCES = [
  "added",
  "self",
  "none",
  "manager",
  "punch",
  "off",
  "owner",
  "typed",
  "scan",
] as const satisfies readonly PaySource[];
const _everySource: ListsEvery<typeof PAY_SOURCES, PaySource> = true;

/** A day of the month shown (`5` for `YYYY-MM-05`), or the whole date for one outside it. */
type PackedDate = number | string;
/** A time of day as minutes from midnight (`HH:MM`), or as it was when it isn't one. */
type PackedTime = number | string;

/** One shift: `waiting` 1 and `ownerOnly` 2 in `bits`; its correction and times before left off when null. */
export type PackedShift = [
  date: PackedDate,
  start: PackedTime,
  end: PackedTime | null,
  minutes: number,
  unpaidBreakMinutes: number,
  source: number,
  bits: number,
  correction?: ShiftCorrection | null,
  original?: { in: string; out: string | null } | null,
];

/**
 * One workday of the engine's: its minutes at each rate in `BUCKETS` order,
 * `night` 1 and `eve` 2 in `bits`. What ends it at its nothing (0, null, no
 * remarks) is left off.
 */
export type PackedRatesDay = [
  date: PackedDate,
  minutes: number,
  shifts: number,
  regular?: number,
  ot125?: number,
  ot150?: number,
  rest150?: number,
  rest175?: number,
  rest200?: number,
  bits?: number,
  restMinutes?: number,
  holiday?: HolidayKey | null,
  oneOffRestDay?: string | null,
  remarks?: PayrollFlag[],
];

/** A person's month by rate (`PersonRates`): the buckets in `BUCKETS` order. */
export type PackedRates = [
  restDay: RestDay,
  minutes: number,
  buckets: number[],
  nightShifts: number,
  estimateAgorot: number | null,
  missingWage: 0 | 1,
  toCheck: number,
  open: number,
  segments: PersonRates["segments"],
  holidayPay: PersonRates["holidayPay"],
  remarks: PayrollFlag[],
  aboutPay: PayrollFlag[],
  days: PackedRatesDay[],
];

/**
 * One person: their form of address by its place in `ADDRESS_FORMS`,
 * `former` 1, `minor` 2 and `noNumber` 4 in `bits`, the totals in
 * `TOTAL_KEYS` order, the days away in `ABSENCE_KINDS` order.
 */
export type PackedPerson = [
  userId: string,
  name: string | null,
  photo: string | null,
  form: number,
  bits: number,
  payrollNumber: string | null,
  totals: number[],
  wage: MonthWage | null,
  absences: number[] | null,
  rates: PackedRates | null,
  days: PackedShift[],
];

/** The month's people, packed (`packPayPeople`), in the list's order. */
export type PayPack = PackedPerson[];

const pad = (value: number) => String(value).padStart(2, "0");

function unpackDate(date: PackedDate, month: string): string {
  return typeof date === "number" ? `${month}-${pad(date)}` : date;
}

/** A date of the month as its day, only where it reads back as it was. */
function packDate(date: string, month: string): PackedDate {
  if (date.length === 10 && date.startsWith(`${month}-`)) {
    const day = Number(date.slice(8));
    if (Number.isInteger(day) && unpackDate(day, month) === date) return day;
  }
  return date;
}

function unpackTime(time: PackedTime): string {
  return typeof time === "number"
    ? `${pad(Math.floor(time / 60))}:${pad(time % 60)}`
    : time;
}

/** `HH:MM` as minutes from midnight, only where it reads back as it was. */
function packTime(time: string): PackedTime {
  if (/^\d{2}:\d{2}$/.test(time)) {
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    if (unpackTime(minutes) === time) return minutes;
  }
  return time;
}

/** A value's place in its list; a value the list doesn't hold is a mistake, never a guess. */
function placeOf<T>(list: readonly T[], value: T, what: string): number {
  const index = list.indexOf(value);
  if (index < 0) throw new Error(`pay pack: no ${what} ${String(value)}`);
  return index;
}

/** The value at a place in its list, which must be there. */
function atPlace<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) throw new Error(`pay pack: no ${what} ${index}`);
  return value;
}

const flag = (on: boolean, bit: number) => (on ? bit : 0);
const has = (bits: number, bit: number) => (bits & bit) !== 0;

function unpackBuckets(packed: readonly number[]): Buckets {
  const buckets = {} as Record<Bucket, number>;
  BUCKETS.forEach((bucket, index) => {
    buckets[bucket] = packed[index] ?? 0;
  });
  return buckets;
}

function unpackTotals(packed: readonly number[]): PayTotals {
  // Every key of PayTotals must be in TOTAL_KEYS for this to be one.
  const totals = {} as Record<(typeof TOTAL_KEYS)[number], number>;
  TOTAL_KEYS.forEach((key, index) => {
    totals[key] = packed[index] ?? 0;
  });
  return totals;
}

function packAbsences(
  days: Record<AbsenceKind, number> | null,
): number[] | null {
  return days === null ? null : ABSENCE_KINDS.map((kind) => days[kind]);
}

function unpackAbsences(
  packed: readonly number[] | null,
): Record<AbsenceKind, number> | null {
  if (packed === null) return null;
  const days = {} as Record<AbsenceKind, number>;
  ABSENCE_KINDS.forEach((kind, index) => {
    days[kind] = packed[index] ?? 0;
  });
  return days;
}

function packShift(day: PayDay, month: string): PackedShift {
  const packed: PackedShift = [
    packDate(day.date, month),
    packTime(day.in),
    day.out === null ? null : packTime(day.out),
    day.minutes,
    day.unpaidBreakMinutes,
    placeOf(PAY_SOURCES, day.source, "source"),
    flag(day.waiting, 1) | flag(day.ownerOnly, 2),
  ];
  if (day.correction !== null || day.original !== null) {
    packed.push(day.correction);
  }
  if (day.original !== null) packed.push(day.original);
  return packed;
}

function unpackShift(packed: PackedShift, month: string, id: string): PayDay {
  const [date, start, end, minutes, unpaid, source, bits] = packed;
  return {
    id,
    date: unpackDate(date, month),
    in: unpackTime(start),
    out: end === null ? null : unpackTime(end),
    minutes,
    unpaidBreakMinutes: unpaid,
    source: atPlace(PAY_SOURCES, source, "source"),
    correction: packed[7] ?? null,
    original: packed[8] ?? null,
    waiting: has(bits, 1),
    ownerOnly: has(bits, 2),
  };
}

/** Whether a rates day's place holds its nothing, which may be left off at its end. */
function isNothing(value: PackedRatesDay[number]): boolean {
  return (
    value === 0 ||
    value === null ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * A day's minutes at each rate, one place a bucket: a new bucket moves the
 * places after them, which then fails the typecheck of `PackedRatesDay`.
 */
type Places<T extends readonly unknown[]> = {
  -readonly [K in keyof T]: number;
};
type BucketPlaces = Places<typeof BUCKETS>;

function packRatesDay(day: RatesDay, month: string): PackedRatesDay {
  const packed: PackedRatesDay = [
    packDate(day.date, month),
    day.minutes,
    day.shifts,
    ...(BUCKETS.map((bucket) => day.buckets[bucket]) as BucketPlaces),
    flag(day.night, 1) | flag(day.eve, 2),
    day.restMinutes,
    day.holiday,
    day.oneOffRestDay,
    day.remarks,
  ];
  // Its first three are always there.
  while (packed.length > 3 && isNothing(packed[packed.length - 1])) {
    packed.pop();
  }
  return packed;
}

function unpackRatesDay(packed: PackedRatesDay, month: string): RatesDay {
  const [date, minutes, shifts] = packed;
  const bits = packed[9] ?? 0;
  return {
    date: unpackDate(date, month),
    minutes,
    buckets: unpackBuckets(
      BUCKETS.map((_, index) => (packed[3 + index] as number | undefined) ?? 0),
    ),
    night: has(bits, 1),
    eve: has(bits, 2),
    restMinutes: packed[10] ?? 0,
    holiday: packed[11] ?? null,
    oneOffRestDay: packed[12] ?? null,
    shifts,
    remarks: packed[13] ?? [],
  };
}

function packRates(rates: PersonRates, month: string): PackedRates {
  return [
    rates.restDay,
    rates.minutes,
    BUCKETS.map((bucket) => rates.buckets[bucket]),
    rates.nightShifts,
    rates.estimateAgorot,
    rates.missingWage ? 1 : 0,
    rates.toCheck,
    rates.open,
    rates.segments,
    rates.holidayPay,
    rates.remarks,
    rates.aboutPay,
    rates.days.map((day) => packRatesDay(day, month)),
  ];
}

function unpackRates(packed: PackedRates, month: string): PersonRates {
  const [
    restDay,
    minutes,
    buckets,
    nightShifts,
    estimateAgorot,
    missingWage,
    toCheck,
    open,
    segments,
    holidayPay,
    remarks,
    aboutPay,
    days,
  ] = packed;
  return {
    restDay,
    minutes,
    buckets: unpackBuckets(buckets),
    nightShifts,
    segments,
    holidayPay,
    estimateAgorot,
    missingWage: missingWage === 1,
    remarks,
    aboutPay,
    toCheck,
    open,
    days: days.map((day) => unpackRatesDay(day, month)),
  };
}

/** The month's people (`month`, `YYYY-MM`), packed for the browser, in their order. */
export function packPayPeople(
  people: readonly PayPerson[],
  month: string,
): PayPack {
  return people.map((person) => [
    person.userId,
    person.name,
    person.photo,
    placeOf(ADDRESS_FORMS, person.form, "form"),
    flag(person.former, 1) | flag(person.minor, 2) | flag(person.noNumber, 4),
    person.payrollNumber,
    TOTAL_KEYS.map((key) => person.totals[key]),
    person.wage,
    packAbsences(person.absenceDays),
    person.rates === null ? null : packRates(person.rates, month),
    person.days.map((day) => packShift(day, month)),
  ]);
}

/**
 * The month's people as they were packed, each shift's id `<userId>:<index>`
 * in place of its entry's.
 */
export function unpackPayPeople(pack: PayPack, month: string): PayPerson[] {
  return pack.map(
    ([
      userId,
      name,
      photo,
      form,
      bits,
      payrollNumber,
      totals,
      wage,
      absences,
      rates,
      days,
    ]) => ({
      userId,
      name,
      photo,
      form: atPlace(ADDRESS_FORMS, form, "form"),
      former: has(bits, 1),
      totals: unpackTotals(totals),
      days: days.map((day, index) =>
        unpackShift(day, month, `${userId}:${index}`),
      ),
      wage,
      payrollNumber,
      noNumber: has(bits, 4),
      minor: has(bits, 2),
      rates: rates === null ? null : unpackRates(rates, month),
      absenceDays: unpackAbsences(absences),
    }),
  );
}
