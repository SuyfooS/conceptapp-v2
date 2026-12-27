/**
 * The register's sums (the sample at /design/register): what a bill comes
 * to, the VAT inside it, the change, a refund and the end of the day. Pure,
 * so every rule about money is tested without a screen. Whole agorot
 * everywhere (`@domain/money`), and nothing here charges anyone or makes a
 * tax document: a real receipt comes from a licensed provider.
 */

/** A line of a bill, its price for one frozen as it was added. */
export type BillLine = {
  id: string;
  name: string;
  choices: readonly string[];
  unitAgorot: number;
  quantity: number;
  /** On the house: on the bill, at no charge. */
  free?: boolean;
};

export const PAYMENT_METHODS = ["cash", "card"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** How a sale reaches the customer: where they are, or how they ordered. */
export const SALE_KINDS = ["here", "pickup", "phone", "delivery"] as const;
export type SaleKind = (typeof SALE_KINDS)[number];

/** The discounts offered on a whole bill, in percent. */
export const DISCOUNTS = [5, 10, 15, 20] as const;

export const REFUND_REASONS = ["returned", "mistake", "complaint"] as const;
export type RefundReason = (typeof REFUND_REASONS)[number];

export type Refund = { reason: RefundReason; at: number };

/** A bill that was paid. `key` is the payment's own: one key, one charge. */
export type Sale = {
  key: string;
  number: number;
  /** What was paid for ("table 4"), as the screen names it. */
  title: string;
  kind: SaleKind;
  /** Who or where it is for, when it was asked. */
  customer: string | null;
  at: number;
  lines: readonly BillLine[];
  discountPercent: number;
  /** After the discount: what was charged. */
  totalAgorot: number;
  method: PaymentMethod;
  /** Cash handed over; the total itself for a card. */
  receivedAgorot: number;
  refund: Refund | null;
};

/** The most cash one payment takes: past it, someone typed a digit too many. */
export const MAX_CASH_AGOROT = 10_000_000;

export const lineAgorot = (line: BillLine): number =>
  line.free ? 0 : line.unitAgorot * line.quantity;

/** What a bill comes to, VAT included, as its prices are. */
export const billAgorot = (lines: readonly BillLine[]): number =>
  lines.reduce((sum, line) => sum + lineAgorot(line), 0);

/** What a discount takes off a bill, rounded once, on the whole of it. */
export const discountAgorot = (
  lines: readonly BillLine[],
  percent: number,
): number => Math.round((billAgorot(lines) * percent) / 100);

/** What is left to pay after the discount. */
export const toPayAgorot = (
  lines: readonly BillLine[],
  percent: number,
): number => billAgorot(lines) - discountAgorot(lines, percent);

export const billCount = (lines: readonly BillLine[]): number =>
  lines.reduce((sum, line) => sum + line.quantity, 0);

/**
 * The VAT inside a total that already includes it, rounded once, on the
 * total: 118.00 at 18% holds 18.00.
 */
export const vatInside = (totalAgorot: number, percent: number): number =>
  Math.round((totalAgorot * percent) / (100 + percent));

/** What goes back to the customer; null while what was handed is short. */
export const changeAgorot = (
  totalAgorot: number,
  receivedAgorot: number,
): number | null =>
  receivedAgorot < totalAgorot ? null : receivedAgorot - totalAgorot;

const NOTES = [2_000, 5_000, 10_000, 20_000] as const;

/**
 * The sums someone is likely to hand over: the exact one, then the total
 * rounded up to each note, none twice, three at most after the exact.
 */
export function likelyCash(totalAgorot: number): number[] {
  if (totalAgorot <= 0) return [];
  const rounded = NOTES.map((note) => Math.ceil(totalAgorot / note) * note);
  return [
    totalAgorot,
    ...[...new Set(rounded)]
      .filter((sum) => sum > totalAgorot)
      .sort((a, b) => a - b)
      .slice(0, 3),
  ];
}

/** The same line added again counts up; anything else is a line of its own. */
export function addLine(
  lines: readonly BillLine[],
  line: BillLine,
): BillLine[] {
  const same = lines.find(
    (one) =>
      one.name === line.name &&
      one.unitAgorot === line.unitAgorot &&
      Boolean(one.free) === Boolean(line.free) &&
      one.choices.join("\u0000") === line.choices.join("\u0000"),
  );
  return same
    ? lines.map((one) =>
        one === same ? { ...one, quantity: one.quantity + line.quantity } : one,
      )
    : [...lines, line];
}

/**
 * The payment written on the day, newest first. A key already there changes
 * nothing, so a second press, or a retry after the connection fell, never
 * charges twice. Nor does an empty bill, or cash short of the total.
 */
export function recordSale(
  sales: readonly Sale[],
  payment: Pick<Sale, "key" | "title" | "kind" | "at" | "lines" | "method"> & {
    customer?: string | null;
    discountPercent?: number;
    receivedAgorot?: number;
  },
): readonly Sale[] {
  if (sales.some((sale) => sale.key === payment.key)) return sales;
  const discountPercent = payment.discountPercent ?? 0;
  const totalAgorot = toPayAgorot(payment.lines, discountPercent);
  const receivedAgorot =
    payment.method === "cash"
      ? (payment.receivedAgorot ?? totalAgorot)
      : totalAgorot;
  if (totalAgorot <= 0 || receivedAgorot < totalAgorot) return sales;
  const number = sales.reduce((most, sale) => Math.max(most, sale.number), 0);
  return [
    {
      key: payment.key,
      number: number + 1,
      title: payment.title,
      kind: payment.kind,
      customer: payment.customer ?? null,
      at: payment.at,
      lines: payment.lines,
      discountPercent,
      totalAgorot,
      method: payment.method,
      receivedAgorot,
      refund: null,
    },
    ...sales,
  ];
}

/** A sale refunded whole. Once: a second refund changes nothing. */
export const refundSale = (
  sales: readonly Sale[],
  key: string,
  refund: Refund,
): readonly Sale[] =>
  sales.map((sale) =>
    sale.key === key && !sale.refund ? { ...sale, refund } : sale,
  );

export type DaySums = {
  /** Taken less what was given back, by how it was paid and together. */
  cash: number;
  card: number;
  net: number;
  refunded: number;
  /** Sales still standing. */
  count: number;
  /** What the drawer should hold: what it opened with, and the day's cash. */
  drawer: number;
};

export function daySums(
  sales: readonly Sale[],
  openingAgorot: number,
): DaySums {
  const kept = sales.filter((sale) => !sale.refund);
  const by = (method: PaymentMethod) =>
    kept
      .filter((sale) => sale.method === method)
      .reduce((sum, sale) => sum + sale.totalAgorot, 0);
  const cash = by("cash");
  const card = by("card");
  return {
    cash,
    card,
    net: cash + card,
    refunded: sales
      .filter((sale) => sale.refund)
      .reduce((sum, sale) => sum + sale.totalAgorot, 0),
    count: kept.length,
    drawer: openingAgorot + cash,
  };
}
