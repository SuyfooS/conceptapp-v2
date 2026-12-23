import {
  addLine,
  type BillLine,
  daySums,
  recordSale,
  refundSale,
  type Sale,
} from "@domain/register";
import {
  DEMO_START,
  demoOrders,
  demoTakeaways,
  orderDemoMenu,
} from "../order-taking/data";
import { lineLive } from "../order-taking/model";

/*
 * The register sample's rows, in memory only: the open orders are waiter
 * mode's own demo orders, so the two read as one evening, and beside them a
 * delivery and what was sold earlier. Names and an address made up.
 */

/** VAT in Israel since January 2025; a real register reads it as a setting. */
export const VAT_PERCENT = 18;

/** What the drawer opened with this morning. */
export const OPENING_AGOROT = 30_000;

export { DEMO_START };

/** An order waiting to be paid, from the floor, for takeaway or delivery. */
export type OpenBill = {
  id: string;
  kind: "table" | "takeaway" | "delivery";
  /** Its number ("4"), after its kind. */
  name: string;
  /** Who or where it is for. */
  label: string | null;
  lines: BillLine[];
  /** How many are not served yet. */
  pending: number;
};

function floorBills(): OpenBill[] {
  return demoOrders().map((order) => {
    const takeaway = demoTakeaways.find((one) => one.id === order.placeId);
    const tickets = order.rounds.flatMap((round) => round.tickets);
    return {
      id: order.id,
      kind: takeaway ? "takeaway" : "table",
      name: takeaway?.name ?? order.placeId.replace("table-", ""),
      label: takeaway?.label ?? null,
      lines: tickets
        .flatMap((ticket) => ticket.lines)
        .filter(lineLive)
        .reduce<BillLine[]>(
          (lines, line) =>
            addLine(lines, {
              id: line.id,
              name: line.name,
              choices: line.choices,
              unitAgorot: line.unit,
              quantity: line.qty,
              free: line.comped !== null,
            }),
          [],
        ),
      pending: tickets
        .filter((ticket) => ticket.state !== "served")
        .flatMap((ticket) => ticket.lines)
        .filter(lineLive)
        .reduce((sum, line) => sum + line.qty, 0),
    };
  });
}

/** An item of the demo's menu as a bill's line, at its plain price. */
function item(id: string, quantity = 1, choices: string[] = []): BillLine {
  const found = orderDemoMenu.items.find((one) => one.id === id);
  return {
    id,
    name: found?.name ?? id,
    choices,
    unitAgorot: found?.price ?? 0,
    quantity,
  };
}

export function demoBills(): OpenBill[] {
  return [
    ...floorBills(),
    {
      id: "delivery-1",
      kind: "delivery",
      name: "1",
      label: "רחוב הגפן 5",
      lines: [item("pasta"), item("focaccia"), item("water", 2)],
      pending: 0,
    },
  ];
}

/** A sale half built, for the screen that opens on one. */
export const demoCart = (): BillLine[] => [
  item("focaccia"),
  item("lemonade", 2),
  item("cake"),
];

const ago = (minutes: number) => DEMO_START - minutes * 60_000;

/** What was sold earlier this evening, newest first, one of them refunded. */
export function demoSales(): readonly Sale[] {
  const earlier: Parameters<typeof recordSale>[1][] = [
    {
      key: "demo-1",
      title: "שולחן 5",
      at: ago(130),
      method: "card",
      lines: [item("burger", 2, ["מדיום"]), item("lemonade", 2)],
    },
    {
      key: "demo-2",
      title: "דלפק",
      at: ago(96),
      method: "cash",
      receivedAgorot: 5000,
      lines: [item("coffee", 2, ["רגיל"])],
    },
    {
      key: "demo-3",
      title: "לקחת 3",
      at: ago(71),
      method: "card",
      lines: [item("salad"), item("water")],
    },
    {
      key: "demo-4",
      title: "שולחן 3",
      at: ago(38),
      method: "cash",
      receivedAgorot: 20_000,
      lines: [item("fish"), item("pasta"), item("beer", 2, ["שליש"])],
    },
  ];
  const sales = earlier.reduce<readonly Sale[]>(recordSale, []);
  return refundSale(sales, "demo-3", { reason: "mistake", at: ago(64) });
}

/** The drawer as counted, ten shekels short of what it should hold. */
export const demoCounted = (sales: readonly Sale[]) =>
  daySums(sales, OPENING_AGOROT).drawer - 1000;
