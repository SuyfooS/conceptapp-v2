import { join } from "node:path";
import { z } from "zod";
import { PARTS } from "./part";
import { SIZES, type Size } from "./scale/shape";

/**
 * What a measuring run reads from its environment, checked once (docs/measure.md).
 * The local stack's URL and keys come from `supabase status -o env` (made per
 * stack, never a repo secret); a refusal never echoes a value.
 */

/** Where the measuring build is served (`next start`), as the browser tests' is. */
export const APP_PORT = 3100;
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;

/** The counter (./supabase-counter.ts), which the build reaches Supabase through. */
export const COUNTER_URL = "http://127.0.0.1:3101";

/** The local stack's own API, which the harness signs in on directly. */
export const DIRECT_SUPABASE_URL = "http://127.0.0.1:54321";

/** measure/out: the run's results, git-ignored. */
export const OUT = join(__dirname, "out");

export const outPath = (...parts: string[]) => join(OUT, ...parts);

/** The files of one run under measure/out. */
export const FILES = {
  counter: "counter.jsonl",
  outbound: "outbound.jsonl",
  findings: "findings.jsonl",
  run: "run.json",
  neverSendStart: "never-send-start.json",
  result: "result.json",
  summary: "summary.md",
  server: "server.log",
  /** This run as a baseline of its size (./compare.ts), for measure/baseline.json. */
  baseline: "baseline.json",
  /** The shifts the first publish of changes changed, for the second to skip (./writes.ts). */
  changed: "changed-shifts.json",
  /** When each sign-in was verified, ms since 1970 and nothing else: the auth server's limit a run keeps under (./session.ts). */
  signIns: "sign-ins.jsonl",
} as const;

const size = z
  .enum(SIZES.map(String) as [string, ...string[]])
  .default("300")
  .transform((value) => Number(value) as Size);

const RunEnv = z.object({
  MEASURE_PEOPLE: size,
  /**
   * The samples of the two screens the plan names for the phone (Today as
   * the worker, /clock): warm on the tablet and the desktop, at 4× on the
   * phone. Every other screen takes one a width (./screens.ts, samplesOf).
   */
  MEASURE_SAMPLES: z.coerce.number().int().min(1).max(9).default(3),
  MEASURE_RUN_ID: z.string().min(1),
  /**
   * Which of the run's two parts this is (./part.ts): the screens and the
   * writes, or part 3b's clock, database and loads at once, each a job of
   * its own in measure.yml.
   */
  MEASURE_PART: z.enum(PARTS).default("screens"),
  /**
   * When the run began (ms since 1970), set beside MEASURE_RUN_ID the first
   * time the config is read; with MEASURE_BUDGET_MINUTES, the time each
   * width may take (./screens.ts, deadlineFor). Unset: no screen is left out
   * for time.
   */
  MEASURE_STARTED_AT: z.coerce.number().int().positive().optional(),
  /**
   * The minutes `pnpm measure` may take, setup to the last write: the
   * workflow's 64 less the stack, the build, the seed and what comes after,
   * and a screen's or a write's overrun past its time. Part 3b's job sets
   * its own (measure.yml's matrix); unset, both parts take the screens'.
   */
  MEASURE_BUDGET_MINUTES: z.coerce.number().min(1).max(600).default(50),
  /** The build's Supabase: the counter, or no load is counted. */
  NEXT_PUBLIC_SUPABASE_URL: z.literal(COUNTER_URL, {
    error: `NEXT_PUBLIC_SUPABASE_URL must be the counter, ${COUNTER_URL}, for the build and the run`,
  }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .startsWith("sb_publishable_", {
      error:
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing or not a publishable key (supabase status -o env)",
    }),
  SUPABASE_SECRET_KEY: z.string().startsWith("sb_secret_", {
    error:
      "SUPABASE_SECRET_KEY is missing or not a secret key (supabase status -o env)",
  }),
  MEASURE_SUPABASE_URL: z
    .literal(DIRECT_SUPABASE_URL)
    .default(DIRECT_SUPABASE_URL),
});

export type RunEnv = z.infer<typeof RunEnv>;

/** The run's settings, or a refusal naming what is wrong and never a value. */
export function readRunEnv(
  env: Readonly<Record<string, string | undefined>>,
): RunEnv {
  const parsed = RunEnv.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(
      `The measuring run can't start:\n  ${problems.join("\n  ")}`,
    );
  }
  return parsed.data;
}
