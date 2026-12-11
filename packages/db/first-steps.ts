import "server-only";
import { isMissingFunction } from "./missing";
import { createClient } from "./supabase/server";

/**
 * The owner's first steps on Today, hidden for the person rather than the
 * device (known issue 22, `20261211000100_first_steps_hidden.sql`). Both
 * run under the signed-in person's own session, never the secret key, and
 * take no person's id: it is always the caller's own. Before the migration
 * reaches a project, nothing is kept here and the device's cookie alone
 * decides, as before.
 */

/**
 * Whether the signed-in person hid the first steps in `businessId`
 * (`public.first_steps_hidden`), which decides over the device's cookie, so
 * steps brought back on one device come back on the others too. Null when
 * the database can't say (before the migration, or a failed read): the
 * cookie decides then, as before.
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
  return data === true;
}

/**
 * "הסתרה" on Today, for every device of the signed-in owner
 * (`public.hide_first_steps`, which refuses anyone else, a demo business
 * and a view session). Returns whether it was kept; before the migration,
 * never.
 */
export async function hideFirstSteps(businessId: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("hide_first_steps", {
    business: businessId,
  });
  if (error) {
    if (!isMissingFunction(error)) {
      console.error("hiding the first steps failed", error.code);
    }
    return false;
  }
  return true;
}

/**
 * "החזרת הצעדים הראשונים" on the profile: the signed-in person's own hide in
 * `businessId` goes (`public.show_first_steps`), so the card is back on all
 * their devices. Returns whether it went; before the migration, never.
 */
export async function showFirstSteps(businessId: string): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("show_first_steps", {
    business: businessId,
  });
  if (error) {
    if (!isMissingFunction(error)) {
      console.error("showing the first steps failed", error.code);
    }
    return false;
  }
  return true;
}
