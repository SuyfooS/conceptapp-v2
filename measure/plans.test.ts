import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIVITY_PAGE_SIZE, ROUTINE_ACTIONS } from "@domain/activity";
import { describe, expect, it } from "vitest";
import { PLAN_BANDS } from "./budgets";
import {
  arrayOf,
  countOf,
  examinedOf,
  explainedOf,
  helpersNamed,
  helpersOf,
  lastPageOf,
  orText,
  type PlanNode,
  planBands,
  type Query,
  queryOf,
  quotedList,
  READS,
  type ReadInputs,
  returnedOf,
  selectOf,
  shapeDifferences,
  shapeOf,
  sourceOf,
  sqlOf,
  statementFor,
  type TableQuery,
  timeoutMs,
  withoutSubqueries,
} from "./plans";
import type { PlanResult } from "./result";
import { WORDS } from "./words";

const read = (path: string) =>
  readFileSync(join(__dirname, "..", path), "utf8").replace(/\r\n/g, "\n");

const INPUTS: ReadInputs = {
  scale: "5ca1e300-0000-4000-b000-000000000300",
  neighbour: "5ca1e300-0000-4000-b000-000000000007",
  slug: "scale-test",
  window: {
    from: "2026-07-31T21:00:00.000Z",
    to: "2026-12-05T22:00:00.000Z",
  },
  since: "2026-09-30T21:00:00.000Z",
  now: "2026-11-30T10:00:00.000Z",
  offsets: { payLast: 26_000, toConfirmLast: 2_000 },
  corrected: ["e1", "e2"],
  week: "w1",
  announcement: "m1",
  feedCursor: 1234,
  viewers: {
    owner: "o",
    scheduler: "s",
    lead: "l",
    worker: "w",
    accountant: "a",
    admin: "x",
    neighbourOwner: "n",
  },
};

const table = (key: Parameters<typeof queryOf>[0]): TableQuery => {
  const query = queryOf(key, INPUTS);
  if (query?.kind !== "table") throw new Error(`${key} is no table read`);
  return query;
};

describe("the reads as packages/db asks them (the plan's 2.4)", () => {
  it("are the app's own: the entries' columns and filters, the window and the hours to confirm", () => {
    const clock = read("packages/db/time-clock.ts");
    const columns = /const ENTRY_COLUMNS =\n\s*"([^"]+)";/.exec(clock)?.[1];
    expect(selectOf(table("payFirst"))).toBe(columns);
    // getTimeEntries: the window, live shifts, page by page by clock_in, id.
    const entries = clock.slice(
      clock.indexOf("export async function getTimeEntries("),
      clock.indexOf("export async function getTimeEntry("),
    );
    for (const line of [
      '.eq("business_id", businessId)',
      '.is("cancelled_at", null)',
      '.lt("clock_in", to.toISOString())',
      [".or(`clock_in.gte.$", "{from.toISOString()},clock_out.is.null`);"].join(
        "",
      ),
      'return query.order("clock_in").order("id").range(first, last);',
    ]) {
      expect(entries, line).toContain(line);
    }
    const pay = table("payFirst");
    const or = pay.filters.find((filter) => filter.op === "or");
    expect(or?.op === "or" ? orText(or.any) : null).toBe(
      `clock_in.gte.${INPUTS.window.from},clock_out.is.null`,
    );
    expect(pay.range).toEqual({ first: 0, last: 999 });
    expect(table("payLast").range).toEqual({ first: 26_000, last: 26_999 });
    // Today's open entries: the window from now to now.
    const open = table("open");
    expect(open.filters).toContainEqual({
      op: "lt",
      column: "clock_in",
      value: INPUTS.now,
    });
    // getEntriesToConfirm: since the start of last month, none or self.
    const confirm = clock.slice(
      clock.indexOf("export async function getEntriesToConfirm("),
    );
    expect(confirm).toContain('.gte("clock_in", since.toISOString())');
    const toConfirm = table("toConfirmFirst");
    const any = toConfirm.filters.find((filter) => filter.op === "or");
    expect(any?.op === "or" ? orText(any.any) : null).toBe(
      "in_proof.in.(none,self),out_proof.in.(none,self)",
    );
    expect(confirm).toContain(
      '.or("in_proof.in.(none,self),out_proof.in.(none,self)")',
    );
    expect(table("toConfirmLast").range?.first).toBe(2_000);
  });

  it("are the app's own: the feed, the swaps, the corrections and the bell", () => {
    const activity = read("packages/db/activity.ts");
    expect(activity).toContain(
      '.select("id, action, details, created_at, actor_id")',
    );
    expect(activity).toContain('.not("action", "in", ROUTINE)');
    expect(activity).toContain('.order("id", { ascending: false })');
    expect(activity).toContain(".limit(ACTIVITY_PAGE_SIZE + 1);");
    expect(activity).toContain('query = query.lt("id", before);');
    const feed = table("feedFirst");
    expect(selectOf(feed)).toBe("id, action, details, created_at, actor_id");
    expect(feed.limit).toBe(ACTIVITY_PAGE_SIZE + 1);
    expect(feed.filters).toContainEqual({
      op: "notIn",
      column: "action",
      values: ROUTINE_ACTIONS,
    });
    // ROUTINE is written quoted, a dot in a list being PostgREST's syntax.
    expect(quotedList(["clock.in", "x"])).toBe('("clock.in","x")');
    expect(table("feedFifth").filters).toContainEqual({
      op: "lt",
      column: "id",
      value: "1234",
    });

    const swaps = read("packages/db/swaps.ts");
    expect(swaps).toContain(
      '.select("id, shift_id, requested_by, taken_by, status")',
    );
    expect(swaps).toContain('.in("status", ["open", "taken"])');
    expect(selectOf(table("liveSwaps"))).toBe(
      "id, shift_id, requested_by, taken_by, status",
    );

    const payroll = read("packages/db/payroll.ts");
    for (const line of [
      '.select("details, created_at")',
      '.eq("action", "clock.correct")',
      '.in("details->>entry", part)',
    ]) {
      expect(payroll, line).toContain(line);
    }
    expect(table("corrections").filters).toContainEqual({
      op: "in",
      column: "details->>entry",
      values: ["e1", "e2"],
    });

    const session = read("packages/db/session.ts");
    expect(session).toContain("const UNREAD_READ = 200;");
    expect(session).toContain('.select("business_id, kind")');
    const bell = table("bell");
    expect(bell.limit).toBe(200);
    expect(selectOf(bell)).toBe("business_id, kind");
    expect(bell.filters[0]).toEqual({
      op: "eq",
      column: "user_id",
      value: "s",
    });
    expect(table("neighbourBell").filters[0]).toEqual({
      op: "eq",
      column: "user_id",
      value: "n",
    });
  });

  it("call the app's functions with its own arguments", () => {
    expect(read("packages/db/chat.ts")).toMatch(
      /rpc\("chat_version", \{\n\s*business: businessId,/,
    );
    expect(read("packages/db/schedule.ts")).toContain(
      'rpc("week_shifts", { week: weekId })',
    );
    expect(read("packages/db/admin.ts")).toMatch(
      /rpc\("admin_business", \{\n\s*business_slug: slug,/,
    );
    expect(read("packages/db/chat.ts")).toMatch(
      /\.rpc\("announcement_readers", \{ message \}\)\n\s*\.order\("person"\)/,
    );
    expect(read("packages/db/chat-files.ts")).toContain('rpc("admin_storage")');
    const rpc = (key: Parameters<typeof queryOf>[0]) => {
      const query = queryOf(key, INPUTS);
      if (query?.kind !== "rpc") throw new Error(`${key} is no rpc`);
      return query;
    };
    expect(rpc("chatVersionWorker").args).toEqual({
      business: { value: INPUTS.scale, type: "uuid" },
    });
    expect(rpc("weekShifts").args.week?.value).toBe("w1");
    expect(rpc("adminBusiness").args.business_slug?.value).toBe("scale-test");
    expect(rpc("readers").order).toEqual([
      { column: "person", ascending: true },
    ]);
    expect(rpc("storage").args).toEqual({});
  });

  it("leave a read out when what it points at is missing", () => {
    const none = {
      ...INPUTS,
      corrected: [],
      week: null,
      announcement: null,
      feedCursor: null,
      viewers: { ...INPUTS.viewers, scheduler: null, neighbourOwner: null },
    };
    for (const key of [
      "corrections",
      "weekShifts",
      "readers",
      "feedFifth",
      "bell",
      "neighbourBell",
    ] as const) {
      expect(queryOf(key, none), key).toBeNull();
    }
    expect(queryOf("payFirst", none)).not.toBeNull();
  });

  it("each have a viewer, a business and words in both languages", () => {
    expect(READS.length).toBeGreaterThan(15);
    expect(new Set(READS.map((one) => one.key)).size).toBe(READS.length);
    for (const one of READS) {
      for (const lang of ["he", "en"] as const) {
        expect(WORDS[lang].reads, `${lang} ${one.key}`).toHaveProperty(one.key);
        expect(WORDS[lang].viewers, `${lang} ${one.viewer}`).toHaveProperty(
          one.viewer,
        );
      }
    }
    // The neighbour's four, as its owner.
    expect(
      READS.filter((one) => one.business === "neighbour").map((one) => one.key),
    ).toEqual([
      "neighbourFeed",
      "neighbourEntries",
      "neighbourToConfirm",
      "neighbourBell",
    ]);
    for (const one of READS.filter((r) => r.business === "neighbour")) {
      expect(one.viewer).toBe("neighbourOwner");
    }
    // The pay window's first and last page, as the accountant.
    expect(READS.find((one) => one.key === "payLast")).toMatchObject({
      viewer: "accountant",
      page: "last",
    });
  });
});

describe("the statement PostgREST sends, copied in its shape", () => {
  it("is the window's page as PostgREST writes it: its CTE, the embedded breaks, the filters as parameters, the order and the range", () => {
    const { text, params } = sqlOf(table("payLast"));
    expect(text.startsWith("WITH pgrst_source AS (SELECT ")).toBe(true);
    expect(text).toContain(
      'FROM "public"."time_entries" LEFT JOIN LATERAL ( SELECT json_agg("time_entries_time_breaks_1")::jsonb',
    );
    expect(text).toContain(
      'WHERE "time_breaks_1"."entry_id" = "public"."time_entries"."id"',
    );
    expect(text).toContain(
      'WHERE "public"."time_entries"."business_id" = $1 AND "public"."time_entries"."cancelled_at" IS NULL AND "public"."time_entries"."clock_in" < $2 AND ("public"."time_entries"."clock_in" >= $3 OR "public"."time_entries"."clock_out" IS NULL)',
    );
    expect(text).toContain(
      'ORDER BY "public"."time_entries"."clock_in" ASC, "public"."time_entries"."id" ASC LIMIT 1000 OFFSET 26000',
    );
    expect(text).toContain("coalesce(json_agg(_postgrest_t), '[]') AS body");
    expect(params).toEqual([
      INPUTS.scale,
      INPUTS.window.to,
      INPUTS.window.from,
    ]);
  });

  it("writes an in list as an array, each element quoted, and the routine actions left out with NOT", () => {
    expect(arrayOf(["clock.in", 'a"b'])).toBe('{"clock.in","a\\"b"}');
    const { text, params } = sqlOf(table("feedFirst"));
    expect(text).toContain('NOT "public"."audit_log"."action" = ANY ($2)');
    expect(text).toContain(
      'ORDER BY "public"."audit_log"."id" DESC LIMIT 41 OFFSET 0',
    );
    expect(params[1]).toBe(arrayOf(ROUTINE_ACTIONS));
    expect(sqlOf(table("corrections")).text).toContain(
      `"public"."audit_log"."details"->>'entry' = ANY ($3)`,
    );
    // No range nor limit: PostgREST's max_rows from the start.
    expect(sqlOf(table("liveSwaps")).text).toContain("LIMIT 1000 OFFSET 0");
  });

  it("calls a function by its arguments' names, a table's with its order and range", () => {
    const version = sqlOf(queryOf("chatVersionManager", INPUTS) as Query);
    expect(version.text).toContain(
      'SELECT "public"."chat_version"("business" := $1::uuid) AS pgrst_scalar',
    );
    expect(version.params).toEqual([INPUTS.scale]);
    const readers = sqlOf(queryOf("readers", INPUTS) as Query);
    expect(readers.text).toContain(
      'SELECT "announcement_readers".* FROM "public"."announcement_readers"("message" := $1::uuid) "announcement_readers" ORDER BY "person" ASC LIMIT 1000 OFFSET 0',
    );
    expect(sqlOf(queryOf("storage", INPUTS) as Query).text).toContain(
      '"public"."admin_storage"()',
    );
  });

  it("counts a read's rows with no page: its business's own, for the neighbour", () => {
    const { text, params } = countOf(table("neighbourEntries"));
    expect(text).toBe(
      'SELECT count(*)::int AS n FROM "public"."time_entries" WHERE "public"."time_entries"."business_id" = $1 AND "public"."time_entries"."cancelled_at" IS NULL AND "public"."time_entries"."clock_in" < $2 AND ("public"."time_entries"."clock_in" >= $3 OR "public"."time_entries"."clock_out" IS NULL)',
    );
    expect(params[0]).toBe(INPUTS.neighbour);
    expect(countOf(table("bell")).text).not.toMatch(/LIMIT/);
  });
});

describe("the shape, against what pg_stat_statements kept", () => {
  /** A statement as pg_stat_statements keeps PostgREST's: its literals as $n, its white space its own. */
  const kept = `WITH pgrst_source AS ( SELECT "public"."time_entries"."id", "public"."time_entries"."user_id",
      COALESCE( "time_entries_time_breaks_1"."time_entries_time_breaks_1", $6) AS "time_breaks"
    FROM "public"."time_entries"
    LEFT JOIN LATERAL ( SELECT json_agg("time_entries_time_breaks_1")::jsonb AS "time_entries_time_breaks_1"
      FROM (SELECT "time_breaks_1"."id" FROM "public"."time_breaks" AS "time_breaks_1"
        WHERE "time_breaks_1"."entry_id" = "public"."time_entries"."id" ) AS "time_entries_time_breaks_1" ) AS "time_entries_time_breaks_1" ON $7
    WHERE  "public"."time_entries"."business_id" = $1 AND  "public"."time_entries"."cancelled_at" IS NULL AND  "public"."time_entries"."clock_in" < $2 AND ( "public"."time_entries"."clock_in" >= $3 OR  "public"."time_entries"."clock_out" IS NULL)
    ORDER BY "public"."time_entries"."clock_in" ASC, "public"."time_entries"."id" ASC LIMIT $4 OFFSET $5 )
  SELECT $8::bigint AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, coalesce(json_agg(_postgrest_t), $9) AS body FROM ( SELECT * FROM pgrst_source ) _postgrest_t`;

  it("reads the copy's and PostgREST's alike: the table, its embed, the WHERE's columns, the order, the range", () => {
    const mine = shapeOf(sqlOf(table("payFirst")).text);
    expect(mine).toEqual({
      fn: null,
      main: "time_entries",
      embeds: ["time_breaks"],
      where: ["business_id", "cancelled_at", "clock_in", "clock_out"],
      order: ["clock_in asc", "id asc"],
      limit: true,
      offset: true,
    });
    expect(shapeDifferences(mine, shapeOf(kept))).toEqual([]);
  });

  it("says what differs: another order, a filter more, no range", () => {
    const mine = shapeOf(sqlOf(table("payFirst")).text);
    const other = shapeOf(
      kept
        .replace(
          '"public"."time_entries"."id" ASC',
          '"public"."time_entries"."id" DESC',
        )
        .replace(
          'IS NULL AND  "public"."time_entries"."clock_in" < $2',
          'IS NULL AND "public"."time_entries"."user_id" = $10 AND "public"."time_entries"."clock_in" < $2',
        ),
    );
    const differences = shapeDifferences(mine, other);
    expect(differences).toHaveLength(2);
    expect(differences[0]).toMatch(/^where: copied .*user_id/);
    expect(differences[1]).toMatch(/^order: copied .*"id asc".*"id desc"/);
    expect(
      shapeDifferences(mine, { ...mine, limit: false, offset: false }),
    ).toHaveLength(2);
  });

  it("finds the CTE and folds the subqueries, quotes and nesting kept", () => {
    expect(sourceOf("WITH pgrst_source AS (SELECT 1 FROM x) SELECT 2")).toBe(
      "SELECT 1 FROM x",
    );
    expect(sourceOf("SELECT 1")).toBe("SELECT 1");
    expect(
      withoutSubqueries(
        `SELECT a, (SELECT b FROM c WHERE d = ")(") FROM e WHERE f IN ( SELECT g FROM h)`,
      ),
    ).toBe("SELECT a, (…) FROM e WHERE f IN (…)");
  });

  it("reads a function's statement by the function, its order and its range", () => {
    expect(
      shapeOf(sqlOf(queryOf("chatVersionManager", INPUTS) as Query).text),
    ).toMatchObject({
      fn: "chat_version",
      main: null,
      where: [],
      limit: false,
    });
    const readers = shapeOf(sqlOf(queryOf("readers", INPUTS) as Query).text);
    expect(readers).toMatchObject({
      fn: "announcement_readers",
      main: null,
      order: ["person asc"],
      limit: true,
    });
    // PostgREST's own, its arguments from the body, alike.
    expect(
      shapeOf(
        `WITH pgrst_source AS (SELECT "announcement_readers".* FROM "public"."announcement_readers"(_."message") "announcement_readers" ORDER BY "announcement_readers"."person" ASC LIMIT $2 OFFSET $3) SELECT $4`,
      ),
    ).toMatchObject({ fn: "announcement_readers", order: ["person asc"] });
  });

  it("takes PostgREST's statement for the read: its shape, its table or function, the most called", () => {
    const query = table("payFirst");
    expect(
      statementFor(query, [
        { query: "select set_config($1, $2, $3)", calls: 90 },
        { query: 'SELECT * FROM "public"."time_entries"', calls: 80 },
        { query: `${kept} -- once`, calls: 1 },
        { query: kept, calls: 3 },
      ]),
    ).toBe(kept);
    expect(statementFor(query, [{ query: "select 1", calls: 1 }])).toBeNull();
    expect(
      statementFor(queryOf("chatVersionWorker", INPUTS) as Query, [
        {
          query: `WITH pgrst_source AS (SELECT "public"."chat_version"("business" := $1) pgrst_scalar) SELECT 1`,
          calls: 2,
        },
      ]),
    ).toContain("chat_version");
  });
});

describe("what EXPLAIN's JSON says", () => {
  const plan: PlanNode = {
    "Node Type": "Aggregate",
    "Actual Rows": 1,
    "Actual Loops": 1,
    "Shared Hit Blocks": 5_000,
    "Shared Read Blocks": 12,
    Plans: [
      {
        "Node Type": "Limit",
        "Actual Rows": 1000,
        "Actual Loops": 1,
        Plans: [
          {
            "Node Type": "Nested Loop",
            "Actual Rows": 27_000,
            "Actual Loops": 1,
            Plans: [
              {
                "Node Type": "Index Scan",
                "Relation Name": "time_entries",
                "Index Name": "time_entries_business_clock_idx",
                "Actual Rows": 27_000,
                "Actual Loops": 1,
                "Rows Removed by Filter": 3_000,
                Filter:
                  "((cancelled_at IS NULL) AND (private.can_read_hours(business_id) OR (user_id = auth.uid())))",
              },
              {
                "Node Type": "Aggregate",
                "Actual Rows": 1,
                "Actual Loops": 27_000,
                Plans: [
                  {
                    "Node Type": "Bitmap Heap Scan",
                    "Relation Name": "time_breaks",
                    "Actual Rows": 0.8,
                    "Actual Loops": 27_000,
                    "Rows Removed by Index Recheck": 0.2,
                    Plans: [
                      {
                        "Node Type": "Bitmap Index Scan",
                        "Index Name": "time_breaks_entry_id_idx",
                        "Actual Rows": 1,
                        "Actual Loops": 27_000,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it("reads its rows: the page returned, the rows examined by every scan and loop, a bitmap's index part not twice", () => {
    expect(returnedOf(plan)).toBe(1000);
    const { examined, scans } = examinedOf(plan);
    // 30,000 by the index scan, and 1 a loop by the breaks' heap scan.
    expect(examined).toBe(30_000 + 27_000);
    expect(scans.map((scan) => scan.relation)).toEqual([
      "time_entries",
      "time_breaks",
    ]);
    expect(scans[0]).toEqual({
      node: "Index Scan",
      relation: "time_entries",
      index: "time_entries_business_clock_idx",
      examined: 30_000,
    });
    // A function's rows, with no Limit; or the top node's.
    expect(
      returnedOf({
        "Node Type": "Result",
        "Actual Rows": 1,
        Plans: [{ "Node Type": "Function Scan", "Actual Rows": 285 }],
      }),
    ).toBe(285);
    expect(returnedOf({ "Node Type": "Result", "Actual Rows": 1 })).toBe(1);
  });

  it("estimates the helpers' calls from each filter naming one, every row it evaluated", () => {
    expect(
      helpersNamed("(private.a(x) OR auth.uid() = y OR private.a(z))"),
    ).toEqual(["private.a", "auth.uid"]);
    // 30,000 rows evaluated, two helpers named.
    expect(helpersOf(plan)).toEqual({
      calls: 60_000,
      top: [
        { name: "private.can_read_hours", calls: 30_000 },
        { name: "auth.uid", calls: 30_000 },
      ],
    });
  });

  it("reads its answer as postgres.js hands it, text or parsed, and refuses one with no plan", () => {
    const json = [
      { Plan: plan, "Planning Time": 1.2, "Execution Time": 820.5 },
    ];
    expect(explainedOf(json)["Execution Time"]).toBe(820.5);
    expect(explainedOf(JSON.stringify(json)).Plan["Node Type"]).toBe(
      "Aggregate",
    );
    expect(() => explainedOf([{}])).toThrow("no plan");
    expect(() => explainedOf(null)).toThrow("no plan");
  });

  it("reads a role's timeout in Postgres's units, none for nothing or 0", () => {
    expect(timeoutMs("8s")).toBe(8_000);
    expect(timeoutMs("8000")).toBe(8_000);
    expect(timeoutMs("8000ms")).toBe(8_000);
    expect(timeoutMs("1min")).toBe(60_000);
    expect(timeoutMs("2h")).toBe(7_200_000);
    expect(timeoutMs("0")).toBeNull();
    expect(timeoutMs(null)).toBeNull();
    expect(timeoutMs("soon")).toBeNull();
  });

  it("finds the last page the app reads, a page of 1,000 until one comes back short", () => {
    expect(lastPageOf(0)).toEqual({ offset: 0, pages: 1 });
    expect(lastPageOf(999)).toEqual({ offset: 0, pages: 1 });
    // A whole page asks for one more, which comes back empty.
    expect(lastPageOf(1000)).toEqual({ offset: 1000, pages: 2 });
    expect(lastPageOf(26_431)).toEqual({ offset: 26_000, pages: 27 });
  });
});

describe("a read's bands (the plan's 2.6)", () => {
  const part = (over: Partial<PlanResult>): PlanResult => ({
    kind: "plan",
    read: "payLast",
    viewer: "accountant",
    business: "scale",
    page: 27,
    pages: 27,
    returned: 431,
    examined: 27_000,
    ownRows: null,
    hit: 1,
    readBlocks: 0,
    planningMs: 1,
    executionMs: 900,
    helpers: { mode: "estimated", calls: 0, top: [] },
    scans: [
      { node: "Index Scan", relation: "x", index: null, examined: 27_000 },
    ],
    timeoutMs: 8_000,
    rest: null,
    shape: { matches: null, differences: [], why: null },
    ...over,
  });

  it("are the plan's: 50 / 250 ms a statement, 1.5 / 10 examined for each returned, the neighbour 2 / 10 times its own", () => {
    expect(PLAN_BANDS.statement).toMatchObject({ fine: 50, broken: 250 });
    expect(PLAN_BANDS.examined).toMatchObject({ fine: 1.5, broken: 10 });
    expect(PLAN_BANDS.neighbour).toMatchObject({ fine: 2, broken: 10 });
    expect(planBands(part({}))).toEqual([
      { metric: "statement", value: 900, band: "broken" },
      { metric: "examined", value: 27_000 / 431, band: "broken" },
    ]);
    // A function's plan shows no scan: its time alone.
    expect(planBands(part({ scans: [], executionMs: 3 }))).toEqual([
      { metric: "statement", value: 3, band: "ok" },
    ]);
    // The neighbour against its own rows.
    expect(
      planBands(
        part({
          business: "neighbour",
          ownRows: 900,
          examined: 1_200,
          returned: 900,
          executionMs: 4,
        }),
      ).find((one) => one.metric === "neighbour"),
    ).toEqual({ metric: "neighbour", value: 1_200 / 900, band: "ok" });
  });
});

describe("each read as its viewer, nothing kept (./explain.ts, ./db.measure.ts)", () => {
  it("reads under RLS as packages/db/employee-files.db.test.ts does: the claims, then the role, the plan's own timeout before it", () => {
    const explain = read("measure/explain.ts");
    const body = explain.slice(
      explain.indexOf("export async function explainAs("),
      explain.indexOf("/** Rows a statement counts"),
    );
    const at = (text: string) => {
      const found = body.indexOf(text);
      expect(found, text).toBeGreaterThan(0);
      return found;
    };
    const timeout = at("set local statement_timeout");
    const track = at("if (exact) await tx`set local track_functions = 'all'`;");
    const claims = at("select set_config('request.jwt.claims'");
    const role = at("await tx`set local role authenticated`;");
    const plan = at(
      ["`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) $", "{statement.text}`"].join(
        "",
      ),
    );
    // Both settings as postgres, before the role takes them away.
    expect(timeout).toBeLessThan(role);
    expect(track).toBeLessThan(role);
    expect(claims).toBeLessThan(role);
    expect(role).toBeLessThan(plan);
    expect(read("packages/db/employee-files.db.test.ts")).toContain(
      "await tx`set local role authenticated`;",
    );
    // Every plan in a transaction rolled back, or a savepoint undone.
    expect(explain).toMatch(
      /await sql\.begin\(async \(tx\) => \{\n\s*value = await run\(tx\);\n\s*throw new Undone\(\);/,
    );
    expect(explain).toMatch(
      /await tx\.savepoint\(async \(sp\) => \{\n\s*value = await run\(sp\);\n\s*throw new Undone\(\);/,
    );
  });

  it("asks PostgREST each read as its viewer on the stack itself, and never prints a token", () => {
    const spec = read("measure/db.measure.ts");
    expect(spec).toContain(
      "createClient(DIRECT_SUPABASE_URL, publishableKey, {",
    );
    expect(spec).toContain(
      ["global: { headers: { Authorization: `Bearer $", "{token}` } },"].join(
        "",
      ),
    );
    expect(spec).not.toMatch(/console\.\w+\([^)]*token/i);
    expect(spec).not.toMatch(/\bnewPage\(|\bnewContext\(/);
    // As the database: within a transaction rolled back, never a write.
    expect(spec).toContain("const within = rolledBackIn(sql);");
    expect(spec).not.toMatch(/\b(insert into|update public|delete from)\b/i);
    // The neighbour's owner reads none of the test business's rows.
    expect(spec).toContain('check: "neighbourIsolated",');
    expect(spec).toContain('check: "plansShape",');
    for (const lang of ["he", "en"] as const) {
      for (const check of ["neighbourIsolated", "plansShape"]) {
        expect(WORDS[lang].checks, check).toHaveProperty(check);
      }
      for (const why of ["noStatements", "notKept", "noSession"]) {
        expect(WORDS[lang].untested, why).toHaveProperty(why);
      }
      expect(WORDS[lang].writeTests).toHaveProperty("database");
    }
  });

  it("prints the same reads in the CI database job at 30, never asserted and never stopping it", () => {
    const ci = read("measure/scale/scale.db.test.ts");
    expect(ci).toContain(
      "plans = await planLinesAt(tx, s, new Date(s.anchor)).catch(",
    );
    expect(ci).toContain("for (const line of plans) note(line);");
    const explain = read("measure/explain.ts");
    const lines = explain.slice(
      explain.indexOf("export async function planLinesAt("),
    );
    expect(lines).toContain("const within = undoneIn(tx);");
    expect(lines).toMatch(/try \{\n\s*const plan = await planOf\(/);
    expect(lines).toContain("not planned (");
  });
});
