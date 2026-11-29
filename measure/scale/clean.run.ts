import { test } from "@playwright/test";
import { stackStorage } from "../storage";
import { removeScaleBusiness } from "./clean";
import { localDatabase } from "./guard";

/**
 * `pnpm measure:clean`: takes the test business and its people off the local
 * stack (docs/measure.md). Run it before `pnpm db:test` or the browser
 * tests on a database that was measured: their global counts don't expect it.
 */

test("the test business, taken off the local stack", async () => {
  test.setTimeout(10 * 60_000);
  const sql = localDatabase(process.env);
  try {
    // The files part 3a put up go through Storage's API, their bytes too
    // (with the stack's secret key, as the workflow's env has it).
    const storage = stackStorage(process.env);
    await sql.begin((tx) =>
      removeScaleBusiness(tx, {
        storage: storage ? (objects) => storage.remove(objects) : undefined,
      }),
    );
  } finally {
    await sql.end();
  }
});
