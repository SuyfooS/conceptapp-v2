import { describe, expect, it } from "vitest";
import { paymentInput, saleInput } from "./register-records";

const KEY = "a1700000-0000-4000-8000-000000000001";
const line = { item: KEY, quantity: 1, unitAgorot: 1200 };

describe("a sale as a device saves it", () => {
  it("fills what was left out, and an empty name is none", () => {
    expect(
      saleInput.parse({ kind: "here", customer: "  ", lines: [line] }),
    ).toEqual({
      kind: "here",
      customer: null,
      note: null,
      guests: 1,
      discount: 0,
      lines: [{ ...line, choices: [] }],
    });
  });

  it("takes a line kept, one of the menu's or one typed, never a mix", () => {
    const takes = (one: unknown) =>
      saleInput.safeParse({ kind: "here", lines: [one] }).success;
    expect(takes({ line: KEY, quantity: 2 })).toBe(true);
    expect(takes({ name: "Gift", quantity: 1, unitAgorot: 500 })).toBe(true);
    expect(takes({ line: KEY, quantity: 2, unitAgorot: 1 })).toBe(false);
    expect(takes({ ...line, name: "Gift" })).toBe(false);
    expect(takes({ ...line, quantity: 0 })).toBe(false);
    expect(takes({ ...line, unitAgorot: 12.5 })).toBe(false);
  });

  it("refuses a total, a discount not offered, two lines of text and no lines", () => {
    const base = { kind: "here", lines: [line] };
    for (const wrong of [
      { total: 1200 },
      { discount: 7 },
      { note: "one\ntwo" },
      { lines: [] },
    ]) {
      expect(saleInput.safeParse({ ...base, ...wrong }).success).toBe(false);
    }
  });
});

describe("a payment as a device takes it", () => {
  const paid = (method: string, amountAgorot: number, receivedAgorot: number) =>
    paymentInput.safeParse({
      key: KEY,
      totalAgorot: 5700,
      leftAgorot: 5700,
      method,
      amountAgorot,
      receivedAgorot,
    }).success;

  it("lets cash be more than its amount, and nothing be less", () => {
    expect(paid("cash", 5700, 10000)).toBe(true);
    expect(paid("cash", 5700, 5000)).toBe(false);
    expect(paid("card", 5700, 5700)).toBe(true);
    expect(paid("card", 5700, 10000)).toBe(false);
    expect(paid("meal", -100, 100)).toBe(false);
  });
});
