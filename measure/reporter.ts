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
import { appWords } from "./app-words";
import {
  bandFor,
  bandOf,
  DERIVED,
  type DerivedKey,
  METRICS,
  type MetricKey,
  type Unit,
  worse,
} from "./budgets";
import { median, p90 } from "./collect";
import {
  type BandName,
  type CheckResult,
  type ColdResult,
  type Meta,
  type MetricRow,
  PART,
  Part,
  Result,
  type ScreenResult,
  type Width,
  type WriteResult,
} from "./result";
import { FILES, OUT, outPath } from "./run-env";
import { fill, type Lang, WORDS, type Words } from "./words";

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
 * the fixes (`brokenOf`), the press each screen was measured with, the
 * samples each width took and the CPU benchmark, and each screen's data
 * beyond the same viewer's /me (`dataBeyondMe`). No baseline yet: part 2b
 * writes the first and compares with it.
 */

const WIDTHS: readonly Width[] = ["phone", "tablet", "desktop"];

/** Each number of each screen at each width: its median, p90 and band. */
export function metricRows(screens: readonly ScreenResult[]): MetricRow[] {
  const rows: MetricRow[] = [];
  for (const screen of screens) {
    for (const [key, metric] of Object.entries(METRICS) as [
      MetricKey,
      (typeof METRICS)[MetricKey],
    ][]) {
      for (const from of metric.from) {
        const values = screen.samples
          .filter((sample) => sample.kind === from)
          .map(metric.value)
          .filter((value): value is number => value !== null);
        if (values.length === 0) continue;
        const band = bandFor(key, screen.screen, screen.width, from);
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

/** The worst band at each width a screen was measured at. */
export function verdictsOf(
  rows: readonly MetricRow[],
  screen: string,
): Partial<Record<Width, BandName>> {
  const verdicts: Partial<Record<Width, BandName>> = {};
  for (const row of rows) {
    if (row.screen !== screen || row.band === null) continue;
    const before = verdicts[row.width];
    verdicts[row.width] = before ? worse(before, row.band) : row.band;
  }
  return verdicts;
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
 * בטלפון ובטאבלט, איטי במחשב"), how long the phone took to be ready, and the
 * number farthest past its band when one is, with where it was read.
 */
export function lineOf(
  screen: string,
  rows: readonly MetricRow[],
  title: string,
  lang: Lang,
): string {
  const words = WORDS[lang];
  const name = screenName(screen, title, lang);
  const verdicts = verdictsOf(rows, screen);
  const order: BandName[] = [];
  for (const width of WIDTHS) {
    const band = verdicts[width];
    if (band && !order.includes(band)) order.push(band);
  }
  if (order.length === 0) return fill(words.notMeasured, { screen: name });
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
    const where =
      past.from === "throttled" ? words.throttledWidths : words.widths;
    line += ` ${fill(words.farthest, {
      metric: words.metrics[past.metric as MetricKey] ?? past.metric,
      width: where[past.width],
      value: formatValue(past.median, past.unit, lang),
      fine: formatValue(past.fine, past.unit, lang),
    })}`;
  }
  return line;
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
        const where = (row: MetricRow) =>
          row.from === "throttled" ? words.throttledWidths : words.widths;
        return fill(words.summary.brokenLine, {
          screen: screenName(screen, titles[lang], lang),
          metrics: mine
            .slice(0, 3)
            .map((row) =>
              fill(words.summary.brokenMetric, {
                metric: words.metrics[row.metric as MetricKey] ?? row.metric,
                width: where(row)[row.width],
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

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, "; ");
const cell = (text: string) => oneLine(text).replace(/\|/g, "\\|");

function checkName(words: Words, check: string) {
  return (words.checks as Record<string, string>)[check] ?? check;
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
 * Where the page is read: `file` is summary.md, beside its screens/ folder
 * in the run's files; `github` is the job's page, where a relative link to
 * a screenshot leads nowhere.
 */
export type PageFor = "file" | "github";

/** How many samples the key screens took (MEASURE_SAMPLES): the most any screen took at a width. */
export function keySamplesOf(screens: readonly ScreenResult[]): number {
  return screens.reduce(
    (most, screen) =>
      Math.max(
        most,
        screen.samples.filter((one) => one.kind !== "throttled6").length,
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
  // A baseline's /me is in the table alone: it has no line of its own.
  const screens = [
    ...new Set(
      result.screens.filter((one) => !one.baseline).map((one) => one.screen),
    ),
  ];
  if (screens.length > 0) out.push(`## ${s.screens}`, "");
  for (const screen of screens) {
    out.push(`- **${lineOf(screen, result.rows, title, lang)}**`);
    const pressed = result.screens.find(
      (one) => one.screen === screen && one.interaction !== null,
    )?.interaction;
    if (pressed) {
      out.push(
        `  ${fill(s.pressed, {
          interaction:
            (words.interactions as Record<string, string>)[pressed] ?? pressed,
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
  if (screens.length > 0) {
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

  if (result.checks.length > 0) {
    out.push(`## ${s.checks}`, "");
    for (const check of result.checks) {
      out.push(
        `- ${checkName(words, check.check)}: ${check.ok ? words.done : `${words.failed} (${oneLine(check.detail)})`}`,
      );
    }
    out.push("");
  }

  if (result.writes.length > 0) {
    out.push(`## ${s.writes}`, "");
    for (const write of result.writes) {
      const name = writeName(words, write, lang);
      out.push(
        `- ${
          write.done
            ? fill(s.writeLine, {
                write: name,
                seconds: duration(write.ms, lang),
              })
            : fill(s.writeSkipped, { write: name })
        }`,
      );
    }
    out.push("");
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

/** Everything the run's tests handed over, put together and checked. */
export function resultOf(
  parts: readonly Part[],
  failed: readonly string[],
  run: Result["run"],
  titles: Readonly<Record<Lang, string>>,
): Result {
  const screens = parts.filter((p): p is ScreenResult => p.kind === "screen");
  const measured = metricRows(screens);
  const rows = [...measured, ...derivedRows(screens, measured)];
  const keys = [
    ...new Set(screens.filter((one) => !one.baseline).map((one) => one.screen)),
  ];
  return Result.parse({
    run,
    meta: parts.find((p): p is Meta => p.kind === "meta") ?? null,
    screens,
    cold: parts.filter((p): p is ColdResult => p.kind === "cold"),
    writes: parts.filter((p): p is WriteResult => p.kind === "write"),
    checks: parts.filter((p): p is CheckResult => p.kind === "check"),
    rows,
    lines: keys.map((screen) => ({
      screen,
      he: lineOf(screen, rows, titles.he, "he"),
      en: lineOf(screen, rows, titles.en, "en"),
    })),
    broken: brokenOf(rows, titles),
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
        // A test skipped says why: a screen left out for time, in words.
        const why = test.annotations?.find(
          (note) => note.type === "skip" && note.description,
        )?.description;
        return `${test.parent.project()?.name ?? ""}: ${test.title} (${status}${why ? `: ${why}` : ""})`;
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
