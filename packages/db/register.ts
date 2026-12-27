import "server-only";
import { isUuid } from "@domain/activity";
import { REFUND_REASONS, type RefundReason } from "@domain/register";
import {
  type DayCloseInput,
  type DayCloseRecord,
  type DaySumsRecord,
  dayCloseInput,
  dayCloseRecord,
  openingInput,
  type PaymentInput,
  paymentInput,
  type RegisterDayRecord,
  type RegisterMenu,
  registerDayRecord,
  registerMenuRecord,
  registerReportRecord,
  revisionInput,
  type SaleInput,
  type SaleRecord,
  saleInput,
  saleRecord,
} from "@domain/register-records";
import { z } from "zod";
import {
  type RegisterFailure,
  type RegisterRefusal,
  refusedItem,
  registerFailureOf,
} from "./register-failures";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/*
 * The register (supabase/migrations/20261227000200_register.sql). The reads
 * run as the signed-in person. Writes run with the secret key for `actorId`:
 * the database checks what they may do, and callers check the actor is the
 * signed-in person and not viewing as someone else. Every input and every
 * answer is parsed. A write is safe to send again: its key, or what it
 * changes, makes the second one answer as the first did.
 */

export type { RegisterFailure } from "./register-failures";

export type RegisterWrite<T> =
  | { ok: true; value: T }
  /** `item` is the menu item a save was refused for. */
  | { ok: false; failure: RegisterFailure; item: string | null };

const invalid = { ok: false, failure: "invalid", item: null } as const;

function answered<T>(
  what: string,
  schema: z.ZodType<T>,
  { data, error }: { data: unknown; error: RegisterRefusal | null },
): RegisterWrite<T> {
  if (error) {
    return {
      ok: false,
      failure: registerFailureOf(error, what),
      item: refusedItem(error),
    };
  }
  return { ok: true, value: parsed(what, schema, data) };
}

function parsed<T>(what: string, schema: z.ZodType<T>, data: unknown): T {
  const answer = schema.safeParse(data);
  if (answer.success) return answer.data;
  console.error(`${what} failed`, answer.error.message);
  throw new Error(`${what} came back in a shape the app doesn't read`);
}

/** A read's answer: null for whoever it isn't for, or while the module is off. */
function readAnswer<T>(
  what: string,
  schema: z.ZodType<T>,
  { data, error }: { data: unknown; error: RegisterRefusal | null },
): T | null {
  if (!error) return parsed(what, schema, data);
  const failure = registerFailureOf(error, what);
  if (failure === "gone" || failure === "noAccess" || failure === "notYet") {
    return null;
  }
  throw new Error(`${what} failed`);
}

/** The register's day: today's, or `day` for whoever runs it. */
export async function getRegisterDay(
  businessId: string,
  day?: string,
): Promise<RegisterDayRecord | null> {
  const supabase = await createClient();
  return readAnswer(
    "reading the register's day",
    registerDayRecord,
    await supabase.rpc("register_day", {
      business: businessId,
      ...(day ? { on_day: day } : {}),
    }),
  );
}

/**
 * What the register sells, whether or not taking orders is on: "same" when
 * `knownVersion` is still the menu's.
 */
export async function getRegisterMenu(
  businessId: string,
  knownVersion?: number,
): Promise<RegisterMenu | "same" | null> {
  const supabase = await createClient();
  const answer = await supabase.rpc("register_menu", {
    business: businessId,
    ...(knownVersion === undefined ? {} : { known_version: knownVersion }),
  });
  if (!answer.error && answer.data === null) return "same";
  return readAnswer("reading the register's menu", registerMenuRecord, answer);
}

/** A sale whole. */
export async function getRegisterSale(
  saleId: string,
): Promise<SaleRecord | null> {
  if (!isUuid(saleId)) return null;
  const supabase = await createClient();
  return readAnswer(
    "reading a sale",
    saleRecord,
    await supabase.rpc("register_sale", { sale: saleId }),
  );
}

/** Each day's sums between two days, at most 93, for whoever runs the register. */
export async function getRegisterReport(
  businessId: string,
  from: string,
  to: string,
): Promise<DaySumsRecord[] | null> {
  const supabase = await createClient();
  return readAnswer(
    "reading the register's report",
    registerReportRecord,
    await supabase.rpc("register_report", {
      business: businessId,
      start_day: from,
      end_day: to,
    }),
  );
}

/**
 * Saves a sale whole, keyed by the device. `revision` is the one it last had,
 * 0 for a new sale.
 */
export async function saveSale(
  actorId: string,
  businessId: string,
  key: string,
  revision: number,
  sale: SaleInput,
): Promise<RegisterWrite<SaleRecord>> {
  const body = saleInput.safeParse(sale);
  if (
    !body.success ||
    !isUuid(key) ||
    !revisionInput.safeParse(revision).success
  ) {
    return invalid;
  }
  return answered(
    "saving a sale",
    saleRecord,
    await createAdminClient().rpc("save_register_sale", {
      actor: actorId,
      business: businessId,
      sale_key: key,
      seen_revision: revision,
      body: body.data,
    }),
  );
}

/** Cancels a saved sale that nothing was paid on. */
export async function cancelSale(
  actorId: string,
  saleId: string,
): Promise<RegisterWrite<SaleRecord>> {
  if (!isUuid(saleId)) return invalid;
  return answered(
    "cancelling a sale",
    saleRecord,
    await createAdminClient().rpc("cancel_register_sale", {
      actor: actorId,
      sale: saleId,
    }),
  );
}

/** Takes a payment toward a sale; the last one closes it. */
export async function takePayment(
  actorId: string,
  saleId: string,
  payment: PaymentInput,
): Promise<RegisterWrite<SaleRecord>> {
  const one = paymentInput.safeParse(payment);
  if (!one.success || !isUuid(saleId)) return invalid;
  return answered(
    "taking a payment",
    saleRecord,
    await createAdminClient().rpc("take_register_payment", {
      actor: actorId,
      sale: saleId,
      payment_key: one.data.key,
      seen_total: one.data.totalAgorot,
      pay_method: one.data.method,
      amount: one.data.amountAgorot,
      received: one.data.receivedAgorot,
      seen_left: one.data.leftAgorot,
    }),
  );
}

/** Takes back a payment of a sale still open. */
export async function cancelPayment(
  actorId: string,
  paymentId: string,
): Promise<RegisterWrite<SaleRecord>> {
  if (!isUuid(paymentId)) return invalid;
  return answered(
    "cancelling a payment",
    saleRecord,
    await createAdminClient().rpc("cancel_register_payment", {
      actor: actorId,
      payment: paymentId,
    }),
  );
}

/** Refunds a paid sale whole, each payment the way it came. */
export async function refundSaleOf(
  actorId: string,
  saleId: string,
  reason: RefundReason,
): Promise<RegisterWrite<SaleRecord>> {
  if (!isUuid(saleId) || !z.enum(REFUND_REASONS).safeParse(reason).success) {
    return invalid;
  }
  return answered(
    "refunding a sale",
    saleRecord,
    await createAdminClient().rpc("refund_register_sale", {
      actor: actorId,
      sale: saleId,
      reason,
    }),
  );
}

/**
 * Closes a day with the cash counted in the drawer, and what the screen said
 * it should hold: refused as `changed` when money moved since.
 */
export async function closeRegisterDay(
  actorId: string,
  businessId: string,
  day: string,
  close: DayCloseInput,
): Promise<RegisterWrite<DayCloseRecord>> {
  const one = dayCloseInput.safeParse(close);
  if (!one.success || !z.iso.date().safeParse(day).success) return invalid;
  return answered(
    "closing the register's day",
    dayCloseRecord,
    await createAdminClient().rpc("close_register_day", {
      actor: actorId,
      business: businessId,
      on_day: day,
      counted: one.data.countedAgorot,
      seen_drawer: one.data.drawerAgorot,
    }),
  );
}

/**
 * Says what cash today's drawer opened with. `seenAgorot` is the count the
 * screen showed, null for none: refused as `changed` when there is another.
 */
export async function setRegisterOpening(
  actorId: string,
  businessId: string,
  day: string,
  openingAgorot: number,
  seenAgorot: number | null,
): Promise<RegisterWrite<null>> {
  const opening = openingInput.safeParse(openingAgorot);
  if (!opening.success || !z.iso.date().safeParse(day).success) return invalid;
  const { error } = await createAdminClient().rpc("set_register_opening", {
    actor: actorId,
    business: businessId,
    on_day: day,
    opening: opening.data,
    // Null is a value here, which the generated types don't say.
    seen_opening: seenAgorot as number,
  });
  return answered("setting the drawer's opening", z.null(), {
    data: null,
    error,
  });
}

/** Opens a day closed today again. */
export async function reopenRegisterDay(
  actorId: string,
  businessId: string,
  day: string,
): Promise<RegisterWrite<null>> {
  if (!z.iso.date().safeParse(day).success) return invalid;
  const { error } = await createAdminClient().rpc("reopen_register_day", {
    actor: actorId,
    business: businessId,
    on_day: day,
  });
  return answered("reopening the register's day", z.null(), {
    data: null,
    error,
  });
}
