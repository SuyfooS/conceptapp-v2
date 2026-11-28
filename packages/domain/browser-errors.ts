import { z } from "zod";
import {
  APP_ERROR_MESSAGE_MAX,
  APP_ERROR_READ_MAX,
  APP_ERROR_ROUTE_MAX,
  AppErrorReport,
  cleanErrorMessage,
  cleanRoutePath,
  errorDigest,
  errorText,
  firstCharacters,
  releaseOf,
} from "./app-errors";

/*
 * The error log hears the phone too (closing the pilot, PR 13): an error in
 * the browser goes to `POST /errors`, and from there to the same log as the
 * server's (`private.app_errors`, through `@db/app-errors`). What is sent
 * is five fields and nothing else: where it was heard (`source`), the
 * page's path as a pattern (`pagePathPattern`: never the address, its query
 * or anything after `#`), the message scrubbed and cut, Next.js's digest,
 * and the release the page was built from. Never a stack trace, the file it came from, what was typed, who
 * is signed in or in which business. The phone cleans it, and the route
 * cleans it again before the writer and the database clean it once more,
 * so a page from an older release, or someone sending by hand, can't keep
 * more.
 */

/**
 * Where in the browser an error was heard: a screen that failed to draw,
 * whose error screen showed (`app/error.tsx`, `app/global-error.tsx`), or an
 * error nothing caught (a press, a timer, a promise: the listener the root
 * layout draws on every page).
 */
export const BROWSER_ERROR_SOURCES = ["screen", "uncaught"] as const;

export type BrowserErrorSource = (typeof BROWSER_ERROR_SOURCES)[number];

/**
 * The log's kind for each source, beside the server's (`render`, `route`…).
 * Each matches `^browser(-|$)`, the rule by which the database gives the
 * phone's kinds their own share of an hour's rows (PR 14), and has its words
 * on the console's card (`HEALTH_ERROR_KINDS`); `tooling/app-error-shares.test.ts`
 * holds both.
 */
export const BROWSER_ERROR_KINDS = {
  screen: "browser",
  uncaught: "browser-uncaught",
} as const satisfies Record<BrowserErrorSource, string>;

/** At most this many bytes of a report are read by `/errors`. */
export const BROWSER_ERROR_BODY_MAX = 2048;

/** At most this many reports leave one page load. */
export const BROWSER_ERRORS_A_PAGE = 5;

/**
 * At most this many reports one server writes a minute; the rest are
 * answered as any other and not written. The database's own share for
 * these kinds (`BROWSER_ERROR_KINDS`, any kind matching `^browser(-|$)`:
 * 80 new rows an hour, then the `browser-overflow` row counting the rest,
 * apart from the server's 200; PR 14) bounds the rows; this bounds the
 * writes a flood of requests makes.
 */
export const BROWSER_ERRORS_A_MINUTE = 60;

/**
 * At most this many of the minute's writes are of one error (one row of the
 * log, `browserErrorKey`), so one report sent again and again, by a script
 * or by many phones, can't spend the minute and leave every other report
 * unwritten. What is past them that minute isn't counted.
 */
export const BROWSER_ERRORS_A_MINUTE_EACH = 5;

/** What a segment that names someone or something becomes. */
export const PAGE_ID = ":id";

/**
 * A segment the app's own folders could have named: lower-case letters,
 * `-` and `_`, 32 at most, as every static folder of its pages is
 * (tooling/page-paths.test.ts). A UUID, a number, a token, an encoded or
 * Hebrew word, `:id` itself, is none.
 */
const ROUTE_WORD = /^[a-z][a-z_-]{0,31}$/;

/**
 * After these, a segment names a business by its address, which looks like
 * a word (the console's `/admin/businesses/[slug]`).
 */
const BUSINESS_PARENTS: readonly string[] = ["businesses"];

/**
 * A page's path as a pattern, with nothing in it that says who or which:
 * cut at `?` or `#`, and every segment that isn't a word of the app's
 * folders (a UUID, digits, an invite's token, anything encoded) or that
 * follows `businesses` (a business's address) made `:id`. So
 * `/team/0b6f…/` is `/team/:id`, `/clock/pay/2026-11` is `/clock/pay/:id`
 * and `/admin/businesses/cafe-noa/settings` is
 * `/admin/businesses/:id/settings`. A module's key (`/manage/scheduling`)
 * stays: it names no one. Running it again changes nothing. Not cut:
 * `cleanRoutePath` cuts.
 */
export function pagePathPattern(path: string): string {
  const read = firstCharacters(path, APP_ERROR_READ_MAX);
  const bare = read.split(/[?#]/, 1)[0] ?? "";
  const segments = bare.split("/").filter((segment) => segment !== "");
  const pattern = segments.map((segment, at) =>
    ROUTE_WORD.test(segment) &&
    !BUSINESS_PARENTS.includes(segments[at - 1] ?? "")
      ? segment
      : PAGE_ID,
  );
  return `/${pattern.join("/")}`;
}

/** Whether `text` has at most `max` characters (code points). */
const atMost = (max: number) => (text: string) =>
  firstCharacters(text, max) === text;

/**
 * A report as `/errors` takes it, and nothing else: strict, so a field
 * more (a stack, a user) is refused.
 */
export const BrowserErrorBody = z.strictObject({
  source: z.enum(BROWSER_ERROR_SOURCES),
  path: z.string().startsWith("/").refine(atMost(APP_ERROR_ROUTE_MAX)),
  message: z.string().refine(atMost(APP_ERROR_MESSAGE_MAX)),
  digest: AppErrorReport.shape.digest,
  release: AppErrorReport.shape.release,
});

export type BrowserErrorBody = z.infer<typeof BrowserErrorBody>;

/**
 * The report a phone sends for an error: its source, the page's path as a
 * pattern (`pathname` is the address's path, `location.pathname`), the
 * message (an Error's name and message, `errorText`; `fallback` when it
 * says nothing) scrubbed and cut to 300 characters, the digest Next.js
 * gave it, and the release the page was built from (`commit`, the build's,
 * short; null when there is none). Nothing else of the error is read: not
 * its stack, its cause or its other fields.
 */
export function browserErrorBody(input: {
  source: BrowserErrorSource;
  error: unknown;
  pathname: string;
  fallback?: string;
  commit: string | undefined;
}): BrowserErrorBody {
  return {
    source: input.source,
    path: cleanRoutePath(pagePathPattern(input.pathname)),
    message:
      cleanErrorMessage(errorText(input.error)) ||
      cleanErrorMessage(input.fallback ?? ""),
    digest: errorDigest(input.error),
    release: releaseOf(input.commit),
  };
}

/**
 * What the log keeps of a report `/errors` took (`AppErrorReport`): the
 * kind by its source, the path made a pattern and cleaned again, the
 * message cleaned again, its digest, and the release the page said it was
 * built from, so a page left open from the release before reports under
 * its own. Never the server's: a page that says none has none.
 */
export function browserErrorReport(body: BrowserErrorBody): AppErrorReport {
  return {
    kind: BROWSER_ERROR_KINDS[body.source],
    routePath: cleanRoutePath(pagePathPattern(body.path)),
    message: cleanErrorMessage(body.message),
    digest: body.digest,
    release: releaseOf(body.release ?? undefined),
  };
}

/** What the browser says when it hides another origin's error from a page. */
const HIDDEN = /^(uncaught )?script error\.?$/i;

/** The words for an error that came with none. */
export const NO_WORDS = {
  error: "Uncaught error",
  rejection: "Unhandled rejection",
} as const;

/**
 * What the page heard: an `error` event on `window` (an error nothing
 * caught), or an `unhandledrejection` (a promise nobody waited on).
 */
export type HeardEvent =
  | { type: "error"; error: unknown; message: unknown; filename: unknown }
  | { type: "rejection"; reason: unknown };

/** Whether `address` is on `origin`; false when it isn't an address. */
function onOrigin(address: string, origin: string): boolean {
  try {
    return new URL(address).origin === origin;
  } catch {
    return false;
  }
}

/**
 * The error to report for what the page heard, with the words for it if it
 * has none, or null when it isn't the app's to report: an error from
 * another origin's script, which the browser hides ("Script error.", with
 * no error and no file), or one whose file is on another origin (an
 * extension's, a widget's); and an `error` event with no error at all,
 * which is the browser's own note (a ResizeObserver's loop), not a throw.
 * `origin` is the page's own (`location.origin`). Only what the browser
 * marks is told apart: a rejection carries no file, so every one is
 * reported, and code an extension runs inside the page itself (a script it
 * adds to the page, whose file is the page's own) can still come, scrubbed
 * as any other. The stack isn't read to tell them apart: an extension that
 * wraps `fetch` puts its own file first in the app's own errors too.
 */
export function heardError(
  event: HeardEvent,
  origin: string,
): { error: unknown; fallback: string } | null {
  if (event.type === "rejection") {
    return { error: event.reason, fallback: NO_WORDS.rejection };
  }
  if (event.error === null || event.error === undefined) return null;
  if (typeof event.message === "string" && HIDDEN.test(event.message.trim())) {
    return null;
  }
  if (
    typeof event.filename === "string" &&
    event.filename !== "" &&
    !onOrigin(event.filename, origin)
  ) {
    return null;
  }
  return { error: event.error, fallback: NO_WORDS.error };
}

/**
 * Which error of the log a report is: its kind, path, message and release,
 * as `public.note_app_error`'s fingerprint tells one row from another (the
 * digest isn't in it). Read from what the log keeps (`browserErrorReport`),
 * so two bodies that clean to the same row are one error.
 */
export function browserErrorKey(report: AppErrorReport): string {
  return JSON.stringify([
    report.kind,
    report.routePath,
    report.message,
    report.release,
  ]);
}

/**
 * A count of writes a minute: `perMinute` at most, and `eachAtMost` of one
 * key (one error, `browserErrorKey`). Each call with the time now
 * (milliseconds of a clock that only goes forward) and the key says
 * whether one more may be written, and counts it when it may; one it
 * refuses counts for nothing. The minute starts with the first write after
 * the last one ended.
 */
export function minuteBudget(
  perMinute: number,
  eachAtMost: number,
): (now: number, key: string) => boolean {
  let since = Number.NEGATIVE_INFINITY;
  let used = 0;
  /** This minute's writes of each key: `perMinute` keys at most. */
  const usedBy = new Map<string, number>();
  return (now, key) => {
    if (now - since >= 60_000 || now < since) {
      since = now;
      used = 0;
      usedBy.clear();
    }
    const usedOfKey = usedBy.get(key) ?? 0;
    if (used >= perMinute || usedOfKey >= eachAtMost) return false;
    used += 1;
    usedBy.set(key, usedOfKey + 1);
    return true;
  };
}
