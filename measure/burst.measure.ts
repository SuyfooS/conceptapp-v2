import { chatSyncHref } from "@domain/chat-sync";
import {
  type Activity,
  ALONE_SAMPLES,
  type Answer,
  activityOf,
  answerOf,
  BURSTS,
  type BurstDone,
  type BurstKey,
  burstEstimateMs,
  burstPasses,
  burstPeople,
  conversationPollUrl,
  findingsOfBurst,
  sendsOf,
  summaryOf,
} from "./bursts";
import {
  callsSince,
  counterFindings,
  counterState,
  keepFindings,
  median,
  p90,
  pageMayReach,
  quiet,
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
import { findingsTo, record, signInAll, test } from "./test";
import { noteOf, WRITE_OVERRUN_MS, writeMeasure } from "./writes";

/**
 * Part 3b: the loads at once (docs/measure.md, "בבת אחת"; the plan's
 * 2.3), in the `bursts` project of part 3b's job, after the database's
 * reads and before the clock's punches, which change what Today shows.
 * Plain HTTP from Node with each person's own session cookies, no
 * browser, to the app on this machine only: 50 workers open the week
 * within 10 s, 50 people poll the team group's sync every 4 s for 2
 * minutes, 100 open Today within 30 s. Each against the same request by
 * one person alone, with pg_stat_activity read every second beside it.
 * Nothing is written: these are the screens' own reads, and the chat's
 * polls write nothing. A screen's answer is judged by what its HTML holds
 * (`pageHeld`), since it answers 200 before it renders. Every answer of
 * 500 or more or screen that failed after its 200, sign-out or request
 * with no answer, every refresh or 5xx of Supabase in a burst's window,
 * and a burst whose check failed, is a finding (`findingsOfBurst`), which
 * never-send's "loads" fails on; no burst fails its own test, so none
 * restarts the worker and signs the 100 in again.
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
 * where a redirect sent it, and for a screen's 2xx what its HTML held
 * (`answerOf`: a redirect streamed after the 200 says where it went).
 * Never a cookie in what it gives back.
 */
async function ask(
  path: string,
  cookie: string,
  screen: boolean,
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
    const ms = performance.now() - started;
    return {
      ms,
      headMs,
      bytes: body.byteLength,
      error: null,
      ...answerOf({
        status: response.status,
        location: response.headers.get("location"),
        body: new TextDecoder().decode(body),
        screen,
      }),
    };
  } catch (error) {
    return {
      ms: performance.now() - started,
      headMs: null,
      status: null,
      bytes: 0,
      location: null,
      error: firstLine(error),
      held: null,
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
 * team group's own poll as its screen asks it every 4 s while it moves
 * (`conversationPollUrl`: the list's version, the newest message's cursor
 * and how many are just before it), read first with one sync that asked
 * for the group with no cursor (not measured), as the screen holds the
 * newest page once it opened.
 */
async function pathsOf(
  key: BurstKey,
  path: string,
  people: readonly SessionState[],
  team: string,
): Promise<(string | null)[]> {
  if (key !== "burstChat") return people.map(() => path);
  const opening = new URL(
    chatSyncHref({
      version: null,
      conversation: team,
      after: null,
      held: null,
    }),
    APP_URL,
  ).toString();
  const out: (string | null)[] = [];
  for (let at = 0; at < people.length; at += 5) {
    const batch = await Promise.all(
      people.slice(at, at + 5).map(async (state) => {
        const cookie = cookieHeader(state);
        const response = await fetch(opening, {
          redirect: "manual",
          headers: {
            cookie,
            "sec-fetch-site": "same-origin",
            origin: APP_URL,
          },
        }).catch(() => null);
        // A body cut short is no path, as no answer is: the burst goes on.
        return response?.status === 200
          ? conversationPollUrl(await response.text().catch(() => ""), team)
          : null;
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
  // The person alone's answers, and the burst's once answered: every
  // finding of them is kept at the end, whatever stopped the burst.
  const alone: Answer[] = [];
  let done: BurstDone | null = null;
  try {
    const people = sessions.slice(0, spec.people);
    if (people.length < spec.people) {
      notes.push(noteOf("fewer", { n: people.length, wanted: spec.people }));
    }
    const cookies = people.map(cookieHeader);
    const paths = await pathsOf(
      key,
      spec.path,
      people,
      run.targets.teamConversation,
    );
    const missing = paths.filter((one) => one === null).length;
    if (missing > 0) notes.push(noteOf("noChatVersion", { n: missing }));
    const first = paths.findIndex((one) => one !== null);
    const firstPath = paths[first];
    const firstCookie = cookies[first];
    if (firstPath === undefined || firstPath === null || !firstCookie) {
      // A failed check, not a thrown test: the bursts after it keep the
      // worker and its sign-ins.
      const check: CheckResult = {
        kind: "check",
        check: `${key}Answered`,
        ok: false,
        detail: `nobody to ask with: ${missing} of ${people.length} had no path`,
      };
      done = { answers: [], counter: [], check };
      await record(testInfo, check);
      return;
    }

    // One person alone, as the burst is read against: its first, a worker
    // (burstPeople's order); one ask not counted, then the samples, one
    // after another, the median of those answered as they should be.
    await quiet();
    await ask(firstPath, firstCookie, spec.screen);
    for (let i = 0; i < ALONE_SAMPLES; i += 1) {
      const answer = await ask(firstPath, firstCookie, spec.screen);
      alone.push({ ...answer, person: first, at: 0, lateMs: 0 });
    }
    const aloneSummary = summaryOf(alone);
    const aloneMs = Math.round(median(aloneSummary.samples));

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
            const answer = await ask(
              path,
              cookies[send.person] ?? "",
              spec.screen,
            );
            return { ...answer, person: send.person, at: send.at, lateMs };
          }),
        );
        // Kept at once, so what throws after them (the watcher, the
        // counter) loses none of the answers' findings.
        done = { answers, counter: [], check: null };
      } finally {
        watching = false;
        await watcher;
      }
      const wallMs = Math.round(performance.now() - began);
      const calls = await callsSince(before.lastId, beganWall);
      done.counter = counterFindings(calls);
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
      // The person alone's answers too: a time alone that wasn't the screen
      // is no time to read the burst against.
      const check: CheckResult = {
        kind: "check",
        check: `${key}Answered`,
        ok: burstPasses.answered({
          sent: answers.length,
          errors: summary.errors + aloneSummary.errors,
        }),
        detail: `${answers.length} sent, ${summary.errors} not answered as they should be: ${JSON.stringify(summary.kinds)}; one person alone: ${JSON.stringify(aloneSummary.kinds)}`,
      };
      done.check = check;
      await record(testInfo, check);
    } finally {
      await watch.end();
    }
  } finally {
    keepFindings(
      findingsTo(testInfo, run.run),
      findingsOfBurst(spec.path, alone, done),
    );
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
