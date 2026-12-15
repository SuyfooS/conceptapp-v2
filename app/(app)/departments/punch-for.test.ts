import { instantIn } from "@domain/availability";
import { describe, expect, it } from "vitest";
import { type Placement, placementsOfDay, punchesFor } from "./punch-for";

const TZ = "Asia/Jerusalem";
const from = instantIn("2026-12-14", "00:00", TZ);
const to = instantIn("2026-12-15", "00:00", TZ);
const stored = (
  id: string,
  day: string,
  start: string,
  end: string,
  userId = "a",
) => ({ id, userId, departmentId: "k", day, start, end });

describe("placementsOfDay", () => {
  it("makes the stored times of day instants in the business's zone", () => {
    const [p] = placementsOfDay(
      [stored("s", "2026-12-14", "08:00:00", "16:00:00")],
      TZ,
      from,
      to,
    );
    expect(p?.start).toBe(instantIn("2026-12-14", "08:00", TZ).toISOString());
    expect(p?.end).toBe(instantIn("2026-12-14", "16:00", TZ).toISOString());
  });

  it("keeps yesterday's shift past midnight, and runs today's late one into tomorrow", () => {
    const out = placementsOfDay(
      [
        stored("late", "2026-12-13", "22:00:00", "06:00:00"),
        stored("early", "2026-12-13", "08:00:00", "16:00:00"),
        stored("night", "2026-12-14", "20:00:00", "02:00:00"),
      ],
      TZ,
      from,
      to,
    );
    expect(out.map((p) => p.id)).toEqual(["late", "night"]);
    expect(out[1]?.end).toBe(
      instantIn("2026-12-15", "02:00", TZ).toISOString(),
    );
  });
});

const shift = (id: string, start: string, end: string): Placement => ({
  id,
  userId: "a",
  departmentId: "k",
  start,
  end,
});
const entry = (id: string, userId: string, clockIn: string) => ({
  id,
  userId,
  clockIn,
  clockOut: null,
});
const morning = shift("m", "2026-12-14T08:00:00Z", "2026-12-14T12:00:00Z");

describe("punchesFor", () => {
  it("takes the person's earliest clock-in within the shift", () => {
    const punches = punchesFor(
      [
        entry("1", "a", "2026-12-14T11:00:00Z"),
        entry("2", "a", "2026-12-14T07:55:00Z"),
        entry("3", "b", "2026-12-14T07:00:00Z"),
      ],
      [morning],
    );
    expect(punches.get("m")?.id).toBe("2");
  });

  it("counts a clock-in up to two hours early, and none at the end or someone else's", () => {
    expect(
      punchesFor([entry("1", "a", "2026-12-14T06:00:00Z")], [morning]).size,
    ).toBe(1);
    expect(
      punchesFor([entry("1", "a", "2026-12-14T05:59:00Z")], [morning]).size,
    ).toBe(0);
    expect(
      punchesFor([entry("1", "a", "2026-12-14T12:00:00Z")], [morning]).size,
    ).toBe(0);
    expect(
      punchesFor([entry("1", "b", "2026-12-14T08:00:00Z")], [morning]).size,
    ).toBe(0);
  });

  it("gives a clock-in between two shifts back to back to the nearer start", () => {
    const afternoon = shift(
      "n",
      "2026-12-14T12:00:00Z",
      "2026-12-14T16:00:00Z",
    );
    const punches = punchesFor(
      [entry("1", "a", "2026-12-14T11:50:00Z")],
      [afternoon, morning],
    );
    expect(punches.get("n")?.id).toBe("1");
    expect(punches.has("m")).toBe(false);
  });
});
