import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";
import { DESKTOP, PHONE, TABLET } from "./devices";
import { inPart, partOf } from "./part";
import { APP_PORT, APP_URL, COUNTER_URL, FILES, OUT, outPath } from "./run-env";

/**
 * The measuring run (`pnpm measure`, docs/measure.md), its own Playwright
 * config: e2e/ and the root playwright.config.ts never see it. Against a
 * production build (`pnpm build` with NEXT_PUBLIC_SUPABASE_URL set to the
 * counter, DEMO_DOOR=off) and the test business already seeded
 * (`pnpm measure:seed`), on the local stack only.
 *
 * Projects, one worker: setup (the guards, the months closed, a station
 * paired); phone, tablet and desktop (the screens, at the browser tests'
 * widths), and writes (part 3a's), or, in part 3b's job (MEASURE_PART=clock,
 * ./part.ts), database, bursts and clock, which all depend on setup alone, so a
 * width that fails never stops the ones after it, nor the writes: one
 * worker takes their tests in this order (Playwright 1.65's dispatcher runs
 * a phase's test groups in turn; a `--workers` flag asking for more fails
 * every worker, `oneLoadAtATime` in ./test.ts), so the writes come after
 * every screen's samples, a failed screen's too; then never-send, the
 * setup's teardown, which runs last even when a project before it failed
 * and fails the run on anything sent or anything off this machine. Each
 * project names setup among its dependencies, so the teardown waits for
 * every one of them.
 *
 * Two web servers: the counter in front of the local stack's API, and the
 * build, with the outbound recorder imported into it. The build runs
 * through `node` itself, not pnpm, so the recorder is in Next's process and
 * not in a package manager's that may look for its own updates.
 */

// The first time this file is read, in Playwright's main process: a run id
// every worker and web server inherits, when the run began (each width's
// share of MEASURE_BUDGET_MINUTES counts from it, ./screens.ts), and last
// run's results cleared.
if (!process.env.MEASURE_RUN_ID) {
  process.env.MEASURE_RUN_ID = new Date().toISOString().replace(/[:.]/g, "-");
  process.env.MEASURE_STARTED_AT = String(Date.now());
  mkdirSync(OUT, { recursive: true });
  for (const file of [
    FILES.findings,
    FILES.outbound,
    FILES.run,
    FILES.neverSendStart,
    FILES.result,
    FILES.summary,
    FILES.baseline,
    FILES.changed,
    FILES.signIns,
  ]) {
    rmSync(outPath(file), { force: true });
  }
  rmSync(outPath("screens"), { recursive: true, force: true });
}

const root = join(__dirname, "..");

const phone = PHONE;
const tablet = TABLET;
const desktop = DESKTOP;

// The part this run measures (./part.ts, MEASURE_PART): its projects
// alone, setup and never-send in both. Each part is a job of its own in
// measure.yml, with its own stack and seed.
const part = partOf(process.env.MEASURE_PART);

export default defineConfig({
  testDir: ".",
  testMatch: /\.measure\.ts$/,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 30 * 60_000,
  outputDir: "./out/test-results",
  reporter: [["list"], ["./reporter.ts"]],
  use: {
    baseURL: APP_URL,
    locale: "he-IL",
    timezoneId: "Asia/Jerusalem",
    // Traces and videos would keep the sessions' cookies in an artifact
    // anyone signed in to GitHub may download.
    trace: "off",
    video: "off",
    screenshot: "off",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : undefined,
  },
  projects: [
    {
      name: "setup",
      testMatch: /setup\.measure\.ts$/,
      teardown: "never-send",
      use: desktop,
    },
    {
      name: "phone",
      testMatch: /(pay|screens)\.measure\.ts$/,
      dependencies: ["setup"],
      use: phone,
    },
    {
      name: "tablet",
      testMatch: /(pay|screens)\.measure\.ts$/,
      dependencies: ["setup"],
      use: tablet,
    },
    {
      name: "desktop",
      testMatch: /(pay|screens)\.measure\.ts$/,
      dependencies: ["setup"],
      use: desktop,
    },
    // Every write, after every screen's samples (part 3a's writes.measure.ts):
    // listed after the widths, so the one worker takes it after them, and on
    // setup alone, so a screen that fails on the desktop (/clock/pay at 300)
    // never skips the writes.
    {
      name: "writes",
      testMatch: /writes\.measure\.ts$/,
      dependencies: ["setup"],
      use: desktop,
    },
    // Part 3b, a job of its own (MEASURE_PART=clock): the database's reads
    // as each viewer, then the loads at once, then the clock's punches,
    // which write what the other two would read. Each on setup alone, as
    // the widths are, and taken by the one worker in this order.
    {
      name: "database",
      testMatch: /db\.measure\.ts$/,
      dependencies: ["setup"],
      use: desktop,
    },
    {
      name: "bursts",
      testMatch: /burst\.measure\.ts$/,
      dependencies: ["setup"],
      use: desktop,
    },
    // The station's device is a desktop; each worker punches on a phone of
    // their own (./devices.ts).
    {
      name: "clock",
      testMatch: /clock\.measure\.ts$/,
      dependencies: ["setup"],
      use: desktop,
    },
    {
      name: "never-send",
      testMatch: /never-send\.measure\.ts$/,
      use: desktop,
    },
  ].filter((project) => inPart(project.name, part)),
  webServer: [
    {
      name: "counter",
      command: "node --experimental-strip-types measure/supabase-counter.ts",
      cwd: root,
      url: `${COUNTER_URL}/__counter/state`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { MEASURE_COUNTER_LOG: outPath(FILES.counter) },
    },
    {
      name: "app",
      command: `node node_modules/next/dist/bin/next start --port ${APP_PORT} > "${outPath(FILES.server)}" 2>&1`,
      cwd: root,
      url: `${APP_URL}/sign-in`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_OPTIONS:
          "--experimental-strip-types --import ./measure/outbound.ts",
        MEASURE_OUTBOUND_LOG: outPath(FILES.outbound),
        DEMO_DOOR: "off",
        NEXT_TELEMETRY_DISABLED: "1",
        // Nothing for notifications on the phone, as in measure.yml, also on
        // a machine whose .env.local has them: Next never overrides a
        // variable already set, and the app takes "" as unset.
        VAPID_PUBLIC_KEY: "",
        VAPID_PRIVATE_KEY: "",
        VAPID_SUBJECT: "",
        CRON_SECRET: "",
        PUSH_TEST_ORIGIN: "",
      },
    },
  ],
});
