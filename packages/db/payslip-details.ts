import "server-only";
import {
  type DenialReason,
  type FileFailure,
  fileFailureOf,
} from "@domain/employee-file";
import {
  type PayslipDetails,
  type PayslipEmployer,
  type PayTermsPatch,
  payslipDetailsReply,
  payslipEmployer,
  payslipEmployerReply,
  payTermsPatch,
  type TaxForm,
  taxForm,
} from "@domain/payslip-details";
import { isMissingFunction } from "./missing";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/*
 * What a person's payslip is made from (payslips S2,
 * 20261226000500_payslip_details.sql), behind the hiring file's guards. The
 * read runs under the person's own session through a logged function: their
 * own, or as a holder of pay and of the files with an open step-up. Writes go
 * with the secret key for `actor`, whom the database checks; callers make
 * sure `actor` is the signed-in person, not viewing, and with the file's
 * step-up open, which the database asks only of reads. Nothing here logs a
 * value. Never call these inside `'use cache'`. Before the migration reaches
 * a project, `unavailable`.
 */

export type PayslipDetailsRead =
  | { ok: true; access: "self" | "holder"; details: PayslipDetails }
  | { ok: false; failure: "denied"; reason: DenialReason }
  | { ok: false; failure: "unavailable" | "failed" };

/** What a person's payslip of a month (`YYYY-MM`) is made from, or why not (logged). */
export async function getPayslipDetails(
  businessId: string,
  personId: string,
  month: string,
): Promise<PayslipDetailsRead> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("payslip_details", {
    business: businessId,
    person: personId,
    for_month: `${month}-01`,
  });
  if (error) {
    if (isMissingFunction(error)) return { ok: false, failure: "unavailable" };
    console.error("reading payslip details failed", error.code);
    return { ok: false, failure: "failed" };
  }
  const reply = payslipDetailsReply.safeParse(data);
  if (!reply.success) return { ok: false, failure: "failed" };
  if (reply.data.access === "denied") {
    return { ok: false, failure: "denied", reason: reply.data.reason };
  }
  const { access, ...details } = reply.data;
  return { ok: true, access, details };
}

export type PayslipDetailsWrite =
  | { ok: true; changed: boolean }
  | { ok: false; failure: FileFailure | "unavailable" };

function written(
  data: boolean | null,
  error: { code: string; message: string; hint?: string | null } | null,
): PayslipDetailsWrite {
  if (!error) return { ok: true, changed: data === true };
  if (isMissingFunction(error)) return { ok: false, failure: "unavailable" };
  const failure = fileFailureOf(error.code, error.hint);
  if (failure === "failed") {
    console.error("saving payslip details failed", error.code);
  }
  return { ok: false, failure };
}

export type PayslipEmployerRead =
  | { ok: true; employer: PayslipEmployer | null }
  | { ok: false; failure: "denied"; reason: DenialReason }
  | { ok: false; failure: "unavailable" | "failed" };

/** The employer's number and address, for a holder of pay and of the files. */
export async function getPayslipEmployer(
  businessId: string,
): Promise<PayslipEmployerRead> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("payslip_employer", {
    business: businessId,
  });
  if (error) {
    if (isMissingFunction(error)) return { ok: false, failure: "unavailable" };
    console.error("reading the payslips' employer failed", error.code);
    return { ok: false, failure: "failed" };
  }
  const reply = payslipEmployerReply.safeParse(data);
  if (!reply.success) return { ok: false, failure: "failed" };
  return reply.data.access === "denied"
    ? { ok: false, failure: "denied", reason: reply.data.reason }
    : { ok: true, employer: reply.data.employer };
}

/** `actor` sets the employer's number and address for payslips. */
export async function setPayslipEmployer(
  actorId: string,
  businessId: string,
  employer: PayslipEmployer,
): Promise<PayslipDetailsWrite> {
  const parsed = payslipEmployer.safeParse(employer);
  if (!parsed.success) return { ok: false, failure: "invalid" };
  const { data, error } = await createAdminClient().rpc(
    "set_payslip_employer",
    {
      actor: actorId,
      business: businessId,
      new_number: parsed.data.number,
      new_address: parsed.data.address,
    },
  );
  return written(data, error);
}

/**
 * `actor` changes some parts of a person's terms from a month (`YYYY-MM`) on,
 * each whole; null is not said. Later months already kept stay as they are.
 */
export async function setPayTerms(
  actorId: string,
  businessId: string,
  personId: string,
  month: string,
  patch: PayTermsPatch,
): Promise<PayslipDetailsWrite> {
  const parsed = payTermsPatch.safeParse(patch);
  if (!parsed.success) return { ok: false, failure: "invalid" };
  const { data, error } = await createAdminClient().rpc("set_pay_terms", {
    actor: actorId,
    business: businessId,
    person: personId,
    from_day: `${month}-01`,
    patch: parsed.data,
  });
  return written(data, error);
}

/**
 * `actor` keeps the figures of a person's Form 101 from a month (`YYYY-MM`)
 * until the next kept or the year's end; null takes off that month's.
 */
export async function setTaxForm(
  actorId: string,
  businessId: string,
  personId: string,
  month: string,
  form: TaxForm | null,
): Promise<PayslipDetailsWrite> {
  const parsed = taxForm.nullable().safeParse(form);
  if (!parsed.success) return { ok: false, failure: "invalid" };
  const { data, error } = await createAdminClient().rpc("set_tax_form", {
    actor: actorId,
    business: businessId,
    person: personId,
    from_day: `${month}-01`,
    form: parsed.data,
  });
  return written(data, error);
}
