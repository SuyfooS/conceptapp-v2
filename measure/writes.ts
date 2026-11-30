import { z } from "zod";
import { patternOf, pluralBranches, pluralCount } from "./agree";
import type { CheckResult, WriteMeasure, WriteNote } from "./result";
import type { OutboundLine } from "./run";
import { importNumber, PREFIX } from "./scale/ids";
import { fill, WORDS } from "./words";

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
  // Last month's files uploaded at 150 KB, then the ZIP at 0 and at 40 ms,
  // then the office's list of documents, one desktop load.
  { key: "zip", ms: 180_000 },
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
 * The database's cap on one sender's documents: 30 in a minute, of their
 * documents sent and of their places for a file (`send_document`,
 * `reserve_document_upload`), the 31st refused ("Too many in a minute").
 */
export const DOCUMENTS_A_MINUTE = 30;

/**
 * Whether `coming` more documents of one sender must wait for the minute:
 * only when they and the `recent` ones of the last minute would pass the
 * cap. The 30 payslips by SQL ask for 30, so they start on a clear minute
 * and the 31st meets the cap.
 */
export function minuteWaits(recent: number, coming: number): boolean {
  return recent + coming > DOCUMENTS_A_MINUTE;
}

/**
 * `count` recipients in turn from `people`, the first again after the last:
 * at 30 the staff but the owner are 29, fewer than the 31 payslips, and a
 * person may get any number of documents (each its own line). None from
 * nobody.
 */
export function inTurn<T>(people: readonly T[], count: number): T[] {
  if (people.length === 0) return [];
  return Array.from(
    { length: count },
    (_, i) => people[i % people.length] as T,
  );
}

/**
 * How many people the first `sent` of `inTurn`'s list reached, each once:
 * the payslips' recipients, never the staff they are taken from (30 of
 * 299 at 300, and at 30 the 29 again).
 */
export function reachedOf<T>(people: readonly T[], sent: number): number {
  return new Set(people.slice(0, Math.max(0, sent))).size;
}

/** The 30 payslips' titles by SQL begin so: "תלוש בדיקה 01". */
export const PAYSLIP_TITLE = "תלוש בדיקה";

/**
 * The payroll file's type, as its route answers it (`XLSX_TYPE` in
 * app/(app)/clock/pay/export/xlsx.ts; writes.test.ts keeps them the same).
 */
export const PAYROLL_FILE_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * Whether the payroll file came down: a 200 with bytes of the
 * spreadsheet's type. A fetch follows redirects, so a session gone answers
 * with the sign-in page's HTML, a 200 with bytes too.
 */
export function payrollFileCame(answer: {
  status: number;
  bytes: number;
  type: string;
}): boolean {
  const type = answer.type.split(";")[0]?.trim().toLowerCase();
  return (
    answer.status === 200 && answer.bytes > 0 && type === PAYROLL_FILE_TYPE
  );
}

/**
 * A write's own action among those its page sent: the first whose body
 * carries `text` (a message's words), never one the page sends by itself
 * just before it (the conversation marks what it shows read as it
 * hydrates); the first of all without a text.
 */
export function actionCarrying<T>(
  sent: readonly T[],
  bodyOf: (one: T) => string,
  text?: string,
): T | undefined {
  return text === undefined
    ? sent[0]
    : sent.find((one) => bodyOf(one).includes(text));
}

/**
 * The shifts still short on the builder after the copy and the fill, as its
 * week switch says them: the pressed week's badge alone. Each week's button
 * carries its own count as hidden text (Segmented), the running week's
 * first and from the server, so only the week on the screen counts as it
 * stands. No badge is 0, as Segmented draws none at 0.
 */
export function shortOnScreen(
  gaps: string,
  weeks: readonly { pressed: boolean; text: string }[],
): number {
  const shown = weeks.find((one) => one.pressed);
  if (!shown) return 0;
  return pluralCount(gaps, shown.text.replace(/\s+/g, " ")) ?? 0;
}

/**
 * The entries a ZIP's end record counts, from the archive's last bytes:
 * the record's signature found from the end (a PDF stored whole may carry
 * the same four bytes), its total of entries at offset 10. StoredZip
 * (app/document-files/download/stored-zip.ts) writes no comment and no
 * ZIP64, so the record is its last 22 bytes. Null when there is none, as
 * for an answer that is not a ZIP.
 */
export function zipEntriesOf(tail: Uint8Array): number | null {
  for (let at = tail.length - 22; at >= 0; at -= 1) {
    if (
      tail[at] === 0x50 &&
      tail[at + 1] === 0x4b &&
      tail[at + 2] === 0x05 &&
      tail[at + 3] === 0x06
    ) {
      return (tail[at + 10] ?? 0) | ((tail[at + 11] ?? 0) << 8);
    }
  }
  return null;
}

/**
 * The month's files in the ZIP from its entries: the route writes one more
 * entry after them, the list of the documents (`downloadListName`), so N
 * files are N + 1 entries. None from no ZIP.
 */
export const zipFilesOf = (entries: number | null) =>
  entries === null ? 0 : Math.max(0, entries - 1);

/**
 * A press's last action that left by `at` (its page's arrival): the one
 * that did what was pressed when it takes more than one, as a PDF's send
 * takes its place for the file first (`startPdf`) and sends after
 * (`finishPdf`). None when none left by then.
 */
export function lastActionBy<T extends { at: number }>(
  actions: readonly T[],
  at: number,
): T | undefined {
  return actions.filter((one) => one.at <= at).at(-1);
}

/** Postgres's deadlock (40P01), as postgres.js rejects a query with it. */
export function isDeadlock(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "40P01"
  );
}

/**
 * What a run's writes leave in the test business that a second `pnpm
 * measure` on the same seed would measure the screens on, and that its own
 * writes would fail on: next week published, the import's invites, the 30
 * payslips by SQL. Setup refuses such a business (`untouched`), in words
 * that say to seed again; null when there is none of it.
 */
export function rerunRefusal(signs: {
  published: boolean;
  imported: number;
  payslips: number;
  /** Entries clocked in after the seed's moment: part 3b's punches, which Today, the clock and the hours read. */
  punched?: number;
}): string | null {
  const punched = signs.punched ?? 0;
  const found = [
    ...(signs.published ? ["next week published"] : []),
    ...(signs.imported > 0 ? [`${signs.imported} invites imported`] : []),
    ...(signs.payslips > 0 ? [`${signs.payslips} test payslips`] : []),
    ...(punched > 0 ? [`${punched} punches since the seed`] : []),
  ];
  return found.length === 0
    ? null
    : `An earlier run's writes changed the test business (${found.join(", ")}): run \`pnpm measure:seed\` again first`;
}

/** Setup's check that the business is as the seed made it (`rerunRefusal`): it fails on any sign of a run before. */
export function untouchedCheck(
  signs: Parameters<typeof rerunRefusal>[0],
): CheckResult {
  const touched = rerunRefusal(signs);
  return {
    kind: "check",
    check: "untouched",
    ok: touched === null,
    detail: touched ?? "as the seed made it",
  };
}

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

/**
 * The shifts the first publish of changes changed, as it keeps them for
 * the second (`FILES.changed`, this run's alone): the 40 ms pass skips
 * them, so its 10 are other shifts.
 */
const ChangedShifts = z.object({
  run: z.string(),
  shifts: z.array(z.string()),
});

/** The file's text for this run's first pass. */
export const changedShiftsFile = (run: string, shifts: readonly string[]) =>
  JSON.stringify(ChangedShifts.parse({ run, shifts }));

/** The first pass's shifts from the file's text, when it is this run's; none otherwise. */
export function changedShiftsOf(text: string | null, run: string): string[] {
  if (text === null) return [];
  try {
    const file = ChangedShifts.parse(JSON.parse(text));
    return file.run === run ? file.shifts : [];
  } catch {
    return [];
  }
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

// ------------------------------------------------------------- the checks

/**
 * Whether each of the writes' checks passed, from what the write read: a
 * write refused, or one that wrote other than it should, fails its test
 * and the run (the plan's 2.6). Pure, so each is unit-tested passing and
 * failing (./writes.test.ts), and the spec gives each check the one of its
 * name (`check("x", passes.x(…), …)`, pinned there too).
 */
export const passes = {
  /** The 30 went, a line each, and the 31st's line only if it went. */
  payslipsSent: (a: { sent: number; lines: number; refused: boolean }) =>
    a.sent === DOCUMENTS_A_MINUTE && a.lines === a.sent + (a.refused ? 0 : 1),
  /** The 31st was refused by the cap itself, not by anything else. */
  payslipsRefused: (refused: string | null) =>
    refused !== null && /Too many in a minute/.test(refused),
  /** Every approval pressed reached the database. */
  confirmed: (a: { confirmed: number | undefined; pressed: number }) =>
    a.confirmed === a.pressed,
  /** The person taken off is off the shift in the database. */
  saved: (left: number | undefined) => left === 0,
  /** Each of the three rolled-back publishes wrote a line for everyone told. */
  publishDbLines: (a: { lines: readonly number[]; told: number }) =>
    a.lines.length === 3 && a.lines.every((n) => n === a.told),
  /** A line for everyone told, each with their own shifts, none for the accountant. */
  publishedLines: (a: {
    lines: number;
    told: number;
    mismatched: number;
    accountant: number | undefined;
  }) => a.lines === a.told && a.mismatched === 0 && a.accountant === 0,
  /** Lines for exactly the people changed (`toldOnly`). */
  changedLines: (told: {
    missing: readonly string[];
    extra: readonly string[];
  }) => told.missing.length === 0 && told.extra.length === 0,
  /** A line for everyone but the sender each time, and for everyone in each round at once. */
  messageLines: (a: {
    alone: readonly number[];
    each: number;
    rounds: readonly number[];
    staff: number;
  }) =>
    a.alone.every((n) => n === a.each) && a.rounds.every((n) => n === a.staff),
  /** No deadlock, and every one of the five rounds' messages went. */
  noDeadlock: (a: { deadlocks: number; sent: number; senders: number }) =>
    a.deadlocks === 0 && a.sent === a.senders * 5,
  /** To the workers' role, its 20 items, and its own line for every worker. */
  listPeople: (a: {
    role: string | null | undefined;
    items: number | undefined;
    told: number | undefined;
    workers: number | undefined;
  }) =>
    a.role === "worker" &&
    a.items === 20 &&
    (a.workers ?? 0) > 0 &&
    a.told === a.workers,
  /** 300 invites made, waiting beside those from before. */
  imported: (a: { made: number; waiting: number; before: number }) =>
    a.made === 300 && a.waiting === a.before + 300,
  /** The take-back answered, every invite it made closed, those from before still waiting. */
  importUndone: (a: {
    status: number | undefined;
    cancelled: number;
    made: number;
    waiting: number;
    before: number;
  }) => a.status === 200 && a.cancelled === a.made && a.waiting === a.before,
  /** The payroll file came down as the spreadsheet (`payrollFileCame`). */
  exportFile: (answer: Parameters<typeof payrollFileCame>[0]) =>
    payrollFileCame(answer),
  /** One recipient and one line for everyone on the staff but the sender. */
  documentRecipients: (a: {
    recipients: number | undefined;
    lines: number;
    everyone: number;
  }) => a.recipients === a.everyone && a.lines === a.everyone,
  /** Every one of the month's files went up, and there were some. */
  uploaded: (a: { up: number; files: number }) => a.up === a.files && a.up > 0,
  /** The ZIP came whole: every file of the month, and the list beside them. */
  zipComplete: (a: { status: number; entries: number | null; files: number }) =>
    a.status === 200 && a.entries === a.files + 1,
};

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

/** A write's measure, everything not said at nothing (part 3b's clock and loads at once make theirs with it). */
export function writeMeasure(
  partial: Partial<WriteMeasure> = {},
): WriteMeasure {
  return {
    delayMs: 0,
    requests: null,
    waves: null,
    bodyBytes: null,
    answerBytes: null,
    sentBytes: null,
    samplesMs: [],
    lines: {},
    pushing: 0,
    deliveries: 0,
    sms: 0,
    counts: {},
    peakRssBytes: null,
    lockWaits: null,
    deadlocks: null,
    heldMs: null,
    notes: [],
    ...partial,
  };
}

// -------------------------------------------------------------- the notes

export type NoteKey = keyof (typeof WORDS)["he"]["notes"];

/**
 * A write's note: its key, which the page says in its own language
 * (words.ts's `notes`), its values, and its English text for result.json.
 */
export function noteOf(
  key: NoteKey,
  values: Readonly<Record<string, string | number>> = {},
): WriteNote {
  return {
    key,
    values: { ...values },
    text: fill(WORDS.en.notes[key], values),
  };
}

/**
 * The page's link prefetches and chat syncs during a write's window, added
 * to its notes once (`background`): their Supabase calls are in its
 * requests, which loads hold apart and a write's page does not, since
 * holding them could hold the navigation a write waits for.
 */
export function withBackground(
  notes: readonly WriteNote[],
  heard: { prefetch: number; sync: number },
): WriteNote[] {
  if (heard.prefetch === 0 && heard.sync === 0) return [...notes];
  const before = notes.find((one) => one.key === "background");
  const prefetches = heard.prefetch + Number(before?.values.prefetches ?? 0);
  const syncs = heard.sync + Number(before?.values.syncs ?? 0);
  return [
    ...notes.filter((one) => one !== before),
    noteOf("background", { prefetches, syncs }),
  ];
}

/** The notes `syncCall` writes (English, a load's), as a write's: the one it has by its key, any other as it is. */
export function syncNotesOf(texts: readonly string[]): WriteNote[] {
  return texts.map((text) =>
    text === "Supabase was never quiet before a sync"
      ? noteOf("notQuietSync")
      : noteOf("other", { text }),
  );
}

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
 * A people's-work slice with nothing to do (no department, no switch left
 * off): it says why on the page and fails nothing.
 */
export class NothingToDo extends Error {}

/**
 * What a slice of the people's work that writes (the payslips from the
 * screen, the departments) says when it stops: why, on the page, its first
 * line alone; and, unless it had nothing to do, the same as its failure,
 * which fails its test once its line is kept (a write refused, a screen
 * that never said done: docs/measure.md, what fails the run).
 */
export function sliceError(error: unknown): {
  why: string;
  failed: string | null;
} {
  const message = error instanceof Error ? error.message : String(error);
  const why = message.split("\n")[0] ?? "";
  return { why, failed: error instanceof NothingToDo ? null : why };
}

/**
 * The whole task's minutes from a slice of it (the plan's 2.5), at the
 * slice's pace: its time an item times the whole. The cap's own minutes are
 * apart (`capMinutes`), and the page says both.
 */
export function wholeMinutes(task: {
  ms: number;
  done: number;
  whole: number;
}): number {
  if (task.done <= 0 || task.whole <= 0) return 0;
  return Math.round(((task.ms / task.done) * task.whole) / 6_000) / 10;
}

/**
 * The fewest minutes a cap leaves the whole task, however fast each item
 * goes (299 payslips at 30 a minute are about 10); null without a cap.
 */
export function capMinutes(
  whole: number,
  capPerMinute: number | null,
): number | null {
  if (!capPerMinute || capPerMinute <= 0 || whole <= 0) return null;
  return Math.round((whole / capPerMinute) * 10) / 10;
}

/** The whole task's taps at the slice's taps an item: 5 a payslip are 1,495 for 299. */
export function wholeTaps(task: {
  taps: number;
  done: number;
  whole: number;
}): number {
  if (task.done <= 0 || task.whole <= 0) return 0;
  return Math.round((task.taps / task.done) * task.whole);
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
