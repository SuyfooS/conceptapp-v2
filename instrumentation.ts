import type { Instrumentation } from "next";

/**
 * Every error Next.js catches on the server (a page or layout, a route, a
 * server action, the proxy) goes to our own error log in the database
 * (closing the pilot, PR 12; `@db/app-errors`, `private.app_errors`), so the
 * team sees which screen fails and how often before a business says so.
 * Next.js has already written the error to the server's log; this keeps its
 * kind, the route's pattern, its message scrubbed of anything that says who,
 * its digest and the release, and nothing of the request: not its address,
 * query, body or headers, nor who asked or in which business. A failure the
 * app's own code catches and answers in its own words (`failure: "failed"`)
 * never reaches Next.js, so it isn't here.
 *
 * Only on the Node.js runtime, where the secret key and its client are: the
 * writer's import is written inside the `NEXT_RUNTIME === "nodejs"` branch
 * itself, as Next.js's guide does it, so a build for the Edge runtime (no
 * route of the app uses it today), where that condition is a constant,
 * drops it with the branch and neither bundles nor writes anything. It
 * never throws into the request, and the write gives up after a second and
 * a half.
 *
 * Next.js calls this hook from inside the render that failed. So the write
 * runs outside every request (`outsideRequests`, taken in `register()`): in
 * a prerender (a revalidation, a runtime prefetch) Next.js would never send
 * its fetch, and reading the clock there would cut the render short. And it
 * is handed to the platform's `waitUntil` of this request, as `after()` is,
 * since Next.js doesn't wait for the hook when a screen fails to draw: on
 * Vercel the function lives until the write is done or given up.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const run = outsideRequests ?? ((write) => write());
    // The import is written here, inside the branch, so a build for the
    // Edge runtime drops it with the branch; it runs inside `run`.
    const write = run(() =>
      writeError(() => import("@db/app-errors"), error, context),
    );
    keepAlive(write);
    await write;
  }
};

/**
 * Called by Next.js once a server, before it renders anything (on Vercel at
 * the start of the first request, before any of Next.js's own stores):
 * takes the context to run the error log's write in, outside every request.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { AsyncLocalStorage } = await import("node:async_hooks");
    outsideRequests = AsyncLocalStorage.snapshot();
  }
}

/** Runs a function outside every request, once `register()` has run. */
let outsideRequests: (<R>(fn: () => R) => R) | undefined;

/** Whether this server has said its error log's writer did not load. */
let writerMissingSaid = false;

/** Loads the error log's writer, `@db/app-errors`. */
type LoadWriter = () => Promise<typeof import("@db/app-errors")>;

/** Loads the writer and writes the error to the log; never rejects. */
async function writeError(
  load: LoadWriter,
  error: unknown,
  context: Parameters<Instrumentation.onRequestError>[2],
): Promise<void> {
  try {
    const { noteRequestError } = await load();
    await noteRequestError(error, context);
  } catch {
    // The error is in Next.js's own log already. The writer never throws,
    // so only loading it can: said once a server, so a build that can't
    // load it doesn't lose the log unseen.
    if (!writerMissingSaid) {
      writerMissingSaid = true;
      console.warn(
        "The error log's writer did not load: server errors are not kept.",
      );
    }
  }
}

/** Where the platform keeps this request's context, as `after()` reads it. */
const REQUEST_CONTEXT = Symbol.for("@next/request-context");

type RequestContext = {
  get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined;
};

/**
 * Hands the write to this request's `waitUntil`, when the platform gives
 * one (Vercel does), so the function isn't stopped before the write is done.
 * Read here, in the request, never inside `outsideRequests`.
 */
function keepAlive(write: Promise<void>): void {
  try {
    const platform = Reflect.get(globalThis, REQUEST_CONTEXT) as
      | RequestContext
      | undefined;
    const request = platform?.get?.();
    if (typeof request?.waitUntil === "function") request.waitUntil(write);
  } catch {
    // No way to keep the function alive here: the write is awaited anyway.
  }
}
