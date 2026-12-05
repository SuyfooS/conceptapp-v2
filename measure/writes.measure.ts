import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { CHAT_SYNC_PATH } from "@domain/chat-sync";
import type { Browser, Page, Request, TestInfo } from "@playwright/test";
import type postgres from "postgres";
import { pluralCount } from "./agree";
import { type AppWords, appWords, headOf } from "./app-words";
import {
  callsSince,
  counterDelay,
  counterFindings,
  counterState,
  heldKind,
  keepFindings,
  listPollUrl,
  measureLoad,
  median,
  messagesFirstKey,
  onGuardedPage,
  quiet,
  syncCall,
} from "./collect";
import { writeOutOfTimeLine } from "./reporter";
import type {
  CheckResult,
  WorkResult,
  WriteMeasure,
  WriteNote,
  WriteResult,
} from "./result";
import { OutboundLine, type RunFile } from "./run";
import { FILES, outPath, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import {
  CONTENT,
  deadlineFor,
  literal,
  outOfTime,
  runEstimate,
  SCREENS,
  shiftCardName,
} from "./screens";
import type { SessionState } from "./session";
import { stackStorage } from "./storage";
import {
  deviceOf,
  expect,
  findingsTo,
  record,
  test,
  type Viewers,
} from "./test";
import {
  actionCarrying,
  changedShiftsFile,
  changedShiftsOf,
  draftId,
  importPaste,
  inTurn,
  isDeadlock,
  LIST_NAME,
  lastActionBy,
  linesOf,
  listTemplate,
  mineMismatches,
  minuteWaits,
  NothingToDo,
  noteOf,
  PAYSLIP_BYTES,
  PAYSLIP_TITLE,
  paddedPdf,
  passes,
  pluralPattern,
  reachedOf,
  rssOfPs,
  rssOfStatus,
  selectBranch,
  serverPids,
  shiftChanges,
  shortOnScreen,
  sliceError,
  syncNotesOf,
  toldOnly,
  UPLOADS_AT_ONCE,
  type WeekShift,
  type WriteKey,
  wholeMinutes,
  withBackground,
  writeEstimateMs,
  writeFindings,
  writeTimeoutMs,
  zipEntriesOf,
  zipFilesOf,
} from "./writes";

/**
 * Part 3a: the heavy writes (docs/measure.md, "הפעולות הכבדות"; the plan's
 * 2.3), in the run's `writes` project, which the one worker takes after the
 * desktop's (it depends on setup alone, so a screen that fails never skips
 * it), so every write comes after every screen's samples and no screen
 * reads its result. Each is made as its people make it, through the screen where the
 * plan says so, by SQL where it times the database's own part, and each
 * says what it touched: the bell's lines (none for a phone), what it made,
 * its calls and bytes. Nothing it writes is put back: the next run's seed
 * cleans first, and the workflow's clean takes the business and its files
 * away (./scale/clean.ts, the files through Storage's API).
 *
 * Every page here is refused and heard as a load is (`onGuardedPage`), its
 * findings kept with the counter's for its window, and every write's own
 * findings (a line for a phone, an SMS code, a push, a deadlock, an
 * action's body past 1 MB) go to the run's findings: never-send fails on
 * them. A test's checks fail it, and the next test runs all the same.
 */

test.describe.configure({ mode: "default" });

type Sql = ReturnType<typeof localDatabase>;
type Tx = postgres.TransactionSql;

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** How long a heavy screen may take to be ready at 300 before a write starts on it. */
const SCREEN_MS = 180_000;

/** How long a write held for "ביטול" may take to go: the screen's 8 s (`HOLD_MS`), and room. */
const UNDO_WAIT_MS = 90_000;

/** The run's own deadline for its writes, from its start; null for a spec run on its own. */
function writesDeadline(): number | null {
  const env = readRunEnv(process.env);
  return env.MEASURE_STARTED_AT === undefined
    ? null
    : deadlineFor(
        "writes",
        env.MEASURE_STARTED_AT,
        env.MEASURE_BUDGET_MINUTES * 60_000,
        runEstimate(SCREENS, env.MEASURE_SAMPLES),
      );
}

/**
 * A write's start: skipped when its estimate would end past the writes'
 * deadline (named in Hebrew, as a screen out of time is), and timed out at
 * its estimate and the overrun a screen has too.
 */
function begin(key: WriteKey): void {
  if (outOfTime(Date.now(), writesDeadline(), writeEstimateMs(key))) {
    test.skip(true, writeOutOfTimeLine(key));
  }
  test.setTimeout(writeTimeoutMs(key));
}

/** A write's measure, everything not said at nothing. */
function measureOf(partial: Partial<WriteMeasure> = {}): WriteMeasure {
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

/** The database's moment, as its rows are stamped (`clock_timestamp`, never a transaction's start). */
async function dbNow(sql: Sql): Promise<string> {
  const [row] = await sql<
    { now: string }[]
  >`select clock_timestamp()::text as now`;
  if (!row) throw new Error("No time from the database");
  return row.now;
}

/**
 * What a write touched in the bell since `since`, by kind, and whether
 * anything of it could reach a person: a line not 'none', a delivery of
 * the business, an SMS code, each since then, so a write is never blamed
 * for one an earlier write made (never-send's own check counts them all).
 */
async function sentSince(
  sql: Sql,
  business: string,
  since: string,
): Promise<Pick<WriteMeasure, "lines" | "pushing" | "deliveries" | "sms">> {
  const rows = await sql<{ kind: string; n: number; pushing: number }[]>`
    select n.kind, count(*)::int as n,
      count(*) filter (where n.push_state <> 'none')::int as pushing
    from public.notifications n
    where n.business_id = ${business} and n.created_at >= ${since}::timestamptz
    group by n.kind`;
  const [other] = await sql<{ deliveries: number; sms: number }[]>`
    select
      (select count(*)::int from public.push_deliveries d
        join public.notifications n on n.id = d.notification_id
        where n.business_id = ${business}
          and d.created_at >= ${since}::timestamptz) as deliveries,
      (select count(*)::int from dev.sms_codes c
        where c.created_at >= ${since}::timestamptz) as sms`;
  return {
    ...linesOf(rows),
    deliveries: other?.deliveries ?? 0,
    sms: other?.sms ?? 0,
  };
}

/** Active people on the staff but one: who a message, a publish or a document to everyone tells. */
async function staffBut(
  sql: Sql,
  business: string,
  but: string,
): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.memberships m
    where m.business_id = ${business} and m.active
      and private.is_staff_role(m.role) and m.user_id <> ${but}`;
  return row?.n ?? 0;
}

class RolledBack extends Error {}

/** Runs `run` in a transaction that is rolled back: its value, as nothing it wrote stays. */
async function rolledBack<T>(sql: Sql, run: (tx: Tx) => Promise<T>) {
  let value: T | undefined;
  try {
    await sql.begin(async (tx) => {
      value = await run(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
  return value as T;
}

/** Adds the findings not there already: an action's body found as it went is found again with its write. */
function keepNew(findings: string[], found: readonly string[]): void {
  for (const one of found) if (!findings.includes(one)) findings.push(one);
}

/** Hands over a write's part, its findings to the run's (`findings`, kept by its page or by SQL). */
async function keepWrite(
  testInfo: TestInfo,
  write: WriteResult,
  findings: string[],
): Promise<void> {
  if (write.measure) {
    keepNew(findings, writeFindings(write.write, write.measure));
  }
  await record(testInfo, write);
}

/**
 * A check, recorded at once and kept for the test's end; given `untested`
 * (a key of words.ts's `untested`), one the run could not make, which
 * neither passes nor fails and says why.
 */
function checker(testInfo: TestInfo, checks: CheckResult[]) {
  return async (
    check: string,
    ok: boolean,
    detail: string,
    untested?: string,
  ) => {
    const one: CheckResult =
      untested === undefined
        ? { kind: "check", check, ok, detail }
        : { kind: "check", check, ok: true, detail, untested };
    checks.push(one);
    await record(testInfo, one);
  };
}

const failedOf = (checks: readonly CheckResult[]) =>
  checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`);

// ---------------------------------------------------------- in the page

/** In the page: a status shown (role status, or an `<output>`) holding `text`. Self-contained. */
function statusSays(text: string): boolean {
  const flat = (value: string) => value.replace(/\s+/g, " ").trim();
  return Array.from(document.querySelectorAll('[role="status"], output')).some(
    (element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        getComputedStyle(element).visibility !== "hidden" &&
        flat(element.textContent ?? "").includes(flat(text))
      );
    },
  );
}

/** In the page: nothing matches `selector` any more. Self-contained. */
function goneFrom(selector: string): boolean {
  return document.querySelector(selector) === null;
}

/** In the page: an element of `spec.selector`, shown, whose text matches `spec.pattern`. Self-contained. */
function textShown(spec: { selector: string; pattern: string }): boolean {
  const pattern = new RegExp(spec.pattern);
  return Array.from(document.querySelectorAll(spec.selector)).some(
    (element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        pattern.test((element.textContent ?? "").replace(/\s+/g, " ").trim())
      );
    },
  );
}

/** What an in-page check of what shows takes: a text or a selector, or a selector and a pattern. */
type ShownArg = string | { selector: string; pattern: string };

/** Until the frame in which the page shows it, asked every frame: a write's time to that frame. */
async function untilShown<T extends ShownArg>(
  page: Page,
  shown: (arg: T) => boolean,
  arg: T,
  timeout: number,
): Promise<void> {
  await page.waitForFunction(
    shown as (arg: ShownArg) => boolean,
    arg as ShownArg,
    { polling: "raf", timeout },
  );
}

/** The server actions the page sends from now on, each with when it left. */
function actionsOf(page: Page): { at: number; request: Request }[] {
  const sent: { at: number; request: Request }[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      sent.push({ at: Date.now(), request });
    }
  });
  return sent;
}

/** An action's body as the page sent it, in bytes. */
const bodyOf = (request: Request | undefined) =>
  request ? (request.postDataBuffer()?.length ?? 0) : null;

/** An action's own time, from the browser's timing: request to its answer's end. */
async function actionMsOf(request: Request | undefined) {
  if (!request) return null;
  const response = await request.response().catch(() => null);
  await response?.finished().catch(() => null);
  const timing = request.timing();
  return timing.responseEnd >= 0 ? Math.round(timing.responseEnd) : null;
}

/**
 * The write's action once it has gone, up to `timeout`: the first, or the
 * first whose body carries `carrying` (`actionCarrying`), its body read at
 * once, so a body past Next's 1 MB is a finding of the page's (`findings`,
 * kept as its context closes) even when nothing answers it.
 */
async function actionGone(
  sent: { at: number; request: Request }[],
  write: string,
  findings: string[],
  timeout = 30_000,
  carrying?: string,
): Promise<{ at: number; request: Request }> {
  const until = Date.now() + timeout;
  const mine = () =>
    actionCarrying(
      sent,
      (one) => one.request.postDataBuffer()?.toString("utf8") ?? "",
      carrying,
    );
  while (!mine() && Date.now() < until) await sleep(25);
  const went = mine();
  if (!went) throw new Error(`${write}: its action never went`);
  keepNew(
    findings,
    writeFindings(write, {
      pushing: 0,
      deliveries: 0,
      sms: 0,
      deadlocks: null,
      bodyBytes: bodyOf(went.request),
    }),
  );
  return went;
}

/**
 * Until `shown` (what the screen says once the write is done), or until
 * the action's answer refuses it: Next answers a body past its limit with
 * a 500 for a fetch action, and the screen then never says done, so the
 * write fails at once with the status and the body's size, not at its
 * timeout. `shown` is started before the action went, at the press.
 */
async function shownOrRefused(
  went: { request: Request },
  write: string,
  shown: Promise<unknown>,
): Promise<void> {
  const never = new Promise<never>(() => {});
  const refused = went.request.response().then(
    (response) =>
      response && response.status() >= 400 ? response.status() : never,
    () => never,
  );
  const outcome = await Promise.race([shown.then(() => null), refused]);
  if (outcome !== null) {
    throw new Error(
      `${write}: its action was answered ${outcome}, its body ${bodyOf(went.request)} bytes`,
    );
  }
}

/** A promise waited for later, marked as heard now: one that fails before then never goes unhandled. */
function later<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => undefined);
  return promise;
}

/**
 * The counter's window of a write made on a page: quiet first, then every
 * call from the press until quiet again, its findings (a refresh, a 5xx, a
 * silent cut) the page's. The page's link prefetches and chat syncs in it
 * are counted and said in its notes: their calls are in its requests, since
 * holding them, as a load does, could hold the navigation a write waits for.
 */
async function windowOf(page: Page, notes: WriteNote[]) {
  if (!(await quiet())) notes.push(noteOf("notQuiet"));
  const state = await counterState();
  const at = Date.now();
  const heard = { prefetch: 0, sync: 0 };
  const listen = (request: Request) => {
    const kind = heldKind(new URL(request.url()).pathname, request.headers());
    if (kind) heard[kind] += 1;
  };
  page.on("request", listen);
  return {
    at,
    close: async (findings: string[]) => {
      const calls = await callsSince(state.lastId, at);
      page.off("request", listen);
      findings.push(...counterFindings(calls));
      notes.splice(0, notes.length, ...withBackground(notes, heard));
      return calls;
    },
  };
}

/** A page of a viewer, refused and heard as a load is, its findings kept when it closes. */
async function onPage<T>(
  browser: Browser,
  testInfo: TestInfo,
  run: RunFile,
  state: SessionState | undefined,
  findings: string[],
  use: (page: Page) => Promise<T>,
): Promise<T> {
  if (!state) throw new Error("The viewer did not sign in");
  return await onGuardedPage(
    browser,
    {
      device: deviceOf(testInfo),
      state,
      findings,
      findingsTo: findingsTo(testInfo, run.run),
    },
    use,
  );
}

/** Opens a heavy screen and waits for what says it is there. */
async function open(page: Page, path: string, ready: string): Promise<void> {
  await page.goto(path, { timeout: SCREEN_MS });
  await page
    .locator(ready)
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: SCREEN_MS });
}

/** Whoever the shape's viewers are, by their role in the run. */
function need(run: RunFile, viewers: Viewers, viewer: keyof Viewers) {
  const person = run.viewers[viewer];
  const state = viewers[viewer];
  if (!person || !state) throw new Error(`No ${viewer} signed in`);
  return { id: person.id, state };
}

/** Next week's id and shifts as the database holds them now. */
async function nextWeek(
  sql: Sql,
  run: RunFile,
): Promise<{ id: string; published: boolean; shifts: WeekShift[] }> {
  if (!run.targets.nextWeek) throw new Error("The shape has no next week");
  const [week] = await sql<{ id: string; published: boolean }[]>`
    select w.id::text, w.schedule_published_at is not null as published
    from public.schedule_weeks w
    where w.business_id = ${run.business} and w.starts_on = ${run.targets.nextWeek}::date`;
  if (!week) throw new Error("Next week is not open");
  const shifts = await sql<WeekShift[]>`
    select s.id::text, s.name, s.day::text as day,
      to_char(s.starts_at, 'HH24:MI') as start,
      coalesce(
        array_agg(a.user_id::text order by a.user_id)
          filter (where a.user_id is not null),
        '{}'::text[]
      ) as assignees
    from public.schedule_shifts s
    left join public.shift_assignments a on a.shift_id = s.id
    where s.week_id = ${week.id}::uuid
    group by s.id
    order by s.day, s.starts_at, s.name`;
  return { id: week.id, published: week.published, shifts };
}

/**
 * Takes `person` off the shift on the builder: its card opens its sheet,
 * its person's "הסרה" goes, and the sheet closes again (Escape, as a
 * keyboard does, e2e/builder-focus.spec.ts). A closed sheet stays drawn
 * for its 220 ms way out, moving, so a press on its "סגירה" then never
 * lands: the button is pressed only on a sheet still open a moment later.
 */
async function takeOff(
  page: Page,
  words: AppWords,
  change: { name: string; day: string; person: string },
): Promise<void> {
  await page
    .getByRole("button", { name: shiftCardName(words, change) })
    .filter({ visible: true })
    .first()
    .click({ timeout: 30_000 });
  const sheet = page.getByRole("dialog");
  await sheet
    .locator(`[data-remove-person="${change.person}"]`)
    .first()
    .click({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  const closed = await sheet.waitFor({ state: "hidden", timeout: 5_000 }).then(
    () => true,
    () => false,
  );
  if (closed) return;
  await page
    .locator('[role="dialog"][data-state="open"]')
    .getByRole("button", { name: words.app.build.close, exact: true })
    .first()
    .click({ timeout: 10_000 });
  await sheet.waitFor({ state: "hidden", timeout: 30_000 });
}

/**
 * Until `coming` more of `author`'s documents fit in the database's 30 a
 * minute (`minuteWaits`), counting both what the cap counts in the last
 * minute, their documents and their places for a file: no wait when they
 * fit already, and a clear minute for the 30 payslips by SQL.
 */
async function untilTheMinuteHolds(sql: Sql, author: string, coming: number) {
  for (let i = 0; i < 70; i += 1) {
    const [row] = await sql<{ n: number }[]>`
      select greatest(
        (select count(*) from public.documents d
          where d.author_id = ${author} and d.sent_at > now() - interval '61 seconds'),
        (select count(*) from private.file_uploads u
          where u.owner_id = ${author} and u.created_at > now() - interval '61 seconds')
      )::int as n`;
    if (!minuteWaits(row?.n ?? 0, coming)) return;
    await sleep(1_000);
  }
}

// ---------------------------------------------------------- the writes

test("30 payslips one after another in the database, then a 31st inside the minute", async ({
  run,
}, testInfo) => {
  begin("payslipsDb");
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  try {
    const owner = run.viewers.owner.id;
    const sample = readFileSync(
      join(__dirname, "..", "public", "demo-documents", "payslip.pdf"),
    );
    // Everyone on the staff but the owner, in turn: at 30 they are 29, and
    // one person may get any number of documents, each with its own line.
    const staff = await sql<{ id: string }[]>`
      select m.user_id::text as id from public.memberships m
      where m.business_id = ${run.business} and m.active
        and private.is_staff_role(m.role) and m.user_id <> ${owner}
      order by m.user_id`;
    const people = inTurn(
      staff.map((one) => one.id),
      31,
    );
    // A clear minute: the 30 meet nothing of the owner's before them.
    await untilTheMinuteHolds(sql, owner, 30);
    const since = await dbNow(sql);
    // As the send screen does it: a place for the file, the file in it
    // (its row, as Storage writes one), then the document, each its own
    // call, one person at a time.
    const send = async (person: string, n: number) => {
      const started = performance.now();
      const [place] = await sql<{ place: { upload: string; path: string } }[]>`
        select public.reserve_document_upload(
          actor => ${owner}::uuid, business => ${run.business}::uuid,
          upload_direction => 'to_people', upload_kind => 'pdf',
          upload_type => 'application/pdf', upload_size => ${sample.length},
          upload_name => 'payslip.pdf') as place`;
      if (!place) throw new Error("No place for the file");
      await sql`insert into storage.objects (bucket_id, name, metadata)
        values ('documents', ${place.place.path},
          jsonb_build_object('size', ${sample.length}::int, 'mimetype', 'application/pdf'))`;
      await sql`select public.send_document(
        actor => ${owner}::uuid, business => ${run.business}::uuid,
        send_direction => 'to_people', send_category => 'payslip',
        send_title => ${`${PAYSLIP_TITLE} ${String(n).padStart(2, "0")}`},
        send_to => ${sql.array([person])}::uuid[], asks => false,
        upload => ${place.place.upload}::uuid)`;
      return Math.round(performance.now() - started);
    };
    const samples: number[] = [];
    const first = Date.now();
    for (const [i, person] of people.slice(0, 30).entries()) {
      samples.push(await send(person, i + 1));
    }
    const thirty = Date.now() - first;
    let refused: string | null = null;
    const last = people[30];
    if (last) {
      try {
        await send(last, 31);
      } catch (error) {
        refused = (error as { message?: string }).message ?? String(error);
      }
    }
    const inside = Date.now() - first < 60_000;
    const went = samples.length + (refused === null && last ? 1 : 0);
    // The people the ones that went reached, not the staff they came from.
    const reached = reachedOf(people, went);
    const sent = await sentSince(sql, run.business, since);
    const lines = Object.entries(sent.lines)
      .filter(([kind]) => kind.startsWith("documents."))
      .reduce((sum, [, n]) => sum + n, 0);
    await keepWrite(
      testInfo,
      {
        kind: "write",
        write: "payslipsDb",
        detail: run.lastMonth,
        ms: thirty,
        actionMs: null,
        done: true,
        measure: measureOf({
          samplesMs: samples,
          ...sent,
          counts: {
            sent: went,
            refused: refused === null ? 0 : 1,
            recipients: reached,
          },
          notes: inside ? [] : [noteOf("notInsideMinute")],
        }),
      },
      findings,
    );
    await check(
      "payslipsSent",
      passes.payslipsSent({
        sent: samples.length,
        lines,
        refused: refused !== null,
      }),
      `${went} sent to ${reached} people, in turn from ${staff.length}, ${lines} lines`,
    );
    // The 30 past a minute never meet the cap: not tested, rather than passed.
    await check(
      "payslipsRefused",
      passes.payslipsRefused(refused),
      inside
        ? (refused ?? "the 31st was taken")
        : "not inside the minute: the cap was never reached",
      inside ? undefined : "notInsideMinute",
    );
  } finally {
    await sql.end();
    keepFindings(findingsTo(testInfo, run.run), findings);
  }
  expect(failedOf(checks)).toEqual([]);
});

test("approving waiting hours on /clock/team, one by one, as a shift lead", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("confirm");
  const lead = need(run, viewers, "lead");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  try {
    // This month's alone: a closed month's would tell the pay holders too.
    const waiting = await sql<{ id: string; month: boolean; days: number }[]>`
      select e.id::text,
        e.clock_in >= (date_trunc('month', now() at time zone 'Asia/Jerusalem')
          at time zone 'Asia/Jerusalem') as month,
        (extract(epoch from now() - e.clock_in) / 86400)::float8 as days
      from public.time_entries e
      where e.business_id = ${run.business} and e.confirmed_at is null
        and e.cancelled_at is null and e.clock_out is not null
        and (e.in_proof = 'none' or e.out_proof = 'none')`;
    const thisMonth = new Set(waiting.filter((e) => e.month).map((e) => e.id));
    const approve = new RegExp(
      `^${literal(headOf(words.app.clock.team.confirm.approveLabel))}`,
    );
    const samples: number[] = [];
    /** Each approval's answer, decoded bytes. */
    const answers: number[] = [];
    const chosen: string[] = [];
    let requests = 0;
    let waves = 0;
    const since = await dbNow(sql);
    // On the 1st, before the month's first shift ends, nothing of this
    // month waits yet: nothing to press, and the slice says so.
    if (thisMonth.size > 0) {
      await onPage(
        browser,
        testInfo,
        run,
        lead.state,
        findings,
        async (page) => {
          await open(page, "/clock/team", "[data-confirm-target]");
          // Every entry drawn first, where the card shows the oldest and a
          // press draws the rest: this month's are among the rest. Pressed
          // again until it took, as the first press may come before the
          // page's script listens. Nothing to press, it passes at once.
          const more = page
            .locator("[data-confirm-more]")
            .filter({ visible: true });
          await expect(async () => {
            if ((await more.count()) > 0) {
              await more.first().click({ timeout: 2_000 });
            }
            await expect(more).toHaveCount(0, { timeout: 5_000 });
          }).toPass({ timeout: 60_000 });
          const shown = await page
            .locator("[data-confirm-target]")
            .evaluateAll((all) =>
              all.map((one) => one.getAttribute("data-confirm-target") ?? ""),
            );
          chosen.push(...shown.filter((id) => thisMonth.has(id)).slice(0, 20));
          for (const id of chosen) {
            const target = `[data-confirm-target="${id}"]`;
            const button = page
              .locator(`li:has(${target})`)
              .getByRole("button", { name: approve })
              .first();
            const window = await windowOf(page, notes);
            // Its answer: the page the action's refresh sends back, decoded.
            const answered = later(
              page.waitForResponse(
                (response) =>
                  response.request().method() === "POST" &&
                  response.request().headers()["next-action"] !== undefined,
                { timeout: 60_000 },
              ),
            );
            await button.click({ timeout: 30_000 });
            await untilShown(page, goneFrom, target, 60_000);
            samples.push(Date.now() - window.at);
            const answer = await answered
              .then((response) => response.body())
              .catch(() => null);
            if (answer) answers.push(answer.byteLength);
            const calls = await window.close(findings);
            requests += calls.count;
            waves = Math.max(waves, calls.waves);
          }
        },
      );
    }
    const [done] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.time_entries e
      where e.id = any(${sql.array(chosen)}::uuid[]) and e.confirmed_at is not null`;
    // The page is closed and kept its own: what the write finds is kept apart.
    findings.splice(0);
    if (samples.length > 0) {
      await keepWrite(
        testInfo,
        {
          kind: "write",
          write: "confirm",
          detail: run.thisMonth,
          ms: samples[0] ?? 0,
          actionMs: null,
          done: true,
          measure: measureOf({
            samplesMs: samples,
            requests: Math.round(requests / samples.length),
            waves,
            answerBytes:
              answers.length > 0 ? Math.round(median(answers)) : null,
            ...(await sentSince(sql, run.business, since)),
            counts: { confirmed: done?.n ?? 0 },
            notes: [
              ...notes,
              ...(chosen.length < 20
                ? [noteOf("fewWaiting", { n: chosen.length })]
                : []),
              noteOf("perApproval"),
            ],
          }),
        },
        findings,
      );
    }
    const ms = samples.reduce((sum, one) => sum + one, 0);
    const work: WorkResult = {
      kind: "work",
      task: "approvals",
      done: samples.length,
      taps: samples.length,
      ms,
      whole: waiting.length,
      minutes: wholeMinutes({
        ms,
        done: samples.length,
        whole: waiting.length,
      }),
      capPerMinute: null,
      // What the whole is: all that waits, from the oldest entry's day.
      extra: {
        days: Math.ceil(Math.max(0, ...waiting.map((one) => one.days))),
      },
      why: samples.length === 0 ? "No entry of this month was waiting" : null,
    };
    await record(testInfo, work);
    // Nothing of this month waiting: not tested. Else every approval
    // pressed reached the database.
    await check(
      "confirmed",
      passes.confirmed({ confirmed: done?.n, pressed: chosen.length }),
      `${done?.n ?? 0} of ${chosen.length} confirmed in the database`,
      chosen.length === 0 ? "noneWaiting" : undefined,
    );
  } finally {
    await sql.end();
    keepFindings(findingsTo(testInfo, run.run), findings);
  }
  expect(failedOf(checks)).toEqual([]);
});

test("saving next week's draft on the builder", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("saveDraft");
  const scheduler = need(run, viewers, "scheduler");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  try {
    const week = await nextWeek(sql, run);
    const [change] = shiftChanges(week.shifts, 1, [], [scheduler.id]);
    if (!change) throw new Error("Next week has no one to take off a shift");
    await onPage(
      browser,
      testInfo,
      run,
      scheduler.state,
      findings,
      async (page) => {
        await open(page, "/schedule/build", "button[data-shift-card]");
        await takeOff(page, words, change);
        const sent = actionsOf(page);
        const since = await dbNow(sql);
        const window = await windowOf(page, notes);
        await page
          .getByRole("button", { name: words.app.build.submit, exact: true })
          .click({ timeout: 30_000 });
        const shown = later(
          untilShown(page, statusSays, words.app.build.saved, 120_000),
        );
        // Its body against Next's 1 MB as soon as it goes, and a refusal
        // said at once: a body past it never reaches the toast.
        const went = await actionGone(sent, "saveDraft", findings);
        await shownOrRefused(went, "saveDraft", shown);
        const ms = Date.now() - window.at;
        const calls = await window.close(findings);
        const action = went.request;
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "saveDraft",
            detail: run.targets.nextWeek ?? "",
            ms,
            actionMs: await actionMsOf(action),
            done: true,
            measure: measureOf({
              requests: calls.count,
              waves: calls.waves,
              bodyBytes: bodyOf(action),
              ...(await sentSince(sql, run.business, since)),
              counts: { shifts: week.shifts.length },
              notes,
            }),
          },
          findings,
        );
      },
    );
    const [left] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.shift_assignments a
      where a.shift_id = ${change.shift}::uuid and a.user_id = ${change.person}::uuid`;
    await check(
      "saved",
      passes.saved(left?.n),
      `the person taken off is ${left?.n === 0 ? "off" : "still on"} the shift`,
    );
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
});

test("building a week on the builder: a copy of last week and a fill from availability, never saved", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("building");
  const scheduler = need(run, viewers, "scheduler");
  const words = appWords();
  const build = words.app.build;
  const findings: string[] = [];
  let taps = 0;
  let ms = 0;
  let short = 0;
  let openPlaces = 0;
  let why: string | null = null;
  try {
    await onPage(
      browser,
      testInfo,
      run,
      scheduler.state,
      findings,
      async (page) => {
        await open(page, "/schedule/build", "button[data-shift-card]");
        const started = Date.now();
        const sheet = page.getByRole("dialog");
        await page
          .getByRole("button", { name: build.copy.action, exact: true })
          .filter({ visible: true })
          .first()
          .click({ timeout: 30_000 });
        taps += 1;
        // Days that already have people stay, unless the switch says to
        // replace them too: next week's draft has people every day.
        const replace = sheet.getByRole("switch", {
          name: build.copy.replace.label,
        });
        if (await replace.isVisible().catch(() => false)) {
          await replace.click();
          taps += 1;
        }
        await sheet
          .getByRole("button", { name: pluralPattern(build.copy.submit) })
          .click({ timeout: 30_000 });
        taps += 1;
        await sheet.waitFor({ state: "hidden", timeout: 30_000 });
        await page
          .getByRole("button", { name: build.fill.action, exact: true })
          .filter({ visible: true })
          .first()
          .click({ timeout: 30_000 });
        taps += 1;
        await sheet
          .getByRole("button", { name: pluralPattern(build.fill.submit) })
          .click({ timeout: 30_000 });
        taps += 1;
        await sheet.waitFor({ state: "hidden", timeout: 30_000 });
        ms = Date.now() - started;
        // What is still short, as the builder says it (nothing saved: the
        // context closes with the draft as it was): next week's badge on
        // the week switch, never the running week's beside it.
        const weeks = await page
          .locator("fieldset")
          .filter({ has: page.locator("legend", { hasText: build.pickWeek }) })
          .locator("button[aria-pressed]")
          .evaluateAll((all) =>
            all.map((one) => ({
              pressed: one.getAttribute("aria-pressed") === "true",
              text: one.textContent ?? "",
            })),
          );
        short = shortOnScreen(build.gaps, weeks);
        const text = ((await page.locator("main").textContent()) ?? "").replace(
          /\s+/g,
          " ",
        );
        openPlaces = pluralCount(build.openPlaces, text) ?? 0;
      },
    );
  } catch (error) {
    why = ((error as Error).message ?? String(error)).split("\n")[0] ?? "";
  }
  await record(testInfo, {
    kind: "work",
    task: "building",
    done: why === null ? 1 : 0,
    taps,
    ms,
    whole: 1,
    minutes: Math.round((ms / 60_000) * 10) / 10,
    capPerMinute: null,
    extra: { short, open: openPlaces },
    why,
  });
});

test("publishing next week: the database's part rolled back three times, then the builder's press", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("publish");
  const scheduler = need(run, viewers, "scheduler");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  try {
    const week = await nextWeek(sql, run);
    if (week.published) throw new Error("Next week is published already");
    const told = await staffBut(sql, run.business, scheduler.id);
    const dedupe = `schedule:${week.id}`;

    // The database's part, as the builder sends it once the draft is saved:
    // every shift with its id and what was seen of it, so nothing but the
    // publish itself is written, with its log row's triggers (299 lines).
    const [sent] = await sql<
      { shifts: postgres.JSONValue; basis: postgres.JSONValue }[]
    >`
      select
        (select coalesce(jsonb_agg(jsonb_build_object(
            'id', s.id, 'day', s.day, 'name', s.name,
            'start', to_char(s.starts_at, 'HH24:MI'),
            'end', to_char(s.ends_at, 'HH24:MI'),
            'needed', s.needed, 'pattern', s.pattern_key,
            'assignees', coalesce((
              select jsonb_agg(jsonb_build_object('user', a.user_id, 'position', a.position_key)
                order by a.user_id)
              from public.shift_assignments a where a.shift_id = s.id), '[]'::jsonb)
          ) order by s.day, s.starts_at, s.name), '[]'::jsonb)
          from public.schedule_shifts s where s.week_id = ${week.id}::uuid) as shifts,
        (select coalesce(jsonb_object_agg(d.shift_id, d.digest), '{}'::jsonb)
          from private.week_digests(${week.id}::uuid) d) as basis`;
    if (!sent) throw new Error("Next week could not be read");
    const dbSamples: number[] = [];
    const dbLines: number[] = [];
    const dbNotes: WriteNote[] = [noteOf("rolledBack")];
    // Without what was seen, the week replaced, as the app sends a week
    // nobody saved: only if the week as read is refused.
    const replaced = (sent.shifts as { id?: string }[]).map(
      ({ id: _, ...shift }) => shift,
    ) as postgres.JSONValue;
    const publishIn = (withBasis: boolean) => async (tx: Tx) => {
      const started = performance.now();
      if (withBasis) {
        await tx`select public.publish_week_schedule(
          ${scheduler.id}::uuid, ${week.id}::uuid,
          ${tx.json(sent.shifts)}::jsonb, ${tx.json(sent.basis)}::jsonb)`;
      } else {
        await tx`select public.publish_week_schedule(
          ${scheduler.id}::uuid, ${week.id}::uuid, ${tx.json(replaced)}::jsonb)`;
      }
      const ms = Math.round(performance.now() - started);
      const [lines] = await tx<{ n: number }[]>`
        select count(*)::int as n from public.notifications n
        where n.business_id = ${run.business} and n.kind = 'schedule.published'
          and n.dedupe_key = ${dedupe} and n.created_at >= now()`;
      return { ms, lines: lines?.n ?? 0 };
    };
    let withBasis = true;
    for (let i = 0; i < 3; i += 1) {
      let one: { ms: number; lines: number };
      try {
        one = await rolledBack(sql, publishIn(withBasis));
      } catch (error) {
        if (!withBasis) throw error;
        withBasis = false;
        dbNotes.push(noteOf("replaced", { why: (error as Error).message }));
        one = await rolledBack(sql, publishIn(false));
      }
      dbSamples.push(one.ms);
      dbLines.push(one.lines);
    }
    await keepWrite(
      testInfo,
      {
        kind: "write",
        write: "publishDb",
        detail: run.targets.nextWeek ?? "",
        ms: dbSamples[0] ?? 0,
        actionMs: null,
        done: true,
        measure: measureOf({
          samplesMs: dbSamples,
          counts: { told: dbLines[0] ?? 0 },
          notes: dbNotes,
        }),
      },
      findings,
    );
    await check(
      "publishDbLines",
      passes.publishDbLines({ lines: dbLines, told }),
      `${dbLines.join(", ")} lines, ${told} on the staff but whoever publishes`,
    );

    // The press, as the manager makes it.
    const unfilled = async () => {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from public.notifications n
        where n.business_id = ${run.business} and n.kind = 'schedule.unfilled'
          and n.resolved_at is null`;
      return row?.n ?? 0;
    };
    const unfilledBefore = await unfilled();
    const since = await dbNow(sql);
    await onPage(
      browser,
      testInfo,
      run,
      scheduler.state,
      findings,
      async (page) => {
        await open(page, "/schedule/build", "button[data-shift-card]");
        const actions = actionsOf(page);
        const window = await windowOf(page, notes);
        await page
          .getByRole("button", { name: words.app.build.publish, exact: true })
          .click({ timeout: 30_000 });
        const shown = later(
          untilShown(page, statusSays, words.app.build.published, 180_000),
        );
        const went = await actionGone(actions, "publish", findings);
        await shownOrRefused(went, "publish", shown);
        const ms = Date.now() - window.at;
        const calls = await window.close(findings);
        const action = went.request;
        const lines = await sql<
          { user: string; mine: number | null; own: number }[]
        >`
          select n.user_id::text as user, (n.params ->> 'mine')::int as mine,
            (select count(*)::int from public.shift_assignments a
              join public.schedule_shifts s on s.id = a.shift_id
              where s.week_id = ${week.id}::uuid and a.user_id = n.user_id) as own
          from public.notifications n
          where n.business_id = ${run.business} and n.kind = 'schedule.published'
            and n.dedupe_key = ${dedupe} and n.created_at >= ${since}::timestamptz`;
        const wrong = mineMismatches(lines);
        const [accountant] = await sql<{ n: number }[]>`
          select count(*)::int as n from public.notifications n
          where n.business_id = ${run.business} and n.dedupe_key = ${dedupe}
            and n.user_id = ${run.viewers.accountant.id}`;
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "publish",
            detail: run.targets.nextWeek ?? "",
            ms,
            actionMs: await actionMsOf(action),
            done: true,
            measure: measureOf({
              requests: calls.count,
              waves: calls.waves,
              bodyBytes: bodyOf(action),
              ...(await sentSince(sql, run.business, since)),
              counts: {
                told: lines.length,
                mismatched: wrong.length,
                unfilledBefore,
                unfilledAfter: await unfilled(),
              },
              notes,
            }),
          },
          findings,
        );
        await check(
          "publishedLines",
          passes.publishedLines({
            lines: lines.length,
            told,
            mismatched: wrong.length,
            accountant: accountant?.n,
          }),
          `${lines.length} lines of ${told}, ${wrong.length} with another count of shifts${wrong.length > 0 ? ` (${wrong.slice(0, 3).join("; ")})` : ""}, ${accountant?.n ?? "?"} for the accountant`,
        );
      },
    );
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
});

/** Publishing changes to 10 shifts of next week: at 0 ms, then 10 others at 40 ms. */
async function publishChanges(
  key: "publishChanges" | "publishChanges40",
  delayMs: number,
  {
    browser,
    run,
    viewers,
  }: { browser: Browser; run: RunFile; viewers: Viewers },
  testInfo: TestInfo,
): Promise<void> {
  begin(key);
  const scheduler = need(run, viewers, "scheduler");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  try {
    const week = await nextWeek(sql, run);
    if (!week.published) {
      throw new Error(
        "Next week was never published, so it has no changes to publish",
      );
    }
    // Nobody changed before (the first pass's people have their line), and
    // none of the first pass's shifts, as it kept them for this run.
    const before = await sql<{ user: string }[]>`
      select n.user_id::text as user from public.notifications n
      where n.business_id = ${run.business} and n.kind = 'schedule.changed'
        and n.dedupe_key = ${`schedule:${week.id}`}`;
    const changedFile = outPath(FILES.changed);
    const skip =
      key === "publishChanges40"
        ? changedShiftsOf(
            existsSync(changedFile) ? readFileSync(changedFile, "utf8") : null,
            run.run,
          )
        : [];
    if (key === "publishChanges40" && skip.length === 0) {
      notes.push(noteOf("sameShifts"));
    }
    const changes = shiftChanges(week.shifts, 10, skip, [
      scheduler.id,
      ...before.map((one) => one.user),
    ]);
    if (changes.length === 0) throw new Error("No shift to change");
    if (key === "publishChanges") {
      writeFileSync(
        changedFile,
        changedShiftsFile(
          run.run,
          changes.map((one) => one.shift),
        ),
      );
    }
    const since = await dbNow(sql);
    await onPage(
      browser,
      testInfo,
      run,
      scheduler.state,
      findings,
      async (page) => {
        await open(page, "/schedule/build", "button[data-shift-card]");
        for (const change of changes) await takeOff(page, words, change);
        const actions = actionsOf(page);
        try {
          if (delayMs > 0) await counterDelay(delayMs);
          const window = await windowOf(page, notes);
          await page
            .getByRole("button", {
              name: words.app.build.publishChanges,
              exact: true,
            })
            .click({ timeout: 30_000 });
          // It waits for "ביטול" first, then goes: timed from when it went.
          const went = await actionGone(actions, key, findings);
          await shownOrRefused(
            went,
            key,
            untilShown(page, statusSays, words.app.build.published, 180_000),
          );
          const ms = Date.now() - went.at;
          const calls = await window.close(findings);
          const lines = await sql<{ user: string }[]>`
            select n.user_id::text as user from public.notifications n
            where n.business_id = ${run.business} and n.kind = 'schedule.changed'
              and n.dedupe_key = ${`schedule:${week.id}`}
              and n.created_at >= ${since}::timestamptz`;
          const told = toldOnly(
            lines.map((one) => one.user),
            changes.map((one) => one.person),
          );
          await keepWrite(
            testInfo,
            {
              kind: "write",
              write: key,
              detail: run.targets.nextWeek ?? "",
              ms,
              actionMs: await actionMsOf(went.request),
              done: true,
              measure: measureOf({
                delayMs,
                requests: calls.count,
                waves: calls.waves,
                bodyBytes: bodyOf(went.request),
                heldMs: went.at - window.at,
                ...(await sentSince(sql, run.business, since)),
                counts: { changed: changes.length, told: lines.length },
                notes,
              }),
            },
            findings,
          );
          await check(
            "changedLines",
            passes.changedLines(told),
            `${lines.length} lines for ${changes.length} people changed: ${told.missing.length} changed and not told, ${told.extra.length} told and not changed`,
          );
        } finally {
          if (delayMs > 0) await counterDelay(0);
        }
      },
    );
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
}

test("publishing changes to 10 shifts of next week", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  await publishChanges(
    "publishChanges",
    0,
    { browser, run, viewers },
    testInfo,
  );
});

test("publishing changes to 10 other shifts of next week, at 40 ms a request", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  await publishChanges(
    "publishChanges40",
    40,
    { browser, run, viewers },
    testInfo,
  );
});

test("messages in the team group: 10 from one person, 5 at once five times, one from its screen, and a manager's sync after it", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("messages");
  const sql = localDatabase(process.env);
  const watch = localDatabase(process.env);
  // The writes by SQL keep theirs at the end; each page its own, as it closes.
  const findings: string[] = [];
  const managerFindings: string[] = [];
  const workerFindings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const words = appWords();
  try {
    const conversation = run.targets.teamConversation;
    const dedupe = `chat.${conversation}`;
    const touched = async (since: string) => {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from public.notifications n
        where n.business_id = ${run.business} and n.dedupe_key = ${dedupe}
          and n.created_at >= ${since}::timestamptz`;
      return row?.n ?? 0;
    };
    const message = (db: Sql, actor: string, n: number) =>
      db`select public.send_chat_message(
        actor => ${actor}::uuid, business => ${run.business}::uuid,
        draft => ${draftId(n)}::uuid, words => ${`בדיקה ${n}`},
        conversation => ${conversation}::uuid)`;

    // One sender, ten times: each message's own time and lines.
    const sender = run.viewers.worker.id;
    const each = await staffBut(sql, run.business, sender);
    const alone: number[] = [];
    const aloneLines: number[] = [];
    const firstSince = await dbNow(sql);
    for (let n = 1; n <= 10; n += 1) {
      const since = await dbNow(sql);
      const started = performance.now();
      await message(sql, sender, n);
      alone.push(Math.round(performance.now() - started));
      aloneLines.push(await touched(since));
    }
    const aloneSent = await sentSince(sql, run.business, firstSince);
    await keepWrite(
      testInfo,
      {
        kind: "write",
        write: "messageAlone",
        detail: conversation,
        ms: Math.round(median(alone)),
        actionMs: null,
        done: true,
        measure: measureOf({
          samplesMs: alone,
          ...aloneSent,
          counts: { told: aloneLines[0] ?? 0 },
        }),
      },
      findings,
    );

    // Five senders at once, five rounds, each on a connection of its own
    // (one connection would run them one after another): lock waits
    // watched from beside, and a deadlock caught as the sender it fails.
    const senders = await sql<{ id: string }[]>`
      select m.user_id::text as id from public.memberships m
      where m.business_id = ${run.business} and m.active and m.role = 'worker'
        and m.user_id <> ${sender}
      order by m.user_id limit 5`;
    const deadlocks = async () => {
      const [row] = await watch<{ n: number }[]>`
        select deadlocks::int as n from pg_stat_database where datname = current_database()`;
      return row?.n ?? 0;
    };
    const deadlocksBefore = await deadlocks();
    const atOnce: number[] = [];
    const roundLines: number[] = [];
    let lockWaits = 0;
    let deadlocked = 0;
    const roundsSince = await dbNow(sql);
    const staff = each + 1;
    const lanes = senders.map(() => localDatabase(process.env));
    try {
      // Each connection open before the first round: none of its start in a sample.
      await Promise.all(lanes.map((lane) => lane`select 1`));
      for (let round = 0; round < 5; round += 1) {
        const since = await dbNow(sql);
        let watching = true;
        const watcher = (async () => {
          while (watching) {
            const [row] = await watch<{ n: number }[]>`
              select count(*)::int as n from pg_stat_activity
              where datname = current_database() and wait_event_type = 'Lock'`;
            lockWaits = Math.max(lockWaits, row?.n ?? 0);
            await sleep(10);
          }
        })();
        try {
          // All five sent in the same turn, each on its own connection.
          const settled = await Promise.allSettled(
            senders.map(async (one, i) => {
              const lane = lanes[i];
              if (!lane) throw new Error("No connection for a sender");
              const started = performance.now();
              await message(lane, one.id, 100 + round * 10 + i);
              return Math.round(performance.now() - started);
            }),
          );
          for (const one of settled) {
            if (one.status === "fulfilled") atOnce.push(one.value);
            else if (isDeadlock(one.reason)) deadlocked += 1;
            else throw one.reason;
          }
        } finally {
          watching = false;
          await watcher;
        }
        roundLines.push(await touched(since));
      }
    } finally {
      await Promise.all(lanes.map((lane) => lane.end()));
    }
    // The database's count may lag its own stats: the larger of the two.
    const deadlocksDuring = Math.max(
      deadlocked,
      (await deadlocks()) - deadlocksBefore,
    );
    await keepWrite(
      testInfo,
      {
        kind: "write",
        write: "messagesAtOnce",
        detail: conversation,
        ms: Math.max(0, ...atOnce),
        actionMs: null,
        done: true,
        measure: measureOf({
          samplesMs: atOnce,
          ...(await sentSince(sql, run.business, roundsSince)),
          lockWaits,
          deadlocks: deadlocksDuring,
          counts: { told: roundLines[0] ?? 0 },
        }),
      },
      findings,
    );
    await check(
      "messageLines",
      passes.messageLines({
        alone: aloneLines,
        each,
        rounds: roundLines,
        staff,
      }),
      `one sender: ${aloneLines.join(", ")} lines each (${each} expected); five at once: ${roundLines.join(", ")} a round (${staff}, everyone, expected)`,
    );
    await check(
      "noDeadlock",
      passes.noDeadlock({
        deadlocks: deadlocksDuring,
        sent: atOnce.length,
        senders: senders.length,
      }),
      `${deadlocksDuring} deadlocks, ${atOnce.length} of ${senders.length * 5} messages sent, up to ${lockWaits} waiting on a lock at once`,
    );

    // From the group's own screen, as the worker; a manager's sync with the
    // version from before it, which the message moved.
    const worker = need(run, viewers, "worker");
    const manager = need(run, viewers, "scheduler");
    const text = `בדיקה מהמסך ${run.run}`;
    await onPage(
      browser,
      testInfo,
      run,
      manager.state,
      managerFindings,
      async (managerPage) => {
        // The syncs' notes as syncCall writes them (a load's), the
        // message's as a write's.
        const syncTexts: string[] = [];
        const notes: WriteNote[] = [];
        const before = await syncCall(
          managerPage.context(),
          CHAT_SYNC_PATH,
          syncTexts,
          managerFindings,
        );
        const since = await dbNow(sql);
        await onPage(
          browser,
          testInfo,
          run,
          worker.state,
          workerFindings,
          async (page) => {
            await open(
              page,
              `/chat/${conversation}`,
              '[role="log"] [data-message-id]',
            );
            await page
              .getByRole("textbox", {
                name: words.app.chat.conversation.placeholder,
              })
              .fill(text);
            const actions = actionsOf(page);
            const window = await windowOf(page, notes);
            await page
              .getByRole("button", {
                name: words.app.chat.conversation.send,
                exact: true,
              })
              .click({ timeout: 30_000 });
            const shown = later(
              untilShown(
                page,
                textShown,
                {
                  selector: '[role="log"] [data-message-id]',
                  pattern: literal(text),
                },
                60_000,
              ),
            );
            // The send's own action, by its words: the screen marks what it
            // shows read as it hydrates, an action of its own that may go
            // first.
            const went = await actionGone(
              actions,
              "messageUi",
              workerFindings,
              30_000,
              text,
            );
            await shownOrRefused(went, "messageUi", shown);
            const shownMs = Date.now() - window.at;
            const action = went.request;
            const actionMs = await actionMsOf(action);
            const calls = await window.close(workerFindings);
            await keepWrite(
              testInfo,
              {
                kind: "write",
                write: "messageUi",
                detail: conversation,
                ms: Math.max(shownMs, actionMs ?? 0),
                actionMs,
                done: true,
                measure: measureOf({
                  requests: calls.count,
                  waves: calls.waves,
                  bodyBytes: bodyOf(action),
                  ...(await sentSince(sql, run.business, since)),
                  counts: { told: await touched(since) },
                  notes: [...notes, noteOf("shownFirst", { ms: shownMs })],
                }),
              },
              workerFindings,
            );
          },
        );
        const after = await syncCall(
          managerPage.context(),
          before.version ? listPollUrl(before.version) : CHAT_SYNC_PATH,
          syncTexts,
          managerFindings,
        );
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "chatSync",
            detail: conversation,
            ms: after.call.ms,
            actionMs: null,
            done: true,
            measure: measureOf({
              requests: after.call.requests,
              waves: after.call.waves,
              answerBytes: after.call.bytes,
              counts: { status: after.call.status },
              notes: [
                ...syncNotesOf(syncTexts),
                ...(before.version === null ? [noteOf("noVersion")] : []),
              ],
            }),
          },
          managerFindings,
        );
      },
    );
  } finally {
    await sql.end();
    await watch.end();
    keepFindings(findingsTo(testInfo, run.run), findings);
  }
  expect(failedOf(checks)).toEqual([]);
});

test("a list of 20 items to every worker on /lists/send, then the list's own screen", async ({
  browser,
  run,
  viewers,
  bench,
}, testInfo) => {
  begin("list");
  const owner = need(run, viewers, "owner");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  let listId: string | null = null;
  try {
    // The list itself, made first as a template of 20 checks: the write
    // measured is sending it.
    const [made] = await sql<{ saved: { id: string } }[]>`
      select public.save_list_template(
        ${owner.id}::uuid, ${run.business}::uuid,
        ${sql.json(listTemplate() as unknown as postgres.JSONValue)}::jsonb
      ) as saved`;
    if (!made) throw new Error("The list's template was not made");
    const template = made.saved.id;
    // Who holds the workers' role as it goes: every one of them is told.
    const [workers] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.memberships m
      where m.business_id = ${run.business} and m.active and m.role = 'worker'`;
    const since = await dbNow(sql);
    await onPage(
      browser,
      testInfo,
      run,
      owner.state,
      findings,
      async (page) => {
        await open(page, "/lists/send", 'input[name="template"]');
        await page
          .locator(`input[name="template"][value="${template}"]`)
          .check({ timeout: 30_000 });
        await page
          .getByRole("button", {
            name: words.app.lists.send.kinds.role,
            exact: true,
          })
          .filter({ visible: true })
          .first()
          .click({ timeout: 30_000 });
        await page
          .getByRole("radio", {
            name: words.app.lists.send.roles.worker,
            exact: true,
          })
          .first()
          .check({ timeout: 30_000 });
        const actions = actionsOf(page);
        const window = await windowOf(page, notes);
        await page
          .getByRole("button", {
            name: selectBranch(words.app.lists.send.submit.role, "worker"),
            exact: true,
          })
          .click({ timeout: 30_000 });
        const shown = later(
          (async () => {
            await page.waitForURL(/\/lists\?sent=/, { timeout: 120_000 });
            await page.locator(CONTENT).first().waitFor({ timeout: 60_000 });
          })(),
        );
        const went = await actionGone(actions, "list", findings);
        await shownOrRefused(went, "list", shown);
        const ms = Date.now() - window.at;
        const calls = await window.close(findings);
        listId = new URL(page.url()).searchParams.get("sent");
        const action = went.request;
        const listKey = listId ?? "00000000-0000-0000-0000-000000000000";
        const [list] = await sql<
          {
            role: string | null;
            people: number;
            items: number;
            told: number;
          }[]
        >`
        select l.recipient_role::text as role,
          (select count(*)::int from public.list_people p where p.list_id = l.id) as people,
          (select count(*)::int from public.list_items i where i.list_id = l.id) as items,
          (select count(*)::int from public.notifications n
            where n.business_id = l.business_id and n.kind = 'lists.sent'
              and n.dedupe_key = 'list:' || l.id::text) as told
        from public.lists l where l.id = ${listKey}::uuid`;
        const sent = await sentSince(sql, run.business, since);
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "list",
            detail: LIST_NAME,
            ms,
            actionMs: await actionMsOf(action),
            done: true,
            measure: measureOf({
              requests: calls.count,
              waves: calls.waves,
              bodyBytes: bodyOf(action),
              ...sent,
              // Never its `list_people`: a list to a role keeps none of
              // its own (only a person's or a shift's do), so 0 there would
              // read as nobody on it.
              counts: {
                told: list?.told ?? 0,
                recipients: workers?.n ?? 0,
              },
              notes,
            }),
          },
          findings,
        );
        // A list to a role keeps no people of its own (list_people is a
        // person's or a shift's): it reaches whoever holds the role, each
        // with the list's own line ('list:<id>'), one for every worker.
        await check(
          "listPeople",
          passes.listPeople({
            role: list?.role,
            items: list?.items,
            told: list?.told,
            workers: workers?.n,
          }),
          `to ${list?.role ?? "nobody"}, ${list?.items ?? 0} items, ${list?.told ?? 0} of its lines for ${workers?.n ?? 0} workers, ${list?.people ?? 0} people of its own`,
        );
      },
    );
  } finally {
    await sql.end();
  }

  // The list's own screen, as the owner: one load, measured as a screen is.
  if (listId) {
    const path = `/lists/${listId}`;
    mkdirSync(outPath("screens"), { recursive: true });
    const shot = "screens/lists.one-desktop.png";
    const load = await measureLoad({
      browser,
      device: deviceOf(testInfo),
      state: owner.state,
      path,
      ready: { selector: CONTENT, min: 1, actions: 0 },
      kind: "warm",
      sample: 1,
      firstKey: messagesFirstKey(),
      findingsTo: findingsTo(testInfo, run.run),
      screenshot: outPath(shot),
    });
    await record(testInfo, {
      kind: "screen",
      screen: "lists.one",
      path,
      viewer: "owner",
      width: "desktop",
      pixels: deviceOf(testInfo).viewport?.width ?? 0,
      benchmark: bench,
      samples: [load],
      screenshot: shot,
      interaction: null,
      notPressed: null,
      baseline: false,
      agreements: [],
      statements: null,
    });
  }
  expect(failedOf(checks)).toEqual([]);
});

test("inviting a list of 300 on /team/import, taking it back, and again at 40 ms a request", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("import");
  const owner = need(run, viewers, "owner");
  const words = appWords();
  const t = words.app.team.import;
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  try {
    const invites = async (since: string) => {
      const [row] = await sql<
        { made: number; waiting: number; cancelled: number }[]
      >`
        select
          count(*) filter (where i.import_id is not null
            and i.created_at >= ${since}::timestamptz)::int as made,
          count(*) filter (where i.claimed_at is null and i.expires_at > now())::int as waiting,
          count(*) filter (where i.import_id is not null and i.claimed_at is not null
            and i.claimed_by is null)::int as cancelled
        from public.invites i where i.business_id = ${run.business}`;
      return row ?? { made: 0, waiting: 0, cancelled: 0 };
    };
    const [seeded] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.invites i
      where i.business_id = ${run.business} and i.claimed_at is null and i.expires_at > now()`;
    const paste = importPaste(300);
    const once = async (
      page: Page,
      key: "import" | "import40",
      delayMs: number,
    ) => {
      const notes: WriteNote[] = [];
      await open(page, "/team/import", "textarea");
      const worker = page.locator('input[name="import-role"][value="worker"]');
      if ((await worker.count()) > 0) await worker.check();
      await page.getByLabel(t.paste.label, { exact: true }).fill(paste);
      const submit = page.getByRole("button", {
        name: pluralPattern(t.submit),
      });
      await expect(submit).toBeEnabled({ timeout: 60_000 });
      const since = await dbNow(sql);
      const actions = actionsOf(page);
      try {
        if (delayMs > 0) await counterDelay(delayMs);
        const window = await windowOf(page, notes);
        await submit.click();
        const shown = later(
          untilShown(
            page,
            textShown,
            { selector: "h2", pattern: pluralPattern(t.done.title).source },
            120_000,
          ),
        );
        const went = await actionGone(actions, key, findings);
        await shownOrRefused(went, key, shown);
        const ms = Date.now() - window.at;
        const calls = await window.close(findings);
        const made = await invites(since);
        const action = went.request;
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: key,
            detail: "300",
            ms,
            actionMs: await actionMsOf(action),
            done: true,
            measure: measureOf({
              delayMs,
              requests: calls.count,
              waves: calls.waves,
              bodyBytes: bodyOf(action),
              ...(await sentSince(sql, run.business, since)),
              counts: { invites: made.made, waiting: made.waiting },
              notes,
            }),
          },
          findings,
        );
        return made;
      } finally {
        if (delayMs > 0) await counterDelay(0);
      }
    };
    await onPage(
      browser,
      testInfo,
      run,
      owner.state,
      findings,
      async (page) => {
        const first = await once(page, "import", 0);
        await check(
          "imported",
          passes.imported({ ...first, before: seeded?.n ?? 0 }),
          `${first.made} invites made, ${first.waiting} waiting (${seeded?.n ?? 0} before)`,
        );
        // Taken back from its done card, as an owner who pasted the wrong
        // list. The screen shows it gone at once and holds the write 8 s for
        // "ביטול" (`HOLD_MS`), nothing waiting on it with the mouse off its
        // row: timed from when it went until it was answered, and read in
        // the database before the second import leaves the page.
        const notes: WriteNote[] = [];
        const since = await dbNow(sql);
        const actions = actionsOf(page);
        const window = await windowOf(page, notes);
        await page
          .locator("[data-import-remove]")
          .first()
          .click({ timeout: 30_000 });
        await page.mouse.move(0, 0);
        const went = await actionGone(
          actions,
          "importUndo",
          findings,
          UNDO_WAIT_MS,
        );
        const answered = await went.request.response();
        await answered?.finished();
        const ms = Date.now() - went.at;
        const calls = await window.close(findings);
        const back = await invites(new Date(0).toISOString());
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "importUndo",
            detail: "300",
            ms,
            actionMs: await actionMsOf(went.request),
            done: true,
            measure: measureOf({
              requests: calls.count,
              waves: calls.waves,
              bodyBytes: bodyOf(went.request),
              heldMs: went.at - window.at,
              ...(await sentSince(sql, run.business, since)),
              counts: { cancelled: back.cancelled, waiting: back.waiting },
              notes,
            }),
          },
          findings,
        );
        await check(
          "importUndone",
          passes.importUndone({
            status: answered?.status(),
            cancelled: back.cancelled,
            made: first.made,
            waiting: back.waiting,
            before: seeded?.n ?? 0,
          }),
          `answered ${answered?.status() ?? "nothing"}: ${back.cancelled} of ${first.made} invites closed, ${back.waiting} waiting (${seeded?.n ?? 0} before)`,
        );
        const again = await once(page, "import40", 40);
        await check(
          "imported",
          passes.imported({ ...again, before: seeded?.n ?? 0 }),
          `again at 40 ms: ${again.made} invites made, ${again.waiting} waiting`,
        );
      },
    );
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
});

test("placing people in a department of about 22, a switch each", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("departments");
  const owner = need(run, viewers, "owner");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const lineFindings: string[] = [];
  const samples: number[] = [];
  let why: string | null = null;
  let failed: string | null = null;
  let whole = 0;
  try {
    const [department] = await sql<{ name: string; members: number }[]>`
      select d.name, count(dm.user_id)::int as members
      from public.departments d
      left join public.department_members dm on dm.department_id = d.id
      where d.business_id = ${run.business}
      group by d.id, d.name
      order by abs(count(dm.user_id) - 22), d.name
      limit 1`;
    const [placed] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.department_members dm
      join public.departments d on d.id = dm.department_id
      where d.business_id = ${run.business}`;
    whole = placed?.n ?? 0;
    if (!department) throw new NothingToDo("The business has no department");
    const where = words.app.manage.departments.peopleWhere.replace(
      "{name}",
      department.name,
    );
    const since = await dbNow(sql);
    await onPage(
      browser,
      testInfo,
      run,
      owner.state,
      findings,
      async (page) => {
        await open(page, "/manage/departments", "[data-department-remove]");
        await page
          .getByRole("button", { name: new RegExp(`${literal(where)}$`) })
          .filter({ visible: true })
          .first()
          .click({ timeout: 30_000 });
        const label = `[aria-label$=${JSON.stringify(where)}]`;
        const off = page.locator(
          `[role="switch"][aria-checked="false"]${label}`,
        );
        // The people's switches drawn, then whether any is left off.
        await page
          .locator(`[role="switch"]${label}`)
          .first()
          .waitFor({ timeout: 60_000 });
        if ((await off.count()) === 0) {
          throw new NothingToDo("No switch was left off");
        }
        for (let i = 0; i < 22; i += 1) {
          const left = await off.count();
          if (left === 0) break;
          const started = Date.now();
          const answered = page.waitForResponse(
            (response) =>
              response.request().method() === "POST" &&
              response.request().headers()["next-action"] !== undefined,
            { timeout: 60_000 },
          );
          await off.first().click({ timeout: 30_000 });
          await (await answered).finished();
          await expect(off).toHaveCount(left - 1, { timeout: 30_000 });
          samples.push(Date.now() - started);
        }
      },
    );
    lineFindings.push(
      ...writeFindings("departments", {
        ...(await sentSince(sql, run.business, since)),
        deadlocks: null,
        bodyBytes: null,
      }),
    );
  } catch (error) {
    ({ why, failed } = sliceError(error));
  } finally {
    await sql.end();
    keepFindings(findingsTo(testInfo, run.run), lineFindings);
  }
  const ms = samples.reduce((sum, one) => sum + one, 0);
  await record(testInfo, {
    kind: "work",
    task: "departments",
    done: samples.length,
    taps: samples.length,
    ms,
    whole,
    minutes: wholeMinutes({ ms, done: samples.length, whole }),
    capPerMinute: null,
    extra: {},
    why: why ?? (samples.length === 0 ? "No switch was pressed" : null),
  });
  // A switch refused, or one never answered, fails the test once its line
  // is kept: the page still says why it was not measured.
  expect(failed, "the departments' slice failed").toBeNull();
});

test("last month's payroll file, as the accountant", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("payExport");
  const accountant = need(run, viewers, "accountant");
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const notes: WriteNote[] = [];
  try {
    const since = await dbNow(sql);
    await onPage(
      browser,
      testInfo,
      run,
      accountant.state,
      findings,
      async (page) => {
        await open(page, "/me", "main section");
        const window = await windowOf(page, notes);
        // As the screen's own link asks it: a plain GET of the same site.
        const answer = await page.evaluate(async (month) => {
          const response = await fetch(
            `/clock/pay/export?month=${encodeURIComponent(month)}`,
            { credentials: "same-origin" },
          );
          const bytes = (await response.arrayBuffer()).byteLength;
          return {
            status: response.status,
            bytes,
            type: response.headers.get("content-type") ?? "",
          };
        }, run.lastMonth);
        const ms = Date.now() - window.at;
        const calls = await window.close(findings);
        await keepWrite(
          testInfo,
          {
            kind: "write",
            write: "payExport",
            detail: run.lastMonth,
            ms,
            actionMs: null,
            done: true,
            measure: measureOf({
              requests: calls.count,
              waves: calls.waves,
              answerBytes: answer.bytes,
              ...(await sentSince(sql, run.business, since)),
              counts: { status: answer.status },
              notes: [...notes, noteOf("fileType", { type: answer.type })],
            }),
          },
          findings,
        );
        // Of the spreadsheet's type: a session gone is redirected to the
        // door, whose page is a 200 with bytes too.
        await check(
          "exportFile",
          passes.exportFile(answer),
          `${answer.status}, ${answer.bytes} bytes of ${answer.type}`,
        );
      },
    );
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
});

/**
 * One document sent on /chat/documents/send: its file, who it goes to, the
 * press, and its page. `ms` is from the press to the document's page;
 * `wholeMs` from opening the send screen, as a person sending one after
 * another opens it each time (the screen lists everyone on the staff); the
 * page's link prefetches and chat syncs from the press on, `background`.
 */
async function sendOnScreen(
  page: Page,
  words: AppWords,
  to: { everyone: true } | { person: string; category: string },
  file: string,
): Promise<{
  ms: number;
  wholeMs: number;
  document: string;
  action: Request | undefined;
  taps: number;
  background: { prefetch: number; sync: number };
}> {
  const send = words.app.chat.documents.send;
  // Ready as part 2a's `documents.send` is: the people to choose from. The
  // file's inputs are `hidden` (FileField), so never what it waits for.
  const opened = Date.now();
  await open(
    page,
    "/chat/documents/send?to=people",
    'input[type="radio"][name$="-person"]',
  );
  let taps = 0;
  if ("person" in to) {
    await page
      .locator(`input[name$="-category"][value="${to.category}"]`)
      .check({ timeout: 30_000 });
    taps += 1;
  }
  await page
    .getByRole("button", {
      name: "person" in to ? send.toPerson : send.toEveryone,
      exact: true,
    })
    .filter({ visible: true })
    .first()
    .click({ timeout: 30_000 });
  taps += 1;
  if ("person" in to) {
    await page
      .locator(`input[name$="-person"][value="${to.person}"]`)
      .check({ timeout: 30_000 });
    taps += 1;
  }
  await page
    .locator('input[type="file"][accept*="pdf"]')
    .first()
    .setInputFiles(file);
  taps += 1;
  const actions = actionsOf(page);
  const background = { prefetch: 0, sync: 0 };
  const listen = (request: Request) => {
    const kind = heldKind(new URL(request.url()).pathname, request.headers());
    if (kind) background[kind] += 1;
  };
  page.on("request", listen);
  try {
    const started = Date.now();
    await page
      .getByRole("button", { name: send.submitPeople, exact: true })
      .click({ timeout: 30_000 });
    taps += 1;
    await page.waitForURL(/\/chat\/documents\/[0-9a-f-]{36}\?sent=1/, {
      timeout: 120_000,
    });
    const arrived = Date.now();
    await page.locator(CONTENT).first().waitFor({ timeout: 60_000 });
    const ended = Date.now();
    const document =
      /\/chat\/documents\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? "";
    return {
      ms: ended - started,
      wholeMs: ended - opened,
      document,
      // The press's last action before its page: a PDF's `finishPdf`, the
      // send that writes the recipients and their lines, not `startPdf`'s
      // place for the file before it.
      action: lastActionBy(actions, arrived)?.request,
      taps,
      background,
    };
  } finally {
    page.off("request", listen);
  }
}

test("a document to the whole staff from the send screen, at 0 and at 40 ms a request", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("documentEveryone");
  const owner = need(run, viewers, "owner");
  const words = appWords();
  const sql = localDatabase(process.env);
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  const file = join(
    __dirname,
    "..",
    "public",
    "demo-documents",
    "procedure.pdf",
  );
  try {
    const everyone = await staffBut(sql, run.business, owner.id);
    // Two documents to come: a wait only if the minute has no room for them.
    await untilTheMinuteHolds(sql, owner.id, 2);
    for (const [key, delayMs] of [
      ["documentEveryone", 0],
      ["documentEveryone40", 40],
    ] as const) {
      const notes: WriteNote[] = [];
      const since = await dbNow(sql);
      const findings: string[] = [];
      await onPage(
        browser,
        testInfo,
        run,
        owner.state,
        findings,
        async (page) => {
          try {
            if (!(await quiet())) notes.push(noteOf("notQuiet"));
            const state = await counterState();
            if (delayMs > 0) await counterDelay(delayMs);
            const sent = await sendOnScreen(
              page,
              words,
              { everyone: true },
              file,
            );
            const calls = await callsSince(state.lastId, Date.now() - sent.ms);
            findings.push(...counterFindings(calls));
            notes.splice(
              0,
              notes.length,
              ...withBackground(notes, sent.background),
            );
            const [row] = await sql<{ recipients: number }[]>`
            select count(*)::int as recipients from public.document_recipients r
            where r.document_id = ${sent.document || "00000000-0000-0000-0000-000000000000"}::uuid`;
            const lines = await sentSince(sql, run.business, since);
            const documentLines = Object.entries(lines.lines)
              .filter(([kind]) => kind.startsWith("documents."))
              .reduce((sum, [, n]) => sum + n, 0);
            await keepWrite(
              testInfo,
              {
                kind: "write",
                write: key,
                detail: sent.document,
                ms: sent.ms,
                actionMs: await actionMsOf(sent.action),
                done: true,
                measure: measureOf({
                  delayMs,
                  requests: calls.count,
                  waves: calls.waves,
                  ...lines,
                  counts: { recipients: row?.recipients ?? 0 },
                  notes: [...notes, noteOf("fromPress")],
                }),
              },
              findings,
            );
            await check(
              "documentRecipients",
              passes.documentRecipients({
                recipients: row?.recipients,
                lines: documentLines,
                everyone,
              }),
              `${key}: ${row?.recipients ?? 0} recipients and ${documentLines} lines, ${everyone} on the staff but the sender`,
            );
          } finally {
            if (delayMs > 0) await counterDelay(0);
          }
        },
      );
    }
  } finally {
    await sql.end();
  }
  expect(failedOf(checks)).toEqual([]);
});

test("5 payslips from the send screen, one person each", async ({
  browser,
  run,
  viewers,
}, testInfo) => {
  begin("payslipsUi");
  const owner = need(run, viewers, "owner");
  const words = appWords();
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const lineFindings: string[] = [];
  const file = join(__dirname, "..", "public", "demo-documents", "payslip.pdf");
  const samples: number[] = [];
  let taps = 0;
  let why: string | null = null;
  let failed: string | null = null;
  let whole = 0;
  try {
    whole = await staffBut(sql, run.business, owner.id);
    const people = await sql<{ id: string }[]>`
      select m.user_id::text as id from public.memberships m
      where m.business_id = ${run.business} and m.active and m.role = 'worker'
      order by m.user_id desc limit 5`;
    // Five to come: a wait only if the minute has no room for them.
    await untilTheMinuteHolds(sql, owner.id, people.length);
    const since = await dbNow(sql);
    try {
      await onPage(
        browser,
        testInfo,
        run,
        owner.state,
        findings,
        async (page) => {
          for (const person of people) {
            const sent = await sendOnScreen(
              page,
              words,
              { person: person.id, category: "payslip" },
              file,
            );
            // Each with its send screen's load, which a person opens again
            // for the next payslip.
            samples.push(sent.wholeMs);
            taps += sent.taps;
          }
        },
      );
    } finally {
      // What the five touched in the bell, each a finding if it could
      // reach a phone, whether or not all five went.
      lineFindings.push(
        ...writeFindings("payslipsUi", {
          ...(await sentSince(sql, run.business, since)),
          deadlocks: null,
          bodyBytes: null,
        }),
      );
    }
  } catch (error) {
    ({ why, failed } = sliceError(error));
  } finally {
    await sql.end();
    keepFindings(findingsTo(testInfo, run.run), lineFindings);
  }
  const ms = samples.reduce((sum, one) => sum + one, 0);
  await record(testInfo, {
    kind: "work",
    task: "payslips",
    done: samples.length,
    taps,
    ms,
    whole,
    minutes: wholeMinutes({ ms, done: samples.length, whole }),
    capPerMinute: 30,
    extra: {},
    why: why ?? (samples.length === 0 ? "No payslip was sent" : null),
  });
  // A payslip refused (the screen shows its problem and never goes to the
  // document's page), or one never drawn, fails the test once its line is
  // kept: the page still says why it was not measured.
  expect(failed, "the payslips' slice failed").toBeNull();
});

const execFileAsync = promisify(execFile);

/** A process's resident memory now: Linux's /proc first, then `ps`; null when neither answers. */
async function rssNow(pid: number): Promise<number | null> {
  try {
    return rssOfStatus(readFileSync(`/proc/${pid}/status`, "utf8"));
  } catch {
    try {
      const { stdout } = await execFileAsync("ps", [
        "-o",
        "rss=",
        "-p",
        String(pid),
      ]);
      return rssOfPs(stdout);
    } catch {
      return null;
    }
  }
}

/** The Next server's processes' memory, summed, each second from now until stopped: its peak. */
function sampleRss(pids: readonly number[]) {
  let peak: number | null = null;
  let running = true;
  const one = async () => {
    const all = await Promise.all(pids.map(rssNow));
    const known = all.filter((n): n is number => n !== null);
    if (known.length > 0) {
      const sum = known.reduce((a, b) => a + b, 0);
      peak = Math.max(peak ?? 0, sum);
    }
  };
  const loop = (async () => {
    while (running) {
      await one();
      await sleep(1_000);
    }
  })();
  return {
    stop: async () => {
      running = false;
      await loop;
      await one();
      return peak;
    },
  };
}

test("last month's files put up at 150 KB, then the ZIP of them at 0 and at 40 ms a request, and the office's list of documents", async ({
  browser,
  run,
  viewers,
  bench,
}, testInfo) => {
  begin("zip");
  const owner = need(run, viewers, "owner");
  const sql = localDatabase(process.env);
  const findings: string[] = [];
  const checks: CheckResult[] = [];
  const check = checker(testInfo, checks);
  try {
    const storage = stackStorage(process.env);
    if (!storage)
      throw new Error("No SUPABASE_SECRET_KEY for the stack's Storage");
    // Every document of last month in the business's own clock with a
    // PDF of its own: the seed's payslips, whose rows have no bytes.
    const files = await sql<{ path: string }[]>`
      select d.file_path as path from public.documents d
      where d.business_id = ${run.business} and d.removed_at is null
        and d.file_path is not null and d.file_kind = 'pdf'
        and d.sent_at >= (${`${run.lastMonth}-01`}::date::timestamp at time zone 'Asia/Jerusalem')
        and d.sent_at < (${`${run.thisMonth}-01`}::date::timestamp at time zone 'Asia/Jerusalem')
      order by d.file_path`;
    const [month] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.documents d
      where d.business_id = ${run.business}
        and d.sent_at >= (${`${run.lastMonth}-01`}::date::timestamp at time zone 'Asia/Jerusalem')
        and d.sent_at < (${`${run.thisMonth}-01`}::date::timestamp at time zone 'Asia/Jerusalem')`;
    const bytes = paddedPdf(
      readFileSync(
        join(__dirname, "..", "public", "demo-documents", "payslip.pdf"),
      ),
      PAYSLIP_BYTES,
    );
    const started = Date.now();
    let up = 0;
    for (let at = 0; at < files.length; at += UPLOADS_AT_ONCE) {
      await Promise.all(
        files.slice(at, at + UPLOADS_AT_ONCE).map(async (file) => {
          await storage.upload(
            "documents",
            file.path,
            bytes,
            "application/pdf",
          );
          up += 1;
        }),
      );
    }
    await keepWrite(
      testInfo,
      {
        kind: "write",
        write: "upload",
        detail: run.lastMonth,
        ms: Date.now() - started,
        actionMs: null,
        done: true,
        measure: measureOf({
          sentBytes: up * bytes.length,
          counts: { files: up, documents: month?.n ?? 0 },
          notes: [noteOf("uploads", { n: UPLOADS_AT_ONCE })],
        }),
      },
      findings,
    );
    await check(
      "uploaded",
      passes.uploaded({ up, files: files.length }),
      `${up} of ${files.length}`,
    );

    const outbound = existsSync(outPath(FILES.outbound))
      ? readFileSync(outPath(FILES.outbound), "utf8")
          .split("\n")
          .filter((line) => line.trim() !== "")
          .map((line) => OutboundLine.parse(JSON.parse(line)))
      : [];
    const pids = serverPids(outbound, run.run);
    for (const [key, delayMs] of [
      ["zip", 0],
      ["zip40", 40],
    ] as const) {
      const notes: WriteNote[] = [];
      const since = await dbNow(sql);
      const pageFindings: string[] = [];
      await onPage(
        browser,
        testInfo,
        run,
        owner.state,
        pageFindings,
        async (page) => {
          await open(page, "/me", "main section");
          const memory = sampleRss(pids);
          let stopped = false;
          const findings = pageFindings;
          try {
            if (delayMs > 0) await counterDelay(delayMs);
            const window = await windowOf(page, notes);
            // As the documents page's own form posts it: one field, the same
            // site. Read to its end, counting its bytes, its last 64 KiB
            // brought back for its entries (`zipEntriesOf`) as the typed
            // array itself: Playwright sends one as a single base64 string,
            // and a plain array number by number, inside the ZIP's time.
            const answer = await page.evaluate(async (asked) => {
              const response = await fetch("/document-files/download", {
                method: "POST",
                headers: {
                  "content-type": "application/x-www-form-urlencoded",
                },
                body: `month=${encodeURIComponent(asked)}`,
                credentials: "same-origin",
              });
              const reader = response.body?.getReader();
              let total = 0;
              let tail = new Uint8Array(0);
              while (reader) {
                const { done, value } = await reader.read();
                if (done) break;
                total += value.length;
                const joined = new Uint8Array(tail.length + value.length);
                joined.set(tail);
                joined.set(value, tail.length);
                tail = joined.slice(Math.max(0, joined.length - 65_536));
              }
              return {
                status: response.status,
                bytes: total,
                tail,
              };
            }, run.lastMonth);
            const ms = Date.now() - window.at;
            const entries = zipEntriesOf(Uint8Array.from(answer.tail));
            const calls = await window.close(findings);
            const peak = await memory.stop();
            stopped = true;
            if (pids.length === 0) notes.push(noteOf("noPid"));
            await keepWrite(
              testInfo,
              {
                kind: "write",
                write: key,
                detail: run.lastMonth,
                ms,
                actionMs: null,
                done: true,
                measure: measureOf({
                  delayMs,
                  requests: calls.count,
                  waves: calls.waves,
                  answerBytes: answer.bytes,
                  peakRssBytes: peak,
                  ...(await sentSince(sql, run.business, since)),
                  counts: {
                    status: answer.status,
                    files: zipFilesOf(entries),
                    documents: month?.n ?? 0,
                  },
                  notes: [...notes, noteOf("zipEntries")],
                }),
              },
              findings,
            );
            await check(
              "zipComplete",
              passes.zipComplete({
                status: answer.status,
                entries,
                files: files.length,
              }),
              `${key}: ${answer.status}, ${entries === null ? "no ZIP" : `${zipFilesOf(entries)} files`} of ${files.length}, ${answer.bytes} bytes`,
            );
          } finally {
            if (delayMs > 0) await counterDelay(0);
            if (!stopped) await memory.stop().catch(() => null);
          }
        },
      );
    }

    // The office's list of documents, once last month's files are up: it
    // reads every document of the business and its recipients through
    // pages of 1,000 (the seed's payslips, the procedure's 299, this run's),
    // so a page read without the next is a silent cut, a finding of the
    // load. One desktop load as the owner, measured as a screen is.
    const path = "/chat/documents";
    mkdirSync(outPath("screens"), { recursive: true });
    const shot = "screens/documents.office-desktop.png";
    const load = await measureLoad({
      browser,
      device: deviceOf(testInfo),
      state: owner.state,
      path,
      ready: { selector: CONTENT, min: 1, actions: 0 },
      kind: "warm",
      sample: 1,
      firstKey: messagesFirstKey(),
      findingsTo: findingsTo(testInfo, run.run),
      screenshot: outPath(shot),
    });
    await record(testInfo, {
      kind: "screen",
      screen: "documents.office",
      path,
      viewer: "owner",
      width: "desktop",
      pixels: deviceOf(testInfo).viewport?.width ?? 0,
      benchmark: bench,
      samples: [load],
      screenshot: shot,
      interaction: null,
      notPressed: null,
      baseline: false,
      agreements: [],
      statements: null,
    });
  } finally {
    await sql.end();
    keepFindings(findingsTo(testInfo, run.run), findings);
  }
  expect(failedOf(checks)).toEqual([]);
});
