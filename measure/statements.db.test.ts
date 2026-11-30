import { describe, expect, it } from "vitest";
import { timeoutMs } from "./plans";
import { localDatabase } from "./scale/guard";
import { API_ROLES, databaseFacts } from "./statements";

/**
 * The database's facts against the local database (`pnpm test:db`, CI's
 * database job), as db.measure.ts asks them: the first query of a client
 * of its own. postgres.js reads the database's array types only after a
 * connection's first query has gone, so an array parameter in that first
 * query goes out as text, which the labelled runs 46321941309 and
 * 46328798654 met ("op ANY/ALL (array) requires array on right side",
 * then "malformed array literal"). The unit test in ./statements.test.ts
 * pins the query's text only; this one sends it.
 */

describe("the database's facts, as a fresh client's first query", () => {
  it("reads each API role's own timeout, `authenticated`'s among them", async () => {
    const sql = localDatabase(process.env);
    try {
      const facts = await databaseFacts(sql);
      expect(Object.keys(facts.timeouts)).toEqual([...API_ROLES]);
      // The local stack's image gives `authenticated` its own (8s).
      expect(timeoutMs(facts.timeouts.authenticated)).toBeGreaterThan(0);
    } finally {
      await sql.end();
    }
  });
});
