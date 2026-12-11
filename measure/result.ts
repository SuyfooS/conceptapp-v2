import { z } from "zod";
import { PARTS } from "./part";

/**
 * What a measuring run records, checked at the boundary: each test hands
 * the reporter its part as a JSON attachment named `measure`, which is read
 * back through these schemas, and the run's result.json is written from
 * them (docs/measure.md, the plan's section 3).
 */

const bytes = z.object({ decoded: z.number(), brotli: z.number() });

/**
 * A silent cut: a whole page of rows (`max_rows`, 1,000) with no request
 * for the page after it, from Content-Range (./collect.ts, `silentCuts`).
 * Each a hard failure.
 */
const Cut = z.object({ name: z.string(), range: z.string() });

export const Supabase = z.object({
  /**
   * Every request through the counter in the load's window that started
   * before the first server action the screen sent once it was up: the
   * render's. Every number below but `afterMount`, `refreshes` and `errors`
   * is of these.
   */
  count: z.number(),
  /**
   * Of them, to the auth server (/auth/v1). The local stack signs sessions
   * with an asymmetric key, so the app checks a session in the server
   * itself, with no round trip: none in a load but a refresh (0 at every
   * screen in run 46266459701).
   */
  auth: z.number(),
  byKind: z.record(z.string(), z.number()),
  bySide: z.object({ server: z.number(), browser: z.number() }),
  bytesIn: z.number(),
  bytesOut: z.number(),
  /** Rows, from Content-Range. */
  rows: z.number(),
  /** The rows by what was asked (`byKind`'s names), those that answered any. */
  rowsByKind: z.record(z.string(), z.number()),
  /** The longest chain in which each request starts after the one before ended. */
  waves: z.number(),
  /**
   * That chain, first to last (F6): each link's name, its time, and how
   * long after the link before it ended it started, the server's own work
   * between two reads that the count of waves leaves out.
   */
  chain: z.array(
    z.object({ name: z.string(), ms: z.number(), gap: z.number() }),
  ),
  slowest: z.array(
    z.object({ name: z.string(), ms: z.number(), status: z.number() }),
  ),
  /** Requests from that action on (/clock/pay's NoteView note): apart, never in the render's numbers. */
  afterMount: z.number(),
  /** Session refreshes in the window, after it was up too: each a hard failure, but in the load made due for one. */
  refreshes: z.number(),
  /** Of them, those the server sent: all, while the app has no Supabase in the browser. */
  refreshesServer: z.number(),
  /** Answers of 500 or more in the window, after it was up too. */
  errors: z.number(),
  /** Silent cuts in the render's calls and those after it was up (`Cut`). */
  cuts: z.array(Cut),
  /** The bytes of the functions that answer one jsonb, which no page cuts: week_shifts, admin_business. */
  wholeJson: z.record(z.string(), z.number()),
});
export type Supabase = z.infer<typeof Supabase>;

export const Resources = z.object({
  count: z.number(),
  sent: z.number(),
  decoded: z.number(),
});

/**
 * What the browser said of the load as a person feels it (./collect.ts,
 * `vitalsInit`): Largest Contentful Paint, the layout's shifts, and the long
 * tasks in the 5 s after ready.
 */
export const Vitals = z.object({
  /** From the page's start; null when the browser gave none. */
  lcpMs: z.number().nullable(),
  /** Cumulative Layout Shift up to the end of the load: its largest session window (`clsOf`). */
  cls: z.number(),
  /**
   * The long tasks' time inside the 5 s after ready (`longTasksIn`); null
   * unless the load waited the 5 s, which only the throttled phone does.
   */
  longTasksMs: z.number().nullable(),
});
export type Vitals = z.infer<typeof Vitals>;

/** CDP's `Performance.getMetrics` at the end of the load (`cdpMetricsOf`). */
export const Cdp = z.object({
  /** Every node of the page, its text too: more than `dom.nodes`, which counts elements. */
  nodes: z.number(),
  heapBytes: z.number(),
  scriptMs: z.number(),
  layoutMs: z.number(),
  styleMs: z.number(),
});
export type Cdp = z.infer<typeof Cdp>;

/** The screen's one interaction, after the load was measured (./screens.ts). */
export const InteractionResult = z.object({
  /** A key of words.ts's interactions. */
  name: z.string(),
  /**
   * Event Timing's largest duration for the press, about INP; null when
   * the browser reported none within a second of the frame that painted
   * its result, which it does under 16 ms: no number, never a fine one.
   */
  eventMs: z.number().nullable(),
  /** From the press to the frame in which its result showed. */
  shownMs: z.number(),
  /** Supabase requests from the press until it was quiet, and their waves. */
  requests: z.number(),
  waves: z.number(),
  /** The silent cuts in them, each a finding of the load too: on the page with the load's. */
  cuts: z.array(Cut),
  /** The navigation's RSC answer, when the press went to another screen; null otherwise. */
  rsc: bytes.nullable(),
});
export type InteractionResult = z.infer<typeof InteractionResult>;

/**
 * The link prefetches a load held, let go once its numbers were taken and
 * measured apart (the plan's 2.1, "Prefetches"): how many Next sent, the
 * slowest's time to its answer's end, what they carried decoded, and the
 * Supabase calls the server made for them.
 */
export const Prefetch = z.object({
  requests: z.number(),
  slowestMs: z.number(),
  decoded: z.number(),
  supabase: z.number(),
  rows: z.number(),
  waves: z.number(),
  /** The silent cuts in the server's calls for them, each a finding of the load too. */
  cuts: z.array(Cut),
});
export type Prefetch = z.infer<typeof Prefetch>;

/** One `/chat-sync` the harness sent from the page, once the load was over. */
export const SyncCall = z.object({
  status: z.number(),
  /** From the page's fetch to its answer's end: on loopback, the server's. */
  ms: z.number(),
  bytes: z.number(),
  /** Supabase calls in its window: the screen's own sync, if one fired, would be in it too. */
  requests: z.number(),
  rows: z.number(),
  waves: z.number(),
  /** The silent cuts in them, each a finding of the load too. */
  cuts: z.array(Cut),
});
export type SyncCall = z.infer<typeof SyncCall>;

/**
 * The chat's sync measured once (the plan's 2.2, screen 4): the poll with
 * its version unchanged (204 unless something moved), and one with no
 * version, which reads as the version having moved and answers the whole
 * list, as after a new message, with nothing written. `pollFrom` says which
 * poll: the screen's own as the load held it (`held`), or, since the list
 * first asks 30 s after it opens, the list's poll for the version the moved
 * answer brought (`moved`); null when there was neither.
 */
export const Sync = z.object({
  poll: SyncCall.nullable(),
  pollFrom: z.enum(["held", "moved"]).nullable(),
  moved: SyncCall,
});
export type Sync = z.infer<typeof Sync>;

export const Load = z.object({
  sample: z.number(),
  /**
   * cold: the route's first request since `next start`; throttled: the
   * phone at 4× and slow 4G; throttled6: the cheaper phone, at 6× and slow
   * 4G; hosted15 and hosted40: the desktop with the counter adding 15 or
   * 40 ms to every Supabase request (the hosted estimate); prefetch: the
   * desktop, its held link prefetches let go and measured once it was
   * done; due: Today with the session due for refresh.
   */
  kind: z.enum([
    "cold",
    "warm",
    "throttled",
    "throttled6",
    "hosted15",
    "hosted40",
    "prefetch",
    "due",
  ]),
  /** What the counter added to each Supabase request during it (ms): a hosted pass's, else 0. */
  delayMs: z.number(),
  url: z.string(),
  status: z.number(),
  /** From Navigation Timing; null when throttled, where the transfer is in it. */
  server: z.object({ shellMs: z.number(), endMs: z.number() }).nullable(),
  readyMs: z.number(),
  supabase: Supabase,
  document: z.object({
    /** As sent: gzip from next start. */
    sent: z.number(),
    decoded: z.number(),
    brotli: z.number(),
    /** With how many flight `<script>`s carried it, to read a change in elements against. */
    flight: bytes.extend({ scripts: z.number() }),
    markup: bytes,
    /**
     * The browser's words as they ride in the flight data: every provider's
     * `messages` (collect.ts, `messagesSpans`), summed, with how many there
     * were. A dynamic page carries them twice: its own flight, and the one
     * Next keeps for the next screen.
     */
    messages: bytes.extend({ spans: z.number() }).nullable(),
    /** The flight data without the browser's words. */
    data: bytes,
  }),
  js: Resources,
  css: Resources,
  fonts: Resources,
  dom: z.object({ nodes: z.number(), hidden: z.number() }),
  vitals: Vitals,
  /** Null when CDP could not be asked. */
  cdp: Cdp.nullable(),
  /** Null for a screen with no interaction, or one whose press could not be made (in `notes`). */
  interaction: InteractionResult.nullable(),
  /** The syncs and link prefetches the load held, up to its press: none of the press's own. */
  held: z.object({ sync: z.number(), prefetch: z.number() }),
  /** The held prefetches, measured apart: the `prefetch` sample's alone. */
  prefetch: Prefetch.nullable(),
  /** The chat's sync, measured once: the chat list's first desktop sample alone. */
  sync: Sync.nullable(),
  /** Hard failures seen in this load, in words. */
  findings: z.array(z.string()),
  /** What may have made the numbers less clean, in words; not a failure. */
  notes: z.array(z.string()),
});
export type Load = z.infer<typeof Load>;

export const Width = z.enum(["phone", "tablet", "desktop"]);
export type Width = z.infer<typeof Width>;

/**
 * Why a screen's press was not measured at a width, when no sample there
 * measured it: it could not be made (`press`), or its result never showed
 * (`shown`). Read back from the first sample's note (./collect.ts,
 * `pressOf`).
 */
export const NotPressed = z.object({
  /** A key of words.ts's interactions. */
  interaction: z.string(),
  stage: z.enum(["press", "shown"]),
  /** The first line of what Playwright or the press said, as it said it. */
  why: z.string(),
});
export type NotPressed = z.infer<typeof NotPressed>;

/**
 * What a screen showed, against what the database holds (the plan's 2.1,
 * "Correctness"; ./agree.ts): a hard failure when they differ, or when the
 * screen's number could not be read.
 */
export const Agreement = z.object({
  /** A key of words.ts's agreements. */
  name: z.string(),
  /** The screen's number (a sum, for a list of items); null when it could not be read. */
  shown: z.number().nullable(),
  /** The screen says only "more than `shown`" (a badge's "99+"). */
  more: z.boolean(),
  database: z.number(),
  /** For a list of items read one by one (each shift's people): how many, and how many differ. */
  items: z.number().nullable(),
  differ: z.number().nullable(),
  ok: z.boolean(),
  /** Why it could not be read, or what it settles (the embedded rows): in English, as the code says it. */
  note: z.string(),
});
export type Agreement = z.infer<typeof Agreement>;

/**
 * One statement as pg_stat_statements keeps it: normalized, its values
 * masked again. Its `rows` are those it returned: PostgREST answers one
 * aggregate row a statement, so they are about its calls, never the rows
 * it read.
 */
export const Statement = z.object({
  query: z.string(),
  calls: z.number(),
  rows: z.number(),
  ms: z.number(),
});

/**
 * The database's side of a screen at a width (the plan's 2.1): pg_stat_statements
 * reset before each of its warm loads and read as the load's numbers are
 * taken, before its checks, sync, prefetches and press, summed over them,
 * every role's statements but the harness's own; or why it could not be
 * (the extension missing, or the run's role not allowed to reset or read
 * it), and then the counter's numbers stand alone.
 */
export const Statements = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    /** The loads it covers: the screen's warm samples at this width (none on the phone, which has only throttled ones), none of what came after their numbers. */
    loads: z.number(),
    calls: z.number(),
    rows: z.number(),
    ms: z.number(),
    top: z.array(Statement),
  }),
  z.object({ ok: z.literal(false), why: z.string() }),
]);
export type Statements = z.infer<typeof Statements>;

export const ScreenResult = z.object({
  kind: z.literal("screen"),
  /** A key of words.ts's screens: "pay.this" and so on. */
  screen: z.string(),
  path: z.string(),
  viewer: z.string(),
  width: Width,
  pixels: z.number(),
  /** The fixed script's time on this project's browser, unthrottled, at 4× and at 6× (the phone's). */
  benchmark: z.object({
    ms: z.number(),
    throttledMs: z.number().nullable(),
    throttled6Ms: z.number().nullable(),
  }),
  samples: z.array(Load),
  screenshot: z.string().nullable(),
  /**
   * The screen's interaction, a key of words.ts's interactions, when a
   * sample at this width measured it; null for none, or none measured.
   */
  interaction: z.string().nullable(),
  /** The press this width was to make and no sample measured, and why: said under the line. */
  notPressed: NotPressed.nullable(),
  /**
   * A viewer's /me, measured only as the baseline their screens' data is
   * read against (`dataBeyondMe`): in the table, with no line of its own.
   */
  baseline: z.boolean(),
  /** What the screen showed against the database, where the plan checks it (the desktop's first sample). */
  agreements: z.array(Agreement),
  /** pg_stat_statements over this width's samples; null when not asked. */
  statements: Statements.nullable(),
});
export type ScreenResult = z.infer<typeof ScreenResult>;

/**
 * The load made due for refresh (the plan's 2.1, "A shift change"): Today
 * as a shift lead whose stored session says it has expired, and how many
 * session refreshes that one load sent, the server's among them; the people
 * of the business, for what a shift change makes of it.
 */
export const RefreshResult = z.object({
  kind: z.literal("refresh"),
  viewer: z.string(),
  path: z.string(),
  refreshes: z.number(),
  fromServer: z.number(),
  /**
   * Every active member of the test business, the accountant too (the
   * team's check counts them: 301 at 300): all of them may open the app at
   * once.
   */
  staff: z.number(),
  load: Load.nullable(),
  /** Why there is no load, or why the load measured nothing (it sent no refresh); "" when it did. */
  note: z.string(),
});
export type RefreshResult = z.infer<typeof RefreshResult>;

/**
 * A screen at a width left out because its width's share of the run's time
 * would not hold it (./screens.ts, `outOfTime`): its line says so.
 */
export const SkippedResult = z.object({
  kind: z.literal("skipped"),
  /** A key of words.ts's screens. */
  screen: z.string(),
  viewer: z.string(),
  width: Width,
  baseline: z.boolean(),
});
export type SkippedResult = z.infer<typeof SkippedResult>;

/**
 * The checks a screen's first warm sample read (./agree.ts), kept as soon
 * as they are, before its later samples: when one of those fails, the
 * screen's own part never comes, and the page still says what they found.
 */
export const AgreementsResult = z.object({
  kind: z.literal("agreements"),
  /** A key of words.ts's screens. */
  screen: z.string(),
  width: Width,
  agreements: z.array(Agreement),
});
export type AgreementsResult = z.infer<typeof AgreementsResult>;

/**
 * A write's note: a key of words.ts's `notes`, which the page says in its
 * language, its values, and its English text, kept in result.json as it was
 * when the note was made (`noteOf` in ./writes.ts).
 */
export const WriteNote = z.object({
  key: z.string(),
  values: z.record(z.string(), z.union([z.string(), z.number()])),
  text: z.string(),
});
export type WriteNote = z.infer<typeof WriteNote>;

/**
 * What part 3a's writes measure beside their time (./writes.measure.ts,
 * the plan's 2.3): the calls, the bytes, the bell's lines they touched and
 * what they made, read from the counter and the database.
 */
export const WriteMeasure = z.object({
  /** What the counter added to each Supabase request during it: 40 for a hosted pass, else 0. */
  delayMs: z.number(),
  /** Supabase requests from the press until quiet, and their serial waves; null for a write sent by SQL. */
  requests: z.number().nullable(),
  waves: z.number().nullable(),
  /** The server action's request body as the page sent it (bytes): the week's save, against Next's 1 MB. */
  bodyBytes: z.number().nullable(),
  /** What the answer carried (an export's file, the ZIP, a sync), in bytes. */
  answerBytes: z.number().nullable(),
  /** What it put up itself (last month's files, to Storage), in bytes: never an answer. */
  sentBytes: z.number().nullable(),
  /** Each time of a write made several times, in order (ms): the database's samples, the messages. */
  samplesMs: z.array(z.number()),
  /** The bell's lines it touched (written or written again), by kind. */
  lines: z.record(z.string(), z.number()),
  /** Of those lines, any not 'none'; push deliveries and SMS codes since it began: each a finding. */
  pushing: z.number(),
  deliveries: z.number(),
  sms: z.number(),
  /** What it made or read, counted in the database or on the page: recipients, invites, the list's people… */
  counts: z.record(z.string(), z.number()),
  /** The Next server's peak resident memory while it ran, sampled each second (bytes); null when not sampled. */
  peakRssBytes: z.number().nullable(),
  /** Writes at once: the most sessions seen waiting on a lock at one moment, and the deadlocks during them. */
  lockWaits: z.number().nullable(),
  deadlocks: z.number().nullable(),
  /** How long the screen held it for its "ביטול" before it was sent (a published week's changes). */
  heldMs: z.number().nullable(),
  /** What may have made the numbers less clean, or what it could not read. */
  notes: z.array(WriteNote),
  /**
   * Part 3b: times said apart from the write's own, by name (ms): a punch's
   * opening of /clock, its camera, the stand-in's decode and the punch's
   * answer; a burst's one person alone. A key of words.ts's `apart`.
   */
  apartMs: z.record(z.string(), z.number()).optional(),
});
export type WriteMeasure = z.infer<typeof WriteMeasure>;

export const WriteResult = z.object({
  kind: z.literal("write"),
  /** A key of words.ts's writes. */
  write: z.string(),
  detail: z.string(),
  /** From the press to what the screen says after it. */
  ms: z.number(),
  /** The action's own request, press to answer. */
  actionMs: z.number().nullable(),
  done: z.boolean(),
  /** Part 3a's numbers beside the time; none for setup's closes and the station. */
  measure: WriteMeasure.optional(),
});
export type WriteResult = z.infer<typeof WriteResult>;

/**
 * A slice of the people's own work at this size (the plan's 2.5), done
 * through today's screens: how many of it, the taps and the time, and what
 * the whole task comes to by arithmetic, with the cap that bounds it.
 */
export const WorkResult = z.object({
  kind: z.literal("work"),
  /** A key of words.ts's work. */
  task: z.string(),
  /** Done in the slice, its taps and its time (ms). */
  done: z.number(),
  taps: z.number(),
  ms: z.number(),
  /** The whole task at this size (299 payslips, 600 approvals, 330 placements…). */
  whole: z.number(),
  /** The whole task's minutes by arithmetic, at the slice's pace (the cap's own minutes the page says beside them). */
  minutes: z.number(),
  /** A cap that bounds it (30 documents a minute), per minute; null when none. */
  capPerMinute: z.number().nullable(),
  /** What else it says, by name (the shifts still short after a fill, the days the approvals waited). */
  extra: z.record(z.string(), z.number()),
  /** Null when measured; else why not, in English, as the press said it. */
  why: z.string().nullable(),
});
export type WorkResult = z.infer<typeof WorkResult>;

/**
 * One read of the database alone (part 3b, ./db.measure.ts; the plan's
 * 2.4): its plan as its viewer under RLS, from EXPLAIN (ANALYZE, BUFFERS,
 * FORMAT JSON) on the shape PostgREST sends (./plans.ts), the same read
 * asked of PostgREST itself as the viewer, and whether the shape copied is
 * the one PostgREST ran (pg_stat_statements).
 */
export const PlanResult = z.object({
  kind: z.literal("plan"),
  /** A key of ./plans.ts's READS and of words.ts's `reads`. */
  read: z.string(),
  /** A key of words.ts's `viewers`: who reads it. */
  viewer: z.string(),
  business: z.enum(["scale", "neighbour"]),
  /** The page read, from the first (1); null for a read that is no page. */
  page: z.number().nullable(),
  /** The pages the whole read takes (offset paging, 1,000 a page); null for one that is no page. */
  pages: z.number().nullable(),
  /** Rows it returned, and rows its scans examined (actual, removed by a filter or a recheck, times their loops). */
  returned: z.number(),
  examined: z.number(),
  /**
   * Rows its embed returned with its page (an entry's breaks), every loop:
   * its scans are in `examined`, so the rows examined for each returned
   * count them as returned too. Absent or 0: no embed.
   */
  embedded: z.number().optional(),
  /**
   * How far Postgres 17's rounding may have moved `examined` either way: it
   * gives a scan of many loops its loops' average as a whole row, up to
   * half a row a loop off in each count. Absent or 0: exact.
   */
  examinedSlack: z.number().optional(),
  /**
   * Every row its business has in what the read touches, its table's by
   * whose they are alone and their embedded rows: what a small business
   * should pay for at most (the neighbour's).
   */
  ownRows: z.number().nullable(),
  /** Buffers: found in memory, and read from disk (the plan's "cold" for the database). */
  hit: z.number(),
  readBlocks: z.number(),
  planningMs: z.number(),
  executionMs: z.number(),
  /**
   * The security-definer helpers its policies and functions call:
   * `exact` from pg_stat_xact_user_functions when the run's role may set
   * track_functions, else `estimated` from the rows each filter naming a
   * helper evaluated; the most called by name.
   */
  helpers: z.object({
    mode: z.enum(["exact", "estimated"]),
    calls: z.number(),
    top: z.array(z.object({ name: z.string(), calls: z.number() })),
  }),
  /** The scans that examined the most, each its node, relation, index and rows. */
  scans: z.array(
    z.object({
      node: z.string(),
      relation: z.string().nullable(),
      index: z.string().nullable(),
      examined: z.number(),
    }),
  ),
  /** The viewer's role's own statement_timeout (ms), which a hosted project cuts it at; null: none. */
  timeoutMs: z.number().nullable(),
  /** The same read asked of PostgREST as the viewer (the stack's API directly); null when not asked. */
  rest: z
    .object({
      status: z.number(),
      ms: z.number(),
      rows: z.number().nullable(),
      /** PostgREST's error code (57014: the statement timeout), or null. */
      code: z.string().nullable(),
    })
    .nullable(),
  /** Whether the shape copied is the statement PostgREST ran, as pg_stat_statements kept it. */
  shape: z.object({
    matches: z.boolean().nullable(),
    differences: z.array(z.string()),
    /** Why it could not be checked; null when it was. */
    why: z.string().nullable(),
  }),
});
export type PlanResult = z.infer<typeof PlanResult>;

export const CheckResult = z.object({
  kind: z.literal("check"),
  /** A key of words.ts's checks. */
  check: z.string(),
  ok: z.boolean(),
  detail: z.string(),
  /**
   * A key of words.ts's `untested` when the run could not make the check
   * (the 31st payslip not inside the minute): neither passed nor failed,
   * so `ok` stays true and the page says why in its language.
   */
  untested: z.string().optional(),
});
export type CheckResult = z.infer<typeof CheckResult>;

export const ColdResult = z.object({
  kind: z.literal("cold"),
  screen: z.string(),
  viewer: z.string(),
  /** `YYYY-MM`: the month it showed. */
  month: z.string(),
  load: Load,
});
export type ColdResult = z.infer<typeof ColdResult>;

export const Meta = z.object({
  kind: z.literal("meta"),
  seed: z.object({
    version: z.string(),
    size: z.number(),
    months: z.number(),
    anchor: z.string(),
    ms: z.number(),
    counts: z.record(z.string(), z.record(z.string(), z.number())),
    databaseMbAMonth: z.number().nullable(),
    /**
     * The cost a month's Storage lines (the plan's 2.5), arithmetic from the
     * seed's counts (./scale/cost.ts): payslips at their size, the months
     * until the documents' space is full, and the days of chat files a
     * business keeps at an assumed rate. Null for a seed file without them.
     */
    storage: z
      .object({
        payslipKb: z.number(),
        mbAMonth: z.number(),
        monthsUntilFull: z.object({ mb50: z.number(), mb200: z.number() }),
        chat: z.object({
          picturesADay: z.number(),
          pictureKb: z.number(),
          daysKept: z.object({ mb100: z.number(), mb200: z.number() }),
        }),
      })
      .nullable()
      .optional(),
  }),
  /** The run's moment in Asia/Jerusalem: this month's rows move with it. */
  anchor: z.object({
    date: z.string(),
    weekday: z.number(),
    hour: z.number(),
  }),
  versions: z.object({
    node: z.string(),
    chromium: z.string(),
    next: z.string(),
    postgres: z.string(),
  }),
  /**
   * What the local database says of itself, for why an answer was 500 or
   * more (./statements.ts): each API role's own `statement_timeout`, as
   * `pg_roles` keeps it (null: none of its own), and whether
   * pg_stat_statements can be reset and read by the run (null), or why not.
   */
  database: z.object({
    timeouts: z.record(z.string(), z.string().nullable()),
    statements: z.string().nullable(),
    /** What the database writes to its log (`log_min_messages`): an ERROR only from `error` down. */
    logMinMessages: z.string().nullable(),
  }),
});
export type Meta = z.infer<typeof Meta>;

/** One attachment of a test: what it measured or checked. */
export const Part = z.discriminatedUnion("kind", [
  ScreenResult,
  SkippedResult,
  AgreementsResult,
  WriteResult,
  WorkResult,
  CheckResult,
  ColdResult,
  RefreshResult,
  Meta,
  PlanResult,
]);
export type Part = z.infer<typeof Part>;

/** The attachment's name the reporter reads. */
export const PART = "measure";

export const Band = z.enum(["ok", "slow", "broken"]);
export type BandName = z.infer<typeof Band>;

/**
 * Which samples a number comes from: warm, throttled (4×), throttled6 (6×),
 * hosted15 and hosted40 (the counter's 15 and 40 ms a request), prefetch.
 */
export const From = z.enum([
  "warm",
  "throttled",
  "throttled6",
  "hosted15",
  "hosted40",
  "prefetch",
]);
export type From = z.infer<typeof From>;

export const Unit = z.enum(["ms", "count", "bytes", "score"]);

export const MetricRow = z.object({
  screen: z.string(),
  viewer: z.string(),
  width: Width,
  metric: z.string(),
  unit: Unit,
  from: From,
  samples: z.number(),
  median: z.number(),
  p90: z.number(),
  fine: z.number().nullable(),
  broken: z.number().nullable(),
  band: Band.nullable(),
  /** Why the band is where it is (./budgets.ts), in both languages; null when only reported. */
  reason: z.object({ he: z.string(), en: z.string() }).nullable(),
  /** No outside standard behind the band: part 2 keeps it only if the run at 30 lands well inside. */
  firstGuess: z.boolean().nullable(),
});
export type MetricRow = z.infer<typeof MetricRow>;

const Runner = z.object({
  os: z.string(),
  cpus: z.number(),
  cpuModel: z.string(),
  memoryGb: z.number(),
});

/** A row of a baseline: a number's median at one screen, viewer, width and kind of sample. */
export const BaselineRow = z.object({
  screen: z.string(),
  viewer: z.string(),
  width: Width,
  metric: z.string(),
  unit: Unit,
  from: From,
  samples: z.number(),
  median: z.number(),
});
export type BaselineRow = z.infer<typeof BaselineRow>;

/** The history a run's test business was seeded with: the seed's version and its months. */
export const SeedHistory = z.object({
  version: z.string(),
  months: z.number(),
});
export type SeedHistory = z.infer<typeof SeedHistory>;

/**
 * One size's baseline (the plan's section 3): the run it came from, its
 * runner and CPU benchmark, its moment, the seed's version and months, the
 * seed's counts of the test business, and every number's median.
 */
export const BaselineRun = z.object({
  commit: z.string(),
  branch: z.string(),
  date: z.string(),
  runner: Runner,
  /** Null for a run whose setup wrote no meta. */
  seed: SeedHistory.nullable(),
  /** The fixed script's time: the desktop's, the phone's at 4× and at 6×. */
  bench: z.object({
    desktop: z.number().nullable(),
    phone: z.number().nullable(),
    phone6: z.number().nullable(),
  }),
  anchor: z
    .object({ date: z.string(), weekday: z.number(), hour: z.number() })
    .nullable(),
  /** The test business's own counts as the seed read them back (seed-<people>.json's `scale`). */
  counts: z.record(z.string(), z.number()),
  rows: z.array(BaselineRow),
});
export type BaselineRun = z.infer<typeof BaselineRun>;

/**
 * measure/baseline.json: a run's numbers per size, changed only in a
 * reviewed pull request whose description shows them before and after
 * (docs/measure.md, "קו הבסיס"). Every run writes its own as
 * measure/out/baseline.json, in the artifact, for whoever updates it.
 */
export const Baseline = z.object({
  version: z.literal(1),
  sizes: z.record(z.string(), BaselineRun),
});
export type Baseline = z.infer<typeof Baseline>;

/**
 * A number that moved against the baseline past its tolerance (./compare.ts):
 * a count or a size past ±5%; a time past +20% and +50 ms, on the same kind
 * of runner, the phone's after both runs' CPU benchmarks. `dated`: a screen
 * of this month whose rows move with the day of the month, read on another
 * day than the baseline's.
 */
export const Change = z.object({
  screen: z.string(),
  viewer: z.string(),
  width: Width,
  metric: z.string(),
  unit: Unit,
  from: From,
  before: z.number(),
  /** The baseline's, scaled by the two runs' CPU benchmarks (a phone's time); else `before`. */
  expected: z.number(),
  now: z.number(),
  ratio: z.number(),
  direction: z.enum(["up", "down"]),
  dated: z.boolean(),
});
export type Change = z.infer<typeof Change>;

export const Comparison = z.object({
  /** The baseline's run, or null when there is none for this size. */
  against: z
    .object({ commit: z.string(), date: z.string(), size: z.number() })
    .nullable(),
  /** Whether the runners are of one kind (CPU model and count): times are compared only then. */
  sameRunner: z.boolean(),
  /**
   * The two runs' histories when they differ (the seed's version or its
   * months): then nothing is compared, since every row would move with it.
   */
  history: z.object({ before: SeedHistory, now: SeedHistory }).nullable(),
  /** How many numbers had a baseline row to be compared with. */
  compared: z.number(),
  changes: z.array(Change),
});
export type Comparison = z.infer<typeof Comparison>;

/**
 * A screen's growth from the baseline's smaller size to this run (the
 * plan's 2.6): the number's ratio against what the screen grows with
 * (`quantity`, from the two seeds' counts). Requests and waves are read by
 * themselves (fine up to 1.5×, broken past 3×); bytes, rows, the database's
 * time and DOM nodes against the quantity's growth (fine up to 1.2 times
 * it, broken past twice).
 */
export const GrowthRow = z.object({
  screen: z.string(),
  viewer: z.string(),
  metric: z.string(),
  unit: Unit,
  before: z.number(),
  now: z.number(),
  ratio: z.number(),
  quantity: z.string(),
  quantityRatio: z.number(),
  /** The ratio as it is judged: the ratio itself, or over the quantity's. */
  judged: z.number(),
  band: Band,
});
export type GrowthRow = z.infer<typeof GrowthRow>;

export const Growth = z.object({
  /**
   * The smaller size it grows from (the baseline's), its commit and date,
   * which may be older than this run's; null when there is none.
   */
  from: z
    .object({ size: z.number(), commit: z.string(), date: z.string() })
    .nullable(),
  /**
   * The smaller size's runner ("4 × AMD EPYC 7763") when it is of another
   * kind than this run's (CPU model and count): then no time's growth is
   * read (the database's, `dbMs`), since the two CPUs' speed would read as
   * growth. Null on the same kind.
   */
  otherRunner: z.string().nullable(),
  /** The screens left out: their Shabbat setting differs between the two sizes. */
  shabbat: z.array(z.string()),
  rows: z.array(GrowthRow),
});
export type Growth = z.infer<typeof Growth>;

/**
 * A first-guess band (the plan's 2.6) against a run at 30 people: the
 * highest median of any screen, and whether it is well inside fine (at most
 * half of it), which keeps the guess.
 */
export const FirstGuess = z.object({
  metric: z.string(),
  unit: Unit,
  screen: z.string(),
  width: Width,
  worst: z.number(),
  fine: z.number(),
  wellInside: z.boolean(),
});
export type FirstGuess = z.infer<typeof FirstGuess>;

export const Result = z.object({
  run: z.object({
    id: z.string(),
    commit: z.string(),
    branch: z.string(),
    date: z.string(),
    runner: Runner,
    /** Which of the run's two jobs this is (./part.ts): the screens and writes (also when unsaid), or part 3b's clock. */
    part: z.enum(PARTS).optional(),
  }),
  meta: Meta.nullable(),
  screens: z.array(ScreenResult),
  /** The screens at the widths left out for time. */
  skipped: z.array(SkippedResult),
  /** The checks of a screen at a width whose test failed after reading them: it has no part in `screens`. */
  unfinished: z.array(AgreementsResult),
  cold: z.array(ColdResult),
  /** The load made due for refresh, when it ran. */
  refresh: RefreshResult.nullable(),
  /** Against measure/baseline.json's run of this size. */
  comparison: Comparison,
  /** From the baseline's smaller size to this run. */
  growth: Growth,
  /** The first-guess bands against this run, when it is at 30 people. */
  firstGuesses: z.array(FirstGuess),
  writes: z.array(WriteResult),
  /** The people's own work at this size, a slice of each through the screens (part 3a). */
  work: z.array(WorkResult),
  /** The database alone, each read as its viewer (part 3b). */
  plans: z.array(PlanResult),
  checks: z.array(CheckResult),
  rows: z.array(MetricRow),
  lines: z.array(
    z.object({ screen: z.string(), he: z.string(), en: z.string() }),
  ),
  /**
   * What is שבור, the screen farthest past its broken line first: the order
   * the fix PRs take (the plan's section 5), each with its numbers past it.
   */
  broken: z.array(
    z.object({
      screen: z.string(),
      /** The largest median ÷ broken line among its rows. */
      score: z.number(),
      rows: z.array(MetricRow),
      he: z.string(),
      en: z.string(),
    }),
  ),
  /**
   * Tests that failed or were skipped, and a line saying so when the run
   * failed with none of them (it stopped before its first test, say): a run
   * with any is not whole.
   */
  failed: z.array(z.string()),
});
export type Result = z.infer<typeof Result>;
