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
 * page's path as a pattern, the message, the digest, the page's release),
 * sent by `@/app/error-report` with `keepalive`. Signed in or out alike: no
 * session is read, the request comes with no cookie, and the proxy doesn't
 * run here.
 *
 * Refused from another site or with no word of where from (403), over 2 KB
 * (413, by what it says and by what it sends: never more is read), and when
 * it isn't a report (400). Anything else answers 204, whether it was
 * written, given up or not written (this server's minute is full, or has
 * had this error five times, `mayWrite`; the database is down): the answer
 * says nothing of the database. The write is PR 12's, `noteAppError`, with
 * the kind of its source (`browser`, `browser-uncaught`), the path made a
 * pattern and scrubbed again, the message scrubbed again, its digest and
 * the release the page said it was built from (never this server's: a page
 * left open from the release before keeps its own); the database cleans it
 * a third time and gives these kinds a share of their own of an hour's new
 * rows (`public.note_app_error`, PR 14's 20261128001100_console_health.sql:
 * any kind matching `^browser(-|$)`, 80 rows, then the hour's
 * `browser-overflow` row counts the rest), so no flood can write more rows.
 * A flood can use up the phone's 80 and leave a real phone error of that
 * hour counted in `browser-overflow` only, with no route or message, but
 * never the server's 200: a new server error of that hour keeps its row
 * (B11 in docs/production.md). Many different reports a minute can also
 * spend this server's 60 and leave a real one of that minute unwritten;
 * they are written themselves (each its row, or the `browser-overflow`
 * row's count), so the flood shows in the log and on the console's card,
 * where one report sent again and again would not: five of one error a
 * minute at most.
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

  const kept = browserErrorReport(body.data);
  if (mayWrite(kept)) {
    try {
      await noteAppError(kept);
    } catch {
      // noteAppError never throws; and the answer is the same either way.
    }
  }
  return answer(204);
}
