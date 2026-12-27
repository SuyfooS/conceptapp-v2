import { describe, expect, it } from "vitest";
import { pickState } from "./order-screens";
import type { DaySumsRecord, SaleRecord } from "./register-records";
import { saleInput } from "./register-records";
import {
  type CounterItem,
  counterItem,
  daySumsOf,
  draftOf,
  paymentsOf,
  type RegisterDraft,
  saleInputOf,
  saleOf,
} from "./register-screens";

const id = (n: number) =>
  `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AT = "2026-12-27T10:00:00+00:00";

const item: CounterItem = {
  id: id(1),
  category: id(2),
  name: "Coffee",
  description: null,
  priceAgorot: 1200,
  available: true,
  optionGroups: [
    {
      id: "size",
      name: "Size",
      min: 1,
      max: 1,
      options: [{ id: "large", name: "Large", priceAgorot: 300 }],
    },
  ],
  version: 1,
};

const payment = (n: number, over: Partial<SaleRecord["payments"][number]>) => ({
  id: id(n),
  method: "card" as const,
  amountAgorot: 1500,
  receivedAgorot: 1500,
  at: AT,
  reversed: false,
  cancelled: false,
  ...over,
});

const record = (over: Partial<SaleRecord> = {}): SaleRecord => ({
  id: id(10),
  kind: "pickup",
  revision: 3,
  status: "open",
  customer: "Noa",
  note: null,
  guests: 2,
  discountPercent: 10,
  totalAgorot: 1500,
  leftAgorot: 1500,
  openedAt: AT,
  day: null,
  number: null,
  paidAt: null,
  vatPercent: null,
  vatAgorot: null,
  refundedAt: null,
  refundReason: null,
  lines: [
    {
      id: id(20),
      item: id(1),
      name: "Coffee",
      choices: [
        {
          group: "size",
          groupName: "Size",
          option: "large",
          optionName: "Large",
          priceAgorot: 300,
        },
      ],
      unitAgorot: 1500,
      quantity: 1,
    },
  ],
  payments: [],
  ...over,
});

describe("an item at the counter", () => {
  it("is sold with no department to prepare it, and still not once it sold out", () => {
    expect(pickState(counterItem(item))).not.toBe("noRoute");
    expect(pickState(counterItem({ ...item, available: false }))).toBe(
      "soldOut",
    );
  });
});

describe("a bill as it is saved", () => {
  const draft: RegisterDraft = {
    key: id(10),
    revision: 0,
    kind: "here",
    customer: null,
    discountPercent: 0,
    guests: 1,
    note: "",
    lines: [
      {
        id: id(30),
        item: id(1),
        picks: [{ group: "size", option: "large" }],
        name: "Coffee",
        choices: ["Large"],
        unitAgorot: 1500,
        quantity: 2,
      },
      { id: id(31), name: "Bag", choices: [], unitAgorot: 100, quantity: 1 },
    ],
  };

  it("sends the menu's item with its choices and one typed by its name", () => {
    const sent = saleInputOf(draft);
    expect(sent.lines).toEqual([
      {
        item: id(1),
        quantity: 2,
        unitAgorot: 1500,
        choices: [{ group: "size", option: "large" }],
      },
      { name: "Bag", quantity: 1, unitAgorot: 100 },
    ]);
    expect(sent.note).toBeNull();
    expect(saleInput.safeParse(sent).success).toBe(true);
  });

  it("comes back from a saved sale and names the lines it already has", () => {
    const back = draftOf(record());
    expect(back).toMatchObject({ revision: 3, guests: 2, note: "" });
    expect(saleInputOf(back).lines).toEqual([{ line: id(20), quantity: 1 }]);
  });
});

describe("a sale read back", () => {
  const paid = record({
    status: "paid",
    number: 4,
    paidAt: AT,
    leftAgorot: 0,
    vatPercent: 18,
    refundedAt: AT,
    refundReason: "mistake",
    payments: [
      payment(40, { reversed: true, cancelled: true }),
      payment(41, { reversed: true, method: "cash", receivedAgorot: 2000 }),
    ],
  });

  it("lists what really paid for it: one cancelled is out, one given back stays", () => {
    expect(paymentsOf(paid).map((one) => one.key)).toEqual([id(41)]);
  });

  it("is a summary only once it is paid", () => {
    expect(saleOf(record(), "")).toBeNull();
    expect(saleOf(paid, "Sale 4")).toMatchObject({
      number: 4,
      vatPercent: 18,
      refund: { at: Date.parse(AT), reason: "mistake" },
    });
  });
});

describe("the day's sums", () => {
  it("start from the opening cash before anything is sold", () => {
    expect(daySumsOf(null, 30_000)).toMatchObject({
      net: 0,
      opening: 30_000,
      drawer: 30_000,
    });
  });

  it("add every way to pay into the total", () => {
    const sums: DaySumsRecord = {
      day: "2026-12-27",
      byMethod: { cash: 1000, card: 2000, app: 500 },
      refunded: 0,
      count: 3,
      deliveries: 0,
      deliveriesAgorot: 0,
      openingAgorot: 200,
      drawerAgorot: 1200,
      closedAt: null,
      countedAgorot: null,
      gap: null,
    };
    expect(daySumsOf(sums, 0)).toMatchObject({ net: 3500, drawer: 1200 });
  });
});
