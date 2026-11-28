import { z } from "zod";
import { normalizeIsraeliMobile } from "./phone";

/*
 * A person's sign-in number, changed by the ConceptApp team from the console
 * (closing the pilot, PR 23; known issue 102). The same person keeps their
 * account, and with it their hours, chat and payroll month: what the console
 * does in place of an owner removing them and inviting the new number, which
 * makes a second person and splits the month in two. The number is typed
 * twice, since a wrong digit would send every sign-in code to someone else's
 * phone; the database decides last (`public.change_sign_in_number`).
 */

/**
 * A number as profiles and invites keep it, E.164 with the + (their check in
 * 20261013000100_tenancy.sql, and the function's).
 */
export const E164 = /^\+[1-9][0-9]{7,14}$/;

/** Why the form was refused, field by field. */
export type PhoneChangeErrors = {
  /** Empty, or not a whole Israeli mobile. */
  phone?: "invalid";
  /** Typed the second time otherwise (or not at all). */
  again?: "mismatch";
};

/**
 * What the form sends: each field as `GroupedPhoneField` submits it, E.164 or
 * empty for anything that isn't a whole Israeli mobile yet, read again here
 * from any format. Anything but text reads as nothing typed.
 */
const typed = z
  .string()
  .catch("")
  .transform((raw) => normalizeIsraeliMobile(raw.trim()));

export const phoneChangeForm = z.object({ phone: typed, again: typed });

/**
 * The new number in E.164, or why not: the first field must be a whole
 * Israeli mobile, and the second the same number, however each was written.
 */
export function parsePhoneChange(input: {
  phone?: unknown;
  again?: unknown;
}): { ok: true; phone: string } | { ok: false; errors: PhoneChangeErrors } {
  const { phone, again } = phoneChangeForm.parse(input);
  if (phone === null) return { ok: false, errors: { phone: "invalid" } };
  if (again !== phone) return { ok: false, errors: { again: "mismatch" } };
  return { ok: true, phone };
}

/** Why a change didn't go through, as the screen says it. */
export const PHONE_CHANGE_FAILURES = [
  /** Not a platform admin (an onboarder, or nobody on the team). */
  "noPermission",
  /** No longer on the business's staff. */
  "notOnStaff",
  /** Someone on the ConceptApp team: their numbers change in SQL alone. */
  "team",
  /** A demo person, whose number the demo door keeps. */
  "demo",
  /** That number is theirs already. */
  "same",
  /** Another account signs in with it. */
  "taken",
  /** Not a number the database keeps. */
  "invalid",
  /** Anything else: try again. */
  "failed",
] as const;
export type PhoneChangeFailure = (typeof PHONE_CHANGE_FAILURES)[number];

/** A database error as the client gives it, or what is left of one. */
export type DbRefusal = { code?: string | null; hint?: string | null };

/**
 * `public.change_sign_in_number`'s refusal in the screen's words: 42501 by
 * its hint (`team`, `demo`, else not a platform admin); 22023 `same`, else a
 * number it doesn't keep; 23505 a number another account has (the function's
 * own check, or the profile's trigger); 23514 a number the profile's check
 * refuses; P0002 someone not on the business's staff now. Anything else,
 * the function missing before Migrate brings it (PGRST202) among them, is a
 * failure to try again.
 */
export function phoneChangeFailureOf(error: DbRefusal): PhoneChangeFailure {
  switch (error.code) {
    case "42501":
      if (error.hint === "team") return "team";
      if (error.hint === "demo") return "demo";
      return "noPermission";
    case "22023":
      return error.hint === "same" ? "same" : "invalid";
    case "23505":
      return "taken";
    case "23514":
      return "invalid";
    case "P0002":
      return "notOnStaff";
    default:
      return "failed";
  }
}

/**
 * The number a change replaced, as the function answers it: E.164 with the
 * +, or null for a person who had none (or an answer it doesn't know).
 */
export const previousNumber = z.string().regex(E164).nullable().catch(null);

/**
 * The number "החזרת המספר הקודם" sends back, typed twice as the form reads
 * it, or null when the form would refuse it: no number was replaced, or the
 * one replaced isn't an Israeli mobile (as the SQL in supabase/README.md may
 * set), which goes back through that SQL alone.
 */
export function numberToPutBack(previous: string | null): string | null {
  if (previous === null) return null;
  const parsed = parsePhoneChange({ phone: previous, again: previous });
  return parsed.ok ? parsed.phone : null;
}
