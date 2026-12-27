import type { PensionFundTotal, StateTotals } from "@domain/payroll-reports";
import type { Payslip } from "@domain/payslip";
import type { PayslipDetails, PayslipEmployer } from "@domain/payslip-details";
import type {
  DetailsChange,
  EmployerForm,
  FileFacts,
  PayslipDefaults,
  PensionForm,
  TravelForm,
} from "@domain/payslip-forms";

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
  /** The details they are made from; a person's is `${details}/${userId}`. */
  details: string;
  /** The team; a person's hiring file is `${team}/${userId}/file`. */
  team: string;
};

/** What a payslip is made from, for one person, as holds in a month. */
export type DetailsPerson = {
  userId: string;
  name: string | null;
  details: Pick<PayslipDetails, "terms" | "tax_form"> & FileFacts;
};

/** The business's own part, and everyone on the staff. */
export type PayslipDetailsData = {
  month: string;
  employer: PayslipEmployer | null;
  defaults: PayslipDefaults;
  people: DetailsPerson[];
};

export type PersonDetailsData = {
  month: string;
  defaults: PayslipDefaults;
  person: DetailsPerson;
  /** The next one with something to fill in, or null. */
  next: { userId: string; name: string | null } | null;
};

export type SaveResult =
  | { ok: true }
  | { ok: false; failure: "invalid" | "failed" };

/** One part of a person's details, from `month` on. */
export type SaveDetails = (
  personId: string,
  month: string,
  change: DetailsChange,
) => Promise<SaveResult>;

export type BusinessChange =
  | { part: "employer"; form: EmployerForm }
  | { part: "pension"; form: PensionForm }
  | { part: "travel"; form: TravelForm };

/** The employer's number and address, or a default for the staff. */
export type SaveBusiness = (
  month: string,
  change: BusinessChange,
) => Promise<SaveResult>;
