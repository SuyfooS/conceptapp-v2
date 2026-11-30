import { kindOf, median } from "./collect";
import type { Person, Shape } from "./scale/shape";
import type { CounterRecord } from "./supabase-counter";

/**
 * Part 3b's clock (docs/measure.md, "השעון"; the plan's 2.3 and 2.5): who
 * punches, how a punch's moments are read, the rush's calls as
 * packages/db/time-clock.ts makes them, and the queue at one gate by
 * arithmetic. Pure, unit-tested in ./clock.test.ts; the punches themselves
 * are ./clock.measure.ts, in the `clock` project of part 3b's job, after
 * the database's reads and the loads at once, since its punches are what
 * those would read. Nothing here imports ./screens.ts, which reads the
 * clock's time for the job's budget.
 */

/**
 * What each test of the clock is estimated to take at 300 (a first guess
 * before any run of it): the station paired, its page kept for every test;
 * one punch on the slowed phone a sample (a load of /clock at 4×, its 5 s
 * after ready, the scan); a worker of the row (a phone of their own,
 * /clock, the scan); the row's sign-ins, five at a time; the rush, at once
 * with the station's code, out again, and at once without a code.
 */
export const CLOCK_MS = {
  station: 30_000,
  punchOne: 50_000,
  punchEach: 6_000,
  signIns: 60_000,
  rush: 90_000,
} as const;

export const CLOCK_TESTS = ["punchOne", "punchRow", "rush"] as const;
export type ClockTest = (typeof CLOCK_TESTS)[number];

/** The row at 300: the shape's punchers, people with no shift today and none running. */
export const ROW_AT_300 = 100;

/** One test's estimate at 300, its samples given (the one punch's). */
export function clockTestMs(test: ClockTest, samples: number): number {
  switch (test) {
    case "punchOne":
      return samples * CLOCK_MS.punchOne;
    case "punchRow":
      return CLOCK_MS.signIns + ROW_AT_300 * CLOCK_MS.punchEach;
    case "rush":
      return CLOCK_MS.rush;
  }
}

/**
 * What the row keeps after its last punch, before its test's own timeout:
 * the counter's records, the database's count, and the write, the check
 * and the queue recorded.
 */
export const ROW_AFTER_MS = 30_000;

/**
 * Whether the row's next punch fits before its test's own timeout
 * (`deadline`, on `now`'s clock): at the slowest punch so far, or the
 * estimate's before any, with `ROW_AFTER_MS` left. Past it the row stops,
 * and what was done is recorded, never lost to the timeout.
 */
export function rowHasRoom(
  now: number,
  deadline: number,
  slowestMs: number,
): boolean {
  return (
    now + Math.max(slowestMs, CLOCK_MS.punchEach) + ROW_AFTER_MS <= deadline
  );
}

/** The clock project at 300: the station once, then each test. */
export function clockEstimateMs(samples: number): number {
  return CLOCK_TESTS.reduce<number>(
    (sum, test) => sum + clockTestMs(test, samples),
    CLOCK_MS.station,
  );
}

// ---------------------------------------------------------------- who

/** The calls at once of the rush, and the connections they come from (the plan's 2.3). */
export const RUSH_CALLS = 100;
export const RUSH_LANES = 10;

/** Who punches: the one punch's people a sample, the row's, and the rush's. */
export type ClockPeople = {
  one: Person[];
  row: Person[];
  rush: Person[];
  /** Who edits the clock (owner, managers, shift leads): a punch without a code tells each of them. */
  holders: number;
};

/**
 * Who punches, from the shape: the row is its punchers (no shift today,
 * none running, 100 at 300); the one punch's samples and the rush come
 * from the other workers who aren't on the clock now and edit no clock,
 * so a punch without a code tells exactly the clock's editors, none of
 * them its own puncher. The one punch's first, then up to 100 for the rush.
 */
export function clockPeople(
  s: Shape,
  samples: number,
  rush = RUSH_CALLS,
): ClockPeople {
  const b = s.scale;
  const byId = new Map(b.people.map((person) => [person.id, person]));
  const row = b.punchers.flatMap((id) => {
    const person = byId.get(id);
    return person ? [person] : [];
  });
  const punchers = new Set(b.punchers);
  const onClock = new Set(
    b.entries.filter((entry) => entry.clockOut === null).map((e) => e.user),
  );
  const others = b.people
    .filter(
      (person) =>
        person.kind === "staff" &&
        person.role === "worker" &&
        !person.lead &&
        !punchers.has(person.id) &&
        !onClock.has(person.id),
    )
    .sort((a, b) => a.n - b.n);
  const holders = b.people.filter(
    (person) =>
      person.kind === "staff" &&
      (person.role === "owner" || person.role === "manager" || person.lead),
  ).length;
  return {
    one: others.slice(0, samples),
    row,
    rush: others.slice(samples, samples + rush),
    holders,
  };
}

/** `people` dealt to `lanes` connections in turn: each lane's calls, one after another. */
export function lanesOf<T>(people: readonly T[], lanes = RUSH_LANES): T[][] {
  const out: T[][] = Array.from(
    { length: Math.min(lanes, people.length) },
    () => [],
  );
  people.forEach((person, i) => {
    out[i % out.length]?.push(person);
  });
  return out;
}

// ------------------------------------------------------- the rush's calls

export type RushProof = "scan" | "none";

/**
 * `public.clock_in`'s arguments as packages/db/time-clock.ts passes them
 * (`punchOnce`): the actor and the business, and the code's hash for a
 * scan, or `without_code` for a punch without one. `at_time` left to the
 * database's own now().
 */
export function rushArgs(
  proof: RushProof,
  actor: string,
  business: string,
  codeHash: string | null,
): Record<string, string | boolean> {
  if (proof === "scan") {
    if (!codeHash) throw new Error("A scan needs the station's code");
    return { actor, business, code_hash: codeHash };
  }
  return { actor, business, without_code: true };
}

/** The clock's confirmation lines a rush writes: none for a scan, one for each clock editor of each entry without a code. */
export function linesExpected(
  proof: RushProof,
  entries: number,
  holders: number,
): number {
  return proof === "scan" ? 0 : entries * holders;
}

// ------------------------------------------------------- a punch's moments

/**
 * A punch's moments, in ms on one clock: the page asked for, the circle
 * ready (hydrated), the tap, the camera aiming, the code held up to it
 * (after the harness read the station's QR), the code decoded (the page
 * says it is sending), and the confirmation ("נקלט. נרשמה כניסה").
 */
export type PunchMarks = {
  opened: number;
  ready: number;
  tapped: number;
  aiming: number;
  filmed: number;
  decoded: number;
  confirmed: number;
};

export type PunchTimes = {
  /** /clock, from asking for it to the circle a person can tap. */
  open: number;
  /** The tap to the camera aiming. */
  camera: number;
  /** The stand-in camera's decode, said apart: a phone's own camera decodes otherwise. */
  decode: number;
  /** The code sent to the confirmation: the punch's own round trip. */
  send: number;
  /** The tap to the confirmation, without the decode and the harness's own read of the station. */
  tapToConfirmation: number;
  /** The app's share of a person at the gate: opening /clock, the tap, the camera and the punch. */
  share: number;
};

/** A punch's times from its moments; refused when they are out of order. */
export function punchTimes(m: PunchMarks): PunchTimes {
  const order = [
    m.opened,
    m.ready,
    m.tapped,
    m.aiming,
    m.filmed,
    m.decoded,
    m.confirmed,
  ];
  for (let i = 1; i < order.length; i += 1) {
    if ((order[i] ?? 0) < (order[i - 1] ?? 0)) {
      throw new Error(
        `A punch's moments are out of order: ${order.join(", ")}`,
      );
    }
  }
  const camera = m.aiming - m.tapped;
  const send = m.confirmed - m.decoded;
  const open = m.ready - m.opened;
  return {
    open,
    camera,
    decode: m.decoded - m.filmed,
    send,
    tapToConfirmation: camera + send,
    share: open + (m.tapped - m.ready) + camera + send,
  };
}

// ------------------------------------------------- the queue at one gate

/** The review's estimate of the queue at a gate: 7 to 10 seconds a person. */
export const REVIEW_MS = { low: 7_000, high: 10_000 } as const;

/** The gate the plan's people's work counts: 100 at one gate (the staff, when fewer). */
export const GATE = 100;

/**
 * The station's queue for its people's work (the plan's 2.5): the whole
 * gate (100, or the staff when fewer), the app's own minutes at the row's
 * median share a person (its phones are unthrottled), the same on the
 * slowed phone from the one punch's samples when there are any (opening
 * /clock, then the tap to the confirmation), and the review's minutes
 * beside them. One person after another, as the row punches.
 */
export function queueOf(
  shares: readonly number[],
  staff: number,
  slowedShares: readonly number[] = [],
): {
  whole: number;
  shareMs: number;
  minutes: number;
  slowed: { shareMs: number; minutes: number } | null;
  reviewMinutes: { low: number; high: number };
} {
  const whole = Math.min(GATE, staff);
  const shareMs = Math.round(median(shares));
  const minutes = (n: number) => Math.round(((whole * n) / 60_000) * 10) / 10;
  const slowedMs =
    slowedShares.length > 0 ? Math.round(median(slowedShares)) : null;
  return {
    whole,
    shareMs,
    minutes: minutes(shareMs),
    slowed:
      slowedMs === null
        ? null
        : { shareMs: slowedMs, minutes: minutes(slowedMs) },
    reviewMinutes: {
      low: minutes(REVIEW_MS.low),
      high: minutes(REVIEW_MS.high),
    },
  };
}

/**
 * What the station itself asks through the counter while its page stays
 * open (`/station/code` every 20 s: `deviceStation`'s `station_by_token`
 * and `issueStationCode`'s `issue_station_code`), never a punch's: left out
 * of a punch's requests and waves. A worker's phone holds no station's
 * secret, so it never asks either.
 */
export const STATION_CALLS = [
  "rpc:station_by_token",
  "rpc:issue_station_code",
] as const;

/** The records of a punch's window that are its own: all but the station's (`STATION_CALLS`). */
export function punchOwn<T extends Pick<CounterRecord, "path">>(
  records: readonly T[],
): T[] {
  return records.filter(
    (record) =>
      !(STATION_CALLS as readonly string[]).includes(kindOf(record.path).name),
  );
}

// ---------------------------------------------------------- the checks

/** Each check of the clock as a pure verdict by its name (as ./writes.ts's `passes`). */
export const clockPasses = {
  /** Every punch of the row recorded, scanned at the run's station. */
  punched: (seen: { made: number; recorded: number }) =>
    seen.made > 0 && seen.recorded === seen.made,
  /** Every call of a rush answered with an entry. */
  rushAll: (seen: { sent: number; succeeded: number }) =>
    seen.sent > 0 && seen.succeeded === seen.sent,
  /** A rush's confirmation lines, as many as it should write. */
  rushLines: (seen: {
    proof: RushProof;
    lines: number;
    entries: number;
    holders: number;
  }) => seen.lines === linesExpected(seen.proof, seen.entries, seen.holders),
  /** No deadlock among the rush's connections. */
  rushNoDeadlock: (seen: { deadlocks: number }) => seen.deadlocks === 0,
} as const;
