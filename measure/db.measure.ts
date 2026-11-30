import { historyMonths } from "@domain/holiday-pay";
import { payrollReadRange } from "@domain/payroll";
import { monthRange } from "@domain/time-clock";
import { createClient } from "@supabase/supabase-js";
import {
  firstLine,
  type Plan,
  planOf,
  readInputs,
  rolledBackIn,
  trackFunctions,
} from "./explain";
import {
  DATABASE_MS,
  type Filter,
  orText,
  type PlanViewer,
  plansShapeCheck,
  type Query,
  quotedList,
  READS,
  type ReadInputs,
  selectOf,
  shapeDifferences,
  shapeOf,
  statementFor,
  timeoutMs,
} from "./plans";
import { loadsOutOfTimeLine } from "./reporter";
import type { CheckResult, PlanResult } from "./result";
import type { RunFile } from "./run";
import { APP_URL, DIRECT_SUPABASE_URL, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { ZONE } from "./scale/ids";
import { NEIGHBOUR, SCALE, shape } from "./scale/shape";
import { loadsDeadline, outOfTime } from "./screens";
import {
  accessTokenOf,
  type SessionState,
  sessionCookieName,
  signIn,
} from "./session";
import { databaseFacts, resetStatements, statementsSchema } from "./statements";
import { expect, record, test } from "./test";
import { WRITE_OVERRUN_MS } from "./writes";

/**
 * Part 3b: the database alone (docs/measure.md, "המסד לבד"; the plan's
 * 2.4), in the `database` project of part 3b's job, first of its three, so
 * nothing the loads at once or the clock's punches do is read here. Each
 * read of ./plans.ts as its viewer under RLS (./explain.ts: EXPLAIN
 * ANALYZE in a transaction rolled back), the same read asked of PostgREST
 * itself as that person, with the stack's API directly and their session's
 * token, and the statement PostgREST ran for it read from
 * pg_stat_statements to check the shape copied. The neighbour's reads as
 * its owner, each against its own rows, and none of the test business's
 * rows read by it. Nothing is written: every EXPLAIN's transaction is
 * rolled back, and PostgREST is only asked to read.
 */

test.describe.configure({ mode: "default" });

type Sql = ReturnType<typeof localDatabase>;

/** The run's people as a read's viewer, and the neighbour's owner. */
function viewerIds(
  run: RunFile,
  neighbourOwner: string,
): Record<PlanViewer, string | null> {
  return {
    owner: run.viewers.owner.id,
    scheduler: run.viewers.scheduler.id,
    lead: run.viewers.lead?.id ?? null,
    worker: run.viewers.worker.id,
    accountant: run.viewers.accountant.id,
    admin: run.viewers.admin.id,
    neighbourOwner,
  };
}

/** Applies one filter to a supabase-js read, as packages/db writes it. */
function filtered<
  T extends {
    eq(column: string, value: string): T;
    lt(column: string, value: string): T;
    gt(column: string, value: string): T;
    gte(column: string, value: string): T;
    is(column: string, value: null): T;
    in(column: string, values: readonly string[]): T;
    not(column: string, operator: string, value: string): T;
    or(filters: string): T;
  },
>(read: T, filter: Filter): T {
  switch (filter.op) {
    case "eq":
      return read.eq(filter.column, filter.value);
    case "lt":
      return read.lt(filter.column, filter.value);
    case "gt":
      return read.gt(filter.column, filter.value);
    case "gte":
      return read.gte(filter.column, filter.value);
    case "is":
      return read.is(filter.column, null);
    case "in":
      return read.in(filter.column, filter.values);
    case "notIn":
      return read.not(filter.column, "in", quotedList(filter.values));
    case "or":
      return read.or(orText(filter.any));
  }
}

/**
 * The read asked of PostgREST as the person, on the stack's API directly
 * (never through the counter, so it counts towards nothing): its status,
 * its time to the answer, its rows, and PostgREST's error code (57014 is
 * the role's statement timeout). The token is never printed.
 */
async function askRest(
  query: Query,
  token: string,
  publishableKey: string,
): Promise<NonNullable<PlanResult["rest"]>> {
  const client = createClient(DIRECT_SUPABASE_URL, publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const started = performance.now();
  let answer: {
    data: unknown;
    error: { code?: string } | null;
    status: number;
  };
  if (query.kind === "table") {
    let read = client.from(query.table).select(selectOf(query));
    for (const filter of query.filters) read = filtered(read, filter);
    // A keyset page's filters, after the row before it, as packages/db adds them.
    for (const filter of query.after ?? []) read = filtered(read, filter);
    for (const order of query.order) {
      read = read.order(order.column, { ascending: order.ascending });
    }
    if (query.range) read = read.range(query.range.first, query.range.last);
    else if (query.limit !== null) read = read.limit(query.limit);
    answer = await read;
  } else {
    // A number as a JSON number (`page_limit`), as packages/db sends it.
    const args = Object.fromEntries(
      Object.entries(query.args).map(([name, arg]) => [
        name,
        arg.type === "integer" ? Number(arg.value) : arg.value,
      ]),
    );
    let call = client.rpc(query.fn, args);
    for (const order of query.order) {
      call = call.order(order.column, { ascending: order.ascending });
    }
    if (query.range) call = call.range(query.range.first, query.range.last);
    answer = await call;
  }
  return {
    status: answer.status,
    ms: Math.round(performance.now() - started),
    rows: Array.isArray(answer.data) ? answer.data.length : null,
    code: answer.error?.code ?? null,
  };
}

/** Every statement pg_stat_statements kept since its reset, as postgres: their whole text, never printed. */
async function statementsNow(
  sql: Sql,
  schema: string,
): Promise<{ query: string; calls: number }[]> {
  return await sql<{ query: string; calls: number }[]>`
    select s.query, s.calls::int as calls
    from ${sql(schema)}.pg_stat_statements s
    where s.dbid = (select oid from pg_database where datname = current_database())`;
}

test("the database alone: each read as its viewer, the neighbour's against its own rows", async ({
  run,
  viewers,
}, testInfo) => {
  const env = readRunEnv(process.env);
  if (outOfTime(Date.now(), loadsDeadline("database", env), DATABASE_MS)) {
    test.skip(true, loadsOutOfTimeLine("database"));
  }
  test.setTimeout(DATABASE_MS + WRITE_OVERRUN_MS);
  const sql = localDatabase(process.env);
  const within = rolledBackIn(sql);
  const checks: CheckResult[] = [];
  const unplanned: string[] = [];
  const check = async (one: CheckResult) => {
    checks.push(one);
    await record(testInfo, one);
  };
  try {
    // The neighbour's owner, from the shape of the seed again.
    const s = shape({
      people: env.MEASURE_PEOPLE,
      depth: "history",
      months: run.months,
      anchor: new Date(run.anchor),
    });
    const neighbourOwner = s.neighbour.people.find(
      (person) => person.id === s.neighbour.owner,
    );
    if (!neighbourOwner) throw new Error("The neighbour has no owner");

    // Every viewer reads as `authenticated`: its own timeout is theirs, read
    // here with setup's own `databaseFacts` (which resets pg_stat_statements
    // too), the first query of this client.
    const facts = await databaseFacts(sql);
    const timeout = timeoutMs(facts.timeouts.authenticated);
    const timeouts: Record<PlanViewer, number | null> = {
      owner: timeout,
      scheduler: timeout,
      lead: timeout,
      worker: timeout,
      accountant: timeout,
      admin: timeout,
      neighbourOwner: timeout,
    };

    // Exact helper calls if the run's role may count them, else estimated.
    const track = await trackFunctions(within);
    console.log(
      track.allowed
        ? "track_functions: set for each read, so helper calls are exact"
        : `track_functions: refused (${track.why}), so helper calls are estimated`,
    );

    const window = payrollReadRange(
      run.thisMonth,
      ZONE,
      historyMonths(run.thisMonth).from,
    );
    const base: Omit<
      ReadInputs,
      | "offsets"
      | "cursors"
      | "corrected"
      | "week"
      | "announcement"
      | "feedCursor"
      | "team"
    > = {
      scale: SCALE.id,
      neighbour: NEIGHBOUR.id,
      slug: SCALE.slug,
      window: { from: window.from.toISOString(), to: window.to.toISOString() },
      since: monthRange(run.lastMonth, ZONE).from.toISOString(),
      now: new Date().toISOString(),
      viewers: viewerIds(run, neighbourOwner.id),
    };
    const inputs = await readInputs(within, base, run.targets.nextWeek);

    // Each viewer's token, for PostgREST, from the sessions signed in for
    // this project; the neighbour's owner signed in here.
    const cookie = sessionCookieName(env.NEXT_PUBLIC_SUPABASE_URL);
    const sessions: Partial<Record<PlanViewer, SessionState>> = {
      ...viewers,
      neighbourOwner: await signIn({
        email: neighbourOwner.email,
        business: NEIGHBOUR.id,
        supabaseUrl: env.MEASURE_SUPABASE_URL,
        appUrl: APP_URL,
        buildSupabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
        publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        secretKey: env.SUPABASE_SECRET_KEY,
      }),
    };
    const schema = await statementsSchema(sql);
    // Why pg_stat_statements could not be reset before a read: the first
    // refusal, said whole in plansShape's detail.
    let refused: string | null = null;

    const plans: PlanResult[] = [];
    for (const read of READS) {
      // A read that can't be planned fails the test at its end, the others
      // measured all the same.
      const plan: Plan | null = await planOf(
        within,
        read.key,
        inputs,
        track.allowed,
        timeouts,
      ).catch((error: unknown) => {
        unplanned.push(`${read.key}: ${firstLine(error)}`);
        return null;
      });
      if (!plan) {
        console.log(`${read.key}: nothing to read in this business`);
        continue;
      }
      const { query, statement, ...part } = plan;
      const state = sessions[read.viewer];
      let rest: PlanResult["rest"] = null;
      // A key of words.ts's `untested` when the shape can't be compared.
      let shapeCheck: PlanResult["shape"] = {
        matches: null,
        differences: [],
        why: state ? "noStatements" : "noSession",
      };
      if (state) {
        const reset = await resetStatements(sql, schema);
        rest = await askRest(
          query,
          accessTokenOf(state, cookie),
          env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        ).catch((error: unknown) => {
          console.log(
            `${read.key}: PostgREST was not asked (${firstLine(error)})`,
          );
          return null;
        });
        if (reset !== null) refused ??= reset;
        else if (schema !== null) {
          const theirs = statementFor(query, await statementsNow(sql, schema));
          const differences =
            theirs === null
              ? []
              : shapeDifferences(shapeOf(statement.text), shapeOf(theirs));
          // pg_stat_statements keeps no statement that failed: one the
          // role's timeout stopped can't be compared.
          shapeCheck =
            theirs === null
              ? {
                  matches: null,
                  differences,
                  why: rest?.code === "57014" ? "timedOut" : "notKept",
                }
              : { matches: differences.length === 0, differences, why: null };
        }
      }
      const one: PlanResult = { ...part, rest, shape: shapeCheck };
      plans.push(one);
      await record(testInfo, one);
    }

    // As the neighbour's owner, under RLS: none of the test business's rows.
    const seen = await within(async (tx) => {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: neighbourOwner.id, role: "authenticated" })}, true)`;
      await tx`set local role authenticated`;
      const [row] = await tx<
        {
          entries: number;
          log: number;
          lines: number;
          members: number;
          own: number;
        }[]
      >`
        select
          (select count(*)::int from public.time_entries where business_id = ${SCALE.id}) as entries,
          (select count(*)::int from public.audit_log where business_id = ${SCALE.id}) as log,
          (select count(*)::int from public.notifications where business_id = ${SCALE.id}) as lines,
          (select count(*)::int from public.memberships where business_id = ${SCALE.id}) as members,
          (select count(*)::int from public.time_entries where business_id = ${NEIGHBOUR.id}) as own`;
      return row;
    });
    await check({
      kind: "check",
      check: "neighbourIsolated",
      ok:
        seen !== undefined &&
        seen.entries === 0 &&
        seen.log === 0 &&
        seen.lines === 0 &&
        seen.members === 0 &&
        seen.own > 0,
      detail: `as the neighbour's owner: ${JSON.stringify(seen ?? null)} of the test business (entries, log, lines, members) and its own entries`,
    });

    // Whether every read measured is in the shape PostgREST ran, and
    // PostgREST answered it.
    await check(plansShapeCheck(plans, refused));
  } finally {
    await sql.end();
  }
  expect(unplanned).toEqual([]);
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});
