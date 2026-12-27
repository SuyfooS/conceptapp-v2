import {
  cancelPayment,
  cancelSale,
  closeRegisterDay,
  type RegisterWrite,
  refundSaleOf,
  reopenRegisterDay,
  saveSale,
  setRegisterOpening,
  takePayment,
} from "@db/register";
import { getOwnPlace } from "@db/session";
import type { SaleRecord } from "@domain/register-records";
import {
  REGISTER_BODY_MAX,
  type RegisterWriteInput,
  registerWriteBody,
} from "@domain/register-sync";
import { sameOriginRequest } from "@/app/origin";
import { REGISTER_STATUS, type RegisterWriteFailure } from "./register-status";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function refused(
  failure: RegisterWriteFailure,
  sale: SaleRecord | null = null,
  status = REGISTER_STATUS[failure],
): Response {
  return Response.json(
    { ok: false, failure, sale },
    { status, headers: NO_STORE },
  );
}

/** A body that isn't a write: never one to try again. */
const notAWrite = () => refused("invalid", null, 400);

const recorded = (sale: SaleRecord | null): Response =>
  Response.json({ ok: true, sale }, { status: 200, headers: NO_STORE });

const answered = (written: RegisterWrite<SaleRecord>): Response =>
  written.ok ? recorded(written.value) : refused(written.failure);

async function made(
  actor: string,
  business: string,
  write: RegisterWriteInput,
): Promise<Response> {
  switch (write.do) {
    case "save":
      return answered(
        await saveSale(actor, business, write.key, write.revision, write.sale),
      );
    case "pay": {
      let saved: SaleRecord | null = null;
      if (write.bill) {
        const { revision, sale } = write.bill;
        const bill = await saveSale(actor, business, write.key, revision, sale);
        if (!bill.ok) return refused(bill.failure);
        saved = bill.value;
      }
      const paid = await takePayment(actor, write.key, write.payment);
      // The bill was saved all the same: the screen goes on from it.
      return paid.ok ? recorded(paid.value) : refused(paid.failure, saved);
    }
    case "cancelPayment":
      return answered(await cancelPayment(actor, write.payment));
    case "cancelSale":
      return answered(await cancelSale(actor, write.sale));
    case "refund":
      return answered(await refundSaleOf(actor, write.sale, write.reason));
    case "close": {
      const closed = await closeRegisterDay(
        actor,
        business,
        write.day,
        write.close,
      );
      return closed.ok ? recorded(null) : refused(closed.failure);
    }
    case "reopen": {
      const opened = await reopenRegisterDay(actor, business, write.day);
      return opened.ok ? recorded(null) : refused(opened.failure);
    }
    case "opening": {
      const said = await setRegisterOpening(
        actor,
        business,
        write.day,
        write.openingAgorot,
        write.seenAgorot,
      );
      return said.ok ? recorded(null) : refused(said.failure);
    }
  }
}

/**
 * A write from the register's screen (R2): `POST /register-write` with the
 * business it was opened for, the person who opened it, and what they did
 * (`registerWriteBody`). A route rather than a server action: an action's id
 * changes with each deploy, and a payment has to be sent again with the same
 * key after one, or after the connection fell, and be written once.
 *
 * The person is the session's, and the body names them: a payment pressed
 * again after someone else signed in on the counter's tablet is refused (409
 * `person`) before anything is read. The business is the body's, never the
 * cookie's, once it is one of the person's active memberships (403
 * `notMember`); the database checks that again, and everything else.
 * Refused from another site (403), for a body that isn't a write or is over
 * 256 KB (400), signed out (401) and while viewing as someone (403
 * `viewOnly`). Nothing of the body is logged: it holds a customer's name.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await sameOriginRequest(request))) return refused("noAccess");
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > REGISTER_BODY_MAX) return notAWrite();

  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > REGISTER_BODY_MAX) return notAWrite();
    raw = JSON.parse(text);
  } catch {
    return notAWrite();
  }
  const body = registerWriteBody.safeParse(raw);
  if (!body.success) return notAWrite();

  try {
    const own = await getOwnPlace();
    if (!own) return refused("signedOut");
    const { business, user, write } = body.data;
    if (user.toLowerCase() !== own.userId.toLowerCase()) {
      return refused("person");
    }
    if (own.viewing) return refused("viewOnly");
    if (!own.memberOf.includes(business.toLowerCase())) {
      return refused("notMember");
    }
    return await made(own.userId, business, write);
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code: unknown }).code)
        : "without a code";
    console.error("writing to the register failed", code);
    return refused("failed");
  }
}
