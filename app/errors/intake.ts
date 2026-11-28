import "server-only";
import type { AppErrorReport } from "@domain/app-errors";
import {
  BROWSER_ERRORS_A_MINUTE,
  BROWSER_ERRORS_A_MINUTE_EACH,
  browserErrorKey,
  minuteBudget,
} from "@domain/browser-errors";
import { sameOriginRequest } from "@/app/origin";

/*
 * What `POST /errors` checks before it writes (closing the pilot, PR 13):
 * that the app's own page sent it, that it is small, and that this server
 * hasn't written too many this minute, or too many of this one error.
 * Apart from the route, so its tests reach them and the route file exports
 * only its handler.
 */

/**
 * Sent by one of the app's own pages: the browser said where from, by
 * `Origin` or `Sec-Fetch-Site` (every browser the app supports sends
 * `Origin` with a POST), and that is this site (`sameOriginRequest`, as the
 * other routes check it). Another site's page can't say otherwise, so it is
 * refused; a script outside a browser can say anything, and the database's
 * hourly share for the phone's kinds (80 new rows, then `browser-overflow`)
 * and `mayWrite` bound how much it can write. It can take the phone's share
 * of an hour from real phone errors, never the server's (route.ts).
 */
export async function fromOurPages(request: Request): Promise<boolean> {
  if (
    request.headers.get("origin") === null &&
    request.headers.get("sec-fetch-site") === null
  ) {
    return false;
  }
  try {
    return await sameOriginRequest(request);
  } catch {
    return false;
  }
}

/** A body read to its end, or why it was not. */
export type BodyRead =
  | { ok: true; text: string }
  | { ok: false; refused: "large" | "broken" };

/**
 * The body as text, read until it ends or passes `max` bytes, whichever is
 * first: past them the rest is never read (the reader is cancelled), so a
 * body that says nothing of its length, or lies, costs no more than `max`.
 * None is the empty text; a body that breaks off is `broken`.
 */
export async function readBodyAtMost(
  body: ReadableStream<Uint8Array> | null,
  max: number,
): Promise<BodyRead> {
  if (body === null) return { ok: true, text: "" };
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, refused: "large" };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, refused: "broken" };
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(bytes) };
}

/**
 * This server's writes this minute: `BROWSER_ERRORS_A_MINUTE` at most, and
 * `BROWSER_ERRORS_A_MINUTE_EACH` of one error.
 */
const budget = minuteBudget(
  BROWSER_ERRORS_A_MINUTE,
  BROWSER_ERRORS_A_MINUTE_EACH,
);

/**
 * Whether this server may write `report` (what the log keeps,
 * `browserErrorReport`) this minute, counting it when it may: 60 a minute,
 * and 5 of one error (`browserErrorKey`), so one report sent again and
 * again can't spend the minute and leave the others unwritten. By the clock
 * that only goes forward.
 */
export function mayWrite(report: AppErrorReport): boolean {
  return budget(performance.now(), browserErrorKey(report));
}
