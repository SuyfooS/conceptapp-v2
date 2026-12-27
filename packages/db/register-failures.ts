import { isMissingFunction } from "./missing";

/*
 * Why a write to the register was refused, from what the database said
 * (supabase/migrations/20261227000200_register.sql, its errors in the
 * header), for the screens' words. Kept apart from @db/register, which is
 * server only, so it is tested on its own.
 */

export type RegisterFailure =
  /** A sale, a line or a day the business doesn't have, or not theirs (P0002). */
  | "gone"
  /** The register is off for the business (42501, hint 'off'). */
  | "off"
  /** Not theirs to do (42501). */
  | "noAccess"
  /** A shape the database won't keep (22023). */
  | "invalid"
  /** The business asks who a sale is for (22023, hint 'customer'). */
  | "customer"
  /** An item sold out or removed (22023, hint 'unavailable'). */
  | "unavailable"
  /** Choices that no longer fit the item (22023, hint 'choices'). */
  | "choices"
  /** The menu's price isn't what the seller was shown (22023, hint 'price'). */
  | "price"
  /** Not a sum that pays, or more than is left (22023, hint 'amount'). */
  | "amount"
  /** The key is another sale's or payment's (23505). */
  | "key"
  /** Another device saved the sale since (55000, hint 'changed'). */
  | "changed"
  /** A payment was already taken (55000, hint 'started'). */
  | "started"
  /** The sale is paid: it is refunded, not changed (55000, hint 'paid'). */
  | "paid"
  /** The sale was cancelled (55000, hint 'cancelled'). */
  | "cancelled"
  /** Only a paid sale is refunded (55000, hint 'not_paid'). */
  | "notPaid"
  /** The day is closed (55000, hint 'day_closed'). */
  | "dayClosed"
  /** That day is over (55000, hint 'day'). */
  | "day"
  /** Past a cap (54000). */
  | "tooMany"
  /** The database doesn't have the register yet. */
  | "notYet"
  | "failed";

export type RegisterRefusal = {
  code?: string;
  message: string;
  hint?: string | null;
  details?: string | null;
};

const BY_HINT: Record<string, Record<string, RegisterFailure>> = {
  "42501": { off: "off" },
  "22023": {
    customer: "customer",
    unavailable: "unavailable",
    choices: "choices",
    price: "price",
    amount: "amount",
  },
  "55000": {
    changed: "changed",
    started: "started",
    paid: "paid",
    cancelled: "cancelled",
    not_paid: "notPaid",
    day_closed: "dayClosed",
    day: "day",
  },
};

const BY_CODE: Record<string, RegisterFailure> = {
  P0002: "gone",
  "42501": "noAccess",
  "22023": "invalid",
  "23505": "key",
  "54000": "tooMany",
};

/** The failure a refusal means. `what` names the write in the server's log. */
export function registerFailureOf(
  error: RegisterRefusal,
  what: string,
): RegisterFailure {
  if (isMissingFunction(error)) return "notYet";
  const code = error.code ?? "";
  const known =
    (error.hint ? BY_HINT[code]?.[error.hint] : undefined) ?? BY_CODE[code];
  if (known) return known;
  console.error(`${what} failed`, error.message);
  return "failed";
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** The menu item a save was refused for, so the bill can say which. */
export function refusedItem(error: RegisterRefusal): string | null {
  const id = error.details?.trim() ?? "";
  return error.code === "22023" && UUID.test(id) ? id : null;
}
