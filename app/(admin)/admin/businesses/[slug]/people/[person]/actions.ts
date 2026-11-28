"use server";

import { getPlatformStaff } from "@db/admin";
import { changeSignInNumber } from "@db/phone-change";
import { isUuid } from "@domain/activity";
import { parsePhoneChange } from "@domain/phone-change";
import { platformCan } from "@domain/platform";
import { refresh } from "next/cache";
import { z } from "zod";
import type { PhoneChangeState } from "./phone-change-types";

/*
 * A platform admin gives someone on a business's staff a new sign-in number,
 * from the console (closing the pilot, PR 23), in place of the SQL in
 * supabase/README.md. The same person keeps their account: their hours,
 * chat and payroll month. Bound on the page to the business and the person
 * it was drawn for; the team member is checked again here, the number typed
 * twice is read again (`parsePhoneChange`), and the database decides last
 * (`public.change_sign_in_number`, with the secret key). Nothing is sent to
 * anyone: the new number signs in through the normal sign-in later. Nothing
 * here logs a number, typed or stored, only the database's code.
 */

/** The business and the person the page was drawn for, as it binds them. */
const target = z.strictObject({
  businessId: z.string().refine(isUuid),
  personId: z.string().refine(isUuid),
});

/** The database's code of a thrown error, never its message. */
function codeOf(error: unknown): string {
  return error && typeof error === "object" && "code" in error
    ? String((error as { code: unknown }).code)
    : "without a code";
}

export async function changeNumberAction(
  bound: unknown,
  _prev: PhoneChangeState,
  form: FormData,
): Promise<PhoneChangeState> {
  const staff = await getPlatformStaff();
  if (!staff || !platformCan(staff.role, "staff.phone")) {
    return { failure: "noPermission" };
  }
  const ids = target.safeParse(bound);
  if (!ids.success) return { failure: "failed" };
  const parsed = parsePhoneChange({
    phone: form.get("phone"),
    again: form.get("again"),
  });
  if (!parsed.ok) return { errors: parsed.errors };

  try {
    const result = await changeSignInNumber(
      staff.userId,
      ids.data.businessId,
      ids.data.personId,
      parsed.phone,
    );
    if (!result.ok) {
      if (result.failure === "failed") {
        console.error(
          "change_sign_in_number failed",
          result.code ?? "without a code",
        );
      }
      return { failure: result.failure };
    }
    // The page reads the person again: their number now.
    refresh();
    return { done: { phone: parsed.phone, previous: result.previous } };
  } catch (error) {
    console.error("change_sign_in_number failed", codeOf(error));
    return { failure: "failed" };
  }
}
