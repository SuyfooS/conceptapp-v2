import { z } from "zod";

/**
 * The measuring run's two parts (docs/measure.md), each a job of its own
 * per size in .github/workflows/measure.yml, with its own stack and seed:
 * `screens`, the screens at three widths and the heavy writes (parts 1b to
 * 3a), and `clock`, part 3b's clock, the database alone and the loads at
 * once. Both at 300 in one job would pass about 70 minutes; apart, each
 * stays well inside its timeout (measure/screens.test.ts holds both).
 * `MEASURE_PART` says which `pnpm measure` runs: playwright.config.ts keeps
 * the projects of that part alone. Light on purpose: the config reads it.
 */

export const PARTS = ["screens", "clock"] as const;
export type MeasurePart = (typeof PARTS)[number];

/**
 * Each part's projects, in the config's order: setup first and never-send,
 * setup's teardown, last, in both. Part 3b's three come after one another,
 * the database's reads before the loads at once and the clock's punches
 * last, since the punches are what the others would read.
 */
export const PART_PROJECTS: Readonly<Record<MeasurePart, readonly string[]>> = {
  screens: ["setup", "phone", "tablet", "desktop", "writes", "never-send"],
  clock: ["setup", "database", "bursts", "clock", "never-send"],
};

const Part = z.enum(PARTS).default("screens");

/** The part a run is of, from `MEASURE_PART`: `screens` when unset; any other value refused. */
export function partOf(value: string | undefined): MeasurePart {
  const parsed = Part.safeParse(value === "" ? undefined : value);
  if (!parsed.success) {
    throw new Error(
      `MEASURE_PART must be one of ${PARTS.join(", ")}, or unset for screens`,
    );
  }
  return parsed.data;
}

/** Whether a project of the config runs in `part`. */
export function inPart(project: string, part: MeasurePart): boolean {
  return PART_PROJECTS[part].includes(project);
}
