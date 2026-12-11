import type { TestCase } from "@playwright/test/reporter";
import { describe, expect, it } from "vitest";
import { bandFor, WRITE_BANDS } from "./budgets";
import {
  benchLine,
  brokenOf,
  databaseLines,
  derivedRows,
  duration,
  errorLine,
  failedOf,
  foldedChain,
  formatValue,
  hostedLines,
  joinList,
  keySamplesOf,
  lineOf,
  meOf,
  metricRows,
  outOfTimeLine,
  planLines,
  plansBrokenOf,
  prefetchLines,
  REFRESH_LIMIT,
  refreshLine,
  requestLines,
  resultOf,
  SHIFT_CHANGE,
  statementRows,
  stopLine,
  summaryOf,
  syncLine,
  titlesOf,
  unreportedPress,
  verdictsOf,
  WRITE_HEADS,
  workLines,
  writeLine,
  writesBrokenOf,
  writeValue,
} from "./reporter";
import type {
  Baseline,
  Load,
  Part,
  PlanResult,
  Result,
  ScreenResult,
  Sync,
  Width,
  WriteResult,
} from "./result";
import { WORDS } from "./words";

const TITLES = { he: "שעות לשכר", en: "Hours for payroll" };

/** A load whose numbers are all within their bands, changed where a test says. */
function load(over: {
  kind?: Load["kind"];
  sample?: number;
  ready?: number;
  serverEnd?: number;
  requests?: number;
  rows?: number;
  nodes?: number;
  data?: number;
  press?: number;
  /** The press's Event Timing number, when it isn't `press`: null for none. */
  event?: number | null;
}): Load {
  const kind = over.kind ?? "warm";
  return {
    sample: over.sample ?? 1,
    kind,
    delayMs: 0,
    url: "/clock/pay?month=2026-11",
    status: 200,
    server:
      kind === "throttled"
        ? null
        : { shellMs: 80, endMs: over.serverEnd ?? 600 },
    readyMs: over.ready ?? 900,
    supabase: {
      count: over.requests ?? 12,
      auth: 2,
      byKind: { "auth:user": 2, "table:time_entries": 10 },
      bySide: { server: 12, browser: 0 },
      bytesIn: 40_000,
      bytesOut: 2_000,
      rows: over.rows ?? 1_200,
      rowsByKind: { "table:time_entries": over.rows ?? 1_200 },
      waves: 3,
      chain: [
        { name: "auth:user", ms: 10, gap: 0 },
        { name: "table:time_entries", ms: 120, gap: 2 },
        { name: "table:time_entries", ms: 110, gap: 3 },
      ],
      slowest: [{ name: "table:time_entries", ms: 120, status: 200 }],
      afterMount: 4,
      refreshes: 0,
      refreshesServer: 0,
      errors: 0,
      cuts: [],
      wholeJson: {},
    },
    document: {
      sent: 60_000,
      decoded: 500_000,
      brotli: 50_000,
      flight: { decoded: 450_000, brotli: 90_000, scripts: 40 },
      markup: { decoded: 50_000, brotli: 8_000 },
      messages: { decoded: 465_000, brotli: 77_000, spans: 2 },
      data: { decoded: 40_000, brotli: over.data ?? 12_000 },
    },
    js: { count: 20, sent: 300_000, decoded: 1_000_000 },
    css: { count: 1, sent: 20_000, decoded: 100_000 },
    fonts: { count: 1, sent: 30_000, decoded: 30_000 },
    dom: { nodes: over.nodes ?? 3_000, hidden: 1_800 },
    vitals: {
      lcpMs: 700,
      cls: 0.01,
      longTasksMs: kind === "throttled" ? 120 : null,
    },
    cdp: {
      nodes: 6_000,
      heapBytes: 30 * 1024 * 1024,
      scriptMs: 300,
      layoutMs: 40,
      styleMs: 30,
    },
    interaction:
      over.press === undefined
        ? null
        : {
            name: "toSchedule",
            eventMs: over.event === undefined ? over.press : over.event,
            shownMs: over.press + 300,
            requests: 9,
            waves: 2,
            cuts: [],
            rsc: { decoded: 200_000, brotli: 40_000 },
          },
    held: { sync: 1, prefetch: 4 },
    prefetch: null,
    sync: null,
    findings: [],
    notes: [],
  };
}

function screen(
  width: Width,
  samples: Load[],
  name = "pay.this",
): ScreenResult {
  return {
    kind: "screen",
    screen: name,
    path: "/clock/pay?month=2026-11",
    viewer: "accountant",
    width,
    pixels: { phone: 390, tablet: 820, desktop: 1440 }[width],
    benchmark: {
      ms: 40,
      throttledMs: width === "phone" ? 160 : null,
      throttled6Ms: width === "phone" ? 240 : null,
    },
    samples,
    screenshot: `screens/${name}-${width}.png`,
    interaction: null,
    notPressed: null,
    baseline: false,
    agreements: [],
    statements: null,
  };
}

const warm = (over: Parameters<typeof load>[0] = {}) =>
  [1, 2, 3].map((sample) => load({ ...over, sample }));
const throttled = (ready: number) =>
  [4, 5, 6].map((sample) => load({ kind: "throttled", sample, ready }));

describe("the table's rows", () => {
  it("reads each number from its samples, with its band", () => {
    const rows = metricRows([
      screen("phone", [...warm(), ...throttled(2_100)]),
      screen("desktop", warm({ ready: 1_000 })),
    ]);
    const find = (width: Width, metric: string, from = "warm") =>
      rows.find(
        (r) => r.width === width && r.metric === metric && r.from === from,
      );
    // The phone is judged ready on its throttled samples, the desktop on its warm ones.
    expect(find("phone", "ready", "throttled")).toMatchObject({
      samples: 3,
      median: 2_100,
      fine: 3_000,
      broken: 6_000,
      band: "ok",
    });
    expect(find("phone", "ready")).toMatchObject({ band: null, fine: null });
    expect(find("desktop", "ready")).toMatchObject({ fine: 1_500, band: "ok" });
    // Server time only from the unthrottled samples, at /clock/pay's band:
    // the page's own number, judged once, at the widest width that has it.
    expect(find("phone", "serverEnd", "throttled")).toBeUndefined();
    expect(find("desktop", "serverEnd")).toMatchObject({
      median: 600,
      fine: 1_500,
      broken: 4_000,
      band: "ok",
    });
    expect(find("phone", "serverEnd")).toMatchObject({
      median: 600,
      fine: null,
      band: null,
    });
    // Reported without a band.
    expect(find("desktop", "auth")).toMatchObject({ median: 2, band: null });
    expect(find("desktop", "messagesBrotli")).toMatchObject({ median: 77_000 });
  });

  it("carries each band's reason, in both languages, and whether it is a first guess", () => {
    const rows = metricRows([
      screen("phone", [...warm(), ...throttled(2_100)]),
    ]);
    const find = (metric: string, from = "warm") =>
      rows.find((r) => r.metric === metric && r.from === from);
    const ready = bandFor("ready", "pay.this", "phone", "throttled");
    expect(find("ready", "throttled")).toMatchObject({
      reason: ready?.reason,
      firstGuess: false,
    });
    expect(find("ready", "throttled")?.reason?.he).toMatch(/[א-ת]/);
    expect(find("ready", "throttled")?.reason?.en).toContain("LCP");
    expect(find("domNodes")).toMatchObject({ firstGuess: true });
    // A number only reported has neither.
    expect(find("auth")).toMatchObject({ reason: null, firstGuess: null });
    expect(find("ready")).toMatchObject({ reason: null, firstGuess: null });
    // And result.json keeps them.
    const result = resultOf(
      [screen("phone", [...warm(), ...throttled(2_100)])],
      [],
      {
        id: "r",
        commit: "c",
        branch: "b",
        date: "d",
        runner: { os: "", cpus: 1, cpuModel: "", memoryGb: 1 },
      },
      TITLES,
    );
    expect(result.rows.find((r) => r.metric === "rows")?.reason?.he).toContain(
      "26,000",
    );
  });

  it("gives each width its worst band", () => {
    const rows = metricRows([
      screen("phone", throttled(2_100)),
      screen("tablet", warm({ ready: 2_000 })),
      screen("desktop", warm({ ready: 3_500 })),
    ]);
    expect(verdictsOf(rows, "pay.this")).toEqual({
      phone: "ok",
      tablet: "slow",
      desktop: "broken",
    });
    expect(verdictsOf(rows, "pay.last")).toEqual({});
  });

  it("judges the page's own numbers once, from the widest width, and counts them at every width the screen was measured at", () => {
    // The same page goes to every width: the desktop's 53,000 rows are the
    // phone's too, though the phone takes no unthrottled sample.
    const rows = metricRows([
      screen("phone", throttled(2_100)),
      screen("tablet", warm({ requests: 40 })),
      screen("desktop", warm({ rows: 53_000 })),
    ]);
    const find = (width: Width, metric: string) =>
      rows.find(
        (r) => r.width === width && r.metric === metric && r.from === "warm",
      );
    expect(find("desktop", "rows")).toMatchObject({ band: "broken" });
    // The tablet's are reported, not judged a second time.
    expect(find("tablet", "requests")).toMatchObject({
      median: 40,
      band: null,
    });
    expect(find("tablet", "rows")).toMatchObject({ band: null });
    expect(verdictsOf(rows, "pay.this")).toEqual({
      phone: "broken",
      tablet: "broken",
      desktop: "broken",
    });
    expect(lineOf("pay.this", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: שבור בטלפון, בטאבלט ובמחשב. מוכן אחרי 2.1 שניות בטלפון. הכי רחוק מהיעד: שורות שנקראו בכל מכשיר, 53,000 (תקין עד 5,000).",
    );
    expect(lineOf("pay.this", rows, TITLES.en, "en")).toContain(
      "Farthest from its band: rows read on every device, 53,000",
    );
    // Without a desktop, the tablet's are judged; a width the screen was
    // not measured at gets no verdict from them.
    const noDesktop = metricRows([
      screen("tablet", warm({ requests: 40 }), "pay.last"),
    ]);
    expect(verdictsOf(noDesktop, "pay.last")).toEqual({ tablet: "slow" });
  });
});

describe("the Hebrew line for a screen", () => {
  it("joins as Hebrew does, and as English does", () => {
    expect(joinList(["בטלפון"], "he")).toBe("בטלפון");
    expect(joinList(["בטלפון", "במחשב"], "he")).toBe("בטלפון ובמחשב");
    expect(joinList(["בטלפון", "בטאבלט", "במחשב"], "he")).toBe(
      "בטלפון, בטאבלט ובמחשב",
    );
    expect(joinList(["a", "b", "c"], "en")).toBe("a, b and c");
    expect(joinList([], "en")).toBe("");
  });

  it("says time in seconds, counts and sizes as a person reads them", () => {
    expect(duration(2_140, "he")).toBe("2.1 שניות");
    expect(duration(1_020, "he")).toBe("שנייה אחת");
    // Under a second in milliseconds, so a fast number never reads 0.0.
    expect(duration(40, "he")).toBe("40ms");
    expect(formatValue(40, "ms", "he")).toBe("40ms");
    expect(formatValue(12.4, "ms", "en")).toBe("12 ms");
    expect(duration(800, "en")).toBe("800 ms");
    expect(duration(999.6, "he")).toBe("שנייה אחת");
    expect(formatValue(53_000, "count", "he")).toBe("53,000");
    expect(formatValue(150 * 1024, "bytes", "he")).toBe("150KB");
    expect(formatValue(3 * 1024 * 1024, "bytes", "en")).toBe("3.0 MB");
  });

  it("says fine everywhere in one group, with the phone's time", () => {
    const rows = metricRows([
      screen("phone", [...warm(), ...throttled(2_140)]),
      screen("tablet", warm()),
      screen("desktop", warm()),
    ]);
    expect(lineOf("pay.this", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: תקין בטלפון, בטאבלט ובמחשב. מוכן אחרי 2.1 שניות בטלפון.",
    );
    expect(lineOf("pay.this", rows, TITLES.en, "en")).toBe(
      "Hours for payroll, this month: fine on the phone, on the tablet and on the desktop. Ready after 2.1 seconds on the phone.",
    );
  });

  it("groups the widths by band, in their order, and names the number farthest past its band", () => {
    // The desktop's 40 requests, the page's own, count at every width; the
    // tablet's ready is its own.
    const rows = metricRows([
      screen("phone", throttled(2_100), "pay.last"),
      screen("tablet", warm({ ready: 3_500 }), "pay.last"),
      screen("desktop", warm({ requests: 40 }), "pay.last"),
    ]);
    expect(lineOf("pay.last", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש שעבר (סגור): איטי בטלפון ובמחשב, שבור בטאבלט. מוכן אחרי 2.1 שניות בטלפון. הכי רחוק מהיעד: מוכן על המסך בטאבלט, 3.5 שניות (תקין עד 1.5 שניות).",
    );
  });

  it("names the number farthest past its band by how far, not by its place in the table", () => {
    // The phone's throttled ready comes first in the table, 3.5 s against
    // 3 s (×1.2); the desktop's rows, 25,000 against 5,000 (×5), are farther.
    const rows = metricRows([
      screen("phone", [...warm(), ...throttled(3_500)]),
      screen("desktop", warm({ rows: 25_000 })),
    ]);
    const past = rows.filter((row) => row.band === "slow");
    expect(past.map((row) => row.metric)).toEqual(["ready", "rows"]);
    expect(lineOf("pay.this", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: איטי בטלפון ובמחשב. מוכן אחרי 3.5 שניות בטלפון. הכי רחוק מהיעד: שורות שנקראו בכל מכשיר, 25,000 (תקין עד 5,000).",
    );
  });

  it("says where the farthest number was read, so two ready times never read as one", () => {
    // The 300 run's line: the phone's throttled ready (×18 its band) beside
    // the desktop's warm one (×29), which had no width to tell them apart.
    const rows = metricRows([
      screen("phone", [...warm(), ...throttled(54_000)]),
      screen("desktop", warm({ ready: 43_800 })),
    ]);
    expect(lineOf("pay.this", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: שבור בטלפון ובמחשב. מוכן אחרי 54.0 שניות בטלפון. הכי רחוק מהיעד: מוכן על המסך במחשב, 43.8 שניות (תקין עד 1.5 שניות).",
    );
    expect(lineOf("pay.this", rows, TITLES.en, "en")).toBe(
      "Hours for payroll, this month: broken on the phone and on the desktop. Ready after 54.0 seconds on the phone. Farthest from its band: ready on screen on the desktop, 43.8 seconds (fine up to 1.5 seconds).",
    );
    // And the throttled phone's own, said as throttled.
    const phone = metricRows([
      screen("phone", [...warm(), ...throttled(3_500)]),
    ]);
    expect(lineOf("pay.this", phone, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: איטי בטלפון. מוכן אחרי 3.5 שניות בטלפון. הכי רחוק מהיעד: מוכן על המסך בטלפון המואט, 3.5 שניות (תקין עד 3.0 שניות).",
    );
    expect(lineOf("pay.this", phone, TITLES.en, "en")).toContain(
      "Farthest from its band: ready on screen on the throttled phone, 3.5 seconds (fine up to 3.0 seconds).",
    );
  });

  it("leaves the phone's time out when the phone wasn't measured, and says when nothing was", () => {
    const rows = metricRows([screen("desktop", warm({ ready: 2_000 }))]);
    expect(lineOf("pay.this", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש: איטי במחשב. הכי רחוק מהיעד: מוכן על המסך במחשב, 2.0 שניות (תקין עד 1.5 שניות).",
    );
    expect(lineOf("pay.last", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש שעבר (סגור): לא נמדד.",
    );
  });
});

describe("the run's result and its page", () => {
  const parts: Part[] = [
    {
      kind: "meta",
      seed: {
        version: "1",
        size: 300,
        months: 13,
        anchor: "2026-11-29T08:00:00.000Z",
        ms: 114_000,
        counts: { scale: { entries: 59_861 } },
        databaseMbAMonth: 10.5,
      },
      anchor: { date: "2026-11-29", weekday: 0, hour: 10 },
      versions: {
        node: "v22",
        chromium: "140",
        next: "16.4.6",
        postgres: "17",
      },
      database: {
        timeouts: {
          authenticator: "8s",
          authenticated: "8s",
          anon: "3s",
          service_role: null,
        },
        statements: null,
        logMinMessages: "warning",
      },
    },
    screen("phone", [...warm(), ...throttled(2_100)]),
    screen("tablet", warm()),
    screen("desktop", warm({ rows: 53_000 })),
    {
      kind: "write",
      write: "closeMonth",
      detail: "2026-10",
      ms: 4_200,
      actionMs: 3_900,
      done: true,
    },
    {
      kind: "cold",
      screen: "pay",
      viewer: "owner",
      month: "2026-09",
      load: load({ kind: "cold", sample: 0, serverEnd: 2_400 }),
    },
    { kind: "check", check: "sms", ok: true, detail: "0 codes" },
    {
      kind: "check",
      check: "outbound",
      ok: false,
      detail: "https://api.example.com\nhttps://other.example.com",
    },
  ];
  const run: Result["run"] = {
    id: "r",
    commit: "abc123",
    branch: "chat/measure-harness",
    date: "2026-11-29T08:30:00.000Z",
    runner: { os: "Linux", cpus: 4, cpuModel: "AMD EPYC", memoryGb: 16 },
  };

  it("puts every part together, checked, with a line in each language", () => {
    const result = resultOf(parts, ["desktop: x (failed)"], run, TITLES);
    expect(result.screens).toHaveLength(3);
    expect(result.writes).toHaveLength(1);
    expect(result.checks).toHaveLength(2);
    expect(result.lines).toEqual([
      expect.objectContaining({ screen: "pay.this" }),
    ]);
    // The desktop's rows are the page's own: every width's.
    expect(result.lines[0]?.he).toContain("שבור בטלפון, בטאבלט ובמחשב");
    expect(result.lines[0]?.en).toContain(
      "broken on the phone, on the tablet and on the desktop",
    );
    expect(result.skipped).toEqual([]);
    expect(result.failed).toEqual(["desktop: x (failed)"]);
  });

  it("writes the page in Hebrew: the line with its screenshots, the checks, the actions and the full table", () => {
    const result = resultOf(parts, [], run, TITLES);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain("# מדידה: עסק בדיקה של 300 איש");
    expect(page).toContain(`- **${result.lines[0]?.he}**`);
    // In summary.md each width links its picture, beside it in screens/.
    expect(page).toContain(
      "צילומים: [טלפון, 390](screens/pay.this-phone.png) · [טאבלט, 820](screens/pay.this-tablet.png) · [מחשב, 1440](screens/pay.this-desktop.png) (מספרים בדיוניים)",
    );
    expect(page).toContain("Pixel 7 מדומה");
    expect(page).toContain("לא נוצר אף קוד SMS: עבר");
    // A failure's detail on one line, so the list stays a list.
    expect(page).toContain(
      "השרת לא פנה לשום כתובת מחוץ למחשב: נכשל (https://api.example.com; https://other.example.com)",
    );
    expect(page).toContain("סגירת אוקטובר 2026 ממסך שעות לשכר: 4.2 שניות");
    // The route's first load, apart from the samples, which are all warm.
    expect(page).toContain(
      "- שעות לשכר, הבעלים, ספטמבר 2026 לפני שנסגר: השרת 2.4 שניות",
    );
    expect(result.rows.every((row) => row.screen !== "pay")).toBe(true);
    expect(page).toContain("נבנה ב-114.0 שניות, כ-10.5MB בחודש במסד");
    const table = page
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| ---"));
    // The head and a row for each number.
    expect(table).toHaveLength(1 + result.rows.length);
    // Folded behind its title, the lines and checks above it; a blank line
    // after the title, or GitHub draws the table as text.
    expect(page).toContain(
      "<details>\n<summary>הטבלה המלאה</summary>\n\n| מסך | מי |",
    );
    expect(page.indexOf("<details>")).toBeGreaterThan(
      page.indexOf("בדיקות שחייבות לעבור"),
    );
    expect(page.trimEnd().endsWith("</details>")).toBe(true);
    expect(page).toMatch(/\|\n\n<\/details>/);
    expect(page).not.toContain("## הטבלה המלאה");
    expect(table[0]).toContain("| מסך | מי | רוחב | מדד |");
    expect(
      table.some(
        (line) =>
          line.includes("שורות שנקראו") &&
          line.includes("מחשב, 1440") &&
          line.includes("53,000") &&
          line.includes("שבור"),
      ),
    ).toBe(true);
    expect(page).not.toContain("!");
  });

  it("writes each Today and pay load's requests, by kind, its rows, its longest chain and its slowest, folded before the full table (F6)", () => {
    const result = resultOf(parts, [], run, TITLES);
    const lines = requestLines(result, TITLES.he, "he");
    // The first plain sample at each width that has one, in the widths' order.
    expect(lines.filter((line) => line.startsWith("- "))).toEqual([
      "- שעות לשכר, החודש, טלפון, 390: 12 בקשות, 3 גלים, 1,200 שורות.",
      "- שעות לשכר, החודש, טאבלט, 820: 12 בקשות, 3 גלים, 1,200 שורות.",
      "- שעות לשכר, החודש, מחשב, 1440: 12 בקשות, 3 גלים, 53,000 שורות.",
    ]);
    expect(lines).toContain("  לפי סוג: table:time_entries ×10, auth:user ×2.");
    expect(lines).toContain("  השורות לפי סוג: table:time_entries 53,000.");
    // A read's pages one after another, folded, with the gaps inside.
    expect(lines).toContain(
      "  השרשרת הארוכה (3): auth:user 10ms → table:time_entries ×2 230ms (+5ms).",
    );
    expect(lines).toContain("  האיטיות ביותר: table:time_entries 120ms.");
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(
      "<details>\n<summary>הבקשות של כל טעינה, אחת אחת (היום ושעות לשכר)</summary>\n\n",
    );
    expect(page.indexOf("הבקשות של כל טעינה")).toBeLessThan(
      page.indexOf("<summary>הטבלה המלאה</summary>"),
    );
    expect(summaryOf(result, TITLES, "en")).toContain(
      "The longest chain (3): auth:user 10 ms → table:time_entries ×2 230 ms (+5 ms).",
    );
    // No Today or pay screen, no section.
    const other = resultOf(
      [screen("desktop", warm(), "team")],
      [],
      run,
      TITLES,
    );
    expect(requestLines(other, TITLES.he, "he")).toEqual([]);
    expect(summaryOf(other, TITLES, "he")).not.toContain("הבקשות של כל טעינה");
  });

  it("folds a run of the same read in the chain into one link", () => {
    expect(
      foldedChain([
        { name: "table:profiles", ms: 12, gap: 0 },
        { name: "table:time_entries", ms: 30, gap: 4 },
        { name: "table:time_entries", ms: 31, gap: 2 },
        { name: "rpc:x", ms: 5, gap: 0 },
        { name: "table:time_entries", ms: 9, gap: 1 },
      ]),
    ).toEqual([
      { name: "table:profiles", times: 1, ms: 12, gap: 0 },
      { name: "table:time_entries", times: 2, ms: 61, gap: 6 },
      { name: "rpc:x", times: 1, ms: 5, gap: 0 },
      { name: "table:time_entries", times: 1, ms: 9, gap: 1 },
    ]);
  });

  it("names the screenshots without a link on the job's page in GitHub, where a relative one leads nowhere", () => {
    const result = resultOf(parts, [], run, TITLES);
    const github = summaryOf(result, TITLES, "he", "github");
    expect(github).toContain(
      "צילומים: טלפון, 390 · טאבלט, 820 · מחשב, 1440, בקישור לצילומים בסוף הדף (מספרים בדיוניים)",
    );
    expect(github).not.toMatch(/\]\(screens\//);
    expect(github).not.toContain("screens/");
    // Everything else as summary.md has it.
    const file = summaryOf(result, TITLES, "he");
    const apart = (page: string) =>
      page
        .split("\n")
        .filter((line) => !line.includes("צילומים:"))
        .join("\n");
    expect(apart(github)).toBe(apart(file));
    expect(summaryOf(result, TITLES, "en", "github")).toContain(
      "Screenshots: phone, 390 · tablet, 820 · desktop, 1440, in the screenshots' link at the end of the page",
    );
  });

  it("takes the screen's title from the app's words, and its key when they don't read, so a page is written", () => {
    expect(titlesOf()).toEqual({ he: "שעות לשכר", en: expect.any(String) });
    expect(
      titlesOf(() => {
        throw new Error("app.pay.title: Required");
      }),
    ).toEqual({ he: "app.pay.title", en: "app.pay.title" });
  });

  it("says which tests did not pass or run", () => {
    const page = summaryOf(
      resultOf(parts, ["tablet: /clock/pay (skipped)"], run, TITLES),
      TITLES,
    );
    expect(page).toContain(
      "בדיקות שלא עברו או לא רצו: tablet: /clock/pay (skipped)",
    );
  });

  /** A test as the reporter reads it at the end. */
  const seen = (
    title: string,
    outcome: ReturnType<TestCase["outcome"]>,
    statuses: string[],
  ) =>
    ({
      title,
      outcome: () => outcome,
      parent: { project: () => ({ name: "phone" }) },
      results: statuses.map((status) => ({ status })),
    }) as unknown as TestCase;

  it("says the run stopped when it failed before its first test, so the page never reads as whole", () => {
    // The app's /sign-in never answered: no test, Playwright's own error.
    const error = errorLine({
      message:
        "\u001b[31mError: Timed out waiting 120000ms from config.webServer.\u001b[39m\n    at stack",
    });
    expect(error).toBe(
      "Error: Timed out waiting 120000ms from config.webServer.",
    );
    const failed = failedOf([], [], "failed", error ? [error] : []);
    expect(failed).toEqual([
      "ההרצה נעצרה לפני הבדיקה הראשונה (failed): Error: Timed out waiting 120000ms from config.webServer.",
    ]);
    const result = resultOf([], failed, run, TITLES);
    expect(result.failed).toHaveLength(1);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(
      "בדיקות שלא עברו או לא רצו: ההרצה נעצרה לפני הבדיקה הראשונה (failed): Error: Timed out",
    );
    // No empty heading or table around it.
    expect(page).not.toContain("## המסכים");
    expect(page).not.toContain("## בדיקות שחייבות לעבור");
    expect(page).not.toContain("<details>");
    expect(page).not.toContain("!");
    // In English as in Hebrew, and without Playwright's words.
    expect(stopLine("timedout", false, [], "en")).toBe(
      "the run stopped before its first test (timedout): Playwright gave no reason",
    );
  });

  it("says so too when every test passed but the run failed, and nothing when it passed", () => {
    const passed = [seen("guards", "expected", ["passed"])];
    expect(failedOf(passed, [], "failed", ["Error: worker teardown"])).toEqual([
      "ההרצה נכשלה (failed) בלי שבדיקה נכשלה: Error: worker teardown",
    ]);
    expect(failedOf(passed, [], "passed", [])).toEqual([]);
    // A test that failed says it itself: no stop line beside it.
    expect(
      failedOf(
        [...passed, seen("/clock/pay", "unexpected", ["failed"])],
        [],
        "failed",
        ["Error: x"],
      ),
    ).toEqual(["phone: /clock/pay (failed)"]);
    expect(
      failedOf([seen("/clock/pay", "skipped", [])], [], "failed", []),
    ).toEqual(["phone: /clock/pay (did not run)"]);
  });
});

describe("part 2a's numbers and the list of what is שבור", () => {
  it("reads the press, the long tasks and the heap where their bands are, the rest reported", () => {
    const rows = metricRows([
      screen("phone", [
        load({ kind: "throttled", sample: 1, ready: 2_000, press: 350 }),
      ]),
      screen("desktop", [load({ sample: 1, press: 60 })]),
    ]);
    const find = (width: Width, metric: string, from = "warm") =>
      rows.find(
        (r) => r.width === width && r.metric === metric && r.from === from,
      );
    expect(find("phone", "interaction", "throttled")).toMatchObject({
      median: 350,
      fine: 200,
      broken: 500,
      band: "slow",
    });
    expect(find("desktop", "interaction")).toMatchObject({ band: null });
    expect(find("phone", "longTasks", "throttled")).toMatchObject({
      median: 120,
      band: "ok",
    });
    expect(find("phone", "heap", "throttled")).toMatchObject({
      fine: 60 * 1024 * 1024,
      band: "ok",
      firstGuess: true,
    });
    expect(find("desktop", "heap")).toMatchObject({ band: "ok" });
    expect(find("desktop", "navigationRsc")).toMatchObject({
      median: 40_000,
      fine: 100 * 1024,
      band: "ok",
    });
    expect(find("desktop", "lcp")).toMatchObject({ median: 700, band: null });
    expect(find("desktop", "cls")).toMatchObject({ unit: "score", band: null });
    expect(formatValue(0.012, "score", "he")).toBe("0.01");
    // The phone has no warm sample: its numbers are what it feels.
    expect(find("phone", "requests")).toBeUndefined();
    expect(verdictsOf(rows, "pay.this")).toEqual({
      phone: "slow",
      desktop: "ok",
    });
  });

  it("takes a screen's data beyond the same viewer's /me, at its width or the desktop's", () => {
    expect(meOf("worker")).toBe("me");
    expect(meOf("owner")).toBe("me.owner");
    const screens = [
      {
        ...screen("desktop", [load({ data: 50_000 })], "team"),
        viewer: "owner",
      },
      {
        ...screen("tablet", [load({ data: 48_000 })], "team"),
        viewer: "owner",
      },
      {
        ...screen("desktop", [load({ data: 9_000 })], "me.owner"),
        viewer: "owner",
        baseline: true,
      },
      {
        ...screen("desktop", [load({ data: 20_000 })], "schedule"),
        viewer: "worker",
      },
    ];
    const measured = metricRows(screens);
    const derived = derivedRows(screens, measured);
    expect(derived.map((row) => [row.screen, row.width, row.median])).toEqual([
      ["team", "desktop", 41_000],
      ["team", "tablet", 39_000],
    ]);
    // The worker's /me wasn't measured here: no row rather than a wrong one.
    expect(derived.some((row) => row.screen === "schedule")).toBe(false);
    expect(derived.every((row) => row.band === null)).toBe(true);
  });

  it("lists what is שבור, the screen farthest past its line first, its numbers in words", () => {
    const rows = metricRows([
      screen("desktop", warm({ rows: 47_603, serverEnd: 44_000 }), "pay.this"),
      screen("desktop", warm({ requests: 70 }), "build"),
      screen("desktop", warm(), "team"),
    ]);
    const broken = brokenOf(rows, TITLES);
    expect(broken.map((one) => one.screen)).toEqual(["pay.this", "build"]);
    // 44 s against 4 s (×11) before 47,603 rows against 30,000 (×1.6).
    expect(broken[0]?.score).toBe(11);
    expect(broken[0]?.rows.map((row) => row.metric)).toEqual([
      "serverEnd",
      "rows",
    ]);
    // The page's own numbers, the same on every device.
    expect(broken[0]?.he).toBe(
      "שעות לשכר, החודש: השרת עד סוף התשובה בכל מכשיר, 44.0 שניות (שבור מעל 4.0 שניות); שורות שנקראו בכל מכשיר, 47,603 (שבור מעל 30,000)",
    );
    expect(broken[1]?.en).toBe(
      "building next week: Supabase requests on every device, 70 (broken past 60)",
    );
    expect(
      brokenOf(metricRows([screen("desktop", warm(), "team")]), TITLES),
    ).toEqual([]);
  });

  it("puts the list on the page after the screens, with the press under each line and no line for a baseline", () => {
    const parts: Part[] = [
      {
        ...screen("desktop", warm({ requests: 70, press: 80 }), "build"),
        interaction: "bigShift",
      },
      screen(
        "phone",
        [
          load({ kind: "throttled", sample: 1 }),
          load({ kind: "throttled6", sample: 2 }),
        ],
        "build",
      ),
      {
        ...screen("desktop", warm(), "me.owner"),
        viewer: "owner",
        baseline: true,
      },
    ];
    const run: Result["run"] = {
      id: "r",
      commit: "c",
      branch: "b",
      date: "d",
      runner: { os: "", cpus: 4, cpuModel: "x", memoryGb: 16 },
    };
    const result = resultOf(parts, [], run, TITLES);
    expect(result.lines.map((line) => line.screen)).toEqual(["build"]);
    expect(result.broken.map((one) => one.screen)).toEqual(["build"]);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(
      "  הלחיצה שנמדדה: פתיחת המשמרת הגדולה של היום הראשון",
    );
    expect(page).toContain("## מה שבור, לפי הסדר של התיקונים");
    expect(page).toContain(
      "1. בניית השבוע הבא: בקשות ל-Supabase בכל מכשיר, 70 (שבור מעל 60)",
    );
    expect(page.indexOf("## מה שבור")).toBeGreaterThan(
      page.indexOf("## המסכים"),
    );
    expect(page).not.toContain("- **הפרופיל, אצל הבעלים");
    // The baseline is in the table all the same.
    expect(page).toMatch(/\| הפרופיל, אצל הבעלים \| הבעלים \|/);
    // The samples each width took, and the benchmark the phone's times are read against.
    expect(page).toContain("נמדדו 3 פעמים");
    expect(page).toContain(
      "מבחן המעבד של ההרצה: 40ms במחשב, 160ms בטלפון פי 4 ו-240ms פי 6.",
    );
    expect(page).not.toContain("!");
    expect(keySamplesOf(result.screens)).toBe(3);
    expect(benchLine([screen("desktop", warm())], "en")).toBeNull();
  });

  it("says nothing is שבור when nothing is", () => {
    const result = resultOf(
      [screen("desktop", warm(), "team")],
      [],
      {
        id: "r",
        commit: "c",
        branch: "b",
        date: "d",
        runner: { os: "", cpus: 1, cpuModel: "", memoryGb: 1 },
      },
      TITLES,
    );
    expect(summaryOf(result, TITLES, "he")).toContain(
      "אף מסך ואף פעולה לא שבורים.",
    );
  });

  it("puts a write past its broken line in the same list, by its own name and its distance past it", () => {
    const run = {
      id: "r",
      commit: "c",
      branch: "b",
      date: "d",
      runner: { os: "", cpus: 1, cpuModel: "", memoryGb: 1 },
    };
    const write = (ms: number, bodyKb: number): Part => ({
      kind: "write",
      write: "publish",
      detail: "2026-11-29",
      ms,
      actionMs: null,
      done: true,
      measure: {
        delayMs: 0,
        requests: 40,
        waves: 6,
        bodyBytes: bodyKb * 1024,
        answerBytes: null,
        sentBytes: null,
        samplesMs: [],
        lines: { "schedule.published": 299 },
        pushing: 0,
        deliveries: 0,
        sms: 0,
        counts: {},
        peakRssBytes: null,
        lockWaits: null,
        deadlocks: null,
        heldMs: null,
        notes: [],
      },
    });
    // Publishing at 12.5 s (broken past 5 s: 2.5 times) and its body of
    // 900 KB (broken past 800 KB), beside a screen with nothing broken.
    const result = resultOf(
      [screen("desktop", warm(), "team"), write(12_500, 900)],
      [],
      run,
      TITLES,
    );
    expect(result.broken).toHaveLength(1);
    expect(result.broken[0]).toMatchObject({ screen: "publish", score: 2.5 });
    expect(result.broken[0]?.rows.map((row) => row.metric)).toEqual([
      "ms",
      "bodyBytes",
    ]);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(
      "1. פרסום השבוע הבא לכל הצוות: הזמן במחשב, 12.5 שניות (שבור מעל 5.0 שניות); גוף הפעולה במחשב, 900KB (שבור מעל 800KB)",
    );
    expect(page).not.toContain("אף מסך ואף פעולה לא שבורים.");
    expect(summaryOf(result, TITLES, "en")).toContain(
      "1. publishing next week to the whole staff: the time on the desktop",
    );
    // Its body alone past the line, and then nothing.
    expect(
      resultOf([write(1_500, 900)], [], run, TITLES).broken.map(
        (one) => one.screen,
      ),
    ).toEqual(["publish"]);
    expect(resultOf([write(1_500, 10)], [], run, TITLES).broken).toEqual([]);
  });

  it("names a screen left out for time in the list of tests that did not run, by its name and width in Hebrew", () => {
    const why = outOfTimeLine("availability", "phone", TITLES.he);
    expect(why).toBe(
      "הזמינות של הצוות: לא נמדד בטלפון, כי לא נשאר לו זמן בהרצה (לכל רוחב יש חלק מהזמן, כדי שההרצה תיגמר בתוך הזמן שלה)",
    );
    const skipped = {
      title: "availability, as the scheduler",
      outcome: () => "skipped",
      parent: { project: () => ({ name: "phone" }) },
      annotations: [{ type: "skip", description: why }],
      results: [{ status: "skipped" }],
    } as unknown as TestCase;
    expect(failedOf([skipped], [], "passed", [])).toEqual([why]);
    expect(outOfTimeLine("pay.this", "desktop", TITLES.he)).toContain(
      "שעות לשכר, החודש: לא נמדד במחשב",
    );
  });

  const run: Result["run"] = {
    id: "r",
    commit: "c",
    branch: "b",
    date: "d",
    runner: { os: "", cpus: 4, cpuModel: "x", memoryGb: 16 },
  };

  it("says on a screen's line the widths left out for time, so a cut never reads as a width the screen isn't measured at", () => {
    const skip = (screen: string, width: Width, baseline = false): Part => ({
      kind: "skipped",
      screen,
      viewer: "scheduler",
      width,
      baseline,
    });
    const result = resultOf(
      [
        skip("availability", "phone"),
        skip("console.home", "phone"),
        { ...screen("tablet", warm(), "availability"), viewer: "scheduler" },
        { ...screen("desktop", warm(), "availability"), viewer: "scheduler" },
        skip("console.home", "tablet"),
        skip("console.home", "desktop"),
        skip("me.owner", "desktop", true),
      ],
      [],
      run,
      TITLES,
    );
    expect(result.skipped).toHaveLength(5);
    // In the plan's order, a screen cut at every width too; no line for a baseline.
    expect(result.lines.map((line) => line.screen)).toEqual([
      "availability",
      "console.home",
    ]);
    expect(result.lines[0]?.he).toBe(
      "הזמינות של הצוות: תקין בטאבלט ובמחשב. לא נמדד בטלפון, כי לא נשאר לו זמן בהרצה.",
    );
    expect(result.lines[1]?.he).toBe(
      "הדף הראשי של הקונסולה: לא נמדד בטלפון, בטאבלט ובמחשב, כי לא נשאר לו זמן בהרצה.",
    );
    expect(result.lines[0]?.en).toBe(
      "the team's availability: fine on the tablet and on the desktop. Not measured on the phone: the run had no time left for it.",
    );
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(`- **${result.lines[1]?.he}**`);
    // And a pay screen with no phone by design says nothing of the phone.
    expect(
      lineOf(
        "pay.last",
        metricRows([screen("desktop", warm(), "pay.last")]),
        TITLES.he,
        "he",
      ),
    ).toBe("שעות לשכר, החודש שעבר (סגור): תקין במחשב.");
  });

  it("lists the screens in the plan's order, not in the order their parts came: the pay screens together, the swaps after 2 to 20", () => {
    // As the projects hand them over: the phone first, where last month's
    // pay, the owner's and the swaps aren't measured.
    const one = (width: Width, name: string) => screen(width, warm(), name);
    const result = resultOf(
      [
        one("phone", "pay.this"),
        one("phone", "build"),
        one("phone", "console.home"),
        one("tablet", "pay.this"),
        one("tablet", "pay.last"),
        one("tablet", "build"),
        one("desktop", "pay.this"),
        one("desktop", "pay.last"),
        one("desktop", "pay.owner"),
        one("desktop", "a.screen.no.plan.names"),
        one("desktop", "build"),
        one("desktop", "swaps"),
        { ...one("desktop", "me.owner"), baseline: true },
      ],
      [],
      run,
      TITLES,
    );
    expect(result.lines.map((line) => line.screen)).toEqual([
      "pay.this",
      "pay.last",
      "pay.owner",
      "build",
      "console.home",
      "swaps",
      "a.screen.no.plan.names",
    ]);
    const page = summaryOf(result, TITLES, "he");
    expect(page.indexOf("- **שעות לשכר, החודש שעבר")).toBeLessThan(
      page.indexOf("- **בניית השבוע הבא"),
    );
  });

  it("says under the line where a press was not measured and why, and names only a press a sample measured", () => {
    const result = resultOf(
      [
        {
          ...screen("phone", [load({ kind: "throttled" })], "clock"),
          viewer: "worker",
          notPressed: {
            interaction: "scan",
            stage: "press",
            why: "the circle punches without a code here",
          },
        },
        {
          ...screen("desktop", warm({ press: 40 }), "clock"),
          viewer: "worker",
          interaction: "scan",
        },
        {
          ...screen("phone", [load({ kind: "throttled" })], "chat.team.worker"),
          viewer: "worker",
          notPressed: {
            interaction: "older",
            stage: "shown",
            why: "page.waitForFunction: Timeout 60000ms exceeded.",
          },
        },
        {
          ...screen("tablet", warm(), "chat.team.worker"),
          viewer: "worker",
          notPressed: { interaction: "older", stage: "shown", why: "" },
        },
      ],
      [],
      run,
      TITLES,
    );
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain("  הלחיצה שנמדדה: פתיחת הסריקה");
    expect(page).toContain(
      "  הלחיצה לא נמדדה בטלפון: פתיחת הסריקה, כי לא היה אפשר ללחוץ (the circle punches without a code here)",
    );
    expect(page).not.toContain("הלחיצה שנמדדה: טעינת ההודעות הקודמות");
    expect(page).toContain(
      "  הלחיצה לא נמדדה בטלפון ובטאבלט: טעינת ההודעות הקודמות, כי התוצאה לא הופיעה על המסך (page.waitForFunction: Timeout 60000ms exceeded.)",
    );
    expect(summaryOf(result, TITLES, "en")).toContain(
      "  The press was not measured on the phone: opening the scan, because it could not be pressed (the circle punches without a code here)",
    );
    expect(page).not.toContain("!");
  });

  it("never reads a press the browser didn't report as a fine one: no INP row and no band, the verdict from the other numbers", () => {
    const pressed = (ready: number, events: (number | null)[]) =>
      events.map((event, i) =>
        load({ kind: "throttled", sample: i + 1, ready, press: 40, event }),
      );
    const rows = metricRows([
      screen("phone", pressed(4_000, [null]), "build"),
      screen("phone", pressed(2_000, [null, null, 520]), "clock"),
    ]);
    const find = (name: string, metric: string) =>
      rows.find(
        (r) =>
          r.screen === name &&
          r.width === "phone" &&
          r.metric === metric &&
          r.from === "throttled",
      );
    // No number, not 0: the INP band (200 / 500) is not drawn without one.
    expect(find("build", "interaction")).toBeUndefined();
    expect(
      rows.some((r) => r.screen === "build" && r.metric === "interaction"),
    ).toBe(false);
    // The press's other numbers are there, and the phone's verdict is the
    // ready time's, איטי, without the press.
    expect(find("build", "interactionShown")).toMatchObject({ median: 340 });
    expect(find("build", "ready")).toMatchObject({ band: "slow" });
    expect(verdictsOf(rows, "build")).toEqual({ phone: "slow" });
    // One number among nulls is the width's, from that one sample, which
    // the table's count says.
    expect(find("clock", "interaction")).toMatchObject({
      samples: 1,
      median: 520,
      band: "broken",
    });
  });

  it("says under the line where a measured press had no Event Timing number, and nothing where it had one", () => {
    const clock = (width: Width, events: (number | null)[]) => ({
      ...screen(
        width,
        events.map((event, i) =>
          load({
            kind: width === "phone" ? "throttled" : "warm",
            sample: i + 1,
            press: 40,
            event,
          }),
        ),
        "clock",
      ),
      viewer: "worker",
      interaction: "scan",
    });
    const parts = [
      clock("phone", [null, null]),
      clock("tablet", [null, 64]),
      clock("desktop", [null]),
    ];
    expect(parts.map(unreportedPress)).toEqual([true, false, true]);
    // A width with no press measured is notPressed's, not this line's.
    expect(
      unreportedPress({ ...screen("phone", [load({})]), interaction: null }),
    ).toBe(false);
    const result = resultOf(parts, [], run, TITLES);
    expect(summaryOf(result, TITLES, "he")).toContain(
      "  ללחיצה אין מספר עד שהדף ענה לה (INP) בטלפון ובמחשב: פתיחת הסריקה, כי לא הגיע עליה דיווח מהדפדפן (הוא מדווח רק מ-16ms), ולכן המצב שם בלי המספר הזה",
    );
    expect(summaryOf(result, TITLES, "en")).toContain(
      "  The press has no number until the page answered it (INP) on the phone and on the desktop: opening the scan, because no report of it came from the browser (it reports only from 16 ms), so the band there is without it",
    );
    const reported = resultOf([clock("tablet", [64])], [], run, TITLES);
    expect(summaryOf(reported, TITLES, "he")).not.toContain("ללחיצה אין מספר");
  });
});

describe("part 2b: against the database, the hosted estimate, the shift change and the comparison", () => {
  const run: Result["run"] = {
    id: "r",
    commit: "def456",
    branch: "chat/measure-checks",
    date: "2026-11-29T12:00:00.000Z",
    runner: { os: "Linux", cpus: 4, cpuModel: "AMD EPYC", memoryGb: 16 },
  };
  const meta = (size: number): Part => ({
    kind: "meta",
    seed: {
      version: "1",
      size,
      months: 13,
      anchor: "2026-11-29T08:00:00.000Z",
      ms: 114_000,
      counts: { scale: { memberships: 361, memberships_active: 301 } },
      databaseMbAMonth: 10.5,
    },
    anchor: { date: "2026-11-29", weekday: 0, hour: 10 },
    versions: { node: "v22", chromium: "140", next: "16.4.6", postgres: "17" },
    database: {
      timeouts: {
        authenticator: "8s",
        authenticated: "8s",
        anon: "3s",
        service_role: null,
      },
      statements: null,
      logMinMessages: "warning",
    },
  });
  const hosted = (kind: "hosted15" | "hosted40", serverEnd: number) => ({
    ...load({ kind, serverEnd }),
    delayMs: kind === "hosted40" ? 40 : 15,
  });
  const team = (
    width: Width,
    samples: Load[],
    over: Partial<ScreenResult> = {},
  ) => ({
    ...screen(width, samples, "team"),
    viewer: "owner",
    ...over,
  });

  it("judges the hosted estimate at 40 ms on the desktop, its band counted at every width, 15 ms beside it", () => {
    const screens = [
      team("phone", throttled(2_000)),
      team("desktop", [
        load({}),
        hosted("hosted15", 1_200),
        hosted("hosted40", 5_000),
      ]),
    ];
    const rows = metricRows(screens);
    const at = (metric: string, from: string) =>
      rows.find((row) => row.metric === metric && row.from === from);
    expect(at("hostedEnd", "hosted40")).toMatchObject({
      width: "desktop",
      median: 5_000,
      fine: 1_500,
      broken: 4_000,
      band: "broken",
    });
    expect(at("hostedEnd", "hosted15")).toMatchObject({
      median: 1_200,
      band: null,
    });
    // The arithmetic beside it, from the warm sample: 600 + 3 × 40.
    expect(at("sumHosted40", "warm")?.median).toBe(600 + 3 * 40);
    expect(at("sumHosted15", "warm")?.median).toBe(600 + 3 * 15);
    // No figure "without the auth server": the local stack checks a
    // session in the server itself, so it would be the same number.
    expect(rows.some((row) => /NoAuth/.test(row.metric))).toBe(false);
    // The phone, sent the same page, is שבור for it too.
    expect(verdictsOf(rows, "team").phone).toBe("broken");
    const result = resultOf([meta(300), ...screens], [], run, TITLES);
    const lines = hostedLines(result, TITLES.he, "he").join("\n");
    expect(lines).toContain("הערכה, לא מדידה");
    expect(lines).toContain(
      "- הצוות: 5.0 שניות ב-40ms ו-1.2 שניות ב-15ms. בחשבון: 720ms.",
    );
    // What the local stack does with a session, and what a hosted project
    // on the old JWT secret would add.
    expect(lines).toContain(
      "כאן הכניסה נבדקת בשרת עצמו, בלי סיבוב לשרת הכניסה",
    );
    expect(lines).toContain("JWT secret");
    expect(lines).not.toContain("בלי שרת הכניסה");
    // A best case for the database, and what is not in it.
    expect(lines).toContain("ההערכה מניחה מסד מהיר כמו זה של GitHub");
    expect(lines).toContain("איטי פי 2 עד 4");
    expect(lines).toContain("ה-pooler, ההפעלה הראשונה של Vercel");
    expect(hostedLines(result, TITLES.en, "en").join(" ")).toContain(
      "The estimate assumes a database as fast as the runner's",
    );
    // And the page's honest line, at its top.
    expect(summaryOf(result, TITLES, "he")).toContain(
      "והיא אופטימית: היא מניחה מסד מהיר כמו זה של GitHub",
    );
  });

  it("reports pg_stat_statements' calls and time a load, never its rows, never judged", () => {
    const rows = statementRows([
      team("desktop", warm(), {
        statements: {
          ok: true,
          loads: 3,
          calls: 90,
          rows: 3_000,
          ms: 300,
          top: [],
        },
      }),
      team("tablet", warm(), {
        statements: {
          ok: false,
          why: "pg_stat_statements is not in this database",
        },
      }),
    ]);
    expect(rows.map((row) => [row.metric, row.median, row.samples])).toEqual([
      ["dbCalls", 30, 3],
      ["dbMs", 100, 3],
    ]);
    expect(
      rows.every((row) => row.band === null && row.width === "desktop"),
    ).toBe(true);
  });

  it("says what each screen showed against the database, the silent cuts, the answers in one piece and the statements' state", () => {
    const cut = {
      ...load({}),
      supabase: {
        ...load({}).supabase,
        cuts: [{ name: "table:time_entries", range: "0-999/*" }],
        wholeJson: { "rpc:week_shifts": 90_000 },
      },
    };
    const result = resultOf(
      [
        meta(300),
        team("desktop", [cut], {
          agreements: [
            {
              name: "members",
              shown: 301,
              more: false,
              database: 301,
              items: null,
              differ: null,
              ok: true,
              note: "",
            },
            {
              name: "bell",
              shown: 99,
              more: true,
              database: 50,
              items: null,
              differ: null,
              ok: false,
              note: "",
            },
          ],
        }),
        {
          ...screen("desktop", [load({})], "lists.send"),
          agreements: [
            {
              name: "shiftPeople",
              shown: 1_300,
              more: false,
              database: 1_300,
              items: 200,
              differ: 0,
              ok: true,
              note: "",
            },
          ],
        },
      ],
      [],
      run,
      TITLES,
    );
    const lines = databaseLines(result, TITLES.he, "he").join("\n");
    expect(lines).toContain("- הצוות, האנשים בצוות: במסך 301, במסד 301. עבר");
    expect(lines).toContain("במסך יותר מ-99, במסד 50. נכשל");
    expect(lines).toContain(
      "- שליחת רשימה, האנשים בכל משמרת, בשליחת רשימה: 0 מתוך 200 שונים מהמסד",
    );
    expect(lines).toContain("max_rows לא חותך אותן");
    expect(lines).toContain(
      "חיתוך שקט, וזה מכשיל את ההרצה: הצוות: table:time_entries ענה על שורות 0-999/*",
    );
    expect(lines).toContain("rpc:week_shifts 88KB");
    expect(lines).toContain("pg_stat_statements: מאופס לפני כל טעינה רגילה");
    // What its statements hold beside the load's own reads.
    expect(lines).toContain("set_config ש-PostgREST מריץ לפני כל בקשה");
    expect(lines).toContain("הפעולה שהמסך שולח אחרי שעלה");
    expect(lines).toContain("authenticated 8s, anon 3s, service_role בלי");
    expect(lines).toContain("כותב ליומן שלו מרמה warning ומעלה");
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain("## מול המסד");
    expect(page).toContain("## הערכה לאתר המתארח");
    // Every check the run was to read and didn't, by why: never as passed.
    expect(lines).toContain(
      "אלה לא נבדקו מול המסד, ולכן אין מהן תשובה, לא עבר ולא נכשל: ",
    );
    expect(lines).toContain(
      "ההתראות, אצל מנהל, המספר בלשונית 'היום', מה שדורש טיפול (המסך לא נמדד במחשב בהרצה הזאת)",
    );
    expect(lines).not.toContain("הצוות, האנשים בצוות (");
    // A screen left out for time on the desktop says that, and a check its
    // screen was measured without says that.
    const left = resultOf(
      [
        meta(300),
        team("desktop", [load({})], {
          agreements: [
            {
              name: "members",
              shown: 301,
              more: false,
              database: 301,
              items: null,
              differ: null,
              ok: true,
              note: "",
            },
          ],
        }),
        {
          kind: "skipped",
          screen: "notifications",
          viewer: "scheduler",
          width: "desktop",
          baseline: false,
        },
        screen("desktop", [load({})], "build"),
      ],
      [],
      run,
      TITLES,
    );
    const leftLines = databaseLines(left, TITLES.he, "he").join("\n");
    expect(leftLines).toContain(
      "ההתראות, אצל מנהל, המספר בלשונית 'היום', מה שדורש טיפול (המסך לא נמדד במחשב, כי לא נשאר לו זמן)",
    );
    expect(leftLines).toContain(
      "בניית השבוע הבא, המשמרות של השבוע הבא (המסך נמדד במחשב, והבדיקה לא נקראה)",
    );
    expect(databaseLines(left, TITLES.en, "en").join("\n")).toContain(
      "the screen was not measured on the desktop: the run had no time left for it",
    );
    // A desktop test that failed after its first sample read the checks:
    // they are said as they came out, never as not measured; and with the
    // screen's own part, said once.
    const members = {
      name: "members",
      shown: 301,
      more: false,
      database: 300,
      items: null,
      differ: null,
      ok: false,
      note: "",
    };
    const kept: Part = {
      kind: "agreements",
      screen: "team",
      width: "desktop",
      agreements: [members],
    };
    const failed = databaseLines(
      resultOf(
        [meta(300), team("phone", throttled(2_000)), kept],
        ["desktop: team, as the owner (failed)"],
        run,
        TITLES,
      ),
      TITLES.he,
      "he",
    ).join("\n");
    expect(failed).toContain("- הצוות, האנשים בצוות: במסך 301, במסד 300. נכשל");
    expect(failed).not.toContain("הצוות, האנשים בצוות (");
    expect(failed).not.toContain(WORDS.he.summary.agreementNone);
    const whole = resultOf(
      [meta(300), team("desktop", [load({})], { agreements: [members] }), kept],
      [],
      run,
      TITLES,
    );
    expect(whole.unfinished).toEqual([]);
    expect(
      databaseLines(whole, TITLES.he, "he")
        .join("\n")
        .split("הצוות, האנשים בצוות: במסך 301").length - 1,
    ).toBe(1);
    // A list read item by item says its note, and with no shift ahead
    // still says that the embedded rows don't settle.
    const ahead = (items: number, note: string) =>
      resultOf(
        [
          meta(300),
          {
            ...screen("desktop", [load({})], "lists.send"),
            agreements: [
              {
                name: "shiftPeople",
                shown: 0,
                more: false,
                database: 0,
                items,
                differ: 0,
                ok: true,
                note,
              },
            ],
          },
        ],
        [],
        run,
        TITLES,
      );
    const empty = databaseLines(
      ahead(0, "no upcoming shift to read"),
      TITLES.he,
      "he",
    ).join("\n");
    expect(empty).toContain(
      "0 מתוך 0 שונים מהמסד (0 מול 0 בסך הכול, no upcoming shift to read). עבר",
    );
    expect(empty).toContain(WORDS.he.summary.embeddedNot);
    // A silent cut in a press, a prefetch or a sync is listed with the
    // load's: never "no silent cut" while the run fails on it.
    const pressCut = {
      ...load({ press: 200 }),
    };
    if (pressCut.interaction) {
      pressCut.interaction = {
        ...pressCut.interaction,
        cuts: [{ name: "table:shifts", range: "0-999/*" }],
      };
    }
    const prefetchCut = {
      ...load({ kind: "prefetch" }),
      prefetch: {
        requests: 1,
        slowestMs: 10,
        decoded: 10,
        supabase: 1,
        rows: 1_000,
        waves: 1,
        cuts: [{ name: "table:activity", range: "1000-1999/*" }],
      },
    };
    const pressed = databaseLines(
      resultOf(
        [meta(300), team("desktop", [pressCut, prefetchCut])],
        [],
        run,
        TITLES,
      ),
      TITLES.he,
      "he",
    ).join("\n");
    expect(pressed).not.toContain("אין חיתוך שקט");
    expect(pressed).toContain("הצוות: table:shifts ענה על שורות 0-999/*");
    expect(pressed).toContain("הצוות: table:activity ענה על שורות 1000-1999/*");
    // A sync's, the poll's and the moved one's each.
    const call = {
      status: 200,
      ms: 30,
      bytes: 10,
      requests: 1,
      rows: 1_000,
      waves: 1,
      cuts: [] as { name: string; range: string }[],
    };
    const syncCut = (which: "poll" | "moved") => ({
      ...load({}),
      sync: {
        poll: {
          ...call,
          cuts:
            which === "poll" ? [{ name: "table:poll", range: "0-999/*" }] : [],
        },
        pollFrom: "held" as const,
        moved: {
          ...call,
          cuts:
            which === "moved"
              ? [{ name: "table:moved", range: "0-999/*" }]
              : [],
        },
      },
    });
    for (const which of ["poll", "moved"] as const) {
      const synced = databaseLines(
        resultOf(
          [meta(300), team("desktop", [syncCut(which)])],
          [],
          run,
          TITLES,
        ),
        TITLES.he,
        "he",
      ).join("\n");
      expect(synced, which).not.toContain("אין חיתוך שקט");
      expect(synced, which).toContain(
        `הצוות: table:${which} ענה על שורות 0-999/*`,
      );
    }
    // The first load's and the shift change's, which are findings too.
    const cutLoad = (table: string) => ({
      ...load({ kind: "cold", sample: 0 }),
      supabase: {
        ...load({}).supabase,
        cuts: [{ name: table, range: "0-999/*" }],
      },
    });
    const elsewhere = (part: Part) =>
      databaseLines(
        resultOf(
          [meta(300), team("desktop", [load({})]), part],
          [],
          run,
          TITLES,
        ),
        TITLES.he,
        "he",
      ).join("\n");
    const cold = elsewhere({
      kind: "cold",
      screen: "pay",
      viewer: "owner",
      month: "2026-09",
      load: cutLoad("table:payroll_months"),
    });
    expect(cold).not.toContain("אין חיתוך שקט");
    expect(cold).toContain(
      "טעינה ראשונה מאז שהשרת עלה, שעות לשכר: table:payroll_months ענה על שורות 0-999/*",
    );
    const due = elsewhere({
      kind: "refresh",
      viewer: "lead",
      path: "/home",
      refreshes: 1,
      fromServer: 1,
      staff: 301,
      load: { ...cutLoad("table:time_entries"), kind: "due", sample: 1 },
      note: "",
    });
    expect(due).not.toContain("אין חיתוך שקט");
    expect(due).toContain(
      "תחילת משמרת: table:time_entries ענה על שורות 0-999/*",
    );
    // With no cut, it says so.
    const clean = resultOf(
      [meta(300), team("desktop", [load({})])],
      [],
      run,
      TITLES,
    );
    expect(databaseLines(clean, TITLES.he, "he").join("\n")).toContain(
      "אין חיתוך שקט",
    );
    // And the statements that could not be counted, why.
    const none = resultOf(
      [
        {
          ...(meta(300) as Extract<Part, { kind: "meta" }>),
          database: {
            timeouts: {},
            statements: "pg_stat_statements is not in this database",
            logMinMessages: null,
          },
        },
        team("desktop", [load({})]),
      ],
      [],
      run,
      TITLES,
    );
    expect(databaseLines(none, TITLES.he, "he").join("\n")).toContain(
      "pg_stat_statements לא זמין (pg_stat_statements is not in this database): המספרים של המונה עומדים לבד.",
    );
  });

  it("says the prefetches measured apart and the chat's two syncs", () => {
    const withPrefetch = {
      ...load({ kind: "prefetch" }),
      prefetch: {
        requests: 7,
        slowestMs: 420,
        decoded: 200 * 1024,
        supabase: 35,
        rows: 900,
        waves: 4,
        cuts: [],
      },
    };
    const withSync = {
      ...load({}),
      sync: {
        poll: {
          status: 204,
          ms: 30,
          bytes: 0,
          requests: 2,
          rows: 1,
          waves: 2,
          cuts: [],
        },
        pollFrom: "moved" as const,
        moved: {
          status: 200,
          ms: 250,
          bytes: 40 * 1024,
          requests: 6,
          rows: 300,
          waves: 3,
          cuts: [],
        },
      },
    };
    const result = resultOf(
      [meta(300), team("desktop", [withSync, withPrefetch])],
      [],
      run,
      TITLES,
    );
    expect(prefetchLines(result, TITLES.he, "he").join("\n")).toContain(
      "- הצוות: 7 בקשות, 200KB, הארוכה 420ms, ו-35 בקשות ל-Supabase",
    );
    expect(syncLine(result, "he")).toBe(
      "ברשימת הצ'אטים: בלי שינוי 30ms (204), בקשה כמו של הרשימה, עם הגרסה שחזרה בבקשה בלי גרסה, כי הרשימה שואלת בפעם הראשונה רק אחרי 30 שניות. אחרי שהגרסה זזה (בקשה בלי גרסה, בלי לכתוב כלום): 250ms (200), 40KB, 6 בקשות ל-Supabase.",
    );
    // The screen's own, when the load held one; and none at all.
    const withSyncAs = (sync: Sync) =>
      resultOf(
        [meta(300), team("desktop", [{ ...withSync, sync }])],
        [],
        run,
        TITLES,
      );
    expect(
      syncLine(withSyncAs({ ...withSync.sync, pollFrom: "held" }), "he"),
    ).toContain("בלי שינוי 30ms (204), הבקשה של המסך עצמו, כפי שנעצרה");
    expect(
      syncLine(
        withSyncAs({ ...withSync.sync, poll: null, pollFrom: null }),
        "he",
      ),
    ).toContain("בלי שינוי לא נשמע: המסך לא שאל בזמן הטעינה");
    const rows = metricRows(result.screens);
    expect(rows.find((row) => row.metric === "syncPoll")?.band).toBe("ok");
    expect(
      rows.find(
        (row) => row.metric === "prefetchRequests" && row.from === "prefetch",
      )?.median,
    ).toBe(7);
  });

  it("puts the shift change's refreshes from the server against the hosted limit, at 100 people and everyone in the business", () => {
    const due = {
      ...load({ kind: "due" }),
      supabase: { ...load({}).supabase, refreshes: 3, refreshesServer: 1 },
    };
    const at = (fromServer: number, staff: number) =>
      resultOf(
        [
          meta(300),
          team("desktop", [load({})]),
          {
            kind: "refresh",
            viewer: "lead",
            path: "/home",
            refreshes: 3,
            fromServer,
            staff,
            load: due,
            note: "",
          },
        ],
        [],
        run,
        TITLES,
      );
    // Three refreshes, one from the server: only that one counts against
    // the site's one limit, the browser's leave from each person's address.
    const result = at(1, 301);
    const line = refreshLine(result, "he") ?? "";
    expect(line).toContain("שלחה 3 בקשות חידוש, 1 מהן מהשרת");
    expect(line).toContain(`${REFRESH_LIMIT} ב-5 דקות`);
    expect(line).toContain(
      `בתחילת משמרת, מהשרת יוצאים ${SHIFT_CHANGE.toLocaleString("he-IL")},`,
    );
    expect(line).toContain(
      "כשכל מי שבעסק, 301 איש, פותח אותה תוך 5 דקות, 301.",
    );
    expect(line).toContain("זה מעבר למגבלה");
    expect(summaryOf(result, TITLES, "he")).toContain("## תחילת משמרת");
    // At the limit itself nothing else fits in those 5 minutes: never
    // "within"; below it, within.
    const limit = refreshLine(at(1, REFRESH_LIMIT), "he") ?? "";
    expect(limit).toContain(WORDS.he.summary.refreshAt);
    expect(limit).not.toContain(WORDS.he.summary.refreshFits);
    expect(refreshLine(at(1, REFRESH_LIMIT), "en")).toContain(
      "That is exactly the limit",
    );
    expect(refreshLine(at(1, REFRESH_LIMIT - 1), "he")).toContain(
      WORDS.he.summary.refreshFits,
    );
    expect(refreshLine(at(2, 200), "he")).toContain("זה מעבר למגבלה");
    // One that could not be measured says why.
    const none = resultOf(
      [
        meta(30),
        {
          kind: "refresh",
          viewer: "lead",
          path: "/home",
          refreshes: 0,
          fromServer: 0,
          staff: 30,
          load: null,
          note: "the shape has no shift lead",
        },
      ],
      [],
      run,
      TITLES,
    );
    expect(refreshLine(none, "he")).toBe(
      "תחילת משמרת לא נמדדה: the shape has no shift lead.",
    );
    // A load that sent no refresh measured nothing: never "within the limit".
    const unsent = resultOf(
      [
        meta(300),
        {
          kind: "refresh",
          viewer: "lead",
          path: "/home",
          refreshes: 0,
          fromServer: 0,
          staff: 300,
          load: load({ kind: "due" }),
          note: "the load sent no refresh: the session was not taken as due",
        },
      ],
      [],
      run,
      TITLES,
    );
    for (const lang of ["he", "en"] as const) {
      const line = refreshLine(unsent, lang) ?? "";
      expect(line).toContain(
        "the load sent no refresh: the session was not taken as due",
      );
      expect(line).not.toContain(WORDS[lang].summary.refreshFits);
    }
    expect(refreshLine(unsent, "he")).toMatch(/^תחילת משמרת לא נמדדה: /);
    const silent = unsent.refresh;
    expect(silent).not.toBeNull();
    if (silent) {
      expect(
        refreshLine({ ...unsent, refresh: { ...silent, note: "" } }, "en"),
      ).toBe("The shift change was not measured: the load sent no refresh.");
    }
  });

  it("compares with the baseline of its size, grows from the smaller one, and says the first guesses at 30", () => {
    const screens = [team("desktop", warm({ requests: 30, rows: 2_400 }))];
    const empty = resultOf([meta(300), ...screens], [], run, TITLES, {
      version: 1,
      sizes: {},
    });
    expect(empty.comparison.against).toBeNull();
    expect(empty.growth.from).toBeNull();
    const none = summaryOf(empty, TITLES, "he");
    expect(none).toContain("אין עדיין קו בסיס לגודל הזה");
    expect(none).toContain("אין עדיין בקו הבסיס גודל קטן יותר");
    const baseOf = (size: number, requests: number, rows: number) => ({
      commit: `c${size}`,
      branch: "main",
      date: "2026-11-28T10:00:00.000Z",
      runner: run.runner,
      seed: { version: "1", months: 13 },
      bench: { desktop: 40, phone: 160, phone6: 240 },
      anchor: { date: "2026-11-28", weekday: 6, hour: 10 },
      counts: { memberships: size === 30 ? 37 : 361 },
      rows: [
        {
          screen: "team",
          viewer: "owner",
          width: "desktop" as const,
          metric: "requests",
          unit: "count" as const,
          from: "warm" as const,
          samples: 3,
          median: requests,
        },
        {
          screen: "team",
          viewer: "owner",
          width: "desktop" as const,
          metric: "rows",
          unit: "count" as const,
          from: "warm" as const,
          samples: 3,
          median: rows,
        },
      ],
    });
    const baseline: Baseline = {
      version: 1,
      sizes: { "30": baseOf(30, 10, 240), "300": baseOf(300, 20, 2_400) },
    };
    const result = resultOf([meta(300), ...screens], [], run, TITLES, baseline);
    expect(result.comparison).toMatchObject({
      against: { commit: "c300", size: 300 },
      sameRunner: true,
      compared: 2,
    });
    expect(result.comparison.changes.map((one) => one.metric)).toEqual([
      "requests",
    ]);
    expect(result.growth.from).toEqual({
      size: 30,
      commit: "c30",
      date: "2026-11-28T10:00:00.000Z",
    });
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain("## מול קו הבסיס");
    expect(page).toContain("מול c300 מ-2026-11-28: 2 מספרים הושוו, ו-1 זזו");
    // Every number here is better lower: more requests is worse.
    expect(page).toContain(
      "- הצוות, בקשות ל-Supabase במחשב: הורע, היה 20, עכשיו 30",
    );
    // A write's counts are compared too, by its own name and words (part 3a).
    const publish: Part = {
      kind: "write",
      write: "publish",
      detail: "2026-11-29",
      ms: 2_000,
      actionMs: null,
      done: true,
      measure: {
        delayMs: 0,
        requests: 60,
        waves: null,
        bodyBytes: null,
        answerBytes: null,
        sentBytes: null,
        samplesMs: [],
        lines: {},
        pushing: 0,
        deliveries: 0,
        sms: 0,
        counts: {},
        peakRssBytes: null,
        lockWaits: null,
        deadlocks: null,
        heldMs: null,
        notes: [],
      },
    };
    const before = baseOf(300, 20, 2_400);
    const withWrite = resultOf(
      [meta(300), ...screens, publish],
      [],
      run,
      TITLES,
      {
        version: 1,
        sizes: {
          "300": {
            ...before,
            rows: [
              ...before.rows,
              {
                screen: "publish",
                viewer: "write",
                width: "desktop",
                metric: "requests",
                unit: "count",
                from: "warm",
                samples: 1,
                median: 40,
              },
            ],
          },
        },
      },
    );
    expect(summaryOf(withWrite, TITLES, "he")).toContain(
      "- פרסום השבוע הבא לכל הצוות, בקשות ל-Supabase במחשב: הורע, היה 40, עכשיו 60",
    );
    expect(page).toContain("## הצמיחה מ-30 ל-300 איש");
    // Where the 30 comes from, and that it is another commit than the run's.
    expect(page).toContain(
      "ה-30 איש הם של קו הבסיס: c30 מ-2026-11-28. זה commit אחר מזה של ההרצה הזאת (def456)",
    );
    const sameCommit = resultOf([meta(300), ...screens], [], run, TITLES, {
      version: 1,
      sizes: {
        "30": { ...baseOf(30, 10, 240), commit: run.commit },
        "300": baseOf(300, 20, 2_400),
      },
    });
    expect(summaryOf(sameCommit, TITLES, "he")).toContain(
      "ה-30 איש הם של קו הבסיס: def456 מ-2026-11-28.\n",
    );
    // The same kind of runner: nothing said of it. Another: the database's
    // time left out of the growth, and the page names both runners.
    expect(page).not.toContain("זמן המסד לא נקרא בצמיחה");
    const otherRunner = resultOf([meta(300), ...screens], [], run, TITLES, {
      version: 1,
      sizes: {
        "30": {
          ...baseOf(30, 10, 240),
          runner: { ...run.runner, cpuModel: "INTEL XEON 8573C" },
        },
      },
    });
    expect(otherRunner.growth.otherRunner).toBe("4 × INTEL XEON 8573C");
    expect(summaryOf(otherRunner, TITLES, "he")).toContain(
      "זמן המסד לא נקרא בצמיחה: ה-30 איש של קו הבסיס נמדדו על מחשב מסוג אחר (4 × INTEL XEON 8573C, וההרצה הזאת על 4 × AMD EPYC)",
    );
    expect(summaryOf(otherRunner, TITLES, "en")).toContain(
      "The database's time was not read for growth",
    );
    // Rows apart only by their kind of sample say which, and a number
    // that fell says it got better.
    const kinds = resultOf(
      [
        meta(300),
        team("desktop", [
          ...warm({ requests: 30, rows: 2_400 }),
          hosted("hosted15", 900),
          hosted("hosted40", 1_800),
        ]),
      ],
      [],
      run,
      TITLES,
      {
        version: 1,
        sizes: {
          "300": {
            ...baseOf(300, 30, 2_400),
            rows: [
              ...baseOf(300, 30, 2_400).rows,
              ...(["hosted15", "hosted40"] as const).map((from) => ({
                screen: "team",
                viewer: "owner",
                width: "desktop" as const,
                metric: "hostedEnd",
                unit: "ms" as const,
                from,
                samples: 1,
                median: 3_000,
              })),
            ],
          },
        },
      },
    );
    const kindsPage = summaryOf(kinds, TITLES, "he");
    expect(kindsPage).toContain("במחשב (15ms לכל בקשה): השתפר, היה 3.0 שניות");
    expect(kindsPage).toContain("במחשב (40ms לכל בקשה): השתפר, היה 3.0 שניות");
    // Another history: nothing compared, and the page says both.
    const otherHistory = resultOf([meta(300), ...screens], [], run, TITLES, {
      version: 1,
      sizes: {
        "300": { ...baseOf(300, 20, 2_400), seed: { version: "1", months: 6 } },
      },
    });
    expect(otherHistory.comparison).toMatchObject({
      compared: 0,
      changes: [],
      history: {
        before: { version: "1", months: 6 },
        now: { version: "1", months: 13 },
      },
    });
    expect(summaryOf(otherHistory, TITLES, "he")).toContain(
      "מול c300 מ-2026-11-28: לא הושוו, כי עסק הבדיקה נבנה עם היסטוריה אחרת: בקו הבסיס 6 חודשים (גרסת בנייה 1), ובהרצה הזאת 13 (גרסה 1).",
    );
    // Three times the requests is שבור by itself; the rows grew as the members.
    expect(page).toContain("הצוות, בקשות ל-Supabase: פי 3");
    expect(page).not.toContain("הצוות, שורות שנקראו: פי");
    // No first guesses but at 30.
    expect(result.firstGuesses).toEqual([]);
    const thirty = resultOf(
      [meta(30), team("desktop", warm({ nodes: 5_000 }))],
      [],
      run,
      TITLES,
      { version: 1, sizes: {} },
    );
    expect(
      thirty.firstGuesses.map((one) => [one.metric, one.wellInside]),
    ).toContainEqual(["domNodes", false]);
    expect(summaryOf(thirty, TITLES, "he")).toContain(
      "## הניחושים הראשונים, ב-30 איש",
    );
  });
});

describe("part 3b's page: the clock, the loads at once and the database alone", () => {
  const run: Result["run"] = {
    id: "r",
    commit: "abc123",
    branch: "chat/measure-clock",
    date: "2026-11-30T08:30:00.000Z",
    runner: { os: "Linux", cpus: 4, cpuModel: "AMD EPYC", memoryGb: 16 },
    part: "clock",
  };
  const meta: Part = {
    kind: "meta",
    seed: {
      version: "1",
      size: 300,
      months: 13,
      anchor: "2026-11-30T08:00:00.000Z",
      ms: 114_000,
      counts: { scale: { memberships: 361 } },
      databaseMbAMonth: 10.5,
    },
    anchor: { date: "2026-11-30", weekday: 1, hour: 10 },
    versions: { node: "v22", chromium: "140", next: "16.4.6", postgres: "17" },
    database: {
      timeouts: { authenticated: "8s", anon: "3s", service_role: null },
      statements: null,
      logMinMessages: "warning",
    },
  };
  const measure = (
    over: Partial<NonNullable<WriteResult["measure"]>>,
  ): NonNullable<WriteResult["measure"]> => ({
    delayMs: 0,
    requests: null,
    waves: null,
    bodyBytes: null,
    answerBytes: null,
    sentBytes: null,
    samplesMs: [],
    lines: {},
    pushing: 0,
    deliveries: 0,
    sms: 0,
    counts: {},
    peakRssBytes: null,
    lockWaits: null,
    deadlocks: null,
    heldMs: null,
    notes: [],
    ...over,
  });
  const plan = (over: Partial<PlanResult> = {}): PlanResult => ({
    kind: "plan",
    read: "payLast",
    viewer: "accountant",
    business: "scale",
    page: 27,
    pages: 27,
    returned: 431,
    examined: 27_431,
    ownRows: null,
    hit: 41_000,
    readBlocks: 0,
    planningMs: 1.2,
    executionMs: 6_400,
    helpers: { mode: "estimated", calls: 54_862, top: [] },
    scans: [
      {
        node: "Index Scan",
        relation: "time_entries",
        index: null,
        examined: 27_431,
      },
    ],
    timeoutMs: 8_000,
    rest: { status: 200, ms: 6_900, rows: 431, code: null },
    shape: { matches: true, differences: [], why: null },
    ...over,
  });
  const parts: Part[] = [
    meta,
    {
      kind: "write",
      write: "punchOne",
      detail: "/clock",
      ms: 1_200,
      actionMs: 300,
      done: true,
      measure: measure({
        samplesMs: [1_100, 1_200, 1_300],
        apartMs: { open: 9_000, decode: 800 },
      }),
    },
    {
      kind: "write",
      write: "burstToday",
      detail: "/home",
      ms: 34_000,
      actionMs: null,
      done: true,
      measure: measure({
        samplesMs: Array.from({ length: 100 }, (_, i) => 1_000 + i * 10),
        apartMs: { alone: 500 },
        counts: { sent: 100, errors: 0, peakActive: 9 },
      }),
    },
    {
      kind: "work",
      task: "station",
      done: 100,
      taps: 100,
      ms: 400_000,
      whole: 100,
      minutes: 6.7,
      capPerMinute: null,
      extra: { shareMs: 4_000, reviewLow: 11.7, reviewHigh: 16.7 },
      why: null,
    },
    plan(),
    plan({
      read: "neighbourFeed",
      viewer: "neighbourOwner",
      business: "neighbour",
      page: null,
      pages: null,
      returned: 41,
      examined: 90_000,
      ownRows: 3_000,
      executionMs: 30,
      rest: { status: 500, ms: 8_000, rows: null, code: "57014" },
      shape: {
        matches: false,
        differences: ["order: copied a, ran b"],
        why: null,
      },
    }),
    plan({
      read: "chatVersionWorker",
      viewer: "worker",
      page: null,
      pages: null,
      returned: 1,
      examined: 0,
      scans: [],
      executionMs: 2,
      rest: null,
      shape: { matches: null, differences: [], why: "noStatements" },
    }),
  ];

  it("says which job it is, and puts the clock and the loads at once under their own headings", () => {
    const result = resultOf(parts, [], run, TITLES);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain(WORDS.he.summary.partClock);
    expect(page).toContain("## השעון");
    expect(page).toContain("## בבת אחת");
    expect(page).not.toContain(`## ${WORDS.he.summary.writes}\n`);
    expect(page.indexOf("החתמה אחת בטלפון המואט")).toBeGreaterThan(
      page.indexOf("## השעון"),
    );
    expect(
      page.indexOf("אנשים, קודם מי שאין להם משמרת היום, פותחים את „היום”"),
    ).toBeGreaterThan(page.indexOf("## בבת אחת"));
    // The times said apart, each in words.
    expect(page).toContain("הפענוח של המצלמה המדומה: 800ms");
    expect(page).not.toContain(" לקח ");
    // A burst starts with what a person waits, its whole span after it.
    expect(page).toContain(
      "אנשים, קודם מי שאין להם משמרת היום, פותחים את „היום” בתוך 30 שניות, כמו בתחילת משמרת: 9 מתוך 10 קיבלו תשובה תוך 1.9 שניות, ואדם אחד לבד מקבל אותה תוך 500ms. כל העומס נמשך 34.0 שניות.",
    );
    expect(page).not.toContain("אדם אחד לבד: 500ms");
    // A burst's p90 over one person alone: 1,890 ÷ 500.
    expect(page).toContain("ה-p90 מול אדם אחד לבד (פי): 3.78 (איטי");
    // The station's queue in the people's work, its phones said fast.
    expect(page).toContain(
      "התור בעמדת השעון, בתחילת משמרת: 100 החתמות ברצף, מטלפונים בלי האטה",
    );
    expect(page).toContain("הוא 11.7 עד 16.7 דקות");
    // The screens' job says it too, and a run of neither part says nothing.
    const screens = summaryOf(
      resultOf([meta], [], { ...run, part: "screens" }, TITLES),
      TITLES,
      "he",
    );
    expect(screens).toContain(WORDS.he.summary.partScreens);
    const { part: _part, ...older } = run;
    expect(
      summaryOf(resultOf([meta], [], older, TITLES), TITLES, "he"),
    ).not.toContain(WORDS.he.summary.partScreens);
  });

  it("writes a line a read: its rows, its time against the role's timeout, PostgREST's answer, and the shape's check", () => {
    const result = resultOf(parts, [], run, TITLES);
    expect(result.plans).toHaveLength(3);
    const page = summaryOf(result, TITLES, "he");
    expect(page).toContain("## המסד לבד");
    expect(page).toContain(
      "הדף האחרון של חלון השכר, מנהלת החשבונות (דף 27 מתוך 27): 431 שורות חזרו ו-27,431 נבדקו",
    );
    expect(page).toContain("80% מ-8.0 שניות שהתפקיד מקבל");
    expect(page).toContain("דרך PostgREST: 200 אחרי 6.9 שניות.");
    // The neighbour against all its own rows, PostgREST's timeout in words.
    expect(page).toContain(
      "פי 30 מכל 3,000 השורות שיש לעסק השכן בטבלה ובמה שמצורף אליה, כלומר כ-87,000 שורות מעבר לשלו (שבור",
    );
    // A function's read: one row, its rows examined inside it, no helpers guessed.
    expect(page).toContain(
      "הגרסה של הצ'אט, עובד: שורה אחת חזרה (השורות שנבדקו הן בתוך פונקציה",
    );
    expect(page).not.toContain("ו-0 נבדקו");
    expect(page).not.toContain("כ-0 קריאות");
    expect(page).toContain("כי המסד עצר את הפקודה כשנגמר הזמן של התפקיד");
    expect(page).toContain(
      "הצורה שהועתקה שונה ממה ש-PostgREST הריץ: order: copied a, ran b.",
    );
    expect(page).toContain(
      `הצורה לא הושוותה: ${WORDS.he.untested.noStatements}.`,
    );
    // The roles' own timeouts, from setup's facts.
    expect(page).toContain("authenticated 8s, anon 3s, service_role בלי גבול");
    expect(summaryOf(result, TITLES, "en")).toContain("## The database alone");
    expect(page).not.toContain("!");
  });

  it("lists a read past its broken line beside the screens and the writes, by how far past", () => {
    const result = resultOf(parts, [], run, TITLES);
    const broken = result.broken.map((one) => one.screen);
    // The neighbour's feed examined 2,195 rows for each it returned (219.5
    // times its broken line), the last page took 6.4 s (25.6 times 250 ms).
    expect(broken).toEqual(["neighbourFeed", "payLast"]);
    expect(result.broken.map((one) => one.score)).toEqual([219.51, 25.6]);
    const last = result.broken.find((one) => one.screen === "payLast");
    expect(last?.he).toContain("הדף האחרון של חלון השכר");
    expect(last?.he).toContain(
      "הזמן של הפקודה במחשב, 6.4 שניות (שבור מעל 250ms)",
    );
    expect(broken).not.toContain("chatVersionWorker");
  });

  it("says rows examined as a range when Postgres rounded them, the band it could be in too, and lists none it could have put past broken", () => {
    // 11,000 for 1,000 returned is past 10; 2,000 less would not be.
    const rounded = plan({
      returned: 1_000,
      examined: 11_000,
      examinedSlack: 2_000,
      executionMs: 30,
      helpers: { mode: "exact", calls: 1, top: [] },
    });
    const result = resultOf([meta, rounded], [], run, TITLES);
    const [line] = planLines(result, "he");
    expect(line).toContain(
      "1,000 שורות חזרו וכ-11,000 נבדקו (פלוס מינוס 2,000",
    );
    expect(line).toContain(
      "11 שנבדקו לכל אחת שחזרה (שבור, ואולי איטי בגלל העיגול)",
    );
    expect(line).toContain("; 1 קריאות לפונקציות עזר, בדיוק.");
    expect(plansBrokenOf([rounded])).toEqual([]);
    // Without the rounding, the same read is past its line for sure.
    expect(plansBrokenOf([{ ...rounded, examinedSlack: 0 }])).toHaveLength(1);
    expect(planLines(result, "en")[0]).toContain(
      "and about 11,000 examined (give or take 2,000",
    );
  });

  it("says the rows embedded in a page beside those returned, and counts them in the ratio", () => {
    // A page of entries and a break each, nothing wasted.
    const page = plan({
      returned: 1_000,
      embedded: 1_000,
      examined: 2_000,
      executionMs: 30,
    });
    const result = resultOf([meta, page], [], run, TITLES);
    const [he] = planLines(result, "he");
    expect(he).toContain("1,000 שורות חזרו (ועוד 1,000 שמצורפות אליהן)");
    expect(he).toContain(", 1 שנבדקו לכל אחת שחזרה (תקין)");
    expect(planLines(result, "en")[0]).toContain(
      "1,000 rows returned (and 1,000 embedded in them) and 2,000 examined, 1 examined for each returned",
    );
  });

  it("starts a span's line with what a person waits: a rush's 9 in 10 and its last, the database's part alone, the row's whole queue said as the run's", () => {
    const rush: WriteResult = {
      kind: "write",
      write: "rushScan",
      detail: "100 at once, 10 connections",
      ms: 2_100,
      actionMs: null,
      done: true,
      measure: measure({
        samplesMs: Array.from({ length: 100 }, (_, i) => 100 + i * 20),
        counts: { succeeded: 100 },
      }),
    };
    const line = writeLine(rush, "he");
    expect(line).toMatch(
      /^החתמות בבת אחת במסד, עם הקוד של העמדה: 9 מתוך 10 נרשמו תוך .+ מתחילת העומס, והאחרון אחרי 2\.1 שניות\. זה רק החלק של המסד: בלי הטלפון, בלי השרת של האפליקציה ובלי PostgREST\./,
    );
    expect(line).not.toContain(WORDS.he.apart.head);
    // The row: its whole time is the run's, setup and the code's read in it.
    const row: WriteResult = {
      kind: "write",
      write: "punchRow",
      detail: "station",
      ms: 600_000,
      actionMs: null,
      done: true,
      measure: measure({ requests: 412, samplesMs: [4_000, 4_200] }),
    };
    const rowLine = writeLine(row, "he");
    expect(rowLine).toContain(
      "החתמות ברצף בעמדה אחת, כל אחד מהטלפון שלו: 600.0 שניות לכל התור בהרצה, עם הדפדפן החדש של כל אחד והקריאה של הקוד מהעמדה.",
    );
    // Requests with no waves counted: no "0 waves".
    expect(rowLine).toContain("412 בקשות ל-Supabase;");
    expect(rowLine).not.toContain("גלים");
    // None of the spans has a band on its own time, so no head drops one.
    for (const key of Object.keys(WRITE_HEADS)) {
      expect(
        (WRITE_BANDS[key] ?? []).some((one) => one.metric === "ms"),
        key,
      ).toBe(false);
    }
  });

  it("reads a burst over every request it sent: the slowest, stopped at 30 s, never make its p90 or its bands faster, and a person alone with no answer gives no time", () => {
    const today = (
      samplesMs: number[],
      sent: number,
      alone?: number,
    ): WriteResult => ({
      kind: "write",
      write: "burstToday",
      detail: "/home",
      ms: 64_000,
      actionMs: null,
      done: true,
      measure: measure({
        samplesMs,
        apartMs: alone === undefined ? { head: 300 } : { alone, head: 300 },
        counts: { sent, errors: sent - samplesMs.length },
      }),
    });
    // 100 sent, 40 stopped at 30 s, the 60 answered within 1.6 s: those
    // alone would say 9 in 10 within 1.5 s, 1.9× alone, fine.
    const answered = Array.from({ length: 60 }, (_, i) => 1_000 + i * 10);
    const cut = today(answered, 100, 800);
    const he = writeLine(cut, "he");
    expect(he).toContain(
      ": רק 60 מתוך 100 קיבלו תשובה כמו שצריך תוך 30 שניות, ואדם אחד לבד מקבל אותה תוך 800ms. כל העומס נמשך 64.0 שניות.",
    );
    expect(he).not.toContain("9 מתוך 10");
    expect(writeLine(cut, "en")).toContain(
      ": only 60 of 100 were answered as they should be within 30 s, and one person alone is answered within 800 ms.",
    );
    // Its band over all sent: at least 30 s over 800ms, broken, and in the
    // list of what is שבור.
    expect(writeValue(cut, "p90OverAlone")).toBe(37.5);
    expect(he).toContain("ה-p90 מול אדם אחד לבד (פי): 37.50 (שבור");
    expect(writesBrokenOf([cut]).map((one) => one.screen)).toEqual([
      "burstToday",
    ]);
    // The chat's own band too.
    expect(writeValue({ ...cut, write: "burstChat" }, "p90")).toBe(30_000);
    // 5 of 100 stopped: 9 in 10 answered, within the p90 over all sent
    // (9.9 s), not the 95's own (9.5 s).
    const most = Array.from({ length: 95 }, (_, i) => 1_000 + i * 100);
    expect(writeLine(today(most, 100, 800), "he")).toContain(
      ": 9 מתוך 10 קיבלו תשובה תוך 9.9 שניות, ואדם אחד לבד",
    );
    // All sent answered: as before.
    expect(writeValue(today(most, 95, 800), "p90")).toBe(9_500);
    // A write that is no burst keeps its samples as they are.
    expect(
      writeValue(
        { ...today(most, 100, 800), write: "punchOne", detail: "/clock" },
        "p90",
      ),
    ).toBe(9_500);
    // None of the person alone's answered: no time alone, never "0ms".
    const none = writeLine(today(answered, 100), "he");
    expect(none).not.toContain("אדם אחד לבד");
    expect(none).not.toMatch(/(^|[^\d.])0ms/);
    expect(writeLine(today(answered, 100, 0), "he")).not.toContain(
      "מקבל אותה תוך 0ms",
    );
  });

  it("says the station's queue on the slowed phone beside the row's fast phones, when the one punch ran", () => {
    const station = parts.find(
      (part): part is Extract<Part, { kind: "work" }> => part.kind === "work",
    );
    if (!station) throw new Error("no station's work");
    const slowed = {
      ...station,
      extra: { ...station.extra, slowedShareMs: 24_000, slowedMinutes: 40 },
    };
    const [he] = workLines(resultOf([meta, slowed], [], run, TITLES), "he");
    expect(he).toContain(
      "זה כ-6.7 דקות של האפליקציה. בטלפון המואט כ-24.0 שניות לכל אחד, כלומר כ-40.0 דקות. כל התור לפי ההערכה",
    );
    const [en] = workLines(resultOf([meta, slowed], [], run, TITLES), "en");
    expect(en).toContain("from phones without a slowdown");
    expect(en).toContain("On the slowed phone about 24.0 seconds for each");
  });
});
