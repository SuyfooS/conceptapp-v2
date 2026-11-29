import { describe, expect, it } from "vitest";
import { inPart, PART_PROJECTS, PARTS, partOf } from "./part";
import { COUNTER_URL, readRunEnv } from "./run-env";

describe("the run's two parts (./part.ts)", () => {
  it("reads MEASURE_PART: the screens when unset, part 3b's clock when asked, nothing else", () => {
    expect(PARTS).toEqual(["screens", "clock"]);
    expect(partOf(undefined)).toBe("screens");
    expect(partOf("")).toBe("screens");
    expect(partOf("screens")).toBe("screens");
    expect(partOf("clock")).toBe("clock");
    expect(() => partOf("writes")).toThrow("MEASURE_PART must be one of");
  });

  it("runs setup first and never-send last in both, the screens and writes in one, the database, bursts and clock in the other", () => {
    expect(PART_PROJECTS.screens).toEqual([
      "setup",
      "phone",
      "tablet",
      "desktop",
      "writes",
      "never-send",
    ]);
    expect(PART_PROJECTS.clock).toEqual([
      "setup",
      "database",
      "bursts",
      "clock",
      "never-send",
    ]);
    expect(inPart("writes", "screens")).toBe(true);
    expect(inPart("writes", "clock")).toBe(false);
    expect(inPart("clock", "clock")).toBe(true);
    expect(inPart("never-send", "clock")).toBe(true);
  });

  it("is in the run's settings, the screens by default", () => {
    const base = {
      MEASURE_RUN_ID: "r",
      NEXT_PUBLIC_SUPABASE_URL: COUNTER_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
      SUPABASE_SECRET_KEY: "sb_secret_local",
    };
    expect(readRunEnv(base).MEASURE_PART).toBe("screens");
    expect(readRunEnv({ ...base, MEASURE_PART: "clock" }).MEASURE_PART).toBe(
      "clock",
    );
    expect(() => readRunEnv({ ...base, MEASURE_PART: "x" })).toThrow(
      "MEASURE_PART",
    );
  });
});
