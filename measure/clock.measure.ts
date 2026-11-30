import type { Page, Request, TestInfo } from "@playwright/test";
import { film, qrDrawing, standInCamera } from "../e2e/camera";
import { appWords } from "./app-words";
import {
  type ClockTest,
  clockPasses,
  clockPeople,
  clockTestMs,
  lanesOf,
  linesExpected,
  type PunchMarks,
  punchOwn,
  punchTimes,
  queueOf,
  type RushProof,
  rowHasRoom,
  rushArgs,
} from "./clock";
import {
  counterFindings,
  counterState,
  type Device,
  keepFindings,
  measureLoad,
  median,
  messagesFirstKey,
  onGuardedPage,
  openGuardedPage,
  PHONE_THROTTLE,
  recordsSince,
  supabaseOf,
} from "./collect";
import { PHONE } from "./devices";
import { firstLine } from "./explain";
import { loadsOutOfTimeLine } from "./reporter";
import type { CheckResult, WorkResult, WriteNote, WriteResult } from "./result";
import type { RunFile } from "./run";
import { readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { type Person, type Shape, shape } from "./scale/shape";
import { loadsDeadline, outOfTime } from "./screens";
import {
  deviceOf,
  expect,
  findingsTo,
  record,
  signInAll,
  signInAs,
  signInPerson,
  test,
} from "./test";
import {
  isDeadlock,
  linesOf,
  noteOf,
  WRITE_OVERRUN_MS,
  writeFindings,
  writeMeasure,
} from "./writes";

/**
 * Part 3b: the clock (docs/measure.md, "השעון"; the plan's 2.3 and 2.5),
 * the last project of part 3b's job, since its punches are what the
 * database's reads and the loads at once would read. The owner locks a
 * device of the business as the clock's station, as setup does, its page
 * kept open through every test here (setup's own closes with its project,
 * a worker of its own); then one punch on the slowed phone, the camera's
 * stand-in (e2e/camera.ts) reading the station's code as
 * e2e/clock-code.spec.ts films it; the shape's punchers one after another
 * at that station, each from a phone of their own; and the rush, 100
 * `public.clock_in` at once from 10 connections with the arguments
 * packages/db/time-clock.ts passes, with the station's code, out again,
 * and without a code. Every punch stays: entries are never deleted (only
 * the purge removes them), so the next seed's clean takes them, and
 * setup refuses a business punched since its seed (`untouched`). Every
 * page is guarded as a load is, and what the rush writes is checked for
 * a phone, a push and an SMS code, each a finding never-send fails on.
 */

test.describe.configure({ mode: "default" });

type Sql = ReturnType<typeof localDatabase>;

/** The circle on /clock, at whichever width's shape is shown. */
const CIRCLE = 'button[data-clock="circle"]';

/** The station's page, kept open for every test of this worker, and its id in the database. */
let station: {
  page: Page;
  close: () => Promise<void>;
  id: string;
} | null = null;

/** The people who punch, from the shape of the seed again. */
let people: ReturnType<typeof clockPeople> | null = null;

/**
 * The one punch's share a person on the slowed phone, a sample each
 * (opening /clock, then the tap to the confirmation), for the queue's
 * line beside the row's unthrottled phones; none when it didn't run in
 * this worker.
 */
let slowedShares: number[] = [];

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** The phone a worker punches with: the widths' phone, on the app. */
function phoneOf(testInfo: TestInfo): Device {
  return {
    viewport: PHONE.viewport,
    userAgent: PHONE.userAgent,
    deviceScaleFactor: PHONE.deviceScaleFactor,
    isMobile: PHONE.isMobile,
    hasTouch: PHONE.hasTouch,
    baseURL: testInfo.project.use.baseURL,
  };
}

/** In the page: the station's QR code shown, under `label`. Self-contained. */
function stationShown(label: string): boolean {
  return (
    /\/station$/.test(location.href) &&
    Array.from(document.querySelectorAll('[role="img"]')).some((element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        (element.getAttribute("aria-label") ?? "").includes(label)
      );
    })
  );
}

/** In the page: a visible circle React has mounted, so a tap reaches it. Self-contained. */
function circleReady(selectors: string[]): boolean {
  return Array.from(document.querySelectorAll(selectors[0] ?? "")).some(
    (element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        Object.keys(element).some((key) => key.startsWith("__reactProps$"))
      );
    },
  );
}

/** In the page: any of `texts` drawn on the screen (never a hidden width's shape). Self-contained. */
function anyShown(texts: string[]): boolean {
  // biome-ignore lint/performance/useDomNodeTextContent: what is drawn, not the text of the shapes other widths hide.
  const shown = (document.body?.innerText ?? "").replace(/\s+/g, " ");
  return texts.some((text) => shown.includes(text.replace(/\s+/g, " ")));
}

/** Until the frame in which the page shows it, asked every frame. */
async function untilFrame(
  page: Page,
  shown: (arg: string[]) => boolean,
  arg: string[],
  timeout: number,
): Promise<number> {
  await page.waitForFunction(shown, arg, { polling: "raf", timeout });
  return performance.now();
}

/** The station's newest code with `leftMs` or more to go, as packages/db stores it (its hash): what a scan sends. */
async function stationCode(
  sql: Sql,
  stationId: string,
  leftMs = 20_000,
): Promise<string> {
  for (let i = 0; i < 60; i += 1) {
    const [row] = await sql<{ hash: string }[]>`
      select c.code_hash as hash from public.punch_codes c
      where c.station_id = ${stationId}
        and c.expires_at > clock_timestamp() + ${`${leftMs} milliseconds`}::interval
      order by c.created_at desc
      limit 1`;
    if (row) return row.hash;
    await sleep(1_000);
  }
  throw new Error("The station showed no code with time left in a minute");
}

/**
 * A punch on the page, from a tap on its circle that scans: the camera
 * aiming, the station's QR held up to it, the code read and sent, and the
 * scan's line saying the entry is in; then the clock's own toast, not
 * timed (it comes after the scan's line holds a moment). The server
 * actions it sent are kept, for the punch's own time.
 */
async function punchFrom(
  page: Page,
  stationPage: Page,
  opened: number,
  ready: number,
): Promise<{ marks: PunchMarks; actions: Request[] }> {
  const words = appWords().app.clock;
  const circle = page.locator(CIRCLE).filter({ visible: true }).first();
  const name = (await circle.textContent({ timeout: 10_000 })) ?? "";
  if (!name.includes(words.circle.scanIn)) {
    throw new Error("the circle doesn't scan to come in here");
  }
  const actions: Request[] = [];
  const heard = (request: Request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      actions.push(request);
    }
  };
  page.on("request", heard);
  try {
    const tapped = performance.now();
    await circle.click({ timeout: 10_000 });
    const aiming = await untilFrame(page, anyShown, [words.scan.aim], 30_000);
    // The person holds the phone up to the station: the harness reads the
    // station's QR as it is now, outside the app's time.
    await film(page, await qrDrawing(stationPage, words.code.qrLabel));
    const filmed = performance.now();
    const decoded = await untilFrame(
      page,
      anyShown,
      [words.scan.sending, words.scan.readIn],
      60_000,
    );
    const confirmed = await untilFrame(
      page,
      anyShown,
      [words.scan.readIn],
      60_000,
    );
    await page
      .getByText(words.done.in, { exact: true })
      .first()
      .waitFor({ state: "visible", timeout: 30_000 });
    return {
      marks: { opened, ready, tapped, aiming, filmed, decoded, confirmed },
      actions,
    };
  } finally {
    page.off("request", heard);
  }
}

/** An action's own time, from the browser's timing: request to its answer's end. */
async function actionMsOf(request: Request | undefined) {
  if (!request) return null;
  const response = await request.response().catch(() => null);
  await response?.finished().catch(() => null);
  const timing = request.timing();
  return timing.responseEnd >= 0 ? Math.round(timing.responseEnd) : null;
}

/**
 * A test's start: left out when its estimate would end past the clock's
 * share, timed out past its estimate; when that timeout ends, in
 * `Date.now()`'s ms.
 */
function begin(key: ClockTest): number {
  const env = readRunEnv(process.env);
  const need = clockTestMs(key, env.MEASURE_SAMPLES);
  if (outOfTime(Date.now(), loadsDeadline("clock", env), need)) {
    test.skip(true, loadsOutOfTimeLine(key));
  }
  test.setTimeout(need + WRITE_OVERRUN_MS);
  return Date.now() + need + WRITE_OVERRUN_MS;
}

function shapeOf(run: RunFile): Shape {
  return shape({
    people: readRunEnv(process.env).MEASURE_PEOPLE,
    depth: "history",
    months: run.months,
    anchor: new Date(run.anchor),
  });
}

/** What the business's lines, pushes and SMS codes are since `since`: what a rush wrote. */
async function sentSince(sql: Sql, business: string, since: string) {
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

async function dbNow(sql: Sql): Promise<string> {
  const [row] = await sql<
    { now: string }[]
  >`select clock_timestamp()::text as now`;
  if (!row) throw new Error("No time from the database");
  return row.now;
}

test.beforeAll(async ({ browser, run }, testInfo) => {
  test.setTimeout(5 * 60_000);
  const env = readRunEnv(process.env);
  people = clockPeople(shapeOf(run), env.MEASURE_SAMPLES);
  // The owner locks a device of the business as the station, as setup
  // does, and its page stays open for every test of this worker.
  const words = appWords().app.clock;
  const owner = await signInAs(run, "owner");
  const findings: string[] = [];
  const opened = await openGuardedPage(browser, {
    device: deviceOf(testInfo),
    state: owner,
    findings,
    findingsTo: findingsTo(testInfo, run.run),
  });
  const sql = localDatabase(process.env);
  try {
    const since = await dbNow(sql);
    const name = `עמדה ${run.run.slice(11, 19)}`;
    await opened.page.goto("/clock/code");
    await opened.page
      .getByRole("button", { name: words.station.lock.open })
      .click();
    const sheet = opened.page.getByRole("dialog", {
      name: words.station.lock.title,
    });
    await sheet.getByLabel(words.station.lock.name).fill(name);
    await sheet
      .getByRole("button", { name: words.station.lock.submit })
      .click();
    await opened.page.waitForFunction(stationShown, words.code.qrLabel, {
      polling: "raf",
      timeout: 60_000,
    });
    const [row] = await sql<{ id: string }[]>`
      select s.id::text as id from public.clock_stations s
      where s.business_id = ${run.business}
        and s.created_at >= ${since}::timestamptz and s.stopped_at is null
      order by s.created_at desc
      limit 1`;
    if (!row) throw new Error("The station locked is not in the database");
    station = { page: opened.page, close: opened.close, id: row.id };
  } catch (error) {
    await opened.close();
    throw error;
  } finally {
    await sql.end();
  }
});

test.afterAll(async () => {
  await station?.close();
  station = null;
});

test("one punch on the slowed phone, from the tap to the confirmation", async ({
  browser,
  run,
}, testInfo) => {
  begin("punchOne");
  if (!station || !people) throw new Error("No station");
  const stationPage = station.page;
  const ones = people.one;
  test.skip(ones.length === 0, "nobody free for the one punch");
  const firstKey = messagesFirstKey();
  const samples: number[] = [];
  const opens: number[] = [];
  const cameras: number[] = [];
  const decodes: number[] = [];
  const sends: number[] = [];
  let actionMs: number | null = null;
  let calls: ReturnType<typeof supabaseOf> | null = null;
  const findings: string[] = [];
  for (const [sample, person] of ones.entries()) {
    const state = await signInPerson(run, person);
    const load = await measureLoad({
      browser,
      device: phoneOf(testInfo),
      state,
      path: "/clock",
      ready: { selector: CIRCLE, min: 1, actions: 0 },
      kind: "throttled",
      sample,
      firstKey,
      findingsTo: findingsTo(testInfo, run.run),
      throttle: PHONE_THROTTLE,
      prepare: (page) => standInCamera(page, "film"),
      after: async (page) => {
        const before = await counterState();
        const wall = Date.now();
        const now = performance.now();
        const { marks, actions } = await punchFrom(page, stationPage, now, now);
        const times = punchTimes(marks);
        samples.push(Math.round(times.tapToConfirmation));
        cameras.push(times.camera);
        decodes.push(times.decode);
        sends.push(times.send);
        actionMs = await actionMsOf(actions.at(-1));
        // The station's own asks are no part of the punch; its findings are.
        const records = await recordsSince(before.lastId, wall);
        calls = supabaseOf(punchOwn(records));
        findings.push(...counterFindings(supabaseOf(records)));
      },
    });
    opens.push(load.readyMs);
  }
  if (opens.length === samples.length) {
    slowedShares = opens.map((open, i) => open + (samples[i] ?? 0));
  }
  const counted = calls as ReturnType<typeof supabaseOf> | null;
  const write: WriteResult = {
    kind: "write",
    write: "punchOne",
    detail: "/clock",
    ms: Math.round(median(samples)),
    actionMs,
    done: samples.length > 0,
    measure: writeMeasure({
      requests: counted?.count ?? null,
      waves: counted?.waves ?? null,
      samplesMs: samples,
      counts: { punched: samples.length },
      apartMs: {
        open: Math.round(median(opens)),
        camera: Math.round(median(cameras)),
        decode: Math.round(median(decodes)),
        send: Math.round(median(sends)),
      },
      notes: [noteOf("throttledOne")],
    }),
  };
  keepFindings(findingsTo(testInfo, run.run), findings);
  await record(testInfo, write);
  expect(samples).toHaveLength(ones.length);
});

test("punches in a row at one station, each from their own phone", async ({
  browser,
  run,
}, testInfo) => {
  const deadline = begin("punchRow");
  if (!station || !people) throw new Error("No station");
  const stationPage = station.page;
  const stationId = station.id;
  const row: Person[] = people.row;
  test.skip(row.length === 0, "no punchers in a business of this size");
  const sessions = await signInAll(run, row);
  const sql = localDatabase(process.env);
  const checks: CheckResult[] = [];
  try {
    const since = await dbNow(sql);
    const before = await counterState();
    const wall = Date.now();
    const started = performance.now();
    const shares: number[] = [];
    const opens: number[] = [];
    const cameras: number[] = [];
    const decodes: number[] = [];
    const sends: number[] = [];
    const failures: string[] = [];
    // Who the row reached: past the test's own timeout nothing would be
    // recorded, so it stops when the next punch might not fit.
    let tried = 0;
    let slowestMs = 0;
    for (const [i, state] of sessions.entries()) {
      if (!rowHasRoom(Date.now(), deadline, slowestMs)) break;
      tried += 1;
      const punchStarted = Date.now();
      const findings: string[] = [];
      try {
        await onGuardedPage(
          browser,
          {
            device: phoneOf(testInfo),
            state,
            findings,
            findingsTo: findingsTo(testInfo, run.run),
          },
          async (page) => {
            await standInCamera(page, "film");
            const opened = performance.now();
            await page.goto("/clock", { waitUntil: "commit" });
            const ready = await untilFrame(
              page,
              circleReady,
              [CIRCLE],
              120_000,
            );
            const { marks } = await punchFrom(page, stationPage, opened, ready);
            const times = punchTimes(marks);
            shares.push(Math.round(times.share));
            opens.push(times.open);
            cameras.push(times.camera);
            decodes.push(times.decode);
            sends.push(times.send);
          },
        );
      } catch (error) {
        failures.push(`${row[i]?.n ?? i}: ${firstLine(error)}`);
      }
      slowestMs = Math.max(slowestMs, Date.now() - punchStarted);
    }
    const reached = row.slice(0, tried);
    const totalMs = Math.round(performance.now() - started);
    // The station's own asks (every 20 s) are no part of the row's
    // requests; its findings are.
    const records = await recordsSince(before.lastId, wall);
    keepFindings(
      findingsTo(testInfo, run.run),
      counterFindings(supabaseOf(records)),
    );
    const calls = supabaseOf(punchOwn(records));
    const [recorded] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.time_entries e
      where e.business_id = ${run.business}
        and e.user_id = any(${sql.array(reached.map((one) => one.id))}::uuid[])
        and e.clock_in >= ${since}::timestamptz
        and e.in_proof = 'scan' and e.in_station = ${stationId}`;
    const write: WriteResult = {
      kind: "write",
      write: "punchRow",
      detail: stationId,
      ms: totalMs,
      actionMs: null,
      done: shares.length > 0,
      measure: writeMeasure({
        requests: calls.count,
        samplesMs: shares,
        counts: {
          punched: shares.length,
          peopleAtOnce: row.length,
          failed: failures.length,
        },
        apartMs: {
          open: Math.round(median(opens)),
          camera: Math.round(median(cameras)),
          decode: Math.round(median(decodes)),
          send: Math.round(median(sends)),
        },
        notes: [
          noteOf("unthrottledRow"),
          ...(tried < row.length
            ? [noteOf("rowStopped", { n: tried, wanted: row.length })]
            : []),
          ...failures.slice(0, 3).map((text) => noteOf("other", { text })),
        ],
      }),
    };
    await record(testInfo, write);
    const one: CheckResult = {
      kind: "check",
      check: "punched",
      ok: clockPasses.punched({
        made: reached.length,
        recorded: recorded?.n ?? 0,
      }),
      detail: `${recorded?.n ?? 0} of ${reached.length} recorded as scanned at the station, ${failures.length} failed${tried < row.length ? `; the row stopped after ${tried} of ${row.length}, the next not fitting in the test's time` : ""}`,
    };
    checks.push(one);
    await record(testInfo, one);

    // The people's work: the queue at one gate, from the row's pace, and
    // the slowed phone's from the one punch beside it.
    const staff = shapeOf(run).scale.people.filter(
      (person) => person.kind === "staff",
    ).length;
    const queue = queueOf(shares, staff, slowedShares);
    const work: WorkResult = {
      kind: "work",
      task: "station",
      done: shares.length,
      taps: shares.length,
      ms: shares.reduce((sum, n) => sum + n, 0),
      whole: queue.whole,
      minutes: queue.minutes,
      capPerMinute: null,
      extra: {
        shareMs: queue.shareMs,
        ...(queue.slowed
          ? {
              slowedShareMs: queue.slowed.shareMs,
              slowedMinutes: queue.slowed.minutes,
            }
          : {}),
        reviewLow: queue.reviewMinutes.low,
        reviewHigh: queue.reviewMinutes.high,
      },
      why: shares.length === 0 ? "no punch of the row went through" : null,
    };
    await record(testInfo, work);
  } finally {
    await sql.end();
  }
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});

/**
 * One rush: each lane a connection of its own, its calls one after
 * another, every lane started in the same turn; each call's time from the
 * rush's start to its answer, as a person at the gate waits for it.
 */
async function rush(
  lanes: readonly Sql[],
  who: readonly Person[],
  call: (lane: Sql, person: Person) => Promise<unknown>,
  watch: Sql,
): Promise<{
  samples: number[];
  failed: string[];
  deadlocks: number;
  lockWaits: number;
  wallMs: number;
}> {
  const dealt = lanesOf(who, lanes.length);
  const samples: number[] = [];
  const failed: string[] = [];
  let deadlocks = 0;
  let lockWaits = 0;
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
  const started = performance.now();
  try {
    await Promise.all(
      dealt.map(async (theirs, i) => {
        const lane = lanes[i];
        if (!lane) return;
        for (const person of theirs) {
          try {
            await call(lane, person);
            samples.push(Math.round(performance.now() - started));
          } catch (error) {
            if (isDeadlock(error)) deadlocks += 1;
            failed.push(firstLine(error));
          }
        }
      }),
    );
  } finally {
    watching = false;
    await watcher;
  }
  return {
    samples,
    failed,
    deadlocks,
    lockWaits,
    wallMs: Math.round(performance.now() - started),
  };
}

test("100 clock_in at once from 10 connections, with the station's code and without one", async ({
  run,
}, testInfo) => {
  begin("rush");
  if (!station || !people) throw new Error("No station");
  const stationId = station.id;
  const rushers = people.rush;
  const holders = people.holders;
  test.skip(rushers.length === 0, "nobody free for the rush");
  const sql = localDatabase(process.env);
  const watch = localDatabase(process.env);
  const lanes = Array.from({ length: Math.min(10, rushers.length) }, () =>
    localDatabase(process.env),
  );
  const checks: CheckResult[] = [];
  const findings: string[] = [];
  const check = async (one: CheckResult) => {
    checks.push(one);
    await record(testInfo, one);
  };
  try {
    // Each connection open before the rush: none of its start in a call.
    await Promise.all(lanes.map((lane) => lane`select 1`));
    const deadlocksNow = async () => {
      const [row] = await watch<{ n: number }[]>`
        select deadlocks::int as n from pg_stat_database where datname = current_database()`;
      return row?.n ?? 0;
    };
    const fewer =
      rushers.length < 100
        ? [noteOf("fewer", { n: rushers.length, wanted: 100 })]
        : [];

    const one = async (
      write: "rushScan" | "rushOut" | "rushNone",
      proof: RushProof,
      direction: "in" | "out",
    ) => {
      const code = proof === "scan" ? await stationCode(sql, stationId) : null;
      const since = await dbNow(sql);
      const deadlocksBefore = await deadlocksNow();
      const fn = direction === "in" ? "clock_in" : "clock_out";
      const result = await rush(
        lanes,
        rushers,
        (lane, person) => {
          // By name, as PostgREST calls it with packages/db's arguments.
          const args = rushArgs(proof, person.id, run.business, code);
          const names = Object.keys(args);
          return lane.unsafe(
            `select public.${fn}(${names.map((name, i) => `${name} => $${i + 1}`).join(", ")})`,
            Object.values(args),
          );
        },
        watch,
      );
      const deadlocks = Math.max(
        result.deadlocks,
        (await deadlocksNow()) - deadlocksBefore,
      );
      const sent = await sentSince(sql, run.business, since);
      const notes: WriteNote[] = [noteOf("viaPostgres"), ...fewer];
      const measure = writeMeasure({
        samplesMs: result.samples,
        ...sent,
        lockWaits: result.lockWaits,
        deadlocks,
        counts: {
          sent: rushers.length,
          succeeded: result.samples.length,
          failed: result.failed.length,
          connections: lanes.length,
          holders,
        },
        notes: [
          ...notes,
          ...result.failed.slice(0, 3).map((text) => noteOf("other", { text })),
        ],
      });
      findings.push(...writeFindings(write, measure));
      await record(testInfo, {
        kind: "write",
        write,
        detail: `${rushers.length} at once, ${lanes.length} connections`,
        ms: result.wallMs,
        actionMs: null,
        done: result.samples.length > 0,
        measure,
      });
      const lines = sent.lines["clock.confirm"] ?? 0;
      return { result, lines, deadlocks };
    };

    const scan = await one("rushScan", "scan", "in");
    await check({
      kind: "check",
      check: "rushScanAll",
      ok: clockPasses.rushAll({
        sent: rushers.length,
        succeeded: scan.result.samples.length,
      }),
      detail: `${scan.result.samples.length} of ${rushers.length} in, ${scan.result.failed.length} failed: ${scan.result.failed.slice(0, 3).join("; ")}`,
    });
    await check({
      kind: "check",
      check: "rushScanLines",
      ok: clockPasses.rushLines({
        proof: "scan",
        lines: scan.lines,
        entries: scan.result.samples.length,
        holders,
      }),
      detail: `${scan.lines} hours-to-approve lines (none expected for a scan)`,
    });
    // Out again, with the code: the same people come in again without one.
    const out = await one("rushOut", "scan", "out");
    await check({
      kind: "check",
      check: "rushOutAll",
      ok: clockPasses.rushAll({
        sent: rushers.length,
        succeeded: out.result.samples.length,
      }),
      detail: `${out.result.samples.length} of ${rushers.length} out, ${out.result.failed.length} failed: ${out.result.failed.slice(0, 3).join("; ")}`,
    });
    const none = await one("rushNone", "none", "in");
    await check({
      kind: "check",
      check: "rushNoneAll",
      ok: clockPasses.rushAll({
        sent: rushers.length,
        succeeded: none.result.samples.length,
      }),
      detail: `${none.result.samples.length} of ${rushers.length} in without a code, ${none.result.failed.length} failed: ${none.result.failed.slice(0, 3).join("; ")}`,
    });
    await check({
      kind: "check",
      check: "rushNoneLines",
      ok: clockPasses.rushLines({
        proof: "none",
        lines: none.lines,
        entries: none.result.samples.length,
        holders,
      }),
      detail: `${none.lines} hours-to-approve lines, ${linesExpected("none", none.result.samples.length, holders)} expected (${holders} clock editors each)`,
    });
    const deadlocks = scan.deadlocks + out.deadlocks + none.deadlocks;
    await check({
      kind: "check",
      check: "rushNoDeadlock",
      ok: clockPasses.rushNoDeadlock({ deadlocks }),
      detail: `${deadlocks} deadlocks over the three rushes`,
    });
  } finally {
    keepFindings(findingsTo(testInfo, run.run), findings);
    await Promise.all(lanes.map((lane) => lane.end()));
    await watch.end();
    await sql.end();
  }
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});
