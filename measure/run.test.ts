import { describe, expect, it } from "vitest";
import { anchorOf, monthsAt } from "./run";
import { readRunEnv } from "./run-env";

const ENV = {
  MEASURE_RUN_ID: "2026-11-29T08-00-00-000Z",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3101",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
  SUPABASE_SECRET_KEY: "sb_secret_local_never_echoed",
};

describe("the run's months and moment", () => {
  it("reads the month in Asia/Jerusalem, across a year's end", () => {
    // 23:30 in UTC on 31 December is 01:30 on 1 January in Jerusalem.
    expect(monthsAt(new Date("2026-12-31T23:30:00Z"))).toEqual({
      thisMonth: "2027-01",
      lastMonth: "2026-12",
      twoAgo: "2026-11",
    });
    expect(monthsAt(new Date("2026-02-15T12:00:00Z"))).toEqual({
      thisMonth: "2026-02",
      lastMonth: "2026-01",
      twoAgo: "2025-12",
    });
  });

  it("records the day, the weekday and the hour there", () => {
    // Sunday 29 November 2026, 10:00 in Jerusalem (UTC+2).
    expect(anchorOf(new Date("2026-11-29T08:00:00Z"))).toEqual({
      date: "2026-11-29",
      weekday: 0,
      hour: 10,
    });
  });
});

describe("the run's environment", () => {
  it("takes the local stack's keys and the counter, with its defaults", () => {
    expect(readRunEnv(ENV)).toMatchObject({
      MEASURE_PEOPLE: 300,
      MEASURE_SAMPLES: 3,
      MEASURE_SUPABASE_URL: "http://127.0.0.1:54321",
    });
    expect(
      readRunEnv({ ...ENV, MEASURE_PEOPLE: "30", MEASURE_SAMPLES: "5" }),
    ).toMatchObject({
      MEASURE_PEOPLE: 30,
      MEASURE_SAMPLES: 5,
    });
  });

  it("refuses a build that doesn't reach Supabase through the counter", () => {
    expect(() =>
      readRunEnv({
        ...ENV,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }),
    ).toThrow(/must be the counter/);
  });

  it("refuses a size, a sample count or a key that isn't one, and never echoes a key", () => {
    for (const over of [
      { MEASURE_PEOPLE: "250" },
      { MEASURE_SAMPLES: "0" },
      { MEASURE_SAMPLES: "12" },
      { SUPABASE_SECRET_KEY: "eyJhbGciOi_not_a_secret_key" },
      { SUPABASE_SECRET_KEY: undefined },
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_wrong_one" },
      { MEASURE_RUN_ID: undefined },
    ]) {
      let message = "";
      try {
        readRunEnv({ ...ENV, ...over });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, JSON.stringify(over)).toMatch(
        /^The measuring run can't start/,
      );
      expect(message).not.toContain("eyJhbGciOi");
      expect(message).not.toContain("sb_secret_wrong_one");
      expect(message).not.toContain("never_echoed");
    }
  });
});
