import {
  NO_PAY_TOTALS,
  type PayDay,
  type PaySource,
  type PayTotals,
} from "@domain/pay-month";
import type { PersonRates, RatesDay } from "@domain/pay-rates";
import { NO_BUCKETS } from "@domain/payroll";
import { describe, expect, expectTypeOf, it } from "vitest";
import { demoPayMonth } from "@/app/design/shell/clock/pay/data";
import he from "@/messages/he.json";
import {
  type ListsEvery,
  PAY_SOURCES,
  type PayPack,
  packPayPeople,
  TOTAL_KEYS,
  unpackPayPeople,
} from "./pay-pack";
import type { PayPerson } from "./pay-types";

// The month's people as /clock/pay sends them to the browser (fix F3): one
// compact copy that reads back to exactly what the server worked out, the
// engine's every minute, total and agora, with only each shift's id (its
// entry's uuid) left behind. It is payroll, so it is read back on every
// demo month and on a month built for its edges.

const MONTH = "2026-10";

/** The people as they read back: each shift's id is `<userId>:<index>`. */
const asReadBack = (people: readonly PayPerson[]): PayPerson[] =>
  people.map((person) => ({
    ...person,
    days: person.days.map((day, index) => ({
      ...day,
      id: `${person.userId}:${index}`,
    })),
  }));

const roundTrip = (people: readonly PayPerson[], month = MONTH) =>
  unpackPayPeople(packPayPeople(people, month), month);

const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

const shift = (more: Partial<PayDay> & Pick<PayDay, "date">): PayDay => ({
  id: "69000000-0000-4000-a000-000000000999",
  in: "09:00",
  out: "17:00",
  minutes: 450,
  unpaidBreakMinutes: 30,
  source: "punch",
  correction: null,
  original: null,
  waiting: false,
  ownerOnly: false,
  ...more,
});

const ratesDay = (more: Partial<RatesDay> & Pick<RatesDay, "date">) =>
  ({
    minutes: 450,
    buckets: { ...NO_BUCKETS, regular: 450 },
    night: false,
    eve: false,
    restMinutes: 0,
    holiday: null,
    oneOffRestDay: null,
    shifts: 1,
    remarks: [],
    ...more,
  }) satisfies RatesDay;

/** Every edge the pack has a rule for, on one person, and on people with little. */
function edgePeople(): PayPerson[] {
  const id = (n: number) =>
    `70000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
  const rates: PersonRates = {
    restDay: 5,
    minutes: 2730,
    buckets: {
      regular: 2100,
      ot125: 120,
      ot150: 30,
      rest150: 0,
      rest175: 480,
      rest200: 0,
    },
    nightShifts: 1,
    // Two wages in the month, each with what it comes to.
    segments: [
      {
        agorot: 3800,
        from: "2026-10-01",
        to: "2026-10-14",
        buckets: { ...NO_BUCKETS, regular: 900, rest175: 480 },
        amountAgorot: 88_160,
        days: 3,
        minutes: 1380,
        nightShifts: 0,
        unpaidBreakMinutes: 60,
      },
      {
        agorot: 4000,
        from: "2026-10-15",
        to: "2026-10-31",
        buckets: { ...NO_BUCKETS, regular: 1200, ot125: 120, ot150: 30 },
        amountAgorot: 93_000,
        days: 3,
        minutes: 1350,
        nightShifts: 1,
        unpaidBreakMinutes: 30,
      },
    ],
    holidayPay: [
      {
        date: "2026-10-03",
        holiday: "shmini_atzeret",
        oneOffRestDay: null,
        averageMinutes: 455,
        agorot: 28_816,
        check: ["adjacentDays", "averagePeriod"],
      },
      {
        date: "2026-10-27",
        holiday: null,
        oneOffRestDay: "knesset_2026",
        averageMinutes: null,
        agorot: null,
        check: ["noHistory", "oneOffInAbsence"],
      },
    ],
    estimateAgorot: 210_000,
    missingWage: true,
    remarks: [
      // A flag that names its entry, kept whole as the engine's flags are.
      { code: "longEntry", entryId: id(106), date: "2026-10-29", minutes: 960 },
      { code: "dayOver12", date: "2026-10-12", minutes: 760 },
      { code: "breakMissing", days: 2, dates: ["2026-10-12", "2026-10-20"] },
      {
        code: "belowMinimumWage",
        from: "2026-10-01",
        to: "2026-10-14",
        agorot: 3000,
        minimum: 3247,
        band: "17",
      },
      { code: "weekOvertimeOver16", weekOf: "2026-10-18", minutes: 1020 },
    ],
    aboutPay: [{ code: "hoursLawTrust" }],
    toCheck: 6,
    open: 1,
    days: [
      // A holiday with two shifts, a one-off rest day and remarks.
      ratesDay({
        date: "2026-10-03",
        minutes: 760,
        buckets: { ...NO_BUCKETS, regular: 280, rest175: 480 },
        restMinutes: 480,
        holiday: "shmini_atzeret",
        oneOffRestDay: "knesset_2026",
        shifts: 2,
        remarks: [
          { code: "dayOver12", date: "2026-10-03", minutes: 760 },
          { code: "doubleShift", date: "2026-10-03", gap: 45 },
        ],
      }),
      // Only a one-off rest day after its zeros.
      ratesDay({ date: "2026-10-27", oneOffRestDay: "knesset_2026" }),
      // A night and an eve, and the overtime of both kinds.
      ratesDay({
        date: "2026-10-29",
        minutes: 510,
        buckets: { ...NO_BUCKETS, regular: 360, ot125: 120, ot150: 30 },
        night: true,
        eve: true,
      }),
      // A plain day, and one with nothing at a rate at all.
      ratesDay({ date: "2026-10-20" }),
      ratesDay({ date: "2026-10-21", minutes: 0, buckets: NO_BUCKETS }),
      // A day outside the month, as the engine dates it.
      ratesDay({ date: "2026-09-30", restMinutes: 30 }),
      // A night alone and an eve alone, so a bit read for the other fails.
      ratesDay({ date: "2026-10-22", night: true }),
      ratesDay({ date: "2026-10-23", eve: true }),
    ],
  };
  return [
    {
      userId: id(1),
      // Quotes, a backslash, dollars and Hebrew, in a name and a note.
      name: 'נועה "הגדולה" \\ $1 $$ כהן',
      photo: "https://example.test/photos/a.jpg?token=x&y=1",
      form: "x",
      former: true,
      totals: {
        minutes: 3030,
        days: 6,
        shifts: 8,
        unpaidBreakMinutes: 90,
        corrected: 2,
        waiting: 1,
        ownerOnly: 1,
        open: 1,
      },
      days: [
        // Open.
        shift({
          id: id(101),
          date: "2026-10-01",
          out: null,
          minutes: 300,
          unpaidBreakMinutes: 0,
        }),
        // Corrected, with no time out before it was.
        shift({
          id: id(102),
          date: "2026-10-03",
          source: "manager",
          correction: {
            kind: "corrected",
            by: 'שירן "הדגמה"',
            note: "שכחה לצאת \\ $& $1",
          },
          original: { in: "09:00", out: null },
        }),
        // Added, with no name and no note.
        shift({
          id: id(103),
          date: "2026-10-03",
          in: "18:00",
          out: "23:30",
          minutes: 310,
          unpaidBreakMinutes: 20,
          source: "added",
          correction: { kind: "added", by: null, note: null },
        }),
        // Times before a correction, and no name.
        shift({
          id: id(104),
          date: "2026-10-12",
          source: "typed",
          correction: { kind: "corrected", by: null, note: null },
          original: { in: "08:55", out: "17:05" },
        }),
        // Waiting for an owner, set by themselves.
        shift({
          id: id(105),
          date: "2026-10-14",
          source: "self",
          waiting: true,
          ownerOnly: true,
        }),
        // A night, and one from midnight.
        shift({
          id: id(106),
          date: "2026-10-29",
          in: "22:00",
          out: "06:30",
          minutes: 510,
          unpaidBreakMinutes: 0,
          source: "scan",
        }),
        shift({
          id: id(107),
          date: "2026-10-31",
          in: "00:00",
          out: "08:00",
          source: "owner",
        }),
        // Dated outside the month, and times that are no HH:MM.
        shift({
          id: id(108),
          date: "2026-11-01",
          in: "9:05",
          out: "24:00",
          source: "off",
        }),
        shift({ id: id(109), date: "2026-09-30", source: "none" }),
      ],
      // Two wages, and none before the first.
      wage: {
        spans: [
          { agorot: 3800, since: "2026-10-03" },
          { agorot: 4000, since: "2026-10-15" },
        ],
        missing: { since: "2026-10-03" },
      },
      payrollNumber: null,
      noNumber: true,
      minor: true,
      rates,
      absenceDays: { vacation: 2, sick: 1, reserve: 0, other: 3 },
    },
    // Off the staff, the engine couldn't run: no wage, rates or days away.
    // Persons 2-4 have one of the person's bits each (former, minor, no
    // number), so a bit read for another fails.
    {
      userId: id(2),
      name: null,
      photo: null,
      form: "f",
      former: true,
      totals: NO_PAY_TOTALS,
      days: [],
      wage: null,
      payrollNumber: "0042",
      noNumber: false,
      minor: false,
      rates: null,
      absenceDays: null,
    },
    // A wage never set, a minor; and one at the month's start, no number.
    {
      userId: id(3),
      name: "Yoav",
      photo: null,
      form: "m",
      former: false,
      totals: { ...NO_PAY_TOTALS, minutes: 450, days: 1, shifts: 1 },
      days: [shift({ id: id(301), date: "2026-10-05" })],
      wage: { spans: [], missing: { since: null } },
      payrollNumber: "7",
      noNumber: false,
      minor: true,
      rates: { ...rates, days: [], segments: [], remarks: [], aboutPay: [] },
      absenceDays: { vacation: 0, sick: 0, reserve: 0, other: 0 },
    },
    {
      userId: id(4),
      name: "Maya",
      photo: null,
      form: "f",
      former: false,
      totals: NO_PAY_TOTALS,
      days: [],
      wage: { spans: [{ agorot: 3500, since: "2026-10-01" }], missing: null },
      payrollNumber: null,
      noNumber: true,
      minor: false,
      rates: {
        ...rates,
        estimateAgorot: null,
        missingWage: false,
        holidayPay: [],
        days: [],
      },
      absenceDays: null,
    },
  ];
}

/** A business of `count` people, each a usual month of 22 shifts, as the 300 test business has. */
function business(count: number): PayPerson[] {
  return Array.from({ length: count }, (_, n) => {
    const userId = `80000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
    const dates = Array.from(
      { length: 22 },
      (_, d) => `${MONTH}-${String(d + 1).padStart(2, "0")}`,
    );
    const long = (d: number) => d % 4 === 0;
    const days = dates.map((date, d) =>
      shift({
        id: `81000000-0000-4000-a${String(n).padStart(3, "0")}-${String(d).padStart(12, "0")}`,
        date,
        in: "08:00",
        out: long(d) ? "18:00" : "16:30",
        minutes: long(d) ? 570 : 480,
      }),
    );
    const minutes = days.reduce((sum, day) => sum + day.minutes, 0);
    const buckets = { ...NO_BUCKETS, regular: 22 * 480, ot125: 6 * 90 };
    return {
      userId,
      name: `עובד מספר ${n}`,
      photo: null,
      form: "m" as const,
      former: false,
      totals: {
        ...NO_PAY_TOTALS,
        minutes,
        days: 22,
        shifts: 22,
        unpaidBreakMinutes: 660,
      },
      days,
      wage: { spans: [{ agorot: 3800, since: `${MONTH}-01` }], missing: null },
      payrollNumber: String(1000 + n),
      noNumber: false,
      minor: false,
      rates: {
        restDay: 6 as const,
        minutes,
        buckets,
        nightShifts: 0,
        segments: [
          {
            agorot: 3800,
            from: `${MONTH}-01`,
            to: `${MONTH}-31`,
            buckets,
            amountAgorot: 425_000,
            days: 22,
            minutes,
            nightShifts: 0,
            unpaidBreakMinutes: 660,
          },
        ],
        holidayPay: [],
        estimateAgorot: 425_000,
        missingWage: false,
        remarks: [],
        aboutPay: [],
        toCheck: 0,
        open: 0,
        days: dates.map((date, d) =>
          ratesDay({
            date,
            minutes: long(d) ? 570 : 480,
            buckets: {
              ...NO_BUCKETS,
              regular: 480,
              ot125: long(d) ? 90 : 0,
            },
          }),
        ),
      },
      absenceDays: { vacation: 0, sick: 0, reserve: 0, other: 0 },
    };
  });
}

describe("the month's people, packed for the browser", () => {
  it("read back exactly on the demo's months, but each shift's id", () => {
    for (const data of [
      demoPayMonth(),
      // Amounts off: no estimate anywhere.
      demoPayMonth(undefined, undefined, "off"),
      // Noa's days away.
      demoPayMonth(undefined, undefined, undefined, undefined, undefined, "1"),
      // Those with no wage alone.
      demoPayMonth(undefined, "noWage"),
    ]) {
      expect(data.people.length).toBeGreaterThan(0);
      expect(roundTrip(data.people, data.month)).toStrictEqual(
        asReadBack(data.people),
      );
    }
  });

  it("read back exactly on every edge it has a rule for", () => {
    const people = edgePeople();
    expect(roundTrip(people)).toStrictEqual(asReadBack(people));
    // And in another month, where every date is outside it.
    expect(roundTrip(people, "2027-01")).toStrictEqual(asReadBack(people));
  });

  it("keeps a day of the month as its day, a time as minutes, and the rest as it was", () => {
    const [person] = packPayPeople(edgePeople().slice(0, 1), MONTH);
    const days = person?.[10] ?? [];
    // Open: no time out.
    expect(days[0]?.slice(0, 3)).toEqual([1, 540, null]);
    // A night, and one from midnight.
    expect(days[5]?.slice(0, 3)).toEqual([29, 22 * 60, 6 * 60 + 30]);
    expect(days[6]?.slice(0, 3)).toEqual([31, 0, 8 * 60]);
    // Outside the month and no HH:MM: as they were.
    expect(days[7]?.slice(0, 3)).toEqual(["2026-11-01", "9:05", 24 * 60]);
    expect(days[8]?.[0]).toBe("2026-09-30");
    // No correction and no times before: left off.
    expect(days[0]).toHaveLength(7);
    // A correction with no times before keeps its place alone.
    expect(days[2]).toHaveLength(8);
    expect(days[1]).toHaveLength(9);
    // A plain rates day is its date, minutes, shifts and regular minutes.
    const ratesDays = person?.[9]?.[12] ?? [];
    expect(ratesDays[3]).toEqual([20, 450, 1, 450]);
    expect(ratesDays[4]).toEqual([21, 0, 1]);
  });

  it("is the same once it went through JSON, as it does to the browser", () => {
    for (const people of [edgePeople(), demoPayMonth().people]) {
      const pack: PayPack = packPayPeople(people, MONTH);
      expect(JSON.parse(JSON.stringify(pack))).toStrictEqual(pack);
      expect(
        unpackPayPeople(JSON.parse(JSON.stringify(pack)), MONTH),
      ).toStrictEqual(asReadBack(people));
    }
  });

  it("sends no shift's id, but where one of the engine's flags names its entry, kept whole", () => {
    for (const people of [edgePeople(), demoPayMonth().people]) {
      const text = JSON.stringify(packPayPeople(people, MONTH));
      // The flags that name an entry (a shift too long, a night after a
      // holiday) say which, as they do today; nothing else does.
      const named = new Set(
        people.flatMap((person) =>
          [
            ...(person.rates?.remarks ?? []),
            ...(person.rates?.days.flatMap((day) => day.remarks) ?? []),
          ].flatMap((one) => ("entryId" in one ? [one.entryId] : [])),
        ),
      );
      const ids = people.flatMap((person) => person.days.map((day) => day.id));
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) {
        if (named.has(id)) expect(text).toContain(id);
        else expect(text).not.toContain(id);
      }
    }
  });

  it("keeps the shifts' ids unique in each month, as the lists key them", () => {
    const people = roundTrip(demoPayMonth().people);
    const ids = people.flatMap((person) => person.days.map((day) => day.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists every total and every source the app has words for", () => {
    expect([...TOTAL_KEYS].sort()).toEqual(Object.keys(NO_PAY_TOTALS).sort());
    expect([...PAY_SOURCES].sort()).toEqual(
      Object.keys(he.app.pay.day.source).sort(),
    );
  });

  it("fails the typecheck for a list missing a total or a source (checked by tsc, in pnpm check)", () => {
    expectTypeOf<
      ListsEvery<typeof TOTAL_KEYS, keyof PayTotals>
    >().toEqualTypeOf<true>();
    expectTypeOf<
      ListsEvery<typeof PAY_SOURCES, PaySource>
    >().toEqualTypeOf<true>();
    // One left out, a new source not listed yet, a new optional total: no
    // list of every one.
    expectTypeOf<
      ListsEvery<readonly ["minutes"], keyof PayTotals>
    >().toBeNever();
    expectTypeOf<
      ListsEvery<typeof PAY_SOURCES, PaySource | "newone">
    >().toBeNever();
    expectTypeOf<
      ListsEvery<typeof TOTAL_KEYS, keyof (PayTotals & { more?: number })>
    >().toBeNever();
  });

  it("refuses what it has no place for, rather than guess", () => {
    const [person] = edgePeople();
    if (!person) throw new Error("edge");
    const day = person.days[0];
    if (!day) throw new Error("day");
    const wrong = {
      ...person,
      days: [{ ...day, source: "elsewhere" as PayDay["source"] }],
    };
    expect(() => packPayPeople([wrong], MONTH)).toThrow(/source/);
    const pack = packPayPeople([person], MONTH);
    const bad = structuredClone(pack);
    if (bad[0]) bad[0][3] = 9;
    expect(() => unpackPayPeople(bad, MONTH)).toThrow(/form/);
  });

  it("stays small at 300 people: at most 1.4 KB a person as JSON, a fraction of the people as they are", () => {
    const people = business(300);
    const pack = packPayPeople(people, MONTH);
    expect(unpackPayPeople(pack, MONTH)).toStrictEqual(asReadBack(people));
    const perPerson = bytes(pack) / people.length;
    expect(perPerson).toBeLessThanOrEqual(1.4 * 1024);
    expect(bytes(pack)).toBeLessThan(bytes(people) / 3);
  });
});
