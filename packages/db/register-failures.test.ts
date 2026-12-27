import { afterEach, describe, expect, it, vi } from "vitest";
import { refusedItem, registerFailureOf } from "./register-failures";

const refusal = (code: string, hint?: string, details?: string) => ({
  code,
  hint,
  details,
  message: "no",
});

describe("why the register refused", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads the hint first, then the code", () => {
    const of = (code: string, hint?: string) =>
      registerFailureOf(refusal(code, hint), "a write");
    expect(of("22023", "customer")).toBe("customer");
    expect(of("22023", "price")).toBe("price");
    expect(of("22023")).toBe("invalid");
    expect(of("42501", "off")).toBe("off");
    expect(of("42501")).toBe("noAccess");
    expect(of("55000", "day_closed")).toBe("dayClosed");
    expect(of("55000", "not_paid")).toBe("notPaid");
    expect(of("23505")).toBe("key");
    expect(of("P0002")).toBe("gone");
    expect(of("54000")).toBe("tooMany");
    expect(of("PGRST202")).toBe("notYet");
  });

  it("logs what it doesn't know, by the write's name", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(registerFailureOf(refusal("XX000"), "taking a payment")).toBe(
      "failed",
    );
    expect(log).toHaveBeenCalledWith("taking a payment failed", "no");
  });

  it("names the item a save was refused for, and nothing else", () => {
    const item = "a1600000-0000-4000-c000-000000000001";
    expect(refusedItem(refusal("22023", "price", item))).toBe(item);
    expect(refusedItem(refusal("22023", "price", "soup"))).toBeNull();
    expect(refusedItem(refusal("23505", "key", item))).toBeNull();
  });
});
