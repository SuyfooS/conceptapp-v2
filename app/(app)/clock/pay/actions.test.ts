import { beforeEach, describe, expect, it, vi } from "vitest";

// The details' save (payroll P5) with who saves and the database stood in
// for. It holds what the screen of everyone's details (closing the pilot,
// PR 22) leans on: a form of the number alone sends the number alone, so a
// rest day, a law or school changed on the person's page since that screen
// was drawn stays as the database has it; the person page's whole form
// still sends every field.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  currentMember: vi.fn(),
  payAccess: vi.fn(),
  setPayrollDetails: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("../../member", () => ({ currentMember: mocks.currentMember }));
vi.mock("./pay-access", () => ({ payAccess: mocks.payAccess }));
vi.mock("./pay-month", () => ({ currentPayrollReads: vi.fn() }));
vi.mock("../../../push/server", () => ({ pushSoon: vi.fn() }));
vi.mock("@db/payroll", () => ({ notePayrollAccess: vi.fn() }));
vi.mock("@db/payroll-details", () => ({
  setPayrollDetails: mocks.setPayrollDetails,
  setEmploymentPeriod: vi.fn(),
}));
vi.mock("@db/payroll-months", () => ({
  closePayrollMonth: vi.fn(),
  getClosedMonths: vi.fn(),
  reopenPayrollMonth: vi.fn(),
}));
vi.mock("@db/wages", () => ({ setHourlyWage: vi.fn() }));

const { setDetailsAction } = await import("./actions");
const { detailsFormOf } = await import("@domain/pay-details-list");
const { EMPTY_DATE } = await import("@domain/typed-date");

const BUSINESS = "11111111-1111-4111-a111-111111111111";
const OWNER = "00000000-0000-4000-a000-000000000001";
const NOA = "00000000-0000-4000-a000-000000000003";

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.currentMember.mockResolvedValue({
    userId: OWNER,
    viewing: null,
    membership: { business: { id: BUSINESS } },
  });
  mocks.payAccess.mockResolvedValue({
    userId: OWNER,
    businessId: BUSINESS,
    role: "owner",
    today: "2026-11-05",
    birth: true,
  });
  mocks.setPayrollDetails.mockResolvedValue({ ok: true });
});

describe("setDetailsAction", () => {
  it("sends the number alone for a form of the number alone", async () => {
    expect(await setDetailsAction(NOA, detailsFormOf(" 105 "))).toEqual({
      ok: true,
    });
    expect(mocks.setPayrollDetails).toHaveBeenCalledWith(OWNER, BUSINESS, NOA, {
      payroll_number: "105",
    });
    // Cleared: the number goes, and still nothing else.
    await setDetailsAction(NOA, detailsFormOf(""));
    expect(mocks.setPayrollDetails).toHaveBeenLastCalledWith(
      OWNER,
      BUSINESS,
      NOA,
      { payroll_number: null },
    );
  });

  it("refuses a wrong number of the number alone, sending nothing", async () => {
    expect(await setDetailsAction(NOA, detailsFormOf("10 5"))).toEqual({
      ok: false,
      failure: "invalid",
      errors: { payrollNumber: "invalid" },
    });
    expect(mocks.setPayrollDetails).not.toHaveBeenCalled();
  });

  it("still sends every field of the person page's whole form", async () => {
    await setDetailsAction(NOA, {
      payrollNumber: "105",
      restDay: "5",
      hoursLaw: "trust",
      compulsoryEducation: false,
      birth: EMPTY_DATE,
    });
    expect(mocks.setPayrollDetails).toHaveBeenCalledWith(OWNER, BUSINESS, NOA, {
      payroll_number: "105",
      rest_day: 5,
      hours_law: "trust",
      compulsory_education: false,
    });
  });
});
