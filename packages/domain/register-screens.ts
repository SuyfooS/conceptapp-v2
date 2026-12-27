import type { MenuItem } from "./order-taking";
import {
  type BillLine,
  type DaySums,
  methodsAgorot,
  type Payment,
  type Sale,
  type SaleKind,
} from "./register";
import type { DaySumsRecord, SaleInput, SaleRecord } from "./register-records";
import type { DayReport } from "./register-report";

/**
 * The register's screens (R2 of docs/agent/plans/register-plan.md): a bill as
 * it is built on the screen, what a device sends of it, and the database's
 * records as the screens draw them. Pure, so each way is tested.
 */

/** A bill on the screen, new or one saved before. */
export type RegisterDraft = {
  /** The sale's key, made as its bill starts, so a save is written once. */
  key: string;
  /** The revision last read; 0 for one never saved. */
  revision: number;
  kind: SaleKind;
  customer: string | null;
  lines: readonly BillLine[];
  discountPercent: number;
  guests: number;
  note: string;
};

/** What a screen that sells reads of the menu. */
export type CounterItem = Omit<MenuItem, "department" | "route">;
export type CounterMenu = {
  categories: readonly { id: string; name: string }[];
  items: readonly CounterItem[];
};

/**
 * The menu's item as a sheet of choices reads it. Waiter mode refuses an item
 * with no route, since no department would prepare it; a counter hands it over
 * itself, so there its route is the counter.
 */
export const counterItem = (item: CounterItem): MenuItem => ({
  ...item,
  department: null,
  route: "counter",
});

/** A bill as it is saved: a line kept by its id, a new one whole. */
export const saleInputOf = (draft: RegisterDraft): SaleInput => ({
  kind: draft.kind,
  customer: draft.customer,
  note: draft.note || null,
  guests: draft.guests,
  discount: draft.discountPercent as SaleInput["discount"],
  lines: draft.lines.map((line) => {
    const { quantity, unitAgorot } = line;
    if (line.saved) return { line: line.id, quantity };
    return line.item
      ? {
          item: line.item,
          quantity,
          unitAgorot,
          choices: (line.picks ?? []).map(({ group, option }) => ({
            group,
            option,
          })),
        }
      : { name: line.name, quantity, unitAgorot };
  }),
});

const linesOf = (sale: SaleRecord): BillLine[] =>
  sale.lines.map((line) => ({
    id: line.id,
    name: line.name,
    choices: line.choices.map((one) => one.optionName),
    unitAgorot: line.unitAgorot,
    quantity: line.quantity,
    saved: true,
    ...(line.item
      ? {
          item: line.item,
          picks: line.choices.map(({ group, option }) => ({ group, option })),
        }
      : {}),
  }));

/** What stands of a sale's payments: one cancelled never paid for it. */
export const paymentsOf = (sale: SaleRecord): Payment[] =>
  sale.payments
    .filter((one) => !one.cancelled)
    .map((one) => ({
      key: one.id,
      method: one.method,
      amountAgorot: one.amountAgorot,
      receivedAgorot: one.receivedAgorot,
    }));

/** A saved bill, to go on with. */
export const draftOf = (sale: SaleRecord): RegisterDraft => ({
  key: sale.id,
  revision: sale.revision,
  kind: sale.kind,
  customer: sale.customer,
  lines: linesOf(sale),
  discountPercent: sale.discountPercent,
  guests: sale.guests,
  note: sale.note ?? "",
});

/** A paid sale, as its summary draws it; null while it isn't paid. */
export function saleOf(sale: SaleRecord, title: string): Sale | null {
  if (sale.number === null || sale.paidAt === null) return null;
  return {
    key: sale.id,
    number: sale.number,
    title,
    kind: sale.kind,
    customer: sale.customer,
    at: Date.parse(sale.paidAt),
    lines: linesOf(sale),
    discountPercent: sale.discountPercent,
    totalAgorot: sale.totalAgorot,
    vatPercent: sale.vatPercent ?? undefined,
    payments: paymentsOf(sale),
    refund:
      sale.refundedAt && sale.refundReason
        ? { at: Date.parse(sale.refundedAt), reason: sale.refundReason }
        : null,
  };
}

/** A day's sums as a report draws them. */
export const reportOf = (sums: DaySumsRecord): DayReport => ({
  day: sums.day,
  byMethod: sums.byMethod,
  refunded: sums.refunded,
  count: sums.count,
  deliveries: sums.deliveries,
  deliveriesAgorot: sums.deliveriesAgorot,
  gap: sums.gap,
});

/** The same as the day's own sheets draw them; a day no one sold on is empty. */
export const daySumsOf = (
  sums: DaySumsRecord | null,
  openingAgorot: number,
): DaySums =>
  sums
    ? {
        byMethod: sums.byMethod,
        net: methodsAgorot(sums.byMethod),
        refunded: sums.refunded,
        count: sums.count,
        opening: sums.openingAgorot,
        drawer: sums.drawerAgorot,
      }
    : {
        byMethod: {},
        net: 0,
        refunded: 0,
        count: 0,
        opening: openingAgorot,
        drawer: openingAgorot,
      };
