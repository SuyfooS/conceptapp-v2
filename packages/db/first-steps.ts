import "server-only";
import { isMissingFunction } from "./missing";
import { createClient } from "./supabase/server";

/**
 * The owner's first steps on Today, hidden or brought back for the person
 * rather than the device (known issue 22,
 * `20261211000500_first_steps_hidden.sql`). All run under the signed-in
 * person's own session, never the secret key, and take no person's id: it is
 * always the caller's own. Before the migration reaches a project, nothing
 * is kept here and the device's cookie alone decides, as before.
 */

/**
 * The signed-in person's choice in `businessId`
 * (`public.first_steps_hidden`): true hidden, false brought back, on every
 * device and over any device's cookie; null when the database can't say
 * (no choice kept yet, before the migration, or a failed read), and the
 * cookie decides then.
 */
export async function firstStepsHiddenFor(
  businessId: string,
): Promise<boolean | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("first_steps_hidden", {
    business: businessId,
  });
  if (error) {
    if (!isMissingFunction(error)) {
      console.error("reading the first steps hidden failed", error.code);
    }
    return null;
  }
  return typeof data === "boolean" ? data : null;
}

/** What a change of the choice answered: kept, no database for it yet, or failed. */
export type FirstStepsWrite = "kept" | "missing" | "failed";

async function write(
  fn: "hide_first_steps" | "show_first_steps",
  businessId: string,
): Promise<FirstStepsWrite> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, { business: businessId });
  if (!error) return "kept";
  if (isMissingFunction(error)) return "missing";
  console.error(`${fn} failed`, error.code);
  return "failed";
}

/**
 * "הסתרה" on Today, for every device of the signed-in owner
 * (`public.hide_first_steps`, which refuses anyone else, a demo business and
 * a view session).
 */
export function hideFirstSteps(businessId: string): Promise<FirstStepsWrite> {
  return write("hide_first_steps", businessId);
}

/**
 * "החזרת הצעדים הראשונים" on the profile: back on every device of the
 * signed-in owner (`public.show_first_steps`, the same refusals).
 */
export function showFirstSteps(businessId: string): Promise<FirstStepsWrite> {
  return write("show_first_steps", businessId);
}
