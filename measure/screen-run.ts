import { mkdirSync } from "node:fs";
import type { Browser, Page, TestInfo } from "@playwright/test";
import { standInCamera } from "../e2e/camera";
import {
  AGREEMENTS,
  type AgreementSpec,
  activeMembers,
  expectedOf,
  readAgreements,
} from "./agree";
import { appWords } from "./app-words";
import {
  type Interaction,
  measureLoad,
  messagesFirstKey,
  pressOf,
} from "./collect";
import { type ChatRead, chatReadNow, putChatReadBack } from "./put-back";
import { outOfTimeLine, titlesOf } from "./reporter";
import type { Agreement, Load } from "./result";
import type { RunFile } from "./run";
import { outPath, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import {
  CONTENT,
  deadlineFor,
  delayOf,
  ESTIMATE_MS,
  estimateMs,
  kindsOf,
  outOfTime,
  pressedAt,
  pressesIn,
  runEstimate,
  SCREENS,
  type ScreenSpec,
  SYNC_SCREEN,
  samplesOf,
  throttleOf,
} from "./screens";
import { sessionCookieName, withSessionDue } from "./session";
import { statementsSchema, statementsWindow } from "./statements";
import {
  deviceOf,
  findingsTo,
  record,
  signInAs,
  test,
  type Viewers,
  widthOf,
} from "./test";
import { WORDS } from "./words";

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
 *
 * Part 2b's, around the samples: pg_stat_statements reset as each warm
 * load begins and read as its numbers are taken, before its checks, sync,
 * prefetches and press (./statements.ts, `statementsWindow`); on the
 * desktop's first sample, what the
 * screen shows against the database (./agree.ts: the database's numbers
 * asked before the reset, so they are never counted; each read kept as an
 * `agreements` part at once, so a later sample that fails can't lose it)
 * and, on the chat's
 * list, its sync; the hosted passes and the prefetch measure, kinds of
 * sample of their own (`delayOf`), with no press.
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

/** The width's deadline, from the run's start when there is one: null for a spec run on its own. */
function deadlineOf(width: ReturnType<typeof widthOf>): number | null {
  const env = readRunEnv(process.env);
  return env.MEASURE_STARTED_AT === undefined
    ? null
    : deadlineFor(
        width,
        env.MEASURE_STARTED_AT,
        env.MEASURE_BUDGET_MINUTES * 60_000,
        runEstimate(SCREENS, env.MEASURE_SAMPLES),
      );
}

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
  // What the screen shows against the database: the desktop's, the full
  // picture, from its first warm sample.
  const checks: readonly AgreementSpec[] =
    width === "desktop" ? (AGREEMENTS[spec.key] ?? []) : [];

  // The team group's read mark, as the seed left it, put back after every
  // sample (./put-back.ts); and whether the screen, or what its press
  // opens, will send its read.
  const chat = spec.opens === "chatRead" || spec.actions === "chatRead";
  const sql = chat ? localDatabase(process.env) : null;
  // The database's own side (part 2b): the checks' numbers and the
  // statements, as postgres, whose statements are never counted.
  const db = localDatabase(process.env);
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
      spec.interaction && pressedAt(spec, width, run.people)
        ? {
            name: spec.interaction.name,
            ...spec.interaction.make({ run, words, width }),
            actions:
              spec.interaction.actions === "chatRead" && before?.behind ? 1 : 0,
          }
        : null;
    // The database's side of the checks, then the statements each load's
    // window alone: neither the checks' reads nor anything before or after
    // a load's numbers counts.
    const context = { run, viewer: person.id };
    const expected = await expectedOf(db, checks, context);
    const schema = await statementsSchema(db).catch(() => null);
    const statements = statementsWindow(db, schema);
    const agreements: Agreement[] = [];
    // A press's result is read only when the press was made (`after`'s
    // `pressed`): one that failed leaves the page as it was before it.
    const reads =
      (when: AgreementSpec["when"]) =>
      async (page: Page, findings: string[], pressed = true): Promise<void> => {
        const read = await readAgreements(
          page,
          checks.filter((check) => check.when === when),
          {
            words,
            expected,
            sql: db,
            context,
            screen: spec.key,
            findings,
            pressed,
          },
        );
        agreements.push(...read);
        // Kept as soon as read: a later sample that fails leaves no screen
        // part, and the page still says what these found.
        await record(testInfo, {
          kind: "agreements",
          screen: spec.key,
          width,
          agreements: read,
        });
      };
    const firstWarm = kinds.indexOf("warm");
    const samples: Load[] = [];
    for (const [index, kind] of kinds.entries()) {
      try {
        const first = index === firstWarm;
        const checking = first && checks.length > 0;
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
            delayMs: delayOf(kind),
            screenshot: index === 0 ? outPath(shot) : null,
            interaction: pressesIn(kind) ? interaction : null,
            prefetch: kind === "prefetch",
            sync: first && width === "desktop" && spec.key === SYNC_SCREEN,
            // The warm samples' alone, so its rows are of the kind they say.
            statements: kind === "warm" ? statements : undefined,
            onLoad: checking ? reads("load") : undefined,
            after:
              checking && checks.some((check) => check.when === "press")
                ? reads("press")
                : undefined,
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
      ...pressOf(
        samples.filter((one) => pressesIn(one.kind)),
        interaction?.name ?? null,
      ),
      baseline: spec.weight === "baseline",
      agreements,
      statements: statements.result(),
    });
  } finally {
    await sql?.end();
    await db.end();
  }
}

/** The viewer whose Today the shift change loads, and its path. */
export const REFRESH = { viewer: "lead", path: "/home" } as const;

/**
 * A shift change (the plan's 2.1): one load of Today as the shift lead,
 * the stored session's `expires_at` in the past (`withSessionDue`), so
 * every read of it from the server asks the auth server for a refresh; how
 * many that one load sent (the proxy's, the page's, each held prefetch's
 * never), none of them a finding here, and every active member of the
 * business, who may all open it at once. On a session signed in for it
 * alone: the refresh rotates its token, and the project's own session of
 * the shift lead is never touched. On the desktop, after its screens.
 */
export async function measureRefresh(
  { browser, run }: Pick<ScreenFixtures, "browser" | "run">,
  testInfo: TestInfo,
): Promise<void> {
  if (widthOf(testInfo) !== "desktop") return;
  const env = readRunEnv(process.env);
  // Everyone in the business may open the app at once, the accountant too:
  // every active member, as the team's check counts them (301 at 300).
  const db = localDatabase(process.env);
  const members = await activeMembers(db, run.business).finally(() => db.end());
  const base = {
    kind: "refresh" as const,
    viewer: REFRESH.viewer,
    path: REFRESH.path,
    staff: members,
  };
  if (outOfTime(Date.now(), deadlineOf("desktop"), ESTIMATE_MS.refresh)) {
    await record(testInfo, {
      ...base,
      refreshes: 0,
      fromServer: 0,
      load: null,
      note: "left out for time",
    });
    test.skip(true, WORDS.he.summary.refreshOutOfTime);
  }
  if (!run.viewers.lead) {
    await record(testInfo, {
      ...base,
      refreshes: 0,
      fromServer: 0,
      load: null,
      note: "the shape has no shift lead",
    });
    return;
  }
  const fresh = await signInAs(run, REFRESH.viewer);
  const state = withSessionDue(
    fresh,
    sessionCookieName(env.NEXT_PUBLIC_SUPABASE_URL),
    Math.floor(Date.now() / 1000),
  );
  const load = await measureLoad({
    browser,
    device: deviceOf(testInfo),
    state,
    path: REFRESH.path,
    ready: { selector: CONTENT, min: 1, actions: 0 },
    kind: "due",
    sample: 1,
    firstKey: messagesFirstKey(),
    findingsTo: findingsTo(testInfo, run.run),
    refreshes: "due",
  });
  await record(testInfo, {
    ...base,
    refreshes: load.supabase.refreshes,
    fromServer: load.supabase.refreshesServer,
    load,
    note:
      load.supabase.refreshes === 0
        ? "the load sent no refresh: the session was not taken as due"
        : "",
  });
}
