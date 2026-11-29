import { patternOf, pluralBranches } from "./agree";
import type { WriteMeasure } from "./result";
import type { OutboundLine } from "./run";
import { importNumber, PREFIX } from "./scale/ids";

/**
 * Part 3a's writes (docs/measure.md, "הפעולות הכבדות"; the plan's 2.3 and
 * 2.5): what each one is and takes, and the pure parts of measuring them,
 * unit-tested in ./writes.test.ts. The writes themselves, through the
 * screens and the database, are ./writes.measure.ts, in the run's `writes`
 * project, after every screen's samples. Nothing here imports ./screens.ts,
 * which reads the writes' time for the run's budget.
 */

/**
 * The writes in the order the project makes them, each with what it is
 * estimated to take at 300 people (a first guess before any run of part
 * 3a, from parts 1b to 2b's loads: a load of the screen it starts from, its
 * presses, and the database's work; each test's own time is on the page
 * once it has run). The order matters: the 30 payslips by SQL come first,
 * since the database lets one person send 30 documents a minute and the
 * office's other sends come more than a minute later; publishing comes
 * before its changes; the files of last month come up just before the ZIP.
 */
export const WRITES = [
  // 30 send_document one after another, and the 31st refused.
  { key: "payslipsDb", ms: 20_000 },
  // /clock/team as the shift lead, and 20 entries confirmed one by one.
  { key: "confirm", ms: 60_000 },
  // The builder: one change, then "שמירת הטיוטה".
  { key: "saveDraft", ms: 25_000 },
  // The builder: a copy of last week and a fill from availability, unsaved.
  { key: "building", ms: 30_000 },
  // The database's part of the first publish 3 times, rolled back; then the
  // builder's "פרסום הסידור".
  { key: "publish", ms: 45_000 },
  // 10 shifts changed and "פרסום השינויים", with its 8 s for "ביטול".
  { key: "publishChanges", ms: 50_000 },
  // The same, 10 other shifts, with the counter's 40 ms on every request.
  { key: "publishChanges40", ms: 60_000 },
  // send_chat_message 10 times, then 5 senders at once 5 times; once in the
  // group's own composer, and /chat-sync after it.
  { key: "messages", ms: 40_000 },
  // A list of 20 items to the workers on /lists/send, then /lists/<id>.
  { key: "list", ms: 35_000 },
  // 300 on /team/import, taken back, and again at 40 ms.
  { key: "import", ms: 60_000 },
  // 22 people switched into a department of about 22.
  { key: "departments", ms: 40_000 },
  // Last month's file for payroll, as the accountant.
  { key: "payExport", ms: 60_000 },
  // The sample PDF to everyone, at 0 and at 40 ms.
  { key: "documentEveryone", ms: 45_000 },
  // 5 payslips on the send screen, one person each.
  { key: "payslipsUi", ms: 45_000 },
  // Last month's files uploaded at 150 KB, then the ZIP at 0 and at 40 ms.
  { key: "zip", ms: 150_000 },
] as const;

export type WriteKey = (typeof WRITES)[number]["key"];

/** The six viewers signed in again at the project's start, and its CPU benchmark. */
export const WRITES_PROJECT_MS = 10_000;

/** What the writes' project is estimated to take at 300 people. */
export function writesEstimateMs(): number {
  return WRITES.reduce((sum, write) => sum + write.ms, WRITES_PROJECT_MS);
}

/** One write's estimate. */
export function writeEstimateMs(key: WriteKey): number {
  return WRITES.find((write) => write.key === key)?.ms ?? 0;
}

/**
 * How far past its estimate a write may run before its test fails: the
 * same 3 minutes a screen's slowest load may run past its width's time
 * (measure/screens.test.ts adds it to the job's other minutes), so a write
 * started inside the budget never takes the job past its timeout.
 */
export const WRITE_OVERRUN_MS = 3 * 60_000;

/** A write's test timeout: its estimate, and the overrun past it. */
export function writeTimeoutMs(key: WriteKey): number {
  return writeEstimateMs(key) + WRITE_OVERRUN_MS;
}

// ------------------------------------------------------------- the inputs

/**
 * Next's default for a server action's body (next.config.ts sets no
 * `bodySizeLimit`): "1mb", which Next reads as 1,048,576 bytes. A body past
 * it is refused, so it is a hard failure (the plan's 2.6).
 */
export const ACTION_BODY_LIMIT = 1024 * 1024;

/** The review's payslip, what the ZIP's files are padded to. */
export const PAYSLIP_BYTES = 150 * 1024;

/** Files put up to Storage at once (the plan's 1.5). */
export const UPLOADS_AT_ONCE = 8;

/**
 * The committed sample PDF made `size` bytes long, the same bytes every
 * run: PDF comment lines after its end (`%` and zeros), which no reader
 * shows, so the file still opens and still starts as a PDF. Never shorter
 * than the sample.
 */
export function paddedPdf(sample: Uint8Array, size: number): Buffer {
  if (!Number.isInteger(size) || size < sample.length) {
    throw new Error(
      `A padded PDF is at least the sample's ${sample.length} bytes, not ${size}`,
    );
  }
  const pad = size - sample.length;
  const line = `%${"0".repeat(78)}\n`;
  const text = `\n${line.repeat(Math.ceil(pad / line.length) + 1)}`;
  return Buffer.concat([Buffer.from(sample), Buffer.from(text.slice(0, pad))]);
}

/** An Israeli mobile in E.164 as a person types it: "+972500006100" is "050-000-6100". */
export function typedNumber(e164: string): string {
  const match = /^\+9725(\d)(\d{3})(\d{4})$/.exec(e164);
  if (!match) throw new Error(`Not an Israeli mobile: ${e164}`);
  return `05${match[1]}-${match[2]}-${match[3]}`;
}

/** The import's name for its person `i` (0 to 299), as the database test names them. */
export const importName = (i: number) =>
  `מיובא/ת בדיקה ${String(i + 1).padStart(3, "0")}`;

/**
 * What the owner pastes on /team/import: a line for each person, a name
 * and a number of the import's own block (050-000-6100 to 6399, used
 * nowhere else), never claimed and removed with the business.
 */
export function importPaste(count = 300): string {
  return Array.from(
    { length: count },
    (_, i) => `${importName(i)}, ${typedNumber(importNumber(i))}`,
  ).join("\n");
}

/** A message's draft id (send_chat_message's), of the seed's prefix: the same every run. */
export function draftId(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999_999) {
    throw new Error(`No draft id #${n}`);
  }
  return `${PREFIX}-0012-4000-8000-${String(n).padStart(12, "0")}`;
}

/** The list the owner sends to the workers: a template of `items` checks, made by SQL first. */
export const LIST_NAME = "רשימת בדיקה של 20";

export function listTemplate(items = 20): {
  name: string;
  items: { kind: "check"; label: string }[];
} {
  return {
    name: LIST_NAME,
    items: Array.from({ length: items }, (_, i) => ({
      kind: "check" as const,
      label: `פריט בדיקה ${String(i + 1).padStart(2, "0")}`,
    })),
  };
}

/**
 * Any of a plural message's branches as a whole text, for a button or a
 * heading whose words carry a count ("הזמנת 300 אנשים", "העתקת 20
 * משמרות"): `#` and the count a number, any other placeholder anything.
 */
export function pluralPattern(message: string, arg = "count"): RegExp {
  const branches = pluralBranches(message, arg);
  const sources =
    branches.length > 0
      ? branches.map((branch) => patternOf(branch.text, arg).source)
      : [patternOf(message, arg).source];
  return new RegExp(`^\\s*(?:${sources.join("|")})\\s*$`);
}

/**
 * The text of ICU's `{arg, select, …}` branch for `value` in a message,
 * or its `other` branch: "שליחה לעובדים" of the list's send button for the
 * workers' role. The message itself when it has no select.
 */
export function selectBranch(
  message: string,
  value: string,
  arg = "role",
): string {
  const head = new RegExp(`\\{\\s*${arg}\\s*,\\s*select\\s*,`).exec(message);
  if (!head) return message;
  const branches = new Map<string, string>();
  let at = head.index + head[0].length;
  while (at < message.length) {
    const key = /^\s*([\w-]+)\s*\{/.exec(message.slice(at));
    if (!key?.[1]) break;
    at += key[0].length;
    let depth = 1;
    let text = "";
    while (at < message.length && depth > 0) {
      const char = message[at] ?? "";
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (depth > 0) text += char;
      at += 1;
    }
    branches.set(key[1], text);
  }
  return branches.get(value) ?? branches.get("other") ?? message;
}

// --------------------------------------------------------------- the week

/** A shift of next week as the database holds it, for choosing what to change. */
export type WeekShift = {
  id: string;
  name: string;
  day: string;
  start: string;
  assignees: readonly string[];
};

/** A shift to change on the builder: its card, and the person taken off it. */
export type ShiftChange = {
  shift: string;
  name: string;
  day: string;
  person: string;
};

/**
 * `count` shifts to change, one person taken off each, every person
 * another (so the people changed are `count`, and each is told once):
 * the earliest shifts first, none in `skip` (the first pass's), nobody in
 * `keep` (whoever publishes is never told). Fewer when the week has fewer.
 */
export function shiftChanges(
  shifts: readonly WeekShift[],
  count: number,
  skip: readonly string[] = [],
  keep: readonly string[] = [],
): ShiftChange[] {
  const sorted = [...shifts].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.start.localeCompare(b.start) ||
      a.name.localeCompare(b.name),
  );
  const taken = new Set(keep);
  const chosen: ShiftChange[] = [];
  for (const shift of sorted) {
    if (chosen.length >= count) break;
    if (skip.includes(shift.id)) continue;
    const person = shift.assignees.find((one) => !taken.has(one));
    if (!person) continue;
    taken.add(person);
    chosen.push({ shift: shift.id, name: shift.name, day: shift.day, person });
  }
  return chosen;
}

/** A first publish's line as the database wrote it, and the person's own shifts in the week. */
export type PublishedLine = { user: string; mine: number | null; own: number };

/** The lines whose `mine` is not the person's own count of shifts in the week. */
export function mineMismatches(lines: readonly PublishedLine[]): string[] {
  return lines
    .filter((line) => line.mine !== line.own)
    .map((line) => `${line.user}: mine ${line.mine}, own ${line.own}`);
}

/**
 * Whether the lines of a publish of changes went to exactly the people
 * changed: who was changed and not told, and who was told and not changed.
 */
export function toldOnly(
  told: readonly string[],
  changed: readonly string[],
): { missing: string[]; extra: string[] } {
  return {
    missing: changed.filter((one) => !told.includes(one)),
    extra: told.filter((one) => !changed.includes(one)),
  };
}

// -------------------------------------------------------------- the lines

/** The bell's lines a write touched, by kind, from the database's rows. */
export function linesOf(
  rows: readonly { kind: string; n: number; pushing: number }[],
): Pick<WriteMeasure, "lines" | "pushing"> {
  const lines: Record<string, number> = {};
  let pushing = 0;
  for (const row of rows) {
    lines[row.kind] = (lines[row.kind] ?? 0) + row.n;
    pushing += row.pushing;
  }
  return { lines, pushing };
}

/** Every line of a write, all kinds. */
export const linesTotal = (lines: Readonly<Record<string, number>>) =>
  Object.values(lines).reduce((sum, n) => sum + n, 0);

/**
 * A write's hard failures from what it measured (the plan's 2.6): a line
 * that went to a phone, a push delivery, an SMS code, a deadlock, an
 * action's body past Next's 1 MB. Each goes to the run's findings, which
 * never-send's "loads" fails on.
 */
export function writeFindings(
  write: string,
  measure: Pick<
    WriteMeasure,
    "pushing" | "deliveries" | "sms" | "deadlocks" | "bodyBytes"
  >,
): string[] {
  const findings: string[] = [];
  if (measure.pushing > 0) {
    findings.push(
      `${write}: ${measure.pushing} of the lines it touched were for a phone (push_state not 'none')`,
    );
  }
  if (measure.deliveries > 0) {
    findings.push(`${write}: ${measure.deliveries} push deliveries`);
  }
  if (measure.sms > 0) {
    findings.push(`${write}: ${measure.sms} new SMS codes`);
  }
  if ((measure.deadlocks ?? 0) > 0) {
    findings.push(`${write}: ${measure.deadlocks} deadlocks`);
  }
  if ((measure.bodyBytes ?? 0) > ACTION_BODY_LIMIT) {
    findings.push(
      `${write}: the action's body was ${measure.bodyBytes} bytes, past Next's 1 MB, which refuses it`,
    );
  }
  return findings;
}

// --------------------------------------------------------- people's work

/**
 * The whole task's minutes from a slice of it (the plan's 2.5): the
 * slice's pace times the whole, or the cap's own time when it is slower
 * (299 payslips at 30 a minute are 10 minutes however fast each one goes).
 */
export function wholeMinutes(task: {
  ms: number;
  done: number;
  whole: number;
  capPerMinute: number | null;
}): number {
  if (task.done <= 0 || task.whole <= 0) return 0;
  const paced = (task.ms / task.done) * task.whole;
  const capped =
    task.capPerMinute && task.capPerMinute > 0
      ? (task.whole / task.capPerMinute) * 60_000
      : 0;
  return Math.round((Math.max(paced, capped) / 60_000) * 10) / 10;
}

// -------------------------------------------------------- the server's RSS

/**
 * The Next server's processes, as the outbound recorder imported into each
 * wrote them (its self-check carries its pid): this run's, each once.
 */
export function serverPids(
  lines: readonly OutboundLine[],
  run: string,
): number[] {
  const pids = lines
    .filter((line) => line.run === run && line.kind === "self-check")
    .map((line) => line.pid)
    .filter((pid): pid is number => typeof pid === "number" && pid > 0);
  return [...new Set(pids)];
}

/** A process's resident memory from Linux's /proc/<pid>/status (`VmRSS`), in bytes. */
export function rssOfStatus(text: string): number | null {
  const kb = /^VmRSS:\s+(\d+)\s+kB\s*$/m.exec(text)?.[1];
  return kb === undefined ? null : Number(kb) * 1024;
}

/** A process's resident memory from `ps -o rss= -p <pid>` (kilobytes), in bytes. */
export function rssOfPs(text: string): number | null {
  const kb = /^\s*(\d+)\s*$/m.exec(text)?.[1];
  return kb === undefined ? null : Number(kb) * 1024;
}
