import { describe, expect, it } from "vitest";
import { countsDiffer, FirstSeed, seedsAgain } from "./again";

describe("the test business made again with its first moment", () => {
  it("is the second seed only when the workflow's step asks", () => {
    expect(seedsAgain({ MEASURE_SEED_AGAIN: "1" })).toBe(true);
    expect(seedsAgain({})).toBe(false);
    expect(seedsAgain({ MEASURE_SEED_AGAIN: "true" })).toBe(false);
  });

  it("names every count that differs, of every business and of the people, a count one side lacks too", () => {
    const first = {
      scale: { entries: 60_000, lines: 13_193 },
      neighbour: { entries: 900 },
      people: { users: 364 },
    };
    expect(countsDiffer(first, structuredClone(first))).toEqual([]);
    expect(
      countsDiffer(first, {
        scale: { entries: 60_001, lines: 13_193, swaps: 3 },
        neighbour: { entries: 900 },
      }),
    ).toEqual([
      "people.users: 364 then none",
      "scale.entries: 60000 then 60001",
      "scale.swaps: none then 3",
    ]);
  });

  it("reads the first seed's file for its moment, size, months and counts", () => {
    const file = {
      version: "7",
      size: 300,
      months: 13,
      anchor: "2026-11-29T08:00:00.000Z",
      ms: 114_000,
      counts: { scale: { entries: 1 } },
      sizes: {},
    };
    expect(FirstSeed.parse(file)).toEqual({
      version: "7",
      size: 300,
      months: 13,
      anchor: "2026-11-29T08:00:00.000Z",
      counts: { scale: { entries: 1 } },
    });
    expect(() => FirstSeed.parse({ ...file, anchor: undefined })).toThrow();
  });
});
