import { median, p90 } from "./collect";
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
 * The bursts in their order, each with its people, its path, when its
 * requests go and its estimate at 300 (a first guess before any run): 50
 * workers open the week after a publish, within 10 s; 50 people in the
 * chat poll every 4 s for 2 minutes (12.5 a second, the review's figure);
 * 100 people open Today within 30 s at a shift change.
 */
export const BURSTS = [
  {
    key: "burstSchedule",
    path: "/schedule",
    people: 50,
    send: { within: 10_000 },
    ms: 60_000,
  },
  {
    key: "burstChat",
    path: "/chat-sync",
    people: 50,
    send: { every: 4_000, for: 120_000 },
    ms: 170_000,
  },
  {
    key: "burstToday",
    path: "/home",
    people: 100,
    send: { within: 30_000 },
    ms: 120_000,
  },
] as const;

export type BurstKey = (typeof BURSTS)[number]["key"];

/** The most people a burst takes: they are signed in once, at the project's start. */
export const BURST_PEOPLE = Math.max(...BURSTS.map((burst) => burst.people));

/** The project's sign-ins, five at a time, before its first burst. */
export const BURSTS_PROJECT_MS = 60_000;

/** The bursts' project at 300. */
export function burstsEstimateMs(): number {
  return BURSTS.reduce((sum, burst) => sum + burst.ms, BURSTS_PROJECT_MS);
}

/** One burst's estimate. */
export function burstEstimateMs(key: BurstKey): number {
  return BURSTS.find((burst) => burst.key === key)?.ms ?? 0;
}

/** A worker who holds no shift lead's role: whom the week's and the chat's 50 are, and the one person alone. */
export const plainWorker = (person: Person) =>
  person.role === "worker" && !person.lead;

/**
 * Who the bursts sign in, once for all three: the shape's punchers first
 * (people with no shift today, 100 at 300), then the rest of the staff
 * but the owner, up to `wanted`; in each, the plain workers first, then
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
 * Each of `people` asking every `every` ms for `forMs`, their first asks
 * spread over the first `every`, as people who opened the chat at
 * different moments: 50 every 4 s is 12.5 a second.
 */
export function polls(people: number, every: number, forMs: number): Send[] {
  const out: Send[] = [];
  for (let person = 0; person < people; person += 1) {
    const first = Math.round((person * every) / Math.max(people, 1));
    for (let at = first; at < forMs; at += every) out.push({ person, at });
  }
  return out.sort((a, b) => a.at - b.at || a.person - b.person);
}

/** A burst's sends, by its kind. */
export function sendsOf(
  burst: (typeof BURSTS)[number],
  people: number,
): Send[] {
  return "within" in burst.send
    ? spread(people, burst.send.within)
    : polls(people, burst.send.every, burst.send.for);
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
  /** A request that never got an answer: its first line. */
  error: string | null;
};

export type AnswerKind =
  | "ok"
  | "signedOut"
  | "redirect"
  | "client"
  | "server"
  | "failed";

/** What an answer was: answered (the page, or 204 for a sync with nothing new), sent to the door, sent elsewhere, refused, failed. */
export function answerKind(
  answer: Pick<Answer, "status" | "location" | "error">,
): AnswerKind {
  if (answer.error !== null || answer.status === null) return "failed";
  if (answer.status >= 500) return "server";
  if (answer.status >= 400) return "client";
  if (answer.status >= 300) {
    return /^\/(sign-in|enter)(\/|$|\?)/.test(answer.location ?? "")
      ? "signedOut"
      : "redirect";
  }
  return "ok";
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

/** What fails the run in a burst's answers (never-send's "loads"): a 5xx, a sign-out, a request that never got an answer. */
export function burstFindings(
  path: string,
  answers: readonly Answer[],
): string[] {
  const count = (kind: AnswerKind) =>
    answers.filter((answer) => answerKind(answer) === kind).length;
  const out: string[] = [];
  const server = count("server");
  if (server > 0) out.push(`${server} answers of 500 or more from ${path}`);
  const out_ = count("signedOut");
  if (out_ > 0) out.push(`${out_} sent to sign in again from ${path}`);
  const failed = count("failed");
  if (failed > 0) out.push(`${failed} requests to ${path} got no answer`);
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
