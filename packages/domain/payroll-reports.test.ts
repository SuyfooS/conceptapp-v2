import { describe, expect, it } from "vitest";
import { pensionByFund, stateTotals } from "./payroll-reports";
import { type PayslipInput, payslipOf } from "./payslip";

const make = (userId: string, extra: Partial<PayslipInput> = {}) => {
  const payslip = payslipOf({
    userId,
    month: "2026-10",
    earnings: [
      {
        kind: "regular",
        agorot: 1_000_000,
        minutes: null,
        hourlyAgorot: null,
        date: null,
      },
    ],
    tax: { kind: "main", creditPointsHundredths: 225 },
    insuranceGroup: "adult",
    insuredElsewhere: false,
    pension: {
      due: true,
      startsInMonth: null,
      heldUntil: null,
      catchUpFrom: null,
    },
    ...extra,
  });
  if (!payslip) throw new Error("no payslip");
  return payslip;
};

const slips = [
  make("a"),
  make("b", {
    pension: {
      due: true,
      startsInMonth: null,
      heldUntil: "2026-12-31",
      catchUpFrom: null,
    },
  }),
  make("c", { pension: { due: false, why: "waiting", from: "2027-01-01" } }),
  make("d"),
];

describe("pensionByFund", () => {
  it("groups by fund, those with none first, and leaves out who owes none", () => {
    const funds: Record<string, string> = { a: "migdal_makefet", b: "unknown" };
    const report = pensionByFund(slips, (id) => funds[id] ?? null);
    expect(
      report.map((f) => [f.fund, f.people, f.totalAgorot, f.heldAgorot]),
    ).toEqual([
      [null, 2, 185_000, 185_000],
      ["migdal_makefet", 1, 185_000, 0],
    ]);
    expect(report[0]?.lines.map((l) => [l.userId, l.held])).toEqual([
      ["b", true],
      ["d", false],
    ]);
  });
});

describe("stateTotals", () => {
  it("adds the month up, each part once", () => {
    const t = stateTotals(slips);
    expect(t.people).toBe(4);
    expect(t.grossAgorot).toBe(4_000_000);
    expect(t.pensionAgorot).toBe(555_000);
    expect(t.insurance.totalAgorot).toBe(
      t.insurance.employeesAgorot + t.insurance.employerAgorot,
    );
    // Gross, less what goes to the state and the employees' own pension.
    expect(t.netAgorot).toBe(
      t.grossAgorot -
        t.incomeTax.withheldAgorot -
        t.insurance.employeesAgorot -
        180_000,
    );
    expect(t.employerCostAgorot).toBe(
      t.grossAgorot + t.insurance.employerAgorot + 375_000,
    );
  });
});
