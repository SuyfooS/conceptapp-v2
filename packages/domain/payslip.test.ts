import { describe, expect, it } from "vitest";
import { NO_BUCKETS } from "./payroll";
import {
  bracketTax,
  type Earning,
  earningsFromHours,
  insuranceGroupIn,
  type PayslipInput,
  payslipBlockers,
  payslipOf,
  pensionPay,
} from "./payslip";
import { PAYSLIP_LAWS, payslipLawOn } from "./payslip-law";
import { PAYSLIP_READINGS } from "./payslip-readings";
import type { PensionDue } from "./pension-due";

const DUE: PensionDue = {
  due: true,
  startsInMonth: null,
  heldUntil: null,
  catchUpFrom: null,
};
const WAITING: PensionDue = { due: false, why: "waiting", from: "2027-02-01" };

const regular = (shekels: number): Earning => ({
  kind: "regular",
  agorot: shekels * 100,
  minutes: null,
  hourlyAgorot: null,
  date: null,
});

const input = (extra: Partial<PayslipInput> = {}): PayslipInput => ({
  userId: "noa",
  month: "2026-10",
  earnings: [regular(12_000)],
  tax: { kind: "main", creditPointsHundredths: 225 },
  insuranceGroup: "adult",
  insuredElsewhere: false,
  pension: DUE,
  ...extra,
});

const slip = (extra: Partial<PayslipInput> = {}) => {
  const payslip = payslipOf(input(extra));
  if (!payslip) throw new Error("no payslip");
  return payslip;
};

describe("payslipLawOn", () => {
  it("has 2026, and no figures borrowed for a year without a row", () => {
    expect(payslipLawOn("2026-01")).toBe(PAYSLIP_LAWS[0]);
    expect(payslipLawOn("2026-12")).toBe(PAYSLIP_LAWS[0]);
    expect(payslipLawOn("2025-12")).toBeNull();
    expect(payslipLawOn("2027-01")).toBeNull();
    expect(payslipOf(input({ month: "2027-01" }))).toBeNull();
  });
});

describe("bracketTax", () => {
  const brackets = payslipLawOn("2026-10")?.taxBrackets ?? [];
  // Each bracket's end, added by hand: 701; +427; +1,788; +1,891; +7,556.50.
  it.each([
    [0, 0],
    [701_000, 70_100],
    [1_006_000, 112_800],
    [1_900_000, 291_600],
    [2_510_000, 480_700],
    [4_669_000, 1_236_350],
    [4_769_000, 1_283_350],
  ])("on %i agorot is %i", (pay, tax) => {
    expect(bracketTax(pay, brackets)).toBe(tax);
  });
});

describe("payslipOf", () => {
  it("works out 12,000 ₪ by hand", () => {
    const p = slip();
    // 701 + 427 + 388; 2.25 × 242; 35% of 679 (7% of 9,700).
    expect(p.tax).toEqual({
      way: "main",
      beforeCreditsAgorot: 151_600,
      creditPointsAgorot: 54_450,
      pensionCreditAgorot: 23_765,
      agorot: 73_385,
    });
    // 7,703 at 1.04%, 3.23% and 4.51%; 4,297 at 7%, 5.17% and 7.6%.
    expect(p.insurance).toMatchObject({
      reducedPayAgorot: 770_300,
      fullPayAgorot: 429_700,
      nationalAgorot: 38_090,
      healthAgorot: 47_096,
      employerAgorot: 67_398,
    });
    expect(p.pension).toEqual({
      payAgorot: 1_200_000,
      employeeAgorot: 72_000,
      employerAgorot: 78_000,
      severanceAgorot: 72_000,
    });
    expect(p.netAgorot).toBe(969_429);
    expect(p.employerCostAgorot).toBe(1_417_398);
    expect(p.flags).toEqual([]);
  });

  it("always adds up: the gross less every deduction is the net", () => {
    for (const shekels of [0, 1, 1_234, 7_703, 7_704, 25_100, 51_910, 90_000]) {
      const p = slip({
        earnings: [regular(shekels)],
        otherDeductions: [{ id: "x", label: "x", agorot: 0 }],
      });
      expect(
        p.netAgorot +
          p.tax.agorot +
          p.insurance.nationalAgorot +
          p.insurance.healthAgorot +
          (p.pension?.employeeAgorot ?? 0),
      ).toBe(p.grossAgorot);
      expect(p.tax.agorot).toBeGreaterThanOrEqual(0);
    }
  });

  it("never gives credits back as money", () => {
    const p = slip({ earnings: [regular(4_000)] });
    expect(p.tax.beforeCreditsAgorot).toBe(40_000);
    expect(p.tax.creditPointsAgorot).toBe(40_000);
    expect(p.tax.pensionCreditAgorot).toBe(0);
    expect(p.tax.agorot).toBe(0);
  });

  it("takes the top rate with no Form 101, and says so", () => {
    const p = slip({
      earnings: [regular(1_000)],
      tax: { kind: "maximum", why: "noForm101" },
    });
    expect(p.tax.agorot).toBe(47_000);
    expect(p.flags).toEqual(["noForm101"]);
    expect(payslipBlockers(p)).toEqual([]);
    const second = slip({ tax: { kind: "maximum", why: "secondJob" } });
    expect(second.tax.way).toBe("secondJob");
    expect(second.flags).toEqual(["noCertificate"]);
  });

  it("takes a certificate's rate up to its amount, the top rate past it", () => {
    const tax = {
      kind: "certificate",
      percentBp: 1000,
      upToAgorot: 500_000,
    } as const;
    expect(slip({ earnings: [regular(6_000)], tax }).tax.agorot).toBe(97_000);
    expect(
      slip({ earnings: [regular(6_000)], tax: { ...tax, upToAgorot: null } })
        .tax.agorot,
    ).toBe(60_000);
  });

  it("takes nothing for insurance from a minor, and the employer pays the minors' rate", () => {
    const p = slip({
      earnings: [regular(3_000)],
      insuranceGroup: "minor",
      pension: { due: false, why: "age", from: "2030-01-01" },
    });
    expect(p.insurance.nationalAgorot + p.insurance.healthAgorot).toBe(0);
    expect(p.insurance.employerAgorot).toBe(1_830);
    expect(p.pension).toBeNull();
  });

  it("insures up to the maximum, and all at the full rate when insured elsewhere", () => {
    expect(slip({ earnings: [regular(60_000)] }).insuredAgorot).toBe(5_191_000);
    const second = slip({
      earnings: [regular(5_000)],
      insuredElsewhere: true,
    }).insurance;
    expect(second.nationalAgorot).toBe(35_000);
    expect(second.healthAgorot).toBe(25_850);
    expect(second.employerAgorot).toBe(22_550);
  });

  it("counts pension up to the average wage, unless the contract says all of it", () => {
    const earnings = [regular(20_000)];
    expect(slip({ earnings }).pension?.payAgorot).toBe(1_376_900);
    expect(
      slip({ earnings, pensionPastAverageWage: true }).pension?.payAgorot,
    ).toBe(2_000_000);
  });

  it("adds the surtax past 60,130 a month, whatever the rate", () => {
    const earnings = [regular(70_000)];
    // 12,363.50 to 46,690, then 47% of 23,310 and 3% of 9,870.
    expect(slip({ earnings }).tax.beforeCreditsAgorot).toBe(
      1_236_350 + 1_095_570 + 29_610,
    );
    expect(
      slip({ earnings, tax: { kind: "maximum", why: "noForm101" } }).tax.agorot,
    ).toBe(3_290_000 + 29_610);
  });

  it("flags the employer's pension by the payment, not the pay", () => {
    const rates = { employee: 600, severance: 600 };
    const at = (shekels: number, employer: number) =>
      slip({
        earnings: [regular(shekels)],
        pensionPastAverageWage: true,
        pensionRates: { ...rates, employer },
      }).flags.includes("employerPensionTaxed");
    expect(at(10_000, 750)).toBe(false);
    expect(at(10_000, 800)).toBe(true);
    expect(at(35_000, 650)).toBe(false);
    expect(at(45_000, 650)).toBe(true);
  });

  it("asks about other deductions past a quarter of the pay", () => {
    const at = (agorot: number) =>
      slip({
        earnings: [regular(6_000)],
        otherDeductions: [{ id: "a", label: "loan", agorot }],
      }).flags;
    expect(at(150_000)).toEqual([]);
    expect(at(150_001)).toEqual(["largeDeductions"]);
  });

  it("takes health alone from someone on a disability pension", () => {
    const p = slip({
      earnings: [regular(5_000)],
      insuranceGroup: "disabilityPension",
    }).insurance;
    expect([p.nationalAgorot, p.healthAgorot, p.employerAgorot]).toEqual([
      0, 16_150, 3_050,
    ]);
  });

  it("stops at what it can't decide", () => {
    const p = slip({
      pension: { due: null, missing: "sex" },
      hoursFlags: ["hoursUnsettled"],
      otherDeductions: [{ id: "a", label: "advance", agorot: 2_000_000 }],
    });
    expect(p.pension).toBeNull();
    expect(payslipBlockers(p)).toEqual([
      "hoursUnsettled",
      "pensionUnknown",
      "negativeNet",
    ]);
  });
});

describe("earningsFromHours", () => {
  const month = {
    openEntries: 0,
    unconfirmedEntries: 0,
    toCheck: 0,
    daysAway: 0,
    holidayPay: [],
    byWage: [
      {
        agorot: 5_000,
        from: "2026-10-01",
        to: "2026-10-31",
        buckets: { ...NO_BUCKETS, rest150: 60, ot125: 120, regular: 600 },
        amountAgorot: null,
      },
    ],
  };

  it("makes a line of each rate, in order, and only ordinary hours count for pension", () => {
    const { earnings, flags } = earningsFromHours(month);
    expect(flags).toEqual([]);
    expect(earnings.map((e) => [e.kind, e.agorot])).toEqual([
      ["regular", 50_000],
      ["overtime125", 12_500],
      ["rest150", 7_500],
    ]);
    expect(pensionPay(earnings)).toBe(55_000);
    expect(
      pensionPay(earnings, { ...PAYSLIP_READINGS, restHoursInPension: false }),
    ).toBe(50_000);
    expect(slip({ earnings, pension: WAITING }).pension).toBeNull();
  });

  it("isn't settled with an open shift, a shift waiting, no wage, or a holiday with no average", () => {
    const [segment] = month.byWage;
    if (!segment) throw new Error("no segment");
    const line = {
      date: "2026-10-03",
      holiday: null,
      oneOffRestDay: "election",
      averageMinutes: null,
      agorot: null,
      check: [],
    };
    for (const extra of [
      { openEntries: 1 },
      { unconfirmedEntries: 1 },
      { byWage: [{ ...segment, agorot: null }] },
      { holidayPay: [line] },
    ]) {
      expect(earningsFromHours({ ...month, ...extra }).flags).toEqual([
        "hoursUnsettled",
      ]);
    }
    // A day off by law isn't a holiday, and what is left to look at is said.
    const read = earningsFromHours({
      ...month,
      toCheck: 1,
      daysAway: 5,
      holidayPay: [{ ...line, averageMinutes: 450, agorot: 28_500 }],
    });
    expect(read.earnings.at(-1)?.kind).toBe("restDayOff");
    expect(read.flags).toEqual(["hoursToCheck", "absencesToDecide"]);
  });
});

describe("insuranceGroupIn", () => {
  it("is a minor's through the month of the 18th birthday", () => {
    expect(insuranceGroupIn("2026-10", "2026-10-15")).toBe("minor");
    expect(insuranceGroupIn("2026-11", "2026-10-15")).toBe("adult");
    expect(insuranceGroupIn("2026-11", null)).toBe("adult");
    expect(insuranceGroupIn("2026-11", null, "oldAgePension")).toBe(
      "oldAgePension",
    );
  });
});
