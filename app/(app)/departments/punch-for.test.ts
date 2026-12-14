import { describe, expect, it } from "vitest";
import { punchFor } from "./punch-for";

const shift = {
  userId: "a",
  start: "2026-12-14T08:00:00Z",
  end: "2026-12-14T16:00:00Z",
};
const entry = (userId: string, clockIn: string) => ({
  userId,
  clockIn,
  clockOut: null,
});

describe("punchFor", () => {
  it("takes the person's earliest clock-in within the shift", () => {
    const punch = punchFor(
      [
        entry("a", "2026-12-14T12:00:00Z"),
        entry("a", "2026-12-14T07:55:00Z"),
        entry("b", "2026-12-14T07:00:00Z"),
      ],
      shift,
    );
    expect(punch?.clockIn).toBe("2026-12-14T07:55:00Z");
  });

  it("counts a clock-in up to two hours early", () => {
    expect(punchFor([entry("a", "2026-12-14T06:00:00Z")], shift)).toBeTruthy();
    expect(
      punchFor([entry("a", "2026-12-14T05:59:00Z")], shift),
    ).toBeUndefined();
  });

  it("leaves out a clock-in at or after the shift's end, or someone else's", () => {
    expect(
      punchFor([entry("a", "2026-12-14T16:00:00Z")], shift),
    ).toBeUndefined();
    expect(
      punchFor([entry("b", "2026-12-14T08:00:00Z")], shift),
    ).toBeUndefined();
  });
});
