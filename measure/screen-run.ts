import { mkdirSync } from "node:fs";
import type { Browser, TestInfo } from "@playwright/test";
import { standInCamera } from "../e2e/camera";
import { appWords } from "./app-words";
import {
  type Interaction,
  measureLoad,
  messagesFirstKey,
  pressOf,
} from "./collect";
import { type ChatRead, chatReadNow, putChatReadBack } from "./put-back";
import { outOfTimeLine, titlesOf } from "./reporter";
import type { Load } from "./result";
import type { RunFile } from "./run";
import { outPath, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import {
  deadlineFor,
  estimateMs,
  kindsOf,
  outOfTime,
  pressedAt,
  runEstimate,
  SCREENS,
  type ScreenSpec,
  samplesOf,
  throttleOf,
} from "./screens";
import {
  deviceOf,
  findingsTo,
  record,
  test,
  type Viewers,
  widthOf,
} from "./test";

/**
 * One screen at the project's width, as ./screens.ts declares it (the
 * plan's 2.1 and 2.2): its samples one after another (`samplesOf`), the
 * first photographed, each a fresh context of the viewer's session through
 * `measureLoad`, with the screen's interaction after it is measured and
 * what it writes when it opens put back after it, then one `screen` part
 * for the reporter, once every sample is in: a width cut short gets no
 * verdict from fewer samples. Each load's hard failures are kept as it
 * ends (`findingsTo`), so a sample that fails leaves the ones before it on
 * record. Left out, and said so on the page, when the width's share of the
 * run's time would not hold it (`outOfTime`).
 */

export type ScreenFixtures = {
  browser: Browser;
  run: RunFile;
  viewers: Viewers;
  bench: {
    ms: number;
    throttledMs: number | null;
    throttled6Ms: number | null;
  };
};

export async function measureScreen(
  spec: ScreenSpec,
  { browser, run, viewers, bench }: ScreenFixtures,
  testInfo: TestInfo,
): Promise<void> {
  const width = widthOf(testInfo);
  const env = readRunEnv(process.env);
  const plan = samplesOf(spec, width, env.MEASURE_SAMPLES);
  const kinds = kindsOf(plan);
  // Not measured at this width (the swaps, the baselines, part of pay): a
  // test that passes with nothing, so no page lists it as not run.
  if (kinds.length === 0) return;
  const need = estimateMs(spec, width, env.MEASURE_SAMPLES);
  const deadline =
    env.MEASURE_STARTED_AT === undefined
      ? null
      : deadlineFor(
          width,
          env.MEASURE_STARTED_AT,
          env.MEASURE_BUDGET_MINUTES * 60_000,
          runEstimate(SCREENS, env.MEASURE_SAMPLES),
        );
  if (outOfTime(Date.now(), deadline, need)) {
    // On the screen's line ("לא נמדד בטלפון"), and in the list of tests
    // that did not run by its name and width, in Hebrew.
    await record(testInfo, {
      kind: "skipped",
      screen: spec.key,
      viewer: spec.viewer,
      width,
      baseline: spec.weight === "baseline",
    });
    test.skip(true, outOfTimeLine(spec.key, width, titlesOf().he));
  }
  test.setTimeout(Math.min(30 * 60_000, Math.max(5 * 60_000, need * 4)));

  const state = viewers[spec.viewer];
  const person = run.viewers[spec.viewer];
  if (!state || !person) throw new Error(`The ${spec.viewer} did not sign in`);
  const path = spec.path(run);
  const device = deviceOf(testInfo);
  const firstKey = messagesFirstKey();
  const shot = `screens/${spec.key}-${width}.png`;
  mkdirSync(outPath("screens"), { recursive: true });
  const words = appWords();

  // The team group's read mark, as the seed left it, put back after every
  // sample (./put-back.ts); and whether the screen, or what its press
  // opens, will send its read.
  const chat = spec.opens === "chatRead" || spec.actions === "chatRead";
  const sql = chat ? localDatabase(process.env) : null;
  try {
    const read: ChatRead = {
      business: run.business,
      conversation: run.targets.teamConversation,
      user: person.id,
    };
    const before = sql ? await chatReadNow(sql, read) : null;
    const actions =
      spec.actions === "chatRead" ? (before?.behind ? 1 : 0) : spec.actions;
    const interaction: Interaction | null =
      spec.interaction && pressedAt(spec, width)
        ? {
            name: spec.interaction.name,
            ...spec.interaction.make({ run, words, width }),
            actions:
              spec.interaction.actions === "chatRead" && before?.behind ? 1 : 0,
          }
        : null;
    const samples: Load[] = [];
    for (const [index, kind] of kinds.entries()) {
      try {
        samples.push(
          await measureLoad({
            browser,
            device,
            state,
            path,
            ready: { min: 1, ...spec.ready(width), actions },
            kind,
            sample: index + 1,
            firstKey,
            findingsTo: findingsTo(testInfo, run.run),
            throttle: throttleOf(kind),
            screenshot: index === 0 ? outPath(shot) : null,
            interaction,
            prepare: spec.camera
              ? (page) => standInCamera(page, "film")
              : undefined,
          }),
        );
      } finally {
        if (sql && before) await putChatReadBack(sql, read, before);
      }
    }
    await record(testInfo, {
      kind: "screen",
      screen: spec.key,
      path,
      viewer: spec.viewer,
      width,
      pixels: device.viewport?.width ?? 0,
      benchmark: bench,
      samples,
      screenshot: shot,
      // The press only where a sample measured it; elsewhere why not.
      ...pressOf(samples, interaction?.name ?? null),
      baseline: spec.weight === "baseline",
    });
  } finally {
    await sql?.end();
  }
}
