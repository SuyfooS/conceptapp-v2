import type { BandName, Load, Width } from "./result";

/**
 * The bands each number is read against (the plan's 2.6), for what part 1b
 * measures; part 2 adds the rest. Up to `fine` is תקין, past `broken` is
 * שבור, between them איטי. Every band says why. A band marked `firstGuess`
 * has no outside standard behind it: part 2 keeps it only if the run at 30
 * people lands well inside it. Numbers are at the warm median on a GitHub
 * runner against the local stack; times never fail a run, only hard checks
 * do.
 */

export type Unit = "ms" | "count" | "bytes";

export type Band = {
  fine: number;
  broken: number;
  firstGuess: boolean;
  reason: { he: string; en: string };
};

/** Which samples a number comes from: unthrottled, or the phone at 4× and Chrome's slow 4G. */
export type From = "warm" | "throttled";

export type MetricKey =
  | "serverShell"
  | "serverEnd"
  | "ready"
  | "requests"
  | "auth"
  | "waves"
  | "afterMount"
  | "rows"
  | "slowest"
  | "documentSent"
  | "documentDecoded"
  | "messagesBrotli"
  | "dataBrotli"
  | "jsSent"
  | "domNodes"
  | "hiddenNodes";

const KB = 1024;
const MB = 1024 * 1024;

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
  ready: { unit: "ms", value: (l) => l.readyMs, from: ["warm", "throttled"] },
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
  messagesBrotli: {
    unit: "bytes",
    value: (l) => l.document.messages?.brotli ?? null,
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
  "שעות לשכר קורא היום שני חלונות של 4 חודשים, ונפתח כמה פעמים בחודש, אז פי שניים מהשאר.",
  "/clock/pay reads two 4-month windows today and is opened a few times a month, so twice as much as the rest.",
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
    "חלון של 4 חודשי שעות ב-300 איש הוא כ-26,000 רשומות, הכי הרבה שמסך צריך. שעות לשכר קורא אותו היום פעמיים, אז הוא צפוי להיות שבור עד שהוא קורא אותו פעם אחת.",
    "One 4-month window of hours is about 26,000 entries at 300, the most any screen needs. /clock/pay reads it twice today, so it is expected broken until it reads it once.",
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
  if (metric === "ready") {
    if (width === "phone") return from === "throttled" ? READY_PHONE : null;
    return from === "warm" ? READY_WIDE : null;
  }
  return from === "warm" ? (BANDS[metric] ?? null) : null;
}

/** Every band there is, for the tests: each must say why. */
export const ALL_BANDS: readonly Band[] = [
  SERVER,
  SERVER_PAY,
  READY_PHONE,
  READY_WIDE,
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
