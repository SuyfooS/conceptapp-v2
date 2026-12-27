import { z } from "zod";
import { REFUND_REASONS } from "./register";
import {
  dayCloseInput,
  openingInput,
  paymentInput,
  registerDayRecord,
  registerMenuRecord,
  registerReportRecord,
  revisionInput,
  saleInput,
  saleRecord,
} from "./register-records";

/**
 * How the register's screen talks to the server (R2): what `POST
 * /register-write` takes and answers, and what `GET /register-read` is asked
 * and gives. Every write can be sent again: its key, or what it changes,
 * makes the second one answer as the first did.
 */

const day = z.iso.date();

export const registerWrite = z.discriminatedUnion("do", [
  /** A bill kept for later. */
  z.strictObject({
    do: z.literal("save"),
    key: z.uuid(),
    revision: revisionInput,
    sale: saleInput,
  }),
  /** A payment, with its bill saved first when it has changed: one trip. */
  z.strictObject({
    do: z.literal("pay"),
    key: z.uuid(),
    bill: z
      .strictObject({ revision: revisionInput, sale: saleInput })
      .nullable(),
    payment: paymentInput,
  }),
  z.strictObject({ do: z.literal("cancelPayment"), payment: z.uuid() }),
  z.strictObject({ do: z.literal("cancelSale"), sale: z.uuid() }),
  z.strictObject({
    do: z.literal("refund"),
    sale: z.uuid(),
    reason: z.enum(REFUND_REASONS),
  }),
  z.strictObject({ do: z.literal("close"), day, close: dayCloseInput }),
  z.strictObject({ do: z.literal("reopen"), day }),
  /** The cash the drawer opens with. */
  z.strictObject({
    do: z.literal("opening"),
    day,
    openingAgorot: openingInput,
    /** The count the screen showed, null when nobody had counted. */
    seenAgorot: openingInput.nullable(),
  }),
]);
export type RegisterWriteInput = z.input<typeof registerWrite>;

/** The business and the person the screen was opened as, and the write. */
export const registerWriteBody = z.strictObject({
  business: z.uuid(),
  user: z.uuid(),
  write: registerWrite,
});

/** The most a write's body may be: 100 lines with their choices fit. */
export const REGISTER_BODY_MAX = 256 * 1024;

export const registerWriteAnswer = z.union([
  /** The sale as it is now; null for a day's close or opening. */
  z.object({ ok: z.literal(true), sale: saleRecord.nullable() }),
  z.object({
    ok: z.literal(false),
    failure: z.string(),
    /** The bill, saved before its payment was refused. */
    sale: saleRecord.nullable(),
  }),
]);

/** What a refusal says on the screen: `app.register.failures.<said>`. */
export const REGISTER_SAID = [
  "offline",
  "menu",
  "changed",
  "dayClosed",
  "dayMoved",
  "openingMoved",
  "dayOver",
  "noAccess",
  "viewOnly",
  "signedOut",
  "off",
  "tooMany",
  "failed",
  "read",
] as const;
export type RegisterSaid = (typeof REGISTER_SAID)[number];

const SAID: Readonly<Record<string, RegisterSaid>> = {
  offline: "offline",
  unavailable: "menu",
  choices: "menu",
  price: "menu",
  changed: "changed",
  started: "changed",
  paid: "changed",
  cancelled: "changed",
  gone: "changed",
  key: "changed",
  amount: "changed",
  notPaid: "changed",
  dayClosed: "dayClosed",
  day: "dayClosed",
  noAccess: "noAccess",
  notMember: "noAccess",
  viewOnly: "viewOnly",
  signedOut: "signedOut",
  person: "signedOut",
  off: "off",
  tooMany: "tooMany",
};

/** The words for a failure; one this screen doesn't know wasn't recorded. */
export const registerSaid = (failure: string): RegisterSaid =>
  SAID[failure] ?? "failed";

/** One question of the register, as its address says it. */
export type RegisterQuestion =
  | { ask: "day"; day?: string }
  | { ask: "sale"; sale: string }
  | { ask: "report"; from: string; to: string }
  | { ask: "menu"; version: number };

const question = z.discriminatedUnion("ask", [
  z.object({ ask: z.literal("day"), day: day.optional() }),
  z.object({ ask: z.literal("sale"), sale: z.uuid() }),
  z.object({ ask: z.literal("report"), from: day, to: day }),
  z.object({ ask: z.literal("menu"), version: z.coerce.number().int().min(0) }),
]);

export function registerReadHref(
  business: string,
  user: string,
  asked: RegisterQuestion,
): string {
  const params = new URLSearchParams({ business, user });
  for (const [key, value] of Object.entries(asked)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return `/register-read?${params}`;
}

/** The question an address asks, or null when it isn't one. */
export function readRegisterQuestion(
  params: URLSearchParams,
): { business: string; user: string; asked: RegisterQuestion } | null {
  const { business, user, ...rest } = Object.fromEntries(params);
  const place = z.uuid().safeParse(business);
  const person = z.uuid().safeParse(user);
  const asked = question.safeParse(rest);
  return place.success && person.success && asked.success
    ? { business: place.data, user: person.data, asked: asked.data }
    : null;
}

/** Each question's answer, as the screen reads it back. */
export const REGISTER_ANSWERS = {
  day: registerDayRecord,
  sale: saleRecord,
  report: registerReportRecord,
  /** Null while the menu is the one the screen has. */
  menu: registerMenuRecord.nullable(),
} as const;

/** The most days one report covers, as `public.register_report` has it. */
export const REPORT_DAYS_MOST = 93;
