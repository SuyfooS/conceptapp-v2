import { describe, expect, it } from "vitest";
import {
  addLine,
  addPayment,
  type BillLine,
  billAgorot,
  billCount,
  cashAgorot,
  changeAgorot,
  daySums,
  discountAgorot,
  givenBack,
  itemsAgorot,
  leftAgorot,
  type Payment,
  paidBy,
  recordSale,
  recordWhole,
  refundSale,
  type Sale,
  shareAgorot,
  toPayAgorot,
  vatInside,
} from "./register";

const line = (over: Partial<BillLine> = {}): BillLine => ({
  id: "a",
  name: "Shirt",
  choices: [],
  unitAgorot: 6200,
  quantity: 1,
  ...over,
});

const pay = (
  sales: readonly Sale[],
  key: string,
  over: Partial<Parameters<typeof recordWhole>[1]> = {},
) =>
  recordWhole(sales, {
    key,
    title: "Counter",
    kind: "here",
    at: 1,
    lines: [line()],
    method: "card",
    ...over,
  });

describe("a bill", () => {
  it("adds its lines, with what is on the house at no charge", () => {
    const lines = [line({ quantity: 2 }), line({ id: "b", free: true })];
    expect(billAgorot(lines)).toBe(12_400);
    expect(billCount(lines)).toBe(3);
  });

  it("counts the same line up, and keeps other choices apart", () => {
    const once = addLine([], line());
    expect(addLine(once, line({ id: "b" }))).toEqual([line({ quantity: 2 })]);
    expect(addLine(once, line({ id: "b", choices: ["L"] }))).toHaveLength(2);
    expect(addLine(once, line({ id: "b", free: true }))).toHaveLength(2);
  });

  it("finds the VAT inside the total, in whole agorot", () => {
    expect(vatInside(11_800, 18)).toBe(1800);
    expect(vatInside(9400, 18)).toBe(1434);
    expect(vatInside(9400, 0)).toBe(0);
  });
});

describe("cash", () => {
  it("gives the change, and none while it is short", () => {
    expect(changeAgorot(9400, 10_000)).toBe(600);
    expect(changeAgorot(9400, 9400)).toBe(0);
    expect(changeAgorot(9400, 9399)).toBeNull();
  });

  it("adds up coins and notes", () => {
    expect(cashAgorot({ 10: 3, 1000: 2, 20000: 1, 500: 0 })).toBe(22_030);
  });
});

describe("a payment", () => {
  it("is written once for its key, whatever is pressed again", () => {
    const first = pay([], "k1");
    expect(first).toHaveLength(1);
    expect(pay(first, "k1", { method: "cash" })).toBe(first);
    expect(pay(first, "k2")[0]?.number).toBe(2);
  });

  it("is refused for nothing to pay, or cash that is short", () => {
    expect(pay([], "k", { lines: [] })).toEqual([]);
    expect(pay([], "k", { method: "cash", receivedAgorot: 6000 })).toEqual([]);
  });

  it("takes the total from the lines, never from what was handed", () => {
    const [sale] = pay([], "k", { method: "cash", receivedAgorot: 10_000 });
    expect(sale?.totalAgorot).toBe(6200);
    expect(sale?.payments).toEqual([
      { key: "k", method: "cash", amountAgorot: 6200, receivedAgorot: 10_000 },
    ]);
    expect(givenBack(sale?.payments ?? [])).toBe(3800);
  });
});

describe("a bill split", () => {
  const part = (over: Partial<Payment> = {}): Payment => ({
    key: "p",
    method: "card",
    amountAgorot: 2000,
    receivedAgorot: 2000,
    ...over,
  });

  it("shares what is left, the last one paying the rest", () => {
    const shares: number[] = [];
    let left = 10_000;
    for (let people = 3; people > 0; people -= 1) {
      const share = shareAgorot(left, people);
      shares.push(share);
      left -= share;
    }
    expect(shares).toEqual([3333, 3334, 3333]);
    expect(left).toBe(0);
  });

  it("counts some of the items, after the discount", () => {
    const lines = [line({ quantity: 3 }), line({ id: "b", unitAgorot: 1000 })];
    expect(itemsAgorot(lines, 0, { a: 2 })).toBe(12_400);
    expect(itemsAgorot(lines, 10, { a: 1, b: 1 })).toBe(6480);
    expect(itemsAgorot(lines, 10, {})).toBe(0);
  });

  it("takes no payment twice, past what is left, or short in cash", () => {
    const one = addPayment([], 6200, part());
    expect(leftAgorot(6200, one)).toBe(4200);
    expect(addPayment(one, 6200, part())).toBe(one);
    const next = part({ key: "q", amountAgorot: 4300, receivedAgorot: 4300 });
    expect(addPayment(one, 6200, next)).toBe(one);
    const short = part({ key: "q", method: "cash", receivedAgorot: 1000 });
    expect(addPayment(one, 6200, short)).toBe(one);
  });

  it("is written only when it is all paid, and counts by method", () => {
    const sale = {
      key: "s",
      title: "Counter",
      kind: "here" as const,
      at: 1,
      lines: [line()],
    };
    const half = [part({ amountAgorot: 3100, receivedAgorot: 3100 })];
    expect(recordSale([], { ...sale, payments: half })).toEqual([]);
    const both = [
      ...half,
      part({
        key: "q",
        method: "cash",
        amountAgorot: 3100,
        receivedAgorot: 5000,
      }),
    ];
    const sales = recordSale([], { ...sale, payments: both });
    expect(daySums(sales, 0)).toMatchObject({
      byMethod: { card: 3100, cash: 3100 },
    });
    expect(sales.map(paidBy)).toEqual(["split"]);
    expect(pay([], "a").map(paidBy)).toEqual(["card"]);
  });
});

describe("a discount", () => {
  it("is rounded once, on the whole bill, and is what gets charged", () => {
    const lines = [line({ unitAgorot: 3333 }), line({ id: "b" })];
    expect(discountAgorot(lines, 15)).toBe(1430);
    expect(toPayAgorot(lines, 15)).toBe(8103);
    expect(toPayAgorot(lines, 0)).toBe(9533);
    const [sale] = pay([], "k", { lines, discountPercent: 15 });
    expect(sale).toMatchObject({ totalAgorot: 8103, discountPercent: 15 });
  });

  it("lowers what cash must cover", () => {
    const cash = { method: "cash", receivedAgorot: 5600 } as const;
    expect(pay([], "k", cash)).toEqual([]);
    expect(pay([], "k", { ...cash, discountPercent: 10 })).toHaveLength(1);
  });
});

describe("the day", () => {
  it("adds by method, and takes a refund off its own method and the drawer", () => {
    const sales = pay(pay(pay([], "a", { method: "cash" }), "b"), "c", {
      method: "cash",
    });
    expect(daySums(sales, 30_000)).toEqual({
      byMethod: { cash: 12_400, card: 6200 },
      net: 18_600,
      refunded: 0,
      count: 3,
      opening: 30_000,
      drawer: 42_400,
    });
    const back = refundSale(sales, "a", { reason: "mistake", at: 2 });
    expect(daySums(back, 30_000)).toEqual({
      byMethod: { cash: 6200, card: 6200 },
      net: 12_400,
      refunded: 6200,
      count: 2,
      opening: 30_000,
      drawer: 36_200,
    });
  });

  it("refunds a sale once, keeping the first reason", () => {
    const once = refundSale(pay([], "a"), "a", { reason: "mistake", at: 2 });
    const again = refundSale(once, "a", { reason: "returned", at: 3 });
    expect(again[0]?.refund).toEqual({ reason: "mistake", at: 2 });
  });
});
