import { z } from "zod";

/**
 * The test business made a second time with the first one's moment (the
 * plan's section 6, "the seed runs twice in a row with the same anchor and
 * gives the same counts"; part 2b): after the measuring, on the same
 * database, so the first seed's rows are already gone when it cleans first
 * and nothing it measured is touched. Its counts must equal the first's,
 * every business's, the people's too: a seed that leaves something behind,
 * or reads the clock where it should read its anchor, gives others.
 */

/** What the first seed wrote that the second reads: its moment, its size and months, and its counts. */
export const FirstSeed = z.object({
  version: z.string(),
  size: z.number(),
  months: z.number(),
  anchor: z.string(),
  counts: z.record(z.string(), z.record(z.string(), z.number())),
});
export type FirstSeed = z.infer<typeof FirstSeed>;

/** Every count that differs between the two seeds, in words: none when they agree. */
export function countsDiffer(
  first: Readonly<Record<string, Readonly<Record<string, number>>>>,
  second: Readonly<Record<string, Readonly<Record<string, number>>>>,
): string[] {
  const differ: string[] = [];
  const groups = [...new Set([...Object.keys(first), ...Object.keys(second)])];
  for (const group of groups.sort()) {
    const a = first[group] ?? {};
    const b = second[group] ?? {};
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    for (const key of keys.sort()) {
      if (a[key] !== b[key]) {
        differ.push(
          `${group}.${key}: ${a[key] ?? "none"} then ${b[key] ?? "none"}`,
        );
      }
    }
  }
  return differ;
}

/** Whether this seed is the second, by MEASURE_SEED_AGAIN (the workflow's step after the measuring). */
export function seedsAgain(env: Readonly<Record<string, string | undefined>>) {
  return env.MEASURE_SEED_AGAIN === "1";
}
