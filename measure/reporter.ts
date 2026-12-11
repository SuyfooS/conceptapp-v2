import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus, release, totalmem, type } from "node:os";
import { stripVTControlCharacters } from "node:util";
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestError,
  TestResult,
} from "@playwright/test/reporter";
import { AGREEMENTS } from "./agree";
import { appWords } from "./app-words";
import {
  bandFor,
  bandOf,
  DERIVED,
  type DerivedKey,
  isPageMetric,
  METRICS,
  type MetricKey,
  PLAN_BANDS,
  type Unit,
  WRITE_BANDS,
  type WriteMetric,
  worse,
} from "./budgets";
import { BURST_ANSWER_MS, fewAnswered, overAlone, sentTimes } from "./bursts";
import { median, p90 } from "./collect";
import {
  baselineRunOf,
  compareRuns,
  firstGuessesOf,
  growthOf,
  readBaseline,
  WRITE_VIEWER,
} from "./compare";
import { partOf } from "./part";
import { type PlanBand, planBands } from "./plans";
import {
  type AgreementsResult,
  type BandName,
  type Baseline,
  type CheckResult,
  type ColdResult,
  type Meta,
  type MetricRow,
  PART,
  Part,
  type PlanResult,
  type RefreshResult,
  Result,
  type ScreenResult,
  type SkippedResult,
  type Width,
  type WorkResult,
  type WriteNote,
  type WriteResult,
} from "./result";
import { FILES, OUT, outPath } from "./run-env";
import { SCREENS } from "./screens";
import { fill, type Lang, WORDS, type Words } from "./words";
import { capMinutes, linesTotal, wholeTaps } from "./writes";

/**
 * The measuring run's report (docs/measure.md; the plan's section 3):
 * result.json, every number of the run checked against ./result.ts, and
 * summary.md, the page Orel reads: one plain Hebrew line per screen (תקין,
 * איטי or שבור at each width, as he decided on 27 November 2026), its
 * screenshots, the checks that must pass, and the full table folded behind
 * its title ("והטבלה המלאה בקישור"). The summary goes to the job's page in
 * GitHub too, its screenshots named there without a link: a relative one
 * leads nowhere on that page, and the workflow adds the screenshots' own
 * link at its end. Part 2a adds the list of what is שבור, in the order of
 * the fixes (`brokenOf`), the press each screen was measured with, or the
 * widths where it wasn't and why, the samples each width took and the CPU
 * benchmark, each screen's data beyond the same viewer's /me
 * (`dataBeyondMe`), the page's own numbers judged once and counted at
 * every width (`PAGE_METRICS`), and the widths left out for time, on the
 * screen's line. Part 2b adds what each screen showed against the
 * database and the silent cuts, the hosted estimate, the prefetches, the
 * chat's sync and the shift change, and the comparison with
 * measure/baseline.json, the growth from its smaller size and, at 30, the
 * first guesses (./compare.ts); each run writes itself as a baseline of its
 * size to out/baseline.json. Part 3b's job (./part.ts) adds the clock and
 * the loads at once, as writes of their own sections (`WRITE_SECTIONS`),
 * the station's queue in the people's work, and the database alone, a line
 * a read (`planLines`), its broken numbers in the list beside the screens'.
 */

const WIDTHS: readonly Width[] = ["phone", "tablet", "desktop"];

/** A number's values in a screen's samples of one kind. */
function valuesOf(screen: ScreenResult, key: MetricKey, from: string) {
  return screen.samples
    .filter((sample) => sample.kind === from)
    .map(METRICS[key].value)
    .filter((value): value is number => value !== null);
}

/**
 * Where one of the page's own numbers is judged (`PAGE_METRICS`): the
 * widest width with a value of it from that kind of sample, the desktop's
 * when it has one (the hosted passes are the desktop's alone).
 */
function judgedAt(
  screens: readonly ScreenResult[],
  screen: string,
  key: MetricKey,
  from: string,
): Width | null {
  return (
    [...WIDTHS]
      .reverse()
      .find((width) =>
        screens.some(
          (one) =>
            one.screen === screen &&
            one.width === width &&
            valuesOf(one, key, from).length > 0,
        ),
      ) ?? null
  );
}

/**
 * Each number of each screen at each width: its median, p90 and band; the
 * page's own numbers judged once, at the widest width that has them, and
 * only reported at the others.
 */
export function metricRows(screens: readonly ScreenResult[]): MetricRow[] {
  const rows: MetricRow[] = [];
  for (const screen of screens) {
    for (const [key, metric] of Object.entries(METRICS) as [
      MetricKey,
      (typeof METRICS)[MetricKey],
    ][]) {
      for (const from of metric.from) {
        const values = valuesOf(screen, key, from);
        if (values.length === 0) continue;
        const judged =
          !isPageMetric(key) ||
          judgedAt(screens, screen.screen, key, from) === screen.width;
        const band = judged
          ? bandFor(key, screen.screen, screen.width, from)
          : null;
        const mid = median(values);
        rows.push({
          screen: screen.screen,
          viewer: screen.viewer,
          width: screen.width,
          metric: key,
          unit: metric.unit,
          from,
          samples: values.length,
          median: mid,
          p90: p90(values),
          fine: band?.fine ?? null,
          broken: band?.broken ?? null,
          band: band ? bandOf(mid, band) : null,
          reason: band?.reason ?? null,
          firstGuess: band?.firstGuess ?? null,
        });
      }
    }
  }
  return rows;
}

/** The /me a viewer's data is read against: the worker's is the screen `me`, the others' `me.<viewer>`. */
export function meOf(viewer: string): string {
  return viewer === "worker" ? "me" : `me.${viewer}`;
}

/**
 * The numbers read across loads (./budgets.ts, `DERIVED`): each screen's
 * data, brotli, less the same viewer's /me at the same width, or the
 * desktop's when /me was measured there alone (the document is one at
 * every width). Reported, never judged; none for /me itself.
 */
export function derivedRows(
  screens: readonly ScreenResult[],
  rows: readonly MetricRow[],
): MetricRow[] {
  const data = (screen: string, width: Width) =>
    rows.find(
      (row) =>
        row.screen === screen &&
        row.width === width &&
        row.metric === "dataBrotli" &&
        row.from === "warm",
    );
  const out: MetricRow[] = [];
  const key: DerivedKey = "dataBeyondMe";
  for (const screen of screens) {
    const me = meOf(screen.viewer);
    if (screen.screen === me || screen.screen.startsWith("me")) continue;
    const own = data(screen.screen, screen.width);
    const base = data(me, screen.width) ?? data(me, "desktop");
    if (!own || !base) continue;
    out.push({
      screen: screen.screen,
      viewer: screen.viewer,
      width: screen.width,
      metric: key,
      unit: DERIVED[key].unit,
      from: "warm",
      samples: own.samples,
      median: Math.max(0, own.median - base.median),
      p90: Math.max(0, own.p90 - base.median),
      fine: null,
      broken: null,
      band: null,
      reason: null,
      firstGuess: null,
    });
  }
  return out;
}

/**
 * pg_stat_statements' side of each screen at each width (part 2b): its
 * calls and time a load, each of its warm loads read in its own window,
 * none of its press, sync or prefetches (./statements.ts,
 * `statementsWindow`), so they are the warm samples' as they say. Not the
 * rows the statements returned: one a statement, the calls again.
 * Reported, never judged (EXPLAIN's bands are part 3b's).
 */
export function statementRows(screens: readonly ScreenResult[]): MetricRow[] {
  const out: MetricRow[] = [];
  for (const screen of screens) {
    const statements = screen.statements;
    if (!statements?.ok || statements.loads === 0) continue;
    const each: [DerivedKey, number][] = [
      ["dbCalls", statements.calls],
      ["dbMs", statements.ms],
    ];
    for (const [key, total] of each) {
      const value = Math.round(total / statements.loads);
      out.push({
        screen: screen.screen,
        viewer: screen.viewer,
        width: screen.width,
        metric: key,
        unit: DERIVED[key].unit,
        from: "warm",
        samples: statements.loads,
        median: value,
        p90: value,
        fine: null,
        broken: null,
        band: null,
        reason: null,
        firstGuess: null,
      });
    }
  }
  return out;
}

/**
 * The worst band at each width a screen was measured at: its own numbers',
 * and the page's own (`PAGE_METRICS`), judged once, at every one of them,
 * so a phone that is sent the same page is never תקין for less.
 */
export function verdictsOf(
  rows: readonly MetricRow[],
  screen: string,
): Partial<Record<Width, BandName>> {
  const mine = rows.filter((row) => row.screen === screen);
  const measured = WIDTHS.filter((width) =>
    mine.some((row) => row.width === width),
  );
  const verdicts: Partial<Record<Width, BandName>> = {};
  for (const row of mine) {
    if (row.band === null) continue;
    for (const width of isPageMetric(row.metric) ? measured : [row.width]) {
      const before = verdicts[width];
      verdicts[width] = before ? worse(before, row.band) : row.band;
    }
  }
  return verdicts;
}

/**
 * Where a number was read, in words: the page's own on every device, the
 * throttled samples' on the throttled width, the rest at their width.
 */
function whereOf(row: MetricRow, lang: Lang): string {
  const words = WORDS[lang];
  if (isPageMetric(row.metric)) return words.everyWidth;
  return (row.from === "throttled" ? words.throttledWidths : words.widths)[
    row.width
  ];
}

/** "a, b ו-c" in Hebrew, "a, b and c" in English. */
export function joinList(items: readonly string[], lang: Lang): string {
  if (items.length <= 1) return items[0] ?? "";
  return fill(WORDS[lang].and, {
    rest: items.slice(0, -1).join(", "),
    last: items[items.length - 1] ?? "",
  });
}

/**
 * A time as a person reads it: milliseconds under a second ("40ms"), where
 * a tenth of a second would read 0.0, and seconds from one on.
 */
export function duration(ms: number, lang: Lang): string {
  const words = WORDS[lang];
  const whole = Math.round(ms);
  if (whole < 1000) return fill(words.ms, { n: whole });
  const n = (ms / 1000).toFixed(1);
  return n === "1.0" ? words.oneSecond : fill(words.seconds, { n });
}

const LOCALES: Record<Lang, string> = { he: "he-IL", en: "en-GB" };

/** A value in its unit, as a person reads it. */
export function formatValue(value: number, unit: Unit, lang: Lang): string {
  const words = WORDS[lang];
  if (unit === "ms") return duration(value, lang);
  if (unit === "score") return value.toFixed(2);
  if (unit === "count") {
    return new Intl.NumberFormat(LOCALES[lang]).format(Math.round(value));
  }
  const mb = value / (1024 * 1024);
  if (mb >= 1) return fill(words.mb, { n: mb.toFixed(1) });
  return fill(words.kb, { n: Math.round(value / 1024) });
}

/** A screen's name in words: the app's own title, and which month. */
export function screenName(screen: string, title: string, lang: Lang): string {
  const template = (WORDS[lang].screens as Record<string, string>)[screen];
  return template ? fill(template, { title }) : screen;
}

/**
 * One plain line for a screen: its band at each width, grouped ("תקין
 * בטלפון ובטאבלט, איטי במחשב"), how long the phone took to be ready, the
 * number farthest past its band when one is, with where it was read, and
 * the widths left out for time (`skipped`), so a cut never reads as a
 * width the screen has no shape for.
 */
export function lineOf(
  screen: string,
  rows: readonly MetricRow[],
  title: string,
  lang: Lang,
  skipped: readonly Width[] = [],
): string {
  const words = WORDS[lang];
  const name = screenName(screen, title, lang);
  const verdicts = verdictsOf(rows, screen);
  const order: BandName[] = [];
  for (const width of WIDTHS) {
    const band = verdicts[width];
    if (band && !order.includes(band)) order.push(band);
  }
  const cut = joinList(
    WIDTHS.filter((width) => skipped.includes(width)).map(
      (width) => words.widths[width],
    ),
    lang,
  );
  if (order.length === 0) {
    return cut
      ? fill(words.skippedLine, { screen: name, widths: cut })
      : fill(words.notMeasured, { screen: name });
  }
  const groups = order.map((band) =>
    fill(words.verdict, {
      band: words.bands[band],
      widths: joinList(
        WIDTHS.filter((w) => verdicts[w] === band).map((w) => words.widths[w]),
        lang,
      ),
    }),
  );
  const phone = rows.find(
    (row) =>
      row.screen === screen &&
      row.width === "phone" &&
      row.metric === "ready" &&
      row.from === "throttled",
  );
  // The groups side by side, as Orel's example has them: "תקין בטלפון, איטי במחשב".
  const verdict = groups.join(", ");
  let line = phone
    ? fill(words.line, {
        screen: name,
        verdicts: verdict,
        seconds: duration(phone.median, lang),
      })
    : fill(words.lineNoPhone, { screen: name, verdicts: verdict });
  const past = rows
    .filter(
      (row) =>
        row.screen === screen &&
        row.fine !== null &&
        row.fine > 0 &&
        (row.band === "slow" || row.band === "broken"),
    )
    .sort((a, b) => b.median / (b.fine ?? 1) - a.median / (a.fine ?? 1))[0];
  if (past && past.fine !== null) {
    // Where it was read, so the phone's throttled ready and another width's
    // can't read as two times for the same thing.
    line += ` ${fill(words.farthest, {
      metric: words.metrics[past.metric as MetricKey] ?? past.metric,
      width: whereOf(past, lang),
      value: formatValue(past.median, past.unit, lang),
      fine: formatValue(past.fine, past.unit, lang),
    })}`;
  }
  if (cut) line += ` ${fill(words.skipped, { widths: cut })}`;
  return line;
}

/**
 * The reason a screen left out for time gives Playwright, which the page
 * lists in "בדיקות שלא עברו או לא רצו" as it is: the screen's name and the
 * width, in Hebrew, as the page is.
 */
export function outOfTimeLine(
  screen: string,
  width: Width,
  title: string,
): string {
  const words = WORDS.he;
  return fill(words.summary.outOfTime, {
    screen: screenName(screen, title, "he"),
    width: words.widths[width],
  });
}

/** A screen's numbers past their broken line, the farthest first, and how far the farthest is. */
export type Broken = Result["broken"][number];

/**
 * What is שבור (the plan's section 5: "the list of what is שבור, which
 * orders the fix PRs"): every screen with a number past its broken line,
 * the one farthest past it (median ÷ broken) first, each with its numbers
 * past it, the farthest first, in words.
 */
export function brokenOf(
  rows: readonly MetricRow[],
  titles: Readonly<Record<Lang, string>>,
): Broken[] {
  const past = rows.filter(
    (row) => row.band === "broken" && row.broken !== null && row.broken > 0,
  );
  const ratio = (row: MetricRow) => row.median / (row.broken ?? 1);
  const screens = [...new Set(past.map((row) => row.screen))];
  return screens
    .map((screen) => {
      const mine = past
        .filter((row) => row.screen === screen)
        .sort((a, b) => ratio(b) - ratio(a));
      const say = (lang: Lang) => {
        const words = WORDS[lang];
        return fill(words.summary.brokenLine, {
          screen: screenName(screen, titles[lang], lang),
          metrics: mine
            .slice(0, 3)
            .map((row) =>
              fill(words.summary.brokenMetric, {
                metric: words.metrics[row.metric as MetricKey] ?? row.metric,
                width: whereOf(row, lang),
                value: formatValue(row.median, row.unit, lang),
                broken: formatValue(row.broken ?? 0, row.unit, lang),
              }),
            )
            .join("; "),
        });
      };
      return {
        screen,
        score: Math.round(ratio(mine[0] as MetricRow) * 100) / 100,
        rows: mine,
        he: say("he"),
        en: say("en"),
      };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * The writes in the list of what is שבור (part 3a): every write with a
 * number its band (`WRITE_BANDS`) reads past the broken line, scored as a
 * screen is (that number ÷ its broken line, the farthest first), named by
 * its words, its numbers as rows of the desktop it ran on.
 */
export function writesBrokenOf(writes: readonly WriteResult[]): Broken[] {
  const ratio = (row: MetricRow) => row.median / (row.broken ?? 1);
  const out: Broken[] = [];
  for (const write of writes) {
    if (!write.done) continue;
    const rows: MetricRow[] = [];
    for (const one of WRITE_BANDS[write.write] ?? []) {
      const value = writeValue(write, one.metric);
      if (value === null || one.band.broken <= 0) continue;
      if (bandOf(value, one.band) !== "broken") continue;
      rows.push({
        screen: write.write,
        viewer: WRITE_VIEWER,
        width: "desktop",
        metric: one.metric,
        unit: one.unit,
        from: (write.measure?.delayMs ?? 0) > 0 ? "hosted40" : "warm",
        samples: Math.max(1, write.measure?.samplesMs.length ?? 0),
        median: value,
        p90: value,
        fine: one.band.fine,
        broken: one.band.broken,
        band: "broken",
        reason: one.band.reason,
        firstGuess: one.band.firstGuess,
      });
    }
    if (rows.length === 0) continue;
    rows.sort((a, b) => ratio(b) - ratio(a));
    const say = (lang: Lang) => {
      const words = WORDS[lang];
      return fill(words.summary.brokenLine, {
        screen: writeName(words, write, lang),
        metrics: rows
          .map((row) =>
            fill(words.summary.brokenMetric, {
              metric: words.summary.writeMetrics[row.metric as WriteMetric],
              width: words.widths.desktop,
              value: formatValue(row.median, row.unit, lang),
              broken: formatValue(row.broken ?? 0, row.unit, lang),
            }),
          )
          .join("; "),
      });
    };
    out.push({
      screen: write.write,
      score: Math.round(ratio(rows[0] as MetricRow) * 100) / 100,
      rows,
      he: say("he"),
      en: say("en"),
    });
  }
  return out;
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, "; ");
const cell = (text: string) => oneLine(text).replace(/\|/g, "\\|");

function checkName(words: Words, check: string) {
  return (words.checks as Record<string, string>)[check] ?? check;
}

/** A check's verdict on the page: passed, failed with its detail, or not tested and why. */
export function checkLine(check: CheckResult, lang: Lang): string {
  const words = WORDS[lang];
  const verdict = check.untested
    ? fill(words.summary.notTested, {
        why:
          (words.untested as Record<string, string>)[check.untested] ??
          check.untested,
      })
    : check.ok
      ? words.done
      : `${words.failed} (${oneLine(check.detail)})`;
  return `${checkName(words, check.check)}: ${verdict}`;
}

/** A write's note in the page's language (words.ts's `notes`), else its English text. */
export function noteText(note: WriteNote, lang: Lang): string {
  const template = (WORDS[lang].notes as Record<string, string>)[note.key];
  return template ? fill(template, note.values) : note.text;
}

/** A bell kind as the page names it, else its key. */
export function kindName(kind: string, lang: Lang): string {
  return (WORDS[lang].kinds as Record<string, string>)[kind] ?? kind;
}

/** A month in words, as the screens write it: "אוקטובר 2026"; anything else as it is. */
export function monthName(month: string, lang: Lang): string {
  if (!/^\d{4}-\d{2}$/.test(month)) return month;
  return new Intl.DateTimeFormat(lang, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-15T12:00:00Z`));
}

function writeName(words: Words, write: WriteResult, lang: Lang) {
  const template = (words.writes as Record<string, string>)[write.write];
  if (!template) return write.write;
  return fill(template, { month: monthName(write.detail, lang) });
}

/**
 * Why a write was left out for time (part 3a): the skip's reason, which
 * the list of tests that did not run shows, in Hebrew.
 */
export function writeOutOfTimeLine(key: string, lang: Lang = "he"): string {
  const words = WORDS[lang];
  return fill(words.summary.writeOutOfTime, {
    write: (words.writeTests as Record<string, string>)[key] ?? key,
  });
}

/**
 * Why a test of part 3b's job was left out for time: the skip's reason, in
 * Hebrew, named by words.ts's `writeTests`.
 */
export function loadsOutOfTimeLine(key: string, lang: Lang = "he"): string {
  const words = WORDS[lang];
  return fill(words.summary.loadsOutOfTime, {
    write: (words.writeTests as Record<string, string>)[key] ?? key,
  });
}

/**
 * Why a burst was left out for its sign-ins: their wait under the auth
 * server's limit would have ended it past its share (./bursts.ts,
 * `burstStart`). The skip's reason, in Hebrew, with the wait.
 */
export function loadsSignInWaitLine(
  key: string,
  waitMs: number,
  lang: Lang = "he",
): string {
  const words = WORDS[lang];
  return fill(words.summary.loadsSignInWait, {
    write: (words.writeTests as Record<string, string>)[key] ?? key,
    wait: duration(waitMs, lang),
  });
}

/**
 * Where a write's line goes on the page: part 3b's clock and its loads at
 * once each under a heading of their own, every other write under the
 * writes'.
 */
export const WRITE_SECTIONS: Readonly<Record<string, "clock" | "bursts">> = {
  punchOne: "clock",
  punchRow: "clock",
  rushScan: "clock",
  rushOut: "clock",
  rushNone: "clock",
  burstSchedule: "bursts",
  burstChat: "bursts",
  burstToday: "bursts",
};

/** The section a write is said in. */
export function sectionOf(write: WriteResult): "writes" | "clock" | "bursts" {
  return WRITE_SECTIONS[write.write] ?? "writes";
}

/**
 * The writes of part 3b whose own time (`ms`) is a span, not what a person
 * waits, and how their line starts instead: the row's whole queue in the
 * run, setup and the code's read included (`row`); a rush, 9 in 10 recorded
 * and the last, the database's part alone (`rush`); a burst, 9 in 10
 * answered and one person alone, then how long the whole load lasted
 * (`burst`). None has a band on its `ms`, so none is dropped.
 */
export const WRITE_HEADS: Readonly<Record<string, "row" | "rush" | "burst">> = {
  punchRow: "row",
  rushScan: "rush",
  rushOut: "rush",
  rushNone: "rush",
  burstSchedule: "burst",
  burstChat: "burst",
  burstToday: "burst",
};

/**
 * A write's samples as its head and bands read them: a burst's over every
 * request it sent (./bursts.ts's `sentTimes`, those not answered as they
 * should be at 30 s), so the slowest, stopped, never make it faster; any
 * other write's as they are.
 */
function timesOf(write: WriteResult): number[] {
  const samples = write.measure?.samplesMs ?? [];
  if (WRITE_HEADS[write.write] !== "burst") return [...samples];
  return sentTimes(samples, write.measure?.counts.sent ?? samples.length);
}

/** A write's line's start: its name and time, or for a span (`WRITE_HEADS`) what a person waits first; and the times apart it said. */
function writeHead(
  write: WriteResult,
  name: string,
  band: string,
  lang: Lang,
): { head: string; said: string[] } {
  const s = WORDS[lang].summary;
  const samples = write.measure?.samplesMs ?? [];
  const alone = write.measure?.apartMs?.alone;
  const seconds = duration(write.ms, lang);
  const times = timesOf(write);
  switch (times.length > 0 ? WRITE_HEADS[write.write] : undefined) {
    case "row":
      return { head: fill(s.writeRowHead, { write: name, seconds }), said: [] };
    case "rush":
      return {
        head: fill(s.writeRushHead, {
          write: name,
          p90: duration(p90(samples), lang),
          last: duration(Math.max(...samples), lang),
        }),
        said: [],
      };
    case "burst":
      // No time alone (none of theirs answered) is no time to say.
      if (alone === undefined || alone <= 0) break;
      if (fewAnswered(samples, times.length)) {
        const count = (n: number) => formatValue(n, "count", lang);
        return {
          head: fill(s.writeBurstFewHead, {
            write: name,
            answered: count(samples.length),
            sent: count(times.length),
            within: BURST_ANSWER_MS / 1_000,
            alone: duration(alone, lang),
            seconds,
          }),
          said: ["alone"],
        };
      }
      return {
        head: fill(s.writeBurstHead, {
          write: name,
          p90: duration(p90(times), lang),
          alone: duration(alone, lang),
          seconds,
        }),
        said: ["alone"],
      };
    default:
      break;
  }
  return { head: fill(s.writeDone, { write: name, seconds, band }), said: [] };
}

/** A number a write measured, by the metric its band reads (./budgets.ts, `WRITE_BANDS`). */
export function writeValue(
  write: WriteResult,
  metric: WriteMetric,
): number | null {
  const measure = write.measure;
  if (metric === "ms") return write.ms;
  if (!measure) return null;
  if (metric === "bodyBytes") return measure.bodyBytes;
  const times = timesOf(write);
  if (metric === "p90OverAlone") {
    return overAlone(times, measure.apartMs?.alone ?? 0);
  }
  if (times.length === 0) return null;
  return metric === "median" ? median(times) : p90(times);
}

/**
 * A write's line on the page (part 3a): its name and time, each number a
 * band of the plan's 2.6 reads with the band it falls in, then what else
 * it measured: its samples, its calls, its bytes, the bell's lines it
 * touched (and how many of them for a phone, always none), what it made,
 * the server's memory, the lock waits, its wait for "ביטול", its notes.
 */
export function writeLine(write: WriteResult, lang: Lang): string {
  const words = WORDS[lang];
  const s = words.summary;
  const name = writeName(words, write, lang);
  if (!write.done) return fill(s.writeSkipped, { write: name });
  const count = (n: number) => formatValue(n, "count", lang);
  const bands = WRITE_BANDS[write.write] ?? [];
  const timed = bands.find((one) => one.metric === "ms");
  const { head, said } = writeHead(
    write,
    name,
    timed
      ? fill(s.writeBand, {
          band: words.bands[bandOf(write.ms, timed.band)],
          fine: formatValue(timed.band.fine, "ms", lang),
        })
      : "",
    lang,
  );
  const parts: string[] = [];
  for (const one of bands) {
    if (one.metric === "ms") continue;
    const value = writeValue(write, one.metric);
    if (value === null) continue;
    parts.push(
      fill(s.writeMetric, {
        metric: s.writeMetrics[one.metric],
        value: formatValue(value, one.unit, lang),
        band: words.bands[bandOf(value, one.band)],
        fine: formatValue(one.band.fine, one.unit, lang),
      }),
    );
  }
  const measure = write.measure;
  if (measure) {
    if (measure.samplesMs.length > 1) {
      parts.push(
        fill(s.writeSamples, {
          n: measure.samplesMs.length,
          median: duration(median(measure.samplesMs), lang),
          p90: duration(p90(measure.samplesMs), lang),
        }),
      );
    }
    if (measure.requests !== null) {
      parts.push(
        measure.waves === null
          ? fill(s.writeRequests, { requests: count(measure.requests) })
          : fill(s.writeCalls, {
              requests: count(measure.requests),
              waves: count(measure.waves),
            }),
      );
    }
    if (
      measure.bodyBytes !== null &&
      !bands.some((one) => one.metric === "bodyBytes")
    ) {
      parts.push(
        fill(s.writeBody, {
          bytes: formatValue(measure.bodyBytes, "bytes", lang),
        }),
      );
    }
    if (measure.answerBytes !== null) {
      parts.push(
        fill(s.writeAnswer, {
          bytes: formatValue(measure.answerBytes, "bytes", lang),
        }),
      );
    }
    if (measure.sentBytes !== null) {
      parts.push(
        fill(s.writeSent, {
          bytes: formatValue(measure.sentBytes, "bytes", lang),
        }),
      );
    }
    const total = linesTotal(measure.lines);
    parts.push(
      total > 0
        ? fill(s.writeLines, {
            n: count(total),
            kinds: Object.entries(measure.lines)
              .map(([kind, n]) => `${kindName(kind, lang)} ${count(n)}`)
              .join(", "),
            pushing: count(measure.pushing),
          })
        : s.writeNoLines,
    );
    const labels = words.counts as Record<string, string>;
    for (const [key, n] of Object.entries(measure.counts)) {
      parts.push(`${labels[key] ?? key} ${count(n)}`);
    }
    if (measure.peakRssBytes !== null) {
      parts.push(
        fill(s.writeMemory, {
          mb: formatValue(measure.peakRssBytes, "bytes", lang),
        }),
      );
    }
    if (measure.lockWaits !== null) {
      parts.push(
        fill(s.writeLocks, {
          waits: count(measure.lockWaits),
          deadlocks: count(measure.deadlocks ?? 0),
        }),
      );
    }
    if (measure.heldMs !== null) {
      parts.push(
        fill(s.writeHeld, { seconds: duration(measure.heldMs, lang) }),
      );
    }
    const apart = words.apart as Record<string, string>;
    for (const [key, ms] of Object.entries(measure.apartMs ?? {})) {
      if (said.includes(key)) continue;
      parts.push(
        fill(s.writeApart, {
          name: apart[key] ?? key,
          seconds: duration(ms, lang),
        }),
      );
    }
    if (measure.notes.length > 0) {
      parts.push(
        fill(s.writeNotes, {
          notes: oneLine(
            measure.notes.map((note) => noteText(note, lang)).join("; "),
          ),
        }),
      );
    }
  }
  return parts.length > 0 ? `${head} ${parts.join("; ")}.` : head;
}

/**
 * The people's own work at this size (the plan's 2.5): each slice's taps
 * and time, and what the whole task comes to, then the shift change's
 * refreshes against the hosted limit, from the load made due for one.
 */
export function workLines(result: Result, lang: Lang): string[] {
  const words = WORDS[lang];
  const s = words.summary;
  const count = (n: number) => formatValue(n, "count", lang);
  const tasks = words.work as Record<string, { name: string; unit: string }>;
  const lines = result.work.map((work: WorkResult) => {
    const task = tasks[work.task] ?? { name: work.task, unit: "" };
    if (work.why !== null) {
      return fill(s.workNot, { task: task.name, why: oneLine(work.why) });
    }
    if (work.task === "station") {
      // The row's phones are fast; the slowed phone's share, from the one
      // punch, beside it when that ran.
      const slowedMs = work.extra.slowedShareMs;
      const slowedMinutes = work.extra.slowedMinutes;
      return fill(s.workStation, {
        task: task.name,
        done: count(work.done),
        share: duration(work.extra.shareMs ?? 0, lang),
        whole: count(work.whole),
        unit: task.unit,
        minutes: work.minutes.toFixed(1),
        slowed:
          slowedMs === undefined || slowedMinutes === undefined
            ? ""
            : fill(s.workStationSlowed, {
                share: duration(slowedMs, lang),
                minutes: slowedMinutes.toFixed(1),
              }),
        low: (work.extra.reviewLow ?? 0).toFixed(1),
        high: (work.extra.reviewHigh ?? 0).toFixed(1),
      });
    }
    if (work.task === "building") {
      return fill(s.workBuilding, {
        task: task.name,
        taps: count(work.taps),
        seconds: duration(work.ms, lang),
        short: count(work.extra.short ?? 0),
        open: count(work.extra.open ?? 0),
      });
    }
    const capped = capMinutes(work.whole, work.capPerMinute);
    return fill(s.workLine, {
      task: task.name,
      done: count(work.done),
      taps: count(work.taps),
      seconds: duration(work.ms, lang),
      whole: count(work.whole),
      unit: task.unit,
      period:
        work.extra.days === undefined
          ? ""
          : fill(s.workPeriod, { days: count(work.extra.days) }),
      wholeTaps: count(wholeTaps(work)),
      minutes: work.minutes.toFixed(1),
      cap:
        capped === null || work.capPerMinute === null
          ? ""
          : fill(s.workCap, {
              capMinutes: capped.toFixed(1),
              cap: count(work.capPerMinute),
            }),
    });
  });
  const refresh = result.refresh;
  if (refresh?.load && refresh.fromServer > 0 && refresh.note === "") {
    lines.push(
      fill(s.workShiftChange, {
        server: count(refresh.fromServer),
        all: count(refresh.fromServer * refresh.staff),
        staff: count(refresh.staff),
        limit: count(REFRESH_LIMIT),
      }),
    );
  }
  return lines;
}

/** A read's name on the page (words.ts's `reads`). */
function readName(words: Words, read: string) {
  return (words.reads as Record<string, string>)[read] ?? read;
}

/**
 * The database alone (part 3b): a line a read, as its viewer reads it: the
 * rows it returned and examined (for each returned, and the neighbour's
 * against its own rows), its time against its band and its role's own
 * timeout, its buffers, its helpers' calls, PostgREST's own answer, and
 * whether the shape copied is the one PostgREST ran. Then the roles' own
 * timeouts, from setup's facts.
 */
export function planLines(result: Result, lang: Lang): string[] {
  const words = WORDS[lang];
  const s = words.summary;
  const count = (n: number) => formatValue(n, "count", lang);
  const ratio = (n: number) =>
    new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: 1 }).format(
      n,
    );
  const lines = result.plans.map((plan: PlanResult) => {
    const bands = planBands(plan);
    const statement = bands.find((one) => one.metric === "statement");
    const examined = bands.find((one) => one.metric === "examined");
    const neighbour = bands.find((one) => one.metric === "neighbour");
    // A band Postgres's rounding could change says so.
    const bandText = (one: PlanBand) =>
      one.other === null
        ? words.bands[one.band]
        : fill(s.planBandOther, {
            band: words.bands[one.band],
            other: words.bands[one.other],
          });
    const ratios = [
      examined
        ? fill(s.planRatio, {
            ratio: ratio(examined.value),
            band: bandText(examined),
          })
        : "",
      neighbour && plan.ownRows !== null
        ? fill(s.planNeighbour, {
            ratio: ratio(neighbour.value),
            own: count(plan.ownRows),
            verdict:
              plan.examined <= plan.ownRows
                ? s.planNeighbourOwn
                : fill(s.planNeighbourBeyond, {
                    extra: count(plan.examined - plan.ownRows),
                  }),
            band: bandText(neighbour),
          })
        : "",
    ].join("");
    // A function's plan shows no scan: what it examined is inside it,
    // where EXPLAIN doesn't see, and so are the helpers it calls.
    const inside = plan.scans.length === 0;
    const slack = plan.examinedSlack ?? 0;
    const rows = [
      plan.returned === 1
        ? s.planReturnedOne
        : fill(s.planReturned, { n: count(plan.returned) }),
      // Returned with the page, so the ratio counts them too.
      plan.embedded ? fill(s.planEmbedded, { n: count(plan.embedded) }) : "",
      inside
        ? s.planExaminedInside
        : slack > 0
          ? fill(s.planExaminedAbout, {
              n: count(plan.examined),
              slack: count(slack),
            })
          : fill(s.planExamined, { n: count(plan.examined) }),
    ].join("");
    const helpers =
      plan.helpers.mode === "exact"
        ? fill(s.planHelpersExact, { calls: count(plan.helpers.calls) })
        : inside
          ? ""
          : fill(s.planHelpersEstimated, {
              calls: count(plan.helpers.calls),
            });
    const rest = plan.rest
      ? fill(plan.rest.code === "57014" ? s.planRestTimeout : s.planRest, {
          status: String(plan.rest.status),
          seconds: duration(plan.rest.ms, lang),
          code:
            plan.rest.code && plan.rest.code !== "57014"
              ? fill(s.planRestCode, { code: plan.rest.code })
              : "",
        })
      : "";
    const shape =
      plan.shape.why !== null
        ? fill(s.planShapeUnchecked, {
            why:
              (words.untested as Record<string, string>)[plan.shape.why] ??
              oneLine(plan.shape.why),
          })
        : plan.shape.matches === false
          ? fill(s.planShapeDiffers, {
              differences: oneLine(plan.shape.differences.join("; ")),
            })
          : "";
    return fill(s.planLine, {
      read: readName(words, plan.read),
      viewer:
        (words.viewers as Record<string, string>)[plan.viewer] ?? plan.viewer,
      page:
        plan.page !== null && plan.pages !== null
          ? fill(s.planPage, {
              page: count(plan.page),
              pages: count(plan.pages),
            })
          : "",
      rows,
      ratio: ratios,
      ms: formatValue(plan.executionMs, "ms", lang),
      band: words.bands[statement?.band ?? "ok"],
      fine: formatValue(PLAN_BANDS.statement.fine, "ms", lang),
      timeout:
        plan.timeoutMs !== null
          ? fill(s.planTimeout, {
              share: ratio((plan.executionMs / plan.timeoutMs) * 100),
              limit: duration(plan.timeoutMs, lang),
            })
          : "",
      hit: count(plan.hit),
      disk: count(plan.readBlocks),
      helpers,
      rest,
      shape,
    });
  });
  const timeouts = result.meta?.database.timeouts;
  if (lines.length > 0 && timeouts) {
    lines.push(
      fill(s.planTimeouts, {
        list: Object.entries(timeouts)
          .map(([role, value]) => `${role} ${value ?? s.planNoTimeout}`)
          .join(", "),
      }),
    );
  }
  return lines;
}

/**
 * The reads with a number past its broken line (part 3b), each scored as a
 * screen is (that number ÷ its broken line), for the list that orders the
 * fixes: rows examined only when Postgres's rounding could not have put
 * them there.
 */
export function plansBrokenOf(plans: readonly PlanResult[]): Broken[] {
  const out: Broken[] = [];
  for (const plan of plans) {
    const past = planBands(plan)
      .filter((one) => one.band === "broken" && one.other === null)
      .map((one) => ({ ...one, broken: PLAN_BANDS[one.metric].broken }));
    if (past.length === 0) continue;
    past.sort((a, b) => b.value / b.broken - a.value / a.broken);
    const top = past[0];
    if (!top) continue;
    const rows: MetricRow[] = past.map((one) => ({
      screen: plan.read,
      viewer: plan.viewer,
      width: "desktop",
      metric: one.metric,
      unit: one.metric === "statement" ? "ms" : "score",
      from: "warm",
      samples: 1,
      median: one.value,
      p90: one.value,
      fine: PLAN_BANDS[one.metric].fine,
      broken: one.broken,
      band: "broken",
      reason: PLAN_BANDS[one.metric].reason,
      firstGuess: PLAN_BANDS[one.metric].firstGuess,
    }));
    const say = (lang: Lang) => {
      const words = WORDS[lang];
      return fill(words.summary.brokenLine, {
        screen: readName(words, plan.read),
        metrics: past
          .map((one) =>
            fill(words.summary.brokenMetric, {
              metric: words.summary.planMetrics[one.metric],
              width: words.widths.desktop,
              value: formatValue(
                one.value,
                one.metric === "statement" ? "ms" : "score",
                lang,
              ),
              broken: formatValue(
                one.broken,
                one.metric === "statement" ? "ms" : "score",
                lang,
              ),
            }),
          )
          .join("; "),
      });
    };
    out.push({
      screen: plan.read,
      score: Math.round((top.value / top.broken) * 100) / 100,
      rows,
      he: say("he"),
      en: say("en"),
    });
  }
  return out;
}

/**
 * The cost a month's Storage lines (the plan's 2.5): the seed's arithmetic
 * for the payslips and the chat's files, and what this run put up in fact.
 */
export function costLines(result: Result, lang: Lang): string[] {
  const s = WORDS[lang].summary;
  const lines: string[] = [];
  const storage = result.meta?.seed.storage ?? null;
  if (storage) {
    lines.push(
      fill(s.costStorage, {
        kb: storage.payslipKb,
        mb: storage.mbAMonth,
        m50: storage.monthsUntilFull.mb50,
        m200: storage.monthsUntilFull.mb200,
      }),
      fill(s.costChat, {
        pictures: storage.chat.picturesADay,
        pkb: storage.chat.pictureKb,
        d100: storage.chat.daysKept.mb100,
        d200: storage.chat.daysKept.mb200,
      }),
    );
  }
  const upload = result.writes.find(
    (write) => write.write === "upload" && write.done,
  );
  const files = upload?.measure?.counts.files;
  if (upload && files !== undefined) {
    lines.push(
      fill(s.costUploaded, {
        files: formatValue(files, "count", lang),
        month: monthName(upload.detail, lang),
        mb: formatValue(upload.measure?.sentBytes ?? 0, "bytes", lang),
      }),
    );
  }
  return lines;
}

/**
 * Where the page is read: `file` is summary.md, beside its screens/ folder
 * in the run's files; `github` is the job's page, where a relative link to
 * a screenshot leads nowhere.
 */
export type PageFor = "file" | "github";

/**
 * Whether a screen's part at a width measured its press with no Event
 * Timing number in any sample (`eventMs` null: none came, or its wait
 * failed, as the load's note says), so the INP row and its band are
 * missing there.
 */
export function unreportedPress(screen: ScreenResult): boolean {
  const pressed = screen.samples.filter((one) => one.interaction !== null);
  return (
    screen.interaction !== null &&
    pressed.length > 0 &&
    pressed.every((one) => one.interaction?.eventMs === null)
  );
}

/** How many samples the key screens took (MEASURE_SAMPLES): the most any screen took at a width. */
export function keySamplesOf(screens: readonly ScreenResult[]): number {
  return screens.reduce(
    (most, screen) =>
      Math.max(
        most,
        screen.samples.filter(
          (one) => one.kind === "warm" || one.kind === "throttled",
        ).length,
      ),
    1,
  );
}

/** The run's CPU benchmark in words: the desktop's, and the phone's at 4× and 6×. */
export function benchLine(
  screens: readonly ScreenResult[],
  lang: Lang,
): string | null {
  const desktop = screens.find((one) => one.width === "desktop")?.benchmark;
  const phone = screens.find((one) => one.width === "phone")?.benchmark;
  if (!desktop || !phone) return null;
  const ms = (n: number | null) => (n === null ? "?" : duration(n, lang));
  return fill(WORDS[lang].summary.bench, {
    desktop: ms(desktop.ms),
    phone: ms(phone.throttledMs),
    phone6: ms(phone.throttled6Ms),
  });
}

/** The limit of session refreshes in 5 minutes for the whole hosted site (docs/production.md, Rate Limits). */
export const REFRESH_LIMIT = 300;

/** The people who open the app at once at a shift change (the plan's 2.3, "At once"). */
export const SHIFT_CHANGE = 100;

/** A number as the page writes it, in its unit. */
const valueIn = (n: number, unit: Unit, lang: Lang) =>
  formatValue(n, unit, lang);

/** The screens whose loads are written request by request (F6): Today, and the pay screens it shares its reads with. */
export const REQUEST_SCREENS = ["home.", "pay."] as const;

/** How many of a load's kinds of rows are written: the largest. */
const ROWS_SHOWN = 6;

/**
 * The longest chain's links, a run of the same read one after another (a
 * read's pages) folded into one: its name, how many, their time together,
 * and the gaps before and inside it.
 */
export function foldedChain(
  chain: readonly { name: string; ms: number; gap: number }[],
): { name: string; times: number; ms: number; gap: number }[] {
  const out: { name: string; times: number; ms: number; gap: number }[] = [];
  for (const link of chain) {
    const last = out.at(-1);
    if (last && last.name === link.name) {
      last.times += 1;
      last.ms += link.ms;
      last.gap += link.gap;
    } else {
      out.push({ name: link.name, times: 1, ms: link.ms, gap: link.gap });
    }
  }
  return out;
}

/**
 * Each Today and pay load's Supabase requests, one by one (F6): the first
 * plain sample of each screen at each width, its requests by kind, its
 * rows by kind, the longest chain of requests one after another (what the
 * waves are made of, with the server's own time between two links), and
 * its slowest. So a fix's before and after can be read from the job's log.
 */
export function requestLines(
  result: Result,
  title: string,
  lang: Lang,
): string[] {
  const words = WORDS[lang];
  const s = words.summary;
  const count = (n: number) => valueIn(n, "count", lang);
  const ms = (n: number) => duration(n, lang);
  const out: string[] = [];
  const screens = result.screens.filter((screen) =>
    REQUEST_SCREENS.some((prefix) => screen.screen.startsWith(prefix)),
  );
  // Each screen's widths together, in the order the screens came.
  const order = [...new Set(screens.map((screen) => screen.screen))];
  screens.sort(
    (a, b) =>
      order.indexOf(a.screen) - order.indexOf(b.screen) ||
      WIDTHS.indexOf(a.width) - WIDTHS.indexOf(b.width),
  );
  for (const screen of screens) {
    const load = screen.samples.find((sample) => sample.kind === "warm");
    if (!load) continue;
    const { supabase } = load;
    const kinds = Object.entries(supabase.byKind)
      .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
      .map(([name, n]) => `${name} ×${count(n)}`);
    const rows = Object.entries(supabase.rowsByKind)
      .sort(([a, n], [b, m]) => m - n || a.localeCompare(b))
      .slice(0, ROWS_SHOWN)
      .map(([name, n]) => `${name} ${count(n)}`);
    const chain = foldedChain(supabase.chain).map((link) => {
      const name =
        link.times > 1 ? `${link.name} ×${count(link.times)}` : link.name;
      const gap = link.gap > 0 ? ` (+${ms(link.gap)})` : "";
      return `${name} ${ms(link.ms)}${gap}`;
    });
    out.push(
      `- ${fill(s.requestsLine, {
        screen: screenName(screen.screen, title, lang),
        width: words.widthNames[screen.width],
        count: count(supabase.count),
        waves: count(supabase.waves),
        rows: count(supabase.rows),
      })}`,
      `  ${fill(s.requestsKinds, { list: kinds.join(", ") || "-" })}`,
      `  ${fill(s.requestsRows, { list: rows.join(", ") || "-" })}`,
      `  ${fill(s.requestsChain, {
        n: count(supabase.chain.length),
        list: chain.join(" → ") || "-",
      })}`,
      `  ${fill(s.requestsSlowest, {
        list:
          supabase.slowest
            .map((one) => `${one.name} ${ms(one.ms)}`)
            .join(", ") || "-",
      })}`,
    );
  }
  return out;
}

/**
 * The checks against the database (part 2b): what each screen showed
 * against the database's numbers, the silent cuts, the answers in one
 * piece, whether `max_rows` cuts embedded rows, pg_stat_statements, and the
 * roles' statement timeouts.
 */
export function databaseLines(
  result: Result,
  title: string,
  lang: Lang,
): string[] {
  const words = WORDS[lang];
  const s = words.summary;
  const name = (screen: string) => screenName(screen, title, lang);
  const what = (agreement: string) =>
    (words.agreements as Record<string, string>)[agreement] ?? agreement;
  const out: string[] = [];
  // A screen's checks, and those of a screen whose test failed after it
  // read them: said as they came out, never as not read.
  const checked = [...result.screens, ...result.unfinished].flatMap((screen) =>
    screen.agreements.map((agreement) => ({
      screen: screen.screen,
      agreement,
    })),
  );
  if (checked.length === 0) out.push(s.agreementNone);
  for (const { screen, agreement } of checked) {
    const verdict = agreement.ok ? words.done : words.failed;
    const count = (n: number) => valueIn(n, "count", lang);
    if (agreement.shown === null) {
      out.push(
        `- ${fill(s.agreementUnread, {
          screen: name(screen),
          what: what(agreement.name),
          note: oneLine(agreement.note),
        })}`,
      );
    } else if (agreement.items !== null) {
      out.push(
        `- ${fill(s.agreementItems, {
          screen: name(screen),
          what: what(agreement.name),
          differ: count(agreement.differ ?? 0),
          items: count(agreement.items),
          shown: count(agreement.shown),
          database: count(agreement.database),
          note: agreement.note ? `, ${oneLine(agreement.note)}` : "",
          verdict,
        })}`,
      );
    } else {
      out.push(
        `- ${fill(s.agreementLine, {
          screen: name(screen),
          what: what(agreement.name),
          shown: agreement.more
            ? fill(s.more, { n: count(agreement.shown) })
            : count(agreement.shown),
          database: count(agreement.database),
          verdict,
        })}`,
      );
    }
  }
  // The checks the run was to read on the desktop and didn't: a screen
  // left out there for time, or not measured there, never reads as one
  // that agreed.
  const missing: string[] = [];
  for (const [screen, specs] of Object.entries(AGREEMENTS)) {
    const desktop = [...result.screens, ...result.unfinished].filter(
      (one) => one.screen === screen && one.width === "desktop",
    );
    const why =
      desktop.length > 0
        ? s.agreementNotRead
        : result.skipped.some(
              (one) => one.screen === screen && one.width === "desktop",
            )
          ? s.agreementOutOfTime
          : s.agreementNotMeasured;
    for (const spec of specs) {
      if (
        desktop.some((one) =>
          one.agreements.some((agreement) => agreement.name === spec.name),
        )
      ) {
        continue;
      }
      missing.push(`${name(screen)}, ${what(spec.name)} (${why})`);
    }
  }
  if (checked.length > 0 && missing.length > 0) {
    out.push("", fill(s.agreementMissing, { list: missing.join("; ") }));
  }
  // Whether max_rows cuts embedded rows: the one read with them, on /lists/send.
  const shifts = checked.find(
    (one) => one.agreement.name === "shiftPeople" && one.agreement.ok,
  )?.agreement;
  if (shifts && shifts.items !== null) {
    out.push(
      "",
      fill(s.embedded, {
        shifts: valueIn(shifts.items, "count", lang),
        people: valueIn(shifts.database, "count", lang),
        settles: shifts.database > 1000 ? s.embeddedSettles : s.embeddedNot,
      }),
    );
  }

  // The silent cuts, from every load's Content-Range: its render's and
  // after it was up, its press's, its prefetches' and its syncs'; and the
  // first load's and the shift change's, whose cuts are findings too.
  const cuts = new Set<string>();
  const whole = new Map<string, number>();
  const cutsOf = (
    where: string,
    list: readonly { name: string; range: string }[],
  ) => {
    for (const cut of list) {
      cuts.add(
        fill(s.cut, { screen: where, name: cut.name, range: cut.range }),
      );
    }
  };
  for (const screen of result.screens) {
    for (const load of screen.samples) {
      cutsOf(name(screen.screen), [
        ...load.supabase.cuts,
        ...(load.interaction?.cuts ?? []),
        ...(load.prefetch?.cuts ?? []),
        ...(load.sync?.poll?.cuts ?? []),
        ...(load.sync?.moved.cuts ?? []),
      ]);
      for (const [rpc, bytes] of Object.entries(load.supabase.wholeJson)) {
        whole.set(rpc, Math.max(whole.get(rpc) ?? 0, bytes));
      }
    }
  }
  for (const cold of result.cold) {
    cutsOf(`${s.cold}, ${name(cold.screen)}`, cold.load.supabase.cuts);
  }
  cutsOf(s.refresh, result.refresh?.load?.supabase.cuts ?? []);
  out.push(
    "",
    cuts.size === 0 ? s.cutsNone : fill(s.cuts, { list: [...cuts].join("; ") }),
  );
  if (whole.size > 0) {
    out.push(
      "",
      fill(s.wholeJson, {
        list: [...whole]
          .map(([rpc, bytes]) => `${rpc} ${valueIn(bytes, "bytes", lang)}`)
          .join(", "),
      }),
    );
  }

  const database = result.meta?.database;
  if (database) {
    out.push(
      "",
      database.statements === null
        ? s.statementsOk
        : fill(s.statementsNo, { why: oneLine(database.statements) }),
      "",
      fill(s.timeouts, {
        list: Object.entries(database.timeouts)
          .map(([role, timeout]) => `${role} ${timeout ?? s.timeoutNone}`)
          .join(", "),
      }),
    );
    if (database.logMinMessages !== null) {
      out.push("", fill(s.logLevel, { level: database.logMinMessages }));
    }
  }
  return out;
}

/** The median of one number of a screen at a width, from one kind of sample; null when it has none. */
function medianOf(
  rows: readonly MetricRow[],
  screen: string,
  width: Width,
  metric: string,
  from: string,
): number | null {
  return (
    rows.find(
      (row) =>
        row.screen === screen &&
        row.width === width &&
        row.metric === metric &&
        row.from === from,
    )?.median ?? null
  );
}

/**
 * The hosted estimate (part 2b): each screen with a measured pass, at 40
 * and at 15 ms, beside the arithmetic; the pay screens' arithmetic alone.
 * Every figure an estimate.
 */
export function hostedLines(
  result: Result,
  title: string,
  lang: Lang,
): string[] {
  const s = WORDS[lang].summary;
  const ms = (n: number | null) => (n === null ? "?" : duration(n, lang));
  const at = (screen: string, metric: string, from: string) =>
    medianOf(result.rows, screen, "desktop", metric, from);
  const passed = [
    ...new Set(
      result.rows
        .filter((row) => row.from === "hosted40")
        .map((row) => row.screen),
    ),
  ];
  const out: string[] = [s.hostedIntro, ""];
  for (const screen of passed) {
    out.push(
      `- ${fill(s.hostedLine, {
        screen: screenName(screen, title, lang),
        hosted40: ms(at(screen, "hostedEnd", "hosted40")),
        hosted15: ms(at(screen, "hostedEnd", "hosted15")),
        sum40: ms(at(screen, "sumHosted40", "warm")),
      })}`,
    );
  }
  const pay = [
    ...new Set(
      result.rows
        .filter(
          (row) =>
            row.screen.startsWith("pay.") &&
            row.metric === "sumHosted40" &&
            row.width === "desktop",
        )
        .map((row) => row.screen),
    ),
  ];
  out.push(
    "",
    fill(s.hostedSum, {
      pay:
        pay.length === 0
          ? ""
          : fill(s.hostedPay, {
              list: pay
                .map(
                  (screen) =>
                    `${screenName(screen, title, lang)} ${ms(at(screen, "sumHosted40", "warm"))}`,
                )
                .join(", "),
            }),
    }).trim(),
  );
  return out;
}

/** The prefetches measured apart, a line a screen. */
export function prefetchLines(
  result: Result,
  title: string,
  lang: Lang,
): string[] {
  const s = WORDS[lang].summary;
  const out: string[] = [];
  for (const screen of result.screens) {
    for (const load of screen.samples) {
      if (!load.prefetch) continue;
      out.push(
        `- ${fill(s.prefetchLine, {
          screen: screenName(screen.screen, title, lang),
          requests: valueIn(load.prefetch.requests, "count", lang),
          bytes: valueIn(load.prefetch.decoded, "bytes", lang),
          ms: duration(load.prefetch.slowestMs, lang),
          supabase: valueIn(load.prefetch.supabase, "count", lang),
        })}`,
      );
    }
  }
  return out.length === 0 ? [] : [s.prefetchIntro, "", ...out];
}

/** The chat's two syncs, once, and which poll it was. */
export function syncLine(result: Result, lang: Lang): string | null {
  const s = WORDS[lang].summary;
  const sync = result.screens
    .flatMap((screen) => screen.samples)
    .find((load) => load.sync)?.sync;
  if (!sync) return null;
  const call = (one: NonNullable<typeof sync.poll>) =>
    `${duration(one.ms, lang)} (${one.status})`;
  const which =
    sync.pollFrom === "held"
      ? s.syncPollHeld
      : sync.pollFrom === "moved"
        ? s.syncPollMoved
        : "";
  return fill(s.syncLine, {
    poll: sync.poll ? `${call(sync.poll)}, ${which}` : s.syncNoPoll,
    moved: call(sync.moved),
    bytes: valueIn(sync.moved.bytes, "bytes", lang),
    requests: valueIn(sync.moved.requests, "count", lang),
  });
}

/**
 * The shift change, against the hosted limit of refreshes. A load that
 * sent none was not measured at all (its session was not taken as due):
 * it says so, never "within the limit".
 */
export function refreshLine(result: Result, lang: Lang): string | null {
  const s = WORDS[lang].summary;
  const refresh = result.refresh;
  if (!refresh) return null;
  if (!refresh.load || refresh.refreshes === 0 || refresh.note !== "") {
    return fill(s.refreshNone, {
      note: refresh.note || "the load sent no refresh",
    });
  }
  const count = (n: number) => valueIn(n, "count", lang);
  // Only the server's refreshes count against the site's one limit: the
  // browser's leave from each person's own address. At the limit itself
  // nothing else fits in those 5 minutes, so it is never "within".
  const all = refresh.fromServer * refresh.staff;
  return fill(s.refreshLine, {
    refreshes: count(refresh.refreshes),
    server: count(refresh.fromServer),
    limit: count(REFRESH_LIMIT),
    hundred: count(refresh.fromServer * SHIFT_CHANGE),
    staff: count(refresh.staff),
    all: count(all),
    fits:
      all < REFRESH_LIMIT
        ? s.refreshFits
        : all === REFRESH_LIMIT
          ? s.refreshAt
          : s.refreshOver,
  });
}

/** The comparison with the baseline, the growth from the smaller size, and the first guesses. */
export function comparisonLines(
  result: Result,
  title: string,
  lang: Lang,
): string[] {
  const words = WORDS[lang];
  const s = words.summary;
  const name = (screen: string) => screenName(screen, title, lang);
  const metric = (key: string) =>
    (words.metrics as Record<string, string>)[key] ?? key;
  // A write's rows (part 3a) by its own name and its numbers' words.
  const changeName = (change: { screen: string; viewer: string }) =>
    change.viewer === WRITE_VIEWER
      ? writeName(
          words,
          result.writes.find((one) => one.write === change.screen) ?? {
            kind: "write",
            write: change.screen,
            detail: "",
            ms: 0,
            actionMs: null,
            done: true,
          },
          lang,
        )
      : name(change.screen);
  const changeMetric = (change: { metric: string; viewer: string }) =>
    change.viewer === WRITE_VIEWER
      ? ((s.writeMetrics as Record<string, string>)[change.metric] ??
        change.metric)
      : metric(change.metric);
  const out: string[] = [`## ${s.comparison}`, ""];
  const c = result.comparison;
  if (!c.against) out.push(s.comparisonNone);
  else if (c.history) {
    out.push(
      fill(s.comparisonHistory, {
        commit: c.against.commit,
        date: c.against.date.slice(0, 10),
        beforeMonths: c.history.before.months,
        beforeVersion: c.history.before.version,
        months: c.history.now.months,
        version: c.history.now.version,
      }),
    );
  } else {
    out.push(
      fill(s.comparisonHead, {
        commit: c.against.commit,
        date: c.against.date.slice(0, 10),
        compared: valueIn(c.compared, "count", lang),
        changed: valueIn(c.changes.length, "count", lang),
      }),
    );
    if (!c.sameRunner) out.push("", s.comparisonOtherRunner);
    if (c.changes.length === 0) out.push("", s.comparisonSame);
    else {
      out.push("");
      for (const change of c.changes.slice(0, 12)) {
        const also =
          change.expected !== change.before
            ? fill(s.changeScaled, {
                expected: valueIn(change.expected, change.unit, lang),
              })
            : change.dated
              ? s.changeDated
              : "";
        out.push(
          `- ${fill(s.change, {
            screen: changeName(change),
            metric: changeMetric(change),
            width: words.widths[change.width],
            // Rows of one number apart only by their kind of sample.
            kind: change.from === "warm" ? "" : ` (${words.from[change.from]})`,
            // Every number here is better lower.
            direction:
              change.direction === "up" ? s.changeWorse : s.changeBetter,
            before: valueIn(change.before, change.unit, lang),
            now: valueIn(change.now, change.unit, lang),
            also,
          })}`,
        );
      }
    }
  }
  const g = result.growth;
  const size = result.meta?.seed.size ?? 0;
  out.push("");
  if (!g.from) out.push(s.growthNone);
  else {
    const fromLine = fill(s.growthFrom, {
      from: g.from.size,
      commit: g.from.commit,
      date: g.from.date.slice(0, 10),
    });
    out.push(
      `## ${fill(s.growth, { from: g.from.size, size })}`,
      "",
      g.from.commit === result.run.commit
        ? fromLine
        : `${fromLine} ${fill(s.growthOtherCommit, { commit: result.run.commit })}`,
      "",
      s.growthIntro,
      "",
    );
    const past = g.rows.filter((row) => row.band !== "ok");
    if (past.length === 0) out.push(s.growthFine);
    for (const row of past.slice(0, 12)) {
      out.push(
        `- ${fill(s.growthLine, {
          screen: name(row.screen),
          metric: metric(row.metric),
          ratio: row.ratio,
          what:
            (words.quantities as Record<string, string>)[row.quantity] ??
            row.quantity,
          quantity: row.quantityRatio,
          band: words.bands[row.band],
        })}`,
      );
    }
    if (g.shabbat.length > 0) {
      out.push(
        "",
        fill(s.growthShabbat, { screens: g.shabbat.map(name).join(", ") }),
      );
    }
    if (g.otherRunner !== null) {
      out.push(
        "",
        fill(s.growthOtherRunner, {
          from: g.from.size,
          before: g.otherRunner,
          now: `${result.run.runner.cpus} × ${result.run.runner.cpuModel}`,
        }),
      );
    }
  }
  if (result.firstGuesses.length > 0) {
    out.push("", `## ${s.firstGuesses}`, "");
    for (const guess of result.firstGuesses) {
      out.push(
        `- ${fill(s.firstGuessLine, {
          metric: metric(guess.metric),
          worst: valueIn(guess.worst, guess.unit, lang),
          screen: name(guess.screen),
          width: words.widthNames[guess.width],
          fine: valueIn(guess.fine, guess.unit, lang),
          verdict: guess.wellInside ? s.firstGuessKept : s.firstGuessCheck,
        })}`,
      );
    }
  }
  return out;
}

/** The page Orel reads: in Hebrew, the table behind the lines. */
export function summaryOf(
  result: Result,
  titles: Readonly<Record<Lang, string>>,
  lang: Lang = "he",
  pageFor: PageFor = "file",
): string {
  const words = WORDS[lang];
  const s = words.summary;
  const title = titles[lang];
  const out: string[] = [];
  out.push(
    `# ${fill(s.title, { people: result.meta?.seed.size ?? "?" })}`,
    "",
    fill(s.meta, {
      date: result.run.date,
      commit: result.run.commit,
      runner: `${result.run.runner.cpus} × ${result.run.runner.cpuModel}`,
    }),
    "",
    `> ${s.honest}`,
    "",
  );
  // Which of its size's two jobs this page is (./part.ts).
  if (result.run.part === "clock") out.push(s.partClock, "");
  else if (result.run.part === "screens") out.push(s.partScreens, "");
  if (result.meta) {
    out.push(
      fill(s.seed, {
        people: result.meta.seed.size,
        months: result.meta.seed.months,
        seconds: duration(result.meta.seed.ms, lang),
        mb: result.meta.seed.databaseMbAMonth ?? "?",
      }),
      "",
    );
  }
  if (result.screens.length > 0) {
    out.push(fill(s.samples, { key: keySamplesOf(result.screens) }), "");
    const line = benchLine(result.screens, lang);
    if (line) out.push(line, "");
  }

  // A run that stopped before its first test has no screen, check or row:
  // their headings are left out, and its line in `failed` says why.
  // A baseline's /me is in the table alone: it has no line of its own
  // (`resultOf`'s lines).
  const screens = result.lines.map((line) => line.screen);
  const pressName = (name: string) =>
    (words.interactions as Record<string, string>)[name] ?? name;
  if (screens.length > 0) out.push(`## ${s.screens}`, "");
  for (const line of result.lines) {
    const screen = line.screen;
    out.push(`- **${line[lang]}**`);
    const pressed = result.screens.find(
      (one) => one.screen === screen && one.interaction !== null,
    )?.interaction;
    if (pressed) {
      out.push(`  ${fill(s.pressed, { interaction: pressName(pressed) })}`);
    }
    // A press made at no sample of a width: its verdict there is without it.
    const missed = result.screens.filter(
      (one) => one.screen === screen && one.notPressed !== null,
    );
    const first = missed[0]?.notPressed;
    if (first) {
      const widths = joinList(
        WIDTHS.filter((width) => missed.some((one) => one.width === width)).map(
          (width) => words.widths[width],
        ),
        lang,
      );
      out.push(
        `  ${fill(s.notPressed, {
          widths,
          interaction: pressName(first.interaction),
          stage: s.notPressedStage[first.stage],
        })}${first.why ? ` (${oneLine(first.why)})` : ""}`,
      );
    }
    // A press measured at a width where no sample had an Event Timing
    // number: no INP row there, and its verdict is without it.
    const unreported = result.screens.filter(
      (one) => one.screen === screen && unreportedPress(one),
    );
    const press = unreported[0]?.interaction;
    if (press) {
      out.push(
        `  ${fill(s.noEventTiming, {
          widths: joinList(
            WIDTHS.filter((width) =>
              unreported.some((one) => one.width === width),
            ).map((width) => words.widths[width]),
            lang,
          ),
          interaction: pressName(press),
        })}`,
      );
    }
    const shots = WIDTHS.flatMap((width) => {
      const shot = result.screens.find(
        (one) => one.screen === screen && one.width === width,
      )?.screenshot;
      return shot ? [{ name: words.widthNames[width], shot }] : [];
    });
    if (shots.length > 0) {
      out.push(
        `  ${
          pageFor === "file"
            ? fill(s.shots, {
                links: shots
                  .map(({ name, shot }) => `[${name}](${shot})`)
                  .join(" · "),
              })
            : fill(s.shotsApart, {
                widths: shots.map(({ name }) => name).join(" · "),
              })
        }`,
      );
    }
  }
  if (
    screens.length > 0 ||
    result.broken.length > 0 ||
    result.plans.length > 0
  ) {
    out.push("", `## ${s.broken}`, "");
    if (result.broken.length === 0) out.push(s.brokenNone);
    else {
      out.push(s.brokenIntro, "");
      result.broken.forEach((broken, index) => {
        out.push(`${index + 1}. ${broken[lang]}`);
      });
    }
    out.push("");
  }

  // Part 2b: against the database, the hosted estimate, the prefetches,
  // the chat's sync, the shift change, and the comparison between runs.
  if (result.screens.length > 0) {
    out.push(
      `## ${s.database}`,
      "",
      s.databaseIntro,
      "",
      ...databaseLines(result, title, lang),
      "",
      `## ${s.hosted}`,
      "",
      ...hostedLines(result, title, lang),
      "",
    );
    const prefetch = prefetchLines(result, title, lang);
    if (prefetch.length > 0) out.push(`## ${s.prefetch}`, "", ...prefetch, "");
    const sync = syncLine(result, lang);
    if (sync) out.push(`## ${s.sync}`, "", sync, "");
  }
  const refresh = refreshLine(result, lang);
  if (refresh) out.push(`## ${s.refresh}`, "", refresh, "");
  if (result.screens.length > 0) {
    out.push(...comparisonLines(result, title, lang), "");
  }

  if (result.checks.length > 0) {
    out.push(`## ${s.checks}`, "");
    for (const check of result.checks) out.push(`- ${checkLine(check, lang)}`);
    out.push("");
  }

  const writes = result.writes.filter((write) => sectionOf(write) === "writes");
  if (writes.length > 0) {
    out.push(`## ${s.writes}`, "");
    // Part 3a's writes say how they were made; setup's closes and station alone need not.
    if (writes.some((write) => write.measure !== undefined)) {
      out.push(s.writesIntro, "");
    }
    for (const write of writes) out.push(`- ${writeLine(write, lang)}`);
    out.push("");
  }
  // Part 3b's clock and loads at once, each under a heading of its own.
  for (const [section, heading, intro] of [
    ["clock", s.clock, s.clockIntro],
    ["bursts", s.bursts, s.burstsIntro],
  ] as const) {
    const these = result.writes.filter((write) => sectionOf(write) === section);
    if (these.length === 0) continue;
    out.push(`## ${heading}`, "", intro, "");
    for (const write of these) out.push(`- ${writeLine(write, lang)}`);
    out.push("");
  }
  const plans = planLines(result, lang);
  if (plans.length > 0) {
    out.push(
      `## ${s.plans}`,
      "",
      s.plansIntro,
      "",
      ...plans.map((line) => `- ${line}`),
      "",
    );
  }

  const work = workLines(result, lang);
  if (result.work.length > 0 && work.length > 0) {
    out.push(
      `## ${fill(s.work, { people: result.meta?.seed.size ?? "?" })}`,
      "",
      s.workIntro,
      "",
      ...work.map((line) => `- ${line}`),
      "",
    );
  }

  const cost = costLines(result, lang);
  if (cost.length > 0) {
    out.push(`## ${s.cost}`, "", ...cost.map((line) => `- ${line}`), "");
  }

  if (result.cold.length > 0) {
    out.push(`## ${s.cold}`, "");
    for (const cold of result.cold) {
      out.push(
        `- ${fill(s.coldLine, {
          screen: screenName(cold.screen, title, lang),
          viewer:
            (words.viewers as Record<string, string>)[cold.viewer] ??
            cold.viewer,
          server: cold.load.server
            ? duration(cold.load.server.endMs, lang)
            : "?",
          month: monthName(cold.month, lang),
        })}`,
      );
    }
    out.push("");
  }

  if (result.failed.length > 0) {
    out.push(fill(s.incomplete, { tests: result.failed.join("; ") }), "");
  }

  if (result.rows.length === 0) return out.join("\n");
  const requests = requestLines(result, title, lang);
  if (requests.length > 0) {
    out.push(
      "<details>",
      `<summary>${s.requests}</summary>`,
      "",
      s.requestsIntro,
      "",
      ...requests,
      "",
      "</details>",
      "",
    );
  }
  // Folded behind its title, as Orel decided ("והטבלה המלאה בקישור"); the
  // blank line after the title lets GitHub draw the table inside.
  out.push("<details>", `<summary>${s.table}</summary>`, "", s.tableHead);
  out.push(`|${" --- |".repeat(11)}`);
  for (const row of result.rows) {
    const value = (n: number | null) =>
      n === null ? "" : formatValue(n, row.unit, lang);
    out.push(
      `| ${[
        screenName(row.screen, title, lang),
        (words.viewers as Record<string, string>)[row.viewer] ?? row.viewer,
        words.widthNames[row.width],
        words.metrics[row.metric as MetricKey] ?? row.metric,
        String(row.samples),
        words.from[row.from],
        value(row.median),
        value(row.p90),
        value(row.fine),
        value(row.broken),
        row.band ? words.bands[row.band] : "",
      ]
        .map(cell)
        .join(" | ")} |`,
    );
  }
  out.push("", "</details>", "");
  return out.join("\n");
}

/** Everything the run's tests handed over, put together and checked, and compared with the baseline. */
export function resultOf(
  parts: readonly Part[],
  failed: readonly string[],
  run: Result["run"],
  titles: Readonly<Record<Lang, string>>,
  baseline: Baseline = readBaseline(),
): Result {
  const screens = parts.filter((p): p is ScreenResult => p.kind === "screen");
  const skipped = parts.filter((p): p is SkippedResult => p.kind === "skipped");
  // The checks kept as they were read, where the screen's own part (which
  // carries them too) never came: its test failed after them.
  const unfinished = parts.filter(
    (p): p is AgreementsResult =>
      p.kind === "agreements" &&
      !screens.some((one) => one.screen === p.screen && one.width === p.width),
  );
  const measured = metricRows(screens);
  const rows = [
    ...measured,
    ...derivedRows(screens, measured),
    ...statementRows(screens),
  ];
  const meta = parts.find((p): p is Meta => p.kind === "meta") ?? null;
  const size = meta?.seed.size ?? 0;
  // In the plan's order (SCREENS), whichever width a screen's first part
  // came from (last month's pay comes first from the tablet, the owner's
  // and the swaps from the desktop), a screen left out for time at every
  // width too; one SCREENS doesn't name after them, as it came.
  const order = (screen: string) => {
    const at = SCREENS.findIndex((spec) => spec.key === screen);
    return at === -1 ? SCREENS.length : at;
  };
  const keys = [
    ...new Set(
      parts.flatMap((p) =>
        (p.kind === "screen" || p.kind === "skipped") && !p.baseline
          ? [p.screen]
          : [],
      ),
    ),
  ].sort((a, b) => order(a) - order(b));
  const cut = (screen: string) =>
    skipped.filter((one) => one.screen === screen).map((one) => one.width);
  // This run as a baseline row set, against the baseline of its size, and
  // grown from the baseline's smaller one.
  const writes = parts.filter((p): p is WriteResult => p.kind === "write");
  const now = baselineRunOf({ run, meta, screens, rows, writes });
  return Result.parse({
    run,
    meta,
    screens,
    skipped,
    unfinished,
    cold: parts.filter((p): p is ColdResult => p.kind === "cold"),
    refresh:
      parts.find((p): p is RefreshResult => p.kind === "refresh") ?? null,
    comparison: compareRuns(now, baseline.sizes[String(size)] ?? null, size),
    growth: growthOf(now, size, baseline),
    firstGuesses: firstGuessesOf(rows, size),
    writes,
    work: parts.filter((p): p is WorkResult => p.kind === "work"),
    plans: parts.filter((p): p is PlanResult => p.kind === "plan"),
    checks: parts.filter((p): p is CheckResult => p.kind === "check"),
    rows,
    lines: keys.map((screen) => ({
      screen,
      he: lineOf(screen, rows, titles.he, "he", cut(screen)),
      en: lineOf(screen, rows, titles.en, "en", cut(screen)),
    })),
    // The screens', the writes' and the reads' together, the farthest past first.
    broken: [
      ...brokenOf(rows, titles),
      ...writesBrokenOf(writes),
      ...plansBrokenOf(parts.filter((p): p is PlanResult => p.kind === "plan")),
    ].sort((a, b) => b.score - a.score),
    failed,
  });
}

/**
 * The line `failed` takes when the run failed and no test did, so the page
 * never reads as a whole run: Playwright stopped before the first test (the
 * app's /sign-in not answering in time, a port in use, a spec that doesn't
 * load), or a worker failed after them. With Playwright's own errors, each
 * by its first line.
 */
export function stopLine(
  status: FullResult["status"],
  ran: boolean,
  errors: readonly string[],
  lang: Lang,
): string {
  const words = WORDS[lang];
  return fill(ran ? words.endedFailed : words.stopped, {
    status,
    why: errors.length > 0 ? errors.join("; ") : words.noReason,
  });
}

/**
 * What did not pass: each test that failed or did not run, each result that
 * doesn't read, and, when the run failed with none of them, its stop.
 */
export function failedOf(
  tests: readonly TestCase[],
  unreadable: readonly string[],
  status: FullResult["status"],
  errors: readonly string[],
): string[] {
  const failed = [
    ...tests
      .filter((test) => test.outcome() !== "expected")
      .map((test) => {
        const status = test.results.at(-1)?.status ?? "did not run";
        // A test skipped with a reason says it in words: the measuring
        // specs skip only a screen left out for time, whose reason names
        // the screen and its width in Hebrew (`outOfTimeLine`).
        const why = test.annotations?.find(
          (note) => note.type === "skip" && note.description,
        )?.description;
        if (status === "skipped" && why) return why;
        return `${test.parent.project()?.name ?? ""}: ${test.title} (${status})`;
      }),
    ...unreadable,
  ];
  if (status !== "passed" && failed.length === 0) {
    const ran = tests.some((test) => test.results.length > 0);
    failed.push(stopLine(status, ran, errors, "he"));
  }
  return failed;
}

/**
 * The screen's title in each language, from the app's words; the key when
 * they don't read (a key renamed in messages/*.json), so a page is written
 * all the same.
 */
export function titlesOf(
  read: (lang: Lang) => { app: { pay: { title: string } } } = appWords,
): Record<Lang, string> {
  try {
    return { he: read("he").app.pay.title, en: read("en").app.pay.title };
  } catch {
    return { he: "app.pay.title", en: "app.pay.title" };
  }
}

/** A global error's first line, its colours taken out. */
export function errorLine(error: TestError): string | null {
  const text = stripVTControlCharacters(error.message ?? error.value ?? "");
  const first = text
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line !== "");
  return first ? first.slice(0, 300) : null;
}

function git(args: string[]): string {
  try {
    return execFileSync("git", args, { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function runInfo(): Result["run"] {
  const cores = cpus();
  return {
    id: process.env.MEASURE_RUN_ID ?? "",
    commit: (
      process.env.MEASURE_COMMIT ||
      process.env.GITHUB_SHA ||
      git(["rev-parse", "HEAD"])
    ).slice(0, 12),
    branch:
      process.env.MEASURE_BRANCH ||
      process.env.GITHUB_HEAD_REF ||
      process.env.GITHUB_REF_NAME ||
      git(["rev-parse", "--abbrev-ref", "HEAD"]),
    date: new Date().toISOString(),
    part: partOf(process.env.MEASURE_PART),
    runner: {
      os: `${type()} ${release()}`,
      cpus: cores.length,
      cpuModel: cores[0]?.model.trim() ?? "",
      memoryGb: Math.round(totalmem() / 1024 ** 3),
    },
  };
}

export default class MeasureReporter implements Reporter {
  private suite: Suite | null = null;
  private readonly parts: Part[] = [];
  private readonly unreadable: string[] = [];
  private readonly errors: string[] = [];

  onBegin(_config: FullConfig, suite: Suite) {
    this.suite = suite;
  }

  /** Errors of no test: a web server, a spec that doesn't load, a worker. */
  onError(error: TestError) {
    const line = errorLine(error);
    if (line) this.errors.push(line);
  }

  onTestEnd(test: TestCase, result: TestResult) {
    for (const attachment of result.attachments) {
      if (attachment.name !== PART || !attachment.body) continue;
      const parsed = Part.safeParse(
        JSON.parse(attachment.body.toString("utf8")),
      );
      if (parsed.success) this.parts.push(parsed.data);
      else this.unreadable.push(`${test.title}: a result that doesn't read`);
    }
  }

  onEnd(end: FullResult) {
    // Before the first test the suite may be null, or Playwright's empty one.
    const failed = failedOf(
      this.suite?.allTests() ?? [],
      this.unreadable,
      end.status,
      this.errors,
    );
    const titles = titlesOf();
    const result = resultOf(this.parts, failed, runInfo(), titles);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(
      outPath(FILES.result),
      `${JSON.stringify(result, null, 2)}\n`,
    );
    // This run as a baseline of its size, for whoever updates
    // measure/baseline.json in a reviewed pull request (docs/measure.md).
    if (result.meta && result.screens.length > 0) {
      const candidate: Baseline = {
        version: 1,
        sizes: { [String(result.meta.seed.size)]: baselineRunOf(result) },
      };
      writeFileSync(
        outPath(FILES.baseline),
        `${JSON.stringify(candidate, null, 2)}\n`,
      );
    }
    writeFileSync(outPath(FILES.summary), summaryOf(result, titles, "he"));
    const step = process.env.GITHUB_STEP_SUMMARY;
    if (step) {
      appendFileSync(step, `${summaryOf(result, titles, "he", "github")}\n`);
    }
  }

  printsToStdio() {
    return false;
  }
}
