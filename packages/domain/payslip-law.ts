/**
 * What the state sets for a payslip, by date (payslips S1): the income tax
 * brackets and credit point, National Insurance and health, and the figures
 * the pension order leans on. Dated data, as the minimum wage is
 * (`minimum-wage.ts`): every figure as published, a new year a new row, by PR.
 *
 * A month no row covers has no payslip (`payslipLawOn` is null, never the
 * last year's): the tax year's figures and National Insurance's move in
 * January, sometimes published only days before it, and once in 2026 changed
 * back to January at the end of March. 2027 has no row yet: on 26 December
 * 2026 the average wage wasn't published, and the order keeping 1.04% and
 * 4.51% was still a draft (without it: 0.40% and 3.55%).
 *
 * Percentages are in basis points (1.04% is 104), money in whole agorot.
 */

/** Whom National Insurance's tables tell apart here. */
export const INSURANCE_GROUPS = [
  "adult",
  "minor",
  "oldAgePension",
  /** Gets a disability pension, with National Insurance's approval for the year. */
  "disabilityPension",
] as const;
export type InsuranceGroup = (typeof INSURANCE_GROUPS)[number];

/** Each part's rate up to the reduced bracket, then above it to the maximum. */
export type InsuranceRate = { reduced: number; full: number };

export type InsuranceRates = {
  /** The employee's National Insurance (דמי ביטוח לאומי). */
  national: InsuranceRate;
  /** The employee's health insurance (דמי ביטוח בריאות). */
  health: InsuranceRate;
  /** The employer's National Insurance. */
  employer: InsuranceRate;
};

export type PayslipLaw = {
  /** The months it covers, `YYYY-MM`, both included. */
  from: string;
  to: string;
  /** Monthly, on income from work; the last one has no end. */
  taxBrackets: readonly { upToAgorot: number | null; percentBp: number }[];
  /** Surtax (מס יסף, s.121ב), withheld on top of any rate from this monthly pay. */
  surtax: { overAgorot: number; percentBp: number };
  /** A credit point (נקודת זיכוי) a month. */
  creditPointAgorot: number;
  /** The credit for the employee's own pension payments (s.45א). */
  pensionCredit: {
    percentBp: number;
    /** Of the pay counted, at most this share. */
    ofPayBp: number;
    /** The pay counted (הכנסה מזכה), at most. */
    payUpToAgorot: number;
  };
  /**
   * The employer's pension payments up to this share of the pay, itself
   * counted up to an amount, aren't the employee's income (s.3(ה3)).
   */
  employerPension: { ofPayBp: number; payUpToAgorot: number };
  insurance: {
    reducedUpToAgorot: number;
    maximumAgorot: number;
    rates: Record<InsuranceGroup, InsuranceRates>;
  };
  /** The average wage, up to which the pension order applies. */
  averageWageAgorot: number;
  sources: readonly string[];
};

const NONE: InsuranceRate = { reduced: 0, full: 0 };

export const PAYSLIP_LAWS: readonly PayslipLaw[] = [
  {
    from: "2026-01",
    to: "2026-12",
    taxBrackets: [
      { upToAgorot: 701_000, percentBp: 1000 },
      { upToAgorot: 1_006_000, percentBp: 1400 },
      { upToAgorot: 1_900_000, percentBp: 2000 },
      { upToAgorot: 2_510_000, percentBp: 3100 },
      { upToAgorot: 4_669_000, percentBp: 3500 },
      { upToAgorot: null, percentBp: 4700 },
    ],
    surtax: { overAgorot: 6_013_000, percentBp: 300 },
    creditPointAgorot: 24_200,
    pensionCredit: {
      percentBp: 3500,
      ofPayBp: 700,
      payUpToAgorot: 970_000,
    },
    employerPension: { ofPayBp: 750, payUpToAgorot: 3_442_300 },
    insurance: {
      reducedUpToAgorot: 770_300,
      maximumAgorot: 5_191_000,
      rates: {
        adult: {
          national: { reduced: 104, full: 700 },
          health: { reduced: 323, full: 517 },
          employer: { reduced: 451, full: 760 },
        },
        minor: {
          national: NONE,
          health: NONE,
          employer: { reduced: 61, full: 212 },
        },
        // Whoever gets National Insurance's old-age pension: their health
        // insurance is taken from that pension, not from the pay.
        oldAgePension: {
          national: NONE,
          health: NONE,
          employer: { reduced: 61, full: 212 },
        },
        disabilityPension: {
          national: NONE,
          health: { reduced: 323, full: 517 },
          employer: { reduced: 61, full: 212 },
        },
      },
    },
    averageWageAgorot: 1_376_900,
    sources: [
      // The brackets, widened back to 1.1.2026.
      "Tax Authority, notice to employers, 30.3.2026 (employers-info-300326-1)",
      "Tax Authority, monthly deductions booklet 2026, April edition",
      "National Insurance, שיעורי דמי ביטוח לשכיר, from 1.1.2026, and circular בל/651 (04.2026)",
    ],
  },
];

/** The figures a month (`YYYY-MM`) is worked out by, or null when none were entered for it. */
export function payslipLawOn(
  month: string,
  laws: readonly PayslipLaw[] = PAYSLIP_LAWS,
): PayslipLaw | null {
  return laws.find((law) => law.from <= month && month <= law.to) ?? null;
}
