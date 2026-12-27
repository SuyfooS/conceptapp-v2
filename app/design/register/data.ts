import { addDays, weekdayOf } from "@domain/availability";
import {
  addLine,
  type BillLine,
  daySums,
  recordWhole,
  refundSale,
  type Sale,
  type SaleKind,
} from "@domain/register";
import { type DayReport, dayReport } from "@domain/register-report";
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

/** The demo's day, and the first one it has sales for. */
export const DEMO_DAY = "2026-11-19";
const FIRST_DAY = "2026-10-01";

/** An order waiting to be paid: from the floor, or saved at the register. */
export type OpenBill = {
  id: string;
  kind: SaleKind;
  title: string;
  /** Who or where it is for. */
  customer: string | null;
  at: number;
  lines: readonly BillLine[];
  discountPercent: number;
  /** How many sit together, to split between; and a word for whoever makes it. */
  guests: number;
  note: string;
  /** How many are not served yet. */
  pending: number;
};

function floorBills(): OpenBill[] {
  return demoOrders().map((order) => {
    const takeaway = demoTakeaways.find((one) => one.id === order.placeId);
    const tickets = order.rounds.flatMap((round) => round.tickets);
    return {
      id: order.id,
      kind: takeaway ? "pickup" : "here",
      title: takeaway
        ? `איסוף ${takeaway.name}`
        : `שולחן ${order.placeId.replace("table-", "")}`,
      customer: takeaway?.label ?? null,
      at: order.openedAt,
      discountPercent: 0,
      guests: 2,
      note: "",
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
      title: "משלוח 2",
      customer: "רחוב הגפן 5",
      at: DEMO_START - 24 * 60_000,
      discountPercent: 0,
      guests: 2,
      note: "",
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
  const earlier: Parameters<typeof recordWhole>[1][] = [
    {
      key: "demo-1",
      title: "שולחן 5",
      kind: "here",
      at: ago(130),
      method: "card",
      lines: [item("burger", 2, ["מדיום"]), item("lemonade", 2)],
    },
    {
      key: "demo-2",
      title: "משלוח 1",
      kind: "delivery",
      customer: "רחוב האורן 12",
      at: ago(96),
      method: "cash",
      receivedAgorot: 5000,
      lines: [item("coffee", 2, ["רגיל"])],
    },
    {
      key: "demo-3",
      title: "איסוף 3",
      kind: "pickup",
      at: ago(71),
      method: "card",
      lines: [item("salad"), item("water")],
    },
    {
      key: "demo-4",
      title: "שולחן 3",
      kind: "here",
      at: ago(38),
      method: "cash",
      receivedAgorot: 20_000,
      lines: [item("fish"), item("pasta"), item("beer", 2, ["שליש"])],
    },
  ];
  const sales = earlier.reduce<readonly Sale[]>(recordWhole, []);
  return refundSale(sales, "demo-3", { reason: "mistake", at: ago(64) });
}

/** What the drawer should hold now. */
export const demoDrawer = (sales: readonly Sale[]) =>
  daySums(sales, OPENING_AGOROT).drawer;

/** The drawer as counted, ten shekels short of that. */
export const demoCounted = (sales: readonly Sale[]) => demoDrawer(sales) - 1000;

const HOUR = 3_600_000;
const WORDS: Record<SaleKind, string> = {
  here: "שולחן",
  pickup: "איסוף",
  phone: "טלפון",
  delivery: "משלוח",
};
const BASKETS = [
  () => [item("burger"), item("lemonade")],
  () => [item("coffee", 2, ["רגיל"]), item("cake")],
  () => [item("pasta", 2), item("focaccia"), item("water", 2)],
  () => [item("salad"), item("lemonade")],
  () => [item("fish"), item("beer", 1, ["שליש"])],
];

/**
 * What an earlier day sold, the same on every visit: made from the date, so
 * a day's list and its line in a report always agree. Closed on Saturdays.
 */
export function demoSalesOf(day: string): readonly Sale[] {
  if (day === DEMO_DAY) return demoSales();
  const weekday = weekdayOf(day);
  if (day > DEMO_DAY || day < FIRST_DAY || weekday === 6) return [];
  const seed = Number(day.slice(5, 7)) * 31 + Number(day.slice(8));
  const daysAgo = (Date.parse(DEMO_DAY) - Date.parse(day)) / (24 * HOUR);
  const count = 6 + ((seed * 7) % 5) + (weekday >= 4 ? 3 : 0);
  const kinds: SaleKind[] = ["here", "here", "delivery", "pickup", "phone"];
  const sales = Array.from({ length: count }, (_, index) => {
    const kind = kinds[(seed + index * 3) % kinds.length] ?? "here";
    const lines = BASKETS[(seed + index * 2) % BASKETS.length]?.() ?? [];
    return {
      key: `${day}-${index}`,
      title: `${WORDS[kind]} ${1 + ((seed + index) % 9)}`,
      kind,
      // From noon on, about forty minutes apart.
      at:
        DEMO_START -
        daysAgo * 24 * HOUR -
        8 * HOUR +
        index * 38 * 60_000 +
        ((seed * index) % 17) * 60_000,
      method:
        (["cash", "card", "card", "meal"] as const)[(seed + index) % 4] ??
        "card",
      lines,
    };
  }).reduce<readonly Sale[]>(recordWhole, []);
  const wrong = seed % 4 === 0 ? sales[2] : undefined;
  return wrong
    ? refundSale(sales, wrong.key, { reason: "returned", at: wrong.at + HOUR })
    : sales;
}

/** Every day before today that sold anything, as the reports read it. */
export function demoDays(): DayReport[] {
  const days: DayReport[] = [];
  for (let day = FIRST_DAY; day < DEMO_DAY; day = addDays(day, 1)) {
    const sales = demoSalesOf(day);
    if (sales.length === 0) continue;
    const off = Number(day.slice(8)) % 6;
    days.push(dayReport(day, sales, off === 1 ? -500 : off === 4 ? 1000 : 0));
  }
  return days;
}
