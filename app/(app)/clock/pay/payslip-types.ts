import type { PensionFundTotal, StateTotals } from "@domain/payroll-reports";
import type { Payslip } from "@domain/payslip";

/** One person's payslip as the screens draw it. */
export type PayslipPerson = {
  userId: string;
  name: string | null;
  payslip: Payslip;
};

/** A month's payslips, what goes to the state, and the pension by fund. */
export type PayslipsMonthData = {
  month: string;
  /** Null when the month's figures haven't been entered (`payslip-law.ts`). */
  slips: {
    people: PayslipPerson[];
    totals: StateTotals;
    funds: PensionFundTotal[];
  } | null;
  /** The 15th of the next month: Form 102 and the funds. */
  dueBy: string;
};

export type PayslipPaths = {
  /** The hours for payroll, which these lead back to. */
  pay: string;
  /** The month's payslips; a person's is `${payslips}/${userId}`. */
  payslips: string;
};
