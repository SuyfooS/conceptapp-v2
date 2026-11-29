import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Why Supabase answered 500 or more, without reading a body (part 2b): the
 * local Postgres container's own log for the measuring (`docker logs`,
 * read by the workflow's step after it), counted by what it says, and the
 * counter's answers of 500 or more by what was asked. Run by Node itself,
 * its types stripped, so it imports nothing but `node:` modules.
 *
 * Nothing of a row's value is kept or printed: a statement's text, its
 * details and its context lines are never read (STATEMENT, DETAIL, CONTEXT,
 * QUERY, HINT), and in an error's own message every quoted part, id and
 * number is masked. Run 46241127751 had the accountant's pay reads at 300
 * answer 500, the cause not confirmed: a statement past its role's
 * `statement_timeout`, a parallel query out of the container's shared
 * memory (Docker gives /dev/shm 64 MB), or something else; this says which.
 */

export type Level = "ERROR" | "FATAL" | "PANIC";

export type Kind = "timeout" | "cancelled" | "lock" | "memory" | "other";

/** What the database said, masked: its level, its kind, its message. */
export type Said = { level: Level; kind: Kind; message: string };

/** A message with every quoted part, id and number masked, its white space folded. */
export function maskMessage(message: string): string {
  return message
    .replace(/"(?:[^"\\]|\\.)*"/g, '"…"')
    .replace(/'(?:[^'\\]|\\.)*'/g, "'…'")
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      "…",
    )
    .replace(/\d+/g, "N")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
}

/** What kind of failure a message is. */
export function kindOf(message: string): Kind {
  if (/canceling statement due to statement timeout/i.test(message)) {
    return "timeout";
  }
  if (/canceling statement due to user request/i.test(message)) {
    return "cancelled";
  }
  if (/lock timeout|deadlock detected/i.test(message)) return "lock";
  if (
    /out of memory|could not resize shared memory segment|no space left on device/i.test(
      message,
    )
  ) {
    return "memory";
  }
  return "other";
}

/** The parts of a log line that carry a statement or its values, never read. */
const CARRIES_VALUES = /\b(STATEMENT|DETAIL|CONTEXT|QUERY|HINT):/;

/**
 * One line of the log: an ERROR, FATAL or PANIC with its message, in the
 * stderr format (`… ERROR:  message`) or csvlog's (`,"ERROR","57014","message"`);
 * null for any other line, and for one whose level comes after a part that
 * carries values.
 */
export function saidIn(line: string): Said | null {
  const csv = /,"(ERROR|FATAL|PANIC)","[0-9A-Z]{5}","((?:[^"]|"")*)"/.exec(
    line,
  );
  const plain = csv ? null : /\b(ERROR|FATAL|PANIC):\s+(.*)$/.exec(line);
  const found = csv ?? plain;
  if (!found?.[1] || found[2] === undefined) return null;
  if (CARRIES_VALUES.test(line.slice(0, found.index))) return null;
  const raw = csv ? found[2].replace(/""/g, '"') : found[2];
  return {
    level: found[1] as Level,
    kind: kindOf(raw),
    message: maskMessage(raw),
  };
}

export type LogCounts = {
  read: boolean;
  lines: number;
  byKind: Record<Kind, number>;
  fatal: number;
  messages: { message: string; level: Level; count: number }[];
};

/**
 * When a line was written, when it starts with Postgres's timestamp
 * (`2026-11-29 10:00:00.123 UTC`, quoted in csvlog), in epoch ms; null for
 * a line without one.
 */
export function writtenAt(line: string): number | null {
  const at = /^"?(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)/.exec(
    line,
  );
  if (!at) return null;
  const ms = Date.parse(`${at[1]}T${at[2]}Z`);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Every failure the log holds, counted by kind and by masked message; with
 * `since`, only the lines written from then (a line with no time of its
 * own is kept: `docker logs --since` has already chosen it).
 */
export function countsOf(log: string | null, since?: number): LogCounts {
  const byKind: Record<Kind, number> = {
    timeout: 0,
    cancelled: 0,
    lock: 0,
    memory: 0,
    other: 0,
  };
  const messages = new Map<string, { level: Level; count: number }>();
  let fatal = 0;
  const lines = (log === null ? [] : log.split(/\r?\n/)).filter((line) => {
    const at = since === undefined ? null : writtenAt(line);
    return at === null || since === undefined || at >= since;
  });
  for (const line of lines) {
    const said = saidIn(line);
    if (!said) continue;
    if (said.level === "ERROR") byKind[said.kind] += 1;
    else fatal += 1;
    const key = `${said.level} ${said.message}`;
    const seen = messages.get(key) ?? { level: said.level, count: 0 };
    seen.count += 1;
    messages.set(key, seen);
  }
  return {
    read: log !== null,
    lines: lines.filter((line) => line.trim() !== "").length,
    byKind,
    fatal,
    messages: [...messages]
      .map(([key, value]) => ({
        message: key.slice(value.level.length + 1),
        level: value.level,
        count: value.count,
      }))
      .sort((a, b) => b.count - a.count),
  };
}

/** What a Supabase request asked for, by its path alone: a table, a function, the auth server, Storage. */
export function askedOf(path: string): string {
  const rpc = /^\/rest\/v1\/rpc\/([^/?]+)/.exec(path);
  if (rpc?.[1]) return `rpc:${rpc[1]}`;
  const table = /^\/rest\/v1\/([^/?]+)/.exec(path);
  if (table?.[1]) return `table:${table[1]}`;
  const auth = /^\/auth\/v1\/([^/?]*)/.exec(path);
  if (auth) return `auth:${auth[1] ?? ""}`;
  return path.startsWith("/storage/v1/") ? "storage" : "other";
}

/** The counter's answers of 500 or more, by what was asked and the status, from its lines. */
export function counterErrorsOf(
  jsonl: string | null,
): { asked: string; status: number; count: number }[] {
  const counts = new Map<string, number>();
  for (const line of (jsonl ?? "").split(/\r?\n/)) {
    if (line.trim() === "") continue;
    let record: { path?: unknown; status?: unknown };
    try {
      record = JSON.parse(line) as { path?: unknown; status?: unknown };
    } catch {
      continue;
    }
    if (typeof record.status !== "number" || record.status < 500) continue;
    const key = `${askedOf(String(record.path ?? ""))} ${record.status}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .map(([key, count]) => {
      const at = key.lastIndexOf(" ");
      return {
        asked: key.slice(0, at),
        status: Number(key.slice(at + 1)),
        count,
      };
    })
    .sort((a, b) => b.count - a.count);
}

/** The log's counts and the counter's, in English, for the workflow's log. */
export function reportOf(
  log: LogCounts,
  answers: readonly { asked: string; status: number; count: number }[],
): string {
  const out: string[] = [];
  if (!log.read) {
    out.push("The database's log could not be read.");
  } else {
    out.push(
      `The database's own log while the screens were measured (${log.lines} lines), values masked:`,
      `  statements past their timeout: ${log.byKind.timeout}`,
      `  statements cancelled: ${log.byKind.cancelled}`,
      `  lock timeouts or deadlocks: ${log.byKind.lock}`,
      `  out of memory or shared memory: ${log.byKind.memory}`,
      `  other errors: ${log.byKind.other}`,
      `  fatal: ${log.fatal}`,
    );
    for (const one of log.messages.slice(0, 20)) {
      out.push(`    ${one.count} × ${one.level} ${one.message}`);
    }
  }
  const total = answers.reduce((sum, one) => sum + one.count, 0);
  out.push(`Supabase answers of 500 or more on the counter: ${total}`);
  for (const one of answers.slice(0, 20)) {
    out.push(`    ${one.count} × ${one.asked} (${one.status})`);
  }
  return `${out.join("\n")}\n`;
}

/** One Hebrew paragraph for the job's page. */
export function hebrewOf(
  log: LogCounts,
  answers: readonly { count: number }[],
): string {
  const total = answers.reduce((sum, one) => sum + one.count, 0);
  if (!log.read) {
    return `**שגיאות המסד בזמן המדידה:** היומן של המסד המקומי לא נקרא. Supabase ענה 500 ומעלה ${total} פעמים.\n`;
  }
  const { timeout, memory, lock, cancelled, other } = log.byKind;
  return `**שגיאות המסד בזמן המדידה** (מהיומן של Postgres המקומי, בלי ערכים): ${timeout} פקודות שנעצרו כי עברו את הזמן המרבי שלהן, ${memory} בגלל זיכרון, ${lock} בגלל נעילה, ${cancelled} שבוטלו, ו-${other} שגיאות אחרות. Supabase ענה 500 ומעלה ${total} פעמים. הפירוט, בלי ערכים, בלוג של השלב "The summary".\n`;
}

const readOrNull = (path: string | undefined) =>
  path && existsSync(path) ? readFileSync(path, "utf8") : null;

// Run by the workflow: the log ("" when it could not be read), the
// counter's lines, where to write, and when the measuring began.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [logPath, counterPath, outDir = "measure/out", since] =
    process.argv.slice(2);
  const from = since ? Date.parse(since) : Number.NaN;
  const log = countsOf(
    readOrNull(logPath),
    Number.isNaN(from) ? undefined : from,
  );
  const answers = counterErrorsOf(readOrNull(counterPath));
  writeFileSync(join(outDir, "database-log.txt"), reportOf(log, answers));
  writeFileSync(join(outDir, "database-log.he.md"), hebrewOf(log, answers));
}
