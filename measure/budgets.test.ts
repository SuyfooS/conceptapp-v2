import { describe, expect, it } from "vitest";
import {
  ALL_BANDS,
  bandFor,
  bandOf,
  DERIVED,
  type From,
  METRICS,
  type MetricKey,
  worse,
} from "./budgets";
import type { Width } from "./result";
import { WORDS } from "./words";

const KB = 1024;
const MB = 1024 * 1024;

type Expected = { fine: number; broken: number; firstGuess: boolean } | null;
const b = (fine: number, broken: number, firstGuess = false): Expected => ({
  fine,
  broken,
  firstGuess,
});

/**
 * docs/measure.md's table, "מה נמדד בכל טעינה", copied here by hand, as each
 * number is read at each width and from each kind of sample: null where it
 * is only reported. The docs aren't read: a change to budgets.ts turns this
 * red, a change to the docs' table alone doesn't, so a change to either is
 * made to both.
 */
function docsBand(
  metric: MetricKey,
  screen: string,
  width: Width,
  from: From,
): Expected {
  const pay = screen.startsWith("pay.");
  if (metric === "ready") {
    if (width === "phone") return from === "throttled" ? b(3_000, 6_000) : null;
    return from === "warm" ? b(1_500, 3_000) : null;
  }
  // Part 2a's: where people press and wait, the phone at 4×.
  if (metric === "interaction") {
    return width === "phone" && from === "throttled" ? b(200, 500) : null;
  }
  if (metric === "longTasks") {
    return width === "phone" && from === "throttled" ? b(500, 2_000) : null;
  }
  if (metric === "heap") {
    return from === (width === "phone" ? "throttled" : "warm")
      ? b(60 * MB, 150 * MB, true)
      : null;
  }
  if (from !== "warm") return null;
  switch (metric) {
    case "serverEnd":
      return pay ? b(1_500, 4_000) : b(800, 2_000);
    case "requests":
      return b(25, 60);
    case "waves":
      return b(4, 10);
    case "rows":
      return b(5_000, 30_000);
    case "slowest":
      return b(300, 2_000);
    case "dataBrotli":
      return b(150 * KB, 400 * KB);
    case "documentDecoded":
      return b(1 * MB, 3 * MB, true);
    case "domNodes":
      return b(6_000, 15_000, true);
    case "navigationRsc":
      return b(100 * KB, 300 * KB);
    // Reported beside them, with no band.
    case "lcp":
    case "cls":
    case "interactionShown":
    case "interactionRequests":
    case "cdpNodes":
    case "scriptMs":
    case "layoutMs":
    case "styleMs":
    case "serverShell":
    case "afterMount":
    case "auth":
    case "documentSent":
    case "messagesBrotli":
    case "jsSent":
    case "hiddenNodes":
      return null;
  }
}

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
    for (const key of [...Object.keys(METRICS), ...Object.keys(DERIVED)]) {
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
    // Part 2a's: the press on the phone at 4×, never on the desktop or at 6×.
    expect(bandFor("interaction", "build", "phone", "throttled")).toMatchObject(
      {
        fine: 200,
        broken: 500,
      },
    );
    expect(bandFor("interaction", "build", "desktop", "warm")).toBeNull();
    expect(bandFor("interaction", "build", "phone", "throttled6")).toBeNull();
    expect(bandFor("ready", "home.worker", "phone", "throttled6")).toBeNull();
    expect(bandFor("lcp", "build", "desktop", "warm")).toBeNull();
  });

  it("holds every band to docs/measure.md's table as copied here, at every width and from every sample", () => {
    let judged = 0;
    for (const metric of Object.keys(METRICS) as MetricKey[]) {
      for (const screen of ["pay.this", "pay.last", "home"]) {
        for (const width of ["phone", "tablet", "desktop"] as const) {
          for (const from of ["warm", "throttled", "throttled6"] as const) {
            const band = bandFor(metric, screen, width, from);
            const where = `${metric} ${screen} ${width} ${from}`;
            const expected = docsBand(metric, screen, width, from);
            if (expected === null) {
              expect(band, where).toBeNull();
            } else {
              judged += 1;
              expect(band, where).toMatchObject(expected);
            }
          }
        }
      }
    }
    // On three screens: nine numbers judged warm at three widths; ready
    // warm on the tablet and the desktop, and the phone's throttled; the
    // press and the long tasks on the throttled phone; the heap at every
    // width, the phone's throttled. Nothing judged at 6×.
    expect(judged).toBe(3 * (9 * 3 + 3 + 1 + 1 + 3));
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
