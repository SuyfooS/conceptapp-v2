import "server-only";
import { ROLES, type Role } from "@domain/modules";
import {
  E164,
  type PhoneChangeFailure,
  phoneChangeFailureOf,
  previousNumber,
} from "@domain/phone-change";
import { z } from "zod";
import { memberNames, nameIn } from "./member-names";
import { allPages } from "./pages";
import { createAdminClient } from "./supabase/admin";

/*
 * A person's sign-in number, changed by a platform admin from the console
 * (closing the pilot, PR 23; 20261128001200_phone_change.sql). Everything here
 * runs with the secret key: the team isn't a member, so RLS shows it nothing
 * of a business's people, and the change is the server's alone. Callers
 * check first that the person signed in may (`platformCan(role,
 * "staff.phone")`); the database checks the actor again, and the rest.
 */

/** Someone on a business's staff, as the console's page for their number reads them. */
export type ConsolePerson = {
  userId: string;
  /** The business's name for them, else their own; null when nobody wrote one. */
  name: string | null;
  /** Their sign-in number as their profile has it, E.164 with the +; null for none. */
  phone: string | null;
  role: Role;
  /** On the ConceptApp team: their number changes in SQL alone. */
  team: boolean;
};

const MemberRow = z.object({
  user_id: z.uuid(),
  role: z.enum(ROLES),
  profiles: z
    .object({ full_name: z.string().nullable(), phone: z.string().nullable() })
    .nullable(),
});

/** A number as the screens show it: E.164 with the +, or none. */
const shownPhone = (phone: string | null | undefined) =>
  phone && E164.test(phone) ? phone : null;

/**
 * The person on the business's staff now (an active membership, any role),
 * with the business's name for them and their number, or null: someone who
 * left, someone of another business, or nobody.
 */
export async function getConsolePerson(
  businessId: string,
  personId: string,
): Promise<ConsolePerson | null> {
  const admin = createAdminClient();
  const [member, staff, names] = await Promise.all([
    admin
      .from("memberships")
      .select("user_id, role, profiles (full_name, phone)")
      .eq("business_id", businessId)
      .eq("user_id", personId)
      .eq("active", true)
      .maybeSingle(),
    admin
      .from("platform_staff")
      .select("user_id")
      .eq("user_id", personId)
      .maybeSingle(),
    memberNames(admin, businessId, [personId]),
  ]);
  if (member.error) throw member.error;
  if (staff.error) throw staff.error;
  if (!member.data) return null;
  const row = MemberRow.parse(member.data);
  return {
    userId: row.user_id,
    name: nameIn(names, row.user_id, row.profiles?.full_name),
    phone: shownPhone(row.profiles?.phone),
    role: row.role,
    team: staff.data !== null,
  };
}

const NumberRow = z.object({
  user_id: z.uuid(),
  profiles: z.object({ phone: z.string().nullable() }).nullable(),
});

/**
 * Who on the business's staff now signs in with each number, by the number
 * in E.164 with the +: what the console's people list, which reads members by
 * their number (`public.admin_business`), links each one's own page by.
 * Nobody for a member with no number.
 */
export async function getStaffByNumber(
  businessId: string,
): Promise<ReadonlyMap<string, string>> {
  const admin = createAdminClient();
  // Everyone on the staff, so page by page.
  const rows = await allPages((first, last) =>
    admin
      .from("memberships")
      .select("user_id, profiles (phone)")
      .eq("business_id", businessId)
      .eq("active", true)
      .order("user_id")
      .range(first, last),
  );
  const byNumber = new Map<string, string>();
  for (const row of z.array(NumberRow).parse(rows)) {
    const phone = shownPhone(row.profiles?.phone);
    if (phone) byNumber.set(phone, row.user_id);
  }
  return byNumber;
}

export type PhoneChangeDbResult =
  /** The number it replaced, E.164 with the +; null for a person who had none. */
  | { ok: true; previous: string | null }
  /** Why not, and the database's code, for the log when it is a failure. */
  | { ok: false; failure: PhoneChangeFailure; code: string | null };

/**
 * `actorId`, a platform admin, gives `personId`, on the business's staff, the
 * sign-in number `phone` (E.164 with the +), as supabase/README.md's SQL
 * does, logged with no number. Nothing is sent to anyone: the new number
 * signs in through the normal sign-in later.
 */
export async function changeSignInNumber(
  actorId: string,
  businessId: string,
  personId: string,
  phone: string,
): Promise<PhoneChangeDbResult> {
  const { data, error } = await createAdminClient().rpc(
    "change_sign_in_number",
    {
      actor: actorId,
      business: businessId,
      person: personId,
      new_phone: phone,
    },
  );
  if (error) {
    return {
      ok: false,
      failure: phoneChangeFailureOf(error),
      code: error.code ?? null,
    };
  }
  return { ok: true, previous: previousNumber.parse(data) };
}
