import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ACTIVITY_PAGE_SIZE, ROUTINE_ACTIONS } from "@domain/activity";
import { describe, expect, it } from "vitest";
import { PLAN_BANDS } from "./budgets";
import {
  afterFilters,
  arrayOf,
  BELL_HELPER_CALLS_A_GROUP,
  bellHelperFailures,
  CHAT_PAGE_ROWS,
  callsBetween,
  countOf,
  embeddedOf,
  examinedOf,
  explainedOf,
  FEED_CURSOR_OFFSET,
  helpersNamed,
  helpersOf,
  lastPageOf,
  orText,
  outerReadOf,
  ownRowsOf,
  PAY_HELPER_CALLS,
  PAY_PAGES,
  type PlanNode,
  payHelperFailures,
  planBands,
  plansShapeCheck,
  type Query,
  queryOf,
  quotedList,
  READS,
  type ReadInputs,
  returnedOf,
  STAMP_HELPER_CALLS,
  STAMP_READS,
  selectOf,
  shapeDifferences,
  shapeOf,
  sourceOf,
  sqlOf,
  stampHelperFailures,
  statementFor,
  type TableQuery,
  TO_CONFIRM_COUNT_HELPER_CALLS,
  TO_CONFIRM_GROUPS,
  timeoutMs,
  toConfirmCountFailures,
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
  offsets: { toConfirmLast: 2_000 },
  cursors: {
    payLast: {
      clockIn: "2026-11-20T05:52:13.123456+00:00",
      id: "00000000-0000-4000-8000-0000000065a8",
    },
  },
  corrected: ["e1", "e2"],
  week: "w1",
  announcement: "m1",
  feedCursor: 1234,
  team: {
    conversation: "c1",
    since: "2026-11-30T09:59:50.123456Z",
  },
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
    // getTimeEntries (fix F4): the open ones that started before the span,
    // then what starts in it, live shifts, by keyset pages by clock_in, id.
    const between = (from: string, to: string) =>
      clock.slice(clock.indexOf(from), clock.indexOf(to));
    const span = between(
      "async function entryRowsStartingIn(",
      "async function openEntryRows(",
    );
    for (const line of [
      '.eq("business_id", businessId)',
      '.is("cancelled_at", null)',
      '.gte("clock_in", from.toISOString())',
      '.lt("clock_in", to.toISOString());',
      'query = query.gte("clock_in", next.from).or(next.or);',
      'return query.order("clock_in").order("id").limit(PAGE_ROWS);',
    ]) {
      expect(span, line).toContain(line);
    }
    const open = between(
      "async function openEntryRows(",
      "export async function getEntriesStartingIn(",
    );
    for (const line of [
      '.is("cancelled_at", null)',
      '.is("clock_out", null);',
      'if (before) query = query.lt("clock_in", before.toISOString());',
      'query = query.gte("clock_in", next.from).or(next.or);',
      'return query.order("clock_in").order("id").limit(PAGE_ROWS);',
    ]) {
      expect(open, line).toContain(line);
    }
    const entries = between(
      "export async function getTimeEntries(",
      "export async function getTimeEntry(",
    );
    expect(entries).toContain("openEntryRows(businessId, before, userId),");
    expect(entries).toContain(
      "entryRowsStartingIn(businessId, from, to, userId),",
    );
    expect(clock).toContain(
      ["or: `clock_in.gt.$", "{after.clock_in},id.gt.$", "{after.id}`,"].join(
        "",
      ),
    );
    expect(clock).toContain("from: after.clock_in,");
    // The window's first page: from its start, no `or`, a page of 1000.
    const pay = table("payFirst");
    expect(pay.filters.some((filter) => filter.op === "or")).toBe(false);
    expect(pay.filters).toContainEqual({
      op: "gte",
      column: "clock_in",
      value: INPUTS.window.from,
    });
    expect(pay.filters).toContainEqual({
      op: "lt",
      column: "clock_in",
      value: INPUTS.window.to,
    });
    expect(pay.range).toBeNull();
    expect(pay.limit).toBe(1000);
    expect(pay.after).toBeUndefined();
    // Its last page: after the row before it, as afterEntryFilters writes it.
    const last = table("payLast");
    const cursor = INPUTS.cursors.payLast;
    if (!cursor) throw new Error("no cursor");
    expect(last.range).toBeNull();
    expect(last.after).toEqual(afterFilters(cursor));
    const or = last.after?.find((filter) => filter.op === "or");
    expect(or?.op === "or" ? orText(or.any) : null).toBe(
      `clock_in.gt.${cursor.clockIn},id.gt.${cursor.id}`,
    );
    // With no cursor (a window of one page) the last page is the first.
    expect(
      queryOf("payLast", { ...INPUTS, cursors: { payLast: null } }),
    ).toEqual(table("payFirst"));
    // Today's open entries, now to now: the open ones before now alone.
    const now = table("open");
    expect(now.filters).toContainEqual({
      op: "lt",
      column: "clock_in",
      value: INPUTS.now,
    });
    expect(now.filters).toContainEqual({
      op: "is",
      column: "clock_out",
      value: null,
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
    // Its cursor is the fourth page's last row, whatever a page holds.
    expect(FEED_CURSOR_OFFSET).toBe(4 * ACTIVITY_PAGE_SIZE - 1);
    expect(read("measure/explain.ts")).toContain(
      ["offset $", "{FEED_CURSOR_OFFSET} limit 1`;"].join(""),
    );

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

    // The bell and the Home tab: counted in the database since fix F2, the
    // reader's own by their session, with no argument; page by page in the
    // function's order, so past max_rows none is cut off.
    const session = read("packages/db/session.ts");
    expect(session).toMatch(
      /readAllPages\(\(first, last\) =>\n\s*supabase\n\s*\.rpc\("unread_counts"\)\n\s*\.order\("business_id"\)\n\s*\.order\("kind"\)\n\s*\.range\(first, last\),/,
    );
    const bell = queryOf("bell", INPUTS);
    expect(bell).toEqual({
      kind: "rpc",
      fn: "unread_counts",
      args: {},
      setReturning: true,
      order: [
        { column: "business_id", ascending: true },
        { column: "kind", ascending: true },
      ],
      range: { first: 0, last: 999 },
    });
    // The neighbour's owner asks the same; whose it is, is who asks.
    expect(queryOf("neighbourBell", INPUTS)).toEqual(bell);

    // The clock line's count on Today: counted in the database since fix
    // F6, the business and the start of last month as the app passes them,
    // with no order or range (at most four groups).
    expect(read("packages/db/time-clock.ts")).toMatch(
      /\.rpc\("entries_to_confirm_counts", \{\n\s*business: businessId,\n\s*since: since\.toISOString\(\),\n\s*\}\);/,
    );
    expect(queryOf("toConfirmCount", INPUTS)).toEqual({
      kind: "rpc",
      fn: "entries_to_confirm_counts",
      args: {
        business: { value: INPUTS.scale, type: "uuid" },
        since: { value: INPUTS.since, type: "timestamptz" },
      },
      setReturning: true,
      order: [],
      range: null,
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

  it("call the team group's sync as the burst's poll asks /chat-sync (fix F13): the stamp, the page since the look before the cursor, and the three in one read", () => {
    const chat = read("packages/db/chat.ts");
    // getConversationStamp: the reader's own stamp, one row.
    expect(chat).toMatch(
      /\.rpc\("chat_stamp", \{\n\s*business: businessId,\n\s*conversation: conversationId\.toLowerCase\(\),\n\s*\}\)\n\s*\.maybeSingle\(\);/,
    );
    // getMessages: after the look's start when asked with `since`, a page.
    const page = chat.slice(chat.indexOf("export async function getMessages("));
    expect(page).toMatch(
      /rpc\("chat_page", \{\n\s*business: businessId,\n\s*conversation: conversationId\.toLowerCase\(\),/,
    );
    expect(page).toMatch(/\.\.\.\(since\n\s*\? \{ after_at: since \}/);
    expect(page).toContain(
      "page_limit: Math.min(Math.max(limit, 1), CHAT_PAGE_SIZE),",
    );
    expect(chat).toContain(`export const CHAT_PAGE_SIZE = ${CHAT_PAGE_ROWS};`);
    // readChatSync: the three at once, with the page's own arguments.
    const sync = chat.slice(
      chat.indexOf("export async function readChatSync("),
    );
    expect(sync).toMatch(
      /rpc\("chat_sync", \{\n\s*business: businessId,\n\s*conversation: conversationId\.toLowerCase\(\),\n\s*\.\.\.\(since\n\s*\? \{ after_at: since \}/,
    );
    expect(sync).toContain("page_limit: CHAT_PAGE_SIZE,");
    expect(read("app/chat-sync/route.ts")).toMatch(
      /await readChatSync\(\{\n\s*businessId,\n\s*conversationId,\n\s*after,\n\s*since,\n\s*\}\);/,
    );
    // The route looks again from the look's start when the screen says how
    // many it holds there (`n`), as the burst's poll does.
    expect(read("app/chat-sync/route.ts")).toContain(
      "after && query.held !== null ? syncWindowStart(after.at) : null;",
    );
    expect(read("measure/bursts.ts")).toContain(
      "held: heldInWindow(open.messages, after),",
    );
    expect(read("measure/explain.ts")).toContain(
      "since: team.newest === null ? null : syncWindowStart(team.newest),",
    );

    const stamp = {
      kind: "rpc",
      fn: "chat_stamp",
      args: {
        business: { value: INPUTS.scale, type: "uuid" },
        conversation: { value: "c1", type: "uuid" },
      },
      setReturning: true,
      order: [],
      range: null,
    };
    expect(queryOf("chatStampWorker", INPUTS)).toEqual(stamp);
    // The manager's is the same ask; who moderates is who asks.
    expect(queryOf("chatStampManager", INPUTS)).toEqual(stamp);
    expect(queryOf("chatPageWorker", INPUTS)).toEqual({
      kind: "rpc",
      fn: "chat_page",
      args: {
        business: { value: INPUTS.scale, type: "uuid" },
        conversation: { value: "c1", type: "uuid" },
        after_at: { value: INPUTS.team?.since, type: "timestamptz" },
        page_limit: { value: "50", type: "integer" },
      },
      setReturning: true,
      order: [],
      range: null,
    });
    // The three in one (chat_sync): the page's arguments, one jsonb.
    const page50 = queryOf("chatPageWorker", INPUTS);
    for (const key of ["chatSyncWorker", "chatSyncManager"] as const) {
      expect(queryOf(key, INPUTS), key).toEqual({
        kind: "rpc",
        fn: "chat_sync",
        args: page50?.kind === "rpc" ? page50.args : null,
        setReturning: false,
        order: [],
        range: null,
      });
    }
    // A team group with no message: the newest page, with no cursor.
    const empty = queryOf("chatPageWorker", {
      ...INPUTS,
      team: { conversation: "c1", since: null },
    });
    expect(empty?.kind === "rpc" ? Object.keys(empty.args) : null).toEqual([
      "business",
      "conversation",
      "page_limit",
    ]);
    // The reads as the burst's viewers: a worker, and a manager for the
    // stamp, which asks who moderates.
    expect(
      READS.filter((one) => /^chat(Stamp|Page|Sync)/.test(one.key)).map(
        (one) => [one.key, one.viewer],
      ),
    ).toEqual([
      ["chatStampWorker", "worker"],
      ["chatStampManager", "scheduler"],
      ["chatPageWorker", "worker"],
      ["chatSyncWorker", "worker"],
      ["chatSyncManager", "scheduler"],
    ]);
  });

  it("leave a read out when what it points at is missing", () => {
    const none = {
      ...INPUTS,
      corrected: [],
      week: null,
      announcement: null,
      feedCursor: null,
      team: null,
      viewers: { ...INPUTS.viewers, scheduler: null, neighbourOwner: null },
    };
    for (const key of [
      "corrections",
      "weekShifts",
      "readers",
      "feedFifth",
      "bell",
      "neighbourBell",
      "chatStampWorker",
      "chatStampManager",
      "chatPageWorker",
      "chatSyncWorker",
      "chatSyncManager",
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
  it("is the window's last page as PostgREST writes it: its CTE, the embedded breaks, the filters and the keyset's as parameters, the order and the limit", () => {
    const { text, params } = sqlOf(table("payLast"));
    expect(text.startsWith("WITH pgrst_source AS (SELECT ")).toBe(true);
    expect(text).toContain(
      'FROM "public"."time_entries" LEFT JOIN LATERAL ( SELECT json_agg("time_entries_time_breaks_1")::jsonb',
    );
    expect(text).toContain(
      'WHERE "time_breaks_1"."entry_id" = "public"."time_entries"."id"',
    );
    expect(text).toContain(
      'WHERE "public"."time_entries"."business_id" = $1 AND "public"."time_entries"."cancelled_at" IS NULL AND "public"."time_entries"."clock_in" >= $2 AND "public"."time_entries"."clock_in" < $3 AND "public"."time_entries"."clock_in" >= $4 AND ("public"."time_entries"."clock_in" > $5 OR "public"."time_entries"."id" > $6)',
    );
    // No offset: the page starts after the row before it (fix F4).
    expect(text).toContain(
      'ORDER BY "public"."time_entries"."clock_in" ASC, "public"."time_entries"."id" ASC LIMIT 1000 OFFSET 0',
    );
    expect(text).toContain("coalesce(json_agg(_postgrest_t), '[]') AS body");
    const cursor = INPUTS.cursors.payLast;
    expect(params).toEqual([
      INPUTS.scale,
      INPUTS.window.from,
      INPUTS.window.to,
      cursor?.clockIn,
      cursor?.clockIn,
      cursor?.id,
    ]);
    // The open ones before now: their own read, through the open index.
    expect(sqlOf(table("open")).text).toContain(
      'WHERE "public"."time_entries"."business_id" = $1 AND "public"."time_entries"."cancelled_at" IS NULL AND "public"."time_entries"."clock_out" IS NULL AND "public"."time_entries"."clock_in" < $2 ORDER BY',
    );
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

  it("calls a function alone in the CTE by its arguments' names, its order and page on the read of its rows, as PostgREST does", () => {
    const version = sqlOf(queryOf("chatVersionManager", INPUTS) as Query);
    expect(version.text).toContain(
      'WITH pgrst_source AS (SELECT "public"."chat_version"("business" := $1::uuid) AS pgrst_scalar)',
    );
    expect(version.text).toContain(
      'FROM ( SELECT "chat_version".* FROM "pgrst_source" AS "chat_version" LIMIT 1000 OFFSET 0 ) _postgrest_t',
    );
    expect(version.params).toEqual([INPUTS.scale]);
    const readers = sqlOf(queryOf("readers", INPUTS) as Query);
    expect(readers.text).toContain(
      'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."announcement_readers"("message" := $1::uuid) pgrst_call)',
    );
    expect(readers.text).toContain(
      'FROM ( SELECT "announcement_readers".* FROM "pgrst_source" AS "announcement_readers" ORDER BY "announcement_readers"."person" ASC LIMIT 1000 OFFSET 0 ) _postgrest_t',
    );
    // The bell's counts (fix F2): a set with no arguments, its first page in
    // the function's order.
    const bell = sqlOf(queryOf("bell", INPUTS) as Query);
    expect(bell.text).toContain(
      'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."unread_counts"() pgrst_call)',
    );
    expect(bell.text).toContain(
      'FROM ( SELECT "unread_counts".* FROM "pgrst_source" AS "unread_counts" ORDER BY "unread_counts"."business_id" ASC, "unread_counts"."kind" ASC LIMIT 1000 OFFSET 0 ) _postgrest_t',
    );
    expect(bell.params).toEqual([]);
    // One jsonb with no arguments: a scalar too, never a set's call.
    const storage = sqlOf(queryOf("storage", INPUTS) as Query).text;
    expect(storage).toContain(
      'WITH pgrst_source AS (SELECT "public"."admin_storage"() AS pgrst_scalar)',
    );
    expect(storage).not.toContain("pgrst_call.*");
    // The team group's stamp and page (fix F13): sets with no order of their
    // own, max_rows on them; a time and a count cast as the function takes
    // them.
    const stamp = sqlOf(queryOf("chatStampWorker", INPUTS) as Query);
    expect(stamp.text).toContain(
      'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."chat_stamp"("business" := $1::uuid, "conversation" := $2::uuid) pgrst_call)',
    );
    expect(stamp.text).toContain(
      'FROM ( SELECT "chat_stamp".* FROM "pgrst_source" AS "chat_stamp" LIMIT 1000 OFFSET 0 ) _postgrest_t',
    );
    expect(stamp.params).toEqual([INPUTS.scale, "c1"]);
    const page = sqlOf(queryOf("chatPageWorker", INPUTS) as Query);
    expect(page.text).toContain(
      'WITH pgrst_source AS (SELECT pgrst_call.* FROM "public"."chat_page"("business" := $1::uuid, "conversation" := $2::uuid, "after_at" := $3::timestamptz, "page_limit" := $4::integer) pgrst_call)',
    );
    expect(page.params).toEqual([INPUTS.scale, "c1", INPUTS.team?.since, "50"]);
    // The three in one: a scalar, as chat_version is.
    const sync = sqlOf(queryOf("chatSyncWorker", INPUTS) as Query);
    expect(sync.text).toContain(
      'WITH pgrst_source AS (SELECT "public"."chat_sync"("business" := $1::uuid, "conversation" := $2::uuid, "after_at" := $3::timestamptz, "page_limit" := $4::integer) AS pgrst_scalar)',
    );
    expect(sync.params).toEqual(page.params);
    // A table's read is all in the CTE, read again as it is.
    expect(sqlOf(table("payFirst")).text).toContain(
      "FROM ( SELECT * FROM pgrst_source ) _postgrest_t",
    );
  });

  it("counts a read's rows with no page, the paged reads' totals", () => {
    const { text, params } = countOf(table("neighbourEntries"));
    expect(text).toBe(
      'SELECT count(*)::int AS n FROM "public"."time_entries" WHERE "public"."time_entries"."business_id" = $1 AND "public"."time_entries"."cancelled_at" IS NULL AND "public"."time_entries"."clock_in" >= $2 AND "public"."time_entries"."clock_in" < $3',
    );
    expect(params[0]).toBe(INPUTS.neighbour);
    // A keyset page's count is its read's: the cursor counts nothing away.
    expect(countOf(table("payLast"))).toEqual(countOf(table("payFirst")));
    expect(countOf(table("feedFirst")).text).not.toMatch(/LIMIT/);
  });

  it("counts every row the neighbour has in what a read touches: its table's by whose they are alone, and their embedded rows", () => {
    // The window: all its entries, none of the read's months, and their breaks.
    const entries = ownRowsOf(table("neighbourEntries"));
    expect(entries.text).toBe(
      'SELECT ((SELECT count(*) FROM "public"."time_entries" WHERE "public"."time_entries"."business_id" = $1) + (SELECT count(*) FROM "public"."time_breaks" WHERE "time_breaks"."entry_id" IN (SELECT "public"."time_entries"."id" FROM "public"."time_entries" WHERE "public"."time_entries"."business_id" = $1)))::int AS n',
    );
    expect(entries.params).toEqual([INPUTS.neighbour]);
    // The feed: its whole log, the routine rows its filter leaves out included.
    const feed = ownRowsOf(table("neighbourFeed"));
    expect(feed.text).toBe(
      'SELECT (SELECT count(*) FROM "public"."audit_log" WHERE "public"."audit_log"."business_id" = $1)::int AS n',
    );
    expect(feed.text).not.toContain("action");
    // The bell is a function's count since fix F2: none of its rows to
    // count, so it has none of its own (`ownRows` null).
    expect(queryOf("neighbourBell", INPUTS)?.kind).toBe("rpc");
    // Whose the rows are is the business's alone: no other filter says it.
    expect(() =>
      ownRowsOf({
        ...table("neighbourFeed"),
        filters: [{ op: "eq", column: "user_id", value: "n" }],
      }),
    ).toThrow("no filter says whose");
    expect(() => ownRowsOf({ ...table("neighbourFeed"), filters: [] })).toThrow(
      "no filter says whose",
    );
    // explain.ts counts the neighbour's against these, not its filter's rows.
    expect(read("measure/explain.ts")).toContain(
      "? await counted(within, ownRowsOf(query))",
    );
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
    WHERE  "public"."time_entries"."business_id" = $1 AND  "public"."time_entries"."cancelled_at" IS NULL AND  "public"."time_entries"."clock_in" >= $2 AND  "public"."time_entries"."clock_in" < $3
    ORDER BY "public"."time_entries"."clock_in" ASC, "public"."time_entries"."id" ASC LIMIT $4 OFFSET $5 )
  SELECT $8::bigint AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, coalesce(json_agg(_postgrest_t), $9) AS body FROM ( SELECT * FROM pgrst_source ) _postgrest_t`;

  it("reads the copy's and PostgREST's alike: the table, its embed, the WHERE's columns, the order, the range", () => {
    const mine = shapeOf(sqlOf(table("payFirst")).text);
    expect(mine).toEqual({
      fn: null,
      main: "time_entries",
      embeds: ["time_breaks"],
      where: ["business_id", "cancelled_at", "clock_in"],
      order: ["clock_in asc", "id asc"],
      limit: true,
      offset: true,
    });
    expect(shapeDifferences(mine, shapeOf(kept))).toEqual([]);
    // The last page, after the row before it: the keyset's id in the WHERE.
    const keyset = kept.replace(
      '"public"."time_entries"."clock_in" < $3',
      '"public"."time_entries"."clock_in" < $3 AND  "public"."time_entries"."clock_in" >= $10 AND ( "public"."time_entries"."clock_in" > $11 OR  "public"."time_entries"."id" > $12)',
    );
    expect(shapeOf(sqlOf(table("payLast")).text).where).toEqual([
      "business_id",
      "cancelled_at",
      "clock_in",
      "id",
    ]);
    expect(
      shapeDifferences(shapeOf(sqlOf(table("payLast")).text), shapeOf(keyset)),
    ).toEqual([]);
    expect(
      shapeDifferences(shapeOf(sqlOf(table("payFirst")).text), shapeOf(keyset)),
    ).toHaveLength(1);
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
          'IS NULL AND  "public"."time_entries"."clock_in" >= $2',
          'IS NULL AND "public"."time_entries"."user_id" = $10 AND "public"."time_entries"."clock_in" >= $2',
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

  /**
   * PostgREST's own for a function, as pg_stat_statements keeps it:
   * supabase-js calls it with a POST and a JSON body, so the arguments come
   * from the body (`pgrst_payload`, `pgrst_body`), the call is a lateral of
   * its own (`pgrst_call`), and the order and page (`max_rows`'s too) are
   * on the read of the CTE's rows after it.
   */
  const tail = (fn: string, order: string) =>
    ` SELECT $5::bigint AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, coalesce(json_agg(_postgrest_t), $6) AS body, nullif(current_setting($7, $8), $9) AS response_headers FROM (SELECT "${fn}".* FROM "pgrst_source" AS "${fn}"  ${order} LIMIT $3 OFFSET $4 ) _postgrest_t`;
  const scalarKept = `WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "business" FROM json_to_record(pgrst_payload.json_data) AS _("business" uuid) LIMIT $2) pgrst_body , LATERAL (SELECT "public"."chat_version"("business" := pgrst_body."business") pgrst_scalar) pgrst_call)${tail("chat_version", "")}`;
  const setKept = `WITH pgrst_source AS (SELECT pgrst_call.* FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "message" FROM json_to_record(pgrst_payload.json_data) AS _("message" uuid) LIMIT $2) pgrst_body , LATERAL "public"."announcement_readers"("message" := pgrst_body."message") pgrst_call)${tail("announcement_readers", 'ORDER BY "announcement_readers"."person" ASC')}`;
  // No arguments (`KeyParams []`): no body read, the scalar's call alone.
  const noArgsKept = `WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT "public"."admin_storage"() pgrst_scalar) pgrst_call)${tail("admin_storage", "")}`;
  // The team group's stamp and page (fix F13): sets read with no order, a
  // time and a count among the page's arguments.
  const stampKept = `WITH pgrst_source AS (SELECT pgrst_call.* FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "business", "conversation" FROM json_to_record(pgrst_payload.json_data) AS _("business" uuid, "conversation" uuid) LIMIT $2) pgrst_body , LATERAL "public"."chat_stamp"("business" := pgrst_body."business", "conversation" := pgrst_body."conversation") pgrst_call)${tail("chat_stamp", "")}`;
  const syncKept = `WITH pgrst_source AS (SELECT pgrst_call.pgrst_scalar FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "after_at", "business", "conversation", "page_limit" FROM json_to_record(pgrst_payload.json_data) AS _("after_at" timestamp with time zone, "business" uuid, "conversation" uuid, "page_limit" integer) LIMIT $2) pgrst_body , LATERAL (SELECT "public"."chat_sync"("business" := pgrst_body."business", "conversation" := pgrst_body."conversation", "after_at" := pgrst_body."after_at", "page_limit" := pgrst_body."page_limit") pgrst_scalar) pgrst_call)${tail("chat_sync", "")}`;
  const pageKept = `WITH pgrst_source AS (SELECT pgrst_call.* FROM (SELECT $1 AS json_data) pgrst_payload, LATERAL (SELECT "after_at", "business", "conversation", "page_limit" FROM json_to_record(pgrst_payload.json_data) AS _("after_at" timestamp with time zone, "business" uuid, "conversation" uuid, "page_limit" integer) LIMIT $2) pgrst_body , LATERAL "public"."chat_page"("business" := pgrst_body."business", "conversation" := pgrst_body."conversation", "after_at" := pgrst_body."after_at", "page_limit" := pgrst_body."page_limit") pgrst_call)${tail("chat_page", "")}`;

  it("reads a function's statement by the function anywhere in the CTE, its order and page on the read of its rows", () => {
    expect(shapeOf(scalarKept)).toEqual({
      fn: "chat_version",
      main: null,
      embeds: [],
      where: [],
      // One value: no order or page to compare, whatever max_rows writes.
      order: [],
      limit: false,
      offset: false,
    });
    expect(shapeOf(setKept)).toEqual({
      fn: "announcement_readers",
      main: null,
      embeds: [],
      where: [],
      order: ["person asc"],
      limit: true,
      offset: true,
    });
    expect(outerReadOf(setKept)).toContain(
      'FROM "pgrst_source" AS "announcement_readers"',
    );
    expect(outerReadOf("SELECT 1")).toBe("");
    // The copy's of each, alike PostgREST's.
    const copied = (key: Parameters<typeof queryOf>[0]) =>
      shapeOf(sqlOf(queryOf(key, INPUTS) as Query).text);
    expect(
      shapeDifferences(copied("chatVersionManager"), shapeOf(scalarKept)),
    ).toEqual([]);
    expect(shapeDifferences(copied("readers"), shapeOf(setKept))).toEqual([]);
    expect(shapeOf(noArgsKept)).toEqual({
      fn: "admin_storage",
      main: null,
      embeds: [],
      where: [],
      order: [],
      limit: false,
      offset: false,
    });
    expect(shapeDifferences(copied("storage"), shapeOf(noArgsKept))).toEqual(
      [],
    );
    // Copied as a set's call, it would read a page PostgREST never ran.
    const asSet = {
      ...(queryOf("storage", INPUTS) as Query),
      setReturning: true,
    } as Query;
    expect(
      shapeDifferences(shapeOf(sqlOf(asSet).text), shapeOf(noArgsKept)),
    ).toEqual([
      "limit: copied true, PostgREST ran false",
      "offset: copied true, PostgREST ran false",
    ]);
    for (const key of ["weekShifts", "adminBusiness", "storage"] as const) {
      expect(copied(key)).toMatchObject({
        main: null,
        order: [],
        limit: false,
      });
    }
    // A function's read with its order lost is told apart.
    expect(
      shapeDifferences(
        copied("readers"),
        shapeOf(
          setKept.replace(/ORDER BY "announcement_readers"\."person" ASC/, ""),
        ),
      ),
    ).toEqual(['order: copied ["person asc"], PostgREST ran []']);
    // The CTE found by its name quoted too.
    expect(sourceOf('WITH "pgrst_source" AS (SELECT 1) SELECT 2')).toBe(
      "SELECT 1",
    );
  });

  it("copies the team group's stamp, page and sync as PostgREST runs them, and takes each its own statement (fix F13)", () => {
    const copied = (key: Parameters<typeof queryOf>[0]) =>
      shapeOf(sqlOf(queryOf(key, INPUTS) as Query).text);
    const set = (fn: string) => ({
      fn,
      main: null,
      embeds: [],
      where: [],
      order: [],
      // max_rows pages a set with no range of its own.
      limit: true,
      offset: true,
    });
    expect(shapeOf(stampKept)).toEqual(set("chat_stamp"));
    expect(shapeOf(pageKept)).toEqual(set("chat_page"));
    for (const key of ["chatStampWorker", "chatStampManager"] as const) {
      expect(shapeDifferences(copied(key), shapeOf(stampKept)), key).toEqual(
        [],
      );
    }
    expect(
      shapeDifferences(copied("chatPageWorker"), shapeOf(pageKept)),
    ).toEqual([]);
    // The three in one: one value, no order or page to compare.
    expect(shapeOf(syncKept)).toEqual({
      ...set("chat_sync"),
      limit: false,
      offset: false,
    });
    for (const key of ["chatSyncWorker", "chatSyncManager"] as const) {
      expect(shapeDifferences(copied(key), shapeOf(syncKept)), key).toEqual([]);
    }
    // Each read finds its own function's statement among the others.
    const kept = [
      { query: stampKept, calls: 1 },
      { query: pageKept, calls: 1 },
      { query: syncKept, calls: 3 },
      { query: scalarKept, calls: 9 },
    ];
    expect(statementFor(queryOf("chatSyncWorker", INPUTS) as Query, kept)).toBe(
      syncKept,
    );
    expect(
      statementFor(queryOf("chatStampWorker", INPUTS) as Query, kept),
    ).toBe(stampKept);
    expect(statementFor(queryOf("chatPageWorker", INPUTS) as Query, kept)).toBe(
      pageKept,
    );
    // PostgREST is sent the page's count as a number, as packages/db sends it.
    expect(read("measure/db.measure.ts")).toContain(
      'arg.type === "integer" ? Number(arg.value) : arg.value,',
    );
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
        { query: setKept, calls: 5 },
        { query: scalarKept, calls: 2 },
      ]),
    ).toBe(scalarKept);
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
                    // Postgres 17's: each loop's average as a whole row.
                    "Node Type": "Bitmap Heap Scan",
                    "Relation Name": "time_breaks",
                    "Actual Rows": 1,
                    "Actual Loops": 27_000,
                    "Rows Removed by Index Recheck": 0,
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
    const { examined, slack, scans } = examinedOf(plan);
    // 30,000 by the index scan, and 1 a loop by the breaks' heap scan.
    expect(examined).toBe(30_000 + 27_000);
    // That 1 a loop is a rounded average: up to half a row a loop off in
    // each of its two counts; the index scan ran once, exact.
    expect(slack).toBe(0.5 * 27_000 * 2);
    expect(
      examinedOf({
        "Node Type": "Seq Scan",
        "Actual Rows": 10,
        "Actual Loops": 1,
        "Rows Removed by Filter": 5,
      }).slack,
    ).toBe(0);
    expect(scans.map((scan) => scan.relation)).toEqual([
      "time_entries",
      "time_breaks",
    ]);
    // The breaks returned with the page: a loop's for each of its 1,000
    // rows, not those of the 26,000 rows its OFFSET skipped.
    expect(embeddedOf(plan, table("payFirst"))).toBe(1_000);
    expect(embeddedOf(plan, table("feedFirst"))).toBe(0);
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

  it("counts a read's exact helper calls as the transaction's after it less before it, since an undone savepoint keeps the reads' before it", () => {
    // The CI job's second read, in a savepoint of the same transaction.
    const before = new Map([
      ["private.is_member", 300],
      ["auth.uid", 300],
    ]);
    const after = new Map([
      ["private.is_member", 450],
      ["auth.uid", 300],
      ["private.can_read_hours", 20],
    ]);
    expect(callsBetween(before, after)).toEqual(
      new Map([
        ["private.is_member", 150],
        ["private.can_read_hours", 20],
      ]),
    );
    // A transaction of its own: nothing before.
    expect(callsBetween(new Map(), after)).toEqual(after);
    const explain = read("measure/explain.ts");
    expect(explain).toContain(
      "const before = exact ? await functionCalls(tx) : null;",
    );
    expect(explain).toContain(
      "functions: callsBetween(before, await functionCalls(tx)),",
    );
    // Read before the EXPLAIN, and after it.
    expect(explain.indexOf("const before = exact")).toBeLessThan(
      explain.indexOf("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)"),
    );
  });

  it("holds fix F4's pay window to its helper calls only when both pages were planned, the last after a row, and counted exactly", () => {
    const page = (
      read: Parameters<typeof queryOf>[0],
      helpers: PlanResult["helpers"],
      inputs: ReadInputs = INPUTS,
    ): Pick<PlanResult, "read" | "returned" | "helpers"> & {
      query: Query;
    } => {
      const query = queryOf(read, inputs);
      if (!query) throw new Error(`${read} reads nothing`);
      return {
        read,
        returned: read === "payFirst" ? 1000 : 31,
        helpers,
        query,
      };
    };
    const exact = (calls: number): PlanResult["helpers"] => ({
      mode: "exact",
      calls,
      top: [{ name: "private.clock_on_businesses", calls }],
    });
    const open = page("open", exact(9));
    expect(
      payHelperFailures([
        page("payFirst", exact(14)),
        open,
        page("payLast", exact(PAY_HELPER_CALLS)),
      ]),
    ).toEqual([]);
    // A page that threw, or found nothing, is never handed over: no plan
    // fails rather than passing with nothing checked.
    expect(payHelperFailures([page("payFirst", exact(14)), open])).toEqual([
      "payLast: not planned",
    ]);
    expect(payHelperFailures([])).toEqual([
      "payFirst: not planned",
      "payLast: not planned",
    ]);
    // A window of one page has no cursor, and its last page is the first
    // again: two plans of it would pass with the keyset's filters never
    // planned, so it fails, however few its calls.
    const onePage: ReadInputs = { ...INPUTS, cursors: { payLast: null } };
    expect(
      payHelperFailures([
        page("payFirst", exact(14)),
        page("payLast", exact(14), onePage),
      ]),
    ).toEqual(["payLast: the first page again, not a page after a row"]);
    // The estimate can't see the policies' sets: subplans whose filter
    // names no helper, 0 whether they ran once or once a row.
    const perRow: PlanNode = {
      "Node Type": "Index Scan",
      "Relation Name": "time_entries",
      "Actual Rows": 1000,
      "Actual Loops": 1,
      Filter:
        "((hashed SubPlan 1) AND ((hashed SubPlan 2) OR (hashed SubPlan 3)))",
      Plans: [
        { "Node Type": "ProjectSet", "Actual Rows": 1, "Actual Loops": 1000 },
      ],
    };
    const estimated = { mode: "estimated" as const, ...helpersOf(perRow) };
    expect(estimated.calls).toBe(0);
    expect(
      payHelperFailures([
        page("payFirst", estimated),
        page("payLast", exact(14)),
      ]),
    ).toEqual([
      "payFirst: helper calls estimated, which can't see the policies' sets",
    ]);
    // Counted exactly, past the cap: what it was and what called most.
    expect(
      payHelperFailures([
        page("payFirst", exact(7_174)),
        page("payLast", exact(PAY_HELPER_CALLS + 1)),
      ]),
    ).toEqual([
      "payFirst: 7174 helper calls for 1000 rows, more than 100 (private.clock_on_businesses 7174)",
      "payLast: 101 helper calls for 31 rows, more than 100 (private.clock_on_businesses 101)",
    ]);
    expect(PAY_PAGES).toEqual(
      READS.filter((one) => one.key.startsWith("pay")).map((one) => one.key),
    );
  });

  it("holds fix F2's bell to its helper calls once a group of lines, only when planned, counted exactly, and with lines enough to tell a group from a line", () => {
    const bell = (
      helpers: PlanResult["helpers"],
      read: Parameters<typeof queryOf>[0] = "bell",
    ): Pick<PlanResult, "read" | "helpers"> => ({ read, helpers });
    const exact = (calls: number): PlanResult["helpers"] => ({
      mode: "exact",
      calls,
      top: [{ name: "private.has_perm", calls }],
    });
    // The scheduler at 30: about 60 hours waiting and some who joined, in
    // three groups.
    const unread = { groups: 3, lines: 70 };
    const most = BELL_HELPER_CALLS_A_GROUP * unread.groups + 1;
    expect(bellHelperFailures([bell(exact(18))], unread)).toEqual([]);
    expect(bellHelperFailures([bell(exact(most))], unread)).toEqual([]);
    // Asked once a line, as the policy asks it: past the bound, with what
    // called most.
    expect(bellHelperFailures([bell(exact(4 * 70))], unread)).toEqual([
      `bell: 280 helper calls for 70 lines in 3 groups, more than ${most} (private.has_perm 280)`,
    ]);
    expect(bellHelperFailures([bell(exact(most + 1))], unread)).toEqual([
      `bell: ${most + 1} helper calls for 70 lines in 3 groups, more than ${most} (private.has_perm ${most + 1})`,
    ]);
    // A bell that threw or found nothing is never handed over, and the
    // neighbour's is not the scheduler's: no plan fails rather than passing
    // with nothing checked.
    expect(bellHelperFailures([], unread)).toEqual(["bell: not planned"]);
    expect(
      bellHelperFailures([bell(exact(3), "neighbourBell")], unread),
    ).toEqual(["bell: not planned"]);
    // EXPLAIN can't see inside the function: the estimate says 0 whatever
    // it asks.
    expect(
      bellHelperFailures(
        [bell({ mode: "estimated", calls: 0, top: [] })],
        unread,
      ),
    ).toEqual([
      "bell: helper calls estimated, which can't see inside the function",
    ]);
    // Lines too few for once a line (at least two calls a line) to pass the
    // bound: the check would tell nothing, so it fails, however few calls.
    expect(
      bellHelperFailures([bell(exact(1))], { groups: 3, lines: 23 }),
    ).toEqual([
      "bell: 23 unread lines in 3 groups, too few to tell once a group from once a line",
    ]);
    expect(
      bellHelperFailures([bell(exact(1))], { groups: 0, lines: 0 }),
    ).toEqual([
      "bell: 0 unread lines in 0 groups, too few to tell once a group from once a line",
    ]);
    expect(
      bellHelperFailures([bell(exact(1))], { groups: 3, lines: 24 }),
    ).toEqual([]);
  });

  it("holds fix F13's team group stamp to a few helper calls as a worker and a manager, only when both were planned, found the stamp, were counted exactly, and the group has confirmations enough", () => {
    const stamp = (
      read: Parameters<typeof queryOf>[0],
      helpers: PlanResult["helpers"],
      returned = 1,
    ): Pick<PlanResult, "read" | "returned" | "helpers"> => ({
      read,
      returned,
      helpers,
    });
    const exact = (calls: number): PlanResult["helpers"] => ({
      mode: "exact",
      calls,
      top: [{ name: "private.chat_moderates", calls }],
    });
    // At 30: about 100 confirmations in the team group, a handful the two
    // viewers' own.
    const others = 95;
    expect(STAMP_READS).toEqual(["chatStampWorker", "chatStampManager"]);
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(20)),
          stamp("chatStampManager", exact(20)),
        ],
        others,
      ),
    ).toEqual([]);
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(STAMP_HELPER_CALLS)),
          stamp("chatStampManager", exact(STAMP_HELPER_CALLS)),
        ],
        others,
      ),
    ).toEqual([]);
    // Asked once a confirmation, as the old body did: past the bound, with
    // what called most.
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(6 * others + 11)),
          stamp("chatStampManager", exact(STAMP_HELPER_CALLS + 1)),
        ],
        others,
      ),
    ).toEqual([
      `chatStampWorker: ${6 * others + 11} helper calls for 95 confirmations by others, more than 40 (private.chat_moderates ${6 * others + 11})`,
      "chatStampManager: 41 helper calls for 95 confirmations by others, more than 40 (private.chat_moderates 41)",
    ]);
    // A read that threw or found nothing is never handed over, and the
    // version is not the stamp: no plan fails rather than passing.
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(17)),
          stamp("chatVersionManager", exact(5)),
        ],
        others,
      ),
    ).toEqual(["chatStampManager: not planned"]);
    expect(stampHelperFailures([], others)).toEqual([
      "chatStampWorker: not planned",
      "chatStampManager: not planned",
    ]);
    // EXPLAIN can't see inside the function: the estimate says 0 whatever
    // it asks.
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", { mode: "estimated", calls: 0, top: [] }),
          stamp("chatStampManager", exact(16)),
        ],
        others,
      ),
    ).toEqual([
      "chatStampWorker: helper calls estimated, which can't see inside the function",
    ]);
    // No stamp found (a viewer who doesn't read the group asks little):
    // nothing was checked.
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(9), 0),
          stamp("chatStampManager", exact(16)),
        ],
        others,
      ),
    ).toEqual(["chatStampWorker: 0 rows returned, not the one stamp"]);
    // Confirmations too few for once a confirmation to pass the bound: the
    // check would tell nothing, so it fails, however few calls.
    for (const few of [0, STAMP_HELPER_CALLS]) {
      expect(
        stampHelperFailures(
          [
            stamp("chatStampWorker", exact(1)),
            stamp("chatStampManager", exact(1)),
          ],
          few,
        ),
      ).toEqual([
        `chatStamp: ${few} confirmations in the team group by others than its two viewers, too few to tell once from once a confirmation`,
      ]);
    }
    expect(
      stampHelperFailures(
        [
          stamp("chatStampWorker", exact(1)),
          stamp("chatStampManager", exact(1)),
        ],
        STAMP_HELPER_CALLS + 1,
      ),
    ).toEqual([]);
    // The bound holds the fix's own body: who moderates asked once for the
    // reader, in a materialized CTE.
    expect(
      read("supabase/migrations/20261130000300_chat_sync_once.sql"),
    ).toContain("with me as materialized (");
  });

  it("holds fix F6's clock line count to a few helper calls and four groups, only when planned, counted exactly, and with hours enough to tell a query from an entry", () => {
    const count = (
      helpers: PlanResult["helpers"],
      returned = 3,
      read: Parameters<typeof queryOf>[0] = "toConfirmCount",
    ): Pick<PlanResult, "read" | "returned" | "helpers"> => ({
      read,
      returned,
      helpers,
    });
    const exact = (calls: number): PlanResult["helpers"] => ({
      mode: "exact",
      calls,
      top: [{ name: "private.clock_on_businesses", calls }],
    });
    // The scale business at 30: about 60 hours waiting.
    const waiting = 62;
    expect(toConfirmCountFailures([count(exact(17))], waiting)).toEqual([]);
    expect(
      toConfirmCountFailures(
        [count(exact(TO_CONFIRM_COUNT_HELPER_CALLS), TO_CONFIRM_GROUPS)],
        waiting,
      ),
    ).toEqual([]);
    // Asked once an entry, as the old rule did: past the bound, with what
    // called most; and more rows than the groups, as a count by entry.
    expect(toConfirmCountFailures([count(exact(7 * 62), 62)], waiting)).toEqual(
      [
        "toConfirmCount: 62 rows returned, more than 4 groups",
        "toConfirmCount: 434 helper calls for 62 hours waiting, more than 40 (private.clock_on_businesses 434)",
      ],
    );
    expect(
      toConfirmCountFailures(
        [count(exact(TO_CONFIRM_COUNT_HELPER_CALLS + 1))],
        waiting,
      ),
    ).toEqual([
      "toConfirmCount: 41 helper calls for 62 hours waiting, more than 40 (private.clock_on_businesses 41)",
    ]);
    // A read that threw or found nothing is never handed over, and the
    // table's pages are not the count: no plan fails rather than passing.
    expect(toConfirmCountFailures([], waiting)).toEqual([
      "toConfirmCount: not planned",
    ]);
    expect(
      toConfirmCountFailures(
        [count(exact(16), 169, "toConfirmFirst")],
        waiting,
      ),
    ).toEqual(["toConfirmCount: not planned"]);
    // EXPLAIN can't see inside the function: the estimate says 0 whatever
    // it asks.
    expect(
      toConfirmCountFailures(
        [count({ mode: "estimated", calls: 0, top: [] })],
        waiting,
      ),
    ).toEqual([
      "toConfirmCount: helper calls estimated, which can't see inside the function",
    ]);
    // Hours too few for once an entry to pass the bound: the check would
    // tell nothing, so it fails, however few calls.
    for (const few of [0, TO_CONFIRM_COUNT_HELPER_CALLS]) {
      expect(toConfirmCountFailures([count(exact(1))], few)).toEqual([
        `toConfirmCount: ${few} hours waiting, too few to tell once a query from once an entry`,
      ]);
    }
    expect(
      toConfirmCountFailures(
        [count(exact(1))],
        TO_CONFIRM_COUNT_HELPER_CALLS + 1,
      ),
    ).toEqual([]);
    // The bound holds the function's own body: one statement, grouped,
    // over the entries under their own policies.
    const body = read(
      "supabase/migrations/20261208000050_entries_to_confirm.sql",
    );
    expect(body).toContain("security invoker");
    expect(body).toContain("group by 1, 2");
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
      { metric: "statement", value: 900, band: "broken", other: null },
      {
        metric: "examined",
        value: 27_000 / 431,
        band: "broken",
        other: null,
      },
    ]);
    // A function's plan shows no scan: its time alone.
    expect(planBands(part({ scans: [], executionMs: 3 }))).toEqual([
      { metric: "statement", value: 3, band: "ok", other: null },
    ]);
    // The neighbour against all its own rows.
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
    ).toEqual({
      metric: "neighbour",
      value: 1_200 / 900,
      band: "ok",
      other: null,
    });
  });

  it("count the rows embedded in a page as returned, as their scans are examined: a page with its breaks and nothing wasted is fine", () => {
    // 1,000 entries by an index scan, and a loop of the breaks for each
    // that finds its one: nothing examined that wasn't returned.
    const ideal: PlanNode = {
      "Node Type": "Limit",
      "Actual Rows": 1_000,
      "Actual Loops": 1,
      Plans: [
        {
          "Node Type": "Nested Loop Left Join",
          "Actual Rows": 1_000,
          "Actual Loops": 1,
          Plans: [
            {
              "Node Type": "Index Scan",
              "Relation Name": "time_entries",
              "Actual Rows": 1_000,
              "Actual Loops": 1,
            },
            {
              "Node Type": "Aggregate",
              "Actual Rows": 1,
              "Actual Loops": 1_000,
              Plans: [
                {
                  "Node Type": "Index Scan",
                  "Relation Name": "time_breaks",
                  "Actual Rows": 1,
                  "Actual Loops": 1_000,
                },
              ],
            },
          ],
        },
      ],
    };
    const { examined, slack } = examinedOf(ideal);
    const embedded = embeddedOf(ideal, table("payFirst"));
    expect([returnedOf(ideal), embedded, examined]).toEqual([
      1_000, 1_000, 2_000,
    ]);
    const page = part({
      returned: returnedOf(ideal),
      embedded,
      examined,
      examinedSlack: slack,
      executionMs: 10,
    });
    const band = (one: PlanResult) =>
      planBands(one).find((b) => b.metric === "examined");
    expect(band(page)).toMatchObject({ value: 1, band: "ok", other: null });
    // Counted on one side alone it was 2: never fine for a read with an embed.
    expect(band({ ...page, embedded: undefined })).toMatchObject({
      value: 2,
      band: "slow",
    });
    // Each read's plan says them (./explain.ts's planOf).
    expect(read("measure/explain.ts")).toContain(
      "embedded: embeddedOf(explained.Plan, query),",
    );
  });

  it("count only the page's own embedded rows: a deep page's OFFSET still bands broken", () => {
    // The 27th page: the Limit pulls 27,000 entries through the lateral
    // and keeps the last 1,000, so the breaks' scan loops 27,000 times.
    const deep = (top: PlanNode): PlanNode => ({
      "Node Type": "Limit",
      "Actual Rows": 1_000,
      "Actual Loops": 1,
      Plans: [top],
    });
    const join: PlanNode = {
      "Node Type": "Nested Loop Left Join",
      "Actual Rows": 27_000,
      "Actual Loops": 1,
      Plans: [
        {
          "Node Type": "Index Scan",
          "Relation Name": "time_entries",
          "Actual Rows": 27_000,
          "Actual Loops": 1,
          "Rows Removed by Filter": 3_000,
        },
        {
          "Node Type": "Aggregate",
          "Actual Rows": 1,
          "Actual Loops": 27_000,
          Plans: [
            {
              "Node Type": "Index Scan",
              "Relation Name": "time_breaks",
              "Actual Rows": 1,
              "Actual Loops": 27_000,
            },
          ],
        },
      ],
    };
    const page = deep(join);
    const { examined, slack } = examinedOf(page);
    const embedded = embeddedOf(page, table("payLast"));
    expect([returnedOf(page), embedded, examined]).toEqual([
      1_000, 1_000, 57_000,
    ]);
    const band = planBands(
      part({
        returned: returnedOf(page),
        embedded,
        examined,
        examinedSlack: slack,
        executionMs: 10,
      }),
    ).find((b) => b.metric === "examined");
    // 57,000 for 1,000 entries and their 1,000 breaks; with the 26,000
    // skipped rows' breaks counted as returned it read 2 and slow.
    expect(band).toMatchObject({ value: 28.5, band: "broken", other: null });
    // A sort above the join: the lateral ran for every row, the page the same.
    expect(
      embeddedOf(
        deep({
          "Node Type": "Sort",
          "Actual Rows": 27_000,
          "Actual Loops": 1,
          Plans: [join],
        }),
        table("payLast"),
      ),
    ).toBe(1_000);
  });

  it("say when Postgres's rounding could put the rows examined in another band, and only then", () => {
    // 2,000 for 1,000 returned is past 1.5; 500 less would be fine.
    const page = part({ returned: 1_000, examined: 2_000, executionMs: 10 });
    expect(
      planBands({ ...page, examinedSlack: 500 }).find(
        (one) => one.metric === "examined",
      ),
    ).toMatchObject({ value: 2, band: "slow", other: "ok" });
    // Up past 10 at its top: broken there.
    expect(
      planBands({ ...page, examined: 9_500, examinedSlack: 1_000 }).find(
        (one) => one.metric === "examined",
      ),
    ).toMatchObject({ band: "slow", other: "broken" });
    // Too little to cross a line, or none: one band.
    for (const examinedSlack of [100, 0, undefined]) {
      expect(
        planBands({ ...page, examinedSlack }).find(
          (one) => one.metric === "examined",
        )?.other,
      ).toBeNull();
    }
  });
});

describe("whether each read is in the shape PostgREST ran, and PostgREST answered it (plansShape)", () => {
  const one = (read: string, over: Partial<PlanResult> = {}): PlanResult => ({
    kind: "plan",
    read,
    viewer: "owner",
    business: "scale",
    page: null,
    pages: null,
    returned: 1,
    examined: 1,
    ownRows: null,
    hit: 1,
    readBlocks: 0,
    planningMs: 1,
    executionMs: 1,
    helpers: { mode: "estimated", calls: 0, top: [] },
    scans: [],
    timeoutMs: 8_000,
    rest: { status: 200, ms: 5, rows: 1, code: null },
    shape: { matches: true, differences: [], why: null },
    ...over,
  });
  const why = (key: string) => ({
    matches: null,
    differences: [],
    why: key,
  });
  const timeout = { status: 500, ms: 8_000, rows: null, code: "57014" };
  const reason =
    "pg_stat_statements could not be reset by the run's role: permission denied";

  it("passes on the reads compared alike, naming those it could not compare and why", () => {
    expect(
      plansShapeCheck(
        [
          one("a"),
          one("b", { rest: timeout, shape: why("timedOut") }),
          one("c", { rest: null, shape: why("noSession") }),
        ],
        null,
      ),
    ).toEqual({
      kind: "check",
      check: "plansShape",
      ok: true,
      detail:
        "1 reads compared, all as PostgREST ran them; not compared: b (timedOut), c (noSession)",
    });
  });

  it("fails a read PostgREST answered whose statement was not kept, one it refused or could not find, one never asked, and a shape that differs", () => {
    const check = plansShapeCheck(
      [
        one("kept"),
        one("lost", { shape: why("notKept") }),
        one("refused", {
          rest: { status: 401, ms: 3, rows: null, code: "PGRST301" },
          shape: why("notKept"),
        }),
        one("missing", {
          rest: { status: 404, ms: 3, rows: null, code: "PGRST202" },
          shape: why("notKept"),
        }),
        one("thrown", { rest: null, shape: why("notKept") }),
        one("differs", {
          shape: { matches: false, differences: ["order: x"], why: null },
        }),
      ],
      null,
    );
    expect(check.ok).toBe(false);
    expect(check.untested).toBeUndefined();
    expect(check.detail.split("\n")).toEqual([
      "lost: PostgREST answered 200 and its statement was not among those kept since the reset",
      "refused: PostgREST answered 401 (PGRST301)",
      "missing: PostgREST answered 404 (PGRST202)",
      "thrown: PostgREST was not asked",
      "differs: order: x",
    ]);
  });

  it("is untested only when nothing could be compared and nothing failed: the reset's own reason, or the reads'", () => {
    expect(
      plansShapeCheck([one("a", { shape: why("noStatements") })], reason),
    ).toEqual({
      kind: "check",
      check: "plansShape",
      ok: true,
      detail: `${reason}; not compared: a (noStatements)`,
      untested: "noStatements",
    });
    // Every read not kept though the reset worked is no reason of the extension's.
    expect(
      plansShapeCheck(
        [
          one("a", { shape: why("notKept") }),
          one("b", { shape: why("notKept") }),
        ],
        null,
      ).ok,
    ).toBe(false);
    // Every read stopped by its role's timeout: untested, for that.
    expect(
      plansShapeCheck(
        [one("a", { rest: timeout, shape: why("timedOut") })],
        null,
      ),
    ).toMatchObject({ ok: true, untested: "timedOut" });
    // PostgREST refusing a read fails it with no statements to read too.
    expect(
      plansShapeCheck(
        [
          one("a", {
            rest: { status: 401, ms: 3, rows: null, code: null },
            shape: why("noStatements"),
          }),
        ],
        reason,
      ),
    ).toMatchObject({ ok: false, detail: "a: PostgREST answered 401" });
    // Nothing measured at all.
    expect(plansShapeCheck([], null)).toMatchObject({
      ok: false,
      detail: "no read was measured",
    });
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
    // Whether each read is PostgREST's shape and answered (`plansShapeCheck`),
    // with the reset's own refusal, and a read its timeout stopped said so.
    expect(spec).toContain("await check(plansShapeCheck(plans, refused));");
    expect(spec).toContain("if (reset !== null) refused ??= reset;");
    expect(spec).toContain(
      'why: rest?.code === "57014" ? "timedOut" : "notKept",',
    );
    for (const lang of ["he", "en"] as const) {
      for (const check of ["neighbourIsolated", "plansShape"]) {
        expect(WORDS[lang].checks, check).toHaveProperty(check);
      }
      for (const why of ["noStatements", "notKept", "noSession", "timedOut"]) {
        expect(WORDS[lang].untested, why).toHaveProperty(why);
      }
      expect(WORDS[lang].writeTests).toHaveProperty("database");
    }
  });

  it("prints the same reads in the CI database job at 30, never stopping it, and asserts only the pay window's, the bell's and the team group stamp's helper calls", () => {
    const ci = read("measure/scale/scale.db.test.ts");
    expect(ci).toContain(
      "plans = await planLinesAt(tx, s, new Date(s.anchor), (plan) =>",
    );
    // Asserted only where a fix made it good: the pay window's helper calls
    // (F4), both pages planned and counted exactly; and the bell's (F2),
    // against the scheduler's groups of unread lines as the function makes
    // them.
    expect(ci).toMatch(
      /expect\(\n\s*payHelperFailures\(planned\),[\s\S]*?\)\.toEqual\(\[\]\);/,
    );
    expect(ci).toMatch(
      /expect\(\n\s*bellHelperFailures\(planned, bellUnread\),[\s\S]*?\)\.toEqual\(\[\]\);/,
    );
    expect(ci).toMatch(
      /where n\.user_id = \$\{s\.viewers\.scheduler\} and n\.read_at is null\n\s*group by n\.business_id, n\.kind, n\.audience_role, n\.audience_perm,\n\s*n\.source_module/,
    );
    expect(
      read("supabase/migrations/20261130000200_unread_counts.sql"),
    ).toMatch(
      /group by n\.business_id, n\.kind, n\.audience_role, n\.audience_perm,\n\s*n\.source_module/,
    );
    // And the team group's stamp (F13), against the group's confirmations
    // by others than the worker and the scheduler, counted as postgres.
    expect(ci).toMatch(
      /expect\(\n\s*stampHelperFailures\(planned, stampOthers\),[\s\S]*?\)\.toEqual\(\[\]\);/,
    );
    expect(ci).toContain(
      "const stampOthers = teamAcks.total - teamAcks.worker - teamAcks.scheduler;",
    );
    expect(ci).toMatch(
      /from public\.chat_acks a\n\s*join public\.chat_messages m\n\s*on m\.id = a\.message_id and m\.business_id = a\.business_id\n\s*join public\.chat_conversations c\n\s*on c\.id = m\.conversation_id and c\.business_id = m\.business_id\n\s*where c\.business_id = \$\{s\.scale\.id\} and c\.kind = 'team'/,
    );
    expect(ci).toContain("for (const line of plans) note(line);");
    const explain = read("measure/explain.ts");
    const lines = explain.slice(
      explain.indexOf("export async function planLinesAt("),
    );
    expect(lines).toContain("const within = undoneIn(tx);");
    expect(lines).toMatch(/try \{\n\s*const plan = await planOf\(/);
    expect(lines).toContain("not planned (");
    // Its pay window's last page is a page after a row whatever the day's
    // window (`withKeysetPage`), there only: the measuring run plans the
    // app's own pages.
    expect(lines).toMatch(
      /const inputs = await withKeysetPage\(within, asTheApp\);[\s\S]*?planOf\(within, read\.key, inputs,/,
    );
    expect(read("measure/db.measure.ts")).not.toContain("withKeysetPage");
  });
});
