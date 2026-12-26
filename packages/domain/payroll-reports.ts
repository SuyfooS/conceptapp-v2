import type { Payslip, PensionPart } from "./payslip";

/*
 * What a month's payslips add up to for whoever they are reported to
 * (payslips S1): the pension payments by fund and person, and the totals for
 * the income tax's Form 102 and for National Insurance. Sums only: nothing
 * here is sent anywhere, and no file is in an authority's format yet.
 */

export type PensionLine = PensionPart & {
  userId: string;
  /** The fund's key (`pension-funds.ts`), "unknown", or null when none was named. */
  fund: string | null;
  /** The payments go out later, together (`pensionHeld`). */
  held: boolean;
  /** The hold ended: earlier months' payments, not in this line, go out too. */
  catchUp: boolean;
  totalAgorot: number;
};

export type PensionFundTotal = {
  fund: string | null;
  people: number;
  /** What goes to the fund for this month, without what is held. */
  totalAgorot: number;
  heldAgorot: number;
  lines: PensionLine[];
};

const add = <T>(rows: readonly T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + value(row), 0);

/**
 * The month's pension by fund, a line per person. The lines with no fund to
 * pay into come first: they are what needs doing.
 */
export function pensionByFund(
  payslips: readonly Payslip[],
  fundOf: (userId: string) => string | null,
): PensionFundTotal[] {
  const funds = new Map<string | null, PensionLine[]>();
  for (const { userId, pension, flags } of payslips) {
    if (pension === null) continue;
    const named = fundOf(userId);
    const fund = named === "unknown" ? null : named;
    const line: PensionLine = {
      ...pension,
      userId,
      fund,
      held: flags.includes("pensionHeld"),
      catchUp: flags.includes("pensionCatchUp"),
      totalAgorot:
        pension.employeeAgorot +
        pension.employerAgorot +
        pension.severanceAgorot,
    };
    funds.set(fund, [...(funds.get(fund) ?? []), line]);
  }
  return [...funds]
    .map(([fund, lines]) => ({
      fund,
      people: lines.length,
      totalAgorot: add(lines, (line) => (line.held ? 0 : line.totalAgorot)),
      heldAgorot: add(lines, (line) => (line.held ? line.totalAgorot : 0)),
      lines,
    }))
    .sort((a, b) => {
      if (a.fund === null) return -1;
      if (b.fund === null) return 1;
      return a.fund < b.fund ? -1 : 1;
    });
}

export type StateTotals = {
  people: number;
  grossAgorot: number;
  /** Form 102, income tax: the pay, and the tax withheld from it. */
  incomeTax: { taxableAgorot: number; withheldAgorot: number };
  /** National Insurance: the employees' part (health with it) and the employer's. */
  insurance: {
    payAgorot: number;
    employeesAgorot: number;
    employerAgorot: number;
    totalAgorot: number;
  };
  pensionAgorot: number;
  netAgorot: number;
  employerCostAgorot: number;
};

/** The month's totals for the authorities, and what it costs the business. */
export function stateTotals(payslips: readonly Payslip[]): StateTotals {
  const employees = add(
    payslips,
    (p) => p.insurance.nationalAgorot + p.insurance.healthAgorot,
  );
  const employer = add(payslips, (p) => p.insurance.employerAgorot);
  return {
    people: payslips.length,
    grossAgorot: add(payslips, (p) => p.grossAgorot),
    incomeTax: {
      taxableAgorot: add(payslips, (p) => p.taxableAgorot),
      withheldAgorot: add(payslips, (p) => p.tax.agorot),
    },
    insurance: {
      payAgorot: add(payslips, (p) => p.insuredAgorot),
      employeesAgorot: employees,
      employerAgorot: employer,
      totalAgorot: employees + employer,
    },
    pensionAgorot: add(payslips, (p) =>
      p.pension
        ? p.pension.employeeAgorot +
          p.pension.employerAgorot +
          p.pension.severanceAgorot
        : 0,
    ),
    netAgorot: add(payslips, (p) => p.netAgorot),
    employerCostAgorot: add(payslips, (p) => p.employerCostAgorot),
  };
}
