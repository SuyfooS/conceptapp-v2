import type { RegisterFailure } from "@db/register-failures";

/** Why a write was refused before or by the database. */
export type RegisterWriteFailure =
  | RegisterFailure
  | "signedOut"
  | "viewOnly"
  | "person"
  | "notMember";

/**
 * Each refusal's status. What the seller fixes on the bill is 422; what the
 * register's state gives (another device's save, a closed day) is 409; who
 * they are, 401 and 403.
 */
export const REGISTER_STATUS: Record<RegisterWriteFailure, number> = {
  invalid: 422,
  customer: 422,
  choices: 422,
  price: 422,
  amount: 422,
  unavailable: 409,
  key: 409,
  changed: 409,
  started: 409,
  paid: 409,
  cancelled: 409,
  notPaid: 409,
  dayClosed: 409,
  day: 409,
  person: 409,
  off: 403,
  noAccess: 403,
  viewOnly: 403,
  notMember: 403,
  signedOut: 401,
  gone: 404,
  tooMany: 429,
  notYet: 503,
  failed: 500,
};
