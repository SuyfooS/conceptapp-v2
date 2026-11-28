import { z } from "zod";

/*
 * The error log in our own database (closing the pilot, PR 12): what of a
 * server error is kept, and how it is cleaned first. A row says where it
 * happened (the route's pattern, never the address asked for), what kind it
 * was, its message cut and scrubbed, its digest and the release; never a
 * query string, a body, a header, a user or a business. The database
 * cleans the message and the route again with the same rules
 * (`private.scrub_error_text`, 20261128001000_app_errors.sql), so a caller
 * that forgets can't keep more.
 */

/** At most this many characters of a message are kept (code points). */
export const APP_ERROR_MESSAGE_MAX = 300;

/** At most this many characters of a route's pattern are kept. */
export const APP_ERROR_ROUTE_MAX = 200;

/**
 * Only this much of a text is read, so a huge or hostile message costs no
 * more than this. Cleaning can make what is read much shorter (an id becomes
 * `[id]`, a token `[token]`), so a message whose first thousand characters
 * are mostly ids loses what comes after them, though it would have fit in
 * the 300 kept: accepted, since only words for the team are lost, never
 * more kept. The database reads the same thousand.
 */
export const APP_ERROR_READ_MAX = 1000;

/** Where Next.js says a server error happened (`context.routeType`). */
export const SERVER_ERROR_KINDS = [
  "render",
  "route",
  "action",
  "proxy",
] as const;

export type ServerErrorKind = (typeof SERVER_ERROR_KINDS)[number];

/** The kind of a server error whose place Next.js names in a way not known here. */
export const OTHER_SERVER_ERROR = "server";

/** What the cleaning puts in place of what it takes out. */
export const SCRUBBED = {
  email: "[email]",
  id: "[id]",
  token: "[token]",
  ip: "[ip]",
  number: "#",
  query: "?…",
} as const;

/** A kind as the database takes it; `OVERFLOW_KINDS` are its own rows'. */
const KIND = /^[a-z][a-z-]{1,23}$/;

/**
 * The kinds of the database's own rows, which no caller may give: each
 * source's overflow row, counting an hour's errors past its share
 * (`overflow` the server's, `browser-overflow` the browser's; PR 14).
 */
export const OVERFLOW_KINDS: readonly string[] = [
  "overflow",
  "browser-overflow",
];

/** A digest as Next.js makes one (a hash, in digits) or a short word of ours. */
const DIGEST = /^[A-Za-z0-9_-]{1,64}$/;

/** A commit as the deployment names it, in full or short. */
const COMMIT = /^[0-9a-f]{7,40}$/i;

/** Characters that may end a cut word: a part of a number, an email or a key. */
const CUT_WORD = /[A-Za-z0-9@._%+-]+$/;

/** A query string, after an address or a path: everything from `?` on. */
const QUERY = /(\/[^\s?"'<>]*)\?[^\s"'<>]*/g;

/** An email address, broadly: whatever surrounds an `@` up to a dot and two more. */
const EMAIL = /[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:.]{2,}/g;

/** A UUID: a person's, a business's, a row's. */
const UUID =
  /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;

/** A run of 24 or more letters, digits, `_` and `-`: a key or token when it has a digit. */
const TOKEN_RUN = /[A-Za-z0-9_-]{24,}/g;

/** An IPv4 address. */
const IPV4 = /[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}/g;

/**
 * Six digits or more, also with spaces, dots, commas, slashes, dashes,
 * underscores or brackets between them (up to three at a time, after spaces
 * are made one and every dash `-`), with a leading `+`: a phone number as
 * people and systems write it, an ID, an account, a code sent by SMS, a date.
 * Not a colon, so a time stays.
 */
const NUMBER = /\+?[0-9](?:[ ./(),_-]{0,3}[0-9]){5,}/g;

/** Whether `code` is a space of some kind, a control character or a line break. */
function isSpace(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0xa0 ||
    code === 0x1680 ||
    (code >= 0x2000 && code <= 0x200a) ||
    code === 0x2028 ||
    code === 0x2029 ||
    code === 0x202f ||
    code === 0x205f ||
    code === 0x3000
  );
}

/**
 * Whether `code` is a dash other than `-`: the Hebrew maqaf, the dashes of
 * U+2010 to U+2015, the hyphenation point, a minus sign.
 */
function isDash(code: number): boolean {
  return (
    code === 0x05be ||
    (code >= 0x2010 && code <= 0x2015) ||
    code === 0x2027 ||
    code === 0x2212
  );
}

/**
 * Whether `code` is drawn as nothing: a soft hyphen, a zero-width space or
 * joiner, a direction mark or embedding (Hebrew text puts them around
 * numbers), a byte-order mark. One inside a number would hide it.
 */
function isInvisible(code: number): boolean {
  return (
    code === 0xad ||
    code === 0x180e ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * Every space a single space, every dash `-`, the invisible gone, and a
 * half of a character (a lone surrogate, which the database can't hold)
 * the replacement mark.
 */
function normalized(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (isSpace(code)) out += " ";
    else if (isDash(code)) out += "-";
    else if (isInvisible(code)) continue;
    else if (code >= 0xd800 && code <= 0xdfff) out += "\ufffd";
    else out += char;
  }
  return out;
}

/** The first `max` characters of `text` (code points, as the database counts). */
export function firstCharacters(text: string, max: number): string {
  if (text.length <= max) return text;
  // Every character is one or two units, so this many units hold more than
  // `max` characters, and the cut below never splits one.
  const points = Array.from(text.slice(0, 2 * max + 2));
  return points.length <= max ? text : points.slice(0, max).join("");
}

/**
 * The text with nothing in it that says who: query strings, emails, UUIDs,
 * keys and tokens, IPv4 addresses, and every run of six digits or more (a
 * phone number with or without +972, dashes, slashes, commas or spaces, an
 * ID, an account, a code, a date) replaced (`SCRUBBED`), every run of spaces
 * one before the rules look (so no number hides behind many spaces or blank
 * lines), trimmed. Words, Hebrew included (a maqaf becomes `-`), and short
 * numbers (a status, a line, an error code like 23505) stay. Not cut:
 * `cleanErrorMessage` cuts.
 * The same rules as the database's `private.scrub_error_text`, and running
 * either again on what either gave changes nothing, but for odd shapes (an
 * address with two `@`, a number with spaces in a path before its `?`),
 * which the second run cleans further, never less. What no rule knows
 * stays: a name, an IPv6 address, an address written with `%40`, digits
 * other than 0 to 9, a number split by another mark (a colon, a middle dot).
 */
export function scrubErrorText(text: string): string {
  let read = text;
  if (firstCharacters(read, APP_ERROR_READ_MAX) !== read) {
    // A word cut at the end may be part of a number or an address the rules
    // below would no longer know.
    read = firstCharacters(read, APP_ERROR_READ_MAX).replace(CUT_WORD, "");
  }
  return normalized(read)
    .replace(/ +/g, " ")
    .replace(QUERY, `$1${SCRUBBED.query}`)
    .replace(EMAIL, SCRUBBED.email)
    .replace(UUID, SCRUBBED.id)
    .replace(TOKEN_RUN, (run) => (/[0-9]/.test(run) ? SCRUBBED.token : run))
    .replace(IPV4, SCRUBBED.ip)
    .replace(NUMBER, SCRUBBED.number)
    .trim();
}

/** `text` scrubbed and cut to `max` characters, with no space left at its end. */
function scrubbedTo(text: string, max: number): string {
  return firstCharacters(scrubErrorText(text), max).trimEnd();
}

/** A message as it is kept: scrubbed, then cut to 300 characters. */
export function cleanErrorMessage(text: string): string {
  return scrubbedTo(text, APP_ERROR_MESSAGE_MAX);
}

/**
 * A route's pattern as it is kept (Next.js's `context.routePath`, like
 * `/(app)/team/[person]/page`, never the address asked for): scrubbed, so a
 * real address given by mistake keeps nothing of who, and cut to 200
 * characters; `?` when there is none.
 */
export function cleanRoutePath(routePath: unknown): string {
  if (typeof routePath !== "string") return "?";
  return scrubbedTo(routePath, APP_ERROR_ROUTE_MAX) || "?";
}

/**
 * The words of a thrown value: an Error's name (unless plain `Error`) and
 * message, a thrown string, or an object's `message`; nothing for anything
 * else, and nothing when reading it throws.
 */
export function errorText(error: unknown): string {
  try {
    if (error instanceof Error) {
      const name =
        typeof error.name === "string" && error.name !== "Error"
          ? `${error.name}: `
          : "";
      return `${name}${typeof error.message === "string" ? error.message : ""}`;
    }
    if (typeof error === "string") return error;
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      return error.message;
    }
    return "";
  } catch {
    return "";
  }
}

/** The digest Next.js gave the error, when it is one; else null. */
export function errorDigest(error: unknown): string | null {
  try {
    if (typeof error !== "object" || error === null || !("digest" in error)) {
      return null;
    }
    const { digest } = error;
    return typeof digest === "string" && DIGEST.test(digest) ? digest : null;
  } catch {
    return null;
  }
}

/** The kind of a server error, by where Next.js says it happened. */
export function serverErrorKind(routeType: unknown): string {
  return SERVER_ERROR_KINDS.includes(routeType as ServerErrorKind)
    ? (routeType as ServerErrorKind)
    : OTHER_SERVER_ERROR;
}

/**
 * The release, short: the first 7 characters of the deployment's commit
 * (Vercel's `VERCEL_GIT_COMMIT_SHA`), or null when there is none, as on a
 * computer or in CI.
 */
export function releaseOf(commit: string | undefined): string | null {
  const given = commit?.trim() ?? "";
  return COMMIT.test(given) ? given.toLowerCase().slice(0, 7) : null;
}

const atMost = (max: number) => (text: string) =>
  Array.from(text).length <= max;

/**
 * What is sent to the database for one error, and nothing else
 * (`public.note_app_error`): checked again there.
 */
export const AppErrorReport = z.strictObject({
  kind: z
    .string()
    .regex(KIND)
    .refine((kind) => !OVERFLOW_KINDS.includes(kind)),
  routePath: z.string().min(1).refine(atMost(APP_ERROR_ROUTE_MAX)),
  message: z.string().refine(atMost(APP_ERROR_MESSAGE_MAX)),
  digest: z.string().regex(DIGEST).nullable(),
  release: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/)
    .nullable(),
});

export type AppErrorReport = z.infer<typeof AppErrorReport>;

/**
 * The report of an error Next.js caught on the server (`onRequestError`):
 * its kind from `routeType`, the route's pattern from `routePath`, its
 * message and digest, and the release. Takes nothing of the request.
 */
export function serverErrorReport(input: {
  error: unknown;
  routePath: unknown;
  routeType: unknown;
  commit: string | undefined;
}): AppErrorReport {
  return {
    kind: serverErrorKind(input.routeType),
    routePath: cleanRoutePath(input.routePath),
    message: cleanErrorMessage(errorText(input.error)),
    digest: errorDigest(input.error),
    release: releaseOf(input.commit),
  };
}
