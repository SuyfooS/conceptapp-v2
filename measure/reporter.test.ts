import type { TestCase } from "@playwright/test/reporter";
import { describe, expect, it } from "vitest";
import { bandFor } from "./budgets";
import {
  duration,
  errorLine,
  failedOf,
  formatValue,
  joinList,
  lineOf,
  metricRows,
  resultOf,
  stopLine,
  summaryOf,
  titlesOf,
  verdictsOf,
} from "./reporter";
import type { Load, Part, Result, ScreenResult, Width } from "./result";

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
}): Load {
  const kind = over.kind ?? "warm";
  return {
    sample: over.sample ?? 1,
    kind,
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
      waves: 3,
      slowest: [{ name: "table:time_entries", ms: 120, status: 200 }],
      afterMount: 4,
      refreshes: 0,
      errors: 0,
    },
    document: {
      sent: 60_000,
      decoded: 500_000,
      brotli: 50_000,
      flight: { decoded: 450_000, brotli: 90_000 },
      markup: { decoded: 50_000, brotli: 8_000 },
      messages: { decoded: 465_000, brotli: 77_000 },
      data: { decoded: 40_000, brotli: 12_000 },
    },
    js: { count: 20, sent: 300_000, decoded: 1_000_000 },
    css: { count: 1, sent: 20_000, decoded: 100_000 },
    fonts: { count: 1, sent: 30_000, decoded: 30_000 },
    dom: { nodes: over.nodes ?? 3_000, hidden: 1_800 },
    held: { sync: 1, prefetch: 4 },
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
    benchmark: { ms: 40, throttledMs: width === "phone" ? 160 : null },
    samples,
    screenshot: `screens/${name}-${width}.png`,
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
    // Server time only from the unthrottled samples, at /clock/pay's band.
    expect(find("phone", "serverEnd", "throttled")).toBeUndefined();
    expect(find("phone", "serverEnd")).toMatchObject({
      median: 600,
      fine: 1_500,
      broken: 4_000,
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
      screen("phone", [...warm(), ...throttled(2_100)]),
      screen("tablet", warm({ requests: 40 })),
      screen("desktop", warm({ rows: 53_000 })),
    ]);
    expect(verdictsOf(rows, "pay.this")).toEqual({
      phone: "ok",
      tablet: "slow",
      desktop: "broken",
    });
    expect(verdictsOf(rows, "pay.last")).toEqual({});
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
    const rows = metricRows([
      screen(
        "phone",
        [...warm({ rows: 53_000 }), ...throttled(2_100)],
        "pay.last",
      ),
      screen("tablet", warm(), "pay.last"),
      screen("desktop", warm({ rows: 53_000, requests: 40 }), "pay.last"),
    ]);
    expect(lineOf("pay.last", rows, TITLES.he, "he")).toBe(
      "שעות לשכר, החודש שעבר (סגור): שבור בטלפון ובמחשב, תקין בטאבלט. מוכן אחרי 2.1 שניות בטלפון. הכי רחוק מהיעד: שורות שנקראו בטלפון, 53,000 (תקין עד 5,000).",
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
      "שעות לשכר, החודש: איטי בטלפון ובמחשב. מוכן אחרי 3.5 שניות בטלפון. הכי רחוק מהיעד: שורות שנקראו במחשב, 25,000 (תקין עד 5,000).",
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
    expect(result.lines[0]?.he).toContain("שבור במחשב");
    expect(result.lines[0]?.en).toContain("broken on the desktop");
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
