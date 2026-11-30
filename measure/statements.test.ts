import type { Sql } from "postgres";
import { describe, expect, it } from "vitest";
import {
  API_ROLES,
  databaseFacts,
  maskQuery,
  readStatements,
  resetStatements,
  statementsOf,
  statementsWindow,
  TOP,
  timeoutIn,
} from "./statements";

/**
 * A stand-in for postgres.js: each tagged query answered by the first
 * handler whose pattern its text matches, or refused when it throws. The
 * identifier helper (`sql(name)`) gives the name back, as a fragment.
 */
function fakeSql(
  handlers: [RegExp, (values: unknown[]) => unknown[] | Error][],
): { sql: Sql; asked: string[] } {
  const asked: string[] = [];
  const tag = (
    strings: TemplateStringsArray | string,
    ...values: unknown[]
  ) => {
    if (typeof strings === "string") return strings;
    const text = strings.join("?").replace(/\s+/g, " ").trim();
    asked.push(text);
    for (const [pattern, handle] of handlers) {
      if (pattern.test(text)) {
        const answer = handle(values);
        return answer instanceof Error
          ? Promise.reject(answer)
          : Promise.resolve(answer);
      }
    }
    return Promise.resolve([]);
  };
  const sql = Object.assign(tag, { array: (values: unknown[]) => values });
  return { sql: sql as unknown as Sql, asked };
}

describe("the statements, as kept", () => {
  it("masks every literal the extension left, keeps its placeholders and names, and cuts a long one", () => {
    expect(
      maskQuery(
        "select * from public.time_entries where id = 'x''y' and n > 300 and b = $1 and t1.c = $2 limit 1000",
      ),
    ).toBe(
      "select * from public.time_entries where id = '…' and n > N and b = $1 and t1.c = $2 limit N",
    );
    expect(maskQuery("select  1.5,\n\t2")).toBe("select N, N");
    const long = maskQuery(`select ${"a, ".repeat(200)}b`);
    expect(long.length).toBe(200);
    expect(long.endsWith("…")).toBe(true);
    // A uuid in quotes never stays.
    expect(maskQuery("where id = '5ca1e300-0000-4000-a000-000000000001'")).toBe(
      "where id = '…'",
    );
  });

  it("reads a role's own timeout among its settings", () => {
    expect(timeoutIn(["search_path=x", "statement_timeout=8s"])).toBe("8s");
    expect(timeoutIn(["search_path=x"])).toBeNull();
    expect(timeoutIn(null)).toBeNull();
    expect(API_ROLES).toEqual([
      "authenticator",
      "authenticated",
      "anon",
      "service_role",
    ]);
  });

  it("sums the statements and keeps the slowest ten, masked", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({
      query: `select ${i} from t where a = 'v'`,
      calls: 2,
      rows: 10,
      ms: i + 0.4,
    }));
    const statements = statementsOf(rows, 3);
    expect(statements).toMatchObject({
      ok: true,
      loads: 3,
      calls: 24,
      rows: 120,
      ms: Math.round(rows.reduce((sum, row) => sum + row.ms, 0)),
    });
    if (!statements.ok) throw new Error("not ok");
    expect(statements.top).toHaveLength(TOP);
    expect(statements.top[0]).toEqual({
      query: "select N from t where a = '…'",
      calls: 2,
      rows: 10,
      ms: 11,
    });
    expect(JSON.stringify(statements)).not.toContain("'v'");
  });
});

describe("pg_stat_statements on the local stack", () => {
  it("says why when the extension is missing, or the run's role may not reset or read it", async () => {
    expect(await resetStatements(fakeSql([]).sql, null)).toBe(
      "pg_stat_statements is not in this database",
    );
    const refused = fakeSql([
      [
        /pg_stat_statements_reset/,
        () =>
          new Error(
            "permission denied for function pg_stat_statements_reset\nmore",
          ),
      ],
    ]);
    expect(await resetStatements(refused.sql, "extensions")).toBe(
      "pg_stat_statements could not be reset by the run's role: permission denied for function pg_stat_statements_reset",
    );
    expect(await readStatements(fakeSql([]).sql, null, 1)).toEqual({
      ok: false,
      why: "pg_stat_statements is not in this database",
    });
    const unread = fakeSql([
      [
        /from \? ?\.pg_stat_statements|pg_stat_statements s/,
        () => new Error("denied"),
      ],
    ]);
    expect(await readStatements(unread.sql, "extensions", 1)).toEqual({
      ok: false,
      why: "pg_stat_statements could not be read by the run's role: denied",
    });
  });

  it("resets and reads it in its own schema, leaving out the run's own statements", async () => {
    const { sql, asked } = fakeSql([
      [/pg_stat_statements_reset/, () => [{}]],
      [
        /pg_stat_statements s/,
        () => [{ query: "select $1", calls: 3, rows: 3, ms: 4.4 }],
      ],
    ]);
    expect(await resetStatements(sql, "extensions")).toBeNull();
    expect(await readStatements(sql, "extensions", 2)).toMatchObject({
      ok: true,
      loads: 2,
      calls: 3,
      ms: 4,
    });
    const read =
      asked.find((one) => one.includes("pg_stat_statements s")) ?? "";
    expect(read).toContain(
      "s.userid <> (select oid from pg_roles where rolname = current_user)",
    );
    expect(read).toContain("current_database()");
  });

  it("reads each load's window apart, reset as it opens and read as it closes, and sums them, a statement's across loads as one", async () => {
    const reads = [
      [
        { query: "select $1 from t", calls: 2, rows: 4, ms: 3 },
        { query: "select $1 from u", calls: 1, rows: 1, ms: 1 },
      ],
      [{ query: "select $1 from t", calls: 2, rows: 4, ms: 5 }],
    ];
    const { sql, asked } = fakeSql([
      [/pg_stat_statements_reset/, () => [{}]],
      [/pg_stat_statements s/, () => reads.shift() ?? []],
    ]);
    const window = statementsWindow(sql, "extensions");
    for (let load = 0; load < 2; load += 1) {
      await window.open();
      // What came after the load's numbers (its press, a prefetch let go)
      // runs after close, and the next open resets it away.
      await window.close();
    }
    expect(
      asked.filter((one) => one.includes("pg_stat_statements_reset")),
    ).toHaveLength(2);
    const result = window.result();
    expect(result).toMatchObject({
      ok: true,
      loads: 2,
      calls: 5,
      rows: 9,
      ms: 9,
    });
    if (!result.ok) throw new Error("not ok");
    expect(result.top).toEqual([
      { query: "select $1 from t", calls: 4, rows: 8, ms: 8 },
      { query: "select $1 from u", calls: 1, rows: 1, ms: 1 },
    ]);
  });

  it("stops a window that can't be reset or read, and says why; none without the extension", async () => {
    const refused = fakeSql([
      [/pg_stat_statements_reset/, () => new Error("permission denied")],
    ]);
    const window = statementsWindow(refused.sql, "extensions");
    await window.open();
    await window.close();
    expect(window.result()).toEqual({
      ok: false,
      why: "pg_stat_statements could not be reset by the run's role: permission denied",
    });
    // Read once, then refused: the screen says why, not half of it.
    let read = 0;
    const later = fakeSql([
      [/pg_stat_statements_reset/, () => [{}]],
      [/pg_stat_statements s/, () => (read++ === 0 ? [] : new Error("denied"))],
    ]);
    const half = statementsWindow(later.sql, "extensions");
    for (let load = 0; load < 2; load += 1) {
      await half.open();
      await half.close();
    }
    expect(half.result()).toEqual({
      ok: false,
      why: "pg_stat_statements could not be read by the run's role: denied",
    });
    const none = statementsWindow(fakeSql([]).sql, null);
    await none.open();
    await none.close();
    expect(none.result()).toEqual({
      ok: false,
      why: "pg_stat_statements is not in this database",
    });
  });

  it("records each API role's timeout, whether the statements can be counted, and what the log keeps", async () => {
    const { sql } = fakeSql([
      [
        /from pg_roles where rolname = any/,
        () => [
          { role: "authenticated", config: ["statement_timeout=8s"] },
          { role: "anon", config: ["statement_timeout=3s"] },
        ],
      ],
      [/from pg_extension/, () => [{ schema: "extensions" }]],
      [/pg_stat_statements_reset/, () => [{}]],
      [/pg_stat_statements s/, () => []],
      [/log_min_messages/, () => [{ level: "warning" }]],
    ]);
    expect(await databaseFacts(sql)).toEqual({
      timeouts: {
        authenticator: null,
        authenticated: "8s",
        anon: "3s",
        service_role: null,
      },
      statements: null,
      logMinMessages: "warning",
    });
    const none = fakeSql([[/log_min_messages/, () => [{ level: "warning" }]]]);
    expect((await databaseFacts(none.sql)).statements).toBe(
      "pg_stat_statements is not in this database",
    );
  });

  it("sends the roles as one text the database splits, never as an array parameter", async () => {
    // Runs 46321941309 and 46328798654: as db.measure's first query on a fresh
    // connection, an array parameter went as text ("op ANY/ALL (array) requires
    // array on right side", then "malformed array literal" with a cast).
    // This pins the query's text only, the stand-in being no postgres.js:
    // ./statements.db.test.ts sends it as a fresh client's first query.
    const { sql, asked } = fakeSql([
      [/log_min_messages/, () => [{ level: "warning" }]],
    ]);
    await databaseFacts(sql);
    expect(asked.find((text) => text.includes("from pg_roles"))).toContain(
      "where rolname = any(string_to_array(?, ','))",
    );
    expect(API_ROLES.join(",")).toBe(
      "authenticator,authenticated,anon,service_role",
    );
  });
});
