import { beforeEach, describe, expect, it, vi } from "vitest";

// Everyone's details for payroll on one screen (closing the pilot, PR 22),
// with who may open the pay screens (`payAccess`) and every read stood in
// for. It holds the rules the screen keeps: someone who may not see pay gets
// nothing, and nothing is read for them, no wage least of all; the month is
// the pay screens' month; someone who left is listed only with shifts or
// days away in it, as the month's file lists them; and each row offers what
// the person page would, nothing in a view.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  payAccess: vi.fn(),
  getPayPeople: vi.fn(),
  getPayrollDetails: vi.fn(),
  getEmploymentPeriods: vi.fn(),
  getClosedMonths: vi.fn(),
  payEntries: vi.fn(),
  getWages: vi.fn(),
  payrollAbsences: vi.fn(),
}));
vi.mock("./pay-access", () => ({ payAccess: mocks.payAccess }));
vi.mock("./pay-month", () => ({ payrollAbsences: mocks.payrollAbsences }));
vi.mock("@db/payroll", () => ({ getPayPeople: mocks.getPayPeople }));
vi.mock("@db/payroll-details", () => ({
  getPayrollDetails: mocks.getPayrollDetails,
  getEmploymentPeriods: mocks.getEmploymentPeriods,
}));
vi.mock("@db/payroll-months", () => ({
  getClosedMonths: mocks.getClosedMonths,
}));
// The request's one read of the hours (F4), as getTimeEntries answers.
vi.mock("./pay-hours", () => ({ payEntries: mocks.payEntries }));
vi.mock("@db/wages", () => ({
  getWages: mocks.getWages,
  // As the real one: each person's rows, oldest first as read.
  wagesByPerson: (wages: { userId: string }[]) => {
    const byPerson = new Map<string, unknown[]>();
    for (const { userId, ...wage } of wages) {
      byPerson.set(userId, [...(byPerson.get(userId) ?? []), wage]);
    }
    return byPerson;
  },
}));

const { currentPayDetails } = await import("./details-list");
const { DEFAULT_DETAILS } = await import("@domain/payroll-details");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const OWNER = "00000000-0000-4000-a000-000000000001";
const ACCOUNTANT = "00000000-0000-4000-a000-000000000002";
const NOA = "00000000-0000-4000-a000-000000000003";
const MAYA = "00000000-0000-4000-a000-000000000004";
const LIOR = "00000000-0000-4000-a000-000000000005";
const TOM = "00000000-0000-4000-a000-000000000006";

/** A pay holder on 5 November 2026, so the screens open on October. */
const access = (more: Record<string, unknown> = {}) => ({
  userId: OWNER,
  businessId: BUSINESS,
  role: "owner",
  timeZone: "Asia/Jerusalem",
  today: "2026-11-05",
  viewOnly: false,
  currentMonth: "2026-11",
  defaultMonth: "2026-10",
  fixes: true,
  birth: true,
  back: "team",
  ...more,
});

const member = (userId: string, name: string, role: string, active = true) => ({
  userId,
  name,
  photo: null,
  addressForm: null,
  role,
  active,
});

/** A shift on a day of October, at 09:00 in Israel. */
const shift = (userId: string, date: string) => ({
  id: `e-${userId}-${date}`,
  userId,
  clockIn: `${date}T06:00:00.000Z`,
  clockOut: `${date}T14:00:00.000Z`,
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.payAccess.mockResolvedValue(access());
  mocks.getPayPeople.mockResolvedValue([
    member(OWNER, "Uri", "owner"),
    member(ACCOUNTANT, "Galit", "accountant"),
    member(NOA, "Noa", "worker"),
    member(MAYA, "Maya", "worker", false),
    member(LIOR, "Lior", "worker", false),
  ]);
  mocks.getPayrollDetails.mockResolvedValue(
    new Map([[NOA, { ...DEFAULT_DETAILS, payrollNumber: "102" }]]),
  );
  mocks.getEmploymentPeriods.mockResolvedValue(new Map());
  mocks.getClosedMonths.mockResolvedValue([]);
  // Maya worked in October before she left; Lior only in September, which
  // the month's range doesn't hold.
  mocks.payEntries.mockResolvedValue([shift(MAYA, "2026-10-12")]);
  // Days away over October's weeks: none yet.
  mocks.payrollAbsences.mockResolvedValue([]);
  mocks.getWages.mockResolvedValue([
    {
      userId: NOA,
      id: "w1",
      agorot: 3800,
      from: "2026-10-01",
      setAt: "2026-09-28T07:00:00.000Z",
      setBy: OWNER,
      note: null,
    },
  ]);
});

describe("currentPayDetails", () => {
  it("gives someone who may not see pay nothing, and reads nothing for them", async () => {
    mocks.payAccess.mockResolvedValue(null);
    expect(await currentPayDetails("2026-10")).toBeNull();
    for (const read of [
      mocks.getPayPeople,
      mocks.getPayrollDetails,
      mocks.getEmploymentPeriods,
      mocks.getClosedMonths,
      mocks.payEntries,
      mocks.getWages,
      mocks.payrollAbsences,
    ]) {
      expect(read).not.toHaveBeenCalled();
    }
  });

  it("lists the staff and who left with shifts in the month, missing first", async () => {
    const data = await currentPayDetails(undefined);
    expect(data?.month).toBe("2026-10");
    expect(data?.today).toBe("2026-11-05");
    expect(data?.from).toBe("2026-10-01");
    expect(data?.rows.map((row) => row.person.name)).toEqual([
      "Maya",
      "Noa",
      "Uri",
    ]);
    // Maya worked in October: the month's file lacks her number.
    expect(data?.counts).toEqual({ noNumber: 1, noNumberWorked: 1, noWage: 1 });
    const maya = data?.rows[0];
    expect(maya?.former).toBe(true);
    expect(maya?.worked).toBe(true);
    expect(maya?.person.form).toBe("x");
    expect(maya?.wage.from).toBe("2026-10-01");
    expect(data?.rows[1]?.wage.atStart).toEqual({
      agorot: 3800,
      from: "2026-10-01",
    });
    // Everything read for the business, and the month's shifts only.
    expect(mocks.getWages).toHaveBeenCalledWith(BUSINESS);
    const [business, from, to] = mocks.payEntries.mock.calls[0] ?? [];
    expect(business).toBe(BUSINESS);
    expect((from as Date).toISOString()).toBe("2026-09-30T21:00:00.000Z");
    expect((to as Date).toISOString()).toBe("2026-10-31T22:00:00.000Z");
    expect(mocks.payrollAbsences).toHaveBeenCalledWith(BUSINESS, "2026-10");
  });

  it("lists who left with only days away in the month, as the month's file does", async () => {
    // Lior was on vacation in October, and Tom only in the September days
    // of October's first week, which aren't October's.
    mocks.getPayPeople.mockResolvedValue([
      member(OWNER, "Uri", "owner"),
      member(LIOR, "Lior", "worker", false),
      member(TOM, "Tom", "worker", false),
    ]);
    mocks.payEntries.mockResolvedValue([]);
    mocks.payrollAbsences.mockResolvedValue([
      { userId: LIOR, kind: "vacation", from: "2026-10-01", to: "2026-10-03" },
      { userId: TOM, kind: "vacation", from: "2026-09-28", to: "2026-09-30" },
    ]);
    const data = await currentPayDetails("2026-10");
    expect(data?.rows.map((row) => row.person.name)).toEqual(["Lior", "Uri"]);
    const lior = data?.rows[0];
    expect(lior?.former).toBe(true);
    // No shifts: the month's card doesn't count her number.
    expect(lior?.worked).toBe(false);
    expect(lior?.can).toBe("set");
    expect(data?.counts).toEqual({ noNumber: 1, noNumberWorked: 0, noWage: 1 });
  });

  it("takes the month asked, up to this one, as the pay screens do", async () => {
    expect((await currentPayDetails("2026-11"))?.month).toBe("2026-11");
    expect((await currentPayDetails("2026-11"))?.from).toBe("2026-11-01");
    expect((await currentPayDetails("2027-01"))?.month).toBe("2026-10");
    expect((await currentPayDetails("not a month"))?.month).toBe("2026-10");
  });

  it("starts a typed wage past a month closed for payroll", async () => {
    mocks.getClosedMonths.mockResolvedValue(["2026-10"]);
    const data = await currentPayDetails("2026-10");
    expect(data?.from).toBe("2026-11-01");
    expect(data?.closed).toEqual(["2026-10"]);
  });

  it("offers the accountant everyone but the owner, whose row reads only", async () => {
    mocks.payAccess.mockResolvedValue(
      access({ userId: ACCOUNTANT, role: "accountant", birth: true }),
    );
    const data = await currentPayDetails("2026-10");
    const can = Object.fromEntries(
      (data?.rows ?? []).map((row) => [row.person.name, row.can]),
    );
    expect(can).toEqual({ Maya: "set", Noa: "set", Uri: "ownerOnly" });
    const uri = data?.rows.find((row) => row.person.userId === OWNER);
    expect(uri?.wage.from).toBeNull();
  });

  it("reads everything in a view and offers nothing to change", async () => {
    mocks.payAccess.mockResolvedValue(
      access({ userId: ACCOUNTANT, role: "accountant", viewOnly: true }),
    );
    const data = await currentPayDetails("2026-10");
    expect(data?.viewOnly).toBe(true);
    expect(data?.rows.every((row) => row.can === "viewOnly")).toBe(true);
    expect(data?.rows.every((row) => row.wage.from === null)).toBe(true);
    // What is missing is still said.
    expect(data?.counts).toEqual({ noNumber: 1, noNumberWorked: 1, noWage: 1 });
  });

  it("offers a manager who holds pay a worker's row, never their own or the owner's", async () => {
    mocks.getPayPeople.mockResolvedValue([
      member(OWNER, "Uri", "owner"),
      member(NOA, "Noa", "manager"),
      member(TOM, "Tom", "worker"),
    ]);
    mocks.payAccess.mockResolvedValue(
      access({ userId: NOA, role: "manager", birth: false }),
    );
    const data = await currentPayDetails("2026-10");
    const can = Object.fromEntries(
      (data?.rows ?? []).map((row) => [row.person.name, row.can]),
    );
    // A worker's row is theirs to change, number and wage.
    expect(can).toEqual({ Noa: "own", Tom: "set", Uri: "ownerOnly" });
    const tom = data?.rows.find((row) => row.person.userId === TOM);
    expect(tom?.wage.from).toBe("2026-10-01");
  });
});
