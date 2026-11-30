import type { Sql } from "postgres";
import type { Meta, Statements } from "./result";

/**
 * The database's own side of a screen (the plan's 2.1, part 2b):
 * pg_stat_statements reset before each of a screen's warm loads and read
 * as the load's numbers are taken, before its checks, sync, prefetches and press
 * (`statementsWindow`), so a press to another screen or a prefetch let go
 * is never counted as the load's; as
 * postgres on the local stack (`localDatabase` guards the address), with
 * no ALTER SYSTEM anywhere and `track` left at its default, `top` (a
 * function's own statements are its call's). Every role's statements but
 * the harness's own (its put-backs and checks run as postgres), normalized
 * by the extension and their literals masked again here, so no value of a
 * row is ever kept. If the extension is missing, or the run's role may not
 * reset or read it, the screen says why, and the counter's numbers stand
 * alone. And the facts that say why an answer was 500 or more: each API
 * role's own `statement_timeout`, and what the database writes to its log.
 */

/** The roles PostgREST and the auth server run statements as. */
export const API_ROLES = [
  "authenticator",
  "authenticated",
  "anon",
  "service_role",
] as const;

/** A role's `statement_timeout` among its settings (`pg_roles.rolconfig`), or null for none of its own. */
export function timeoutIn(config: readonly string[] | null): string | null {
  const entry = config?.find((one) => one.startsWith("statement_timeout="));
  return entry ? entry.slice("statement_timeout=".length) : null;
}

/** How many statements the page keeps of a screen: the slowest by their whole time. */
export const TOP = 10;

/** The longest a statement's text is kept, in characters. */
const QUERY_CHARS = 200;

/**
 * A statement's text as kept: the extension's normalized form, with any
 * literal it left masked again (a quoted string as '…', a number not of a
 * `$n` placeholder or a name as N), its white space folded, cut to 200
 * characters.
 */
export function maskQuery(query: string): string {
  const masked = query
    .replace(/'(?:[^']|'')*'/g, "'…'")
    .replace(/(?<![\w$.])\d+(?:\.\d+)?(?![\w.])/g, "N")
    .replace(/\s+/g, " ")
    .trim();
  return masked.length > QUERY_CHARS
    ? `${masked.slice(0, QUERY_CHARS - 1)}…`
    : masked;
}

/** An error's first line, as a reason. */
const why = (error: unknown) =>
  ((error as Error).message ?? String(error)).split("\n")[0] ?? "";

/** The schema pg_stat_statements is in, or null when the database has it not. */
export async function statementsSchema(sql: Sql): Promise<string | null> {
  const [row] = await sql<{ schema: string }[]>`
    select n.nspname as schema from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_stat_statements'`;
  return row?.schema ?? null;
}

/** Resets the statements: null when done, or why it could not be. */
export async function resetStatements(
  sql: Sql,
  schema: string | null,
): Promise<string | null> {
  if (schema === null) return "pg_stat_statements is not in this database";
  try {
    await sql`select ${sql(schema)}.pg_stat_statements_reset()`;
    return null;
  } catch (error) {
    return `pg_stat_statements could not be reset by the run's role: ${why(error)}`;
  }
}

type Row = { query: string; calls: number; rows: number; ms: number };

/** The same statement's rows of several reads (one a load) as one. */
function merged(rows: readonly Row[]): Row[] {
  const by = new Map<string, Row>();
  for (const row of rows) {
    const had = by.get(row.query);
    by.set(
      row.query,
      had
        ? {
            query: row.query,
            calls: had.calls + row.calls,
            rows: had.rows + row.rows,
            ms: had.ms + row.ms,
          }
        : { ...row },
    );
  }
  return [...by.values()];
}

/** The statements' sums, and the slowest `TOP`, masked: of one read, or of several, a statement's summed. */
export function statementsOf(rows: readonly Row[], loads: number): Statements {
  const sorted = merged(rows).sort((a, b) => b.ms - a.ms);
  return {
    ok: true,
    loads,
    calls: rows.reduce((sum, row) => sum + row.calls, 0),
    rows: rows.reduce((sum, row) => sum + row.rows, 0),
    ms: Math.round(rows.reduce((sum, row) => sum + row.ms, 0)),
    top: sorted.slice(0, TOP).map((row) => ({
      query: maskQuery(row.query),
      calls: row.calls,
      rows: row.rows,
      ms: Math.round(row.ms),
    })),
  };
}

/**
 * The statements since the reset, in this database, by every role but the
 * one the run asks as, as the extension keeps them; or why they could not
 * be read.
 */
async function statementRows(
  sql: Sql,
  schema: string | null,
): Promise<{ ok: true; rows: Row[] } | { ok: false; why: string }> {
  if (schema === null) {
    return { ok: false, why: "pg_stat_statements is not in this database" };
  }
  try {
    const rows = await sql<Row[]>`
      select s.query, s.calls::float8 as calls, s.rows::float8 as rows,
        s.total_exec_time::float8 as ms
      from ${sql(schema)}.pg_stat_statements s
      where s.dbid = (select oid from pg_database where datname = current_database())
        and s.userid <> (select oid from pg_roles where rolname = current_user)`;
    return { ok: true, rows: [...rows] };
  } catch (error) {
    return {
      ok: false,
      why: `pg_stat_statements could not be read by the run's role: ${why(error)}`,
    };
  }
}

/** The statements since the reset, summed and masked (`statementsOf`); or why they could not be read. */
export async function readStatements(
  sql: Sql,
  schema: string | null,
  loads: number,
): Promise<Statements> {
  const read = await statementRows(sql, schema);
  return read.ok ? statementsOf(read.rows, loads) : read;
}

/**
 * A screen's statements, each load's window apart: `open` resets them as
 * the load begins and `close` reads them once its numbers are taken
 * (`LoadOptions.statements` in ./collect.ts), so its press, the chat's
 * sync, the checks and the prefetches let go after it are never counted;
 * `result` sums every load read. A reset or a read that fails stops the
 * rest, and the screen says why.
 */
export function statementsWindow(sql: Sql, schema: string | null) {
  let refused: string | null =
    schema === null ? "pg_stat_statements is not in this database" : null;
  const rows: Row[] = [];
  let loads = 0;
  return {
    open: async (): Promise<void> => {
      if (refused === null) refused = await resetStatements(sql, schema);
    },
    close: async (): Promise<void> => {
      if (refused !== null) return;
      const read = await statementRows(sql, schema);
      if (!read.ok) {
        refused = read.why;
        return;
      }
      rows.push(...read.rows);
      loads += 1;
    },
    result: (): Statements =>
      refused === null
        ? statementsOf(rows, loads)
        : { ok: false, why: refused },
  };
}

/**
 * What setup records of the database: each API role's own timeout, whether
 * pg_stat_statements can be reset and read (null) or why not, and its
 * `log_min_messages`.
 */
export async function databaseFacts(sql: Sql): Promise<Meta["database"]> {
  const rows = await sql<{ role: string; config: string[] | null }[]>`
    select rolname as role, rolconfig as config from pg_roles
    where rolname = any(string_to_array(${API_ROLES.join(",")}, ','))`;
  const timeouts = Object.fromEntries(
    API_ROLES.map((role) => [
      role,
      timeoutIn(rows.find((row) => row.role === role)?.config ?? null),
    ]),
  );
  const schema = await statementsSchema(sql);
  const refused = await resetStatements(sql, schema);
  const read = refused === null ? await readStatements(sql, schema, 0) : null;
  const [log] = await sql<{ level: string }[]>`
    select current_setting('log_min_messages', true) as level`;
  return {
    timeouts,
    statements: refused ?? (read && !read.ok ? read.why : null),
    logMinMessages: log?.level ?? null,
  };
}
