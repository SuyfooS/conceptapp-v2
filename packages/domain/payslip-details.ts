import { z } from "zod";
import {
  DENIAL_REASONS,
  PENSION_ANSWERS,
  TAX_YEAR_STATUSES,
} from "./employee-file";
import type { Earning, TaxWay } from "./payslip";
import type { PensionPerson, PensionRates } from "./pension-due";
import { CONTROL_OR_BREAK } from "./typed-text";

/*
 * What a payslip needs of a person beyond their hours and wages (payslips
 * S2, supabase/migrations/20261226000500_payslip_details.sql): their terms
 * (`public.set_pay_terms`), the figures of the year's Form 101
 * (`public.set_tax_form`), and what the hiring file already holds. Pure: the
 * shapes the database takes and answers, and how the engine (`payslip.ts`,
 * `pension-due.ts`) reads them. What nobody entered stays null, so the
 * engine says what is missing and never guesses.
 */

/** The pension: by the order, or by a contract that gives more. */
const pensionTerms = z.discriminatedUnion("by", [
  z.strictObject({ by: z.literal("order") }),
  z.strictObject({
    by: z.literal("contract"),
    /** Basis points, never under the order's. */
    employee: z.int().min(600).max(2000),
    employer: z.int().min(650).max(2000),
    severance: z.int().min(600).max(833),
    /** Pension on pay past the average wage too. */
    past_average: z.boolean(),
    /** The months until it starts: 0 from the first day. */
    wait: z.int().min(0).max(6),
  }),
]);

const fare = z.int().min(1).max(1_000_000);

/** Travel, in agorot. */
const travelTerms = z.discriminatedUnion("by", [
  z.strictObject({ by: z.literal("none") }),
  /** For each day worked, and at most so much a month, or null for no limit. */
  z.strictObject({
    by: z.literal("day"),
    agorot: fare,
    most: fare.nullable(),
  }),
  z.strictObject({ by: z.literal("month"), agorot: fare }),
]);

/** Days left at the end of `on`, in hundredths of a day (2.5 is 250). */
const leaveTerms = z.strictObject({
  on: z.iso.date(),
  /** May be overdrawn. */
  vacation: z.int().min(-10_000).max(30_000),
  sick: z.int().min(0).max(30_000),
  /** The contract's vacation days a year; null for the law's. */
  a_year: z.int().min(100).max(10_000).nullable(),
});

const payTerms = z.strictObject({
  sex: z.enum(["female", "male"]).nullable(),
  /** They draw a pension from earlier work; null when nobody said. */
  retired: z.boolean().nullable(),
  /** A pension from National Insurance that changes its rates; null when nobody said. */
  benefit: z.enum(["none", "oldAgePension", "disabilityPension"]).nullable(),
  pension: pensionTerms.nullable(),
  travel: travelTerms.nullable(),
  leave: leaveTerms.nullable(),
});
export type PayTerms = z.infer<typeof payTerms>;

/** What `public.set_pay_terms` takes: only the parts to change. */
export const payTermsPatch = payTerms.partial();
export type PayTermsPatch = z.infer<typeof payTermsPatch>;

/** A tax certificate (תיאום מס), from its row's month. */
const certificate = z.strictObject({
  /** Basis points. */
  rate: z.int().min(0).max(5000),
  /** Agorot a month at the rate; null: no limit. */
  up_to: z.int().min(1).max(999_999_999).nullable(),
  /** The last month of the year it runs. */
  to: z.int().min(1).max(12),
});

/**
 * The figures of a year's Form 101 from a month on, until the next kept or
 * the year's end, as `public.set_tax_form` takes them.
 */
export const taxForm = z
  .strictObject({
    /** Their main job; else a second one. */
    main: z.boolean(),
    /** Credit points in hundredths (2.25 is 225): a main job's only. */
    points: z.int().min(0).max(5000).nullable(),
    certificate: certificate.nullable(),
    /** Another employer already takes National Insurance's reduced rate. */
    elsewhere: z.boolean(),
  })
  .refine((form) => form.main === (form.points !== null), {
    path: ["points"],
  });
export type TaxForm = z.infer<typeof taxForm>;

/** `public.payslip_details`' answer: what holds in the month, or why not. */
export const payslipDetailsReply = z.discriminatedUnion("access", [
  z.object({
    access: z.enum(["self", "holder"]),
    terms: payTerms.nullable(),
    tax_form: taxForm.nullable(),
    tax_status: z.enum(TAX_YEAR_STATUSES).nullable(),
    birth_date: z.iso.date().nullable(),
    pension_answer: z.enum(PENSION_ANSWERS).nullable(),
    pension_fund: z.string().nullable(),
  }),
  z.object({ access: z.literal("denied"), reason: z.enum(DENIAL_REASONS) }),
]);
export type PayslipDetails = Omit<
  Exclude<z.infer<typeof payslipDetailsReply>, { access: "denied" }>,
  "access"
>;

/** `public.payslip_employer`'s answer. */
export const payslipEmployerReply = z.discriminatedUnion("access", [
  z.object({
    access: z.literal("holder"),
    employer: z.object({ number: z.string(), address: z.string() }).nullable(),
  }),
  z.object({ access: z.literal("denied"), reason: z.enum(DENIAL_REASONS) }),
]);

/** The employer's number (a company's, or a self-employed owner's ID) and address. */
export const payslipEmployer = z.object({
  number: z
    .string()
    .max(20)
    .transform((typed) => typed.replace(/[\s-]/g, ""))
    .refine((digits) => /^\d{9}$/.test(digits)),
  address: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .refine((text) => !CONTROL_OR_BREAK.test(text)),
});
export type PayslipEmployer = z.infer<typeof payslipEmployer>;

/** What a payslip waits for: parts of the terms nobody said yet. */
export function termsNotSaid(
  terms: PayTerms | null,
): ("benefit" | "pension" | "travel" | "leave")[] {
  return (["benefit", "pension", "travel", "leave"] as const).filter(
    (part) => !terms?.[part],
  );
}

/**
 * How a month's income tax is taken, by the Form 101 that holds in it: the
 * certificate until its last month, else the brackets for a main job, and
 * the top rate for a second one or with no form.
 */
export function taxWayOf(form: TaxForm | null, payMonth: string): TaxWay {
  if (form === null) return { kind: "maximum", why: "noForm101" };
  if (
    form.certificate !== null &&
    Number(payMonth.slice(5, 7)) <= form.certificate.to
  ) {
    return {
      kind: "certificate",
      percentBp: form.certificate.rate,
      upToAgorot: form.certificate.up_to,
    };
  }
  return form.points === null
    ? { kind: "maximum", why: "secondJob" }
    : { kind: "main", creditPointsHundredths: form.points };
}

/** The person as the pension order asks of them (`pensionDueIn`). */
export function pensionPersonOf(
  details: Pick<PayslipDetails, "terms" | "birth_date" | "pension_answer">,
  startedOn: string | null,
): PensionPerson {
  const pension = details.terms?.pension;
  return {
    birthDate: details.birth_date,
    sex: details.terms?.sex ?? null,
    startedOn,
    hadPension:
      details.pension_answer === null
        ? null
        : details.pension_answer === "existing",
    drawsPension: details.terms?.retired ?? null,
    ...(pension?.by === "contract" ? { waitMonths: pension.wait } : {}),
  };
}

/** The contract's rates, or undefined for the order's. */
export function pensionRatesOf(
  terms: PayTerms | null,
): PensionRates | undefined {
  if (terms?.pension?.by !== "contract") return undefined;
  const { employee, employer, severance } = terms.pension;
  return { employee, employer, severance };
}

/**
 * The month's travel: its amount for each day worked, up to the month's most,
 * or the month's own when there was a day of work (part of a month: reading
 * to confirm, docs/agent/plans/payslips-plan.md). Null for nothing to pay.
 */
export function travelEarning(
  terms: PayTerms | null,
  daysWorked: number,
): Earning | null {
  const travel = terms?.travel;
  if (!travel || travel.by === "none" || daysWorked <= 0) return null;
  return {
    kind: "travel",
    agorot:
      travel.by === "day"
        ? Math.min(
            travel.agorot * daysWorked,
            travel.most ?? Number.POSITIVE_INFINITY,
          )
        : travel.agorot,
    minutes: null,
    hourlyAgorot: null,
    date: null,
  };
}
