import "server-only";
import type { HiddenFrom } from "@domain/permissions";
import { isMissingFunction } from "./missing";
import { readAllPages } from "./pages";
import { createClient } from "./supabase/server";

/**
 * Who in a business doesn't see a module area (the roles plan's R13b-2):
 * each person on the staff, by their id in lower case, with the areas' views
 * they don't hold (`public.hidden_from`). Usually nobody: managers and
 * workers see every area by default. The screens that pick people leave
 * them out of what they'd never see (`seesArea`). Nobody before the function
 * reaches the project, when nobody's area can be hidden either.
 */
export async function getHiddenFrom(businessId: string): Promise<HiddenFrom> {
  const supabase = await createClient();
  const read = await readAllPages((first, last) =>
    supabase.rpc("hidden_from", { business: businessId }).range(first, last),
  );
  if (read.error) {
    if (isMissingFunction(read.error)) return new Map();
    throw read.error;
  }
  const hidden = new Map<string, Set<string>>();
  for (const row of read.data) {
    const person = row.user_id.toLowerCase();
    const keys = hidden.get(person) ?? new Set<string>();
    keys.add(row.perm);
    hidden.set(person, keys);
  }
  return hidden;
}
