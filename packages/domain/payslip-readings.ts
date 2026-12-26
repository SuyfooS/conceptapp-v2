/**
 * The readings a payslip takes that a payroll accountant must confirm before
 * a business pays by it (payslips S1), apart from the hours engine's own
 * (`payroll-readings.ts`), which the gross rests on. Each is one value here,
 * so a correction is one change. The rates and ceilings aren't readings: they
 * are `payslip-law.ts`.
 */
export type PayslipReadings = {
  /**
   * 1. Income tax is worked out on the month alone. The other way, common in
   * payroll software, adds the year up to the month and takes off what was
   * already withheld; it needs the year's payslips and is a later phase.
   */
  readonly taxBy: "month";
  /**
   * 2. Tax, National Insurance, health and pension are rounded once each, to
   * a whole agora. Some software rounds the tax to a whole shekel.
   */
  readonly roundToAgorot: 1;
  /**
   * 3. Pension is on ordinary hours, holiday pay, vacation and sick pay, not
   * on overtime, travel, convalescence or bonuses. A contract may say more.
   */
  readonly pensionOn: readonly EarningKind[];
  /**
   * 4. Ordinary hours worked on the rest day count for pension at 100%, without
   * the 50% on top (the rest-day overtime rates not at all).
   */
  readonly restHoursInPension: boolean;
  /**
   * 5. Someone's National Insurance is a minor's through the month of their
   * 18th birthday, and an adult's from the month after.
   */
  readonly minorThroughBirthdayMonth: boolean;
  /**
   * 6. The six months' wait for a pension ends inside a month: the whole
   * month's pay is counted, flagged `pensionStartsInMonth`, never only the
   * days after it.
   */
  readonly pensionFromWholeMonth: boolean;
  /**
   * 7. When another employer already takes the reduced National Insurance
   * rate, only the employee's part moves to the full one here; this
   * employer's own part keeps its reduced bracket. National Insurance's
   * pages say the first and not the second.
   */
  readonly secondEmployerReduced: boolean;
};

/** What a line of pay is for. */
export const EARNING_KINDS = [
  "regular",
  "overtime125",
  "overtime150",
  "rest150",
  "rest175",
  "rest200",
  "holiday",
  /** A one-off rest day by law, as an election day, not worked. */
  "restDayOff",
  "vacation",
  "sick",
  "convalescence",
  "travel",
  "bonus",
] as const;
export type EarningKind = (typeof EARNING_KINDS)[number];

export const PAYSLIP_READINGS: PayslipReadings = {
  taxBy: "month",
  roundToAgorot: 1,
  pensionOn: ["regular", "holiday", "restDayOff", "vacation", "sick"],
  restHoursInPension: true,
  minorThroughBirthdayMonth: true,
  pensionFromWholeMonth: true,
  secondEmployerReduced: true,
};
