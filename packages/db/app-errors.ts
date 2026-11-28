import "server-only";
import { AppErrorReport, serverErrorReport } from "@domain/app-errors";
import { createAdminClient } from "./supabase/admin";

/*
 * The error log in our own database (closing the pilot, PR 12,
 * 20261128001000_app_errors.sql): a server error Next.js caught
 * (`onRequestError` in the root `instrumentation.ts`) goes to
 * `private.app_errors` through `public.note_app_error`, with the secret key,
 * which alone may call it. One row per error an hour, its count raised;
 * kept 30 days. Only the five fields of `AppErrorReport` go, scrubbed here
 * and again in the database; nothing of the request.
 *
 * It never throws and never holds a request up for long: the write gives up
 * after `APP_ERROR_TIMEOUT_MS`, and after a failure (the database down, the
 * function not there yet, a timeout) this server stops trying for
 * `APP_ERROR_PAUSE_MS`, so a request that fails while the database is down
 * isn't slowed by a second wait each time. What failed is said once a pause,
 * by its code only.
 */

/** How long a write may take before it is given up. */
export const APP_ERROR_TIMEOUT_MS = 1_500;

/** How long this server stops writing after a write failed. */
export const APP_ERROR_PAUSE_MS = 60_000;

/**
 * Now, by the clock that only goes forward. Not `Date.now()`: Next.js counts
 * reading the date inside a prerender as I/O and cuts the render short, should
 * a write ever run in one (`instrumentation.ts` runs it outside requests).
 */
const now = () => performance.now();

/** Until when this server writes nothing (`now()` time). */
let pausedUntil = 0;

function pause(reason: string) {
  pausedUntil = now() + APP_ERROR_PAUSE_MS;
  // The reason is a code (PostgREST's, Postgres's) or a word of ours, never
  // a message: the error the log is about is already in Next.js's own log.
  console.warn(
    `The error log was not written (${reason}); trying again in a minute.`,
  );
}

/** A short word for why a write failed: its code, when it is a short one. */
function reasonOf(error: { code?: unknown } | null | undefined): string {
  const code = error?.code;
  return typeof code === "string" && /^[A-Za-z0-9_]{1,16}$/.test(code)
    ? code
    : "failed";
}

/**
 * Writes one error to the log. Resolves when it is written, given up or
 * refused; never throws. A report that isn't one (`AppErrorReport`) is not
 * sent.
 */
export async function noteAppError(
  report: AppErrorReport,
  options: { timeoutMs?: number } = {},
): Promise<void> {
  if (now() < pausedUntil) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const parsed = AppErrorReport.safeParse(report);
    if (!parsed.success) return;
    const { kind, routePath, message, digest, release } = parsed.data;
    const timeoutMs = options.timeoutMs ?? APP_ERROR_TIMEOUT_MS;
    const write = createAdminClient()
      .rpc("note_app_error", {
        kind,
        route_path: routePath,
        message,
        // Left out when there is none: the database's default is null.
        ...(digest === null ? {} : { digest }),
        ...(release === null ? {} : { release }),
      })
      .abortSignal(AbortSignal.timeout(timeoutMs));
    const outcome = await Promise.race([
      Promise.resolve(write).then(({ error }) =>
        error ? reasonOf(error) : null,
      ),
      new Promise<string>((resolve) => {
        // Even if the client paid the signal no heed.
        timer = setTimeout(() => resolve("timeout"), timeoutMs);
      }),
    ]);
    if (outcome !== null) pause(outcome);
  } catch {
    pause("failed");
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Writes an error Next.js caught on the server: from `onRequestError`'s
 * error and context, with this deployment's release
 * (`VERCEL_GIT_COMMIT_SHA`, short). Of the context only `routePath` (the
 * route's pattern) and `routeType` are read, and the request is never
 * taken. Never throws.
 */
export async function noteRequestError(
  error: unknown,
  context: { readonly routePath?: unknown; readonly routeType?: unknown },
): Promise<void> {
  try {
    await noteAppError(
      serverErrorReport({
        error,
        routePath: context.routePath,
        routeType: context.routeType,
        commit: process.env.VERCEL_GIT_COMMIT_SHA,
      }),
    );
  } catch {
    // serverErrorReport doesn't throw; this is for what can't be foreseen.
  }
}
