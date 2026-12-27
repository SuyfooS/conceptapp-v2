import { describe, expect, it } from "vitest";
import { recordWhole } from "./register";
import {
  dayNet,
  dayReport,
  daysIn,
  monthWeeks,
  moveMonth,
  pickDay,
  presetRange,
  reportSums,
} from "./register-report";

// A Thursday.
const TODAY = "2026-11-19";

describe("a report's days", () => {
  it("reads each preset, never past today", () => {
    expect(presetRange("today", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(presetRange("yesterday", "2026-11-01").from).toBe("2026-10-31");
    expect(presetRange("thisWeek", TODAY)).toEqual({
      from: "2026-11-15",
      to: TODAY,
    });
    expect(presetRange("lastWeek", TODAY)).toEqual({
      from: "2026-11-08",
      to: "2026-11-14",
    });
    expect(presetRange("thisMonth", TODAY).from).toBe("2026-11-01");
    expect(presetRange("lastMonth", "2027-01-05")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("picks one day, then the end, then starts again", () => {
    const one = pickDay({ from: TODAY, to: TODAY }, "2026-11-03");
    expect(one).toEqual({ from: "2026-11-03", to: "2026-11-03" });
    const both = pickDay(one, "2026-11-10");
    expect(both).toEqual({ from: "2026-11-03", to: "2026-11-10" });
    expect(pickDay(both, "2026-11-12").from).toBe("2026-11-12");
  });

  it("lays a month out in whole weeks from Sunday", () => {
    const weeks = monthWeeks("2026-12-27");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(weeks.at(-1)?.slice(3)).toEqual([
      "2026-12-30",
      "2026-12-31",
      null,
      null,
    ]);
    expect(moveMonth("2026-12-31", -1)).toBe("2026-11-01");
    expect(moveMonth("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("a report's sums", () => {
  const sales = recordWhole([], {
    key: "a",
    title: "Delivery 1",
    kind: "delivery",
    at: 1,
    method: "cash",
    lines: [
      { id: "l", name: "Box", choices: [], unitAgorot: 5000, quantity: 2 },
    ],
  });

  it("adds the days in the range alone", () => {
    const days = [
      dayReport(TODAY, sales, null),
      dayReport("2026-11-18", sales, -500),
      dayReport("2026-11-01", sales, 0),
    ];
    const chosen = daysIn(days, { from: "2026-11-18", to: TODAY });
    expect(chosen).toHaveLength(2);
    expect(chosen.map(dayNet)).toEqual([10_000, 10_000]);
    expect(reportSums(chosen)).toEqual({
      cash: 20_000,
      card: 0,
      meal: 0,
      net: 20_000,
      refunded: 0,
      count: 2,
      deliveries: 2,
      deliveriesAgorot: 20_000,
    });
  });
});
