import type { Instrumentation } from "next";

/**
 * Every error Next.js catches on the server (a page or layout, a route, a
 * server action, the proxy) goes to our own error log in the database
 * (closing the pilot, PR 12; `@db/app-errors`, `private.app_errors`), so the
 * team sees which screen fails and how often before a business says so.
 * Next.js has already written the error to the server's log; this keeps its
 * kind, the route's pattern, its message scrubbed of anything that says who,
 * its digest and the release, and nothing of the request: not its address,
 * query, body or headers, nor who asked or in which business.
 *
 * Only on the Node.js runtime, where the secret key and its client are: the
 * writer is imported only there, as Next.js's guide does it, so the Edge
 * runtime (no route of the app uses it today) neither bundles nor writes
 * anything. It never throws into the request, and the write gives up after
 * a second and a half.
 */
export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const { noteRequestError } = await import("@db/app-errors");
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
};

/** Whether this server has said its error log's writer did not load. */
let writerMissingSaid = false;
