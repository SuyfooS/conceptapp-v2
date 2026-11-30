import { chatSyncHref } from "@domain/chat-sync";
import {
  type Activity,
  AFTER_CUT_MS,
  ALONE_MS,
  ALONE_SAMPLES,
  type Answer,
  activityOf,
  answerKind,
  answerOf,
  BURST_ANSWER_MS,
  BURSTS,
  type BurstDone,
  type BurstKey,
  burstApartMs,
  burstCheck,
  burstPeople,
  burstStart,
  DRAIN_MS,
  failureOf,
  findingsOfBurst,
  firstPollAt,
  nextPollAt,
  type Opening,
  openingsOf,
  signInsFor,
  spread,
  summaryOf,
} from "./bursts";
import {
  callsSince,
  counterFindings,
  counterState,
  keepFindings,
  pageMayReach,
  quiet,
} from "./collect";
import { PHONE } from "./devices";
import { loadsOutOfTimeLine, loadsSignInWaitLine } from "./reporter";
import type { CheckResult, WriteNote, WriteResult } from "./result";
import type { RunFile } from "./run";
import { APP_URL, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { type Person, shape } from "./scale/shape";
import { loadsDeadline } from "./screens";
import { cookieHeader, type SessionState, signInsWaitNowMs } from "./session";
import { findingsTo, record, signInAll, test } from "./test";
import { noteOf, writeMeasure } from "./writes";

/**
 * Part 3b: the loads at once (docs/measure.md, "בבת אחת"; the plan's
 * 2.3), in the `bursts` project of part 3b's job, after the database's
 * reads and before the clock's punches, which change what Today shows.
 * Plain HTTP from Node with each person's own session cookies, no
 * browser, to the app on this machine only: 50 workers open the week
 * within 10 s, 50 people ask the team group's sync 4 s after each answer
 * for 2 minutes, as its screen does, 100 open Today within 30 s. Each
 * against the same request by one person alone, with pg_stat_activity read
 * every second beside it. Nothing is written: these are the screens' own
 * reads, and the chat's polls write nothing. A screen's answer is judged
 * by what its HTML holds (`pageHeld`), since it answers 200 before it
 * renders. Every request waits `BURST_ANSWER_MS` for its answer at most,
 * so a burst ends inside its test's timeout whatever the server does
 * (`burstWorstMs`). Every answer of 500 or more or screen that failed
 * after its 200, sign-out or request with no answer, every refresh or 5xx
 * of Supabase in a burst's window, and a burst whose check failed, is a
 * finding (`findingsOfBurst`), which never-send's "loads" fails on; no
 * burst fails its own test, so none restarts the worker and signs the 100
 * in again.
 */

test.describe.configure({ mode: "default" });

/** Who the bursts take, in their order (`burstPeople`). */
let everyone: Person[] = [];

/** The sessions of the first of `everyone`, signed in at the first burst that needs them (`signInsFor`), kept for the rest. */
const sessions: SessionState[] = [];

test.beforeAll(async ({ run }) => {
  // The shape alone, no sign-in: those wait in their burst, counted.
  test.setTimeout(2 * 60_000);
  const env = readRunEnv(process.env);
  const s = shape({
    people: env.MEASURE_PEOPLE,
    depth: "history",
    months: run.months,
    anchor: new Date(run.anchor),
  });
  everyone = burstPeople(s);
});

/**
 * A burst's start (`burstStart`): its sign-ins' wait under the auth
 * server's limit read first, so a burst it would push past the bursts'
 * share is left out with that reason rather than waiting into it; else
 * timed out at the wait, the sign-ins and its worst, and those it and the
 * bursts after it take signed in.
 */
async function begin(key: BurstKey, run: RunFile): Promise<void> {
  const env = readRunEnv(process.env);
  const signIns = signInsFor(key, sessions.length, everyone.length);
  const waitMs = signInsWaitNowMs(signIns);
  const start = burstStart(key, {
    now: Date.now(),
    deadline: loadsDeadline("bursts", env),
    signIns,
    waitMs,
  });
  if (start.skip !== null) {
    test.skip(
      true,
      start.skip === "signIns"
        ? loadsSignInWaitLine(key, waitMs)
        : loadsOutOfTimeLine(key),
    );
    return;
  }
  test.setTimeout(start.timeoutMs);
  if (signIns > 0) {
    const more = everyone.slice(sessions.length, sessions.length + signIns);
    sessions.push(...(await signInAll(run, more)));
  }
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
 * Stopped at `BURST_ANSWER_MS`, its body too, as an answer that never
 * came, told apart from a request that failed (`failureOf`). Never a
 * cookie in what it gives back.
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
      signal: AbortSignal.timeout(BURST_ANSWER_MS),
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
      timedOut: false,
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
      ...failureOf(error),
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
 * team group's own poll as its screen asks it while it moves
 * (`conversationPollUrl`: the list's version, the newest message's cursor
 * and how many are just before it), read first with one sync that asked
 * for the group with no cursor (not measured), as the screen holds the
 * newest page once it opened. All of those within `OPENINGS_MS`
 * (`openingsOf`): who has none by then has no path, and fails the check.
 */
async function pathsOf(
  key: BurstKey,
  path: string,
  people: readonly SessionState[],
  team: string,
): Promise<Opening[]> {
  if (key !== "burstChat") return people.map(() => ({ path, why: null }));
  const opening = new URL(
    chatSyncHref({
      version: null,
      conversation: team,
      after: null,
      held: null,
    }),
    APP_URL,
  ).toString();
  return await openingsOf(
    people.length,
    team,
    async (person, left) => {
      const state = people[person];
      if (!state) return null;
      const response = await fetch(opening, {
        redirect: "manual",
        // The body too: a stopped body is no path.
        signal: AbortSignal.timeout(left),
        headers: {
          cookie: cookieHeader(state),
          "sec-fetch-site": "same-origin",
          origin: APP_URL,
        },
      });
      return { status: response.status, body: await response.text() };
    },
    () => performance.now(),
  );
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

    // What the burst before it left on the server first: its requests
    // stopped here go on there. Before the chat's openings too, which it
    // would slow. Past DRAIN_MS this one goes all the same, and says so.
    if (!(await quiet(500, DRAIN_MS))) notes.push(noteOf("notQuiet"));

    const openings = await pathsOf(
      key,
      spec.path,
      people,
      run.targets.teamConversation,
    );
    const paths = openings.map((one) => one.path);
    const noVersion = openings.filter((one) => one.why === "noVersion").length;
    const unopened = openings.filter((one) => one.why === "unopened").length;
    if (noVersion > 0) notes.push(noteOf("noChatVersion", { n: noVersion }));
    const missing = noVersion + unopened;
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
        detail: `nobody to ask with: ${missing} of ${people.length} had no path, ${unopened} of them could not open the team group`,
      };
      done = { answers: [], counter: [], check };
      await record(testInfo, check);
      return;
    }

    // One person alone, as the burst is read against: its first, a worker
    // (burstPeople's order); one ask not counted, then the samples, one
    // after another, none but the first begun past ALONE_MS, the median of
    // those answered as they should be.
    const aloneUntil = performance.now() + ALONE_MS;
    await ask(firstPath, firstCookie, spec.screen);
    for (
      let i = 0;
      i < ALONE_SAMPLES && (i === 0 || performance.now() < aloneUntil);
      i += 1
    ) {
      const answer = await ask(firstPath, firstCookie, spec.screen);
      alone.push({ ...answer, person: first, at: 0, lateMs: 0 });
    }
    const aloneSummary = summaryOf(alone);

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
      // One request of the person's at its time, how late it went beside
      // it: only of someone with a path, never the bare one in its place.
      const askAt = async (
        person: number,
        at: number,
        path: string,
      ): Promise<Answer> => {
        const wait = began + at - performance.now();
        if (wait > 0) await sleep(wait);
        const lateMs = Math.max(0, performance.now() - (began + at));
        const answer = await ask(path, cookies[person] ?? "", spec.screen);
        return { ...answer, person, at, lateMs };
      };
      let answers: Answer[];
      try {
        if ("within" in spec.send) {
          // Each opens the screen once, at their moment.
          const sends = spread(people.length, spec.send.within).flatMap(
            (send) => {
              const path = paths[send.person];
              return path ? [{ ...send, path }] : [];
            },
          );
          answers = await Promise.all(
            sends.map((send) => askAt(send.person, send.at, send.path)),
          );
        } else {
          // Each polls as the group's screen does: the next ask only after
          // the answer, 4 s later, longer after one that wasn't an answer.
          const { every, for: forMs } = spec.send;
          const polled = await Promise.all(
            paths.map(async (path, person) => {
              const mine: Answer[] = [];
              if (path === null) return mine;
              let failures = 0;
              let at: number | null = firstPollAt(person, people.length, every);
              while (at !== null) {
                const answer = await askAt(person, at, path);
                mine.push(answer);
                failures = answerKind(answer) === "ok" ? 0 : failures + 1;
                at = nextPollAt(performance.now() - began, failures, forMs);
              }
              return mine;
            }),
          );
          answers = polled
            .flat()
            .sort((a, b) => a.at - b.at || a.person - b.person);
          if (answers.some((answer) => answerKind(answer) !== "ok")) {
            notes.push(noteOf("backedOff", { sent: answers.length }));
          }
        }
        // Kept at once, so what throws after them (the watcher, the
        // counter) loses none of the answers' findings.
        done = { answers, counter: [], check: null };
      } finally {
        watching = false;
        await watcher;
      }
      const wallMs = Math.round(performance.now() - began);
      const summary = summaryOf(answers);
      // What its requests stopped or failed here left running there: their
      // Supabase calls end after them, waited for a little longer. Those
      // still running when the burst's are read are counted in no burst's
      // window, and said.
      if ((summary.kinds.timedOut ?? 0) + (summary.kinds.failed ?? 0) > 0) {
        await quiet(500, AFTER_CUT_MS);
      }
      const calls = await callsSince(before.lastId, beganWall);
      const running = (await counterState()).inFlight;
      if (running > 0) notes.push(noteOf("stillRunning", { n: running }));
      done.counter = counterFindings(calls);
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
          apartMs: burstApartMs(aloneSummary.samples, heads),
          notes,
        }),
      };
      await record(testInfo, write);
      // The person alone's answers too, and who could not open the group.
      const check = burstCheck(key, {
        answers,
        alone,
        people: people.length,
        unopened,
      });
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
  await begin("burstSchedule", run);
  await burst("burstSchedule", run, testInfo);
});

test("50 people in the chat ask 4 s after each answer for 2 minutes", async ({
  run,
}, testInfo) => {
  await begin("burstChat", run);
  await burst("burstChat", run, testInfo);
});

test("100 people open Today within 30 s at a shift change", async ({
  run,
}, testInfo) => {
  await begin("burstToday", run);
  await burst("burstToday", run, testInfo);
});
