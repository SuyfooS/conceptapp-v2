import { minutesAgorot } from "./money";
import {
  BUCKET_PERCENT,
  BUCKETS,
  type Bucket,
  type PersonPayroll,
} from "./payroll";
import {
  type InsuranceGroup,
  type InsuranceRate,
  type PayslipLaw,
  payslipLawOn,
} from "./payslip-law";
import {
  EARNING_KINDS,
  type EarningKind,
  PAYSLIP_READINGS,
  type PayslipReadings,
} from "./payslip-readings";
import {
  PENSION_RATES,
  type PensionDue,
  type PensionRates,
} from "./pension-due";

/*
 * A month's payslip from its pay (payslips S1): the gross by line, income
 * tax, National Insurance, health and pension, the net, and what the employer
 * pays on top. Pure: the hours engine (`payroll.ts`) gives the hours and the
 * holiday pay, the business types what the clock can't know (travel,
 * convalescence, a bonus, paid vacation and sick days), and `payslip-law.ts`
 * has the state's figures for the month. Money is whole agorot.
 *
 * A payslip is a draft until whoever does the payroll approves it. What it
 * can't work out it never guesses: it says so in `flags`, and `blockers`
 * lists those that keep it from being approved.
 */

export const PAYSLIP_ENGINE_VERSION = "2026-12";

export type Earning = {
  kind: EarningKind;
  agorot: number;
  /** For pay by the hour: the minutes, and the wage at 100%. */
  minutes: number | null;
  hourlyAgorot: number | null;
  /**
   * The day a holiday or a day off by law pays for, or the first day of an
   * hourly line's stretch at its wage; null for what the business typed.
   */
  date: string | null;
};

/** How income tax is taken, by the person's Form 101 for the year. */
export type TaxWay =
  /** Their main job: the brackets, less credit points (in hundredths: 2.25 is 225). */
  | { kind: "main"; creditPointsHundredths: number }
  /** A tax certificate (תיאום מס): one rate up to an amount a month, the top rate past it. */
  | { kind: "certificate"; percentBp: number; upToAgorot: number | null }
  /** No Form 101, or a second job with no certificate: the top rate. */
  | { kind: "maximum"; why: "noForm101" | "secondJob" };

export type OtherDeduction = { id: string; label: string; agorot: number };

export type PayslipInput = {
  userId: string;
  month: string;
  earnings: readonly Earning[];
  tax: TaxWay;
  insuranceGroup: InsuranceGroup;
  /**
   * Another employer already takes the reduced National Insurance rate, so
   * all of this pay is at the full one, unless the person brought a certificate.
   */
  insuredElsewhere: boolean;
  pension: PensionDue;
  /** The contract's rates when they are better than the order's. */
  pensionRates?: PensionRates;
  /** The contract counts pension on all the pay, past the average wage too. */
  pensionPastAverageWage?: boolean;
  /** Taken off the net: an advance, a loan, a court's order. */
  otherDeductions?: readonly OtherDeduction[];
  /**
   * What the hours leave open (`earningsFromHours`), less what someone who
   * does the payroll looked at and settled.
   */
  hoursFlags?: readonly HoursFlag[];
};

/** What the hours leave for a person to settle before the payslip. */
export const HOURS_FLAGS = [
  "hoursUnsettled",
  "hoursToCheck",
  "absencesToDecide",
] as const;
export type HoursFlag = (typeof HOURS_FLAGS)[number];

export const PAYSLIP_FLAGS = [
  /** The hours aren't final: a shift is open, waiting, or has no wage. */
  "hoursUnsettled",
  /** The hours engine has remarks, or pay for a day not worked, to look at. */
  "hoursToCheck",
  /** Days away are recorded, and nobody said whether they are paid. */
  "absencesToDecide",
  /** Pension can't be decided: the file lacks something (`PensionDue`). */
  "pensionUnknown",
  /** The deductions are more than the pay. */
  "negativeNet",
  /** Taxed at the top rate for want of a Form 101. */
  "noForm101",
  /** A second job taxed at the top rate for want of a tax certificate. */
  "noCertificate",
  /** The wait or the birthday ended this month: all its pay was counted. */
  "pensionStartsInMonth",
  /** Came with a pension: the payments are worked out, and go out together later. */
  "pensionHeld",
  /** The hold ended: earlier months' payments, not added here, go out too. */
  "pensionCatchUp",
  /** Part of the employer's pension payments is income, not taxed here. */
  "employerPensionTaxed",
  /** Other deductions past a quarter of the pay (Wage Protection Law s.25). */
  "largeDeductions",
] as const;
export type PayslipFlag = (typeof PAYSLIP_FLAGS)[number];

/** Flags a payslip can't be approved with. */
export const PAYSLIP_BLOCKERS = [
  "hoursUnsettled",
  "hoursToCheck",
  "absencesToDecide",
  "pensionUnknown",
  "negativeNet",
  "employerPensionTaxed",
] as const satisfies readonly PayslipFlag[];

export type PensionPart = {
  payAgorot: number;
  employeeAgorot: number;
  employerAgorot: number;
  severanceAgorot: number;
};

export type Payslip = {
  userId: string;
  month: string;
  engineVersion: string;
  earnings: Earning[];
  grossAgorot: number;
  /** What tax and National Insurance are worked out on. */
  taxableAgorot: number;
  insuredAgorot: number;
  tax: {
    way: "main" | "certificate" | "noForm101" | "secondJob";
    /** By the brackets or the rate, with the surtax. */
    beforeCreditsAgorot: number;
    creditPointsAgorot: number;
    pensionCreditAgorot: number;
    agorot: number;
  };
  insurance: {
    group: InsuranceGroup;
    /** The pay at the reduced rate, and at the full one. */
    reducedPayAgorot: number;
    fullPayAgorot: number;
    nationalAgorot: number;
    healthAgorot: number;
    employerAgorot: number;
  };
  /** Null when the month owes none, or it can't be told. */
  pension: PensionPart | null;
  otherDeductions: OtherDeduction[];
  deductionsAgorot: number;
  netAgorot: number;
  employerCostAgorot: number;
  flags: PayslipFlag[];
};

/** `agorot × bp / 10,000`, rounded once. */
export function shareOf(agorot: number, bp: number): number {
  return Math.round((agorot * bp) / 10_000);
}

const sum = (parts: readonly number[]) =>
  parts.reduce((total, part) => total + part, 0);

const EARNING_OF_BUCKET: Record<Bucket, EarningKind> = {
  regular: "regular",
  ot125: "overtime125",
  ot150: "overtime150",
  rest150: "rest150",
  rest175: "rest175",
  rest200: "rest200",
};

/** The percent of the wage a line by the hour is paid at. */
const PERCENT_OF: Partial<Record<EarningKind, number>> = Object.fromEntries(
  BUCKETS.map((bucket) => [EARNING_OF_BUCKET[bucket], BUCKET_PERCENT[bucket]]),
);

export function earningPercent(kind: EarningKind): number | null {
  return PERCENT_OF[kind] ?? null;
}

const inEarningOrder = (a: Earning, b: Earning) =>
  EARNING_KINDS.indexOf(a.kind) - EARNING_KINDS.indexOf(b.kind);

/**
 * The lines the hours engine's month gives: each wage's hours by rate, and
 * the pay for holidays and days off by law. With them, what is left to
 * settle: a shift that is open or waits, a day with no wage or average to
 * pay by, the engine's own remarks (`toCheck`), and days away, which it never
 * pays.
 */
export function earningsFromHours(
  person: Pick<
    PersonPayroll,
    "byWage" | "holidayPay" | "openEntries" | "unconfirmedEntries"
  > & {
    /** The engine's remarks and lines to check (`toCheckOf`). */
    toCheck: number;
    /** The month's days away, of any kind. */
    daysAway: number;
  },
): { earnings: Earning[]; flags: HoursFlag[] } {
  let settled = person.openEntries === 0 && person.unconfirmedEntries === 0;
  const earnings: Earning[] = [];
  for (const segment of person.byWage) {
    for (const bucket of BUCKETS) {
      const minutes = segment.buckets[bucket];
      if (minutes === 0) continue;
      if (segment.agorot === null) {
        settled = false;
        continue;
      }
      earnings.push({
        kind: EARNING_OF_BUCKET[bucket],
        agorot: minutesAgorot(minutes, segment.agorot, BUCKET_PERCENT[bucket]),
        minutes,
        hourlyAgorot: segment.agorot,
        date: segment.from,
      });
    }
  }
  for (const line of person.holidayPay) {
    if (line.agorot === null) {
      settled = false;
      continue;
    }
    earnings.push({
      kind: line.holiday === null ? "restDayOff" : "holiday",
      agorot: line.agorot,
      minutes: line.averageMinutes,
      hourlyAgorot: null,
      date: line.date,
    });
  }
  const flags: HoursFlag[] = [];
  if (!settled) flags.push("hoursUnsettled");
  if (person.toCheck > 0) flags.push("hoursToCheck");
  if (person.daysAway > 0) flags.push("absencesToDecide");
  return { earnings: earnings.sort(inEarningOrder), flags };
}

/** Income tax by the brackets, before any credit: rounded once, at the end. */
export function bracketTax(
  taxableAgorot: number,
  brackets: PayslipLaw["taxBrackets"],
): number {
  let tax = 0;
  let from = 0;
  for (const { upToAgorot, percentBp } of brackets) {
    const to =
      upToAgorot === null ? taxableAgorot : Math.min(taxableAgorot, upToAgorot);
    if (to > from) tax += (to - from) * percentBp;
    if (upToAgorot === null || taxableAgorot <= upToAgorot) break;
    from = upToAgorot;
  }
  return Math.round(tax / 10_000);
}

function topRate(law: PayslipLaw): number {
  return Math.max(...law.taxBrackets.map((bracket) => bracket.percentBp));
}

function incomeTax(
  taxable: number,
  employeePension: number,
  way: TaxWay,
  law: PayslipLaw,
): Payslip["tax"] {
  const surtax = shareOf(
    Math.max(0, taxable - law.surtax.overAgorot),
    law.surtax.percentBp,
  );
  if (way.kind === "maximum" || way.kind === "certificate") {
    const under =
      way.kind === "maximum" ? 0 : Math.min(taxable, way.upToAgorot ?? taxable);
    const underTax =
      way.kind === "certificate" ? shareOf(under, way.percentBp) : 0;
    const agorot = underTax + shareOf(taxable - under, topRate(law)) + surtax;
    // The certificate's rate already holds the credits; the top rate takes none.
    return {
      way: way.kind === "maximum" ? way.why : way.kind,
      beforeCreditsAgorot: agorot,
      creditPointsAgorot: 0,
      pensionCreditAgorot: 0,
      agorot,
    };
  }
  const before = bracketTax(taxable, law.taxBrackets) + surtax;
  const points = Math.round(
    (way.creditPointsHundredths * law.creditPointAgorot) / 100,
  );
  const { percentBp, ofPayBp, payUpToAgorot } = law.pensionCredit;
  const counted = Math.min(
    employeePension,
    shareOf(Math.min(taxable, payUpToAgorot), ofPayBp),
  );
  // Credits lower the tax to nothing at most, the points first.
  const creditPointsAgorot = Math.min(before, points);
  const pensionCreditAgorot = Math.min(
    before - creditPointsAgorot,
    shareOf(counted, percentBp),
  );
  return {
    way: "main",
    beforeCreditsAgorot: before,
    creditPointsAgorot,
    pensionCreditAgorot,
    agorot: before - creditPointsAgorot - pensionCreditAgorot,
  };
}

/** The pay pension is counted on, before the average wage's ceiling. */
export function pensionPay(
  earnings: readonly Earning[],
  readings: PayslipReadings = PAYSLIP_READINGS,
): number {
  return sum(
    earnings.map((earning) => {
      if (readings.pensionOn.includes(earning.kind)) return earning.agorot;
      if (
        earning.kind === "rest150" &&
        readings.restHoursInPension &&
        earning.minutes !== null &&
        earning.hourlyAgorot !== null
      ) {
        return minutesAgorot(earning.minutes, earning.hourlyAgorot, 100);
      }
      return 0;
    }),
  );
}

/**
 * The month's payslip, or null when `payslip-law.ts` has no figures for the
 * month: a new year's payslip waits for its figures, never uses the old ones.
 */
export function payslipOf(
  input: PayslipInput,
  readings: PayslipReadings = PAYSLIP_READINGS,
  law: PayslipLaw | null = payslipLawOn(input.month),
): Payslip | null {
  if (law === null) return null;
  const flags = new Set<PayslipFlag>(input.hoursFlags);

  const earnings = [...input.earnings].sort(inEarningOrder);
  const gross = sum(earnings.map((earning) => earning.agorot));

  // Pension first: the credit on the tax rests on it.
  let pension: PensionPart | null = null;
  if (input.pension.due === null) flags.add("pensionUnknown");
  if (input.pension.due) {
    if (input.pension.startsInMonth !== null) flags.add("pensionStartsInMonth");
    if (input.pension.heldUntil !== null) flags.add("pensionHeld");
    if (input.pension.catchUpFrom !== null) flags.add("pensionCatchUp");
    const all = pensionPay(earnings, readings);
    const pay = input.pensionPastAverageWage
      ? all
      : Math.min(all, law.averageWageAgorot);
    const rates = input.pensionRates ?? PENSION_RATES;
    pension = {
      payAgorot: pay,
      employeeAgorot: shareOf(pay, rates.employee),
      employerAgorot: shareOf(pay, rates.employer),
      severanceAgorot: shareOf(pay, rates.severance),
    };
    const { ofPayBp, payUpToAgorot } = law.employerPension;
    const exempt = shareOf(Math.min(pay, payUpToAgorot), ofPayBp);
    if (pension.employerAgorot > exempt) {
      flags.add("employerPensionTaxed");
    }
  }

  const tax = incomeTax(gross, pension?.employeeAgorot ?? 0, input.tax, law);
  if (tax.way === "noForm101") flags.add("noForm101");
  if (tax.way === "secondJob") flags.add("noCertificate");

  const { reducedUpToAgorot, maximumAgorot, rates } = law.insurance;
  const insured = Math.min(gross, maximumAgorot);
  const reducedPay = input.insuredElsewhere
    ? 0
    : Math.min(insured, reducedUpToAgorot);
  const fullPay = insured - reducedPay;
  const employerReduced =
    readings.secondEmployerReduced || !input.insuredElsewhere
      ? Math.min(insured, reducedUpToAgorot)
      : 0;
  const at = (rate: InsuranceRate, reduced: number, full: number) =>
    Math.round((reduced * rate.reduced + full * rate.full) / 10_000);
  const group = rates[input.insuranceGroup];
  const insurance = {
    group: input.insuranceGroup,
    reducedPayAgorot: reducedPay,
    fullPayAgorot: fullPay,
    nationalAgorot: at(group.national, reducedPay, fullPay),
    healthAgorot: at(group.health, reducedPay, fullPay),
    employerAgorot: at(
      group.employer,
      employerReduced,
      insured - employerReduced,
    ),
  };

  const otherDeductions = [...(input.otherDeductions ?? [])];
  const others = sum(otherDeductions.map((line) => line.agorot));
  if (others * 4 > gross) flags.add("largeDeductions");
  const deductions =
    tax.agorot +
    insurance.nationalAgorot +
    insurance.healthAgorot +
    (pension?.employeeAgorot ?? 0) +
    others;
  const net = gross - deductions;
  if (net < 0) flags.add("negativeNet");

  return {
    userId: input.userId,
    month: input.month,
    engineVersion: PAYSLIP_ENGINE_VERSION,
    earnings,
    grossAgorot: gross,
    taxableAgorot: gross,
    insuredAgorot: insured,
    tax,
    insurance,
    pension,
    otherDeductions,
    deductionsAgorot: deductions,
    netAgorot: net,
    employerCostAgorot:
      gross +
      insurance.employerAgorot +
      (pension ? pension.employerAgorot + pension.severanceAgorot : 0),
    flags: PAYSLIP_FLAGS.filter((flag) => flags.has(flag)),
  };
}

/** What keeps the payslip from being approved, in order. */
export function payslipBlockers(
  payslip: Pick<Payslip, "flags">,
): PayslipFlag[] {
  return payslip.flags.filter((flag) =>
    (PAYSLIP_BLOCKERS as readonly PayslipFlag[]).includes(flag),
  );
}

/**
 * Whose National Insurance table a month is under, from the day the person
 * turns 18 (`youthUntilOf`); null is an adult.
 */
export function insuranceGroupIn(
  month: string,
  youthUntil: string | null,
  benefit: "oldAgePension" | "disabilityPension" | null = null,
  readings: PayslipReadings = PAYSLIP_READINGS,
): InsuranceGroup {
  // A minor's is the lowest of them, whatever else they get.
  if (youthUntil === null) return benefit ?? "adult";
  const birthdayMonth = youthUntil.slice(0, 7);
  const minor = readings.minorThroughBirthdayMonth
    ? month <= birthdayMonth
    : month < birthdayMonth;
  return minor ? "minor" : (benefit ?? "adult");
}
