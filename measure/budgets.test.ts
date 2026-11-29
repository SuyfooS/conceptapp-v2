import { describe, expect, it } from "vitest";
import { ALL_BANDS, bandFor, bandOf, METRICS, worse } from "./budgets";
import { WORDS } from "./words";

describe("the bands", () => {
  it("each says why, in Hebrew and in English, and is fine below broken", () => {
    expect(ALL_BANDS.length).toBeGreaterThanOrEqual(11);
    for (const band of ALL_BANDS) {
      expect(band.reason.he.length, band.reason.en).toBeGreaterThan(20);
      expect(band.reason.en.length, band.reason.he).toBeGreaterThan(20);
      expect(band.reason.he).toMatch(/[א-ת]/);
      expect(band.reason.he).not.toContain("!");
      expect(band.fine).toBeLessThan(band.broken);
    }
  });

  it("every number has its name in the report's words", () => {
    for (const key of Object.keys(METRICS)) {
      expect(WORDS.he.metrics, key).toHaveProperty(key);
    }
  });

  it("reads each number against the plan's band, from the right samples", () => {
    expect(bandFor("serverEnd", "pay.this", "phone", "warm")).toMatchObject({
      fine: 1_500,
      broken: 4_000,
    });
    expect(bandFor("serverEnd", "home", "desktop", "warm")).toMatchObject({
      fine: 800,
      broken: 2_000,
    });
    // Under slow 4G the transfer is in the server's numbers.
    expect(bandFor("serverEnd", "pay.this", "phone", "throttled")).toBeNull();
    expect(bandFor("ready", "pay.this", "phone", "throttled")).toMatchObject({
      fine: 3_000,
      broken: 6_000,
    });
    expect(bandFor("ready", "pay.this", "phone", "warm")).toBeNull();
    expect(bandFor("ready", "pay.this", "tablet", "warm")).toMatchObject({
      fine: 1_500,
      broken: 3_000,
    });
    expect(bandFor("requests", "pay.this", "desktop", "warm")).toMatchObject({
      fine: 25,
      broken: 60,
    });
    expect(bandFor("rows", "pay.last", "desktop", "warm")).toMatchObject({
      fine: 5_000,
      broken: 30_000,
    });
    expect(bandFor("dataBrotli", "pay.this", "phone", "warm")).toMatchObject({
      fine: 150 * 1024,
      broken: 400 * 1024,
    });
    expect(bandFor("domNodes", "pay.this", "phone", "warm")).toMatchObject({
      firstGuess: true,
    });
    // Reported, never judged.
    expect(bandFor("auth", "pay.this", "desktop", "warm")).toBeNull();
    expect(bandFor("messagesBrotli", "pay.this", "desktop", "warm")).toBeNull();
    expect(bandFor("hiddenNodes", "pay.this", "desktop", "warm")).toBeNull();
  });

  it("says תקין up to fine, שבור past broken, איטי between", () => {
    const b = {
      fine: 25,
      broken: 60,
      firstGuess: false,
      reason: { he: "", en: "" },
    };
    expect(bandOf(25, b)).toBe("ok");
    expect(bandOf(26, b)).toBe("slow");
    expect(bandOf(60, b)).toBe("slow");
    expect(bandOf(61, b)).toBe("broken");
    expect(worse("ok", "slow")).toBe("slow");
    expect(worse("broken", "slow")).toBe("broken");
    expect(worse("ok", "ok")).toBe("ok");
  });
});
