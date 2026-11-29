import { z } from "zod";

/**
 * What a measuring run records, checked at the boundary: each test hands
 * the reporter its part as a JSON attachment named `measure`, which is read
 * back through these schemas, and the run's result.json is written from
 * them (docs/measure.md, the plan's section 3).
 */

const bytes = z.object({ decoded: z.number(), brotli: z.number() });

export const Supabase = z.object({
  /**
   * Every request through the counter in the load's window that started
   * before the first server action the screen sent once it was up: the
   * render's. Every number below but `afterMount`, `refreshes` and `errors`
   * is of these.
   */
  count: z.number(),
  /** Of them, to the auth server (/auth/v1): a hosted project may check tokens in the process. */
  auth: z.number(),
  byKind: z.record(z.string(), z.number()),
  bySide: z.object({ server: z.number(), browser: z.number() }),
  bytesIn: z.number(),
  bytesOut: z.number(),
  /** Rows, from Content-Range. */
  rows: z.number(),
  /** The longest chain in which each request starts after the one before ended. */
  waves: z.number(),
  slowest: z.array(
    z.object({ name: z.string(), ms: z.number(), status: z.number() }),
  ),
  /** Requests from that action on (/clock/pay's NoteView note): apart, never in the render's numbers. */
  afterMount: z.number(),
  /** Session refreshes in the window, after it was up too: each a hard failure. */
  refreshes: z.number(),
  /** Answers of 500 or more in the window, after it was up too. */
  errors: z.number(),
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
  /** The navigation's RSC answer, when the press went to another screen; null otherwise. */
  rsc: bytes.nullable(),
});
export type InteractionResult = z.infer<typeof InteractionResult>;

export const Load = z.object({
  sample: z.number(),
  /**
   * cold: the route's first request since `next start`; throttled: the
   * phone at 4× and slow 4G; throttled6: the cheaper phone, at 6× and slow 4G.
   */
  kind: z.enum(["cold", "warm", "throttled", "throttled6"]),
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
    flight: bytes,
    markup: bytes,
    /** messages/he.json as it rides in the flight data (no `messages` prop on the provider). */
    messages: bytes.nullable(),
    /** The flight data without the messages constant. */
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
});
export type ScreenResult = z.infer<typeof ScreenResult>;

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
});
export type WriteResult = z.infer<typeof WriteResult>;

export const CheckResult = z.object({
  kind: z.literal("check"),
  /** A key of words.ts's checks. */
  check: z.string(),
  ok: z.boolean(),
  detail: z.string(),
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
});
export type Meta = z.infer<typeof Meta>;

/** One attachment of a test: what it measured or checked. */
export const Part = z.discriminatedUnion("kind", [
  ScreenResult,
  SkippedResult,
  WriteResult,
  CheckResult,
  ColdResult,
  Meta,
]);
export type Part = z.infer<typeof Part>;

/** The attachment's name the reporter reads. */
export const PART = "measure";

export const Band = z.enum(["ok", "slow", "broken"]);
export type BandName = z.infer<typeof Band>;

export const MetricRow = z.object({
  screen: z.string(),
  viewer: z.string(),
  width: Width,
  metric: z.string(),
  unit: z.enum(["ms", "count", "bytes", "score"]),
  /** Which samples: warm, throttled (4×), throttled6 (6×). */
  from: z.enum(["warm", "throttled", "throttled6"]),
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

export const Result = z.object({
  run: z.object({
    id: z.string(),
    commit: z.string(),
    branch: z.string(),
    date: z.string(),
    runner: z.object({
      os: z.string(),
      cpus: z.number(),
      cpuModel: z.string(),
      memoryGb: z.number(),
    }),
  }),
  meta: Meta.nullable(),
  screens: z.array(ScreenResult),
  /** The screens at the widths left out for time. */
  skipped: z.array(SkippedResult),
  cold: z.array(ColdResult),
  writes: z.array(WriteResult),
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
