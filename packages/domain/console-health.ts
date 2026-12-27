import { OTHER_SERVER_ERROR, SERVER_ERROR_KINDS } from "./app-errors";
import { BROWSER_ERROR_KINDS } from "./browser-errors";

/*
 * The console's card for errors and the database's jobs (closing the pilot,
 * PR 14), for platform admins on /admin: what `public.admin_health`
 * answers (20261128001100_console_health.sql; read by `@db/console-health`)
 * and what the card says of it, first what needs someone. Counts and times
 * only: a place is a route's pattern and the kind of error, never its
 * message; a job is its name, schedule and runs, never a run's message; an
 * answer to the jobs' calls is its status, never its body; Vault is whether
 * its two values are there, never a value.
 */

/**
 * The jobs the migrations schedule, in the order they came:
 * `tooling/cron-jobs.test.ts` keeps this list the migrations' own, so the
 * card can say a job is missing from a database and give each its words.
 */
export const CONSOLE_JOBS = [
  "notifications",
  "notifications-clean",
  "payroll",
  "lists",
  "list-photos",
  "chat",
  "order-taking",
  "audit-guard",
  "app-errors",
  "register",
] as const;

export type ConsoleJob = (typeof CONSOLE_JOBS)[number];

export function isConsoleJob(name: string): name is ConsoleJob {
  return (CONSOLE_JOBS as readonly string[]).includes(name);
}

/**
 * The kinds of error the card has words for: the server's, where Next.js
 * says it happened, then the phone's, where the browser heard it (PR 13,
 * `BROWSER_ERROR_KINDS`: a screen that failed, an error nothing caught).
 * Any other kind is shown as the log keeps it.
 */
export const HEALTH_ERROR_KINDS = [
  ...SERVER_ERROR_KINDS,
  OTHER_SERVER_ERROR,
  ...Object.values(BROWSER_ERROR_KINDS),
] as const;

export type HealthErrorKind = (typeof HEALTH_ERROR_KINDS)[number];

function isHealthErrorKind(kind: string): kind is HealthErrorKind {
  return (HEALTH_ERROR_KINDS as readonly string[]).includes(kind);
}

/**
 * Where an error came from, for the share of an hour's new rows the
 * database gives each (`public.note_app_error`,
 * 20261128001100_console_health.sql): the server's own kinds (`render`,
 * `route`, `action`, `proxy`, `server`) or the browser's (`browser`,
 * `browser-uncaught`, from `POST /errors`), so a flood of one never takes
 * the other's rows. The server's first.
 */
export const ERROR_SHARES = ["server", "browser"] as const;

export type ErrorShare = (typeof ERROR_SHARES)[number];

/**
 * How many different errors an hour each share keeps with their place;
 * past them, the share's overflow row counts the rest without it.
 * `tooling/app-error-shares.test.ts` keeps these the migration's.
 */
export const HOURLY_ROWS = {
  server: 200,
  browser: 80,
} as const satisfies Record<ErrorShare, number>;

/** A count in the card's two windows: the last 24 hours, and 7 days. */
export type DayWeek = { day: number; week: number };

/** One place errors happened in the last 7 days: a route's pattern and the kind. */
export type HealthErrorPlace = {
  routePath: string;
  kind: string;
  /** The share its kind is of, as the database tells it. */
  share: ErrorShare;
  /** Errors there in the last 24 hours. */
  day: number;
  /** In the last 7 days, the day's included. */
  week: number;
  /** When it was last seen, an ISO instant. */
  lastAt: string;
};

/**
 * One share's errors in the card's two windows, its overflow row's
 * included, and every place it had in the week, listed or not.
 */
export type HealthShareErrors = DayWeek & { places: number };

/** The error log in the card's two windows. */
export type HealthErrors = {
  /** Every error in the last 24 hours, both shares' and both overflows' included. */
  day: number;
  week: number;
  /**
   * What each share's overflow rows counted: its errors past its
   * `HOURLY_ROWS` different ones in an hour, kept without their place.
   */
  overflow: Record<ErrorShare, DayWeek>;
  /** Each share's own, so a flood from the browser is never the server's. */
  shares: Record<ErrorShare, HealthShareErrors>;
  /**
   * The places seen most recently, each share's apart: the server's, the
   * newest first, then the browser's, as many of each as the database
   * lists (`server_places_shown` and `browser_places_shown` in
   * public.admin_health, 20 and 5), so the browser's, however many and
   * however new, never take a row of the server's.
   */
  rows: HealthErrorPlace[];
};

/** A pg_cron job and its runs in the last 7 days. */
export type HealthJobRun = {
  /** Its name; "" for a job scheduled without one. */
  name: string;
  /** pg_cron's schedule, as it was given. */
  schedule: string;
  active: boolean;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  /** Runs that failed in the week. */
  failures: number;
};

/** What pg_net still keeps of the answers to the jobs' calls (hours, not days). */
export type HealthCalls = {
  /** The oldest answer kept; null when none is. */
  since: string | null;
  /** Answered 401: the app's cron route refused the secret. */
  unauthorized: number;
  lastUnauthorizedAt: string | null;
  /** No answer, a timeout, a redirect or another error status. */
  failed: number;
  lastFailedAt: string | null;
  /** Answered with a status from 200 to 299 (the cron routes answer 202). */
  answered: number;
  lastAnsweredAt: string | null;
};

/** The two values every job that calls the site reads from Vault first. */
export const VAULT_SECRETS = ["app_url", "cron_secret"] as const;
export type VaultSecret = (typeof VAULT_SECRETS)[number];

/** Whether Vault holds each, not blank: never a value. */
export type HealthVault = { appUrl: boolean; cronSecret: boolean };

/** The card's facts, as the database read them at `at`. */
export type ConsoleHealth = {
  at: string;
  errors: HealthErrors;
  /** Null when this database couldn't read its jobs. */
  jobs: HealthJobRun[] | null;
  /** Null when pg_net's answers can't be read here (or pg_net is off). */
  calls: HealthCalls | null;
  /** Null when Vault can't be read here. */
  vault: HealthVault | null;
};

/** How often a job runs, from its schedule, in the card's words. */
export type Cadence =
  | { every: "minute" }
  | { every: "minutes"; count: number }
  | { every: "hour" }
  | { every: "day" }
  | { every: "other"; schedule: string };

const CRON_FIELD = /^[0-9]{1,2}$/;

/**
 * A schedule's cadence: every minute (`* * * * *`), every few minutes (a
 * step in the minute, as the chat job's every 10), once an hour
 * (`23 * * * *`), once a day (`29 4 * * *`), or as written for anything
 * else (pg_cron's seconds, a weekday, a range).
 */
export function cadenceOf(schedule: string): Cadence {
  const fields = schedule.trim().split(/\s+/);
  if (fields.length === 5) {
    const [minute = "", hour = "", ...rest] = fields;
    if (rest.every((field) => field === "*")) {
      if (minute === "*" && hour === "*") return { every: "minute" };
      const step = /^\*\/([0-9]{1,2})$/.exec(minute);
      if (step && hour === "*") {
        const count = Number(step[1]);
        if (count === 1) return { every: "minute" };
        if (count > 1 && count < 60) return { every: "minutes", count };
      }
      if (CRON_FIELD.test(minute) && Number(minute) < 60) {
        if (hour === "*") return { every: "hour" };
        if (CRON_FIELD.test(hour) && Number(hour) < 24) return { every: "day" };
      }
    }
  }
  return { every: "other", schedule: schedule.trim() };
}

/**
 * A route's pattern as an address reads (`/(app)/team/[person]/page` is
 * `/team/[person]`): route groups, parallel slots and the closing `page` or
 * `route` left out. Null for a place the error log doesn't know (`?`, or the
 * overflow's `-`).
 */
export function routeAddress(routePath: string): string | null {
  const path = routePath.trim();
  if (path === "" || path === "?" || path === "-") return null;
  const parts = path
    .split("/")
    .filter((part) => part !== "" && !/^\(.*\)$/.test(part))
    .filter((part) => !part.startsWith("@"));
  const last = parts.at(-1);
  if (last === "page" || last === "route") parts.pop();
  return `/${parts.join("/")}`;
}

/** What a job needs, the most urgent first. */
export const JOB_STATES = [
  "failing",
  "stalled",
  "missing",
  "off",
  "never",
  "ok",
] as const;
export type JobState = (typeof JOB_STATES)[number];

/** The states said in the warning colour, and first. */
export function jobNeedsSomeone(state: JobState): boolean {
  return (
    state === "failing" ||
    state === "stalled" ||
    state === "missing" ||
    state === "off"
  );
}

/**
 * How long, in minutes, a job that runs often may go without a run before
 * the card says it stopped: a few of its runs missed in a row (10 minutes
 * for every minute, three runs for every few minutes and never under 10,
 * two hours for every hour). Null for a job that runs once a day or as
 * written, which a week holds few runs of, and which a project migrated
 * today hasn't run yet.
 */
export function stallMinutes(cadence: Cadence): number | null {
  switch (cadence.every) {
    case "minute":
      return 10;
    case "minutes":
      return Math.max(10, 3 * cadence.count);
    case "hour":
      return 120;
    case "day":
    case "other":
      return null;
  }
}

/**
 * A job's state from its runs, at the moment `at` the database read them:
 * off when it is switched off (it runs no more, whatever came before);
 * stalled when it runs often (`stallMinutes`) and its latest run, a success
 * or a failure, is older than that, or it didn't run in the week at all: a
 * pg_cron that stopped running anything, whose last runs "succeeded";
 * failing when its last run in the week failed (a failure after its last
 * success, or with none); never when it neither succeeded nor failed in
 * the week; ok otherwise.
 */
export function jobState(
  run: Pick<
    HealthJobRun,
    "active" | "schedule" | "lastSuccessAt" | "lastFailureAt"
  >,
  at: string,
): Exclude<JobState, "missing"> {
  if (!run.active) return "off";
  const success =
    run.lastSuccessAt === null ? null : Date.parse(run.lastSuccessAt);
  const failure =
    run.lastFailureAt === null ? null : Date.parse(run.lastFailureAt);
  const stall = stallMinutes(cadenceOf(run.schedule));
  if (stall !== null) {
    const latest = Math.max(
      success ?? Number.NEGATIVE_INFINITY,
      failure ?? Number.NEGATIVE_INFINITY,
    );
    if (Date.parse(at) - latest > stall * 60_000) return "stalled";
  }
  if (failure !== null && (success === null || failure > success)) {
    return "failing";
  }
  if (success === null) return "never";
  return "ok";
}

/** A job as the card shows it. */
export type JobView = {
  /** Unique in the list: the job's name, and its place for a name seen twice. */
  key: string;
  name: string;
  /** One the migrations make, with words of its own; null for any other. */
  known: ConsoleJob | null;
  state: JobState;
  /** Null for a job missing from the database. */
  cadence: Cadence | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  failures: number;
};

/**
 * Every job, the database's and those the migrations make but the database
 * lacks, judged at `at`: the ones that need someone first (failing,
 * stalled, missing, off), then those that didn't run in the week, then the
 * rest, each group in the migrations' order and then by name.
 */
export function jobViews(jobs: readonly HealthJobRun[], at: string): JobView[] {
  const views: JobView[] = jobs.map((run, index) => ({
    key: `${run.name}:${index}`,
    name: run.name,
    known: isConsoleJob(run.name) ? run.name : null,
    state: jobState(run, at),
    cadence: cadenceOf(run.schedule),
    lastSuccessAt: run.lastSuccessAt,
    lastFailureAt: run.lastFailureAt,
    failures: run.failures,
  }));
  const present = new Set(jobs.map((run) => run.name));
  for (const job of CONSOLE_JOBS) {
    if (present.has(job)) continue;
    views.push({
      key: `${job}:missing`,
      name: job,
      known: job,
      state: "missing",
      cadence: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      failures: 0,
    });
  }
  const order = (view: JobView) =>
    view.known === null
      ? CONSOLE_JOBS.length
      : CONSOLE_JOBS.indexOf(view.known);
  return views.sort(
    (a, b) =>
      JOB_STATES.indexOf(a.state) - JOB_STATES.indexOf(b.state) ||
      order(a) - order(b) ||
      a.name.localeCompare(b.name, "en"),
  );
}

/** A place errors happened, as the card shows it. */
export type ErrorPlaceView = {
  key: string;
  /** As an address reads; null for a place not known. */
  address: string | null;
  /** The kind, when the card has words for it. */
  kind: HealthErrorKind | null;
  /** The kind as the log keeps it, for one without words. */
  rawKind: string;
  share: ErrorShare;
  day: number;
  week: number;
  lastAt: string;
};

export type ErrorsView = {
  day: number;
  week: number;
  /** The places listed: the server's, the newest first, then the browser's. */
  places: ErrorPlaceView[];
  /**
   * Each share's places in the week not listed: older than the last of its
   * own listed.
   */
  more: Record<ErrorShare, number>;
  /**
   * The errors counted past each share's cap, without a place: each share
   * with any in the week, the server's first; none for neither.
   */
  overflows: ({ share: ErrorShare } & DayWeek)[];
};

/** A share's places as the database listed them, in its order. */
function listedOf(errors: HealthErrors, share: ErrorShare): HealthErrorPlace[] {
  return errors.rows.filter((row) => row.share === share);
}

export function errorsView(errors: HealthErrors): ErrorsView {
  const more = (share: ErrorShare) =>
    Math.max(0, errors.shares[share].places - listedOf(errors, share).length);
  return {
    day: errors.day,
    week: errors.week,
    // The server's first whatever order they came in, each share's own
    // order kept.
    places: ERROR_SHARES.flatMap((share) =>
      listedOf(errors, share).map((row) => ({
        key: `${row.kind}:${row.routePath}`,
        address: routeAddress(row.routePath),
        kind: isHealthErrorKind(row.kind) ? row.kind : null,
        rawKind: row.kind,
        share: row.share,
        day: row.day,
        week: row.week,
        lastAt: row.lastAt,
      })),
    ),
    more: { server: more("server"), browser: more("browser") },
    overflows: ERROR_SHARES.filter(
      (share) => errors.overflow[share].week > 0,
    ).map((share) => ({
      share,
      day: errors.overflow[share].day,
      week: errors.overflow[share].week,
    })),
  };
}

/** The jobs' calls as the card shows them: what pg_net keeps, and what's still on. */
export type CallsView = HealthCalls & {
  /** A 401 came after the last good answer, or with none since: still refused. */
  refusedNow: boolean;
  /** The same for the other failures. */
  failingNow: boolean;
};

/**
 * Trouble is still on while no good answer came after its last time, as a
 * job is failing while no success came after its last failure; a good
 * answer at the same moment ends it. A count with no time is taken as on.
 */
export function callsView(calls: HealthCalls): CallsView {
  const answered =
    calls.lastAnsweredAt === null ? null : Date.parse(calls.lastAnsweredAt);
  const stillOn = (count: number, lastAt: string | null) =>
    count > 0 &&
    (answered === null || lastAt === null || Date.parse(lastAt) > answered);
  return {
    ...calls,
    refusedNow: stillOn(calls.unauthorized, calls.lastUnauthorizedAt),
    failingNow: stillOn(calls.failed, calls.lastFailedAt),
  };
}

/** What Vault lacks of its two values; null when it has both or can't be read. */
export function vaultMissing(
  vault: HealthVault | null,
): VaultSecret | "both" | null {
  if (vault === null) return null;
  if (!vault.appUrl && !vault.cronSecret) return "both";
  if (!vault.appUrl) return "app_url";
  if (!vault.cronSecret) return "cron_secret";
  return null;
}

/** What the card says before anything else, in this order. */
export type HealthAlert =
  /** Vault lacks a value the jobs call with: they call the site not at all. */
  | { key: "vaultMissing"; missing: VaultSecret | "both" }
  /** The app's cron routes refused the database's calls, none good since: the secret. */
  | { key: "unauthorized"; count: number; lastAt: string | null }
  /** Calls with no answer, an error or a redirect, none good since: often the address. */
  | { key: "callsFailed"; count: number; lastAt: string | null }
  /** A job whose last run failed, one alert each. */
  | { key: "jobFailing"; job: JobView }
  /** Jobs that run often and missed several runs in a row: pg_cron stopped. */
  | { key: "jobsStalled"; jobs: JobView[] }
  /** Jobs the migrations make that this database lacks. */
  | { key: "jobsMissing"; jobs: JobView[] }
  | { key: "jobsOff"; count: number }
  /**
   * A share's errors in the last 24 hours, one alert a share: `count` of
   * them in `places` places (`atLeast` when every place of the share
   * listed has some, so there may be more places than counted), and
   * `overflow` more past the share's cap, which have no place.
   */
  | {
      key: "errors";
      share: ErrorShare;
      count: number;
      places: number;
      atLeast: boolean;
      overflow: number;
    };

/**
 * What needs someone: Vault, then the jobs' calls (only while no good
 * answer came since), then the jobs, then the errors, the server's before
 * the browser's.
 */
export function healthAlerts(
  health: Pick<ConsoleHealth, "errors" | "calls" | "vault">,
  jobs: readonly JobView[] | null,
): HealthAlert[] {
  const alerts: HealthAlert[] = [];
  const { errors } = health;
  const missing = vaultMissing(health.vault);
  if (missing) alerts.push({ key: "vaultMissing", missing });
  const calls = health.calls ? callsView(health.calls) : null;
  if (calls?.refusedNow) {
    alerts.push({
      key: "unauthorized",
      count: calls.unauthorized,
      lastAt: calls.lastUnauthorizedAt,
    });
  }
  if (calls?.failingNow) {
    alerts.push({
      key: "callsFailed",
      count: calls.failed,
      lastAt: calls.lastFailedAt,
    });
  }
  if (jobs) {
    for (const job of jobs) {
      if (job.state === "failing") alerts.push({ key: "jobFailing", job });
    }
    const stalled = jobs.filter((job) => job.state === "stalled");
    if (stalled.length > 0) alerts.push({ key: "jobsStalled", jobs: stalled });
    const absent = jobs.filter((job) => job.state === "missing");
    if (absent.length > 0) alerts.push({ key: "jobsMissing", jobs: absent });
    const off = jobs.filter((job) => job.state === "off").length;
    if (off > 0) alerts.push({ key: "jobsOff", count: off });
  }
  // Each share's day apart, so the browser's errors (PR 13's /errors, which
  // anyone may post to) never keep the server's alert up nor count as its. A
  // place seen in the day is newer than any of its share seen only before
  // it, so a share's day's places are listed first. A share's overflow's
  // errors have no place, so they're said apart, never as the places'.
  for (const share of ERROR_SHARES) {
    const { day, places: all } = errors.shares[share];
    if (day === 0) continue;
    const listed = listedOf(errors, share);
    const places = listed.filter((row) => row.day > 0).length;
    const overflow = Math.min(errors.overflow[share].day, day);
    alerts.push({
      key: "errors",
      share,
      count: day - overflow,
      places,
      atLeast: places === listed.length && all > listed.length,
      overflow,
    });
  }
  return alerts;
}

/** The whole card. */
export type HealthView = {
  /** When the database read it: "now" for every "ago" on the card. */
  at: string;
  alerts: HealthAlert[];
  errors: ErrorsView;
  /** Null when the jobs couldn't be read here. */
  jobs: JobView[] | null;
  calls: CallsView | null;
  /** Null when Vault couldn't be read here; what it lacks is an alert. */
  vault: HealthVault | null;
};

export function consoleHealthView(health: ConsoleHealth): HealthView {
  const jobs = health.jobs === null ? null : jobViews(health.jobs, health.at);
  return {
    at: health.at,
    alerts: healthAlerts(health, jobs),
    errors: errorsView(health.errors),
    jobs,
    calls: health.calls === null ? null : callsView(health.calls),
    vault: health.vault,
  };
}
