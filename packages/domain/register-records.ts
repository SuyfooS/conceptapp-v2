import { z } from "zod";
import { MAX_ITEM_AGOROT, optionGroups } from "./order-taking";
import {
  DISCOUNTS,
  MAX_CASH_AGOROT,
  RECORDED_METHODS,
  REFUND_REASONS,
  SALE_KINDS,
} from "./register";

/**
 * The register's records as the database keeps them
 * (supabase/migrations/20261227000200_register.sql): what a device sends, and
 * what the reads and writes answer, each parsed at its boundary.
 */

const agorot = z.int();
const day = z.iso.date();
const moment = z.iso.datetime({ offset: true });

/** One line as text, trimmed, or null when nothing is left of it. */
const oneLine = (most: number) =>
  z
    .string()
    .trim()
    .max(most)
    .regex(/^\P{Cc}*$/u)
    .transform((text) => text || null)
    .nullable();

const quantity = z.int().min(1).max(99);
const unitAgorot = z.int().min(0).max(1_100_000);

/** A line of a sale being saved. */
export const saleLineInput = z.union([
  /** One the sale already has, as it was frozen. */
  z.strictObject({ line: z.uuid(), quantity }),
  /** The menu's, with the price the seller was shown. */
  z.strictObject({
    item: z.uuid(),
    quantity,
    unitAgorot,
    choices: z
      .array(z.strictObject({ group: z.string(), option: z.string() }))
      .max(60)
      .default([]),
  }),
  /** One typed at the register. */
  z.strictObject({
    name: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .regex(/^\P{Cc}*$/u),
    quantity,
    unitAgorot,
  }),
]);

/** The revision a device last had: 0 for a new sale. */
export const revisionInput = z.int().min(0).max(2_147_483_647);

/** The cash counted as a day closes, and what the screen said to expect. */
export const dayCloseInput = z.strictObject({
  countedAgorot: z.int().min(0).max(100_000_000),
  drawerAgorot: z.int(),
});
export type DayCloseInput = z.infer<typeof dayCloseInput>;

/** The most a drawer opens with: 5,000 shekels, as the setting has it. */
export const MAX_OPENING_AGOROT = 500_000;
export const openingInput = z.int().min(0).max(MAX_OPENING_AGOROT);

/** A sale as a device saves it, whole. */
export const saleInput = z.strictObject({
  kind: z.enum(SALE_KINDS),
  customer: oneLine(40).default(null),
  note: oneLine(120).default(null),
  guests: z.int().min(1).max(99).default(1),
  discount: z.union([z.literal(0), z.literal(DISCOUNTS)]).default(0),
  lines: z.array(saleLineInput).min(1).max(100),
});
export type SaleInput = z.input<typeof saleInput>;

/** A payment as a device takes it, keyed so it is written once. */
export const paymentInput = z
  .strictObject({
    key: z.uuid(),
    /** The sale's total as the seller was shown it. */
    totalAgorot: agorot.positive(),
    /** What it said was left to pay: another payment meanwhile refuses this. */
    leftAgorot: agorot.positive(),
    method: z.enum(RECORDED_METHODS),
    amountAgorot: agorot.positive().max(MAX_CASH_AGOROT),
    /** Cash handed over; the amount itself for anything else. */
    receivedAgorot: agorot.positive().max(MAX_CASH_AGOROT),
  })
  .refine(
    (one) =>
      one.amountAgorot <= one.leftAgorot &&
      one.receivedAgorot >= one.amountAgorot &&
      (one.method === "cash" || one.receivedAgorot === one.amountAgorot),
    "At most what is left; cash covers its amount, and anything else is it",
  );
export type PaymentInput = z.infer<typeof paymentInput>;

/** A sale whole, as every write of it answers and `register_sale` reads it. */
export const saleRecord = z.object({
  id: z.uuid(),
  kind: z.enum(SALE_KINDS),
  /** Moved by every save: the next save names it. */
  revision: z.int().positive(),
  status: z.enum(["open", "paid", "cancelled"]),
  customer: z.string().nullable(),
  note: z.string().nullable(),
  guests: z.int(),
  discountPercent: z.int(),
  totalAgorot: agorot,
  leftAgorot: agorot,
  openedAt: moment,
  day: day.nullable(),
  number: z.int().nullable(),
  paidAt: moment.nullable(),
  vatPercent: z.int().nullable(),
  vatAgorot: agorot.nullable(),
  refundedAt: moment.nullable(),
  refundReason: z.enum(REFUND_REASONS).nullable(),
  lines: z.array(
    z.object({
      id: z.uuid(),
      item: z.uuid().nullable(),
      name: z.string(),
      choices: z.array(
        z.object({
          group: z.string(),
          groupName: z.string(),
          option: z.string(),
          optionName: z.string(),
          priceAgorot: agorot,
        }),
      ),
      unitAgorot: agorot,
      quantity: z.int(),
    }),
  ),
  payments: z.array(
    z.object({
      id: z.uuid(),
      method: z.enum(RECORDED_METHODS),
      amountAgorot: agorot,
      receivedAgorot: agorot,
      at: moment,
      /** Cancelled, or given back with its sale. */
      reversed: z.boolean(),
      /** Taken back before the sale was whole: it never paid for it. */
      cancelled: z.boolean(),
    }),
  ),
});
export type SaleRecord = z.infer<typeof saleRecord>;

/** A day's sums, for whoever runs the register: in less back, by method. */
export const daySumsRecord = z.object({
  day,
  /** Only the ways money moved that day. */
  byMethod: z.partialRecord(z.enum(RECORDED_METHODS), agorot),
  refunded: agorot,
  count: z.int(),
  deliveries: z.int(),
  deliveriesAgorot: agorot,
  openingAgorot: agorot,
  /** What the drawer should hold. */
  drawerAgorot: agorot,
  closedAt: moment.nullable(),
  countedAgorot: agorot.nullable(),
  /** Counted less expected as it closed. */
  gap: agorot.nullable(),
});
export type DaySumsRecord = z.infer<typeof daySumsRecord>;

export const registerReportRecord = z.array(daySumsRecord);

/** The register's day (`register_day`). */
export const registerDayRecord = z.object({
  day,
  today: day,
  closedAt: moment.nullable(),
  /** Null for whoever works the register without running it, or no sale yet. */
  sums: daySumsRecord.nullable(),
  /**
   * What the drawer opened with, and whether someone counted it: until a
   * database answers these, nothing asks for them.
   */
  openingAgorot: agorot.nullable().default(null),
  openingSet: z.boolean().default(true),
  /** The reader is the one to count it. */
  asksOpening: z.boolean().default(false),
  /** The last day with money in it that nobody closed, for whoever runs it. */
  leftOpen: daySumsRecord.nullable().default(null),
  open: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(SALE_KINDS),
      customer: z.string().nullable(),
      totalAgorot: agorot,
      leftAgorot: agorot,
      openedAt: moment,
    }),
  ),
  sales: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(SALE_KINDS),
      number: z.int(),
      customer: z.string().nullable(),
      totalAgorot: agorot,
      paidAt: moment,
      refundedAt: moment.nullable(),
      methods: z.array(z.enum(RECORDED_METHODS)),
    }),
  ),
});
export type RegisterDayRecord = z.infer<typeof registerDayRecord>;

/** How a day closed. */
export const dayCloseRecord = z.object({
  day,
  closedAt: moment,
  expectedAgorot: agorot,
  countedAgorot: agorot,
});
export type DayCloseRecord = z.infer<typeof dayCloseRecord>;

/** What the register sells (`register_menu`): the business's one menu. */
export const registerMenuRecord = z.object({
  /** Moves with every write; a read that names it gets nothing new. */
  version: z.int().min(0),
  categories: z.array(z.object({ id: z.uuid(), name: z.string() })),
  items: z.array(
    z.object({
      id: z.uuid(),
      category: z.uuid(),
      name: z.string(),
      description: z.string().nullable(),
      priceAgorot: z.int().min(0).max(MAX_ITEM_AGOROT),
      available: z.boolean(),
      optionGroups,
      version: z.int().min(1),
    }),
  ),
});
export type RegisterMenu = z.infer<typeof registerMenuRecord>;
