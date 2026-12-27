import { describe, expect, it } from "vitest";
import he from "../../messages/he.json" with { type: "json" };
import {
  REGISTER_SAID,
  type RegisterQuestion,
  readRegisterQuestion,
  registerReadHref,
  registerSaid,
  registerWriteBody,
} from "./register-sync";

const BUSINESS = "10000000-0000-4000-b000-000000000001";
const USER = "00000000-0000-4000-a000-000000000002";
const KEY = "30000000-0000-4000-a000-000000000001";

describe("a question's address", () => {
  const asked: RegisterQuestion[] = [
    { ask: "day" },
    { ask: "day", day: "2026-12-26" },
    { ask: "sale", sale: KEY },
    { ask: "report", from: "2026-12-01", to: "2026-12-27" },
    { ask: "menu", version: 7 },
  ];
  it.each(asked)("reads back as it was asked: $ask", (one) => {
    const url = new URL(
      registerReadHref(BUSINESS, USER, one),
      "http://localhost",
    );
    expect(readRegisterQuestion(url.searchParams)).toEqual({
      business: BUSINESS,
      user: USER,
      asked: one,
    });
  });
  it.each([
    "ask=day",
    `business=${BUSINESS}&ask=day`,
    "business=x&ask=day",
    `business=${BUSINESS}&user=${USER}`,
    `business=${BUSINESS}&user=${USER}&ask=day&day=yesterday`,
    `business=${BUSINESS}&user=${USER}&ask=sale&sale=1`,
    `business=${BUSINESS}&user=${USER}&ask=menu&version=-1`,
  ])("is refused when it isn't one: %s", (query) => {
    expect(readRegisterQuestion(new URLSearchParams(query))).toBeNull();
  });
});

describe("a write", () => {
  const payment = {
    key: KEY,
    totalAgorot: 1000,
    leftAgorot: 1000,
    method: "cash",
    amountAgorot: 1000,
    receivedAgorot: 2000,
  };
  const pay = (over: object) => ({
    business: BUSINESS,
    user: USER,
    write: {
      do: "pay",
      key: KEY,
      bill: null,
      payment: { ...payment, ...over },
    },
  });
  it("takes cash with its change", () => {
    expect(registerWriteBody.safeParse(pay({})).success).toBe(true);
  });
  it("refuses a card over its amount, cash under it, more than is left, and an unknown field", () => {
    expect(registerWriteBody.safeParse(pay({ method: "card" })).success).toBe(
      false,
    );
    expect(
      registerWriteBody.safeParse(pay({ receivedAgorot: 1 })).success,
    ).toBe(false);
    expect(registerWriteBody.safeParse(pay({ leftAgorot: 999 })).success).toBe(
      false,
    );
    expect(registerWriteBody.safeParse(pay({ card: "4580" })).success).toBe(
      false,
    );
  });
});

describe("what a refusal says", () => {
  it("has words for each, and says it wasn't recorded for one it doesn't know", () => {
    expect(Object.keys(he.app.register.failures).sort()).toEqual(
      expect.arrayContaining([...REGISTER_SAID].sort()),
    );
    expect(registerSaid("price")).toBe("menu");
    expect(registerSaid("something new")).toBe("failed");
  });
});
