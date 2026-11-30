import { CHAT_SYNC_PATH } from "@domain/chat-sync";
import {
  type Activity,
  ALONE_SAMPLES,
  type Answer,
  activityOf,
  BURSTS,
  type BurstKey,
  burstEstimateMs,
  burstFindings,
  burstPasses,
  burstPeople,
  sendsOf,
  summaryOf,
} from "./bursts";
import {
  callsSince,
  counterFindings,
  counterState,
  keepFindings,
  listPollUrl,
  median,
  p90,
  pageMayReach,
  quiet,
  syncVersionOf,
} from "./collect";
import { PHONE } from "./devices";
import { firstLine } from "./explain";
import { loadsOutOfTimeLine } from "./reporter";
import type { CheckResult, WriteNote, WriteResult } from "./result";
import type { RunFile } from "./run";
import { APP_URL, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { shape } from "./scale/shape";
import { loadsDeadline, outOfTime } from "./screens";
import { cookieHeader, type SessionState } from "./session";
import { expect, findingsTo, record, signInAll, test } from "./test";
import { noteOf, WRITE_OVERRUN_MS, writeMeasure } from "./writes";

/**
 * Part 3b: the loads at once (docs/measure.md, "בבת אחת"; the plan's
 * 2.3), in the `bursts` project of part 3b's job, after the database's
 * reads and before the clock's punches, which change what Today shows.
 * Plain HTTP from Node with each person's own session cookies, no
 * browser, to the app on this machine only: 50 workers open the week
 * within 10 s, 50 people poll the chat every 4 s for 2 minutes, 100 open
 * Today within 30 s. Each against the same request by one person alone,
 * with pg_stat_activity read every second beside it. Nothing is written:
 * these are the screens' own reads, and the chat's polls write nothing.
 * Every answer of 500 or more, sign-out or request with no answer, and
 * every refresh or 5xx of Supabase in a burst's window, is a finding,
 * which never-send's "loads" fails on.
 */

test.describe.configure({ mode: "default" });

/** The bursts' sessions, signed in once a worker for all three. */
let sessions: SessionState[] = [];

test.beforeAll(async ({ run }) => {
  test.setTimeout(10 * 60_000);
  const env = readRunEnv(process.env);
  const s = shape({
    people: env.MEASURE_PEOPLE,
    depth: "history",
    months: run.months,
    anchor: new Date(run.anchor),
  });
  sessions = await signInAll(run, burstPeople(s));
});

/** A burst's start: left out when its estimate would end past the bursts' share, timed out past its estimate. */
function begin(key: BurstKey): void {
  const env = readRunEnv(process.env);
  if (
    outOfTime(Date.now(), loadsDeadline("bursts", env), burstEstimateMs(key))
  ) {
    test.skip(true, loadsOutOfTimeLine(key));
  }
  test.setTimeout(burstEstimateMs(key) + WRITE_OVERRUN_MS);
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * One request as the person's phone sends it, to the app on this machine
 * only: its time to the head and to the last byte, its status, its size,
 * and where a redirect sent it. Never a cookie in what it gives back.
 */
async function ask(
  path: string,
  cookie: string,
): Promise<Omit<Answer, "person" | "at" | "lateMs">> {
  const url = new URL(path, APP_URL).toString();
  if (!pageMayReach(url)) throw new Error(`${path} is off this machine`);
  const started = performance.now();
  try {
    const response = await fetch(url, {
      redirect: "manual",
      headers: {
        cookie,
        accept: "text/html,application/xhtml+xml,application/json,*/*",
        "accept-language": "he-IL,he;q=0.9",
        "user-agent": PHONE.userAgent,
        // The chat's sync takes only the app's own pages (`sameOriginRequest`).
        "sec-fetch-site": "same-origin",
        origin: APP_URL,
      },
    });
    const headMs = performance.now() - started;
    const body = await response.arrayBuffer();
    const location = response.headers.get("location");
    return {
      ms: performance.now() - started,
      headMs,
      status: response.status,
      bytes: body.byteLength,
      location: location ? new URL(location, APP_URL).pathname : null,
      error: null,
    };
  } catch (error) {
    return {
      ms: performance.now() - started,
      headMs: null,
      status: null,
      bytes: 0,
      location: null,
      error: firstLine(error),
    };
  }
}

/** pg_stat_activity now, as postgres: this database's client connections but the watcher's own. */
async function activityNow(
  watch: ReturnType<typeof localDatabase>,
): Promise<Activity> {
  const [row] = await watch<Activity[]>`
    select
      count(*)::int as connections,
      count(*) filter (where state = 'active')::int as active,
      count(*) filter (where state = 'active' and wait_event is not null)::int as waiting,
      count(*) filter (where wait_event_type = 'Lock')::int as locks,
      count(*) filter (where state is null)::int as hidden
    from pg_stat_activity
    where datname = current_database() and backend_type = 'client backend'
      and pid <> pg_backend_pid()`;
  return row ?? { connections: 0, active: 0, waiting: 0, locks: 0, hidden: 0 };
}

/**
 * Each person's path for a burst: the week and Today as they are; the
 * chat's poll for the version each person's list holds, read first with
 * one sync that moved (not measured), as the list asks after it opened.
 */
async function pathsOf(
  key: BurstKey,
  path: string,
  people: readonly SessionState[],
): Promise<(string | null)[]> {
  if (key !== "burstChat") return people.map(() => path);
  const out: (string | null)[] = [];
  for (let at = 0; at < people.length; at += 5) {
    const batch = await Promise.all(
      people.slice(at, at + 5).map(async (state) => {
        const cookie = cookieHeader(state);
        const url = new URL(CHAT_SYNC_PATH, APP_URL).toString();
        const response = await fetch(url, {
          redirect: "manual",
          headers: {
            cookie,
            "sec-fetch-site": "same-origin",
            origin: APP_URL,
          },
        }).catch(() => null);
        const version =
          response?.status === 200
            ? syncVersionOf(await response.text())
            : null;
        return version === null ? null : listPollUrl(version);
      }),
    );
    out.push(...batch);
  }
  return out;
}

async function burst(
  key: BurstKey,
  run: RunFile,
  testInfo: ReturnType<typeof test.info>,
): Promise<void> {
  const spec = BURSTS.find((one) => one.key === key);
  if (!spec) throw new Error(`No burst ${key}`);
  const notes: WriteNote[] = [];
  const findings: string[] = [];
  const people = sessions.slice(0, spec.people);
  if (people.length < spec.people) {
    notes.push(noteOf("fewer", { n: people.length, wanted: spec.people }));
  }
  const cookies = people.map(cookieHeader);
  const paths = await pathsOf(key, spec.path, people);
  const missing = paths.filter((one) => one === null).length;
  if (missing > 0) notes.push(noteOf("noChatVersion", { n: missing }));
  const first = paths.findIndex((one) => one !== null);
  const firstPath = paths[first];
  const firstCookie = cookies[first];
  if (firstPath === undefined || firstPath === null || !firstCookie) {
    throw new Error(`${key}: nobody to ask with`);
  }

  // One person alone, as the burst is read against: its first, a worker
  // (burstPeople's order); one ask not counted, then the samples, one
  // after another.
  await quiet();
  await ask(firstPath, firstCookie);
  const alone: number[] = [];
  for (let i = 0; i < ALONE_SAMPLES; i += 1) {
    const answer = await ask(firstPath, firstCookie);
    findings.push(
      ...burstFindings(spec.path, [
        { ...answer, person: first, at: 0, lateMs: 0 },
      ]),
    );
    alone.push(Math.round(answer.ms));
  }
  const aloneMs = Math.round(median(alone));

  // The burst, the database watched every second beside it.
  const watch = localDatabase(process.env);
  const seconds: Activity[] = [];
  let watching = true;
  try {
    await quiet();
    const before = await counterState();
    const beganWall = Date.now();
    const began = performance.now();
    const watcher = (async () => {
      while (watching) {
        seconds.push(await activityNow(watch));
        await sleep(1_000);
      }
    })();
    const sends = sendsOf(spec, people.length).filter(
      (send) => paths[send.person] !== null,
    );
    let answers: Answer[];
    try {
      answers = await Promise.all(
        sends.map(async (send) => {
          const wait = began + send.at - performance.now();
          if (wait > 0) await sleep(wait);
          const lateMs = Math.max(0, performance.now() - (began + send.at));
          const path = paths[send.person] ?? spec.path;
          const answer = await ask(path, cookies[send.person] ?? "");
          return { ...answer, person: send.person, at: send.at, lateMs };
        }),
      );
    } finally {
      watching = false;
      await watcher;
    }
    const wallMs = Math.round(performance.now() - began);
    const calls = await callsSince(before.lastId, beganWall);
    findings.push(
      ...counterFindings(calls),
      ...burstFindings(spec.path, answers),
    );
    const summary = summaryOf(answers);
    const activity = activityOf(seconds);
    if (summary.lateMs > 1_000) {
      notes.push(noteOf("late", { ms: summary.lateMs }));
    }
    if (activity.peakHidden > 0) {
      notes.push(noteOf("hidden", { n: activity.peakHidden }));
    }
    const heads = answers.flatMap((answer) =>
      answer.headMs === null ? [] : [answer.headMs],
    );
    const write: WriteResult = {
      kind: "write",
      write: key,
      detail: spec.path,
      ms: wallMs,
      actionMs: null,
      done: true,
      measure: writeMeasure({
        requests: calls.count,
        samplesMs: summary.samples,
        counts: {
          sent: answers.length,
          errors: summary.errors,
          peopleAtOnce: people.length - missing,
          peakConnections: activity.peakConnections,
          peakActive: activity.peakActive,
          peakWaiting: activity.peakWaiting,
          peakLocks: activity.peakLocks,
          medianActive: activity.medianActive,
        },
        // How late the latest request went is the `late` note's, past 1 s.
        apartMs: {
          alone: aloneMs,
          head: Math.round(p90(heads)),
        },
        notes,
      }),
    };
    await record(testInfo, write);
    const check: CheckResult = {
      kind: "check",
      check: `${key}Answered`,
      ok: burstPasses.answered({
        sent: answers.length,
        errors: summary.errors,
      }),
      detail: `${answers.length} sent, ${summary.errors} not answered as they should be: ${JSON.stringify(summary.kinds)}`,
    };
    await record(testInfo, check);
    expect(check.ok, check.detail).toBe(true);
  } finally {
    await watch.end();
    keepFindings(findingsTo(testInfo, run.run), findings);
  }
}

test("50 workers open the week within 10 s, as after a publish", async ({
  run,
}, testInfo) => {
  begin("burstSchedule");
  await burst("burstSchedule", run, testInfo);
});

test("50 people in the chat poll every 4 s for 2 minutes", async ({
  run,
}, testInfo) => {
  begin("burstChat");
  await burst("burstChat", run, testInfo);
});

test("100 people open Today within 30 s at a shift change", async ({
  run,
}, testInfo) => {
  begin("burstToday");
  await burst("burstToday", run, testInfo);
});
