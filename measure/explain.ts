import { ROUTINE_ACTIONS } from "@domain/activity";
import { syncWindowStart } from "@domain/chat-sync";
import { historyMonths } from "@domain/holiday-pay";
import { payrollReadRange } from "@domain/payroll";
import { monthRange } from "@domain/time-clock";
import type postgres from "postgres";
import {
  buffersOf,
  callsBetween,
  countOf,
  embeddedOf,
  examinedOf,
  explainedOf,
  FEED_CURSOR_OFFSET,
  helpersOf,
  lastPageOf,
  ownRowsOf,
  type PlanViewer,
  type Query,
  queryOf,
  READS,
  type ReadInputs,
  type ReadKey,
  returnedOf,
  type Statement,
  sqlOf,
  topOf,
} from "./plans";
import type { PlanResult } from "./result";
import { monthsAt } from "./run";
import { ZONE } from "./scale/ids";
import type { Shape } from "./scale/shape";

/**
 * Part 3b's database alone, against Postgres itself (the plan's 2.4): each
 * read of ./plans.ts as its viewer under RLS, in a transaction or a
 * savepoint undone after it, as packages/db/employee-files.db.test.ts reads
 * as a person: `request.jwt.claims` set for the transaction, then `set
 * local role authenticated`. No special role is needed, and nothing is
 * kept: EXPLAIN ANALYZE runs the read, and its transaction is rolled back.
 * Used by ./db.measure.ts on the measuring run's stack and by the CI
 * database job's test (./scale/scale.db.test.ts), which prints the same
 * reads at 30.
 */

type Tx = postgres.TransactionSql;

/** Runs `run` where nothing it does stays: a transaction rolled back, or a savepoint undone. */
export type Within = <T>(run: (tx: Tx) => Promise<T>) => Promise<T>;

class Undone extends Error {}

/** A transaction of `sql`'s, rolled back after `run`: the measuring run's. */
export function rolledBackIn(sql: postgres.Sql): Within {
  return async <T>(run: (tx: Tx) => Promise<T>) => {
    let value: T | undefined;
    try {
      await sql.begin(async (tx) => {
        value = await run(tx);
        throw new Undone();
      });
    } catch (error) {
      if (!(error instanceof Undone)) throw error;
    }
    return value as T;
  };
}

/** A savepoint of `tx`'s, undone after `run`: the CI test's, inside its own transaction. */
export function undoneIn(tx: Tx): Within {
  return async <T>(run: (sp: Tx) => Promise<T>) => {
    let value: T | undefined;
    try {
      await tx.savepoint(async (sp) => {
        value = await run(sp);
        throw new Undone();
      });
    } catch (error) {
      if (!(error instanceof Undone)) throw error;
    }
    return value as T;
  };
}

/** An error's first line, as a reason. */
export const firstLine = (error: unknown) =>
  ((error as Error).message ?? String(error)).split("\n")[0] ?? "";

/**
 * Whether the run's role may set `track_functions` for its transaction, so
 * pg_stat_xact_user_functions counts each helper's calls exactly: on the
 * CLI's image `postgres` is not a superuser, so it may well be refused.
 * Tried once; nothing depends on it (the plan's 2.4).
 */
export async function trackFunctions(
  within: Within,
): Promise<{ allowed: boolean; why: string | null }> {
  try {
    await within(async (tx) => {
      await tx`set local track_functions = 'all'`;
    });
    return { allowed: true, why: null };
  } catch (error) {
    return { allowed: false, why: firstLine(error) };
  }
}

/** The longest one read's plan may take here: past a hosted role's own timeout, to say how far past. */
const EXPLAIN_TIMEOUT = "180s";

/** The functions' calls the top-level transaction counted so far, by name (pg_stat_xact_user_functions). */
async function functionCalls(tx: Tx): Promise<Map<string, number>> {
  const calls = await tx<{ name: string; calls: number }[]>`
    select schemaname || '.' || funcname as name, calls::int as calls
    from pg_stat_xact_user_functions`;
  return new Map(calls.map((one) => [one.name, one.calls]));
}

/**
 * A statement's plan as `viewer` reads it under RLS: EXPLAIN (ANALYZE,
 * BUFFERS, FORMAT JSON), and with `exact`, the helpers' calls it made: the
 * transaction's count after it less the count before it, since a
 * savepoint undone keeps the reads' before it (`callsBetween`).
 */
export async function explainAs(
  within: Within,
  viewer: string,
  statement: Statement,
  exact: boolean,
): Promise<{
  explained: ReturnType<typeof explainedOf>;
  functions: Map<string, number> | null;
}> {
  return await within(async (tx) => {
    await tx.unsafe(`set local statement_timeout = '${EXPLAIN_TIMEOUT}'`);
    if (exact) await tx`set local track_functions = 'all'`;
    const before = exact ? await functionCalls(tx) : null;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: viewer, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
    const rows = await tx.unsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement.text}`,
      statement.params,
    );
    const first = rows[0] as Record<string, unknown> | undefined;
    const explained = explainedOf(first?.["QUERY PLAN"]);
    if (!exact || !before) return { explained, functions: null };
    await tx`reset role`;
    return {
      explained,
      functions: callsBetween(before, await functionCalls(tx)),
    };
  });
}

/** Rows a statement counts, as postgres (no RLS): a read's rows with no page. */
async function counted(within: Within, statement: Statement): Promise<number> {
  return await within(async (tx) => {
    const [row] = await tx.unsafe(statement.text, statement.params);
    return Number((row as { n?: unknown } | undefined)?.n ?? 0);
  });
}

/**
 * The pay window's row at `offset`, oldest first by `clock_in` then `id`,
 * as postgres: the row a keyset page starts after (its `clock_in` as
 * PostgREST writes it); null past the window's end.
 */
async function payRowAt(
  tx: Tx,
  inputs: Pick<ReadInputs, "scale" | "window">,
  offset: number,
): Promise<{ clockIn: string; id: string } | null> {
  const [row] = await tx<{ clock_in: string; id: string }[]>`
    select to_json(e.clock_in) #>> '{}' as clock_in, e.id::text as id
    from public.time_entries e
    where e.business_id = ${inputs.scale} and e.cancelled_at is null
      and e.clock_in >= ${inputs.window.from}::timestamptz
      and e.clock_in < ${inputs.window.to}::timestamptz
    order by e.clock_in, e.id
    offset ${offset} limit 1`;
  return row ? { clockIn: row.clock_in, id: row.id } : null;
}

/**
 * What the reads point at, read as postgres: the paged reads' last pages,
 * 100 corrected entries of the window (the pay screens ask their
 * corrections 100 at a time), next week's id, the team group's newest
 * announcement, the feed's fifth page's cursor (the id of the fourth
 * page's last row, newest first, `FEED_CURSOR_OFFSET`: each page ends at
 * the last it shows), and the team group with where the chat burst's poll
 * looks again from (its newest message's time, as PostgREST writes it, less
 * the look before the cursor, `syncWindowStart`; fix F13).
 */
export async function readInputs(
  within: Within,
  base: Omit<
    ReadInputs,
    | "offsets"
    | "cursors"
    | "corrected"
    | "week"
    | "announcement"
    | "feedCursor"
    | "team"
  >,
  nextWeek: string | null,
): Promise<ReadInputs> {
  const draft: ReadInputs = {
    ...base,
    offsets: { toConfirmLast: 0 },
    cursors: { payLast: null },
    corrected: [],
    week: null,
    announcement: null,
    feedCursor: null,
    team: null,
  };
  const totalOf = async (key: ReadKey) => {
    const query = queryOf(key, draft);
    return query?.kind === "table" ? await counted(within, countOf(query)) : 0;
  };
  const payTotal = await totalOf("payFirst");
  const confirmTotal = await totalOf("toConfirmFirst");
  return await within(async (tx) => {
    const corrected = await tx<{ id: string }[]>`
      select e.id::text as id from public.time_entries e
      where e.business_id = ${base.scale} and e.cancelled_at is null
        and e.edited_by is not null
        and e.clock_in < ${base.window.to}::timestamptz
        and (e.clock_in >= ${base.window.from}::timestamptz or e.clock_out is null)
      order by e.clock_in, e.id
      limit 100`;
    const [week] =
      nextWeek === null
        ? []
        : await tx<{ id: string }[]>`
            select w.id::text as id from public.schedule_weeks w
            where w.business_id = ${base.scale} and w.starts_on = ${nextWeek}::date`;
    const [announcement] = await tx<{ id: string }[]>`
      select m.id::text as id from public.chat_messages m
      join public.chat_conversations c on c.id = m.conversation_id
      where m.business_id = ${base.scale} and c.kind = 'team'
        and m.kind = 'announcement'
      order by m.created_at desc, m.id desc
      limit 1`;
    const [cursor] = await tx<{ id: string }[]>`
      select a.id::text as id from public.audit_log a
      where a.business_id = ${base.scale}
        and not (a.action = any(${tx.array([...ROUTINE_ACTIONS])}::text[]))
      order by a.id desc
      offset ${FEED_CURSOR_OFFSET} limit 1`;
    const [team] = await tx<{ id: string; newest: string | null }[]>`
      select c.id::text as id,
        (select to_json(m.created_at) #>> '{}'
         from public.chat_messages m
         where m.conversation_id = c.id and m.business_id = c.business_id
         order by m.created_at desc, m.id desc
         limit 1) as newest
      from public.chat_conversations c
      where c.business_id = ${base.scale} and c.kind = 'team'`;
    // The pay window by keyset: its last page starts after the row before
    // it, as the app reaches it.
    const payOffset = lastPageOf(payTotal).offset;
    const before =
      payOffset === 0 ? null : await payRowAt(tx, base, payOffset - 1);
    return {
      ...draft,
      offsets: {
        toConfirmLast: lastPageOf(confirmTotal).offset,
      },
      cursors: { payLast: before },
      corrected: corrected.map((row) => row.id),
      week: week?.id ?? null,
      announcement: announcement?.id ?? null,
      feedCursor: cursor ? Number(cursor.id) : null,
      team: team
        ? {
            conversation: team.id,
            since: team.newest === null ? null : syncWindowStart(team.newest),
          }
        : null,
    };
  });
}

/**
 * `inputs` with a keyset page for the pay window's last page whatever its
 * size, for the CI job's check of its helper calls (`payHelperFailures`).
 * At 30 the window is about 1,000 rows (the seed's weeks span 61 to 67 days,
 * by the day it runs), one page on some days: the app then reads no page
 * after a row, and `payLast` would be `payFirst` again, its keyset's filters
 * never planned. Then it starts after the window's middle row instead. A
 * window of more than one page keeps the app's last page, and the measuring
 * run keeps the app's pages as they are (`readInputs`).
 */
export async function withKeysetPage(
  within: Within,
  inputs: ReadInputs,
): Promise<ReadInputs> {
  if (inputs.cursors.payLast) return inputs;
  const query = queryOf("payFirst", inputs);
  const total =
    query?.kind === "table" ? await counted(within, countOf(query)) : 0;
  const middle = Math.floor(total / 2) - 1;
  if (middle < 0) return inputs;
  const payLast = await within((tx) => payRowAt(tx, inputs, middle));
  return payLast ? { ...inputs, cursors: { payLast } } : inputs;
}

/** One read's plan as its viewer: everything of its part but PostgREST's own answer and the shape's check. */
export type Plan = Omit<PlanResult, "rest" | "shape"> & {
  query: Query;
  statement: Statement;
};

/**
 * One read of READS, planned as its viewer: its rows returned and examined,
 * its buffers and times, its helpers' calls (exact when `exact`, else
 * estimated), its pages when it is a page of a paged read, its business's
 * own rows when it is the neighbour's, and the viewer's own timeout; null
 * when what it points at is missing.
 */
export async function planOf(
  within: Within,
  key: ReadKey,
  inputs: ReadInputs,
  exact: boolean,
  timeouts: Readonly<Partial<Record<PlanViewer, number | null>>>,
): Promise<Plan | null> {
  const read = READS.find((one) => one.key === key);
  const query = queryOf(key, inputs);
  const viewer = read ? inputs.viewers[read.viewer] : null;
  if (!read || !query || !viewer) return null;
  const statement = sqlOf(query);
  const { explained, functions } = await explainAs(
    within,
    viewer,
    statement,
    exact,
  );
  const { examined, slack, scans } = examinedOf(explained.Plan);
  const helpers =
    exact && functions
      ? { mode: "exact" as const, ...topOf(functions) }
      : { mode: "estimated" as const, ...helpersOf(explained.Plan) };
  let page: number | null = null;
  let pages: number | null = null;
  if (read.page !== null && query.kind === "table") {
    const total = await counted(within, countOf(query));
    pages = lastPageOf(total).pages;
    page = read.page === "first" ? 1 : pages;
  }
  const ownRows =
    read.business === "neighbour" && query.kind === "table"
      ? await counted(within, ownRowsOf(query))
      : null;
  const buffers = buffersOf(explained);
  return {
    kind: "plan",
    read: key,
    viewer: read.viewer,
    business: read.business,
    page,
    pages,
    returned: returnedOf(explained.Plan),
    embedded: embeddedOf(explained.Plan, query),
    examined,
    examinedSlack: slack,
    ownRows,
    hit: buffers.hit,
    readBlocks: buffers.read,
    planningMs: Math.round((explained["Planning Time"] ?? 0) * 100) / 100,
    executionMs: Math.round((explained["Execution Time"] ?? 0) * 100) / 100,
    helpers,
    scans,
    timeoutMs: timeouts[read.viewer] ?? null,
    query,
    statement,
  };
}

/**
 * The same reads at a seed's size, as the CI database job prints them
 * (./scale/scale.db.test.ts, at 30 with two months): each as its viewer
 * inside the job's own transaction, one savepoint each undone after it, a
 * line each, never asserted here (the plan's section 4: a count is
 * asserted only once a fix PR has made it good, and that PR asserts it in
 * the job from `onPlan`, as fix F4 does the pay window's helper calls).
 */
export async function planLinesAt(
  tx: Tx,
  s: Shape,
  at: Date,
  onPlan?: (plan: Plan) => void,
): Promise<string[]> {
  const within = undoneIn(tx);
  const months = monthsAt(at);
  const window = payrollReadRange(
    months.thisMonth,
    ZONE,
    historyMonths(months.thisMonth).from,
  );
  // The pay window's last page a keyset page at any size (`withKeysetPage`):
  // the job asserts its helper calls.
  const asTheApp = await readInputs(
    within,
    {
      scale: s.scale.id,
      neighbour: s.neighbour.id,
      slug: s.scale.slug,
      window: { from: window.from.toISOString(), to: window.to.toISOString() },
      since: monthRange(months.lastMonth, ZONE).from.toISOString(),
      now: at.toISOString(),
      viewers: {
        owner: s.viewers.owner,
        scheduler: s.viewers.scheduler,
        lead: s.viewers.lead,
        worker: s.viewers.worker,
        accountant: s.viewers.accountant,
        admin: s.viewers.admin,
        neighbourOwner: s.neighbour.owner,
      },
    },
    s.scale.weeks.find((week) => week.kind === "next")?.startsOn ?? null,
  );
  const inputs = await withKeysetPage(within, asTheApp);
  const track = await trackFunctions(within);
  const lines = [
    `- the reads as their viewers (EXPLAIN): helper calls ${track.allowed ? "exact (track_functions)" : `estimated (track_functions refused: ${track.why})`}`,
  ];
  for (const read of READS) {
    // Printed, never asserted: a read that can't be planned says why, and
    // the job goes on (all six e2e shards wait on it).
    try {
      const plan = await planOf(within, read.key, inputs, track.allowed, {});
      if (plan) onPlan?.(plan);
      lines.push(
        plan ? planNote(plan) : `- ${read.key}: nothing to read at this size`,
      );
    } catch (error) {
      lines.push(`- ${read.key}: not planned (${firstLine(error)})`);
    }
  }
  return lines;
}

/** One read's plan as the CI job's log prints it, in English. */
export function planNote(plan: Plan): string {
  const slack = plan.examinedSlack ?? 0;
  const examined =
    plan.scans.length === 0
      ? "examined inside a function, not seen"
      : `${plan.examined}${slack > 0 ? ` ±${slack}` : ""} examined`;
  const embedded = plan.embedded ? ` (and ${plan.embedded} embedded)` : "";
  return `- ${plan.read} as ${plan.viewer}: ${plan.returned} returned${embedded}, ${examined}${plan.ownRows === null ? "" : ` (all its own ${plan.ownRows})`}, ${plan.executionMs} ms, ${plan.hit} blocks hit and ${plan.readBlocks} read, helpers ${plan.helpers.mode} ${plan.helpers.calls}`;
}
