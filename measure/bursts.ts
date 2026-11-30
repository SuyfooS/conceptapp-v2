import { parseChatCursor } from "@domain/chat";
import {
  chatSyncHref,
  heldInWindow,
  nextSyncDelay,
  SYNC_IDLE_MS,
} from "@domain/chat-sync";
import { z } from "zod";
import { median, p90 } from "./collect";
import type { CheckResult } from "./result";
import type { Person, Shape } from "./scale/shape";

/**
 * Part 3b's loads at once (docs/measure.md, "בבת אחת"; the plan's 2.3):
 * every other number of the run is one person at a time, and a business of
 * a few hundred has peaks. Each burst is plain HTTP with the people's own
 * session cookies, no browser, so the runner's CPU goes to the server:
 * when each request goes, what each answer says, and what the database
 * did each second. Pure, unit-tested in ./bursts.test.ts; the bursts
 * themselves are ./burst.measure.ts, in the `bursts` project of part 3b's
 * job, after the database's reads and before the clock's punches. Nothing
 * here imports ./screens.ts, which reads the bursts' time for the budget.
 */

/**
 * The bursts in their order, each with its people, its path, whether it
 * is a screen (its answers judged by what their HTML holds, `pageHeld`;
 * the chat's sync by its status), when its requests go and its estimate
 * at 300 (a first guess before any run): 50 workers open the week after a
 * publish, within 10 s; 50 people in the team group poll its sync 4 s
 * after each answer for 2 minutes, as its screen does (`nextPollAt`: about
 * 12.5 a second while the answers are quick, the review's figure), the rate
 * of a conversation that is moving (`SYNC_BUSY_MS`; the list alone asks
 * every 30 s); 100 people open Today within 30 s, as at a shift change.
 */
export const BURSTS = [
  {
    key: "burstSchedule",
    path: "/schedule",
    screen: true,
    people: 50,
    send: { within: 10_000 },
    ms: 60_000,
  },
  {
    key: "burstChat",
    path: "/chat-sync",
    screen: false,
    people: 50,
    send: { every: 4_000, for: 120_000 },
    ms: 170_000,
  },
  {
    key: "burstToday",
    path: "/home",
    screen: true,
    people: 100,
    send: { within: 30_000 },
    ms: 120_000,
  },
] as const;

export type BurstKey = (typeof BURSTS)[number]["key"];

/** The most people a burst takes: in a run as planned all signed in at its first (`signInsFor`). */
export const BURST_PEOPLE = Math.max(...BURSTS.map((burst) => burst.people));

/** The bursts' sign-ins, five at a time, at the first burst that needs them (`signInsMs`). */
export const BURSTS_PROJECT_MS = 60_000;

/** The bursts' project at 300. */
export function burstsEstimateMs(): number {
  return BURSTS.reduce((sum, burst) => sum + burst.ms, BURSTS_PROJECT_MS);
}

/** One burst's estimate. */
export function burstEstimateMs(key: BurstKey): number {
  return BURSTS.find((burst) => burst.key === key)?.ms ?? 0;
}

// ------------------------------------------------------------- how long

/**
 * The longest a request of a burst waits for its answer, whatever the
 * server does: then it is stopped and counted as no answer, a finding. A
 * screen or a sync that takes this long at once is broken by any band, and
 * without it a server that falls behind keeps the burst as long as its
 * backlog (run 46335766666 at 300: the chat's burst past its 350 s, and
 * Today's after it, behind what the chat left on the server).
 */
export const BURST_ANSWER_MS = 30_000;

/**
 * The longest a burst waits, before its person alone, for the app to have
 * nothing in flight to Supabase: what the burst before it left on the
 * server, whose requests go on there after they were stopped here. Past it
 * the burst goes all the same, and its note says so (`notQuiet`).
 */
export const DRAIN_MS = 60_000;

/** The chat's openings together (not measured, five at a time, `openingsOf`): who has none by then doesn't ask, and the burst's check fails (`burstCheck`). */
export const OPENINGS_MS = 30_000;

/**
 * From the person alone's start, past which no sample of theirs but the
 * first begins: an app slow alone gives fewer samples, never one cut short.
 */
export const ALONE_MS = 15_000;

/** The person alone at the longest: the ask not counted and the first sample each to `BURST_ANSWER_MS`, or a later sample begun just before `ALONE_MS`. */
export const ALONE_WORST_MS = Math.max(
  2 * BURST_ANSWER_MS,
  ALONE_MS + BURST_ANSWER_MS,
);

/** The wait for quiet just before the sends, `quiet`'s own most (./collect.ts). */
export const SETTLE_MS = 15_000;

/** After the last answer: the database's last second, the counter quiet (`quiet`'s 15 s again) and read, the write and the check recorded. */
export const AFTER_MS = 20_000;

/**
 * After a burst with a request stopped or failed before any answer, the
 * longest it waits first for what those left running on the server, whose
 * Supabase calls end after their answer here: so they are counted in this
 * burst, and those still running when it is read are said (`stillRunning`),
 * being in no burst's window. As long as the chat's worst still fits.
 */
export const AFTER_CUT_MS = 15_000;

/** When a burst's last request goes, at the latest, from the burst's start. */
export function burstSpanMs(burst: (typeof BURSTS)[number]): number {
  if ("within" in burst.send) {
    return spread(burst.people, burst.send.within).at(-1)?.at ?? 0;
  }
  // An ask begins only before the polls' end (`nextPollAt`).
  return burst.send.for;
}

/**
 * The longest a burst takes once its people are signed in, whatever the
 * server does: the wait for the burst before it to drain, the chat's
 * openings, the person alone, the wait for quiet, its requests going and
 * the last one's answer stopped at `BURST_ANSWER_MS`, the wait for what
 * stopped requests left running, and what is kept after. In its test's
 * timeout (`burstStart`).
 */
export function burstWorstMs(key: BurstKey): number {
  const burst = BURSTS.find((one) => one.key === key);
  if (!burst) return 0;
  return (
    DRAIN_MS +
    (burst.screen ? 0 : OPENINGS_MS) +
    ALONE_WORST_MS +
    SETTLE_MS +
    burstSpanMs(burst) +
    BURST_ANSWER_MS +
    AFTER_CUT_MS +
    AFTER_MS
  );
}

/**
 * How many more people a burst signs in before it begins: those it and the
 * bursts after it take, of the `available` the shape has, less the
 * `signedIn` this worker holds already. So a run as planned signs all 100
 * at its first burst, as the clock's row after it expects (the same people,
 * under the same limit of 5 minutes), and a worker started again after a
 * test that failed signs in only who is left to take part.
 */
export function signInsFor(
  key: BurstKey,
  signedIn: number,
  available: number,
): number {
  const from = BURSTS.findIndex((burst) => burst.key === key);
  if (from < 0) return 0;
  const wanted = Math.min(
    available,
    Math.max(...BURSTS.slice(from).map((burst) => burst.people)),
  );
  return Math.max(0, wanted - signedIn);
}

/** The sign-ins' own time, five at a time, at the project's estimate (`BURSTS_PROJECT_MS` for the 100). */
export function signInsMs(n: number): number {
  return Math.ceil((Math.max(0, n) * BURSTS_PROJECT_MS) / BURST_PEOPLE);
}

/**
 * Whether a burst begins, and its test's timeout. Its sign-ins come first:
 * the wait for them under the auth server's limit (`waitMs`, ./session.ts's
 * `signInsWaitMs`) and their own time. Left out when those and its
 * estimate would end past the bursts' share (`deadline`, null for a spec
 * run on its own): for its sign-ins' wait when without it it would fit,
 * else for time. Else its timeout is the wait, the sign-ins and its worst
 * (`burstWorstMs`), so no burst runs into its timeout, and one started
 * inside its share ends past it by no more than its worst over its
 * estimate.
 */
export function burstStart(
  key: BurstKey,
  o: {
    now: number;
    deadline: number | null;
    signIns: number;
    waitMs: number;
  },
): { skip: "signIns" | "time" } | { skip: null; timeoutMs: number } {
  const signing = signInsMs(o.signIns);
  const estimate = burstEstimateMs(key);
  const past = (needMs: number) =>
    o.deadline !== null && o.now + needMs > o.deadline;
  if (past(o.waitMs + signing + estimate)) {
    return {
      skip: o.waitMs > 0 && !past(signing + estimate) ? "signIns" : "time",
    };
  }
  return { skip: null, timeoutMs: o.waitMs + signing + burstWorstMs(key) };
}

/** A worker who holds no shift lead's role: whom the week's and the chat's 50 are, and the one person alone. */
export const plainWorker = (person: Person) =>
  person.role === "worker" && !person.lead;

/**
 * Who the bursts take, in this order for all three: the shape's punchers
 * first (people with no shift today, 100 at 300), then the rest of the
 * staff but the owner, up to `wanted`; in each, the plain workers first, then
 * the managers and shift leads, by their number. So a burst's first
 * person, whose request alone it is read against, is a worker as most of
 * the burst is (a manager's Today reads the hours to confirm, about 600
 * at 300), and at 300 the week's and the chat's 50 are all workers.
 */
export function burstPeople(s: Shape, wanted = BURST_PEOPLE): Person[] {
  const punchers = new Set(s.scale.punchers);
  const staff = s.scale.people.filter(
    (person) => person.kind === "staff" && person.role !== "owner",
  );
  const workersFirst = (people: Person[]) => [
    ...people.filter(plainWorker).sort((a, b) => a.n - b.n),
    ...people.filter((p) => !plainWorker(p)).sort((a, b) => a.n - b.n),
  ];
  return [
    ...workersFirst(staff.filter((person) => punchers.has(person.id))),
    ...workersFirst(staff.filter((person) => !punchers.has(person.id))),
  ].slice(0, wanted);
}

/** Samples of the same request by one person alone, after one not counted: what a burst is read against. */
export const ALONE_SAMPLES = 3;

// ------------------------------------------------------------- when

/** One request of a burst: whose, and when it goes, in ms from the burst's start. */
export type Send = { person: number; at: number };

/** `people` requests spread evenly over `within` ms, the first at once. */
export function spread(people: number, within: number): Send[] {
  return Array.from({ length: people }, (_, person) => ({
    person,
    at: Math.round((person * within) / Math.max(people, 1)),
  }));
}

/**
 * When a person of the chat's burst first asks: the first asks of `people`
 * spread over the first `every`, as people who opened the chat at
 * different moments.
 */
export function firstPollAt(
  person: number,
  people: number,
  every: number,
): number {
  return Math.round((person * every) / Math.max(people, 1));
}

/**
 * When a person of the chat's burst asks again, in ms from the burst's
 * start: as the group's screen does (app/(app)/chat/chat-provider.tsx),
 * never while their last ask is unanswered, and then after
 * `nextSyncDelay`'s wait for a conversation that is moving, 4 s (the
 * review's rate: 50 of them about 12.5 a second while the answers are
 * quick), doubled for each answer in a row that wasn't one (`failures`),
 * up to a minute. Null once that is the polls' end (`forMs`) or past it,
 * so the last ask begins before it. Asking at fixed times whatever the
 * answers did (run 46335766666) kept on sending to a server that had
 * fallen behind, as no phone does, and the backlog outlived the burst.
 */
export function nextPollAt(
  answeredAt: number,
  failures: number,
  forMs: number,
): number | null {
  const wait =
    nextSyncDelay({
      visible: true,
      screen: "conversation",
      idleMs: 0,
      failures,
    }) ?? SYNC_IDLE_MS;
  const at = Math.round(answeredAt + wait);
  return at < forMs ? at : null;
}

// ------------------------------------------------------------- answers

/** One answer of a burst: when it went (and how late on its time), its server time, its first byte, its status. */
export type Answer = {
  person: number;
  at: number;
  /** How late it went after its time, ms: the runner's own lag. */
  lateMs: number;
  /** From sending to the answer's last byte, on loopback the server's own finish. */
  ms: number;
  /** From sending to the answer's head. */
  headMs: number | null;
  status: number | null;
  bytes: number;
  /** The path a redirect went to, when it was one. */
  location: string | null;
  /** A request that never got an answer: its first line (`failureOf`). */
  error: string | null;
  /** Whether that was its stop at `BURST_ANSWER_MS`, its head or its body, and not a request that failed. */
  timedOut: boolean;
  /** What a screen's answer of 2xx held (`pageHeld`); null for the chat's sync, or an answer that wasn't 2xx. */
  held: Held | null;
};

/**
 * Why a request of a burst got no answer, from what its fetch threw: its
 * first line, and its cause's (undici's "fetch failed" says why only
 * there: "connect ECONNREFUSED…", "other side closed"), and whether it was
 * the stop at `BURST_ANSWER_MS` (AbortSignal.timeout's TimeoutError, before
 * the head or in the body). So a server that died under the load reads as
 * one that failed, never as one that was slow.
 */
export function failureOf(thrown: unknown): Pick<Answer, "error" | "timedOut"> {
  const line = (one: unknown) =>
    (one instanceof Error ? one.message : String(one)).split("\n")[0] ?? "";
  const cause = thrown instanceof Error ? thrown.cause : undefined;
  return {
    error:
      cause === undefined || cause === null
        ? line(thrown)
        : `${line(thrown)}: ${line(cause)}`,
    timedOut: thrown instanceof Error && thrown.name === "TimeoutError",
  };
}

/**
 * What a screen's answer of 2xx held. With Cache Components
 * (next.config.ts) the app sends the frame's shell, and the 200 with it,
 * before anyone is read, so a redirect, an error or notFound() after that
 * comes in the HTML that streams after it, never in the status. The
 * screen, only when its own title is in it (`header h1`, what `CONTENT`
 * waits for in a browser: in the app's frame only a page's PageHeader
 * draws an h1 in a header, the skeletons' h1 being in none); a redirect
 * Next streamed as a refresh (`__next-page-redirect`) or as a boundary's
 * digest (NEXT_REDIRECT), its path in `location`; notFound() and its kin
 * (NEXT_HTTP_ERROR_FALLBACK); any other boundary the server gave up on
 * for the browser to draw again (React's `<template data-dgst>` or
 * `$RX(…)`), an error; and none of these, empty. A boundary left to the
 * browser by design (BAILOUT_TO_CLIENT_SIDE_RENDERING) is none of them.
 */
export type Held = "screen" | "redirect" | "notFound" | "error" | "empty";

const STREAMED_REFRESH = /<meta\b[^>]*\bid="__next-page-redirect"[^>]*>/;
const REFRESH_URL = /\bcontent="\d+;url=([^"]*)"/;
const TEMPLATE_DIGEST = /<template\b[^>]*?\sdata-dgst="([^"]*)"/g;
const CLIENT_RENDER = /\$RX\("[^"]*"(?:,("(?:[^"\\]|\\.)*"|null))?/g;
const SCREEN_TITLE = /<header\b[^>]*>(?:(?!<\/header>)[\s\S])*?<h1\b/;
const BY_DESIGN = "BAILOUT_TO_CLIENT_SIDE_RENDERING";

/** An attribute's value as React escaped it, read back. */
const unescaped = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** A redirect's target as a path, as `Answer.location` holds it. */
const pathOf = (url: string): string | null => {
  try {
    return new URL(url, "http://app.invalid").pathname;
  } catch {
    return null;
  }
};

/** Every digest of a boundary the server left to the browser: in a template, or in an instruction (a JSON string, or none). */
function digestsOf(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(TEMPLATE_DIGEST)) {
    out.push(unescaped(match[1] ?? ""));
  }
  for (const match of html.matchAll(CLIENT_RENDER)) {
    const text = match[1];
    let digest = "";
    try {
      digest = text && text !== "null" ? String(JSON.parse(text)) : "";
    } catch {
      digest = text ?? "";
    }
    out.push(digest);
  }
  return out;
}

/** What a screen's HTML held (`Held`), and where a redirect in it went. */
export function pageHeld(html: string): {
  held: Held;
  location: string | null;
} {
  const refresh = STREAMED_REFRESH.exec(html)?.[0];
  const url = refresh ? REFRESH_URL.exec(refresh)?.[1] : undefined;
  if (url !== undefined) {
    return { held: "redirect", location: pathOf(unescaped(url)) };
  }
  const digests = digestsOf(html).filter((digest) => digest !== BY_DESIGN);
  const redirect = digests.find((digest) =>
    digest.startsWith("NEXT_REDIRECT;"),
  );
  if (redirect !== undefined) {
    // As Next reads it: NEXT_REDIRECT;<type>;<url>;<status>;
    const target = redirect.split(";").slice(2, -2).join(";");
    return { held: "redirect", location: pathOf(target) };
  }
  if (
    digests.some((digest) => !digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;"))
  ) {
    return { held: "error", location: null };
  }
  if (digests.length > 0) return { held: "notFound", location: null };
  return { held: SCREEN_TITLE.test(html) ? "screen" : "empty", location: null };
}

/**
 * An answer's status, where it sent the person and what it held, from what
 * came back (burst.measure.ts's `ask`): a 3xx by its Location header, as a
 * path; a screen's 2xx by its HTML (`pageHeld`), a redirect streamed after
 * the 200 by where it went; the chat's sync, no screen, by its status.
 */
export function answerOf(got: {
  status: number;
  location: string | null;
  body: string;
  screen: boolean;
}): Pick<Answer, "status" | "location" | "held"> {
  const page =
    got.screen && got.status >= 200 && got.status < 300
      ? pageHeld(got.body)
      : null;
  return {
    status: got.status,
    location: got.location ? pathOf(got.location) : (page?.location ?? null),
    held: page?.held ?? null,
  };
}

export type AnswerKind =
  | "ok"
  | "signedOut"
  | "redirect"
  | "notFound"
  | "pageError"
  | "noScreen"
  | "client"
  | "server"
  | "timedOut"
  | "failed";

/**
 * What an answer was: answered (the screen, or the sync's answer, 204 when
 * nothing is new), sent to the door, sent elsewhere, the not-found screen,
 * a screen that failed after its 200, a 2xx with no screen in it, refused,
 * a 5xx, none within `BURST_ANSWER_MS`, failed before any. A redirect goes
 * to the door by its path, a 3xx's or the one streamed after a 200.
 */
export function answerKind(
  answer: Pick<Answer, "status" | "location" | "error" | "timedOut" | "held">,
): AnswerKind {
  if (answer.error !== null || answer.status === null) {
    return answer.timedOut ? "timedOut" : "failed";
  }
  if (answer.status >= 500) return "server";
  if (answer.status >= 400) return "client";
  const toDoor = /^\/(sign-in|enter)(\/|$|\?)/.test(answer.location ?? "");
  if (answer.status >= 300) return toDoor ? "signedOut" : "redirect";
  switch (answer.held ?? "screen") {
    case "screen":
      return "ok";
    case "redirect":
      return toDoor ? "signedOut" : "redirect";
    case "notFound":
      return "notFound";
    case "error":
      return "pageError";
    case "empty":
      return "noScreen";
  }
}

/** A burst's answers summed: the server times of those answered, how many were not, by kind, and the latest send. */
export function summaryOf(answers: readonly Answer[]): {
  samples: number[];
  errors: number;
  kinds: Partial<Record<AnswerKind, number>>;
  lateMs: number;
} {
  const kinds: Partial<Record<AnswerKind, number>> = {};
  const samples: number[] = [];
  for (const answer of answers) {
    const kind = answerKind(answer);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    if (kind === "ok") samples.push(Math.round(answer.ms));
  }
  return {
    samples,
    errors: answers.length - samples.length,
    kinds,
    lateMs: Math.round(Math.max(0, ...answers.map((a) => a.lateMs))),
  };
}

/**
 * What fails the run in a burst's answers (never-send's "loads"): a 5xx, a
 * screen that failed after its 200 (what a 500 is with Cache Components),
 * a sign-out, a request stopped with no answer at `BURST_ANSWER_MS`, and
 * one that failed before any, with why (`failureOf`: a server that died
 * under the load is no slow one).
 */
export function burstFindings(
  path: string,
  answers: readonly Answer[],
): string[] {
  const of = (kind: AnswerKind) =>
    answers.filter((answer) => answerKind(answer) === kind);
  const count = (kind: AnswerKind) => of(kind).length;
  const out: string[] = [];
  const server = count("server");
  if (server > 0) out.push(`${server} answers of 500 or more from ${path}`);
  const broke = count("pageError");
  if (broke > 0) {
    out.push(`${broke} answers from ${path} whose screen failed after its 200`);
  }
  const out_ = count("signedOut");
  if (out_ > 0) out.push(`${out_} sent to sign in again from ${path}`);
  const timedOut = count("timedOut");
  if (timedOut > 0) {
    out.push(
      `${timedOut} requests to ${path} got no answer within ${BURST_ANSWER_MS / 1_000} s`,
    );
  }
  const failed = of("failed");
  if (failed.length > 0) {
    const why = [...new Set(failed.map((answer) => answer.error ?? ""))];
    out.push(
      `${failed.length} requests to ${path} failed with no answer: ${why.slice(0, 3).join("; ")}`,
    );
  }
  return out;
}

/**
 * A burst's times over every request sent (`sent`), as the page reads its
 * 90th percentile, in its first line and its bands (./reporter.ts): the
 * server times of those answered as they should be (`summaryOf`), and each
 * of the rest as `BURST_ANSWER_MS`, the least it would have taken (a
 * request stopped waited that long; a 5xx, a sign-out or a failure was no
 * answer at all). So the slowest, stopped, never leave a burst's p90
 * faster than it was; fewer than 9 in 10 answered (`fewAnswered`), it is
 * 30 s at least.
 */
export function sentTimes(samples: readonly number[], sent: number): number[] {
  return [
    ...samples,
    ...Array.from(
      { length: Math.max(0, sent - samples.length) },
      () => BURST_ANSWER_MS,
    ),
  ];
}

/** Whether fewer than 9 in 10 of `sent` were answered as they should be: a burst's p90 (`sentTimes`) lands on one that wasn't. */
export function fewAnswered(samples: readonly number[], sent: number): boolean {
  return Math.ceil(0.9 * Math.max(sent, samples.length)) > samples.length;
}

/**
 * A burst's times apart (`apartMs`): the person alone's median of those
 * answered as they should be, and the p90 to the head of the burst's
 * answers that had one; each left out when there was none, never a 0 the
 * page would read as a time.
 */
export function burstApartMs(
  aloneSamples: readonly number[],
  heads: readonly number[],
): Record<string, number> {
  return {
    ...(aloneSamples.length > 0
      ? { alone: Math.round(median(aloneSamples)) }
      : {}),
    ...(heads.length > 0 ? { head: Math.round(p90(heads)) } : {}),
  };
}

/** What a burst had once its requests were answered: the answers, the counter's findings in its window, and its check once made. */
export type BurstDone = {
  answers: readonly Answer[];
  counter: readonly string[];
  check: Pick<CheckResult, "check" | "ok" | "detail"> | null;
};

/**
 * Every finding of one burst, which never-send's "loads" fails the run on:
 * the person alone's answers and the burst's (`burstFindings`), the
 * counter's refreshes and 5xx in its window, and its check when it failed.
 * A failed check is a finding, not a test that fails: Playwright gives the
 * test after a failed one a new worker, whose beforeAll would sign the 100
 * in again under the sign-in limit and could leave the bursts after it out
 * of time. `done` is null when the burst stopped before its answers: the
 * person alone's are kept all the same.
 */
export function findingsOfBurst(
  path: string,
  alone: readonly Answer[],
  done: BurstDone | null,
): string[] {
  return [
    ...burstFindings(path, alone),
    ...(done?.counter ?? []),
    ...(done ? burstFindings(path, done.answers) : []),
    ...(done?.check && !done.check.ok
      ? [`${done.check.check}: ${done.check.detail}`]
      : []),
  ];
}

/**
 * A burst's check (`<key>Answered`): every request answered as it should
 * be, the person alone's too (a time alone that wasn't the screen is no
 * time to read the burst against), and in the chat everyone's opening of
 * the team group within `OPENINGS_MS` (`unopened`, `openingsOf`): who
 * could not open it asked nothing, and a lighter burst than planned is no
 * pass. Failed, it is a finding (`findingsOfBurst`).
 */
export function burstCheck(
  key: BurstKey,
  o: {
    answers: readonly Answer[];
    alone: readonly Answer[];
    people: number;
    unopened: number;
  },
): CheckResult {
  const summary = summaryOf(o.answers);
  const alone = summaryOf(o.alone);
  const unopened =
    o.unopened > 0
      ? `; ${o.unopened} of ${o.people} could not open the team group within ${OPENINGS_MS / 1_000} s`
      : "";
  return {
    kind: "check",
    check: `${key}Answered`,
    ok: burstPasses.answered({
      sent: o.answers.length,
      errors: summary.errors + alone.errors + o.unopened,
    }),
    detail: `${o.answers.length} sent, ${summary.errors} not answered as they should be: ${JSON.stringify(summary.kinds)}; one person alone: ${JSON.stringify(alone.kinds)}${unopened}`,
  };
}

// ------------------------------------------------------------- the chat

/** What a sync with a conversation asked answers, as read here: the list's version, the page of messages and its cursor. */
const OpenAnswer = z.object({
  inbox: z.object({ version: z.string() }).optional(),
  open: z
    .object({
      messages: z.array(z.object({ id: z.string(), createdAt: z.string() })),
      cursor: z.string().nullable(),
    })
    .optional(),
});

/**
 * The team group's poll as its screen sends it once it holds the newest
 * page (`chatSyncHref`, as app/(app)/chat/chat-provider.tsx asks it): the
 * list's version, the conversation, its newest message's cursor and how
 * many of the page are in the look before it (`heldInWindow`), from the
 * one sync that asked for the conversation with no cursor (not measured).
 * Null when that answer gave no version or no cursor. The marks (`m`,
 * `from`, `cv`) are left out: with the conversation's stamp unmoved the
 * route reads nothing more for them.
 */
export function conversationPollUrl(
  body: string,
  conversation: string,
): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const answer = OpenAnswer.safeParse(parsed);
  if (!answer.success) return null;
  const version = answer.data.inbox?.version;
  const open = answer.data.open;
  const after = parseChatCursor(open?.cursor ?? null);
  if (!version || !open || !after) return null;
  return chatSyncHref({
    version,
    conversation,
    after,
    held: heldInWindow(open.messages, after),
  });
}

/**
 * One person's opening of the team group (`openingsOf`): the poll they
 * send, or why they have none: an answer of 200 with no version or cursor
 * in it (the note `noChatVersion`), or no answer of 200 within
 * `OPENINGS_MS` (`unopened`, which fails the burst's check).
 */
export type Opening =
  | { path: string; why: null }
  | { path: null; why: "noVersion" | "unopened" };

/** The chat's openings go this many at a time. */
export const OPENINGS_AT_ONCE = 5;

/**
 * The chat's openings, not measured, `OPENINGS_AT_ONCE` at a time, all of
 * them within `OPENINGS_MS` of the first: for each person one sync of the
 * team group with no cursor (`open`, given what is left of the time as its
 * deadline, its status and body back, or null for none), as its screen
 * holds the newest page once it opened, and their poll from it
 * (`conversationPollUrl`). A batch begun with no time left is never sent
 * (AbortSignal.timeout throws on a wait below 0), and who is in it and
 * after it is `unopened`, as is anyone whose answer wasn't a 200 or never
 * came: so a server slow to open the group fails the burst's check
 * (`burstCheck`), never makes a smaller burst that passes. `now` is the
 * clock, in ms.
 */
export async function openingsOf(
  people: number,
  team: string,
  open: (
    person: number,
    leftMs: number,
  ) => Promise<{ status: number; body: string } | null>,
  now: () => number,
): Promise<Opening[]> {
  const unopened: Opening = { path: null, why: "unopened" };
  const until = now() + OPENINGS_MS;
  const out: Opening[] = [];
  for (let at = 0; at < people; at += OPENINGS_AT_ONCE) {
    const left = Math.round(until - now());
    if (left <= 0) {
      out.push(...Array.from({ length: people - at }, () => unopened));
      break;
    }
    const batch = Array.from(
      { length: Math.min(OPENINGS_AT_ONCE, people - at) },
      (_, i) => at + i,
    );
    out.push(
      ...(await Promise.all(
        batch.map(async (person): Promise<Opening> => {
          // A thrown one, its body cut short too, is no path: the burst goes on.
          let got: Awaited<ReturnType<typeof open>> = null;
          try {
            got = await open(person, left);
          } catch {
            got = null;
          }
          if (got?.status !== 200) return unopened;
          const path = conversationPollUrl(got.body, team);
          return path === null
            ? { path: null, why: "noVersion" }
            : { path, why: null };
        }),
      )),
    );
  }
  return out;
}

// ----------------------------------------------------- the database's second

/**
 * pg_stat_activity, once a second: the client connections, those running,
 * those running and waiting, those on a lock, and those whose state the
 * run's role may not see (then the others read low, and a note says so).
 */
export type Activity = {
  connections: number;
  active: number;
  waiting: number;
  locks: number;
  hidden: number;
};

/** The most of each in a burst's seconds, and the median of those running. */
export function activityOf(seconds: readonly Activity[]): {
  peakConnections: number;
  peakActive: number;
  peakWaiting: number;
  peakLocks: number;
  medianActive: number;
  peakHidden: number;
} {
  const peak = (key: keyof Activity) =>
    Math.max(0, ...seconds.map((second) => second[key]));
  return {
    peakConnections: peak("connections"),
    peakActive: peak("active"),
    peakWaiting: peak("waiting"),
    peakLocks: peak("locks"),
    medianActive: Math.round(median(seconds.map((second) => second.active))),
    peakHidden: peak("hidden"),
  };
}

/** A burst's 90th percentile over the same request alone: the band's number (fine to 2×, broken past 5×). */
export function overAlone(
  samples: readonly number[],
  aloneMs: number,
): number | null {
  if (samples.length === 0 || aloneMs <= 0) return null;
  return Math.round((p90(samples) / aloneMs) * 100) / 100;
}

/** Each check of the bursts as a pure verdict by its name. */
export const burstPasses = {
  /** Every request of a burst answered as it should be: nothing refused, sent elsewhere or lost. */
  answered: (seen: { sent: number; errors: number }) =>
    seen.sent > 0 && seen.errors === 0,
} as const;
