import { test as base, type TestInfo } from "@playwright/test";
import {
  benchmark,
  type Device,
  type FindingsTo,
  oneLoadAtATime,
  PHONE_THROTTLE,
  PHONE_THROTTLE_6X,
} from "./collect";
import { PART, type Part, type Width } from "./result";
import { type RunFile, readRunFile, type Viewer } from "./run";
import { APP_URL, readRunEnv } from "./run-env";
import { type SessionState, signIn } from "./session";

/**
 * Playwright as the measuring specs take it (docs/measure.md). Per project,
 * once: the run's facts, the viewers signed in again, so no saved session
 * is older than the project and none is refreshed by two contexts (the
 * plan's 1.6), and the CPU benchmark of this project's browser. Each load
 * opens a context of its own from these sessions (./collect.ts). And every
 * worker refuses a run of more than one (`oneLoadAtATime`).
 */

export { expect } from "@playwright/test";

export type Viewers = Partial<Record<Viewer, SessionState>>;

type Workers = {
  oneWorker: undefined;
  run: RunFile;
  viewers: Viewers;
  bench: {
    ms: number;
    throttledMs: number | null;
    throttled6Ms: number | null;
  };
};

/** The fields of the project's `use` a context takes. */
export function deviceOf(testInfo: TestInfo): Device {
  const use = testInfo.project.use;
  return {
    viewport: use.viewport,
    userAgent: use.userAgent,
    deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile,
    hasTouch: use.hasTouch,
    baseURL: use.baseURL,
  };
}

export function widthOf(testInfo: TestInfo): Width {
  const name = testInfo.project.name;
  if (name === "phone" || name === "tablet" || name === "desktop") return name;
  return "desktop";
}

/** A session for one of the seed's people, through ./session.ts. */
export async function signInAs(run: RunFile, viewer: Viewer) {
  const person = run.viewers[viewer];
  if (!person) throw new Error(`The shape has no ${viewer}`);
  return await signInPerson(run, person);
}

/**
 * Sessions for many of the seed's people (part 3b's punchers), `atOnce`
 * at a time, in their order; ./session.ts keeps them under the auth
 * server's limit of verifications.
 */
export async function signInAll(
  run: RunFile,
  people: readonly { email: string }[],
  atOnce = 5,
): Promise<SessionState[]> {
  const sessions: SessionState[] = [];
  for (let at = 0; at < people.length; at += atOnce) {
    sessions.push(
      ...(await Promise.all(
        people
          .slice(at, at + atOnce)
          .map((person) => signInPerson(run, person)),
      )),
    );
  }
  return sessions;
}

/** A session for any of the seed's people, the test business's cookie with it. */
export async function signInPerson(run: RunFile, person: { email: string }) {
  const env = readRunEnv(process.env);
  return await signIn({
    email: person.email,
    business: run.business,
    supabaseUrl: env.MEASURE_SUPABASE_URL,
    appUrl: APP_URL,
    buildSupabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    secretKey: env.SUPABASE_SECRET_KEY,
  });
}

/**
 * Where this test's loads put their hard failures (`measureLoad`'s
 * `findingsTo`): the findings the last project asserts, each load's as soon
 * as it ends.
 */
export function findingsTo(testInfo: TestInfo, run: string): FindingsTo {
  return { run, where: `${testInfo.project.name}: ${testInfo.title}` };
}

/**
 * Hands the reporter one part as an attachment, recorded before anything is
 * asserted, so a failing run still has its numbers. A load's findings are
 * not here: `measureLoad` keeps them itself (`findingsTo`).
 */
export async function record(testInfo: TestInfo, part: Part): Promise<void> {
  await testInfo.attach(PART, {
    body: JSON.stringify(part),
    contentType: "application/json",
  });
}

export const test = base.extend<object, Workers>({
  // Every worker, whatever its tests use: a `--workers` flag that overrides
  // the config's one fails the run before any load is counted.
  oneWorker: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright's fixtures take their dependencies by destructuring.
    async ({}, use, workerInfo) => {
      oneLoadAtATime(workerInfo.config.workers);
      await use(undefined);
    },
    { scope: "worker", auto: true },
  ],
  run: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright's fixtures take their dependencies by destructuring.
    async ({}, use) => {
      await use(readRunFile(readRunEnv(process.env).MEASURE_RUN_ID));
    },
    { scope: "worker" },
  ],
  viewers: [
    async ({ run }, use) => {
      const viewers: Viewers = {};
      for (const viewer of Object.keys(run.viewers) as Viewer[]) {
        if (run.viewers[viewer]) viewers[viewer] = await signInAs(run, viewer);
      }
      await use(viewers);
    },
    { scope: "worker" },
  ],
  bench: [
    async ({ browser }, use, workerInfo) => {
      const use_ = workerInfo.project.use;
      const device: Device = {
        viewport: use_.viewport,
        userAgent: use_.userAgent,
        deviceScaleFactor: use_.deviceScaleFactor,
        isMobile: use_.isMobile,
        hasTouch: use_.hasTouch,
      };
      const ms = await benchmark(browser, device, null);
      const phone = workerInfo.project.name === "phone";
      const throttledMs = phone
        ? await benchmark(browser, device, PHONE_THROTTLE.cpu)
        : null;
      // The cheaper phone's too (the plan's 2.1): the times at 6× read
      // against it.
      const throttled6Ms = phone
        ? await benchmark(browser, device, PHONE_THROTTLE_6X.cpu)
        : null;
      await use({ ms, throttledMs, throttled6Ms });
    },
    { scope: "worker" },
  ],
});
