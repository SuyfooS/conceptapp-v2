import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";
import { stackStorage } from "../storage";
import { countsDiffer, FirstSeed, seedsAgain } from "./again";
import { costOf, databaseBytesOf, sizesOf } from "./cost";
import { localDatabase } from "./guard";
import { seedScaleBusiness } from "./seed";
import { SIZES, type Size, shape } from "./shape";

/**
 * `pnpm measure:seed`: makes the test business on the local stack and keeps
 * it, for the measuring run (docs/measure.md). No browser: Playwright only
 * runs this file, as it runs TypeScript with the repo's aliases. Sizes from
 * MEASURE_PEOPLE (30, 100, 300 or 600; 300 by default) and MEASURE_MONTHS (13).
 * Its counts, time, cost a month and the database's size before and after
 * go to measure/out/seed-<people>.json.
 *
 * With MEASURE_SEED_AGAIN=1 (part 2b, the workflow's step after the
 * measuring), it makes the business again with the first seed's moment,
 * size and months, read from that file, and fails unless every count is
 * the same (./again.ts); what it found goes to seed-<people>-again.json.
 */

function sizeOf(value: string | undefined): Size {
  const n = Number(value ?? 300);
  const size = SIZES.find((s) => s === n);
  if (!size)
    throw new Error(`MEASURE_PEOPLE is ${value}; it takes ${SIZES.join(", ")}`);
  return size;
}

test("the test business, made on the local stack", async () => {
  test.setTimeout(60 * 60_000);
  const people = sizeOf(process.env.MEASURE_PEOPLE);
  const out = join(__dirname, "..", "out");
  const firstFile = join(out, `seed-${people}.json`);
  const again = seedsAgain(process.env);
  if (again && !existsSync(firstFile)) {
    throw new Error(
      `${firstFile} is missing: the second seed takes the first one's moment`,
    );
  }
  const first = again
    ? FirstSeed.parse(JSON.parse(readFileSync(firstFile, "utf8")))
    : null;
  const months = first?.months ?? Number(process.env.MEASURE_MONTHS ?? 13);
  const sql = localDatabase(process.env);
  try {
    // The database's size before the seed, and after it below (the plan's 1.5 and 2.5).
    const before = await databaseBytesOf(sql);
    const { s, report } = await sql.begin(async (tx) => {
      const [now] = await tx<{ now: Date }[]>`select now() as now`;
      if (!now) throw new Error("No time from the database");
      // The second seed's moment is the first one's: the same shape.
      const anchor = first ? new Date(first.anchor) : now.now;
      const s = shape({ people, depth: "history", months, anchor });
      // The files part 3a put up go through Storage's API, their bytes too.
      const storage = stackStorage(process.env);
      const report = await seedScaleBusiness(tx, s, {
        analyze: true,
        storage: storage ? (objects) => storage.remove(objects) : undefined,
      });
      return { s, report };
    });
    mkdirSync(out, { recursive: true });
    if (first) {
      const differ = countsDiffer(first.counts, report.counts);
      writeFileSync(
        join(out, `seed-${people}-again.json`),
        `${JSON.stringify(
          {
            anchor: report.anchor,
            firstAnchor: first.anchor,
            ms: report.ms,
            same: differ.length === 0,
            differ,
          },
          null,
          2,
        )}\n`,
      );
      if (differ.length > 0) {
        throw new Error(
          `The second seed, with the first one's moment, gave other counts:\n  ${differ.join("\n  ")}`,
        );
      }
      console.log(
        `Seeded ${people} people again with the first seed's moment in ${(report.ms / 1000).toFixed(1)} s: the same counts.`,
      );
      return;
    }
    const sizes = await sizesOf(sql);
    const databaseBytes = { before, after: await databaseBytesOf(sql) };
    const cost = costOf(s, report, sizes, databaseBytes);
    writeFileSync(
      firstFile,
      `${JSON.stringify({ ...report, sizes, databaseBytes, cost }, null, 2)}\n`,
    );
    console.log(
      `Seeded ${people} people over ${months} months in ${(report.ms / 1000).toFixed(1)} s; about ${cost.databaseMbAMonth} MB a month in the database.`,
    );
  } finally {
    await sql.end();
  }
});
