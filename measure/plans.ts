import { ACTIVITY_PAGE_SIZE, ROUTINE_ACTIONS } from "@domain/activity";
import { bandOf, PLAN_BANDS } from "./budgets";
import type { BandName, CheckResult, PlanResult } from "./result";

/**
 * Part 3b's database alone (docs/measure.md, "המסד לבד"; the plan's 2.4):
 * the reads the app makes that grow with a business, each described once
 * as the app asks it of PostgREST (`Query`), from which both sides are
 * made: the same request sent to PostgREST as the viewer (./db.measure.ts
 * applies it to supabase-js as packages/db does), and the statement
 * PostgREST sends for it, copied in its shape (`sqlOf`), whose plan
 * EXPLAIN reads as the viewer under RLS (./explain.ts). Whether the copy
 * is PostgREST's own is checked against pg_stat_statements in the same run
 * (`shapeOf`, `shapeDifferences`). And the plan's numbers read from
 * EXPLAIN's JSON: rows returned and examined, buffers, helper calls.
 * Pure, unit-tested in ./plans.test.ts; the CI database job prints the
 * same reads at 30 (./scale/scale.db.test.ts).
 */

/** The most rows PostgREST returns for one request (`max_rows`), and a page of the app's paged reads. */
export const PAGE = 1000;

/** How long the database part may take at 300, a first guess: about 20 reads, the pay window's last page among them. */
export const DATABASE_MS = 180_000;

// ------------------------------------------------------------- the reads

/** A filter as supabase-js sends it, by its PostgREST operator. */
export type Filter =
  | { op: "eq" | "lt" | "gt" | "gte"; column: string; value: string }
  | { op: "is"; column: string; value: null }
  | { op: "in" | "notIn"; column: string; values: readonly string[] }
  | { op: "or"; any: readonly Filter[] };

export type Order = { column: string; ascending: boolean };

/** A table read: `.from(table).select(…)`, its filters, its order, its range or limit. */
export type TableQuery = {
  kind: "table";
  table: string;
  columns: readonly string[];
  /** One embedded table's rows (`time_breaks (…)`), by its key to the main row's id. */
  embed: { table: string; columns: readonly string[]; key: string } | null;
  filters: readonly Filter[];
  /**
   * A keyset page's filters, after the row before it (packages/db's
   * `afterEntryFilters`: `clock_in >= its` and `clock_in > its or id > its`):
   * in the statement and in the request, never in the read's count of rows.
   */
  after?: readonly Filter[];
  order: readonly Order[];
  /** `.range(first, last)`, or `.limit(n)`, or neither (PostgREST then takes `max_rows`). */
  range: { first: number; last: number } | null;
  limit: number | null;
};

/** A function read: `.rpc(fn, args)`, with an order and a range for one that returns a table. */
export type RpcQuery = {
  kind: "rpc";
  fn: string;
  /**
   * Each argument by its name, as the statement casts it; an `integer` goes
   * to PostgREST as a JSON number, as packages/db sends it (`page_limit`).
   */
  args: Readonly<
    Record<
      string,
      { value: string; type: "uuid" | "text" | "timestamptz" | "integer" }
    >
  >;
  /** Returns a table (`announcement_readers`), not one value (a jsonb, even with no arguments: `admin_storage`). */
  setReturning: boolean;
  order: readonly Order[];
  range: { first: number; last: number } | null;
};

export type Query = TableQuery | RpcQuery;

/** Who reads, as the run's viewers are named (words.ts's `viewers`), and the neighbour's owner. */
export type PlanViewer =
  | "owner"
  | "scheduler"
  | "lead"
  | "worker"
  | "accountant"
  | "admin"
  | "neighbourOwner";

/** What the reads are made from: the businesses, the moments and the rows they point at. */
export type ReadInputs = {
  scale: string;
  neighbour: string;
  slug: string;
  /** The pay window of this month (the hours engine's, with its history months). */
  window: { from: string; to: string };
  /** The start of last month, from which hours to confirm are read. */
  since: string;
  now: string;
  /** The last page's first row of the reads paged by offset, as the app reaches it. */
  offsets: { toConfirmLast: number };
  /**
   * The row the last page of the reads paged by keyset starts after, as the
   * app reaches it (its `clock_in` as PostgREST writes it, and its id); null
   * when the read is one page.
   */
  cursors: { payLast: { clockIn: string; id: string } | null };
  /** 100 corrected entries of the window, as the pay screens ask their corrections. */
  corrected: readonly string[];
  /** Next week's id, the newest announcement's, and the feed's fifth page's cursor; null when none. */
  week: string | null;
  announcement: string | null;
  feedCursor: number | null;
  /**
   * The team group as the chat burst polls it (`/chat-sync?v&c&after&n`,
   * the measuring's fix F13): its id, and where the route's look before the
   * cursor starts (`syncWindowStart` of its newest message's time, as
   * PostgREST writes it), null when it has no message, so the page is its
   * newest. Null when the business has no team group.
   */
  team: { conversation: string; since: string | null } | null;
  viewers: Readonly<Record<PlanViewer, string | null>>;
};

/** The entries' columns as packages/db/time-clock.ts reads them (ENTRY_COLUMNS), its breaks embedded. */
export const ENTRY_COLUMNS = [
  "id",
  "user_id",
  "clock_in",
  "clock_out",
  "source",
  "in_proof",
  "out_proof",
  "confirmed_at",
  "note",
  "edited_by",
  "edited_at",
  "created_at",
  "restored_at",
] as const;

export const BREAK_EMBED = {
  table: "time_breaks",
  columns: ["id", "started_at", "ended_at", "unpaid", "removed_at"],
  key: "entry_id",
} as const;

/** The feed's columns (packages/db/activity.ts). */
export const FEED_COLUMNS = [
  "id",
  "action",
  "details",
  "created_at",
  "actor_id",
] as const;

/** A page of entries: at an offset (`.range`), or after the row before (`.limit`, with its keyset's filters). */
type EntriesPage =
  | { offset: number }
  | { after: { clockIn: string; id: string } | null };

const entries = (
  business: string,
  filters: readonly Filter[],
  page: EntriesPage,
): TableQuery => ({
  kind: "table",
  table: "time_entries",
  columns: ENTRY_COLUMNS,
  embed: BREAK_EMBED,
  filters: [
    { op: "eq", column: "business_id", value: business },
    { op: "is", column: "cancelled_at", value: null },
    ...filters,
  ],
  ...("after" in page && page.after ? { after: afterFilters(page.after) } : {}),
  order: [
    { column: "clock_in", ascending: true },
    { column: "id", ascending: true },
  ],
  range:
    "offset" in page
      ? { first: page.offset, last: page.offset + PAGE - 1 }
      : null,
  limit: "offset" in page ? null : PAGE,
});

/** packages/db's `afterEntryFilters`: the page starts after this row, by `clock_in` then `id`. */
export const afterFilters = (row: {
  clockIn: string;
  id: string;
}): Filter[] => [
  { op: "gte", column: "clock_in", value: row.clockIn },
  {
    op: "or",
    any: [
      { op: "gt", column: "clock_in", value: row.clockIn },
      { op: "gt", column: "id", value: row.id },
    ],
  },
];

/**
 * getTimeEntries' span (getEntriesStartingIn): what starts in [from, to),
 * by keyset pages (the measuring plan's fix F4; it was one read of
 * `.lt(clock_in, to).or(clock_in.gte.from, clock_out.is.null)` by offset).
 */
const windowRead = (
  business: string,
  from: string,
  to: string,
  after: { clockIn: string; id: string } | null = null,
) =>
  entries(
    business,
    [
      { op: "gte", column: "clock_in", value: from },
      { op: "lt", column: "clock_in", value: to },
    ],
    { after },
  );

/** getTimeEntries' open ones that started before `before` (Today's "who is at work": now to now). */
const openRead = (business: string, before: string) =>
  entries(
    business,
    [
      { op: "is", column: "clock_out", value: null },
      { op: "lt", column: "clock_in", value: before },
    ],
    { after: null },
  );

/** getEntriesToConfirm(business, since), by offset. */
const toConfirmRead = (business: string, since: string, offset = 0) =>
  entries(
    business,
    [
      { op: "gte", column: "clock_in", value: since },
      {
        op: "or",
        any: [
          { op: "in", column: "in_proof", values: ["none", "self"] },
          { op: "in", column: "out_proof", values: ["none", "self"] },
        ],
      },
    ],
    { offset },
  );

/**
 * The clock line's count on Today since fix F6 (`countEntriesToConfirm`):
 * `public.entries_to_confirm_counts`, the hours waiting since the start of
 * last month counted in the database, a row a group (the reader's own or
 * not, an owner's only or not), at most four, where Today read the entries
 * themselves page by page (toConfirmFirst). Asked with no order or range.
 */
const toConfirmCountRead = (business: string, since: string): RpcQuery => ({
  kind: "rpc",
  fn: "entries_to_confirm_counts",
  args: {
    business: { value: business, type: "uuid" },
    since: { value: since, type: "timestamptz" },
  },
  setReturning: true,
  order: [],
  range: null,
});

/** getBusinessActivity(business, before): the routine actions left out, newest first, a page and one. */
const feedRead = (business: string, before: number | null): TableQuery => ({
  kind: "table",
  table: "audit_log",
  columns: FEED_COLUMNS,
  embed: null,
  filters: [
    { op: "eq", column: "business_id", value: business },
    { op: "notIn", column: "action", values: ROUTINE_ACTIONS },
    ...(before === null
      ? []
      : [{ op: "lt" as const, column: "id", value: String(before) }]),
  ],
  order: [{ column: "id", ascending: false }],
  range: null,
  limit: ACTIVITY_PAGE_SIZE + 1,
});

/**
 * Where the feed's fifth page's cursor is among its rows, newest first:
 * the fourth page's last row, since each page ends at the last it shows
 * (the read takes one more than a page to know there is more).
 */
export const FEED_CURSOR_OFFSET = 4 * ACTIVITY_PAGE_SIZE - 1;

/**
 * The bell's and the Home tab's counts in getCurrentMember: the reader's
 * unread lines counted in the database, a row a business and kind
 * (`public.unread_counts`, fix F2), where it read at most 200 lines of
 * `notifications` and counted them itself. Whose they are is the reader's
 * session, no argument. Its first page, in the function's order: past
 * `max_rows` rows the app asks the next.
 */
const BELL_READ: RpcQuery = {
  kind: "rpc",
  fn: "unread_counts",
  args: {},
  setReturning: true,
  order: [
    { column: "business_id", ascending: true },
    { column: "kind", ascending: true },
  ],
  range: { first: 0, last: PAGE - 1 },
};

/** Messages a page of a conversation reads at most (packages/db/chat.ts's CHAT_PAGE_SIZE). */
export const CHAT_PAGE_ROWS = 50;

/**
 * `/chat-sync`'s stamp of the conversation on screen
 * (`getConversationStamp` in packages/db/chat.ts): `public.chat_stamp`, the
 * reader's own, a function's one row, asked with `.maybeSingle()`, so no
 * order or range of its own and PostgREST's `max_rows` on it.
 */
const stampRead = (business: string, conversation: string): RpcQuery => ({
  kind: "rpc",
  fn: "chat_stamp",
  args: {
    business: { value: business, type: "uuid" },
    conversation: { value: conversation, type: "uuid" },
  },
  setReturning: true,
  order: [],
  range: null,
});

/**
 * The arguments of `/chat-sync`'s page as the burst's poll asks it
 * (`getMessages` with `since`): what came after the look before the
 * cursor, at most a page; with no cursor, the newest page.
 */
const syncPageArgs = (
  business: string,
  team: NonNullable<ReadInputs["team"]>,
): RpcQuery["args"] => ({
  business: { value: business, type: "uuid" },
  conversation: { value: team.conversation, type: "uuid" },
  ...(team.since === null
    ? {}
    : { after_at: { value: team.since, type: "timestamptz" as const } }),
  page_limit: { value: String(CHAT_PAGE_ROWS), type: "integer" },
});

/** `public.chat_page` as the sync asks it: its rows newest first, in the function's own order. */
const pageRead = (
  business: string,
  team: NonNullable<ReadInputs["team"]>,
): RpcQuery => ({
  kind: "rpc",
  fn: "chat_page",
  args: syncPageArgs(business, team),
  setReturning: true,
  order: [],
  range: null,
});

/**
 * `/chat-sync`'s one read of the chats since fix F13 (`readChatSync`):
 * `public.chat_sync`, the version, the stamp and the page at once, with the
 * page's arguments; one jsonb, so PostgREST calls it as a scalar.
 */
const syncRead = (
  business: string,
  team: NonNullable<ReadInputs["team"]>,
): RpcQuery => ({
  kind: "rpc",
  fn: "chat_sync",
  args: syncPageArgs(business, team),
  setReturning: false,
  order: [],
  range: null,
});

/**
 * Every read of the plan's 2.4, in the order it is measured: who reads it,
 * whose business, and whether it is a page of a paged read. The
 * neighbour's four as its owner: each should examine about its own rows.
 */
export const READS = [
  { key: "payFirst", viewer: "accountant", business: "scale", page: "first" },
  { key: "payLast", viewer: "accountant", business: "scale", page: "last" },
  { key: "open", viewer: "scheduler", business: "scale", page: null },
  { key: "corrections", viewer: "accountant", business: "scale", page: null },
  {
    key: "chatVersionManager",
    viewer: "scheduler",
    business: "scale",
    page: null,
  },
  { key: "chatVersionWorker", viewer: "worker", business: "scale", page: null },
  // The team group's sync as the chat burst polls it (fix F13): its stamp
  // as a worker and as a manager (who moderates), and its page; then the
  // three in one read, as the route asks them since the fix.
  { key: "chatStampWorker", viewer: "worker", business: "scale", page: null },
  {
    key: "chatStampManager",
    viewer: "scheduler",
    business: "scale",
    page: null,
  },
  { key: "chatPageWorker", viewer: "worker", business: "scale", page: null },
  { key: "chatSyncWorker", viewer: "worker", business: "scale", page: null },
  {
    key: "chatSyncManager",
    viewer: "scheduler",
    business: "scale",
    page: null,
  },
  { key: "weekShifts", viewer: "scheduler", business: "scale", page: null },
  { key: "adminBusiness", viewer: "admin", business: "scale", page: null },
  { key: "liveSwaps", viewer: "worker", business: "scale", page: null },
  { key: "feedFirst", viewer: "owner", business: "scale", page: null },
  { key: "feedFifth", viewer: "owner", business: "scale", page: null },
  { key: "toConfirmFirst", viewer: "lead", business: "scale", page: "first" },
  { key: "toConfirmLast", viewer: "lead", business: "scale", page: "last" },
  { key: "toConfirmCount", viewer: "lead", business: "scale", page: null },
  { key: "readers", viewer: "scheduler", business: "scale", page: null },
  { key: "storage", viewer: "admin", business: "scale", page: null },
  { key: "bell", viewer: "scheduler", business: "scale", page: null },
  {
    key: "neighbourFeed",
    viewer: "neighbourOwner",
    business: "neighbour",
    page: null,
  },
  {
    key: "neighbourEntries",
    viewer: "neighbourOwner",
    business: "neighbour",
    page: "first",
  },
  {
    key: "neighbourToConfirm",
    viewer: "neighbourOwner",
    business: "neighbour",
    page: "first",
  },
  {
    key: "neighbourBell",
    viewer: "neighbourOwner",
    business: "neighbour",
    page: null,
  },
] as const satisfies readonly {
  key: string;
  viewer: PlanViewer;
  business: "scale" | "neighbour";
  page: "first" | "last" | null;
}[];

export type ReadKey = (typeof READS)[number]["key"];

/** The read as the app asks it, or null when what it points at is missing (no shift lead, no announcement…). */
export function queryOf(key: ReadKey, inputs: ReadInputs): Query | null {
  const { scale, neighbour, window, since } = inputs;
  switch (key) {
    case "payFirst":
      return windowRead(scale, window.from, window.to);
    case "payLast":
      return windowRead(scale, window.from, window.to, inputs.cursors.payLast);
    case "open":
      return openRead(scale, inputs.now);
    case "corrections":
      return inputs.corrected.length === 0
        ? null
        : {
            kind: "table",
            table: "audit_log",
            columns: ["details", "created_at"],
            embed: null,
            filters: [
              { op: "eq", column: "business_id", value: scale },
              { op: "eq", column: "action", value: "clock.correct" },
              { op: "in", column: "details->>entry", values: inputs.corrected },
            ],
            order: [
              { column: "created_at", ascending: true },
              { column: "id", ascending: true },
            ],
            range: { first: 0, last: PAGE - 1 },
            limit: null,
          };
    case "chatVersionManager":
    case "chatVersionWorker":
      return {
        kind: "rpc",
        fn: "chat_version",
        args: { business: { value: scale, type: "uuid" } },
        setReturning: false,
        order: [],
        range: null,
      };
    case "chatStampWorker":
    case "chatStampManager":
      return inputs.team === null
        ? null
        : stampRead(scale, inputs.team.conversation);
    case "chatPageWorker":
      return inputs.team === null ? null : pageRead(scale, inputs.team);
    case "chatSyncWorker":
    case "chatSyncManager":
      return inputs.team === null ? null : syncRead(scale, inputs.team);
    case "weekShifts":
      return inputs.week === null
        ? null
        : {
            kind: "rpc",
            fn: "week_shifts",
            args: { week: { value: inputs.week, type: "uuid" } },
            setReturning: false,
            order: [],
            range: null,
          };
    case "adminBusiness":
      return {
        kind: "rpc",
        fn: "admin_business",
        args: { business_slug: { value: inputs.slug, type: "text" } },
        setReturning: false,
        order: [],
        range: null,
      };
    case "liveSwaps":
      return {
        kind: "table",
        table: "shift_swaps",
        columns: ["id", "shift_id", "requested_by", "taken_by", "status"],
        embed: null,
        filters: [
          { op: "eq", column: "business_id", value: scale },
          { op: "in", column: "status", values: ["open", "taken"] },
        ],
        order: [{ column: "created_at", ascending: true }],
        range: null,
        limit: null,
      };
    case "feedFirst":
      return feedRead(scale, null);
    case "feedFifth":
      return inputs.feedCursor === null
        ? null
        : feedRead(scale, inputs.feedCursor);
    case "toConfirmFirst":
      return toConfirmRead(scale, since);
    case "toConfirmLast":
      return toConfirmRead(scale, since, inputs.offsets.toConfirmLast);
    case "toConfirmCount":
      return toConfirmCountRead(scale, since);
    case "readers":
      return inputs.announcement === null
        ? null
        : {
            kind: "rpc",
            fn: "announcement_readers",
            args: { message: { value: inputs.announcement, type: "uuid" } },
            setReturning: true,
            order: [{ column: "person", ascending: true }],
            range: { first: 0, last: PAGE - 1 },
          };
    case "storage":
      // One jsonb, as chat_version's: PostgREST calls it as a scalar.
      return {
        kind: "rpc",
        fn: "admin_storage",
        args: {},
        setReturning: false,
        order: [],
        range: null,
      };
    case "bell":
      return inputs.viewers.scheduler === null ? null : BELL_READ;
    case "neighbourFeed":
      return feedRead(neighbour, null);
    case "neighbourEntries":
      return windowRead(neighbour, window.from, window.to);
    case "neighbourToConfirm":
      return toConfirmRead(neighbour, since);
    case "neighbourBell":
      return inputs.viewers.neighbourOwner === null ? null : BELL_READ;
  }
}

// ----------------------------------------------- as supabase-js sends them

/** The select string packages/db passes: the columns, then the embedded table's. */
export function selectOf(query: TableQuery): string {
  const embed = query.embed
    ? `, ${query.embed.table} (${query.embed.columns.join(", ")})`
    : "";
  return `${query.columns.join(", ")}${embed}`;
}

/** A filter of an `.or(…)` as PostgREST's text takes it: `clock_in.gte.<t>`, `in_proof.in.(none,self)`. */
export function orText(filters: readonly Filter[]): string {
  return filters
    .map((filter) => {
      switch (filter.op) {
        case "eq":
        case "lt":
        case "gt":
        case "gte":
          return `${filter.column}.${filter.op}.${filter.value}`;
        case "is":
          return `${filter.column}.is.null`;
        case "in":
          return `${filter.column}.in.(${filter.values.join(",")})`;
        default:
          throw new Error(`${filter.op} is not taken inside an .or()`);
      }
    })
    .join(",");
}

/** `.not(column, "in", …)`'s list, each quoted, as packages/db/activity.ts writes ROUTINE. */
export const quotedList = (values: readonly string[]) =>
  `(${values.map((value) => `"${value}"`).join(",")})`;

// -------------------------------------------------- PostgREST's statement

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** A column of the main table as PostgREST names it: `"public"."t"."c"`, or `…"details"->>'entry'`. */
function columnOf(table: string, column: string): string {
  const json = /^(\w+)->>(\w+)$/.exec(column);
  if (json?.[1] && json[2]) {
    return `"public".${ident(table)}.${ident(json[1])}->>'${json[2]}'`;
  }
  return `"public".${ident(table)}.${ident(column)}`;
}

/** The statement's text and its parameters, in order (`$1`…), for EXPLAIN and the database's own run. */
export type Statement = { text: string; params: string[] };

/**
 * PostgREST's wrapper of a read, as the stack's own PostgREST writes it
 * (the CLI's image; its version is the CLI's, not pinned here): the source
 * as a CTE, its rows as one JSON body, the response's headers and status
 * read from the transaction's settings. A table's read is all in the CTE,
 * read again as it is (`SELECT * FROM pgrst_source`); a function's call is
 * alone in it, and its order and page are on that read of its rows
 * (`SELECT "fn".* FROM "pgrst_source" AS "fn" ORDER BY … LIMIT … OFFSET …`).
 */
export function pgrstWrap(
  source: string,
  read = "SELECT * FROM pgrst_source",
): string {
  return `WITH pgrst_source AS (${source}) SELECT null::bigint AS total_result_set, pg_catalog.count(_postgrest_t) AS page_total, coalesce(json_agg(_postgrest_t), '[]') AS body, nullif(current_setting('response.headers', true), '') AS response_headers, nullif(current_setting('response.status', true), '') AS response_status, '' AS response_inserted FROM ( ${read} ) _postgrest_t`;
}

/** An array's literal as PostgREST sends an `in` list: each element quoted. */
export const arrayOf = (values: readonly string[]) =>
  `{${values.map((value) => `"${value.replace(/["\\]/g, "\\$&")}"`).join(",")}}`;

/** The WHERE of a table read, its values as parameters from `params`. */
function whereOf(
  table: string,
  filters: readonly Filter[],
  params: string[],
): string {
  const param = (value: string) => {
    params.push(value);
    return `$${params.length}`;
  };
  const one = (filter: Filter): string => {
    if (filter.op === "or") return `(${filter.any.map(one).join(" OR ")})`;
    const column = columnOf(table, filter.column);
    switch (filter.op) {
      case "eq":
        return `${column} = ${param(filter.value)}`;
      case "lt":
        return `${column} < ${param(filter.value)}`;
      case "gt":
        return `${column} > ${param(filter.value)}`;
      case "gte":
        return `${column} >= ${param(filter.value)}`;
      case "is":
        return `${column} IS NULL`;
      case "in":
        return `${column} = ANY (${param(arrayOf(filter.values))})`;
      case "notIn":
        return `NOT ${column} = ANY (${param(arrayOf(filter.values))})`;
    }
  };
  return filters.map(one).join(" AND ");
}

/** LIMIT and OFFSET as PostgREST writes them: a range, a limit, or `max_rows` from the start. */
function limitOf(range: Query["range"], limit: number | null): string {
  if (range)
    return `LIMIT ${range.last - range.first + 1} OFFSET ${range.first}`;
  return `LIMIT ${Math.min(limit ?? PAGE, PAGE)} OFFSET 0`;
}

/** An ORDER BY, each column named by `name` (the main table's, or a function's rows by its name). */
const orderOf = (name: (column: string) => string, order: readonly Order[]) =>
  order.length === 0
    ? ""
    : ` ORDER BY ${order
        .map((o) => `${name(o.column)} ${o.ascending ? "ASC" : "DESC"}`)
        .join(", ")}`;

/**
 * The statement PostgREST sends for the read, in its shape: what EXPLAIN
 * reads as the viewer. A function's arguments are typed parameters here,
 * where PostgREST takes them from the request's JSON body (`pgrst_payload`,
 * `pgrst_body`): the call, its order and its page are where PostgREST puts
 * them, and the shape compares those, not how the arguments arrive.
 */
export function sqlOf(query: Query): Statement {
  const params: string[] = [];
  if (query.kind === "rpc") {
    const args = Object.entries(query.args)
      .map(([name, arg]) => {
        params.push(arg.value);
        return `${ident(name)} := $${params.length}::${arg.type}`;
      })
      .join(", ");
    const call = `"public".${ident(query.fn)}(${args})`;
    const source = query.setReturning
      ? `SELECT pgrst_call.* FROM ${call} pgrst_call`
      : `SELECT ${call} AS pgrst_scalar`;
    const alias = ident(query.fn);
    // `max_rows` pages every read, a function's rows too.
    const read = `SELECT ${alias}.* FROM "pgrst_source" AS ${alias}${orderOf((c) => `${alias}.${ident(c)}`, query.order)} ${limitOf(query.range, null)}`;
    return { text: pgrstWrap(source, read), params };
  }
  const { table, embed } = query;
  const columns = query.columns.map((c) => columnOf(table, c));
  let from = `"public".${ident(table)}`;
  if (embed) {
    const alias = `${table}_${embed.table}_1`;
    const inner = `${embed.table}_1`;
    columns.push(
      `COALESCE(${ident(alias)}.${ident(alias)}, '[]') AS ${ident(embed.table)}`,
    );
    from += ` LEFT JOIN LATERAL ( SELECT json_agg(${ident(alias)})::jsonb AS ${ident(alias)} FROM (SELECT ${embed.columns
      .map((c) => `${ident(inner)}.${ident(c)}`)
      .join(
        ", ",
      )} FROM "public".${ident(embed.table)} AS ${ident(inner)} WHERE ${ident(inner)}.${ident(embed.key)} = "public".${ident(table)}."id" ) AS ${ident(alias)} ) AS ${ident(alias)} ON TRUE`;
  }
  const where = whereOf(
    table,
    [...query.filters, ...(query.after ?? [])],
    params,
  );
  const source = `SELECT ${columns.join(", ")} FROM ${from}${where ? ` WHERE ${where}` : ""}${orderOf((c) => columnOf(table, c), query.order)} ${limitOf(query.range, query.limit)}`;
  return { text: pgrstWrap(source), params };
}

/** The read's rows with no page, counted as postgres: the paged reads' totals. */
export function countOf(query: TableQuery): Statement {
  const params: string[] = [];
  const where = whereOf(query.table, query.filters, params);
  return {
    text: `SELECT count(*)::int AS n FROM "public".${ident(query.table)}${where ? ` WHERE ${where}` : ""}`,
    params,
  };
}

/**
 * The filters that say whose the rows are: the business's (`business_id`).
 * The bell was the one read by the person's (`user_id`) until fix F2 made
 * it a function's count.
 */
const ownFilters = (query: TableQuery) =>
  query.filters.filter(
    (filter) => filter.op === "eq" && filter.column === "business_id",
  );

/**
 * Every row the business has in what the read touches, counted as postgres:
 * its rows in the read's table by whose they are alone (none of the read's
 * other filters: the feed's routine actions, the window's months), and the
 * embedded rows of those (the entries' breaks). A read that walks only its
 * own business's rows examines at most about this many; past it, rows that
 * are not its own (the neighbour's, the plan's 2.4).
 */
export function ownRowsOf(query: TableQuery): Statement {
  const own = ownFilters(query);
  if (own.length === 0) {
    throw new Error(`${query.table}: no filter says whose the rows are`);
  }
  const params: string[] = [];
  const where = ` WHERE ${whereOf(query.table, own, params)}`;
  const main = `SELECT count(*) FROM "public".${ident(query.table)}${where}`;
  if (!query.embed) return { text: `SELECT (${main})::int AS n`, params };
  const { table, key } = query.embed;
  const embedded = `SELECT count(*) FROM "public".${ident(table)} WHERE ${ident(table)}.${ident(key)} IN (SELECT "public".${ident(query.table)}."id" FROM "public".${ident(query.table)}${where})`;
  return { text: `SELECT ((${main}) + (${embedded}))::int AS n`, params };
}

// --------------------------------------- the shape, against what ran there

/** What a statement is made of, as both sides are compared. */
export type SqlShape = {
  /** The function called, for an rpc. */
  fn: string | null;
  main: string | null;
  embeds: string[];
  /** The columns the main WHERE names, sorted. */
  where: string[];
  /** The ORDER BY's columns with their direction (`clock_in asc`). */
  order: string[];
  limit: boolean;
  offset: boolean;
};

/** Where a parenthesis that opens at `open` closes, quotes skipped; -1 if never. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const end = text.indexOf(ch, i + 1);
      if (end < 0) return -1;
      i = end;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Where the CTE PostgREST names `pgrst_source` opens (`pgrst_source AS (`, quoted or not). */
const CTE = /"?pgrst_source"?\s+AS\s+(?:(?:NOT\s+)?MATERIALIZED\s+)?\(/i;

/** The CTE PostgREST names `pgrst_source`, or the whole statement when it has none. */
export function sourceOf(sql: string): string {
  const at = CTE.exec(sql);
  if (!at) return sql;
  const open = at.index + at[0].length - 1;
  const close = closing(sql, open);
  return close < 0 ? sql : sql.slice(open + 1, close);
}

/**
 * The read of the CTE's rows after it (`FROM ( SELECT … FROM "pgrst_source"
 * … ) _postgrest_t`), where PostgREST orders and pages a function's rows;
 * "" when the statement has none.
 */
export function outerReadOf(sql: string): string {
  const at = CTE.exec(sql);
  if (!at) return "";
  const close = closing(sql, at.index + at[0].length - 1);
  if (close < 0) return "";
  const rest = sql.slice(close + 1);
  for (const match of rest.matchAll(/\(\s*SELECT\b/gi)) {
    const open = match.index ?? 0;
    const end = closing(rest, open);
    if (end < 0) continue;
    const inner = rest.slice(open + 1, end);
    if (/^\s*SELECT\b[^()]*?\bFROM\s+"?pgrst_source"?(?![\w"])/i.test(inner)) {
      return inner;
    }
  }
  return "";
}

/** The statement with every parenthesised SELECT in it folded to `(…)`: its own clauses alone. */
export function withoutSubqueries(sql: string): string {
  let out = sql;
  for (;;) {
    const at = /\(\s*SELECT\b/i.exec(out);
    if (!at) return out;
    const close = closing(out, at.index);
    if (close < 0) return out;
    out = `${out.slice(0, at.index)}(…)${out.slice(close + 1)}`;
  }
}

/** The last name of each qualified column in a clause (`"public"."t"."c"` → c), sorted, once each. */
function columnsIn(clause: string): string[] {
  const found = [...clause.matchAll(/(?:"[^"]+"\.)+"([^"]+)"(?!\s*\()/g)].map(
    (m) => m[1] ?? "",
  );
  return [...new Set(found)].sort();
}

/** A clause of `text` from `name` to the first of `ends`; "" when it has none. */
function clauseOf(text: string, name: RegExp, ends: RegExp): string {
  const start = name.exec(text);
  if (!start) return "";
  const rest = text.slice(start.index + start[0].length);
  const end = ends.exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}

/** An ORDER BY's columns with their direction (`clock_in asc`), each by its last quoted name. */
function orderIn(text: string): string[] {
  return clauseOf(text, /\bORDER BY\b/i, /\b(LIMIT|OFFSET)\b/i)
    .split(",")
    .map((part) => {
      const name = [...part.matchAll(/"([^"]+)"/g)].at(-1)?.[1];
      if (!name) return null;
      return `${name} ${/\bDESC\b/i.test(part) ? "desc" : "asc"}`;
    })
    .filter((one): one is string => one !== null);
}

/**
 * What a statement is made of, from its text as written here or as
 * pg_stat_statements kept it. A table's read is all in the CTE. A
 * function's call is found anywhere in it (PostgREST calls it in a lateral
 * of its own, `pgrst_call`, after the body's arguments), its order and page
 * on the read of the CTE's rows after it; a function that returns one value
 * has no order or page to compare, whatever `max_rows` writes.
 */
export function shapeOf(sql: string): SqlShape {
  const source = sourceOf(sql).replace(/\s+/g, " ");
  const flat = withoutSubqueries(source);
  const read = withoutSubqueries(outerReadOf(sql).replace(/\s+/g, " "));
  const fn = /"public"\."([^"]+)"\s*\(/.exec(source)?.[1] ?? null;
  const relations = [
    ...source.matchAll(/FROM\s+"public"\."([^"]+)"(?!\s*\()/gi),
  ].map((m) => m[1] ?? "");
  const main = /FROM\s+"public"\."([^"]+)"(?!\s*\()/i.exec(flat)?.[1] ?? null;
  const oneValue =
    main === null &&
    /\bpgrst_scalar\b/.test(source) &&
    !/FROM\s+"public"\."[^"]+"\s*\(/i.test(source);
  const where = clauseOf(
    flat,
    /\bWHERE\b/i,
    /\b(ORDER BY|LIMIT|OFFSET|GROUP BY)\b/i,
  );
  const both = (pattern: RegExp) =>
    !oneValue && (pattern.test(flat) || pattern.test(read));
  return {
    fn: main === null ? fn : null,
    main,
    embeds: [...new Set(relations.filter((r) => r !== main))].sort(),
    where: columnsIn(where),
    order: oneValue ? [] : [...orderIn(flat), ...orderIn(read)],
    limit: both(/\bLIMIT\b/i),
    offset: both(/\bOFFSET\b/i),
  };
}

/** How the shape copied here differs from the one PostgREST ran: none when they are the same. */
export function shapeDifferences(mine: SqlShape, theirs: SqlShape): string[] {
  const out: string[] = [];
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  for (const key of [
    "fn",
    "main",
    "embeds",
    "where",
    "order",
    "limit",
    "offset",
  ] as const) {
    if (!same(mine[key], theirs[key])) {
      out.push(
        `${key}: copied ${JSON.stringify(mine[key])}, PostgREST ran ${JSON.stringify(theirs[key])}`,
      );
    }
  }
  return out;
}

/**
 * Of the statements pg_stat_statements kept since its reset, the one
 * PostgREST ran for the read: the one of PostgREST's shape that names the
 * read's table or function, the most called first.
 */
export function statementFor(
  query: Query,
  statements: readonly { query: string; calls: number }[],
): string | null {
  const name =
    query.kind === "table"
      ? new RegExp(`FROM\\s+"public"\\."${query.table}"`, "i")
      : new RegExp(`"public"\\."${query.fn}"\\s*\\(`, "i");
  const found = statements
    .filter((one) => /pgrst_source/i.test(one.query) && name.test(one.query))
    .sort((a, b) => b.calls - a.calls);
  return found[0]?.query ?? null;
}

/**
 * `plansShape` (./db.measure.ts): every read measured is in the shape
 * PostgREST ran, and PostgREST answered it. A read fails it when its shape
 * differs; when PostgREST answered it 2xx and its statement was not among
 * those kept since the reset (`statementFor`'s match, or the reset, is
 * wrong); when PostgREST was not asked (the ask threw) or answered
 * anything but 2xx or the role's timeout (57014). A read stopped by its
 * timeout can't be compared, since pg_stat_statements keeps no statement
 * that failed (`timedOut`), nor one with no sign-in (`noSession`); each is
 * named. Untested only when no read was compared and none failed, why
 * from the reset's refusal (`refused`: the extension missing, or the run's
 * role may not reset it), said whole in the detail, or else the reads'
 * own; none measured at all fails.
 */
export function plansShapeCheck(
  plans: readonly PlanResult[],
  refused: string | null,
): CheckResult {
  const failures: string[] = [];
  const uncompared: string[] = [];
  for (const plan of plans) {
    const { rest, shape } = plan;
    const had = failures.length;
    const fail = (why: string) => failures.push(`${plan.read}: ${why}`);
    const answered = rest !== null && rest.status >= 200 && rest.status < 300;
    if (shape.why !== "noSession") {
      if (rest === null) fail("PostgREST was not asked");
      else if (!answered && rest.code !== "57014") {
        fail(
          `PostgREST answered ${rest.status}${rest.code ? ` (${rest.code})` : ""}`,
        );
      }
    }
    if (shape.matches === false) fail(shape.differences.join("; "));
    else if (shape.matches === null && shape.why === "notKept" && answered) {
      fail(
        `PostgREST answered ${rest.status} and its statement was not among those kept since the reset`,
      );
    } else if (shape.matches === null && failures.length === had) {
      uncompared.push(`${plan.read} (${shape.why ?? "?"})`);
    }
  }
  const base = { kind: "check", check: "plansShape" } as const;
  if (failures.length > 0) {
    return { ...base, ok: false, detail: failures.join("\n") };
  }
  if (plans.length === 0) {
    return { ...base, ok: false, detail: "no read was measured" };
  }
  const notCompared =
    uncompared.length > 0 ? `; not compared: ${uncompared.join(", ")}` : "";
  const compared = plans.filter((plan) => plan.shape.matches !== null).length;
  if (compared === 0) {
    const why = plans.find((plan) => plan.shape.why !== null)?.shape.why;
    return {
      ...base,
      ok: true,
      detail: `${refused ?? "no read was compared"}${notCompared}`,
      untested: refused !== null ? "noStatements" : (why ?? "noStatements"),
    };
  }
  return {
    ...base,
    ok: true,
    detail: `${compared} reads compared, all as PostgREST ran them${notCompared}`,
  };
}

// ------------------------------------------------- what EXPLAIN's JSON says

/** A node of EXPLAIN's JSON, the fields read here. */
export type PlanNode = {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Actual Rows"?: number;
  "Actual Loops"?: number;
  "Rows Removed by Filter"?: number;
  "Rows Removed by Index Recheck"?: number;
  Filter?: string;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Plans?: PlanNode[];
};

export type Explained = {
  Plan: PlanNode;
  "Planning Time"?: number;
  "Execution Time"?: number;
};

/** EXPLAIN (FORMAT JSON)'s answer, as postgres.js hands its one cell: parsed or as text. */
export function explainedOf(cell: unknown): Explained {
  const value = typeof cell === "string" ? (JSON.parse(cell) as unknown) : cell;
  const first = Array.isArray(value) ? value[0] : value;
  if (
    !first ||
    typeof first !== "object" ||
    !("Plan" in first) ||
    typeof (first as { Plan: unknown }).Plan !== "object"
  ) {
    throw new Error("EXPLAIN gave no plan");
  }
  return first as Explained;
}

/** Every node of a plan, depth first. */
export function nodesOf(node: PlanNode): PlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap(nodesOf)];
}

/** The scans that read a table's rows (a bitmap's index part is read again by its heap scan). */
const SCAN =
  /^(Seq Scan|Index Scan|Index Only Scan|Bitmap Heap Scan|Tid Scan|Tid Range Scan|Sample Scan)$/;

const loopsOf = (node: PlanNode) => node["Actual Loops"] ?? 1;

/** Rows one node looked at: those it kept and those its filter or recheck took out, every loop. */
const lookedAt = (node: PlanNode) =>
  ((node["Actual Rows"] ?? 0) +
    (node["Rows Removed by Filter"] ?? 0) +
    (node["Rows Removed by Index Recheck"] ?? 0)) *
  loopsOf(node);

/**
 * How far rounding may have moved one node's rows: Postgres 17's EXPLAIN
 * (FORMAT JSON) gives each count as its loops' average rounded to a whole
 * row (`rows / nloops` with no decimals; 18 gives fractions), so a node of
 * many loops is off by up to half a row a loop in each count it gives.
 * Exact for one loop.
 */
const slackOf = (node: PlanNode) => {
  const loops = loopsOf(node);
  if (loops <= 1) return 0;
  const counts = [
    "Actual Rows",
    "Rows Removed by Filter",
    "Rows Removed by Index Recheck",
  ] as const;
  return 0.5 * loops * counts.filter((key) => node[key] !== undefined).length;
};

/**
 * Rows the plan's scans examined in all, how far Postgres's rounding may
 * have moved that (`slack`, 0 when every scan ran once), and the scans that
 * examined the most.
 */
export function examinedOf(plan: PlanNode): {
  examined: number;
  slack: number;
  scans: PlanResult["scans"];
} {
  const nodes = nodesOf(plan).filter((node) => SCAN.test(node["Node Type"]));
  const scans = nodes.map((node) => ({
    node: node["Node Type"],
    relation: node["Relation Name"] ?? null,
    index: node["Index Name"] ?? null,
    examined: Math.round(lookedAt(node)),
  }));
  return {
    examined: scans.reduce((sum, scan) => sum + scan.examined, 0),
    slack: Math.round(nodes.reduce((sum, node) => sum + slackOf(node), 0)),
    scans: [...scans].sort((a, b) => b.examined - a.examined).slice(0, 5),
  };
}

/**
 * Rows the read returned: its page (the first Limit's rows), or a
 * function's rows, or the top node's.
 */
export function returnedOf(plan: PlanNode): number {
  const nodes = nodesOf(plan);
  const limit = nodes.find((node) => node["Node Type"] === "Limit");
  const fn = nodes.find((node) => node["Node Type"] === "Function Scan");
  const node = limit ?? fn ?? plan;
  return Math.round((node["Actual Rows"] ?? 0) * loopsOf(node));
}

/**
 * Rows the read's embed returned with its page (the breaks of each entry
 * returned): every scan of the embedded table, its rows a loop times the
 * page's rows (`returnedOf`), never more than its loops. The lateral runs
 * for every row the Limit pulls, so past the first page its loops include
 * the rows the OFFSET skips (and with a sort above it, every row): their
 * breaks were examined, never returned. Its scans are among the rows
 * examined (`examinedOf`), so the rows examined for each returned count
 * the page's as returned too, as the neighbour's band counts them among
 * its own rows (`ownRowsOf`); 0 with no embed. Postgres 17's rounding of
 * the rows a loop moves them as it moves those scans' examined rows.
 */
export function embeddedOf(plan: PlanNode, query: Query): number {
  if (query.kind !== "table" || !query.embed) return 0;
  const { table } = query.embed;
  if (table === query.table) return 0;
  const page = returnedOf(plan);
  const scans = nodesOf(plan).filter(
    (node) => SCAN.test(node["Node Type"]) && node["Relation Name"] === table,
  );
  return Math.round(
    scans.reduce(
      (sum, node) =>
        sum + (node["Actual Rows"] ?? 0) * Math.min(loopsOf(node), page),
      0,
    ),
  );
}

/** The plan's buffers, every node's included: found in memory, and read from disk. */
export function buffersOf(explained: Explained): { hit: number; read: number } {
  return {
    hit: explained.Plan["Shared Hit Blocks"] ?? 0,
    read: explained.Plan["Shared Read Blocks"] ?? 0,
  };
}

/** The functions a filter names (`private.is_member(…)`, `auth.uid()`), once each. */
export function helpersNamed(filter: string): string[] {
  return [
    ...new Set(
      [
        ...filter.matchAll(/\b(private|auth|public)\.([a-z_][a-z0-9_]*)\(/g),
      ].map((m) => `${m[1]}.${m[2]}`),
    ),
  ];
}

/**
 * The helpers' calls estimated from the plan (the plan's 2.4): at each node
 * whose filter names a helper, the rows it evaluated (kept and removed,
 * every loop) times the helpers it names; the most called by name. An
 * upper bound: Postgres may stop at a clause before a helper.
 */
export function helpersOf(plan: PlanNode): {
  calls: number;
  top: { name: string; calls: number }[];
} {
  const byName = new Map<string, number>();
  for (const node of nodesOf(plan)) {
    if (!node.Filter) continue;
    const evaluated =
      ((node["Actual Rows"] ?? 0) + (node["Rows Removed by Filter"] ?? 0)) *
      loopsOf(node);
    for (const name of helpersNamed(node.Filter)) {
      byName.set(name, (byName.get(name) ?? 0) + evaluated);
    }
  }
  return topOf(byName);
}

/**
 * The helpers' calls one read made, from pg_stat_xact_user_functions read
 * before it and after it: the view counts the whole top-level
 * transaction's calls, and a savepoint undone keeps them (the CI job's
 * reads, a savepoint each in one transaction), so a read's own are the
 * difference. In a transaction of its own (the measuring run's) the
 * before is empty.
 */
export function callsBetween(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const [name, calls] of after) {
    const made = calls - (before.get(name) ?? 0);
    if (made > 0) out.set(name, made);
  }
  return out;
}

/** Calls by name, summed, the most first (five). */
export function topOf(byName: ReadonlyMap<string, number>): {
  calls: number;
  top: { name: string; calls: number }[];
} {
  const all = [...byName.entries()].map(([name, calls]) => ({
    name,
    calls: Math.round(calls),
  }));
  return {
    calls: all.reduce((sum, one) => sum + one.calls, 0),
    top: all.sort((a, b) => b.calls - a.calls).slice(0, 5),
  };
}

/** The pay window's pages as the accountant reads them, whose helper calls fix F4 asserts. */
export const PAY_PAGES = [
  "payFirst",
  "payLast",
] as const satisfies readonly ReadKey[];

/**
 * The most helper calls a page of the pay window may make at 30, counted
 * exactly (fix F4): the policies' sets and what they ask inside, a few for
 * each of the viewer's businesses, whatever the page's rows. Under the old
 * rule, asked row by row, the CI database job counted 7,174 and 7,382 for
 * the two pages (#311).
 */
export const PAY_HELPER_CALLS = 100;

/**
 * What keeps fix F4's check of the pay window's helper calls from holding,
 * a line each; empty when it holds (the CI database job asserts it,
 * ./scale/scale.db.test.ts). Each page must have been planned: a read that
 * threw or found nothing to read is never handed over, and a check of no
 * plan would pass. The last must be a keyset page, after a row
 * (`TableQuery.after`): with no cursor it is the first page again, and the
 * keyset's filters would never be planned. Its calls must be exact: the
 * estimate counts the helpers a node's filter names, and the policies' sets
 * are subplans no filter names, so it says 0 whether they run once or once
 * a row. And they must be at most PAY_HELPER_CALLS.
 */
export function payHelperFailures(
  plans: readonly (Pick<PlanResult, "read" | "returned" | "helpers"> & {
    query: Query;
  })[],
): string[] {
  return PAY_PAGES.flatMap((key) => {
    const plan = plans.find((one) => one.read === key);
    if (!plan) return [`${key}: not planned`];
    const keyset = plan.query.kind === "table" && !!plan.query.after?.length;
    if (key === "payLast" && !keyset) {
      return [`${key}: the first page again, not a page after a row`];
    }
    const { mode, calls, top } = plan.helpers;
    if (mode !== "exact") {
      return [
        `${key}: helper calls ${mode}, which can't see the policies' sets`,
      ];
    }
    if (calls <= PAY_HELPER_CALLS) return [];
    const most = top.map((one) => `${one.name} ${one.calls}`).join(", ");
    return [
      `${key}: ${calls} helper calls for ${plan.returned} rows, more than ${PAY_HELPER_CALLS} (${most})`,
    ];
  });
}

/**
 * The most helper calls `public.unread_counts()` may make for one group of
 * the reader's unread lines (fix F2): the rank or the permission (with
 * what `private.has_perm` asks inside it), notifications on and the line's
 * module on, asked once a group, a few to spare.
 */
export const BELL_HELPER_CALLS_A_GROUP = 15;

/**
 * Asked once a line instead, the read policy's rule asks at least two
 * helpers a line: the rank or the permission, and notifications on.
 */
const BELL_HELPER_CALLS_A_LINE = 2;

/**
 * What keeps fix F2's check of the bell's helper calls from holding, a line
 * each; empty when it holds (the CI database job asserts it,
 * ./scale/scale.db.test.ts). `unread` is the scheduler's unread lines and
 * their groups, counted as postgres the way the function groups them (by
 * business, kind, audience_role, audience_perm and source_module). The bell
 * must have been planned, and its calls be exact: EXPLAIN can't see inside
 * a function, so the estimate says nothing of them. They must be at most
 * BELL_HELPER_CALLS_A_GROUP a group, and one for the function itself. And
 * the scheduler must have lines enough for that to tell a group from a
 * line: asked once a line, the rule would make at least two calls a line,
 * and a bound it would pass under checks nothing.
 */
export function bellHelperFailures(
  plans: readonly Pick<PlanResult, "read" | "helpers">[],
  unread: { groups: number; lines: number },
): string[] {
  const plan = plans.find((one) => one.read === "bell");
  if (!plan) return ["bell: not planned"];
  const most = BELL_HELPER_CALLS_A_GROUP * unread.groups + 1;
  if (most >= BELL_HELPER_CALLS_A_LINE * unread.lines) {
    return [
      `bell: ${unread.lines} unread lines in ${unread.groups} groups, too few to tell once a group from once a line`,
    ];
  }
  const { mode, calls, top } = plan.helpers;
  if (mode !== "exact") {
    return [`bell: helper calls ${mode}, which can't see inside the function`];
  }
  if (calls <= most) return [];
  const named = top.map((one) => `${one.name} ${one.calls}`).join(", ");
  return [
    `bell: ${calls} helper calls for ${unread.lines} lines in ${unread.groups} groups, more than ${most} (${named})`,
  ];
}

/** The team group's stamp as a worker and as a manager, whose helper calls fix F13 asserts. */
export const STAMP_READS = [
  "chatStampWorker",
  "chatStampManager",
] as const satisfies readonly ReadKey[];

/**
 * The most helper calls one `public.chat_stamp` of the team group may make
 * (fix F13), whatever its confirmations: who moderates asked once for the
 * reader (seven calls: six nested helpers, and `private.accountant_perms`,
 * immutable and so called each time `holds_perm`'s body is planned), the
 * gate (`chat_reads_from`, which asks it again), an author's own
 * announcements and the function itself, about 20 for a worker and for a
 * manager, a few to spare. Before the fix it was asked again for every
 * confirmation of the group not the reader's own: 13 and seven a
 * confirmation in the CI database job (839 for the worker at 30).
 */
export const STAMP_HELPER_CALLS = 40;

/**
 * What keeps fix F13's check of the team group's stamp from holding, a
 * line each; empty when it holds (the CI database job asserts it,
 * ./scale/scale.db.test.ts). `others` is the group's confirmations by
 * anyone but the two viewers, counted as postgres: asked once a
 * confirmation, who moderates would be asked at least once for each of
 * them, so there must be more of them than the bound, or the bound checks
 * nothing. Each read must have been planned, found the one stamp (a viewer
 * who doesn't read the group would make few calls and pass), and been
 * counted exactly: EXPLAIN can't see inside a function, so the estimate
 * says nothing of them. And its calls must be at most STAMP_HELPER_CALLS.
 */
export function stampHelperFailures(
  plans: readonly Pick<PlanResult, "read" | "returned" | "helpers">[],
  others: number,
): string[] {
  if (others <= STAMP_HELPER_CALLS) {
    return [
      `chatStamp: ${others} confirmations in the team group by others than its two viewers, too few to tell once from once a confirmation`,
    ];
  }
  return STAMP_READS.flatMap((key) => {
    const plan = plans.find((one) => one.read === key);
    if (!plan) return [`${key}: not planned`];
    const { mode, calls, top } = plan.helpers;
    if (mode !== "exact") {
      return [
        `${key}: helper calls ${mode}, which can't see inside the function`,
      ];
    }
    if (plan.returned !== 1) {
      return [`${key}: ${plan.returned} rows returned, not the one stamp`];
    }
    if (calls <= STAMP_HELPER_CALLS) return [];
    const most = top.map((one) => `${one.name} ${one.calls}`).join(", ");
    return [
      `${key}: ${calls} helper calls for ${others} confirmations by others, more than ${STAMP_HELPER_CALLS} (${most})`,
    ];
  });
}

/** Groups `public.entries_to_confirm_counts` returns at most: own or not, an owner's only or not. */
export const TO_CONFIRM_GROUPS = 4;

/**
 * The most helper calls the clock line's count may make (fix F6): the
 * entries' read policies ask their sets once a query since fix F4 (16 for
 * the lead's table read of the same hours in the CI database job, at 30),
 * and the function itself, a few to spare. Asked once an entry instead, the
 * old rule made about seven a row (7,174 for the pay window's 1,000).
 */
export const TO_CONFIRM_COUNT_HELPER_CALLS = 40;

/**
 * What keeps fix F6's check of the clock line's count from holding, a line
 * each; empty when it holds (the CI database job asserts it,
 * ./scale/scale.db.test.ts). `waiting` is the business's hours waiting
 * since the start of last month, the rows the function reads, counted as
 * postgres: asked once an entry, the policies would make at least one call
 * for each, so there must be more of them than the bound, or the bound
 * checks nothing. The count must have been planned, its calls counted
 * exactly (EXPLAIN can't see inside a function), at most
 * TO_CONFIRM_COUNT_HELPER_CALLS, and its rows at most TO_CONFIRM_GROUPS,
 * whatever the hours.
 */
export function toConfirmCountFailures(
  plans: readonly Pick<PlanResult, "read" | "returned" | "helpers">[],
  waiting: number,
): string[] {
  if (waiting <= TO_CONFIRM_COUNT_HELPER_CALLS) {
    return [
      `toConfirmCount: ${waiting} hours waiting, too few to tell once a query from once an entry`,
    ];
  }
  const plan = plans.find((one) => one.read === "toConfirmCount");
  if (!plan) return ["toConfirmCount: not planned"];
  const { mode, calls, top } = plan.helpers;
  if (mode !== "exact") {
    return [
      `toConfirmCount: helper calls ${mode}, which can't see inside the function`,
    ];
  }
  const failures: string[] = [];
  if (plan.returned > TO_CONFIRM_GROUPS) {
    failures.push(
      `toConfirmCount: ${plan.returned} rows returned, more than ${TO_CONFIRM_GROUPS} groups`,
    );
  }
  if (calls > TO_CONFIRM_COUNT_HELPER_CALLS) {
    const most = top.map((one) => `${one.name} ${one.calls}`).join(", ");
    failures.push(
      `toConfirmCount: ${calls} helper calls for ${waiting} hours waiting, more than ${TO_CONFIRM_COUNT_HELPER_CALLS} (${most})`,
    );
  }
  return failures;
}

// --------------------------------------------------------- timeouts, pages

const UNITS: Record<string, number> = {
  us: 0.001,
  ms: 1,
  s: 1_000,
  min: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

/** A role's `statement_timeout` as pg_roles keeps it (`8s`, `8000`, `1min`) in ms; null for none or 0. */
export function timeoutMs(setting: string | null | undefined): number | null {
  if (!setting) return null;
  const parsed = /^\s*(\d+(?:\.\d+)?)\s*(us|ms|s|min|h|d)?\s*$/.exec(setting);
  if (!parsed?.[1]) return null;
  const ms = Number(parsed[1]) * (UNITS[parsed[2] ?? "ms"] ?? 1);
  return ms > 0 ? ms : null;
}

/** The last page the app reads of `total` rows, 1,000 a page until one comes back short, and how many it reads. */
export function lastPageOf(total: number): { offset: number; pages: number } {
  const offset = Math.floor(Math.max(0, total) / PAGE) * PAGE;
  return { offset, pages: offset / PAGE + 1 };
}

// --------------------------------------------------------------- the bands

/** One band a read's number meets: its value and band, and whether Postgres's rounding could put it in another (`other`). */
export type PlanBand = {
  metric: keyof typeof PLAN_BANDS;
  value: number;
  band: BandName;
  /** The band the rows examined could be in at the other end of their rounding; null when it can't differ. */
  other: BandName | null;
};

/**
 * Each band a read's numbers meet, with its value: its time, its rows
 * examined for each returned (its page's rows and those embedded in them,
 * since the embed's scans are examined too; never the embedded rows of
 * those its OFFSET skipped, `embeddedOf`), the neighbour's against all
 * its own. The rows examined are read at their estimate, and at both ends
 * of their rounding (`examinedSlack`): a band one end would change says so.
 */
export function planBands(plan: PlanResult): PlanBand[] {
  const out: PlanBand[] = [
    {
      metric: "statement",
      value: plan.executionMs,
      band: bandOf(plan.executionMs, PLAN_BANDS.statement),
      other: null,
    },
  ];
  const slack = plan.examinedSlack ?? 0;
  const rows = (metric: "examined" | "neighbour", over: number): PlanBand => {
    const at = (examined: number) =>
      bandOf(examined / Math.max(over, 1), PLAN_BANDS[metric]);
    const band = at(plan.examined);
    const low = at(Math.max(0, plan.examined - slack));
    const high = at(plan.examined + slack);
    return {
      metric,
      value: plan.examined / Math.max(over, 1),
      band,
      other: low !== band ? low : high !== band ? high : null,
    };
  };
  if (plan.scans.length > 0) {
    out.push(rows("examined", plan.returned + (plan.embedded ?? 0)));
  }
  if (plan.business === "neighbour" && plan.ownRows !== null) {
    out.push(rows("neighbour", plan.ownRows));
  }
  return out;
}
