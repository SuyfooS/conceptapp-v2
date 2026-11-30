import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BASELINE_FILE,
  baselineRunOf,
  COUNT_TOLERANCE,
  compareRuns,
  DATED,
  firstGuessesOf,
  growsFrom,
  growthOf,
  historyDiffers,
  OWN_SYNCS,
  QUANTITY,
  readBaseline,
  SHABBAT_SCREENS,
  WRITE_VIEWER,
  writeRowsOf,
} from "./compare";
import {
  Baseline,
  type BaselineRow,
  type BaselineRun,
  type MetricRow,
  type WriteResult,
} from "./result";
import { SCREENS } from "./screens";
import { WORDS } from "./words";
import { noteOf } from "./writes";

const row = (over: Partial<BaselineRow>): BaselineRow => ({
  screen: "team",
  viewer: "owner",
  width: "desktop",
  metric: "requests",
  unit: "count",
  from: "warm",
  samples: 1,
  median: 20,
  ...over,
});

const run = (over: Partial<BaselineRun> = {}): BaselineRun => ({
  commit: "abc123",
  branch: "main",
  date: "2026-11-29T10:00:00.000Z",
  runner: { os: "Linux", cpus: 4, cpuModel: "AMD EPYC 7763", memoryGb: 16 },
  seed: { version: "1", months: 13 },
  bench: { desktop: 40, phone: 160, phone6: 240 },
  anchor: { date: "2026-11-29", weekday: 0, hour: 10 },
  counts: {
    memberships: 361,
    memberships_active: 301,
    entries: 59_861,
    shifts: 11_600,
  },
  rows: [],
  ...over,
});

describe("the baseline file", () => {
  it("parses as measure/baseline.json is, empty until a reviewed run's numbers are copied in", () => {
    const baseline = readBaseline();
    expect(Baseline.parse(baseline)).toEqual(baseline);
    expect(BASELINE_FILE.endsWith(join("measure", "baseline.json"))).toBe(true);
  });

  it("reads none as empty, and refuses one of another shape", () => {
    const dir = mkdtempSync(join(tmpdir(), "baseline-"));
    try {
      expect(readBaseline(join(dir, "none.json"))).toEqual({
        version: 1,
        sizes: {},
      });
      const bad = join(dir, "bad.json");
      writeFileSync(bad, JSON.stringify({ version: 2, sizes: {} }));
      expect(() => readBaseline(bad)).toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is written from a run: its commit, runner, benchmarks, moment, the business's counts and every row's median", () => {
    const metric: MetricRow = {
      screen: "team",
      viewer: "owner",
      width: "desktop",
      metric: "rows",
      unit: "count",
      from: "warm",
      samples: 1,
      median: 900,
      p90: 900,
      fine: 5000,
      broken: 30000,
      band: "ok",
      reason: null,
      firstGuess: false,
    };
    const made = baselineRunOf({
      run: {
        id: "r",
        commit: "abc",
        branch: "b",
        date: "d",
        runner: { os: "o", cpus: 4, cpuModel: "m", memoryGb: 16 },
      },
      meta: null,
      screens: [],
      rows: [metric],
    });
    expect(made).toMatchObject({
      commit: "abc",
      // No meta: its history is not known.
      seed: null,
      bench: { desktop: null, phone: null, phone6: null },
      anchor: null,
      counts: {},
      rows: [
        {
          screen: "team",
          metric: "rows",
          median: 900,
          samples: 1,
          from: "warm",
        },
      ],
    });
    expect(Baseline.parse({ version: 1, sizes: { "300": made } })).toBeTruthy();
  });
});

describe("against the baseline of the same size", () => {
  it("compares nothing without one", () => {
    expect(compareRuns(run(), null, 300)).toEqual({
      against: null,
      sameRunner: false,
      history: null,
      compared: 0,
      changes: [],
    });
  });

  it("compares nothing when the two runs were seeded with another history, and says both", () => {
    const base = run({ rows: [row({ metric: "rows", median: 1000 })] });
    // A run by hand with 6 months: every row moves with the history.
    const now = run({
      seed: { version: "1", months: 6 },
      rows: [row({ metric: "rows", median: 500 })],
    });
    expect(compareRuns(now, base, 300)).toEqual({
      against: {
        commit: "abc123",
        date: "2026-11-29T10:00:00.000Z",
        size: 300,
      },
      sameRunner: true,
      history: {
        before: { version: "1", months: 13 },
        now: { version: "1", months: 6 },
      },
      compared: 0,
      changes: [],
    });
    // Another seed version is another history too.
    expect(
      historyDiffers(run({ seed: { version: "2", months: 13 } }), base),
    ).toEqual({
      before: { version: "1", months: 13 },
      now: { version: "2", months: 13 },
    });
    // The same, or one not known: compared as before.
    expect(historyDiffers(run(), base)).toBeNull();
    expect(historyDiffers(run({ seed: null }), base)).toBeNull();
    expect(compareRuns(run({ seed: null }), base, 300).history).toBeNull();
    expect(
      compareRuns(
        run({ rows: [row({ metric: "rows", median: 500 })] }),
        base,
        300,
      ).changes,
    ).toHaveLength(1);
  });

  it("says a count or a size past 5%, either way, and nothing within", () => {
    const base = run({
      rows: [
        row({ median: 100 }),
        row({ metric: "rows", median: 1000 }),
        row({ metric: "dataBrotli", unit: "bytes", median: 50_000 }),
      ],
    });
    const now = run({
      rows: [
        row({ median: 105 }),
        row({ metric: "rows", median: 2000 }),
        row({ metric: "dataBrotli", unit: "bytes", median: 40_000 }),
      ],
    });
    const c = compareRuns(now, base, 300);
    expect(c.against).toEqual({
      commit: "abc123",
      date: "2026-11-29T10:00:00.000Z",
      size: 300,
    });
    expect(c.compared).toBe(3);
    expect(
      c.changes.map((one) => [one.metric, one.direction, one.ratio]),
    ).toEqual([
      ["rows", "up", 2],
      ["dataBrotli", "down", 0.8],
    ]);
    expect(COUNT_TOLERANCE).toBe(0.05);
  });

  it("says a time only past 20% and 50 ms, on the same kind of runner, a phone's after the CPU benchmarks", () => {
    const base = run({
      rows: [
        row({ metric: "serverEnd", unit: "ms", median: 1000 }),
        row({ metric: "ready", unit: "ms", median: 100 }),
        row({
          metric: "ready",
          unit: "ms",
          width: "phone",
          from: "throttled",
          median: 3000,
        }),
      ],
    });
    // 1,300 ms is past both; 140 ms past 20% but not 50 ms; the phone's
    // 4,500 ms on a runner whose 4× benchmark is half as fast again is
    // what was expected (3,000 × 240 / 160).
    const now = run({
      bench: { desktop: 40, phone: 240, phone6: 360 },
      rows: [
        row({ metric: "serverEnd", unit: "ms", median: 1300 }),
        row({ metric: "ready", unit: "ms", median: 140 }),
        row({
          metric: "ready",
          unit: "ms",
          width: "phone",
          from: "throttled",
          median: 4500,
        }),
      ],
    });
    const c = compareRuns(now, base, 300);
    expect(c.sameRunner).toBe(true);
    expect(c.changes.map((one) => one.metric)).toEqual(["serverEnd"]);
    // Scaled the other way, the phone's moves, and says what was expected.
    const slower = compareRuns(
      run({ ...now, bench: { desktop: 40, phone: 160, phone6: 240 } }),
      base,
      300,
    );
    const phone = slower.changes.find((one) => one.width === "phone");
    expect(phone).toMatchObject({ before: 3000, expected: 3000, now: 4500 });
    // Another kind of runner: no time is compared at all.
    const other = compareRuns(
      run({
        ...now,
        runner: { os: "Linux", cpus: 2, cpuModel: "Intel", memoryGb: 8 },
      }),
      base,
      300,
    );
    expect(other.sameRunner).toBe(false);
    expect(other.compared).toBe(0);
    expect(other.changes).toEqual([]);
  });

  it("marks this month's screens read on another day of the month, whose rows move with it", () => {
    const base = run({
      rows: [row({ screen: "pay.this", metric: "rows", median: 1000 })],
    });
    const now = run({
      anchor: { date: "2026-11-30", weekday: 1, hour: 10 },
      rows: [row({ screen: "pay.this", metric: "rows", median: 1100 })],
    });
    expect(compareRuns(now, base, 300).changes[0]?.dated).toBe(true);
    expect(DATED).toContain("pay.this");
    expect(DATED).not.toContain("pay.last");
  });
});

describe("the writes in the baseline (part 3a)", () => {
  const publish = (
    requests: number | null,
    bodyBytes: number | null,
  ): WriteResult => ({
    kind: "write",
    write: "publish",
    detail: "2026-11-29",
    ms: 2_000,
    actionMs: null,
    done: true,
    measure: {
      delayMs: 0,
      requests,
      waves: requests === null ? null : 6,
      bodyBytes,
      answerBytes: null,
      sentBytes: null,
      samplesMs: [],
      lines: { "schedule.published": 299, "schedule.unfilled": 3 },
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
  const mine = (over: Partial<BaselineRow>) =>
    row({ screen: "publish", viewer: WRITE_VIEWER, ...over });

  it("keeps each write's fixed counts as rows of its own, never its times", () => {
    expect(writeRowsOf([publish(40, 120_000)])).toEqual([
      mine({ median: 40 }),
      mine({ metric: "waves", median: 6 }),
      mine({ metric: "lines", median: 302 }),
      mine({ metric: "bodyBytes", unit: "bytes", median: 120_000 }),
    ]);
    // A write by SQL has no requests, waves or body; one not done, nothing.
    expect(writeRowsOf([publish(null, null)]).map((one) => one.metric)).toEqual(
      ["lines"],
    );
    expect(writeRowsOf([{ ...publish(40, 1), done: false }])).toEqual([]);
    expect(
      baselineRunOf({
        run: {
          id: "r",
          commit: "abc",
          branch: "b",
          date: "d",
          runner: { os: "o", cpus: 4, cpuModel: "m", memoryGb: 16 },
        },
        meta: null,
        screens: [],
        rows: [],
        writes: [publish(40, 120_000)],
      }).rows,
    ).toHaveLength(4);
  });

  it("leaves out the requests and waves of a write whose window caught a chat sync not its own, which a timer sends by chance", () => {
    const heard = (
      requests: number,
      prefetches: number,
      syncs: number,
    ): WriteResult => {
      const write = publish(requests, 120_000);
      return {
        ...write,
        measure: write.measure && {
          ...write.measure,
          notes: [noteOf("background", { prefetches, syncs })],
        },
      };
    };
    expect(writeRowsOf([heard(46, 0, 1)]).map((one) => one.metric)).toEqual([
      "lines",
      "bodyBytes",
    ]);
    // A link prefetch is the page's own, the same every run: still counted.
    expect(writeRowsOf([heard(46, 2, 0)]).map((one) => one.metric)).toEqual([
      "requests",
      "waves",
      "lines",
      "bodyBytes",
    ]);
    // So a sync's calls caught by chance are never said as a change.
    const base = run({ rows: writeRowsOf([publish(40, 120_000)]) });
    const now = run({ rows: writeRowsOf([heard(46, 0, 1)]) });
    const c = compareRuns(now, base, 300);
    expect(c.compared).toBe(2);
    expect(c.changes).toEqual([]);
  });

  it("leaves out a load at once's requests: the chat's asks move with how fast they are answered, and a stopped request's calls with the server", () => {
    // The chat's 50 asking 4 s after each answer: about 1,500 at 50 ms,
    // fewer at 1 s, with no change of code.
    const burst = (write: string, requests: number): WriteResult => ({
      ...publish(requests, null),
      write,
      detail: "/chat-sync",
    });
    for (const key of ["burstSchedule", "burstChat", "burstToday"]) {
      expect(
        writeRowsOf([burst(key, 1_500)]).map((one) => one.metric),
        key,
      ).toEqual(["lines"]);
    }
    const base = run({ rows: writeRowsOf([burst("burstChat", 1_500)]) });
    const now = run({ rows: writeRowsOf([burst("burstChat", 1_350)]) });
    expect(compareRuns(now, base, 300).changes).toEqual([]);
  });

  it("keeps the message from the screen's requests and waves with the one sync its send makes, and leaves them out past it", () => {
    const message = (requests: number, syncs: number): WriteResult => {
      const write = publish(requests, 2_000);
      return {
        ...write,
        write: "messageUi",
        measure: write.measure && {
          ...write.measure,
          notes: [noteOf("background", { prefetches: 0, syncs })],
        },
      };
    };
    expect(OWN_SYNCS).toEqual({ messageUi: 1 });
    expect(writeRowsOf([message(20, 1)]).map((one) => one.metric)).toEqual([
      "requests",
      "waves",
      "lines",
      "bodyBytes",
    ]);
    // A timer's sync on top of its own is chance, as on any other write.
    expect(writeRowsOf([message(26, 2)]).map((one) => one.metric)).toEqual([
      "lines",
      "bodyBytes",
    ]);
    // So a fix PR shows the send's calls before and after.
    const base = run({ rows: writeRowsOf([message(20, 1)]) });
    const now = run({ rows: writeRowsOf([message(30, 1)]) });
    expect(compareRuns(now, base, 300).changes).toEqual([
      expect.objectContaining({
        screen: "messageUi",
        viewer: WRITE_VIEWER,
        metric: "requests",
        before: 20,
        now: 30,
        direction: "up",
      }),
    ]);
    // The sync it counts as its own: the screen's, once a message is
    // delivered, at once or once more right after one already on its way.
    const app = (...path: string[]) =>
      readFileSync(
        join(__dirname, "..", "app", "(app)", "chat", ...path),
        "utf8",
      );
    const screen = app("conversation-screen.tsx");
    const delivered = screen.slice(
      screen.indexOf("function delivered("),
      screen.indexOf("function undelivered("),
    );
    expect(delivered).toContain("chat.syncNow();");
    const provider = app("chat-provider.tsx");
    expect(provider).toContain(
      "const syncNow = useCallback(() => api.current?.run(), []);",
    );
    expect(provider).toMatch(
      /if \(s\.busy\) \{\s*s\.again = true;\s*return;\s*\}/,
    );
  });

  it("compares them with the baseline's as a screen's counts, and never grows them", () => {
    const base = run({ rows: writeRowsOf([publish(40, 120_000)]) });
    const now = run({ rows: writeRowsOf([publish(80, 121_000)]) });
    const c = compareRuns(now, base, 300);
    expect(c.compared).toBe(4);
    expect(c.changes).toEqual([
      expect.objectContaining({
        screen: "publish",
        viewer: WRITE_VIEWER,
        metric: "requests",
        before: 40,
        now: 80,
        direction: "up",
      }),
    ]);
    expect(
      growthOf(now, 300, Baseline.parse({ version: 1, sizes: { "30": base } }))
        .rows,
    ).toEqual([]);
  });
});

describe("growth from the smaller size", () => {
  const base = (rows: BaselineRow[]) =>
    Baseline.parse({
      version: 1,
      sizes: {
        "30": run({
          counts: {
            memberships: 37,
            memberships_active: 31,
            entries: 5_500,
            shifts: 1_000,
          },
          rows,
        }),
      },
    });

  it("grows from the baseline's largest size below this run's", () => {
    expect(growsFrom(300, base([]))).toBe(30);
    expect(growsFrom(30, base([]))).toBeNull();
    expect(growsFrom(300, { version: 1, sizes: {} })).toBeNull();
    expect(growthOf(run(), 300, { version: 1, sizes: {} })).toEqual({
      from: null,
      otherRunner: null,
      shabbat: [],
      rows: [],
    });
  });

  it("reads requests and waves by themselves, and rows, data, nodes and the database's time against what the screen grows with", () => {
    const growth = growthOf(
      run({
        rows: [
          row({ screen: "team", metric: "requests", median: 20 }),
          row({ screen: "team", metric: "rows", median: 9_700 }),
          row({ screen: "pay.this", metric: "rows", median: 47_000 }),
          row({ screen: "me", metric: "domNodes", median: 3_000 }),
          // Only reported: never judged by its growth.
          row({ screen: "team", metric: "auth", median: 9 }),
        ],
      }),
      300,
      base([
        row({ screen: "team", metric: "requests", median: 10 }),
        row({ screen: "team", metric: "rows", median: 1_000 }),
        row({ screen: "pay.this", metric: "rows", median: 4_400 }),
        row({ screen: "me", metric: "domNodes", median: 2_900 }),
        row({ screen: "team", metric: "auth", median: 3 }),
      ]),
    );
    expect(growth.from).toEqual({
      size: 30,
      commit: "abc123",
      date: "2026-11-29T10:00:00.000Z",
    });
    const of = (screen: string, metric: string) =>
      growth.rows.find((one) => one.screen === screen && one.metric === metric);
    // Twice the requests: slow by itself.
    expect(of("team", "requests")).toMatchObject({
      ratio: 2,
      judged: 2,
      band: "slow",
    });
    // The team's rows 9.7×, against its members 361 / 37 ≈ 9.8×: fine.
    expect(of("team", "rows")).toMatchObject({
      quantity: "memberships",
      band: "ok",
    });
    // The pay screen's rows about 10.7×, against its entries 10.9×: fine.
    expect(of("pay.this", "rows")).toMatchObject({
      quantity: "entries",
      band: "ok",
    });
    // /me grows with nothing: its own growth is judged.
    expect(of("me", "domNodes")).toMatchObject({
      quantity: "nothing",
      quantityRatio: 1,
    });
    expect(of("team", "auth")).toBeUndefined();
  });

  it("reads the database's time only from a runner of the same kind, and says which one it was otherwise", () => {
    const now = (runner?: BaselineRun["runner"]) =>
      run({
        ...(runner ? { runner } : {}),
        rows: [
          row({ screen: "team", metric: "dbMs", unit: "ms", median: 300 }),
          row({ screen: "team", metric: "requests", median: 10 }),
        ],
      });
    const before = base([
      row({ screen: "team", metric: "dbMs", unit: "ms", median: 30 }),
      row({ screen: "team", metric: "requests", median: 10 }),
    ]);
    // The same kind of runner: the database's 10× against the members' 9.8×.
    const same = growthOf(now(), 300, before);
    expect(same.otherRunner).toBeNull();
    expect(same.rows.map((one) => one.metric).sort()).toEqual([
      "dbMs",
      "requests",
    ]);
    // The 300 job on a faster CPU than the 30's: its speed would read as
    // growth, so the time is left out and the page says why; the counts stay.
    for (const runner of [
      { os: "Linux", cpus: 4, cpuModel: "AMD EPYC 9V45", memoryGb: 16 },
      { os: "Linux", cpus: 2, cpuModel: "AMD EPYC 7763", memoryGb: 8 },
    ]) {
      const other = growthOf(now(runner), 300, before);
      expect(other.otherRunner).toBe("4 × AMD EPYC 7763");
      expect(other.rows.map((one) => one.metric)).toEqual(["requests"]);
    }
  });

  it("leaves out the screens Shabbat touches when the two sizes differ in it", () => {
    const growth = growthOf(
      run({ rows: [row({ screen: "build", metric: "requests", median: 30 })] }),
      300,
      base([row({ screen: "build", metric: "requests", median: 10 })]),
    );
    expect(growth.rows).toEqual([]);
    expect(growth.shabbat).toEqual(["build"]);
    expect(SHABBAT_SCREENS).toEqual(["build", "availability"]);
  });

  it("names what every screen grows with, in the report's words", () => {
    for (const spec of SCREENS) {
      if (spec.weight === "baseline") continue;
      expect(QUANTITY, spec.key).toHaveProperty(spec.key);
      const quantity = QUANTITY[spec.key] ?? "nothing";
      expect(WORDS.he.quantities, quantity).toHaveProperty(quantity);
      expect(WORDS.en.quantities, quantity).toHaveProperty(quantity);
    }
  });
});

describe("the first guesses against a run at 30", () => {
  const judged = (metric: string, median: number, fine: number): MetricRow => ({
    screen: "team",
    viewer: "owner",
    width: "desktop",
    metric,
    unit: "count",
    from: "warm",
    samples: 1,
    median,
    p90: median,
    fine,
    broken: fine * 3,
    band: "ok",
    reason: null,
    firstGuess: true,
  });

  it("keeps a guess whose highest median is at most half its fine line, and says which isn't", () => {
    const guesses = firstGuessesOf(
      [
        judged("domNodes", 2_000, 6_000),
        judged("domNodes", 2_900, 6_000),
        judged("documentDecoded", 800_000, 1_048_576),
        { ...judged("rows", 100, 5_000), firstGuess: false },
      ],
      30,
    );
    expect(guesses).toEqual([
      {
        metric: "domNodes",
        unit: "count",
        screen: "team",
        width: "desktop",
        worst: 2_900,
        fine: 6_000,
        wellInside: true,
      },
      expect.objectContaining({ metric: "documentDecoded", wellInside: false }),
    ]);
    // Only a run at 30 says it.
    expect(firstGuessesOf([judged("domNodes", 2_000, 6_000)], 300)).toEqual([]);
  });
});
