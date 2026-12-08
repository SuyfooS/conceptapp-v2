import type { BandName, From as KindOfSample, Load, Width } from "./result";

/**
 * The bands each number is read against (the plan's 2.6): part 1b's, part
 * 2a's for what it adds (the interaction, the long tasks, the heap, the
 * navigation's RSC), and part 2b's (the hosted estimate at 40 ms a
 * request, `/chat-sync`'s poll). Up to `fine` is תקין, past `broken` is
 * שבור, between them איטי. Every band says why. A band marked `firstGuess`
 * has no outside standard behind it: it is kept only if the run at 30
 * people lands well inside it, which the page of a run at 30 says
 * (./compare.ts, `firstGuessesOf`). Numbers are at the median of a
 * screen's samples on a GitHub runner against the local stack; times never
 * fail a run, only hard checks do. The plan's other bands come with the
 * parts that measure them: the writes' with 3a (`WRITE_BANDS`), and the
 * clock's, the loads at once and the database alone with 3b (`PLAN_BANDS`).
 */

export type Unit = "ms" | "count" | "bytes" | "score";

export type Band = {
  fine: number;
  broken: number;
  firstGuess: boolean;
  reason: { he: string; en: string };
};

/**
 * Which samples a number comes from: unthrottled, the phone at 4× and
 * Chrome's slow 4G, the cheaper phone at 6× (Today and /clock), the
 * desktop with the counter's 15 or 40 ms a request (the hosted passes), or
 * the desktop's sample whose held prefetches were let go and measured.
 */
export type From = KindOfSample;

export type MetricKey =
  | "serverShell"
  | "serverEnd"
  | "hostedEnd"
  | "sumHosted15"
  | "sumHosted40"
  | "wholeJson"
  | "prefetchRequests"
  | "prefetchMs"
  | "prefetchBytes"
  | "prefetchSupabase"
  | "syncPoll"
  | "syncMoved"
  | "syncMovedRequests"
  | "ready"
  | "lcp"
  | "cls"
  | "longTasks"
  | "interaction"
  | "interactionShown"
  | "interactionRequests"
  | "navigationRsc"
  | "requests"
  | "auth"
  | "waves"
  | "afterMount"
  | "rows"
  | "slowest"
  | "documentSent"
  | "documentDecoded"
  | "flightDecoded"
  | "markupDecoded"
  | "messagesBrotli"
  | "messagesDecoded"
  | "messagesSpans"
  | "flightScripts"
  | "dataBrotli"
  | "jsSent"
  | "domNodes"
  | "hiddenNodes"
  | "cdpNodes"
  | "heap"
  | "scriptMs"
  | "layoutMs"
  | "styleMs";

/**
 * Numbers no single load has: read across a viewer's loads by the reporter.
 * `dataBeyondMe` is a screen's data less the same viewer's /me at the same
 * width (the plan's 2.1: the shell and the messages constant taken out).
 */
export type DerivedKey = "dataBeyondMe" | "dbCalls" | "dbMs";

const KB = 1024;
const MB = 1024 * 1024;

const ALL_KINDS: readonly From[] = ["warm", "throttled", "throttled6"];

/**
 * What the counter adds to every Supabase request in each hosted pass (the
 * plan's 2.1, "Hosted, estimated"): both ends are in Frankfurt
 * (supabase/README.md, vercel.json's fra1), so the network is short, but
 * each hosted request also crosses the API gateway, TLS and PostgREST,
 * whose cost nobody has measured for this project. 15 ms is the optimistic
 * figure, 40 ms the one a screen is judged at.
 */
export const ROUND_TRIP_MS = { hosted15: 15, hosted40: 40 } as const;

/** The local time plus the serial waves times a round trip: the arithmetic beside the passes. */
const arithmetic = (l: Load, ms: number) =>
  l.server ? l.server.endMs + l.supabase.waves * ms : null;

/** How each number is read from one load; null when the load has none. */
export const METRICS: Record<
  MetricKey,
  { unit: Unit; value: (load: Load) => number | null; from: readonly From[] }
> = {
  serverShell: {
    unit: "ms",
    value: (l) => l.server?.shellMs ?? null,
    from: ["warm"],
  },
  serverEnd: {
    unit: "ms",
    value: (l) => l.server?.endMs ?? null,
    from: ["warm"],
  },
  // The hosted estimate: the server's whole answer with the counter's
  // round trip on every Supabase request, judged at 40 ms.
  hostedEnd: {
    unit: "ms",
    value: (l) => l.server?.endMs ?? null,
    from: ["hosted15", "hosted40"],
  },
  sumHosted15: {
    unit: "ms",
    value: (l) => arithmetic(l, ROUND_TRIP_MS.hosted15),
    from: ["warm"],
  },
  sumHosted40: {
    unit: "ms",
    value: (l) => arithmetic(l, ROUND_TRIP_MS.hosted40),
    from: ["warm"],
  },
  wholeJson: {
    unit: "bytes",
    value: (l) => {
      const all = Object.values(l.supabase.wholeJson);
      return all.length === 0 ? null : all.reduce((a, b) => a + b, 0);
    },
    from: ["warm"],
  },
  prefetchRequests: {
    unit: "count",
    value: (l) => l.prefetch?.requests ?? null,
    from: ["prefetch"],
  },
  prefetchMs: {
    unit: "ms",
    value: (l) => l.prefetch?.slowestMs ?? null,
    from: ["prefetch"],
  },
  prefetchBytes: {
    unit: "bytes",
    value: (l) => l.prefetch?.decoded ?? null,
    from: ["prefetch"],
  },
  prefetchSupabase: {
    unit: "count",
    value: (l) => l.prefetch?.supabase ?? null,
    from: ["prefetch"],
  },
  syncPoll: {
    unit: "ms",
    value: (l) => l.sync?.poll?.ms ?? null,
    from: ["warm"],
  },
  syncMoved: {
    unit: "ms",
    value: (l) => l.sync?.moved.ms ?? null,
    from: ["warm"],
  },
  syncMovedRequests: {
    unit: "count",
    value: (l) => l.sync?.moved.requests ?? null,
    from: ["warm"],
  },
  ready: { unit: "ms", value: (l) => l.readyMs, from: ALL_KINDS },
  lcp: { unit: "ms", value: (l) => l.vitals.lcpMs, from: ALL_KINDS },
  cls: {
    unit: "score",
    value: (l) => l.vitals.cls,
    from: ["warm", "throttled"],
  },
  longTasks: {
    unit: "ms",
    value: (l) => l.vitals.longTasksMs,
    from: ["throttled", "throttled6"],
  },
  interaction: {
    unit: "ms",
    value: (l) => l.interaction?.eventMs ?? null,
    from: ALL_KINDS,
  },
  interactionShown: {
    unit: "ms",
    value: (l) => l.interaction?.shownMs ?? null,
    from: ALL_KINDS,
  },
  interactionRequests: {
    unit: "count",
    value: (l) => l.interaction?.requests ?? null,
    from: ["warm"],
  },
  navigationRsc: {
    unit: "bytes",
    value: (l) => l.interaction?.rsc?.brotli ?? null,
    from: ["warm"],
  },
  requests: { unit: "count", value: (l) => l.supabase.count, from: ["warm"] },
  auth: { unit: "count", value: (l) => l.supabase.auth, from: ["warm"] },
  waves: { unit: "count", value: (l) => l.supabase.waves, from: ["warm"] },
  afterMount: {
    unit: "count",
    value: (l) => l.supabase.afterMount,
    from: ["warm"],
  },
  rows: { unit: "count", value: (l) => l.supabase.rows, from: ["warm"] },
  slowest: {
    unit: "ms",
    value: (l) => l.supabase.slowest[0]?.ms ?? 0,
    from: ["warm"],
  },
  documentSent: {
    unit: "bytes",
    value: (l) => l.document.sent,
    from: ["warm"],
  },
  documentDecoded: {
    unit: "bytes",
    value: (l) => l.document.decoded,
    from: ["warm"],
  },
  // Fix F3: the document's two parts, reported beside it: the flight data
  // (what the server's components and the client parts' props send, the
  // messages constant in it) and the markup (the HTML without the flight
  // scripts), each decoded as the document is.
  flightDecoded: {
    unit: "bytes",
    value: (l) => l.document.flight.decoded,
    from: ["warm"],
  },
  markupDecoded: {
    unit: "bytes",
    value: (l) => l.document.markup.decoded,
    from: ["warm"],
  },
  messagesBrotli: {
    unit: "bytes",
    value: (l) => l.document.messages?.brotli ?? null,
    from: ["warm"],
  },
  // Fix F8: the browser's words, read beside their brotli. Every
  // provider's words are found, and a dynamic page carries them twice (its
  // own flight, and the one Next keeps for the next screen), so the spans
  // say how many there were. The flight's scripts are counted, so a change
  // in elements can be read against them.
  messagesDecoded: {
    unit: "bytes",
    value: (l) => l.document.messages?.decoded ?? null,
    from: ["warm"],
  },
  messagesSpans: {
    unit: "count",
    value: (l) => l.document.messages?.spans ?? 0,
    from: ["warm"],
  },
  flightScripts: {
    unit: "count",
    value: (l) => l.document.flight.scripts,
    from: ["warm"],
  },
  dataBrotli: {
    unit: "bytes",
    value: (l) => l.document.data.brotli,
    from: ["warm"],
  },
  jsSent: { unit: "bytes", value: (l) => l.js.sent, from: ["warm"] },
  domNodes: { unit: "count", value: (l) => l.dom.nodes, from: ["warm"] },
  hiddenNodes: { unit: "count", value: (l) => l.dom.hidden, from: ["warm"] },
  cdpNodes: {
    unit: "count",
    value: (l) => l.cdp?.nodes ?? null,
    from: ["warm"],
  },
  heap: {
    unit: "bytes",
    value: (l) => l.cdp?.heapBytes ?? null,
    from: ["warm", "throttled"],
  },
  scriptMs: {
    unit: "ms",
    value: (l) => l.cdp?.scriptMs ?? null,
    from: ALL_KINDS,
  },
  layoutMs: {
    unit: "ms",
    value: (l) => l.cdp?.layoutMs ?? null,
    from: ALL_KINDS,
  },
  styleMs: {
    unit: "ms",
    value: (l) => l.cdp?.styleMs ?? null,
    from: ALL_KINDS,
  },
};

/**
 * The page's own numbers, the same at every width: one document goes to
 * them all (every width's shape in it), read the same way. The phone takes
 * no unthrottled sample (./screens.ts, `samplesOf`), so each is judged once,
 * at the widest width that has it (the desktop's, or the tablet's), and its
 * band counts at every width the screen was measured at, the phone's too
 * (the reporter's `verdictsOf`). Ready, the press, the long tasks and the
 * heap are each width's own. The hosted estimate and `/chat-sync`'s poll
 * are the server's, measured on the desktop alone, and count at every
 * width the same way.
 */
export const PAGE_METRICS: readonly MetricKey[] = [
  "serverEnd",
  "hostedEnd",
  "requests",
  "waves",
  "rows",
  "slowest",
  "dataBrotli",
  "documentDecoded",
  "flightDecoded",
  "markupDecoded",
  "messagesDecoded",
  "messagesSpans",
  "flightScripts",
  "domNodes",
  "navigationRsc",
  "syncPoll",
];

/** Whether a number is the page's own, judged once for every width (`PAGE_METRICS`). */
export function isPageMetric(metric: string): boolean {
  return (PAGE_METRICS as readonly string[]).includes(metric);
}

/**
 * The derived numbers' units, for the reporter's rows: the data beyond the
 * viewer's /me, and pg_stat_statements' calls and time a load. Not its
 * rows: PostgREST answers one aggregate row a statement, and its
 * set_config one, so they are the calls again, never the rows read.
 */
export const DERIVED: Record<DerivedKey, { unit: Unit }> = {
  dataBeyondMe: { unit: "bytes" },
  dbCalls: { unit: "count" },
  dbMs: { unit: "ms" },
};

const band = (
  fine: number,
  broken: number,
  he: string,
  en: string,
  firstGuess = false,
): Band => ({ fine, broken, firstGuess, reason: { he, en } });

const SERVER = band(
  800,
  2_000,
  "ב-4 גלים של 40ms, 800ms הם עדיין כשנייה באתר המתארח, ונשארות לטלפון ב-4G איטי שתי שניות עד שהמסך מוכן תוך 3. מעל 2 שניות הטלפון כבר לא נשאר מתחת ל-4 השניות של LCP.",
  "At 4 waves of 40 ms, 800 ms is still about 1 s hosted, which leaves the phone's slow 4G its 2 s for ready within 3 s. Past 2 s the phone can't stay under LCP's 4 s line.",
);

const SERVER_PAY = band(
  1_500,
  4_000,
  "שעות לשכר קורא את השעות של כ-5 חודשים, פעם אחת: החודש וההשוואה לחודש הקודם שנסגר (מ-F4). והוא נפתח כמה פעמים בחודש, אז פי שניים מהשאר.",
  "/clock/pay reads about 5 months of hours, once: the month and last month's closed comparison (since F4). And it is opened a few times a month, so twice as much as the rest.",
);

const READY_PHONE = band(
  3_000,
  6_000,
  "הסף של LCP (2.5 ו-4 שניות), ועוד העיכוב של ההאטה עצמה.",
  "LCP's bands (2.5 and 4 s), plus the throttle's own delay.",
);

const READY_WIDE = band(
  1_500,
  3_000,
  "אותו סף בלי הרשת והמעבד של הטלפון, שהם בערך חצי מהזמן שלו.",
  "The same bands without the phone's network and CPU, about half the phone's time.",
);

const INTERACTION = band(
  200,
  500,
  "הסף של INP: עד 200ms הלחיצה מרגישה מיידית, ומעל 500ms היא מרגישה תקועה. נמדד בטלפון המואט פי 4, שם אנשים לוחצים.",
  "INP's bands: up to 200 ms a press feels immediate, past 500 ms it feels stuck. Read on the phone at 4×, where people press.",
);

const LONG_TASKS = band(
  500,
  2_000,
  "ב-Lighthouse זמן החסימה טוב עד 200ms ורע מעל 600ms בזמן הטעינה. כאן נספרות גם 5 השניות שאחרי שהמסך מוכן, אז הסף רחב יותר.",
  "Lighthouse's Total Blocking Time is good up to 200 ms and poor past 600 ms during the load. This counts the 5 s after ready as well, so the bands are wider.",
);

const HEAP = band(
  60 * MB,
  150 * MB,
  "ניחוש ראשון: הדפדפן של הטלפון זורק לשוניות ברקע הרבה לפני הדפדפן של המחשב.",
  "First guess: a phone's browser drops tabs in the background long before a desktop's does.",
  true,
);

const HOSTED = band(
  1_500,
  4_000,
  "אותו חשבון כמו של השרת, עם הסיבובים לאתר המתארח בפנים: 40ms לכל בקשה ל-Supabase. נבדק ב-40 ולא ב-15, כי מסך שתקין רק בהערכה האופטימית לא ידוע שהוא תקין.",
  "The server's reasoning with the hosted round trips in: 40 ms on every Supabase request. Judged at 40, not 15, since a screen fine only at the optimistic figure is not known to be fine.",
);

const SYNC = band(
  100,
  400,
  "50 אנשים בצ'אט ששואלים כל 4 שניות הם 12.5 בקשות בשנייה: ב-400ms זה 5 בקשות שתמיד באוויר.",
  "50 people in the chat asking every 4 s are 12.5 requests a second: at 400 ms that is 5 always in flight.",
);

const BANDS: Partial<Record<MetricKey, Band>> = {
  requests: band(
    25,
    60,
    "כל בקשה היא לפחות סיבוב אחד לאתר המתארח וחיבור אחד מהמאגר. ב-60, מאה אנשים שפותחים את היום בתחילת משמרת הם 6,000 בקשות.",
    "Each is at least one hosted round trip and one pooled connection. At 60, 100 people opening Today at a shift change are 6,000 requests.",
  ),
  waves: band(
    4,
    10,
    "כל גל הוא סיבוב אחד לאתר המתארח, 40ms או יותר.",
    "Each wave is one hosted round trip, 40 ms or more.",
  ),
  rows: band(
    5_000,
    30_000,
    "חלון של 4 חודשי שעות ב-300 איש הוא כ-26,000 רשומות, הכי הרבה שמסך צריך. מ-F4 שעות לשכר קורא את השעות פעם אחת, כ-5 חודשים (החודש וההשוואה לחודש הקודם שנסגר), אז הוא קרוב לקו הזה עד שההרצה תראה כמה הוא קורא באמת.",
    "One 4-month window of hours is about 26,000 entries at 300, the most any screen needs. Since F4 /clock/pay reads its hours once, about 5 months (the month and last month's closed comparison), so it sits near this line until the run shows what it really reads.",
  ),
  slowest: band(
    300,
    2_000,
    "המחשב של אתר מתארח איטי יותר מזה של GitHub (פי 2 עד 4), ושם יש זמן מרבי לכל פקודה: 2 שניות כאן הן 4 עד 8 שם.",
    "A hosted project's compute is slower than the runner (2 to 4 times), and it cuts a statement at its timeout: 2 s here is 4 to 8 s there.",
  ),
  dataBrotli: band(
    150 * KB,
    400 * KB,
    "כשנייה וחצי וכ-3 שניות ב-4G איטי כמו ש-Chrome מאט (1.44Mbps, ו-562ms לכל בקשה). בלי הקבוע של ההודעות, שמגיע עם כל מסך.",
    "About 1.5 s and 3 s on slow 4G as Chrome applies it (1.44 Mbps, and 562 ms a request). Without the messages constant, which comes with every screen.",
  ),
  documentDecoded: band(
    1 * MB,
    3 * MB,
    "ניחוש ראשון: לפרק ולהעיר אותו בטלפון בינוני, במעבד איטי פי 4.",
    "First guess: parsing and hydrating it on a mid-range phone at 4×.",
    true,
  ),
  domNodes: band(
    6_000,
    15_000,
    "Lighthouse מסמן עמוד מעל 1,400. שלוש צורות בעמוד אחד משלשות את זה, ורשימה של 300 היא תוכן אמיתי, אז הסף רחב יותר, כניחוש ראשון.",
    "Lighthouse flags a page past 1,400. Three shapes in one page triple that, and a list of 300 is real content, so the bands are looser, as a first guess.",
    true,
  ),
  navigationRsc: band(
    100 * KB,
    300 * KB,
    "כחצי שנייה וכשנייה וחצי ב-4G איטי כמו ש-Chrome מאט (1.44Mbps): לחיצה צריכה לענות תוך שנייה בערך.",
    "About 0.5 s and 1.5 s on slow 4G as Chrome applies it (1.44 Mbps): a press should answer within about a second.",
  ),
};

/** The band a number is read against, or null when it is only reported. */
export function bandFor(
  metric: MetricKey,
  screen: string,
  width: Width,
  from: From,
): Band | null {
  if (metric === "serverEnd") {
    if (from !== "warm") return null;
    return screen.startsWith("pay.") ? SERVER_PAY : SERVER;
  }
  // The hosted estimate is judged at 40 ms; 15 ms is beside it.
  if (metric === "hostedEnd") return from === "hosted40" ? HOSTED : null;
  if (metric === "syncPoll") return from === "warm" ? SYNC : null;
  if (metric === "ready") {
    if (width === "phone") return from === "throttled" ? READY_PHONE : null;
    return from === "warm" ? READY_WIDE : null;
  }
  // Read where people press and wait: the phone at 4×.
  if (metric === "interaction" || metric === "longTasks") {
    if (width !== "phone" || from !== "throttled") return null;
    return metric === "interaction" ? INTERACTION : LONG_TASKS;
  }
  // The phone's heap from its throttled samples, which every screen has
  // there; the other widths' from their warm ones.
  if (metric === "heap") {
    return from === (width === "phone" ? "throttled" : "warm") ? HEAP : null;
  }
  return from === "warm" ? (BANDS[metric] ?? null) : null;
}

/**
 * Growth from 30 to 300 (the plan's 2.6): requests and waves by their own
 * ratio, since a read that pages adds only one request a thousand rows.
 */
const GROWTH_CALLS = band(
  1.5,
  3,
  "קריאה שעוברת דף אחרי דף מוסיפה רק בקשה אחת לכל אלף שורות, אז פי 10 אנשים לא אמורים להיות הרבה יותר בקשות או גלים.",
  "A read that pages adds only one request a thousand rows, so ten times the people should not be many more requests or waves.",
);

/**
 * Bytes, rows, the database's time and DOM nodes, against the growth of
 * what the screen grows with: a loop inside a loop would be 100×.
 */
const GROWTH_WORK = band(
  1.2,
  2,
  "מסך שגדל יותר ממה שהוא מראה עושה עבודה שגדלה מהר יותר מהעסק: לולאה בתוך לולאה הייתה פי 100.",
  "A screen that grows more than what it shows does work that grows faster than the business: a loop inside a loop would be 100×.",
);

/** The numbers whose growth is read by itself: requests and waves. */
export const GROWTH_BY_ITSELF: readonly string[] = ["requests", "waves"];

/** The numbers whose growth is read against their quantity's. */
export const GROWTH_AGAINST_QUANTITY: readonly string[] = [
  "rows",
  "dataBrotli",
  "documentDecoded",
  "domNodes",
  "dbMs",
];

/** The band a number's growth is read against, or null for one not judged by its growth. */
export function growthBandFor(metric: string): Band | null {
  if (GROWTH_BY_ITSELF.includes(metric)) return GROWTH_CALLS;
  if (GROWTH_AGAINST_QUANTITY.includes(metric)) return GROWTH_WORK;
  return null;
}

/**
 * A first guess is kept when the run at 30 lands well inside it: at most
 * this share of its fine line.
 */
export const WELL_INSIDE = 0.5;

// ------------------------------------------------------------ the writes

/**
 * Which of a write's numbers a band reads (part 3a, ./writes.measure.ts):
 * its time from the press to what the screen says after it (`ms`), the
 * median or the 90th percentile of its samples, or its action's body; part
 * 3b's loads at once, the 90th percentile of a burst's server times over
 * the same request by one person alone (`p90OverAlone`).
 */
export type WriteMetric =
  | "ms"
  | "median"
  | "p90"
  | "bodyBytes"
  | "p90OverAlone";

export type WriteBand = { metric: WriteMetric; unit: Unit; band: Band };

const PUBLISH_ACTION = band(
  2_000,
  5_000,
  "מהלחיצה על הפרסום עד שהמסך אומר שפורסם: מנהל מחכה מול המסך, ומעל 5 שניות לוחצים שוב.",
  "From the publish press to the screen saying it is published: a manager waits at the screen, and past 5 s presses again.",
);

const PUBLISH_DB = band(
  700,
  2_000,
  "החלק של המסד מחזיק את הנעילות של השבוע, ולכן שמירה של מנהל שני מחכה לו כל הזמן הזה.",
  "The database's part holds the week's locks, so a second manager's save waits on it all that time.",
);

const MESSAGE_ALONE = band(
  150,
  500,
  "הודעה בקבוצה של 300 כותבת שורה לכל אחד: מי ששולח צריך לראות אותה יוצאת מיד.",
  "A message in the group of 300 writes a line for each of them: whoever sends it should see it go at once.",
);

const MESSAGES_AT_ONCE = band(
  600,
  2_000,
  "כמה ששולחים יחד מחכים זה לזה על השורות של הקבוצה, ומעל 2 שניות הודעה נראית תקועה.",
  "Several senders at once queue on the group's lines, and past 2 s a message looks stuck.",
);

const DOCUMENT_EVERYONE = band(
  1_000,
  3_000,
  "השולח מחכה מול המסך עד שהמסמך יוצא, ומעל 3 שניות לוחצים שוב.",
  "The sender waits at the screen until the document goes, and past 3 s people press again.",
);

const IMPORT = band(
  3_000,
  10_000,
  "לחיצה אחת, ומי שמזמין מחכה מול המסך.",
  "One press, with a person waiting at the screen.",
);

const PAY_EXPORT = band(
  5_000,
  15_000,
  "פעם בחודש, אז אפשר לחכות יותר, אבל מנהלת החשבונות מחכה לקובץ.",
  "Once a month, so slower is fine, but the accountant waits for the file.",
);

const CLOSE_MONTH = band(
  3_000,
  10_000,
  "פעם בחודש, ומי שסוגר מחכה מול המסך עד שהחודש נסגר.",
  "Once a month, with whoever closes it waiting at the screen.",
);

const ZIP_40 = band(
  15_000,
  60_000,
  "ניחוש ראשון, ב-40ms לכל בקשה: צריך לשים אותו מול הזמן המרבי לפונקציה בפרויקט של Vercel, שאורל רואה בהגדרות שלו. לנתיב אין maxDuration משלו, אז הגבול של הפרויקט חל עליו.",
  "A first guess, at 40 ms a request: to be set against the Vercel project's own function limit, which Orel reads in its settings. The route sets no maxDuration, so that limit applies.",
  true,
);

const ACTION_BODY = band(
  300 * 1024,
  800 * 1024,
  "ברירת המחדל של Next לגוף של פעולה היא 1MB, ומעליה הפעולה נדחית: צריך מקום לשבוע שגדל.",
  "Next's default for an action's body is 1 MB, past which the action is refused: room for a week that grows.",
);

// ------------------------------------------------ part 3b: the clock, at once

const PUNCH = band(
  1_500,
  3_000,
  "מהלחיצה על העיגול עד שהטלפון אומר שנרשמה כניסה, בטלפון מואט: בתור בשער ההערכה היא 7 עד 10 שניות לאדם, והאפליקציה צריכה להיות החלק הקטן שלהן.",
  "From the tap on the circle to the phone saying the entry is in, on the slowed phone: at the gate the review's estimate is 7 to 10 s a person, of which the app should be the small part.",
);

const PUNCH_SHARE = band(
  3_500,
  7_000,
  "ניחוש ראשון: החלק של האפליקציה לכל אדם בתור, מפתיחת השעון עד האישור, בלי הפענוח של המצלמה המדומה. חצי מ-7 השניות של ההערכה הוא תקין; מעל 7 האפליקציה לבדה לוקחת את כל ההערכה.",
  "A first guess: the app's share a person in the queue, from opening the clock to the confirmation, without the stand-in camera's decode. Half the review's 7 s is fine; past 7 s the app alone takes the whole estimate.",
  true,
);

const RUSH = band(
  300,
  1_000,
  "100 החתמות באותה דקה: מעל שנייה לכל אחת, התור בשער הוא של המסד.",
  "100 punches in one minute: past 1 s each, the queue at the gate is the database's.",
);

const BURST = band(
  2,
  5,
  "השיא של העסק צריך לעלות כמו אדם אחד, קצת יותר: עד פי 2 מאדם לבד תקין, מעל פי 5 שבור.",
  "The business's peak should cost what one person costs, a little more: up to 2× one person alone is fine, past 5× broken.",
);

/**
 * The bands of the plan's 2.6 that the writes meet, by write (a key of
 * words.ts's writes). A write at 40 ms is judged only where the plan
 * judges it there (the ZIP); its other passes are reported beside it.
 */
export const WRITE_BANDS: Readonly<Record<string, readonly WriteBand[]>> = {
  closeMonth: [{ metric: "ms", unit: "ms", band: CLOSE_MONTH }],
  saveDraft: [{ metric: "bodyBytes", unit: "bytes", band: ACTION_BODY }],
  publishDb: [{ metric: "median", unit: "ms", band: PUBLISH_DB }],
  publish: [
    { metric: "ms", unit: "ms", band: PUBLISH_ACTION },
    { metric: "bodyBytes", unit: "bytes", band: ACTION_BODY },
  ],
  publishChanges: [
    { metric: "ms", unit: "ms", band: PUBLISH_ACTION },
    { metric: "bodyBytes", unit: "bytes", band: ACTION_BODY },
  ],
  messageAlone: [{ metric: "median", unit: "ms", band: MESSAGE_ALONE }],
  messagesAtOnce: [{ metric: "p90", unit: "ms", band: MESSAGES_AT_ONCE }],
  documentEveryone: [{ metric: "ms", unit: "ms", band: DOCUMENT_EVERYONE }],
  import: [{ metric: "ms", unit: "ms", band: IMPORT }],
  payExport: [{ metric: "ms", unit: "ms", band: PAY_EXPORT }],
  zip40: [{ metric: "ms", unit: "ms", band: ZIP_40 }],
  // Part 3b's clock: one punch on the slowed phone (the median of its
  // samples, tap to confirmation), the app's share a person in 100 in a
  // row, and 100 `clock_in` at once with and without the station's code.
  punchOne: [{ metric: "ms", unit: "ms", band: PUNCH }],
  punchRow: [{ metric: "median", unit: "ms", band: PUNCH_SHARE }],
  rushScan: [{ metric: "p90", unit: "ms", band: RUSH }],
  rushNone: [{ metric: "p90", unit: "ms", band: RUSH }],
  // And the loads at once, against one person alone; the chat's polls
  // also against the poll's own band.
  burstSchedule: [{ metric: "p90OverAlone", unit: "score", band: BURST }],
  burstChat: [
    { metric: "p90OverAlone", unit: "score", band: BURST },
    { metric: "p90", unit: "ms", band: SYNC },
  ],
  burstToday: [{ metric: "p90OverAlone", unit: "score", band: BURST }],
};

// ------------------------------------------------ part 3b: the database alone

/**
 * The bands of the plan's 2.6 for one read as its viewer (./db.measure.ts):
 * the statement's own time in EXPLAIN, the rows its scans examined for each
 * one it returned, and a small business's reads against its own rows.
 */
export const PLAN_BANDS = {
  statement: band(
    50,
    250,
    "טעינה מריצה כמה פקודות בגלים. 250ms כאן הם עד שנייה באתר מתארח שאיטי פי 2 עד 4.",
    "A load runs several in waves. 250 ms here is up to 1 s on a hosted compute 2 to 4 times slower.",
  ),
  examined: band(
    1.5,
    10,
    "שורות שנבדקו לכל שורה שחזרה, עם מה שמצורף אליה (לדף של 1,000: עד 1,500 תקין): מעבר לפי 10, ההרשאה או הדפדוף עולים יותר מהשורות עצמן.",
    "Rows examined for each row returned, with what is embedded in it (for a page of 1,000: up to 1,500 is fine): past 10×, the policy or the offset costs more than the rows.",
  ),
  neighbour: band(
    2,
    10,
    "עסק קטן צריך לשלם רק על השורות שלו: כל השורות שלו בטבלה, עם מה שמצורף אליהן, הן פי 1. עד פי 2 תקין; מעל פי 10 הוא עובר על הרבה שורות שאינן שלו, של עסק אחר באותה טבלה או שלו כמה פעמים.",
    "A small business should pay for its own rows only: all its rows in the table, with what is embedded in them, are 1×. Up to 2× is fine; past 10× it walks many rows that are not its own, another business's in the same table or its own several times.",
  ),
} as const satisfies Record<string, Band>;

/** Every band there is, for the tests: each must say why. */
export const ALL_BANDS: readonly Band[] = [
  ...Object.values(WRITE_BANDS).flatMap((bands) => bands.map((b) => b.band)),
  ...Object.values(PLAN_BANDS),
  SERVER,
  SERVER_PAY,
  READY_PHONE,
  READY_WIDE,
  INTERACTION,
  LONG_TASKS,
  HEAP,
  HOSTED,
  SYNC,
  GROWTH_CALLS,
  GROWTH_WORK,
  ...Object.values(BANDS),
];

/** תקין, איטי or שבור for a value. */
export function bandOf(value: number, b: Band): BandName {
  if (value <= b.fine) return "ok";
  if (value > b.broken) return "broken";
  return "slow";
}

const SEVERITY: Record<BandName, number> = { ok: 0, slow: 1, broken: 2 };

/** The worse of two bands. */
export function worse(a: BandName, b: BandName): BandName {
  return SEVERITY[b] > SEVERITY[a] ? b : a;
}
