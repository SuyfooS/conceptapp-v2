import "server-only";
import {
  type ConsoleHealth,
  ERROR_SHARES,
  type HealthCalls,
  type HealthJobRun,
  type HealthVault,
} from "@domain/console-health";
import { z } from "zod";
import { isMissingFunction } from "./missing";
import { createClient } from "./supabase/server";

/*
 * The console's card for errors and the database's jobs (closing the pilot,
 * PR 14, 20261128001100_console_health.sql): `public.admin_health`, under the
 * person's own session, which refuses anyone but a platform admin (42501).
 * Counts and times only: the error log by place, each pg_cron job's last
 * success and failure, what pg_net keeps of the answers to the jobs' calls,
 * and whether Vault holds `app_url` and `cron_secret` (two booleans, never a
 * value). Its shape is checked here; `@domain/console-health` says what it
 * means.
 */

const count = z.number().int().nonnegative();
const instant = z.string().refine((value) => !Number.isNaN(Date.parse(value)));
const dayWeek = z.object({ day: count, week: count });
const shareErrors = dayWeek.extend({ places: count });

const healthSchema = z.object({
  at: instant,
  errors: z.object({
    day: count,
    week: count,
    // Each source's share of an hour's rows has its overflow row.
    overflow: z.object({ server: dayWeek, browser: dayWeek }),
    // And its own counts and places, listed apart.
    shares: z.object({ server: shareErrors, browser: shareErrors }),
    rows: z.array(
      z.object({
        route_path: z.string(),
        kind: z.string(),
        share: z.enum(ERROR_SHARES),
        day: count,
        week: count,
        last_at: instant,
      }),
    ),
  }),
  jobs: z
    .array(
      z.object({
        name: z.string(),
        schedule: z.string(),
        active: z.boolean(),
        last_success_at: instant.nullable(),
        last_failure_at: instant.nullable(),
        failures: count,
      }),
    )
    .nullable(),
  calls: z
    .object({
      since: instant.nullable(),
      unauthorized: count,
      last_unauthorized_at: instant.nullable(),
      failed: count,
      last_failed_at: instant.nullable(),
      answered: count,
      last_answered_at: instant.nullable(),
    })
    .nullable(),
  vault: z
    .object({ app_url: z.boolean(), cron_secret: z.boolean() })
    .nullable(),
});

type HealthAnswer = z.infer<typeof healthSchema>;

function jobsOf(jobs: HealthAnswer["jobs"]): HealthJobRun[] | null {
  return (
    jobs?.map((job) => ({
      name: job.name,
      schedule: job.schedule,
      active: job.active,
      lastSuccessAt: job.last_success_at,
      lastFailureAt: job.last_failure_at,
      failures: job.failures,
    })) ?? null
  );
}

function callsOf(calls: HealthAnswer["calls"]): HealthCalls | null {
  return calls
    ? {
        since: calls.since,
        unauthorized: calls.unauthorized,
        lastUnauthorizedAt: calls.last_unauthorized_at,
        failed: calls.failed,
        lastFailedAt: calls.last_failed_at,
        answered: calls.answered,
        lastAnsweredAt: calls.last_answered_at,
      }
    : null;
}

function vaultOf(vault: HealthAnswer["vault"]): HealthVault | null {
  return vault
    ? { appUrl: vault.app_url, cronSecret: vault.cron_secret }
    : null;
}

/**
 * The card's facts, read now. Callers check the platform role first
 * (`health.read` in `@domain/platform`). Null, and the card not drawn, before
 * the migration reaches the project, for a refusal and for an answer of a
 * shape it doesn't know: the console beside it still opens, and only the
 * error's code is logged.
 */
export async function getConsoleHealth(): Promise<ConsoleHealth | null> {
  const unread = (code: unknown) => {
    console.error("the errors and jobs card could not be read", String(code));
    return null;
  };
  let answer: { data: unknown; error: { code?: string } | null };
  try {
    const supabase = await createClient();
    // bounded: one value, its lists capped by the function (20 of the
    // server's places and 5 of the browser's, one row a job).
    answer = await supabase.rpc("admin_health");
  } catch (error) {
    return unread(
      error && typeof error === "object" && "code" in error
        ? error.code
        : "without a code",
    );
  }
  if (answer.error) {
    return isMissingFunction(answer.error) ? null : unread(answer.error.code);
  }
  const parsed = healthSchema.safeParse(answer.data);
  if (!parsed.success) return unread("a shape it doesn't know");
  const { at, errors, jobs, calls, vault } = parsed.data;
  return {
    at,
    errors: {
      day: errors.day,
      week: errors.week,
      overflow: {
        server: {
          day: errors.overflow.server.day,
          week: errors.overflow.server.week,
        },
        browser: {
          day: errors.overflow.browser.day,
          week: errors.overflow.browser.week,
        },
      },
      shares: {
        server: {
          day: errors.shares.server.day,
          week: errors.shares.server.week,
          places: errors.shares.server.places,
        },
        browser: {
          day: errors.shares.browser.day,
          week: errors.shares.browser.week,
          places: errors.shares.browser.places,
        },
      },
      rows: errors.rows.map((row) => ({
        routePath: row.route_path,
        kind: row.kind,
        share: row.share,
        day: row.day,
        week: row.week,
        lastAt: row.last_at,
      })),
    },
    jobs: jobsOf(jobs),
    calls: callsOf(calls),
    vault: vaultOf(vault),
  };
}
