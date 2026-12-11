import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  bandOf,
  GROWTH_BY_ITSELF,
  growthBandFor,
  WELL_INSIDE,
} from "./budgets";
import { BURSTS } from "./bursts";
import {
  Baseline,
  type BaselineRow,
  type BaselineRun,
  type Change,
  type Comparison,
  type FirstGuess,
  type Growth,
  type GrowthRow,
  type MetricRow,
  type Result,
  type ScreenResult,
  type WriteResult,
} from "./result";
import { SIZES, type Size, TEAMS } from "./scale/shape";
import { linesTotal } from "./writes";

/**
 * Comparing a run with the ones before it (the plan's section 3, part 2b):
 * measure/baseline.json holds a run's numbers per size, changed only in a
 * reviewed pull request; each run is compared with the baseline of its own
 * size, and its growth read from the baseline's smaller size. Numbers never
 * fail a run: a change is said on the page, and the fix PRs show theirs
 * before and after.
 *
 * - Counts and sizes (requests, waves, rows, bytes, DOM nodes) carry the
 *   signal: a change past ±5% is said. A screen of this month (its rows
 *   move with the day of the month) read on another day than the
 *   baseline's says so beside it (`dated`).
 * - Times only between runners of one kind (CPU model and count), past
 *   +20% and +50 ms; a phone's (4× and 6×) first scaled by the two runs'
 *   CPU benchmarks, since 4× of a fast runner and of a slow one are two
 *   phones.
 * - Growth from 30 to 300: each screen's numbers against what it grows
 *   with (`QUANTITY`, from the two seeds' own counts), requests and waves
 *   by themselves (./budgets.ts); the database's time only between runners
 *   of one kind, as any time.
 */

export const BASELINE_FILE = join(__dirname, "baseline.json");

/** measure/baseline.json, or an empty one when there is none yet. */
export function readBaseline(path = BASELINE_FILE): Baseline {
  if (!existsSync(path)) return { version: 1, sizes: {} };
  return Baseline.parse(JSON.parse(readFileSync(path, "utf8")));
}

/** A count or a size moves the signal past this share of the baseline's. */
export const COUNT_TOLERANCE = 0.05;
/** A time is said only past this share more of the baseline's… */
export const TIME_SHARE = 0.2;
/** …and this many milliseconds. */
export const TIME_MS = 50;

/**
 * The screens of this month, whose rows move with the day of the month:
 * the pay screens' this month, one person's month, and the team's hours
 * since the start of last month, first and drawn whole.
 */
export const DATED: readonly string[] = [
  "pay.this",
  "pay.owner",
  "clock.person",
  "clock.team",
  "clock.team.rest",
];

/** The kinds of sample a phone's time comes from, each with its benchmark. */
const PHONE_BENCH = {
  throttled: "phone",
  throttled6: "phone6",
} as const;

/** This run's CPU benchmarks: the desktop's, and the phone's at 4× and 6×. */
export function benchOf(
  screens: readonly ScreenResult[],
): BaselineRun["bench"] {
  const desktop = screens.find((one) => one.width === "desktop")?.benchmark;
  const phone = screens.find((one) => one.width === "phone")?.benchmark;
  return {
    desktop: desktop?.ms ?? null,
    phone: phone?.throttledMs ?? null,
    phone6: phone?.throttled6Ms ?? null,
  };
}

/** A write's rows in a baseline go by this viewer: never a screen's, never grown. */
export const WRITE_VIEWER = "write";

/**
 * The chat syncs a write's own screen sends on every run, counted as part
 * of the write: the conversation's screen syncs once as soon as its message
 * is delivered (`delivered` calls `chat.syncNow()`, which runs at once, or
 * once more right after a sync already on its way), and the write's window
 * waits for quiet after the answer, so it always hears that one.
 */
export const OWN_SYNCS: Readonly<Record<string, number>> = { messageUi: 1 };

/**
 * A write's fixed counts as rows of a baseline (part 3a): its requests, its
 * waves, the bell's lines it touched and its action's body, compared as a
 * screen's counts are, so a fix PR shows its write before and after. Its
 * times are not: they move with the runner more than its counts do. Nor
 * are the requests and waves of a write whose window caught a chat sync
 * past its own (`OWN_SYNCS`; its `background` note): the conversation's
 * screen also syncs on a timer, every few seconds while it moves, so
 * whether one of those fell inside, its Supabase calls with it, is chance.
 * Nor are a load at once's (./bursts.ts): how many the chat's people ask
 * moves with how fast they are answered (4 s after each answer), and the
 * calls of a request stopped at 30 s may end past any burst's window.
 */
export function writeRowsOf(writes: readonly WriteResult[]): BaselineRow[] {
  return writes.flatMap((write) => {
    const measure = write.measure;
    if (!write.done || !measure) return [];
    const own = OWN_SYNCS[write.write] ?? 0;
    const synced =
      BURSTS.some((burst) => burst.key === write.write) ||
      measure.notes.some(
        (note) => note.key === "background" && Number(note.values.syncs) > own,
      );
    const row = (
      metric: string,
      unit: BaselineRow["unit"],
      median: number | null,
    ): BaselineRow[] =>
      median === null
        ? []
        : [
            {
              screen: write.write,
              viewer: WRITE_VIEWER,
              width: "desktop",
              metric,
              unit,
              from: "warm",
              samples: 1,
              median,
            },
          ];
    return [
      ...row("requests", "count", synced ? null : measure.requests),
      ...row("waves", "count", synced ? null : measure.waves),
      ...row("lines", "count", linesTotal(measure.lines)),
      ...row("bodyBytes", "bytes", measure.bodyBytes),
    ];
  });
}

/** This run as a baseline of its size: what measure/out/baseline.json holds. */
export function baselineRunOf(
  result: Pick<Result, "run" | "meta" | "screens" | "rows"> & {
    writes?: readonly WriteResult[];
  },
): BaselineRun {
  return {
    commit: result.run.commit,
    branch: result.run.branch,
    date: result.run.date,
    runner: result.run.runner,
    seed: result.meta
      ? { version: result.meta.seed.version, months: result.meta.seed.months }
      : null,
    bench: benchOf(result.screens),
    anchor: result.meta?.anchor ?? null,
    counts: result.meta?.seed.counts.scale ?? {},
    rows: [
      ...result.rows.map((row) => ({
        screen: row.screen,
        viewer: row.viewer,
        width: row.width,
        metric: row.metric,
        unit: row.unit,
        from: row.from,
        samples: row.samples,
        median: row.median,
      })),
      ...writeRowsOf(result.writes ?? []),
    ],
  };
}

const keyOf = (
  row: Pick<MetricRow, "screen" | "viewer" | "width" | "metric" | "from">,
) => `${row.screen}|${row.viewer}|${row.width}|${row.metric}|${row.from}`;

/** The day of the month of a run's moment (`YYYY-MM-DD`), or null. */
const dayOf = (anchor: BaselineRun["anchor"]) => anchor?.date.slice(8) ?? null;

/**
 * The two runs' histories when they differ, the seed's version or its
 * months (a run by hand may ask for 1 to 36); null when they are the same,
 * or when either is not known.
 */
export function historyDiffers(
  now: BaselineRun,
  base: BaselineRun,
): Comparison["history"] {
  if (!now.seed || !base.seed) return null;
  return now.seed.version === base.seed.version &&
    now.seed.months === base.seed.months
    ? null
    : { before: base.seed, now: now.seed };
}

/** Whether two runs ran on runners of one kind (CPU model and count): times are compared only then. */
export const sameRunnerOf = (
  a: Pick<BaselineRun, "runner">,
  b: Pick<BaselineRun, "runner">,
) => a.runner.cpuModel === b.runner.cpuModel && a.runner.cpus === b.runner.cpus;

/**
 * What moved against the baseline of the same size, past its tolerance;
 * nothing when there is no baseline, or when the two runs were seeded with
 * another history (`historyDiffers`), since then every row moves with it.
 * Times only on the same kind of runner, a phone's scaled by the
 * benchmarks first.
 */
export function compareRuns(
  now: BaselineRun,
  base: BaselineRun | null,
  size: number,
): Comparison {
  if (!base) {
    return {
      against: null,
      sameRunner: false,
      history: null,
      compared: 0,
      changes: [],
    };
  }
  const sameRunner = sameRunnerOf(base, now);
  const against = { commit: base.commit, date: base.date, size };
  const history = historyDiffers(now, base);
  if (history) {
    return { against, sameRunner, history, compared: 0, changes: [] };
  }
  const before = new Map(base.rows.map((row) => [keyOf(row), row]));
  const dated = dayOf(base.anchor) !== dayOf(now.anchor);
  const changes: Change[] = [];
  let compared = 0;
  for (const row of now.rows) {
    const old = before.get(keyOf(row));
    if (!old || old.unit !== row.unit) continue;
    const time = row.unit === "ms";
    if (time && !sameRunner) continue;
    compared += 1;
    let expected = old.median;
    if (time && row.from in PHONE_BENCH) {
      const bench = PHONE_BENCH[row.from as keyof typeof PHONE_BENCH];
      const mine = now.bench[bench];
      const theirs = base.bench[bench];
      if (mine && theirs) expected = old.median * (mine / theirs);
    }
    const moved = time
      ? Math.abs(row.median - expected) > TIME_MS &&
        (row.median > expected * (1 + TIME_SHARE) ||
          row.median < expected / (1 + TIME_SHARE))
      : expected === 0
        ? row.median !== 0
        : Math.abs(row.median - expected) / expected > COUNT_TOLERANCE;
    if (!moved) continue;
    changes.push({
      screen: row.screen,
      viewer: row.viewer,
      width: row.width,
      metric: row.metric,
      unit: row.unit,
      from: row.from,
      before: old.median,
      expected: Math.round(expected),
      now: row.median,
      ratio:
        expected === 0 ? 0 : Math.round((row.median / expected) * 100) / 100,
      direction: row.median > expected ? "up" : "down",
      dated: !time && dated && DATED.includes(row.screen),
    });
  }
  changes.sort(
    (a, b) =>
      Math.abs(Math.log(b.ratio || 1)) - Math.abs(Math.log(a.ratio || 1)),
  );
  return { against, sameRunner, history: null, compared, changes };
}

/**
 * What each screen grows with (the plan's 2.2, its last column), as one of
 * the seed's counts of the test business; null for a screen that grows
 * with nothing (a person's own, the profile), whose quantity is 1.
 */
export const QUANTITY: Readonly<Record<string, string | null>> = {
  "pay.this": "entries",
  "pay.last": "entries",
  "pay.owner": "entries",
  build: "shifts",
  "home.owner": "memberships_active",
  "home.scheduler": "memberships_active",
  "home.lead": "memberships_active",
  "home.worker": "memberships_active",
  "home.accountant": "memberships_active",
  "chat.list": "memberships_active",
  "chat.team.worker": "memberships_active",
  "chat.team.scheduler": "memberships_active",
  team: "memberships",
  "team.rest": "memberships",
  "team.person": null,
  "console.business": "memberships",
  "documents.send": "memberships_active",
  clock: null,
  "clock.team": "entries_waiting_none",
  "clock.team.rest": "entries_waiting_none",
  "clock.person": null,
  schedule: "shifts",
  notifications: "lines",
  departments: "department_members",
  me: null,
  "documents.procedure": "recipients",
  "chat.info": "memberships_active",
  activity: "log",
  roles: "memberships_active",
  access: "memberships_active",
  availability: "submissions",
  "lists.send": "memberships_active",
  // The office's list of documents, measured after part 3a's uploads.
  "documents.office": "documents",
  "console.home": "documents",
  swaps: "swaps",
  // A month of lists by the day, beside the hours.
  insights: "lists",
};

/**
 * The screens Shabbat's closing touches (availability and filling a week,
 * modules/scheduling/manifest.ts; packages/domain/fill-week.ts): their
 * growth is read only between sizes with the same setting, and 30 closes
 * on Shabbat while 300 runs round the clock (measure/scale/shape.ts).
 */
export const SHABBAT_SCREENS: readonly string[] = ["build", "availability"];

/** The size a run grows from: the baseline's largest below it, or null. */
export function growsFrom(size: number, base: Baseline): Size | null {
  const below = SIZES.filter(
    (one) => one < size && base.sizes[String(one)] !== undefined,
  );
  return below.length > 0 ? (below[below.length - 1] ?? null) : null;
}

/** The width a screen's growth is read at: where its page numbers are judged, the widest it has. */
function widestOf(
  rows: readonly Pick<MetricRow, "screen" | "width">[],
  screen: string,
) {
  for (const width of ["desktop", "tablet", "phone"] as const) {
    if (rows.some((row) => row.screen === screen && row.width === width)) {
      return width;
    }
  }
  return null;
}

/**
 * A run's growth from the baseline's smaller size: every number the plan
 * judges by its growth (./budgets.ts, `growthBandFor`), at the screen's
 * widest width, against what the screen grows with, the screens Shabbat
 * touches left out when the two sizes differ in it. A time (the database's,
 * `dbMs`) only when the baseline's smaller size ran on a runner of the same
 * kind: each size is a job of its own, and two jobs of one run may land on
 * two CPUs, whose speed would read as growth (`otherRunner`, said on the
 * page).
 */
export function growthOf(
  now: BaselineRun,
  size: number,
  base: Baseline,
): Growth {
  const fromSize = growsFrom(size, base);
  const from = fromSize === null ? null : base.sizes[String(fromSize)];
  if (fromSize === null || !from) {
    return { from: null, otherRunner: null, shabbat: [], rows: [] };
  }
  const otherRunner = sameRunnerOf(from, now)
    ? null
    : `${from.runner.cpus} × ${from.runner.cpuModel}`;
  const shabbatDiffers =
    TEAMS[fromSize].roundTheClock !==
    (TEAMS[size as Size]?.roundTheClock ?? true);
  const before = new Map(from.rows.map((row) => [keyOf(row), row]));
  const rows: GrowthRow[] = [];
  const left = new Set<string>();
  // A write grows with no screen's quantity: compared, never grown.
  const screens = [
    ...new Set(
      now.rows
        .filter((row) => row.viewer !== WRITE_VIEWER)
        .map((row) => row.screen),
    ),
  ];
  for (const screen of screens) {
    if (shabbatDiffers && SHABBAT_SCREENS.includes(screen)) {
      left.add(screen);
      continue;
    }
    const width = widestOf(now.rows, screen);
    const quantity = QUANTITY[screen] ?? null;
    const grew = (counts: Record<string, number>) =>
      quantity === null ? 1 : (counts[quantity] ?? 0);
    const quantityRatio =
      quantity === null || grew(from.counts) === 0
        ? 1
        : grew(now.counts) / grew(from.counts);
    for (const row of now.rows) {
      if (row.screen !== screen || row.width !== width || row.from !== "warm")
        continue;
      const band = growthBandFor(row.metric);
      if (!band) continue;
      if (row.unit === "ms" && otherRunner !== null) continue;
      const old = before.get(keyOf(row));
      if (!old || old.median <= 0) continue;
      const ratio = row.median / old.median;
      const judged = GROWTH_BY_ITSELF.includes(row.metric)
        ? ratio
        : ratio / quantityRatio;
      rows.push({
        screen,
        viewer: row.viewer,
        metric: row.metric,
        unit: row.unit,
        before: old.median,
        now: row.median,
        ratio: Math.round(ratio * 100) / 100,
        quantity: quantity ?? "nothing",
        quantityRatio: Math.round(quantityRatio * 100) / 100,
        judged: Math.round(judged * 100) / 100,
        band: bandOf(judged, band),
      });
    }
  }
  rows.sort((a, b) => b.judged - a.judged);
  return {
    from: { size: fromSize, commit: from.commit, date: from.date },
    otherRunner,
    shabbat: [...left],
    rows,
  };
}

/**
 * The first-guess bands against a run at 30 (the plan's 2.6: "PR 2 keeps
 * it only if the 30-person run lands well inside it"): each one's highest
 * median where it is judged, and whether that is at most half its fine
 * line. None for another size.
 */
export function firstGuessesOf(
  rows: readonly MetricRow[],
  size: number,
): FirstGuess[] {
  if (size !== 30) return [];
  const guesses: FirstGuess[] = [];
  const metrics = [
    ...new Set(
      rows
        .filter((row) => row.firstGuess === true && row.fine !== null)
        .map((row) => row.metric),
    ),
  ];
  for (const metric of metrics) {
    const judged = rows.filter(
      (row) =>
        row.metric === metric && row.firstGuess === true && row.fine !== null,
    );
    const worst = judged.reduce<MetricRow | null>(
      (most, row) => (most === null || row.median > most.median ? row : most),
      null,
    );
    if (!worst || worst.fine === null) continue;
    guesses.push({
      metric,
      unit: worst.unit,
      screen: worst.screen,
      width: worst.width,
      worst: worst.median,
      fine: worst.fine,
      wellInside: worst.median <= worst.fine * WELL_INSIDE,
    });
  }
  return guesses;
}
