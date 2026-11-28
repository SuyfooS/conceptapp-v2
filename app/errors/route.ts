import { noteAppError } from "@db/app-errors";
import {
  BROWSER_ERROR_BODY_MAX,
  BrowserErrorBody,
  browserErrorReport,
} from "@domain/browser-errors";
import { fromOurPages, mayWrite, readBodyAtMost } from "./intake";

/** Every answer: never kept, and nothing in it. */
function answer(status: 204 | 400 | 403 | 413): Response {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * An error from the phone, for the error log (closing the pilot, PR 13):
 * `POST /errors` with a report (`BrowserErrorBody`: where it was heard, the
 * page's path as a pattern, the message, the digest), sent by
 * `@/app/error-report` with `keepalive`. Signed in or out alike: no session
 * is read, the request comes with no cookie, and the proxy doesn't run here.
 *
 * Refused from another site or with no word of where from (403), over 2 KB
 * (413, by what it says and by what it sends: never more is read), and when
 * it isn't a report (400). Anything else answers 204, whether it was
 * written, given up or not written (this server's minute is full,
 * `mayWrite`; the database is down): the answer says nothing of the
 * database. The write is PR 12's, `noteAppError`, with the kind of its
 * source (`browser`, `browser-uncaught`), the path made a pattern and
 * scrubbed again, the message scrubbed again, its digest and this
 * deployment's release; the database cleans it a third time and keeps at
 * most 200 new rows an hour, so no flood can write more.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await fromOurPages(request))) return answer(403);
  const said = Number(request.headers.get("content-length") ?? 0);
  if (said > BROWSER_ERROR_BODY_MAX) return answer(413);
  const read = await readBodyAtMost(request.body, BROWSER_ERROR_BODY_MAX);
  if (!read.ok) return answer(read.refused === "large" ? 413 : 400);

  let raw: unknown;
  try {
    raw = JSON.parse(read.text);
  } catch {
    return answer(400);
  }
  const body = BrowserErrorBody.safeParse(raw);
  if (!body.success) return answer(400);

  if (mayWrite()) {
    try {
      await noteAppError(
        browserErrorReport(body.data, process.env.VERCEL_GIT_COMMIT_SHA),
      );
    } catch {
      // noteAppError never throws; and the answer is the same either way.
    }
  }
  return answer(204);
}
