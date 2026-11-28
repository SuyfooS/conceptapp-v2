import {
  BROWSER_ERROR_BODY_MAX,
  BROWSER_ERRORS_A_PAGE,
  type BrowserErrorSource,
  browserErrorBody,
  heardError,
} from "@domain/browser-errors";

/*
 * The phone's side of the error log (closing the pilot, PR 13): an error a
 * screen failed on (`app/error.tsx`, `app/global-error.tsx`) or that nothing
 * caught (`listenForUncaughtErrors`, in the app's frame) goes to
 * `POST /errors` as four fields (`browserErrorBody` in
 * `@domain/browser-errors`): where it was heard, the page's path as a
 * pattern, the message scrubbed and cut, and Next.js's digest. Never the
 * address's query, a stack trace, what was typed, or a cookie: the request
 * goes with no credentials and no referrer, so the server learns nothing
 * of who or where but the path's pattern.
 *
 * Each error goes once (the same error seen again, as React's development
 * mode runs an effect twice, is not sent again), and at most
 * `BROWSER_ERRORS_A_PAGE` a page load, whatever their source, so a screen
 * that throws in a loop sends five and no more until the page loads again.
 * `keepalive`, so a report sent as the page goes still reaches the server.
 * Nothing here throws, and nothing waits for the answer.
 */

/** Where the reports go (`app/errors/route.ts`). */
export const ERRORS_PATH = "/errors";

/** Reports sent since this page loaded. */
let sent = 0;

/** Every error reported already, so each goes once. */
const reported = new WeakSet<WeakKey>();

/**
 * Sends one error to the log, once, while this page load has sent fewer
 * than five. `fallback` is the words for an error that has none.
 */
export function reportBrowserError(
  source: BrowserErrorSource,
  error: unknown,
  fallback?: string,
): void {
  try {
    if (sent >= BROWSER_ERRORS_A_PAGE) return;
    if (typeof error === "object" && error !== null) {
      if (reported.has(error)) return;
      reported.add(error);
    }
    const body = JSON.stringify(
      browserErrorBody({
        source,
        error,
        pathname: window.location.pathname,
        fallback,
      }),
    );
    // Never more than the route reads: it can't be, by what the body holds.
    if (new TextEncoder().encode(body).length > BROWSER_ERROR_BODY_MAX) return;
    sent += 1;
    fetch(ERRORS_PATH, {
      method: "POST",
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body,
    }).catch(() => undefined);
  } catch {
    // The log is the app's, never the person's problem.
  }
}

/**
 * Listens on `target` (the page's `window`) for the errors nothing caught
 * and the promises nobody waited on, and reports those of the page's own
 * scripts (`heardError`: never another origin's, which the browser hides as
 * "Script error.", nor the browser's own notes). `origin` is the page's.
 * Gives the function that stops listening.
 */
export function listenForUncaughtErrors(
  target: EventTarget,
  origin: string,
): () => void {
  const report = (heard: ReturnType<typeof heardError>) => {
    if (heard) reportBrowserError("uncaught", heard.error, heard.fallback);
  };
  const onError = (event: Event) => {
    try {
      const { error, message, filename } = event as ErrorEvent;
      report(heardError({ type: "error", error, message, filename }, origin));
    } catch {
      // Never an error of its own inside the page's error event.
    }
  };
  const onRejection = (event: Event) => {
    try {
      const { reason } = event as PromiseRejectionEvent;
      report(heardError({ type: "rejection", reason }, origin));
    } catch {
      // As above.
    }
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}
