/**
 * The measuring report's words: Hebrew, as Orel decided on 27 November 2026
 * ("measurement results go on one Hebrew page"), with an English twin of the
 * same keys and `{placeholders}` (words.test.ts holds them equal). They stay
 * here, not in messages/he.json: the app sends all of he.json with every
 * page (the messages constant this run measures), and these words are the
 * report's, not the app's. The screens' own names are read from he.json.
 */

const he = {
  screens: {
    pay: "{title}",
    "pay.this": "{title}, החודש",
    "pay.last": "{title}, החודש שעבר (סגור)",
  },
  widths: { phone: "בטלפון", tablet: "בטאבלט", desktop: "במחשב" },
  throttledWidths: {
    phone: "בטלפון המואט",
    tablet: "בטאבלט המואט",
    desktop: "במחשב המואט",
  },
  widthNames: {
    phone: "טלפון, 390",
    tablet: "טאבלט, 820",
    desktop: "מחשב, 1440",
  },
  bands: { ok: "תקין", slow: "איטי", broken: "שבור" },
  and: "{rest} ו{last}",
  verdict: "{band} {widths}",
  line: "{screen}: {verdicts}. מוכן אחרי {seconds} בטלפון.",
  lineNoPhone: "{screen}: {verdicts}.",
  notMeasured: "{screen}: לא נמדד.",
  farthest: "הכי רחוק מהיעד: {metric} {width}, {value} (תקין עד {fine}).",
  seconds: "{n} שניות",
  oneSecond: "שנייה אחת",
  ms: "{n}ms",
  kb: "{n}KB",
  mb: "{n}MB",
  stopped: "ההרצה נעצרה לפני הבדיקה הראשונה ({status}): {why}",
  endedFailed: "ההרצה נכשלה ({status}) בלי שבדיקה נכשלה: {why}",
  noReason: "Playwright לא אמר למה",
  metrics: {
    serverShell: "השרת עד הקטע הראשון",
    serverEnd: "השרת עד סוף התשובה",
    ready: "מוכן על המסך",
    requests: "בקשות ל-Supabase",
    auth: "מהן לשרת הכניסה",
    waves: "גלים של בקשות זו אחר זו",
    afterMount: "בקשות אחרי שהמסך עלה (הפעולה שהוא שולח)",
    rows: "שורות שנקראו",
    slowest: "הבקשה האיטית ביותר",
    documentSent: "העמוד כפי שנשלח (gzip)",
    documentDecoded: "העמוד והנתונים, פתוחים",
    messagesBrotli: "קבוע ההודעות (brotli)",
    dataBrotli: "הנתונים בלי ההודעות (brotli)",
    jsSent: "JavaScript שנשלח",
    domNodes: "אלמנטים בעמוד",
    hiddenNodes: "מהם מוסתרים (הצורות של רוחבים אחרים)",
  },
  from: { warm: "רגיל", throttled: "טלפון מואט" },
  viewers: {
    accountant: "מנהלת החשבונות",
    owner: "הבעלים",
  },
  writes: {
    closeMonth: "סגירת {month} ממסך שעות לשכר",
    pairStation: "נעילת מכשיר כעמדת שעון",
  },
  checks: {
    guard:
      "המסד הוא המקומי, משימות ה-cron של האפליקציה כבויות, ואין בכספת כתובת של האפליקציה או סוד ה-cron",
    counter: "האפליקציה מגיעה ל-Supabase דרך המונה",
    outboundSelfCheck: "המקליט של הבקשות היוצאות שמע בקשת בדיקה",
    months: "החודש לא התחלף מאז בניית עסק הבדיקה",
    snapshots: "החודשים הסגורים נשמרו עם תמונת מצב שנקראת",
    sms: "לא נוצר אף קוד SMS",
    push: "שום התראה לא יצאה לטלפון",
    outbound: "השרת לא פנה לשום כתובת מחוץ למחשב",
    loads: "כל טעינה עברה: בלי יציאה מהמחשב, בלי רענון של כניסה, בלי שגיאה",
  },
  done: "עבר",
  failed: "נכשל",
  summary: {
    title: "מדידה: עסק בדיקה של {people} איש",
    meta: "{date} · {commit} · {runner}",
    honest:
      "הטלפון כאן הוא Pixel 7 מדומה ב-Chromium, עם מעבד איטי פי 4 ו-4G איטי: לא אייפון ולא טלפון אמיתי. השרת וה-Supabase רצים על אותו מחשב של GitHub, אז אין כאן עדיין הערכה לאתר המתארח, ואין השוואה למדידה קודמת. האנשים והמספרים בדיוניים.",
    screens: "המסכים",
    shots: "צילומים: {links} (מספרים בדיוניים)",
    shotsApart: "צילומים: {widths}, בקישור לצילומים בסוף הדף (מספרים בדיוניים)",
    checks: "בדיקות שחייבות לעבור",
    writes: "פעולות",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: כבר היה, לא נמדד",
    cold: "טעינה ראשונה מאז שהשרת עלה",
    coldLine: "{screen}, {viewer}, {month} לפני שנסגר: השרת {server}",
    table: "הטבלה המלאה",
    tableHead:
      "| מסך | מי | רוחב | מדד | דגימות | מתוך | חציון | p90 | תקין עד | שבור מעל | מצב |",
    seed: "עסק הבדיקה: {people} איש, {months} חודשים, נבנה ב-{seconds}, כ-{mb}MB בחודש במסד.",
    incomplete: "בדיקות שלא עברו או לא רצו: {tests}",
  },
};

export type Words = typeof he;

const en: Words = {
  screens: {
    pay: "{title}",
    "pay.this": "{title}, this month",
    "pay.last": "{title}, last month (closed)",
  },
  widths: {
    phone: "on the phone",
    tablet: "on the tablet",
    desktop: "on the desktop",
  },
  throttledWidths: {
    phone: "on the throttled phone",
    tablet: "on the throttled tablet",
    desktop: "on the throttled desktop",
  },
  widthNames: {
    phone: "phone, 390",
    tablet: "tablet, 820",
    desktop: "desktop, 1440",
  },
  bands: { ok: "fine", slow: "slow", broken: "broken" },
  and: "{rest} and {last}",
  verdict: "{band} {widths}",
  line: "{screen}: {verdicts}. Ready after {seconds} on the phone.",
  lineNoPhone: "{screen}: {verdicts}.",
  notMeasured: "{screen}: not measured.",
  farthest:
    "Farthest from its band: {metric} {width}, {value} (fine up to {fine}).",
  seconds: "{n} seconds",
  oneSecond: "1 second",
  ms: "{n} ms",
  kb: "{n} KB",
  mb: "{n} MB",
  stopped: "the run stopped before its first test ({status}): {why}",
  endedFailed: "the run failed ({status}) with no test failing: {why}",
  noReason: "Playwright gave no reason",
  metrics: {
    serverShell: "server to the first part",
    serverEnd: "server to the end of the answer",
    ready: "ready on screen",
    requests: "Supabase requests",
    auth: "of them to the auth server",
    waves: "waves of requests one after another",
    afterMount: "requests once the screen was up (the action it sends)",
    rows: "rows read",
    slowest: "the slowest request",
    documentSent: "the page as sent (gzip)",
    documentDecoded: "the page and its data, decoded",
    messagesBrotli: "the messages constant (brotli)",
    dataBrotli: "the data without the messages (brotli)",
    jsSent: "JavaScript sent",
    domNodes: "elements on the page",
    hiddenNodes: "of them hidden (other widths' shapes)",
  },
  from: { warm: "unthrottled", throttled: "throttled phone" },
  viewers: {
    accountant: "the accountant",
    owner: "the owner",
  },
  writes: {
    closeMonth: "closing {month} from the pay screen",
    pairStation: "locking a device as the clock station",
  },
  checks: {
    guard:
      "the database is the local one, the app's cron jobs off, and no address of the app or cron secret in its Vault",
    counter: "the app reaches Supabase through the counter",
    outboundSelfCheck: "the outbound recorder heard a test request",
    months: "the month did not change since the test business was made",
    snapshots: "the closed months were kept with a snapshot that reads",
    sms: "no SMS code was made",
    push: "no notification went to a phone",
    outbound: "the server reached no address off this machine",
    loads:
      "every load passed: nothing off this machine, no session refresh, no error",
  },
  done: "passed",
  failed: "failed",
  summary: {
    title: "Measuring: a test business of {people} people",
    meta: "{date} · {commit} · {runner}",
    honest:
      "The phone here is a Pixel 7 emulated in Chromium, with a 4× slower CPU and slow 4G: not an iPhone and not a real phone. The server and Supabase run on the same GitHub runner, so there is no hosted estimate yet, and no comparison with an earlier run. The people and numbers are fictional.",
    screens: "Screens",
    shots: "Screenshots: {links} (fictional numbers)",
    shotsApart:
      "Screenshots: {widths}, in the screenshots' link at the end of the page (fictional numbers)",
    checks: "Checks that must pass",
    writes: "Actions",
    writeLine: "{write}: {seconds}",
    writeSkipped: "{write}: already done, not measured",
    cold: "First load since the server started",
    coldLine: "{screen}, {viewer}, {month} before it closed: server {server}",
    table: "The full table",
    tableHead:
      "| Screen | Who | Width | Metric | Samples | From | Median | p90 | Fine up to | Broken past | Band |",
    seed: "The test business: {people} people, {months} months, made in {seconds}, about {mb} MB a month in the database.",
    incomplete: "Tests that failed or did not run: {tests}",
  },
};

export const WORDS = { he, en } as const;

export type Lang = keyof typeof WORDS;

/** A template with its `{placeholders}` filled. */
export function fill(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in values ? String(values[key]) : whole,
  );
}
