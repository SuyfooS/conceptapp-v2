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
  /** The menu's item, and what was picked in its groups; none for one typed. */
  item?: string;
  picks?: readonly { group: string; option: string }[];
  /** Kept already, so `id` is the database's and its price stands. */
  saved?: boolean;
};

export const PAYMENT_METHODS = ["cash", "card", "meal"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/**
 * Every way the database keeps: a payment app and a bank transfer too, and
 * any other (a cheque, a voucher). Which of them a business offers is R2's.
 */
export const RECORDED_METHODS = [
  ...PAYMENT_METHODS,
  "app",
  "transfer",
  "other",
] as const;
export type RecordedMethod = (typeof RECORDED_METHODS)[number];

/** One payment toward a bill: all of it, or one person's share. */
export type Payment = {
  key: string;
  method: RecordedMethod;
  amountAgorot: number;
  /** Cash handed over; the amount itself for anything else. */
  receivedAgorot: number;
};

/** How a sale reaches the customer: where they are, or how they ordered. */
export const SALE_KINDS = ["here", "pickup", "phone", "delivery"] as const;
export type SaleKind = (typeof SALE_KINDS)[number];

/**
 * The customer's name as a bill ends: asked with no way past it, asked and
 * can be skipped, or never.
 */
export const NAME_RULES = ["always", "ask", "never"] as const;
export type NameRule = (typeof NAME_RULES)[number];

/** The discounts offered on a whole bill, in percent. */
export const DISCOUNTS = [5, 10, 15, 20] as const;

export const REFUND_REASONS = [
  "returned",
  "mistake",
  "complaint",
  "other",
] as const;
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
  /** The VAT inside it as it was paid, where that was kept. */
  vatPercent?: number;
  /** What came together to the total, in the order it was taken. */
  payments: readonly Payment[];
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

/** The country's VAT on a day (YYYY-MM-DD), in percent (private.register_vat). */
export const vatPercentOn = (day: string): number =>
  day < "2025-01-01" ? 17 : 18;

/** What goes back to the customer; null while what was handed is short. */
export const changeAgorot = (
  totalAgorot: number,
  receivedAgorot: number,
): number | null =>
  receivedAgorot < totalAgorot ? null : receivedAgorot - totalAgorot;

/** The coins and notes in use, in agorot, smallest first. */
export const COINS = [10, 50, 100, 200, 500, 1_000] as const;
export const NOTES = [2_000, 5_000, 10_000, 20_000] as const;

/** What was handed over, from how many of each coin and note. */
export const cashAgorot = (counts: Readonly<Record<number, number>>): number =>
  Object.entries(counts).reduce(
    (sum, [piece, count]) => sum + Number(piece) * count,
    0,
  );

/** What is still to pay after the payments taken. */
export const leftAgorot = (
  totalAgorot: number,
  payments: readonly Payment[],
): number =>
  payments.reduce((left, one) => left - one.amountAgorot, totalAgorot);

/**
 * The next person's share of what is left between so many. The last one
 * pays what is left, so shares that don't divide evenly still add up.
 */
export const shareAgorot = (left: number, people: number): number =>
  people <= 1 ? left : Math.round(left / people);

/** What some of a bill's items come to, after its discount: how many of each. */
export const itemsAgorot = (
  lines: readonly BillLine[],
  percent: number,
  units: Readonly<Record<string, number>>,
): number =>
  toPayAgorot(
    lines.map((line) => ({ ...line, quantity: units[line.id] ?? 0 })),
    percent,
  );

/**
 * A payment added toward a total. The same key twice, nothing to pay, more
 * than is left, or cash short of its amount changes nothing.
 */
export function addPayment(
  payments: readonly Payment[],
  totalAgorot: number,
  payment: Payment,
): readonly Payment[] {
  if (
    payments.some((one) => one.key === payment.key) ||
    payment.amountAgorot <= 0 ||
    payment.amountAgorot > leftAgorot(totalAgorot, payments) ||
    payment.receivedAgorot < payment.amountAgorot
  ) {
    return payments;
  }
  return [...payments, payment];
}

/** What went back to the customer in change, over all of a sale's payments. */
export const givenBack = (payments: readonly Payment[]): number =>
  payments.reduce((sum, one) => sum + one.receivedAgorot - one.amountAgorot, 0);

/** How a sale was paid: its one method, or "split" when there were more. */
export const paidBy = (
  sale: Pick<Sale, "payments">,
): RecordedMethod | "split" =>
  sale.payments.every((one) => one.method === sale.payments[0]?.method)
    ? (sale.payments[0]?.method ?? "split")
    : "split";

/** The same line added again counts up; anything else is a line of its own. */
export function addLine(
  lines: readonly BillLine[],
  line: BillLine,
): BillLine[] {
  const same = lines.find(
    (one) =>
      one.item === line.item &&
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
 * A paid bill written on the day, newest first. A key already there changes
 * nothing, so a second press, or a retry after the connection fell, never
 * charges twice. Nor is an empty bill written, or one whose payments don't
 * come to exactly its total.
 */
export function recordSale(
  sales: readonly Sale[],
  paid: Pick<Sale, "key" | "title" | "kind" | "at" | "lines" | "payments"> & {
    customer?: string | null;
    discountPercent?: number;
  },
): readonly Sale[] {
  if (sales.some((sale) => sale.key === paid.key)) return sales;
  const discountPercent = paid.discountPercent ?? 0;
  const totalAgorot = toPayAgorot(paid.lines, discountPercent);
  const payments = paid.payments.reduce<readonly Payment[]>(
    (taken, one) => addPayment(taken, totalAgorot, one),
    [],
  );
  if (totalAgorot <= 0 || leftAgorot(totalAgorot, payments) !== 0) return sales;
  const number = sales.reduce((most, sale) => Math.max(most, sale.number), 0);
  return [
    {
      key: paid.key,
      number: number + 1,
      title: paid.title,
      kind: paid.kind,
      customer: paid.customer ?? null,
      at: paid.at,
      lines: paid.lines,
      discountPercent,
      totalAgorot,
      payments,
      refund: null,
    },
    ...sales,
  ];
}

/** The same for a bill paid all at once, by one method. */
export function recordWhole(
  sales: readonly Sale[],
  {
    method,
    receivedAgorot,
    ...paid
  }: Omit<Parameters<typeof recordSale>[1], "payments"> & {
    method: PaymentMethod;
    receivedAgorot?: number;
  },
): readonly Sale[] {
  const amountAgorot = toPayAgorot(paid.lines, paid.discountPercent ?? 0);
  return recordSale(sales, {
    ...paid,
    payments: [
      {
        key: paid.key,
        method,
        amountAgorot,
        receivedAgorot:
          method === "cash" ? (receivedAgorot ?? amountAgorot) : amountAgorot,
      },
    ],
  });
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

/** What came in by each way to pay; a way nothing came by is left out. */
export type ByMethod = Partial<Record<RecordedMethod, number>>;

export const methodsAgorot = (byMethod: ByMethod): number =>
  RECORDED_METHODS.reduce((sum, method) => sum + (byMethod[method] ?? 0), 0);

export type DaySums = {
  /** Taken less what was given back, by how it was paid and together. */
  byMethod: ByMethod;
  net: number;
  refunded: number;
  /** Sales still standing. */
  count: number;
  opening: number;
  /** What the drawer should hold: what it opened with, and the day's cash. */
  drawer: number;
};

export function daySums(
  sales: readonly Sale[],
  openingAgorot: number,
): DaySums {
  const kept = sales.filter((sale) => !sale.refund);
  const byMethod: ByMethod = {};
  for (const one of kept.flatMap((sale) => sale.payments)) {
    byMethod[one.method] = (byMethod[one.method] ?? 0) + one.amountAgorot;
  }
  return {
    byMethod,
    net: methodsAgorot(byMethod),
    refunded: sales
      .filter((sale) => sale.refund)
      .reduce((sum, sale) => sum + sale.totalAgorot, 0),
    count: kept.length,
    opening: openingAgorot,
    drawer: openingAgorot + (byMethod.cash ?? 0),
  };
}
