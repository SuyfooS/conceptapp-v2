import { beforeEach, describe, expect, it, vi } from "vitest";

// The file for payroll's reads (payroll P8, the measuring plan's fix F4),
// with the database stood in for and the pay screens' own loaders real. Its
// route is no render, so React's cache keeps nothing there (in this test
// either: its `cache` calls the function every time). It holds what the
// file reads: the month's window, then, for the closed month before, only
// the month that window lacks, the open entries once, and that month worked
// out once, its reads giving the days that changed their names; and each
// file its own reads, nothing kept between two.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  currentMember: vi.fn(),
  payAccess: vi.fn(),
  currentModuleSettings: vi.fn(),
  currentWording: vi.fn(),
  getPayPeople: vi.fn(),
  getCorrections: vi.fn(),
  getOpenEntries: vi.fn(),
  getEntriesStartingIn: vi.fn(),
  getCancelledEntries: vi.fn(),
  getAbsences: vi.fn(),
  getPayrollDetails: vi.fn(),
  getEmploymentPeriods: vi.fn(),
  getPayrollMonthRecord: vi.fn(),
  getWages: vi.fn(),
  payrollFileOf: vi.fn(),
}));
vi.mock("../../../member", () => ({ currentMember: mocks.currentMember }));
vi.mock("../pay-access", () => ({ payAccess: mocks.payAccess }));
vi.mock("../../../modules", () => ({
  currentModuleSettings: mocks.currentModuleSettings,
}));
vi.mock("../../../current-wording", () => ({
  currentWording: mocks.currentWording,
}));
vi.mock("@db/payroll", () => ({
  getPayPeople: mocks.getPayPeople,
  getCorrections: mocks.getCorrections,
}));
vi.mock("@db/time-clock", () => ({
  getOpenEntries: mocks.getOpenEntries,
  getEntriesStartingIn: mocks.getEntriesStartingIn,
  getCancelledEntries: mocks.getCancelledEntries,
}));
vi.mock("@db/absences", () => ({ getAbsences: mocks.getAbsences }));
vi.mock("@db/payroll-details", () => ({
  getPayrollDetails: mocks.getPayrollDetails,
  getEmploymentPeriods: mocks.getEmploymentPeriods,
}));
vi.mock("@db/payroll-months", () => ({
  getPayrollMonthRecord: mocks.getPayrollMonthRecord,
}));
vi.mock("@db/wages", () => ({
  getWages: mocks.getWages,
  wagesByPerson: () => new Map(),
}));
// The file itself (its sheets, the XLSX) has tests of its own: here only
// what it is given.
vi.mock("./file", () => ({ payrollFileOf: mocks.payrollFileOf }));

const { currentPayrollFile } = await import("./export-data");
const { payrollInputOf, payrollReadOf } = await import("../pay-month");
const { manifest } = await import("@modules/time_clock/manifest");
const { payrollMonth } = await import("@domain/payroll");
const { closedSnapshot } = await import("@domain/payroll-diff");
const { timeEntry } = await import("@domain/time-clock");
const { slicesOf } = await import("@domain/hours-window");
const { PAY_WINDOW_SLICES } = await import("../pay-hours");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const ACCOUNTANT = "00000000-0000-4000-a000-000000000002";
const NOA = "00000000-0000-4000-a000-000000000003";
const TZ = "Asia/Jerusalem";
const PLACE = { timeZone: TZ, shabbatCity: null };
const SETTINGS = manifest.settings.parse({});

/** A shift of Noa's from 09:00 to 17:00 in Israel. */
const shift = (n: number, date: string) =>
  timeEntry.parse({
    id: `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    userId: NOA,
    clockIn: `${date}T06:00:00.000Z`,
    clockOut: `${date}T14:00:00.000Z`,
    source: "punch",
  });
// One in each of June to October: June is in September's window only.
const ENTRIES = [
  shift(1, "2026-06-15"),
  shift(2, "2026-07-14"),
  shift(3, "2026-08-11"),
  shift(4, "2026-09-15"),
  shift(5, "2026-10-12"),
];

/** September closed in October with nobody in it: Noa's day is a difference. */
const closedSeptember = () => {
  const month = payrollMonth(
    payrollInputOf({
      month: "2026-09",
      place: PLACE,
      settings: SETTINGS,
      entries: [],
      people: [],
      absences: [],
      now: new Date("2026-10-03T08:00:00Z"),
    }),
  );
  return {
    month: "2026-09",
    closedAt: "2026-10-03T08:00:00.000Z",
    closedBy: ACCOUNTANT,
    reopenedAt: null,
    reopenedBy: null,
    reopenReason: null,
    snapshot: JSON.parse(
      JSON.stringify(closedSnapshot(month, SETTINGS, PLACE, [])),
    ),
    engineVersion: month.engineVersion,
  };
};

const october = payrollReadOf("2026-10", TZ);
const september = payrollReadOf("2026-09", TZ);

/** The spans the hours were read for, in the order they were asked. */
const spansRead = () =>
  mocks.getEntriesStartingIn.mock.calls.map(([business, from, to, userId]) => ({
    business,
    from: (from as Date).toISOString(),
    to: (to as Date).toISOString(),
    userId,
  }));
const span = (from: Date, to: Date) => ({
  business: BUSINESS,
  from: from.toISOString(),
  to: to.toISOString(),
  userId: undefined,
});
/** A span of the business's hours as it is read: in slices side by side (fix F6). */
const sliced = (from: Date, to: Date) =>
  slicesOf({ from: from.getTime(), to: to.getTime() }, PAY_WINDOW_SLICES).map(
    (one) => span(new Date(one.from), new Date(one.to)),
  );

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.currentMember.mockResolvedValue({
    userId: ACCOUNTANT,
    name: "Galit",
    viewing: null,
    membership: {
      role: "accountant",
      business: { id: BUSINESS, name: "Demo", slug: "demo", place: PLACE },
    },
  });
  mocks.payAccess.mockResolvedValue({
    userId: ACCOUNTANT,
    businessId: BUSINESS,
    role: "accountant",
    timeZone: TZ,
    today: "2026-11-05",
    viewOnly: false,
    currentMonth: "2026-11",
    defaultMonth: "2026-10",
    fixes: false,
    birth: true,
    back: null,
  });
  mocks.currentModuleSettings.mockResolvedValue(SETTINGS);
  mocks.currentWording.mockResolvedValue({});
  mocks.getPayPeople.mockResolvedValue([
    {
      userId: NOA,
      name: "Noa",
      photo: null,
      addressForm: null,
      role: "worker",
      active: true,
    },
  ]);
  mocks.getCorrections.mockResolvedValue([]);
  mocks.getOpenEntries.mockResolvedValue([]);
  mocks.getEntriesStartingIn.mockImplementation(
    async (_business: string, from: Date, to: Date) =>
      ENTRIES.filter((entry) => {
        const at = Date.parse(entry.clockIn);
        return at >= from.getTime() && at < to.getTime();
      }),
  );
  mocks.getCancelledEntries.mockResolvedValue([]);
  mocks.getAbsences.mockResolvedValue([]);
  mocks.getPayrollDetails.mockResolvedValue(new Map());
  mocks.getEmploymentPeriods.mockResolvedValue(new Map());
  mocks.getPayrollMonthRecord.mockImplementation(
    async (_business: string, month: string) =>
      month === "2026-09" ? closedSeptember() : null,
  );
  mocks.getWages.mockResolvedValue([]);
  mocks.payrollFileOf.mockReturnValue({
    bytes: new Uint8Array(),
    fileName: "hours-demo-2026-10.xlsx",
    title: "Hours.xlsx",
    people: 1,
    shifts: 1,
    engineVersion: "payroll-1",
  });
});

describe("currentPayrollFile's reads", () => {
  it("reads the month's window, then only the month the closed month before lacks", async () => {
    // The windows overlap but for September's first month.
    expect(september.from.getTime()).toBeLessThan(october.from.getTime());
    expect(september.to.getTime()).toBeLessThanOrEqual(october.to.getTime());

    const file = await currentPayrollFile("2026-10");
    expect(file?.month).toBe("2026-10");
    expect(spansRead()).toEqual([
      ...sliced(october.from, october.to),
      ...sliced(september.from, october.from),
    ]);
    expect(spansRead().length).toBeGreaterThan(2);
    expect(mocks.getOpenEntries).toHaveBeenCalledTimes(1);
    // October and September worked out once each: the days that changed
    // are named from September's reads, not read a third time.
    expect(mocks.getPayPeople).toHaveBeenCalledTimes(2);
    expect(mocks.getWages).toHaveBeenCalledTimes(2);
  });

  it("names the closed month's changed days from the reads it was worked out with", async () => {
    await currentPayrollFile("2026-10");
    const [args] = mocks.payrollFileOf.mock.calls[0] ?? [];
    expect(args.differences.month).toBe("2026-09");
    expect(
      args.differences.rows.map(
        (row: {
          userId: string;
          name: string | null;
          day: { date: string };
        }) => ({
          userId: row.userId,
          name: row.name,
          date: row.day.date,
        }),
      ),
    ).toEqual([{ userId: NOA, name: "Noa", date: "2026-09-15" }]);
    // Its cancelled shifts, for the reasons: read since a day changed.
    expect(mocks.getCancelledEntries).toHaveBeenCalledTimes(1);
  });

  it("reads only the month's window when the month before isn't closed", async () => {
    mocks.getPayrollMonthRecord.mockResolvedValue(null);
    await currentPayrollFile("2026-10");
    expect(spansRead()).toEqual(sliced(october.from, october.to));
    expect(mocks.getPayPeople).toHaveBeenCalledTimes(1);
  });

  it("keeps nothing between two files, made one after another or at once", async () => {
    await currentPayrollFile("2026-10");
    await currentPayrollFile("2026-10");
    expect(mocks.getOpenEntries).toHaveBeenCalledTimes(2);
    const once = [
      ...sliced(october.from, october.to),
      ...sliced(september.from, october.from),
    ];
    expect(spansRead()).toEqual([...once, ...once]);
    mocks.getOpenEntries.mockClear();
    mocks.getEntriesStartingIn.mockClear();
    await Promise.all([
      currentPayrollFile("2026-10"),
      currentPayrollFile("2026-10"),
    ]);
    expect(mocks.getOpenEntries).toHaveBeenCalledTimes(2);
    expect(spansRead().sort((a, b) => a.from.localeCompare(b.from))).toEqual(
      [...once, ...once].sort((a, b) => a.from.localeCompare(b.from)),
    );
  });

  it("reads nothing for someone who may not see pay", async () => {
    mocks.payAccess.mockResolvedValue(null);
    expect(await currentPayrollFile("2026-10")).toBeNull();
    expect(mocks.getEntriesStartingIn).not.toHaveBeenCalled();
    expect(mocks.getOpenEntries).not.toHaveBeenCalled();
  });
});
