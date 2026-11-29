import { test as base, type TestInfo } from "@playwright/test";
import { benchmark, type Device, PHONE_THROTTLE } from "./collect";
import { PART, type Part, type Width } from "./result";
import { appendFindings, type RunFile, readRunFile, type Viewer } from "./run";
import { APP_URL, readRunEnv } from "./run-env";
import { type SessionState, signIn } from "./session";

/**
 * Playwright as the measuring specs take it (docs/measure.md). Per project,
 * once: the run's facts, the viewers signed in again, so no saved session
 * is older than the project and none is refreshed by two contexts (the
 * plan's 1.6), and the CPU benchmark of this project's browser. Each load
 * opens a context of its own from these sessions (./collect.ts).
 */

export { expect } from "@playwright/test";

export type Viewers = Partial<Record<Viewer, SessionState>>;

type Workers = {
  run: RunFile;
  viewers: Viewers;
  bench: { ms: number; throttledMs: number | null };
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
 * Hands the reporter one part as an attachment, and the loads' hard
 * failures to the findings the last project asserts. Recorded before
 * anything is asserted, so a failing run still has its numbers.
 */
export async function record(
  testInfo: TestInfo,
  run: string,
  part: Part,
): Promise<void> {
  await testInfo.attach(PART, {
    body: JSON.stringify(part),
    contentType: "application/json",
  });
  const where = `${testInfo.project.name}: ${testInfo.title}`;
  if (part.kind === "screen") {
    appendFindings(
      run,
      where,
      part.samples.flatMap((sample) =>
        sample.findings.map((f) => `${part.screen} #${sample.sample}: ${f}`),
      ),
    );
  }
  if (part.kind === "cold") appendFindings(run, where, part.load.findings);
}

export const test = base.extend<object, Workers>({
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
      const throttledMs =
        workerInfo.project.name === "phone"
          ? await benchmark(browser, device, PHONE_THROTTLE.cpu)
          : null;
      await use({ ms, throttledMs });
    },
    { scope: "worker" },
  ],
});
