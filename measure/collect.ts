import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { CHAT_SYNC_PATH, chatSyncHref } from "@domain/chat-sync";
import type {
  Browser,
  BrowserContext,
  BrowserContextOptions,
  Page,
  Request as PageRequest,
  Response as PageResponse,
  Route,
} from "@playwright/test";
import { z } from "zod";
import { ROUND_TRIP_MS } from "./budgets";
import { isLoopbackHost } from "./outbound";
import type {
  Cdp,
  InteractionResult,
  Load,
  NotPressed,
  Prefetch,
  Supabase,
  Sync,
  SyncCall,
} from "./result";
import { appendFindings } from "./run";
import { COUNTER_URL } from "./run-env";
import type { SessionState } from "./session";
import type { CounterRecord, CounterState } from "./supabase-counter";

/**
 * One load of a screen, measured (docs/measure.md, the plan's 2.1): a fresh
 * browser context from the viewer's session, the requests that leave
 * loopback refused, `/chat-sync` and link prefetches held until the load is
 * over and then aborted, never sent, then what the server sent, what
 * Supabase was asked through the counter (the render's calls, and apart
 * those of the server actions the screen sends once it is up), what the page
 * drew and when it was ready. The pure parts are exported for the unit
 * tests.
 *
 * Part 2a adds what the browser says of the load as a person feels it (LCP,
 * the layout's shifts, the long tasks in the 5 s after ready, CDP's
 * Performance.getMetrics), the cheaper phone at 6×, and the screen's one
 * interaction once the load is measured: pressed, timed with Event Timing
 * and until its result shows, its Supabase calls and, when it goes to
 * another screen, the navigation's RSC.
 */

// ---------------------------------------------------------------- numbers

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/** The nearest-rank 90th percentile. */
export function p90(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.9 * sorted.length) - 1] ?? 0;
}

// ---------------------------------------------------------- Supabase calls

/** What a request asked for: a table, a function, the auth server, Storage. */
export function kindOf(path: string): {
  kind: "table" | "rpc" | "auth" | "storage" | "other";
  name: string;
} {
  const rpc = /^\/rest\/v1\/rpc\/([^/?]+)/.exec(path);
  if (rpc?.[1]) return { kind: "rpc", name: `rpc:${rpc[1]}` };
  const table = /^\/rest\/v1\/([^/?]+)/.exec(path);
  if (table?.[1]) return { kind: "table", name: `table:${table[1]}` };
  const auth = /^\/auth\/v1\/([^?]*)/.exec(path);
  if (auth) return { kind: "auth", name: `auth:${auth[1] ?? ""}` };
  if (path.startsWith("/storage/v1/")) {
    return { kind: "storage", name: "storage" };
  }
  return { kind: "other", name: path };
}

/** Rows a PostgREST answer held, from its Content-Range (`0-999/1234`, `*\/0`). */
export function rowsOf(contentRange: string | null): number {
  if (!contentRange) return 0;
  const range = /^(\d+)-(\d+)\//.exec(contentRange.trim());
  if (!range) return 0;
  return Number(range[2]) - Number(range[1]) + 1;
}

/** A session refresh (`grant_type=refresh_token`): never inside a measured load. */
export function isRefresh(record: Pick<CounterRecord, "path" | "query">) {
  return (
    record.path === "/auth/v1/token" &&
    new URLSearchParams(record.query).get("grant_type") === "refresh_token"
  );
}

/**
 * Serial waves: the longest chain of requests in which each starts after
 * the one before it ended. Each wave is at least one hosted round trip.
 */
export function serialWaves(
  calls: readonly { start: number; end: number }[],
): number {
  return longestChain(calls).length;
}

/**
 * The calls of the longest chain in which each starts after the one before
 * it ended (`serialWaves` is its length), first to last: which reads wait
 * on which (F6). Of two links that make it as long, the one that ended
 * last before the next began, and of two chains as long, the one that
 * ended last, so it reads as the load's own last stretch.
 */
export function longestChain<T extends { start: number; end: number }>(
  calls: readonly T[],
): T[] {
  const sorted = [...calls].sort((a, b) => a.end - b.end);
  const length: number[] = [];
  const before: number[] = [];
  let last = -1;
  for (let i = 0; i < sorted.length; i += 1) {
    const call = sorted[i];
    if (!call) continue;
    let best = 0;
    let from = -1;
    for (let j = 0; j < i; j += 1) {
      const earlier = sorted[j];
      if (!earlier || earlier.end > call.start) continue;
      const got = length[j] ?? 0;
      // Sorted by end: a later j that makes it as long ended later.
      if (got >= best) {
        best = got;
        from = j;
      }
    }
    length[i] = best + 1;
    before[i] = from;
    if (last < 0 || (length[i] ?? 0) >= (length[last] ?? 0)) last = i;
  }
  const chain: T[] = [];
  for (let at = last; at >= 0; at = before[at] ?? -1) {
    const call = sorted[at];
    if (call) chain.unshift(call);
  }
  return chain;
}

/** A link of the longest chain: what it asked, its time, and the wait since the link before it ended. */
export type ChainLink = { name: string; ms: number; gap: number };

/** The longest chain by name (`longestChain`), each link with its time and the gap before it. */
export function chainOf(records: readonly CounterRecord[]): ChainLink[] {
  let end: number | null = null;
  return longestChain(records).map((record) => {
    const link = {
      name: kindOf(record.path).name,
      ms: record.ms,
      gap: end === null ? 0 : record.start - end,
    };
    end = record.end;
    return link;
  });
}

/**
 * A load's calls split at the first server action the page sent once it
 * was up (NoteView's note on /clock/pay, from its useEffect): the render's,
 * every call that started before it left, and the calls after. The render's
 * calls all start before the document is done, so before any effect runs;
 * the action's start once it reached the server.
 */
export function splitAtAction<T extends { start: number }>(
  records: readonly T[],
  actionAt: number | null,
): { render: T[]; afterMount: T[] } {
  if (actionAt === null) return { render: [...records], afterMount: [] };
  return {
    render: records.filter((record) => record.start < actionAt),
    afterMount: records.filter((record) => record.start >= actionAt),
  };
}

/**
 * The most rows PostgREST answers one request with: `max_rows` in
 * supabase/config.toml, and hosted Supabase's default (packages/db/pages.ts,
 * `PAGE_ROWS`, which measure/ may not import). Past it a read is cut short
 * without an error.
 */
export const MAX_ROWS = 1000;

/** A Content-Range as PostgREST writes it: `0-999/*`, `1000-1999/2600`; null for none or `*\/0`. */
export function rangeOf(
  contentRange: string | null,
): { first: number; last: number; total: number | null } | null {
  const range = /^(\d+)-(\d+)\/(\d+|\*)$/.exec(contentRange?.trim() ?? "");
  if (!range) return null;
  return {
    first: Number(range[1]),
    last: Number(range[2]),
    total: range[3] === "*" ? null : Number(range[3]),
  };
}

/**
 * A keyset page's filters, as packages/db's `afterEntryFilters` writes them
 * (the measuring plan's fix F4): `or=(clock_in.gt.<t>,id.gt.<id>)` and
 * `clock_in=gte.<t>`, the page after the row `<t>`, `<id>`.
 */
const KEYSET = /^\(([a-z_]+)\.gt\.([^,()]+),([a-z_]+)\.gt\.([^,()]+)\)$/;

/**
 * A read's page, as the next one is asked for: its method, path and query
 * but `offset` and `limit`, and but a keyset page's filters (`after`: the
 * page starts after a row, so its next is the same read after another).
 */
function pageKey(record: Pick<CounterRecord, "method" | "path" | "query">) {
  const query = new URLSearchParams(record.query);
  const offset = Number(query.get("offset") ?? 0);
  query.delete("offset");
  query.delete("limit");
  let kept = query;
  let after = false;
  const keyset = query
    .getAll("or")
    .map((value) => KEYSET.exec(value))
    .find((match) => match !== null);
  if (keyset) {
    const [or, column, value] = keyset;
    const without = new URLSearchParams();
    let droppedOr = false;
    let droppedFrom = false;
    for (const [key, one] of query) {
      if (!droppedOr && key === "or" && one === or) {
        droppedOr = true;
      } else if (!droppedFrom && key === column && one === `gte.${value}`) {
        droppedFrom = true;
      } else {
        without.append(key, one);
      }
    }
    if (droppedOr && droppedFrom) {
      kept = without;
      after = true;
    }
  }
  kept.sort();
  return { key: `${record.method} ${record.path}?${kept}`, offset, after };
}

/** A silent cut: what was asked, and the range it answered. */
export type Cut = { name: string; range: string };

/**
 * The silent cuts among a load's calls (the plan's 2.1, a hard failure): an
 * answer of a whole page (`max_rows` rows, 0-999 or any later 1,000) with
 * no request for the page after it, unless its Content-Range says nothing
 * was left. The page after is the same read at the next `offset`, or, for
 * a read by keyset (each page `0-999` again), the same read after a row,
 * asked once the page was: each whole page takes one such ask of its own, in
 * time order. A function that returns a table is cut the same way, so rpcs
 * count too; one that returns one value (`week_shifts`, `admin_business`:
 * one jsonb) answers one row, and is reported by its bytes instead
 * (`wholeJsonOf`). Read from the counter's query and Content-Range alone:
 * never a body.
 */
export function silentCuts(
  records: readonly CounterRecord[],
  pageRows = MAX_ROWS,
): Cut[] {
  const asked = new Map<string, Set<number>>();
  const afterAsks = new Map<string, { id: number; start: number }[]>();
  for (const record of records) {
    const { key, offset, after } = pageKey(record);
    const offsets = asked.get(key) ?? new Set<number>();
    offsets.add(offset);
    asked.set(key, offsets);
    if (after) {
      const list = afterAsks.get(key) ?? [];
      list.push({ id: record.id, start: record.start });
      afterAsks.set(key, list);
    }
  }
  const used = new Map<string, Set<number>>();
  const cuts: Cut[] = [];
  const whole = records
    .filter((record) => {
      const range = rangeOf(record.contentRange);
      if (!range || range.last - range.first + 1 < pageRows) return false;
      return range.total === null || range.last + 1 < range.total;
    })
    .sort((a, b) => a.start - b.start || a.id - b.id);
  for (const record of whole) {
    const range = rangeOf(record.contentRange);
    if (!range) continue;
    const { key } = pageKey(record);
    if (asked.get(key)?.has(range.last + 1)) continue;
    // By keyset: the first ask after a row, not yet another page's, asked
    // after this page was (by its start, then the counter's order).
    const taken = used.get(key) ?? new Set<number>();
    const next = (afterAsks.get(key) ?? []).findIndex(
      (ask, index) =>
        !taken.has(index) &&
        (ask.start > record.start ||
          (ask.start === record.start && ask.id > record.id)),
    );
    if (next >= 0 && range.first === 0) {
      taken.add(next);
      used.set(key, taken);
      continue;
    }
    cuts.push({
      name: kindOf(record.path).name,
      range: record.contentRange ?? "",
    });
  }
  return cuts;
}

/**
 * The functions that answer one jsonb whatever their size, which `max_rows`
 * never cuts (20261115000100_week_in_place.sql, week_shifts;
 * 20261128000200_invite_links_pending.sql, admin_business): their bytes.
 */
export const WHOLE_JSON = ["rpc:week_shifts", "rpc:admin_business"] as const;

/** The bytes each of `WHOLE_JSON` answered in a load, those it asked. */
export function wholeJsonOf(
  records: readonly CounterRecord[],
): Record<string, number> {
  const bytes: Record<string, number> = {};
  for (const record of records) {
    const { name } = kindOf(record.path);
    if ((WHOLE_JSON as readonly string[]).includes(name)) {
      bytes[name] = (bytes[name] ?? 0) + record.responseBytes;
    }
  }
  return bytes;
}

/**
 * The counter's records of one load, summed up: the render's numbers, the
 * calls after it was up counted apart, and a refresh, a 5xx or a silent cut
 * in either.
 */
export function supabaseOf(
  records: readonly CounterRecord[],
  afterMount: readonly CounterRecord[] = [],
): Supabase {
  const byKind: Record<string, number> = {};
  const rowsByKind: Record<string, number> = {};
  for (const record of records) {
    const { name } = kindOf(record.path);
    byKind[name] = (byKind[name] ?? 0) + 1;
    const rows = rowsOf(record.contentRange);
    if (rows > 0) rowsByKind[name] = (rowsByKind[name] ?? 0) + rows;
  }
  const all = [...records, ...afterMount];
  const auth = (r: CounterRecord) => kindOf(r.path).kind === "auth";
  return {
    count: records.length,
    auth: records.filter(auth).length,
    byKind,
    bySide: {
      server: records.filter((r) => r.side === "server").length,
      browser: records.filter((r) => r.side === "browser").length,
    },
    bytesIn: records.reduce((sum, r) => sum + r.responseBytes, 0),
    bytesOut: records.reduce((sum, r) => sum + r.requestBytes, 0),
    rows: records.reduce((sum, r) => sum + rowsOf(r.contentRange), 0),
    rowsByKind,
    waves: serialWaves(records),
    chain: chainOf(records),
    slowest: [...records]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 5)
      .map((r) => ({ name: kindOf(r.path).name, ms: r.ms, status: r.status })),
    afterMount: afterMount.length,
    refreshes: all.filter(isRefresh).length,
    refreshesServer: all.filter((r) => isRefresh(r) && r.side === "server")
      .length,
    errors: all.filter((r) => r.status >= 500).length,
    cuts: silentCuts(all),
    wholeJson: wholeJsonOf(all),
  };
}

/**
 * Whether a load's session refreshes are hard failures (`refused`, every
 * load's) or what it measures (`due`: the one load made due for refresh,
 * the plan's 2.1, "A shift change").
 */
export type Refreshes = "refused" | "due";

/**
 * The hard failures in a load's calls: a session refresh (but in the load
 * made due for one), an answer of 500 or more, a silent cut.
 */
export function counterFindings(
  supabase: Pick<Supabase, "refreshes" | "errors"> &
    Partial<Pick<Supabase, "cuts">>,
  refreshes: Refreshes = "refused",
): string[] {
  const findings: string[] = [];
  if (supabase.refreshes > 0 && refreshes === "refused") {
    findings.push(
      `${supabase.refreshes} session refresh${supabase.refreshes === 1 ? "" : "es"} inside the load`,
    );
  }
  if (supabase.errors > 0) {
    findings.push(`${supabase.errors} Supabase answers of 500 or more`);
  }
  for (const cut of supabase.cuts ?? []) {
    findings.push(
      `A silent cut: ${cut.name} answered rows ${cut.range} and the page after it was never asked for`,
    );
  }
  return findings;
}

/**
 * Whether a load's requests waited at the counter what its kind takes (a
 * hosted pass's round trip, `ROUND_TRIP_MS`, or nothing): a hard failure
 * when the load asked another (a hosted pass sent at 0 ms would give a
 * hosted estimate as fine as the local time) or any request waited
 * another (a delay left on from the load before, or one the counter never
 * took), since then its numbers are not of the kind they say.
 */
export function delayFinding(
  kind: Load["kind"],
  asked: number,
  records: readonly Pick<CounterRecord, "delay">[],
): string | null {
  const wanted =
    kind === "hosted15" || kind === "hosted40" ? ROUND_TRIP_MS[kind] : 0;
  if (asked !== wanted) {
    return `A ${kind} load asked the counter for ${asked} ms a request, not its ${wanted} ms`;
  }
  const off = records.filter((record) => record.delay !== wanted).length;
  return off === 0
    ? null
    : `${off} of the load's ${records.length} Supabase requests waited another time at the counter than the ${wanted} ms of a ${kind} load`;
}

// ---------------------------------------------------------------- bytes

const utf8 = (text: string) => Buffer.byteLength(text, "utf8");

/** Brotli as an on-the-fly compressor sends a dynamic page (quality 5). */
export function brotliOf(text: string): number {
  if (text === "") return 0;
  return brotliCompressSync(Buffer.from(text, "utf8"), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 5 },
  }).length;
}

const FLIGHT_SCRIPT =
  /<script\b[^>]*>self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/g;

/**
 * The RSC payload a document carries (`self.__next_f.push([1, "…"])`), its
 * text chunks joined, the bytes of the scripts that carried it and how many
 * there were. A binary chunk (`[3, base64]`) counts by its decoded length.
 */
export function flightOf(html: string): {
  payload: string;
  binary: number;
  scripts: number;
  count: number;
} {
  let payload = "";
  let binary = 0;
  let scripts = 0;
  let count = 0;
  for (const match of html.matchAll(FLIGHT_SCRIPT)) {
    scripts += utf8(match[0]);
    count += 1;
    try {
      const chunk = JSON.parse(match[1] ?? "[]") as unknown[];
      if (chunk[0] === 1 && typeof chunk[1] === "string") payload += chunk[1];
      if (chunk[0] === 3 && typeof chunk[1] === "string") {
        binary += Buffer.from(chunk[1], "base64").length;
      }
    } catch {
      // A script of another shape: its bytes still count as flight.
    }
  }
  return { payload, binary, scripts, count };
}

/** Row tags whose row is its length in bytes, in hex, and a comma: no newline ends it. */
const LENGTH_TAGS = new Set("TAOoUSsLlGgMmV");
/** Of those, the typed arrays: bytes the page holds for later, not rows of its own. */
const TYPED_TAGS = new Set("AOoUSsLlGgMmV");

/** Where `bytes` of UTF-8 starting at `from` end in `text`. */
function afterBytes(text: string, from: number, bytes: number): number {
  let i = from;
  let left = bytes;
  while (left > 0 && i < text.length) {
    const code = text.charCodeAt(i);
    if (code < 0x80) left -= 1;
    else if (code < 0x800) left -= 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // A pair of surrogates: one character of four bytes.
      left -= 4;
      i += 1;
    } else left -= 3;
    i += 1;
  }
  return i;
}

/**
 * A payload's rows apart from the streams it embeds. The flight Next keeps
 * for the next screen (the runtime prefetch, `partialPrefetching`) is a
 * stream of its own, sent as typed-array rows of one id
 * (`26:o<length>,<bytes>`), cut wherever its writer flushed (4,096 bytes),
 * even inside a word, and with the page's own rows between them while the
 * page streams. Each such stream is joined back here, its row headers
 * apart, so a word cut by a header is read whole. A payload that stops
 * reading as rows keeps the rest as it is, in `main`.
 */
export function flightRows(payload: string): {
  main: string;
  streams: string[];
  headers: string;
} {
  let main = "";
  let headers = "";
  const streams = new Map<string, string>();
  let i = 0;
  while (i < payload.length) {
    const colon = payload.indexOf(":", i);
    const id = colon < 0 ? null : payload.slice(i, colon);
    if (id === null || !/^[0-9a-f]*$/.test(id)) {
      main += payload.slice(i);
      break;
    }
    const tag = payload[colon + 1] ?? "";
    const comma = LENGTH_TAGS.has(tag) ? payload.indexOf(",", colon + 2) : -1;
    const hex = comma < 0 ? "" : payload.slice(colon + 2, comma);
    if (/^[0-9a-f]+$/.test(hex)) {
      const end = afterBytes(payload, comma + 1, Number.parseInt(hex, 16));
      if (TYPED_TAGS.has(tag)) {
        headers += payload.slice(i, comma + 1);
        streams.set(
          id,
          (streams.get(id) ?? "") + payload.slice(comma + 1, end),
        );
      } else {
        main += payload.slice(i, end);
      }
      i = end;
    } else {
      const newline = payload.indexOf("\n", colon);
      const end = newline < 0 ? payload.length : newline + 1;
      main += payload.slice(i, end);
      i = end;
    }
  }
  return { main, streams: [...streams.values()], headers };
}

/**
 * Where the browser's words sit in a payload: every object after
 * `"messages":` whose top-level keys are all messages/he.json's (at least
 * one), matched brace for brace (strings and their escapes skipped). A
 * provider's words ride in the page's flight, and a dynamic page's document
 * carries them again in the flight Next keeps for the next screen (the
 * runtime prefetch, `partialPrefetching`); with F8 each area's provider
 * sends only its own part, so a document holds several such objects, none
 * starting with he.json's first key. A chat's `"messages":[…]`, or an
 * object of other keys (`{"id":…}`), never counts.
 */
export function messagesSpans(
  payload: string,
  topKeys: readonly string[],
): { start: number; end: number }[] {
  const known = new Set(topKeys);
  const head = '"messages":{';
  const spans: { start: number; end: number }[] = [];
  let from = 0;
  for (;;) {
    const at = payload.indexOf(head, from);
    if (at < 0) return spans;
    const start = at + '"messages":'.length;
    const end = wordsEnd(payload, start, known);
    if (end === null) {
      from = start;
    } else {
      spans.push({ start, end });
      from = end;
    }
  }
}

/**
 * The end of the object at `start` when it closes and each of its keys at
 * the top is one of `known` (at least one); null otherwise.
 */
function wordsEnd(
  payload: string,
  start: number,
  known: ReadonlySet<string>,
): number | null {
  let depth = 0;
  let inString = false;
  let keyFrom = -1;
  let keys = 0;
  for (let i = start; i < payload.length; i += 1) {
    const char = payload[i];
    if (inString) {
      if (char === "\\") i += 1;
      else if (char === '"') {
        inString = false;
        if (keyFrom >= 0 && payload[i + 1] === ":") {
          let key: unknown = null;
          try {
            key = JSON.parse(payload.slice(keyFrom, i + 1));
          } catch {
            // Not a key at all: a row's end or a header cut into it.
          }
          if (typeof key !== "string" || !known.has(key)) return null;
          keys += 1;
        }
        keyFrom = -1;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      if (depth === 1) keyFrom = i;
    } else if (char === "{" || char === "[") depth += 1;
    else if (char === "}" || char === "]") {
      depth -= 1;
      if (depth === 0) return keys > 0 ? i + 1 : null;
    }
  }
  return null;
}

/**
 * A document split into markup and flight data, the browser's words apart:
 * every span of them summed (how many in `messages.spans`), in the page's
 * rows and in each stream they embed (`flightRows`), their brotli taken over
 * the spans joined, as one stream sends them. The streams' row headers count
 * as data.
 */
export function documentOf(
  html: string,
  topKeys: readonly string[],
): Omit<Load["document"], "sent"> {
  const flight = flightOf(html);
  const rows = flightRows(flight.payload);
  const words: string[] = [];
  let data = rows.headers;
  for (const part of [rows.main, ...rows.streams]) {
    let after = 0;
    for (const { start, end } of messagesSpans(part, topKeys)) {
      words.push(part.slice(start, end));
      data += part.slice(after, start);
      after = end;
    }
    data += part.slice(after);
  }
  const markup = html.replace(FLIGHT_SCRIPT, "");
  return {
    decoded: utf8(html),
    brotli: brotliOf(html),
    flight: {
      decoded: utf8(flight.payload) + flight.binary,
      brotli: brotliOf(flight.payload),
      scripts: flight.count,
    },
    markup: { decoded: utf8(markup), brotli: brotliOf(markup) },
    messages:
      words.length > 0
        ? {
            decoded: words.reduce((sum, part) => sum + utf8(part), 0),
            brotli: brotliOf(words.join("")),
            spans: words.length,
          }
        : null,
    data: { decoded: utf8(data) + flight.binary, brotli: brotliOf(data) },
  };
}

/** messages/he.json's top-level keys: how the browser's words are told from other objects. */
export function messagesTopKeys(): string[] {
  const messages = JSON.parse(
    readFileSync(join(__dirname, "..", "messages", "he.json"), "utf8"),
  ) as Record<string, unknown>;
  const keys = Object.keys(messages);
  if (keys.length === 0) throw new Error("messages/he.json has no key");
  return keys;
}

// ---------------------------------------------------------- in the page

/** A node of a tree as `countTree` reads it: the DOM's Element, or a test's stand-in. */
export type TreeNode = { readonly children: ArrayLike<TreeNode> };

/**
 * Every element under `root`, and how many of them sit in a subtree whose
 * root isn't visible: the other widths' shapes, which every page ships
 * today. Self-contained: it runs in the page as its source.
 */
export function countTree<T extends TreeNode>(
  root: T,
  visible: (node: T) => boolean,
): { nodes: number; hidden: number } {
  let nodes = 0;
  let hidden = 0;
  const stack: { node: T; hiddenAbove: boolean }[] = [
    { node: root, hiddenAbove: false },
  ];
  while (stack.length > 0) {
    const next = stack.pop();
    if (!next) break;
    nodes += 1;
    const isHidden = next.hiddenAbove || !visible(next.node);
    if (isHidden) hidden += 1;
    for (let i = 0; i < next.node.children.length; i += 1) {
      const child = next.node.children[i] as T | undefined;
      if (child) stack.push({ node: child, hiddenAbove: isHidden });
    }
  }
  return { nodes, hidden };
}

/**
 * Elements a page never draws, which no width hides: counted as nodes, never
 * as hidden.
 */
export const NOT_DRAWN = [
  "HEAD",
  "TITLE",
  "META",
  "LINK",
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "NOSCRIPT",
];

/**
 * The page's own count, as a script: `countTree` from its source over the
 * document, a node hidden when `checkVisibility()` says so and it is one a
 * page draws.
 */
export function domScript(): string {
  const tags = JSON.stringify(NOT_DRAWN);
  return `(${countTree.toString()})(document.documentElement, (element) => ${tags}.includes(element.tagName) || element.checkVisibility())`;
}

/** What a screen waits for: its ready element, visible and committed by React. */
export type Ready = {
  /** CSS for the elements; the last visible one is the screen's last row. */
  selector: string;
  /** At least this many visible. */
  min: number;
  /**
   * The server actions the screen sends once it is up, from an effect
   * (/clock/pay's NoteView): each load waits for them to be answered, and
   * counts their calls apart from the render's.
   */
  actions: number;
};

/**
 * Whether React has committed the element: React's own
 * `getNearestMountedFiber(fiber) === fiber` (react-dom-client), on the fiber
 * it keeps on the node (`__reactFiber$…`). React sets that key, and the
 * props', while it renders, in completeWork, before anything is committed;
 * a hydrating subtree keeps `Hydrating` (4096) on its new top fiber, a newly
 * placed one `Placement` (2), until its commit clears them. So a fiber is
 * committed when none of its new ancestors, up to the first that existed
 * before (one with an alternate), holds either, and the chain ends at the
 * HostRoot (tag 3). Unlike asking whether that HostRoot is the root's
 * current one, this still holds after a later commit leaves the node's
 * `.return` chain through the tree before. collect.test.ts checks it
 * against the installed React's function. Self-contained: it runs in the
 * page as its source.
 */
export function fiberMounted(element: object): boolean {
  type Fiber = {
    tag: number;
    flags: number;
    return: Fiber | null;
    alternate: Fiber | null;
  };
  const key = Object.keys(element).find((name) =>
    name.startsWith("__reactFiber$"),
  );
  const fiber = key
    ? ((element as Record<string, unknown>)[key] as Fiber | null | undefined)
    : null;
  if (!fiber) return false;
  let node: Fiber = fiber;
  let nearest: Fiber | null = fiber;
  for (
    let next: Fiber | null = fiber;
    next && !next.alternate;
    next = node.return
  ) {
    node = next;
    // Placement (2) | Hydrating (4096): not in the DOM's tree yet.
    if ((node.flags & 4098) !== 0) nearest = node.return;
  }
  while (node.return) node = node.return;
  return node.tag === 3 && nearest === fiber;
}

/**
 * The init script: records `performance.now()` at the first frame in which
 * the last visible element of `ready.selector` is committed by React
 * (`mounted`, `fiberMounted` in the page), so the streamed reveal and the
 * whole hydration of its part of the page, the other widths' shapes in it
 * too, are in it, as a person can first use it. Looked for once a frame,
 * and again only after a MutationObserver saw nodes arrive, from the last
 * match back, so measuring weighs little on the page it measures; hydration
 * changes no node, so each frame asks the one found whether it is committed
 * yet. Self-contained: `readyScript` sends its source.
 */
export function readyInit(
  ready: Ready,
  mounted: (element: Element) => boolean,
) {
  type Measure = { ready: number | null; count: number };
  const state: Measure = { ready: null, count: 0 };
  (window as unknown as { __measure: Measure }).__measure = state;
  let changed = true;
  let found: Element | null = null;
  const lastShown = (): Element | null => {
    const all = document.querySelectorAll(ready.selector);
    for (let i = all.length - 1; i >= 0; i -= 1) {
      const element = all[i];
      if (element?.checkVisibility()) return element;
    }
    return null;
  };
  const frame = () => {
    if (state.ready !== null) return;
    if (changed || !found?.isConnected) {
      found = lastShown();
      changed = false;
    }
    if (found && mounted(found)) {
      const shown = Array.from(
        document.querySelectorAll(ready.selector),
      ).filter((element) => element.checkVisibility()).length;
      if (shown >= ready.min) {
        state.ready = performance.now();
        state.count = shown;
        return;
      }
    }
    requestAnimationFrame(frame);
  };
  new MutationObserver(() => {
    changed = true;
  }).observe(document, { childList: true, subtree: true });
  requestAnimationFrame(frame);
}

/** The init script as a context takes it: `readyInit` with `fiberMounted`, from their sources. */
export function readyScript(ready: Ready): string {
  return `(${readyInit.toString()})(${JSON.stringify(ready)}, ${fiberMounted.toString()})`;
}

/** A fixed piece of work, timed in the page: runners differ, and a 4× phone of each. */
export function benchmarkScript(): number {
  const started = performance.now();
  let x = 0;
  for (let i = 0; i < 4_000_000; i += 1) {
    x = (x + Math.sqrt(i) * 1.0001) % 1_000_003;
  }
  const ms = performance.now() - started;
  // Keep the loop's result alive, or it may be thrown away.
  return x < 0 ? -1 : ms;
}

// ---------------------------------------------------- what the browser says

/** A layout shift as the page's observer keeps it. */
export type Shift = {
  value: number;
  startTime: number;
  hadRecentInput: boolean;
};

/**
 * Cumulative Layout Shift as web-vitals defines it: the largest session
 * window, shifts less than 1 s apart and at most 5 s long, leaving out
 * those right after an input.
 */
export function clsOf(shifts: readonly Shift[]): number {
  let largest = 0;
  let current = 0;
  let windowStart = Number.NEGATIVE_INFINITY;
  let last = Number.NEGATIVE_INFINITY;
  const sorted = [...shifts].sort((a, b) => a.startTime - b.startTime);
  for (const shift of sorted) {
    if (shift.hadRecentInput) continue;
    if (
      shift.startTime - last > 1_000 ||
      shift.startTime - windowStart > 5_000
    ) {
      current = 0;
      windowStart = shift.startTime;
    }
    current += shift.value;
    last = shift.startTime;
    largest = Math.max(largest, current);
  }
  return Math.round(largest * 1_000) / 1_000;
}

/** A task or an event as the page's observers keep it: when it began and how long it took. */
export type Timed = { startTime: number; duration: number };

/** How much of the long tasks fell inside `ms` from `from` (each cut to the window). */
export function longTasksIn(
  tasks: readonly Timed[],
  from: number,
  ms: number,
): number {
  const end = from + ms;
  let total = 0;
  for (const task of tasks) {
    const start = Math.max(task.startTime, from);
    const stop = Math.min(task.startTime + task.duration, end);
    if (stop > start) total += stop - start;
  }
  return Math.round(total);
}

/**
 * Event Timing's largest duration among the events that began at `since` or
 * after, about INP for one press; null when the browser reported none
 * (`eventsSettled` waited for one), which it does only from 16 ms.
 */
export function eventMsOf(
  events: readonly Timed[],
  since: number,
): number | null {
  let largest: number | null = null;
  for (const event of events) {
    if (event.startTime >= since) {
      largest = Math.max(largest ?? 0, event.duration);
    }
  }
  return largest === null ? null : Math.round(largest);
}

/** How long a press waits for Event Timing to report it, after its result was painted. */
export const EVENTS_WAIT_MS = 1_000;

/**
 * In the page, once a press's result shows: until Event Timing has reported
 * the press, up to `waitMs`. The browser hands an entry to the observer
 * only after the frame that presents the result, in a task after it, so two
 * frames and a task are waited first; then until an entry of the press is
 * there, one that began once it was timed from (`since`) and ran on to its
 * last step's first event (`pressAt`), as no earlier step's does. True when
 * one came. Self-contained: it runs in the page.
 */
export async function eventsSettled(wait: {
  since: number;
  waitMs: number;
}): Promise<boolean> {
  const vitals = (
    window as unknown as {
      __vitals?: {
        pressAt: number | null;
        events: { startTime: number; duration: number }[];
      };
    }
  ).__vitals;
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      });
    });
  });
  if (!vitals) return false;
  const came = () => {
    const from = vitals.pressAt ?? wait.since;
    return vitals.events.some(
      (event) =>
        event.startTime >= wait.since &&
        event.startTime + event.duration >= from,
    );
  };
  const until = performance.now() + wait.waitMs;
  while (!came() && performance.now() < until) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 20);
    });
  }
  return came();
}

/**
 * The note a press leaves when `eventsSettled` found no entry of it (under
 * 16 ms, most likely) or its wait failed in the page: no INP, and why.
 * Null when Event Timing reported it.
 */
export function eventsNote(reported: boolean | Error): string | null {
  if (reported === true) return null;
  return reported === false
    ? `Event Timing reported no entry of the press within ${EVENTS_WAIT_MS / 1000} s of its result, so it has no INP`
    : `The wait for Event Timing failed, so the press has no INP: ${reported.message.split("\n")[0] ?? ""}`;
}

/** CDP's metrics, as `Performance.getMetrics` answers them, in the result's units. */
export function cdpMetricsOf(
  metrics: readonly { name: string; value: number }[],
): Cdp {
  const of = (name: string) =>
    metrics.find((metric) => metric.name === name)?.value ?? 0;
  return {
    nodes: Math.round(of("Nodes")),
    heapBytes: Math.round(of("JSHeapUsedSize")),
    scriptMs: Math.round(of("ScriptDuration") * 1_000),
    layoutMs: Math.round(of("LayoutDuration") * 1_000),
    styleMs: Math.round(of("RecalcStyleDuration") * 1_000),
  };
}

/** The window after ready whose long tasks are counted (the plan's 2.1). */
export const LONG_TASK_WINDOW_MS = 5_000;

/**
 * The second init script: observers for LCP, layout shifts, long tasks and
 * Event Timing (each event of an interaction from 16 ms), and when a press
 * began, all kept on `window.__vitals`. Each observer in a try, so a
 * browser without one still loads. Self-contained: `vitalsScript` sends
 * its source.
 */
export function vitalsInit() {
  type Entry = PerformanceEntry & {
    value?: number;
    hadRecentInput?: boolean;
    interactionId?: number;
  };
  const state = {
    lcp: null as number | null,
    shifts: [] as {
      value: number;
      startTime: number;
      hadRecentInput: boolean;
    }[],
    longTasks: [] as { startTime: number; duration: number }[],
    events: [] as { startTime: number; duration: number }[],
    pressAt: null as number | null,
    shownAt: null as number | null,
    /** How many times `shownNow` was asked since the press began. */
    polls: 0,
  };
  (window as unknown as { __vitals: typeof state }).__vitals = state;
  const observe = (
    type: string,
    keep: (entry: Entry) => void,
    extra: Record<string, unknown> = {},
  ) => {
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) keep(entry as Entry);
      }).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
      // This browser has no such entries: the number stays empty.
    }
  };
  observe("largest-contentful-paint", (entry) => {
    state.lcp = entry.startTime;
  });
  observe("layout-shift", (entry) => {
    state.shifts.push({
      value: entry.value ?? 0,
      startTime: entry.startTime,
      hadRecentInput: entry.hadRecentInput ?? false,
    });
  });
  observe("longtask", (entry) => {
    state.longTasks.push({
      startTime: entry.startTime,
      duration: entry.duration,
    });
  });
  observe(
    "event",
    (entry) => {
      if (entry.interactionId) {
        state.events.push({
          startTime: entry.startTime,
          duration: entry.duration,
        });
      }
    },
    { durationThreshold: 16 },
  );
  for (const type of ["pointerdown", "keydown", "click"]) {
    addEventListener(
      type,
      () => {
        if (state.pressAt === null) state.pressAt = performance.now();
      },
      true,
    );
  }
}

/** The second init script as a context takes it. */
export function vitalsScript(): string {
  return `(${vitalsInit.toString()})()`;
}

/**
 * What shows once an interaction is done: the last visible match of
 * `selector`, committed by React (`fiberMounted`), and as many more as
 * these say.
 */
export type Shown = {
  selector: string;
  /** At least this many visible. */
  min?: number;
  /** More visible than before the press (older messages, say). */
  more?: boolean;
  /** The page's path and query start with this: a press that went to another screen. */
  at?: string;
  /** The last visible match's text holds this. */
  text?: string;
  /** The last visible match's text is no longer what it was before the press. */
  changed?: boolean;
};

/** What `shownNow` compares with: the matches visible before the press. */
export type ShownBefore = { count: number; text: string };

/**
 * In the page, once a frame: whether what the interaction shows is there,
 * and if so the frame's time on `window.__vitals.shownAt`. Playwright asks
 * once at once, between frames, then once a frame (`polling: "raf"`): its
 * first answer is never taken, so the time kept is always a frame's, the
 * one that paints what was committed by then, and never earlier than any
 * paint. Self-contained: `shownScript` sends its source with
 * `fiberMounted`'s.
 */
export function shownNow(
  spec: Shown,
  before: ShownBefore,
  mounted: (element: Element) => boolean,
): boolean {
  const vitals = (
    window as unknown as {
      __vitals?: { shownAt: number | null; polls?: number };
    }
  ).__vitals;
  if (vitals) {
    vitals.polls = (vitals.polls ?? 0) + 1;
    if (vitals.polls === 1) return false;
  }
  const here = location.pathname + location.search;
  if (spec.at !== undefined && !here.startsWith(spec.at)) return false;
  const all = Array.from(document.querySelectorAll(spec.selector)).filter(
    (element) => element.checkVisibility(),
  );
  const last = all[all.length - 1];
  if (!last || !mounted(last)) return false;
  if (all.length < (spec.min ?? 1)) return false;
  if (spec.more && all.length <= before.count) return false;
  const text = (last.textContent ?? "").replace(/\s+/g, " ").trim();
  if (spec.text !== undefined && !text.includes(spec.text)) return false;
  if (spec.changed && text === before.text) return false;
  if (vitals) vitals.shownAt = performance.now();
  return true;
}

/** In the page: the matches visible now, and the last one's text. Self-contained. */
export function shownBefore(selector: string): ShownBefore {
  const all = Array.from(document.querySelectorAll(selector)).filter(
    (element) => element.checkVisibility(),
  );
  const last = all[all.length - 1];
  return {
    count: all.length,
    text: (last?.textContent ?? "").replace(/\s+/g, " ").trim(),
  };
}

/** `shownNow` as an expression `waitForFunction` asks once a frame. */
export function shownScript(spec: Shown, before: ShownBefore): string {
  return `(${shownNow.toString()})(${JSON.stringify(spec)}, ${JSON.stringify(before)}, ${fiberMounted.toString()})`;
}

/**
 * A screen's one interaction (./screens.ts): what to press, and what shows
 * once it is done. `press` throws when what it presses isn't there: the
 * load keeps that as a note, and has no interaction.
 */
export type Interaction = {
  /** A key of words.ts's interactions. */
  name: string;
  press: (page: Page) => Promise<void>;
  shown: Shown;
  /**
   * The server actions what the press opens sends once it is up (the team
   * group's read), each answered before the press is over, as a load waits
   * for its own: none is still writing once the context closes and the
   * sample's write is put back. Every action the press sent is answered
   * before then, however many it expected.
   */
  actions?: number;
  /** Up to this long for the result; 30 s, or 60 s throttled, by default. */
  timeoutMs?: number;
};

/**
 * In a press of two steps (a choice that opens the one pressed, say), its
 * result timed from the second step: the first step's event is forgotten,
 * so Playwright's own time between the two (its checks before it presses
 * again) is not counted as the app's. Event Timing still reads both.
 */
export async function timeFromNextPress(page: Pick<Page, "evaluate">) {
  await page.evaluate(() => {
    const state = (
      window as unknown as { __vitals?: { pressAt: number | null } }
    ).__vitals;
    if (state) state.pressAt = null;
  });
}

const NOT_PRESSED: Record<NotPressed["stage"], string> = {
  press: "could not be pressed",
  shown: "showed no result",
};

/** The note a press that was not measured leaves on its load, which `notPressedIn` reads back. */
export function notPressedNote(
  name: string,
  stage: NotPressed["stage"],
  why: string,
): string {
  return `The interaction ${name} ${NOT_PRESSED[stage]}, so it was not measured: ${why}`;
}

/** Why a press was not measured, from a load's notes; null when no note says so. */
export function notPressedIn(
  notes: readonly string[],
  name: string,
): NotPressed | null {
  for (const stage of ["press", "shown"] as const) {
    const head = notPressedNote(name, stage, "");
    const note = notes.find((one) => one.startsWith(head));
    if (note !== undefined) {
      return { interaction: name, stage, why: note.slice(head.length) };
    }
  }
  return null;
}

/**
 * A screen's press at one width, from its samples: measured when any
 * sample measured it; otherwise not, with why from the first sample that
 * says (a sample with no note says nothing more than that it wasn't).
 */
export function pressOf(
  samples: readonly Pick<Load, "interaction" | "notes">[],
  name: string | null,
): { interaction: string | null; notPressed: NotPressed | null } {
  if (name === null) return { interaction: null, notPressed: null };
  if (samples.some((one) => one.interaction !== null)) {
    return { interaction: name, notPressed: null };
  }
  const why = samples
    .map((one) => notPressedIn(one.notes, name))
    .find((one) => one !== null);
  return {
    interaction: null,
    notPressed: why ?? { interaction: name, stage: "press", why: "" },
  };
}

/** A navigation's RSC answer: Next's `rsc: 1` request, not a prefetch. */
export function isNavigationRsc(headers: Readonly<Record<string, string>>) {
  return (
    headers.rsc === "1" &&
    headers["next-router-prefetch"] === undefined &&
    headers["next-router-segment-prefetch"] === undefined
  );
}

// ------------------------------------------------------------ the counter

/** `/__counter/state`'s answer, read from another process: checked, not taken. */
export const CounterStateAnswer = z.object({
  lastId: z.number(),
  inFlight: z.number(),
  lastEnd: z.number(),
  delay: z.number(),
}) satisfies z.ZodType<CounterState>;

/** One record of `/__counter/records`, as ./supabase-counter.ts writes it. */
export const CounterRecordAnswer = z.object({
  id: z.number(),
  run: z.string(),
  method: z.string(),
  path: z.string(),
  query: z.string(),
  status: z.number(),
  start: z.number(),
  end: z.number(),
  ms: z.number(),
  requestBytes: z.number(),
  responseBytes: z.number(),
  contentRange: z.string().nullable(),
  side: z.enum(["server", "browser"]),
  delay: z.number(),
  answered: z.boolean(),
}) satisfies z.ZodType<CounterRecord>;

export const CounterRecordsAnswer = z.array(CounterRecordAnswer);

async function askCounter(path: string): Promise<unknown> {
  const res = await fetch(`${COUNTER_URL}${path}`);
  if (!res.ok) {
    throw new Error(`The counter answered ${res.status} for ${path}`);
  }
  return await res.json();
}

export async function counterState(): Promise<CounterState> {
  return CounterStateAnswer.parse(await askCounter("/__counter/state"));
}

export async function counterRecords(after: number): Promise<CounterRecord[]> {
  return CounterRecordsAnswer.parse(
    await askCounter(`/__counter/records?after=${after}`),
  );
}

/**
 * Has the counter wait `ms` before it forwards each request from now on
 * (the hosted passes, the plan's 2.1), and answers what it waits now.
 */
export async function counterDelay(ms: number): Promise<CounterState> {
  return CounterStateAnswer.parse(
    await askCounter(`/__counter/delay?ms=${Math.round(ms)}`),
  );
}

/**
 * The counter's findings of a load that failed midway: its calls since it
 * began, as a load that ended reads them in its window, its refreshes as
 * the load takes them (`due`: what it measures, never a finding). A
 * counter that can't be read is a finding too, since then the load can't
 * be called clean.
 */
export async function findingsSince(
  after: number,
  since: number,
  refreshes: Refreshes = "refused",
): Promise<string[]> {
  try {
    const records = (await counterRecords(after)).filter(
      (record) => record.start >= since,
    );
    return counterFindings(supabaseOf(records), refreshes);
  } catch (error) {
    return [
      `The counter could not be read after the load failed: ${(error as Error).message}`,
    ];
  }
}

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Until no request is in flight and none ended for `quietMs`; false past `maxMs`. */
export async function quiet(quietMs = 500, maxMs = 15_000): Promise<boolean> {
  const until = Date.now() + maxMs;
  while (Date.now() < until) {
    const state = await counterState();
    if (state.inFlight === 0 && Date.now() - state.lastEnd >= quietMs) {
      return true;
    }
    await pause(100);
  }
  return false;
}

/**
 * Whether an answer the page heard means its load failed: its document, or
 * a navigation's RSC (the router's refresh), answered 500 or more. Any other
 * 5xx is a finding (`hear`), not the load's end.
 */
export function failsTheLoad(
  status: number,
  resourceType: string,
  headers: Readonly<Record<string, string>>,
): boolean {
  return (
    status >= 500 && (resourceType === "document" || isNavigationRsc(headers))
  );
}

/** How often a load waiting to be ready asks whether it already failed. */
export const FAILED_POLL_MS = 1_000;

/**
 * While a load waits to be ready: the first hard failure that means it
 * never will be, in words. Its document or a navigation's RSC answered 500
 * or more (`heard`, by `failsTheLoad`), or Supabase did, on the counter,
 * since the load began (`since`; the records asked for after `after`, each
 * time from the last one seen). Asked every `FAILED_POLL_MS`, the first time
 * after one, so a load ready by then never asks; null once `waiting()` is
 * false. A page or console error alone ends nothing: React's #419 recovers
 * by rendering on the client. A counter that can't be read is asked again,
 * and the ready wait's own timeout still ends the load.
 */
export async function failedBeforeReady(watch: {
  heard: () => string | null;
  records: (after: number) => Promise<readonly CounterRecord[]>;
  after: number;
  since: number;
  waiting: () => boolean;
}): Promise<string | null> {
  let after = watch.after;
  await pause(FAILED_POLL_MS);
  while (watch.waiting()) {
    const heard = watch.heard();
    if (heard !== null) return heard;
    const records = await watch.records(after).catch(() => []);
    for (const record of records) {
      after = Math.max(after, record.id);
      if (record.start >= watch.since && record.status >= 500) {
        return `Supabase answered ${record.status} to ${kindOf(record.path).name}`;
      }
    }
    await pause(FAILED_POLL_MS);
  }
  return null;
}

/**
 * What a load that was never ready had heard by then, for its error: its
 * findings with the counter's since it began, each once, and the Supabase
 * calls still unanswered (null when the counter couldn't say), so a load
 * that failed reads apart from one that was only slow.
 */
export function heardBeforeReady(
  findings: readonly string[],
  unanswered: number | null,
): string {
  const heard = [...new Set(findings)];
  const calls =
    unanswered === null
      ? "the counter could not say which Supabase calls were unanswered"
      : `${unanswered} Supabase call${unanswered === 1 ? "" : "s"} unanswered`;
  return `${heard.length === 0 ? "nothing heard" : `heard: ${heard.join("; ")}`}; ${calls}`;
}

// ------------------------------------------------------------- one load

/**
 * How long a load may take before it counts as never ready: a guard against
 * a ready element that never comes, not a band (a load past its band is a
 * number on the page). Above the slowest loads that became ready at 300:
 * last month's pay at about 51 s on the tablet and the desktop, this
 * month's at about 68 s on the throttled phone (run 46235220229), the
 * accountant's Today at about 86 s on the desktop (run 46241127751). This
 * month's pay was never ready unthrottled: not in the 60 s of the first
 * run, and in the second it failed with Supabase answers of 500 or more at
 * every width, as last month's did on the tablet and the desktop and the
 * accountant's Today on the phone and the tablet. A load that fails that
 * way ends as it fails (`failedBeforeReady`), not at this timeout.
 */
export const READY_TIMEOUT_MS = { warm: 120_000, throttled: 180_000 } as const;

/**
 * The phone at 4× CPU and slow 4G as Chrome DevTools' "Slow 4G" applies it:
 * CDP's `latency` is a delay on each request, not a round trip, so the
 * 150 ms round trip is 150 × 3.75 = 562.5 ms a request, and 1.6 Mbps down
 * and 750 kbps up are at 0.9 of themselves. Bytes a second. Lighthouse's
 * DevTools throttling is close but not the same: it counts kbps in 1024s,
 * about 5% faster down and 2.4% up, at the same latency.
 */
export const PHONE_THROTTLE = {
  cpu: 4,
  latency: 150 * 3.75,
  download: (1_600_000 * 0.9) / 8,
  upload: (750_000 * 0.9) / 8,
} as const;

export type Throttle = {
  cpu: number;
  latency: number;
  download: number;
  upload: number;
};

/**
 * The cheaper phone many workers carry (the plan's 2.1): the same slow 4G
 * at 6× CPU, for Today and /clock.
 */
export const PHONE_THROTTLE_6X: Throttle = { ...PHONE_THROTTLE, cpu: 6 };

/** Requests a load holds until it is over: background sync and link prefetches. */
export function heldKind(
  path: string,
  headers: Readonly<Record<string, string>>,
): "sync" | "prefetch" | null {
  if (/^\/(chat|orders)-sync(\/|$)/.test(path)) return "sync";
  if (
    headers["next-router-prefetch"] !== undefined ||
    headers["next-router-segment-prefetch"] !== undefined
  ) {
    return "prefetch";
  }
  return null;
}

/** A screen a session that ended lands on: the sign-in, the door. */
export function signedOut(pathname: string): boolean {
  return /^\/(sign-in|enter)(\/|$)/.test(pathname);
}

/** May the page reach this URL: this machine, or no network at all. */
export function pageMayReach(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (["data:", "blob:", "about:"].includes(parsed.protocol)) return true;
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}

/** What a load holds while `holding()` says so, and how many of each. */
export type Hold = {
  holding: () => boolean;
  held: Route[];
  counts: Record<"sync" | "prefetch", number>;
};

/**
 * The route every context of the run takes (`context.route("**\/*", …)`): a
 * request off this machine refused and kept as a finding; with a `hold`,
 * background sync and link prefetches held while it is holding; anything
 * else sent on. Routes see no WebSocket (`routeWebSocket` would) and no
 * connection Chromium opens for a `<link rel=preconnect>`: the app opens no
 * socket (it has no Supabase in the browser), and its one preconnect is the
 * CAPTCHA's, on the sign-in screens, which no load opens.
 */
export function routeFor(
  findings: string[],
  hold?: Hold,
): (route: Route) => Promise<void> {
  return async (route) => {
    const request = route.request();
    if (!pageMayReach(request.url())) {
      findings.push(`The page asked for ${request.url()}, off this machine`);
      await route.abort("blockedbyclient");
      return;
    }
    const kind = hold?.holding()
      ? heldKind(new URL(request.url()).pathname, request.headers())
      : null;
    if (kind && hold) {
      hold.counts[kind] += 1;
      hold.held.push(route);
      return;
    }
    await route.continue();
  };
}

/**
 * Hears a page as every load is heard: a page error, a console error and an
 * answer of 500 or more, each a finding while `listening()` says so.
 */
export function hear(
  page: Page,
  findings: string[],
  listening: () => boolean = () => true,
): void {
  page.on("pageerror", (error) => {
    if (listening()) findings.push(`Page error: ${error.message}`);
  });
  page.on("console", (message) => {
    if (listening() && message.type() === "error") {
      findings.push(`Console error: ${message.text()}`);
    }
  });
  page.on("response", (response) => {
    if (listening() && response.status() >= 500) {
      findings.push(
        `${response.status()} from ${new URL(response.url()).pathname}`,
      );
    }
  });
}

/** The fields of a project's `use` a context takes. */
export type Device = Pick<
  BrowserContextOptions,
  | "viewport"
  | "userAgent"
  | "deviceScaleFactor"
  | "isMobile"
  | "hasTouch"
  | "baseURL"
>;

/** Where a load's hard failures go: the run's findings, under the test that measured it. */
export type FindingsTo = { run: string; where: string };

/** A load's findings as the findings file keeps them, each saying which load. */
export function findingLines(
  load: { path: string; kind: Load["kind"]; sample: number },
  findings: readonly string[],
): string[] {
  return findings.map(
    (finding) => `${load.path}, ${load.kind} #${load.sample}: ${finding}`,
  );
}

/** A context of the viewer's session, as every page of the run opens. */
function contextFor(browser: Browser, device: Device, state: SessionState) {
  return browser.newContext({
    ...device,
    storageState: state,
    locale: "he-IL",
    timezoneId: "Asia/Jerusalem",
    // Every request through the routes, none answered by a worker.
    serviceWorkers: "block",
  });
}

/**
 * A page that isn't measured (the station's lock), refused and heard as a
 * load is (`routeFor`, `hear`): what it finds goes into `findings`, and is
 * appended to the run's findings when its context closes, a failed one's
 * too, so never-send's "loads" check fails on it.
 */
export async function onGuardedPage<T>(
  browser: Browser,
  options: GuardedOptions,
  use: (page: Page) => Promise<T>,
): Promise<T> {
  const guarded = await openGuardedPage(browser, options);
  try {
    return await use(guarded.page);
  } finally {
    await guarded.close();
  }
}

/** What a guarded page is opened with: its device, its session, and where its findings go. */
export type GuardedOptions = {
  device: Device;
  state: SessionState;
  findings: string[];
  findingsTo: FindingsTo;
};

/**
 * `onGuardedPage`'s page, opened for longer than one call (part 3b's
 * station, which shows its code through all the clock's tests): refused and
 * heard the same way, its findings kept when `close` closes its context,
 * a failed test's too, so never-send's "loads" fails on them.
 */
export async function openGuardedPage(
  browser: Browser,
  options: GuardedOptions,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await contextFor(browser, options.device, options.state);
  const close = async () => {
    try {
      await context.close();
    } finally {
      appendFindings(
        options.findingsTo.run,
        options.findingsTo.where,
        options.findings,
      );
    }
  };
  try {
    await context.route("**/*", routeFor(options.findings));
    const page = await context.newPage();
    hear(page, options.findings);
    return { page, close };
  } catch (error) {
    await close();
    throw error;
  }
}

/**
 * The findings of what is no load and has no page (part 3a's writes sent by
 * SQL): kept as a load's are, under the test that made them, so
 * never-send's "loads" fails on them too.
 */
export function keepFindings(
  to: FindingsTo,
  findings: readonly string[],
): void {
  appendFindings(to.run, to.where, findings);
}

/** A request that is a server action: a POST with Next's `next-action` header. */
export function isServerAction(
  method: string,
  headers: Readonly<Record<string, string>>,
): boolean {
  return method === "POST" && headers["next-action"] !== undefined;
}

/**
 * What `actionsAnswered` asks of a request, as Playwright's `Request` has
 * it: its answer, and the end of that answer's body.
 */
export type ActionRequest = {
  response(): Promise<{ finished(): Promise<Error | null> } | null>;
};

/** An action the page sent, and when it left. */
export type Sent = { at: number; request: ActionRequest };

const TIMED_OUT: unique symbol = Symbol("timed out");

const within = <T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | typeof TIMED_OUT> =>
  Promise.race<T | typeof TIMED_OUT>([
    promise,
    pause(Math.max(0, ms)).then((): typeof TIMED_OUT => TIMED_OUT),
  ]);

/**
 * Until the page sent `expected` server actions and each one sent so far
 * was answered in full, up to `ms`: true when they all were.
 */
export async function actionsAnswered(
  sent: readonly Sent[],
  expected: number,
  ms: number,
): Promise<boolean> {
  const until = Date.now() + ms;
  while (sent.length < expected && Date.now() < until) await pause(50);
  let answered = sent.length >= expected;
  for (const { request } of [...sent]) {
    const response = await within(
      request.response().catch(() => null),
      until - Date.now(),
    );
    if (response === TIMED_OUT || response === null) {
      answered = false;
      continue;
    }
    const failed = await within(
      response.finished().catch((error: Error) => error),
      until - Date.now(),
    );
    if (failed !== null) answered = false;
  }
  return answered;
}

/**
 * Throws unless the run has one worker. A load's counter window is every
 * call that started between its start and its end, whoever sent it, so two
 * loads at once would each count the other's calls; and the widths depend
 * on setup alone, so `pnpm measure --workers 3` would run them side by side.
 */
export function oneLoadAtATime(workers: number): void {
  if (workers !== 1) {
    throw new Error(
      `The measuring run takes one worker, not ${workers}: each load's counter window would hold the other loads' calls`,
    );
  }
}

export type LoadOptions = {
  browser: Browser;
  device: Device;
  state: SessionState;
  path: string;
  ready: Ready;
  kind: Load["kind"];
  sample: number;
  /** messages/he.json's top-level keys (`messagesTopKeys`). */
  topKeys: readonly string[];
  /**
   * Required, so no load's findings can be left out: they are appended as
   * soon as the load ends, a load that failed too, and the last project
   * fails the run on them.
   */
  findingsTo: FindingsTo;
  throttle?: Throttle | null;
  /** Where to save what the screen showed, once ready. */
  screenshot?: string | null;
  /**
   * Something to do on the screen after it is measured and pressed (a
   * write, or a check of what the press showed), outside its numbers; what
   * it finds is the load's. `pressed` says whether its interaction was
   * made and its result shown: false when it had none, or when the press
   * failed (a note, `notPressedNote`), so nothing reads a press's result
   * that never came.
   */
  after?: (page: Page, findings: string[], pressed: boolean) => Promise<void>;
  /** Before the page opens: an init script of the screen's own (the camera's stand-in). */
  prepare?: (page: Page) => Promise<void>;
  /** The screen's one interaction, once the load is measured: in its own numbers. */
  interaction?: Interaction | null;
  timeoutMs?: number;
  /**
   * What the counter adds to every Supabase request during the load (a
   * hosted pass's 15 or 40 ms), taken off again when it ends.
   */
  delayMs?: number;
  /** Whether a session refresh is the load's finding (every load's) or what it measures (`due`). */
  refreshes?: Refreshes;
  /**
   * Once the load is measured, before its press: what the page shows read
   * against the database (./agree.ts), each difference a finding.
   */
  onLoad?: (page: Page, findings: string[]) => Promise<void>;
  /** Let the held link prefetches go once the load is measured, and measure them apart. */
  prefetch?: boolean;
  /** Ask the chat's sync, as the screen polls it and with its version moved, once the load is measured. */
  sync?: boolean;
  /**
   * The database's window of the load (pg_stat_statements, ./statements.ts):
   * `open` once Supabase is quiet, just before the page is asked for;
   * `close` once the load's numbers are taken, before its checks, sync,
   * prefetches and press, so none of them is counted as the load's.
   */
  statements?: { open: () => Promise<void>; close: () => Promise<void> };
};

type Timing = {
  requestStart: number;
  responseStart: number;
  responseEnd: number;
  encodedBodySize: number;
  decodedBodySize: number;
};

type Resource = {
  name: string;
  initiatorType: string;
  transferSize: number;
  decodedBodySize: number;
};

function resourcesOf(entries: readonly Resource[], test: RegExp) {
  const picked = entries.filter((entry) =>
    test.test(new URL(entry.name).pathname),
  );
  return {
    count: picked.length,
    sent: picked.reduce((sum, e) => sum + e.transferSize, 0),
    decoded: picked.reduce((sum, e) => sum + e.decodedBodySize, 0),
  };
}

/** The chat's sync a load held, as the screen asked for it (its version in `v`); null when none was. */
export function heldSyncUrl(
  held: readonly Pick<Route, "request">[],
): string | null {
  for (const route of held) {
    const url = route.request().url();
    if (new URL(url).pathname === "/chat-sync") return url;
  }
  return null;
}

/**
 * Until the counter is quiet, then the calls that started since `since`,
 * summed up: a load's press, and part 3a's writes (./writes.measure.ts).
 */
export async function callsSince(after: number, since: number) {
  return supabaseOf(await recordsSince(after, since));
}

/** The counter's records that started since `since` (epoch ms), once it is quiet: `callsSince`'s, before they are summed. */
export async function recordsSince(
  after: number,
  since: number,
): Promise<CounterRecord[]> {
  await quiet();
  return (await counterRecords(after)).filter(
    (record) => record.start >= since,
  );
}

/** What the harness reads of a sync's answer: the list's version, when it brought the list. */
const SyncVersion = z.object({
  inbox: z.object({ version: z.string() }).optional(),
});

/** The list's version a sync's answer brought (`inbox.version`), or null. */
export function syncVersionOf(body: string): string | null {
  try {
    const answer = SyncVersion.safeParse(JSON.parse(body));
    return answer.success ? (answer.data.inbox?.version ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * A failed request's error as the run may print it: its first line alone,
 * as a new error with no cause. Playwright adds the call's log to an API
 * request's error ("Call log:", every header it sent, the session's cookie
 * among them), and the reporter prints a failure whole into the job's log,
 * which a public repository shows anyone.
 */
export function withoutCallLog(error: unknown, what: string): Error {
  const message = error instanceof Error ? error.message : String(error);
  const first = (message.split("Call log:")[0] ?? "").split("\n")[0] ?? "";
  return new Error(`${what} failed: ${first.trim()}`);
}

/**
 * One `/chat-sync`, sent with the context's session beside the page, never
 * through its routes: as from the page, the same site (the route refuses
 * any other, `sameOriginRequest`). Its time to its answer's end, its bytes
 * and the Supabase calls in its window, and the list's version it brought;
 * a 5xx or a refresh in them is a finding, as in a load, and a counter
 * never quiet before it a note, as before a load. Part 3a sends it too,
 * after a message moved the version (./writes.measure.ts).
 */
export async function syncCall(
  context: BrowserContext,
  url: string,
  notes: string[],
  findings: string[],
): Promise<{ call: SyncCall; version: string | null }> {
  if (!(await quiet())) notes.push("Supabase was never quiet before a sync");
  const start = await counterState();
  const began = Date.now();
  // Its error without Playwright's call log, which holds the cookie it sent.
  const { response, body } = await context.request
    .get(url, {
      headers: { "sec-fetch-site": "same-origin" },
      failOnStatusCode: false,
    })
    .then(async (response) => ({ response, body: await response.body() }))
    .catch((error: unknown) => {
      throw withoutCallLog(error, "/chat-sync");
    });
  const ms = Date.now() - began;
  const calls = await callsSince(start.lastId, began);
  findings.push(...counterFindings(calls));
  if (response.status() >= 500) {
    findings.push(`${response.status()} from /chat-sync`);
  }
  return {
    call: {
      status: response.status(),
      ms,
      bytes: body.length,
      requests: calls.count,
      rows: calls.rows,
      waves: calls.waves,
      cuts: calls.cuts,
    },
    version: response.status() === 200 ? syncVersionOf(body.toString()) : null,
  };
}

/** The chat list's own poll for a version: the URL the screen asks (`chatSyncHref`). */
export const listPollUrl = (version: string) =>
  chatSyncHref({
    version,
    conversation: null,
    after: null,
    held: null,
  });

/**
 * The chat's sync, measured once (the plan's 2.2, screen 4): the poll with
 * its version unchanged (204 unless something moved), and one with no
 * version, which the route reads as the version having moved and answers
 * with the whole list, as after a new message, with nothing written
 * (app/chat-sync/route.ts). The poll is the screen's own when the load held
 * one (`held`); the list first asks 30 s after it opens (`SYNC_LIST_MS`),
 * long after a load is over, so otherwise it is the list's poll for the
 * version the moved answer brought, sent after it (`moved`), as the list
 * asks it next.
 */
export async function measureSync(
  context: BrowserContext,
  pollUrl: string | null,
  notes: string[],
  findings: string[],
): Promise<Sync> {
  if (pollUrl) {
    const poll = await syncCall(context, pollUrl, notes, findings);
    const moved = await syncCall(context, CHAT_SYNC_PATH, notes, findings);
    return { poll: poll.call, pollFrom: "held", moved: moved.call };
  }
  const moved = await syncCall(context, CHAT_SYNC_PATH, notes, findings);
  if (moved.version === null) {
    return { poll: null, pollFrom: null, moved: moved.call };
  }
  const poll = await syncCall(
    context,
    listPollUrl(moved.version),
    notes,
    findings,
  );
  return { poll: poll.call, pollFrom: "moved", moved: moved.call };
}

/** A held route that is a link prefetch, not a sync. */
const isPrefetchRoute = (route: Route) =>
  heldKind(
    new URL(route.request().url()).pathname,
    route.request().headers(),
  ) === "prefetch";

/**
 * The link prefetches a load held, let go once its numbers are taken (the
 * plan's 2.1: "their cost is measured once per screen, apart"): sent on,
 * and any they bring after them, until none is left for a second, up to
 * 30 s; each one's answer to its end, the slowest of them, their decoded
 * bytes, and the Supabase calls the server made meanwhile. Its syncs stay
 * held.
 */
async function measurePrefetches(
  held: Route[],
  notes: string[],
  findings: string[],
): Promise<Prefetch> {
  if (!(await quiet()))
    notes.push("Supabase was never quiet before the prefetches");
  const start = await counterState();
  const began = Date.now();
  const until = began + 30_000;
  let requests = 0;
  let slowestMs = 0;
  let decoded = 0;
  let idleSince: number | null = null;
  while (Date.now() < until) {
    const now = held.filter(isPrefetchRoute);
    if (now.length === 0) {
      idleSince ??= Date.now();
      if (Date.now() - idleSince >= 1_000) break;
      await pause(100);
      continue;
    }
    idleSince = null;
    for (const route of now) held.splice(held.indexOf(route), 1);
    requests += now.length;
    const answers = await Promise.all(
      now.map(async (route) => {
        const sent = Date.now();
        await route.continue().catch(() => {});
        const response = await route
          .request()
          .response()
          .catch(() => null);
        const body = response ? await response.body().catch(() => null) : null;
        if (response && response.status() >= 500) {
          findings.push(
            `${response.status()} from a prefetch of ${new URL(response.url()).pathname}`,
          );
        }
        return { ms: Date.now() - sent, bytes: body?.length ?? 0 };
      }),
    );
    for (const answer of answers) {
      slowestMs = Math.max(slowestMs, answer.ms);
      decoded += answer.bytes;
    }
  }
  if (held.some(isPrefetchRoute)) {
    notes.push("Prefetches were still coming 30 s after they were let go");
  }
  const calls = await callsSince(start.lastId, began);
  findings.push(...counterFindings(calls));
  return {
    requests,
    slowestMs,
    decoded,
    supabase: calls.count,
    rows: calls.rows,
    waves: calls.waves,
    cuts: calls.cuts,
  };
}

export async function measureLoad(options: LoadOptions): Promise<Load> {
  const findings: string[] = [];
  const notes: string[] = [];
  const context = await contextFor(
    options.browser,
    options.device,
    options.state,
  );
  const held: Route[] = [];
  const heldCounts = { sync: 0, prefetch: 0 };
  let holding = true;
  await context.route(
    "**/*",
    routeFor(findings, { holding: () => holding, held, counts: heldCounts }),
  );
  await context.addInitScript(readyScript(options.ready));
  await context.addInitScript(vitalsScript());
  const page = await context.newPage();
  if (options.prepare) await options.prepare(page);
  let listening = true;
  hear(page, findings, () => listening);
  // Its document or a navigation's RSC answered 500 or more while the load
  // waits to be ready: it never will be (`failedBeforeReady`).
  let waitingForReady = false;
  let failedAnswer: string | null = null;
  page.on("response", (response) => {
    if (
      waitingForReady &&
      failedAnswer === null &&
      failsTheLoad(
        response.status(),
        response.request().resourceType(),
        response.request().headers(),
      )
    ) {
      failedAnswer = `${response.status()} from ${new URL(response.url()).pathname}`;
    }
  });
  // The server actions the page sends while the load is on, and when each
  // left: the first splits the render's calls from those after it was up.
  const actions: Sent[] = [];
  page.on("request", (request) => {
    if (holding && isServerAction(request.method(), request.headers())) {
      actions.push({ at: Date.now(), request });
    }
  });
  if (options.throttle) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: options.throttle.cpu,
    });
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: options.throttle.latency,
      downloadThroughput: options.throttle.download,
      uploadThroughput: options.throttle.upload,
    });
  }
  // CDP's own counts of the page, read once the load is over. A failure is
  // a note: the load is measured without them.
  const perf = await context.newCDPSession(page).catch(() => null);
  if (perf) await perf.send("Performance.enable").catch(() => {});

  // Where the load's calls start on the counter, and whether they were
  // counted: a load that fails midway reads them in its `finally`.
  let before: CounterState | null = null;
  let windowStart = 0;
  let counted = false;
  const delayMs = options.delayMs ?? 0;
  try {
    // A hosted pass: every Supabase request of the load waits its round
    // trip at the counter, taken off in the last `finally`.
    if (delayMs > 0) await counterDelay(delayMs);
    if (!(await quiet()))
      notes.push("Supabase was never quiet before the load");
    if (options.statements) await options.statements.open();
    before = await counterState();
    windowStart = Date.now();
    waitingForReady = true;
    const response = await page.goto(options.path, { waitUntil: "commit" });
    if (!response) throw new Error(`No answer for ${options.path}`);
    const timeout =
      options.timeoutMs ??
      (options.throttle ? READY_TIMEOUT_MS.throttled : READY_TIMEOUT_MS.warm);
    // Ready, or why not: its timeout for a load still loading, or at once
    // for one that failed (`failedBeforeReady`).
    const failed = failedBeforeReady({
      heard: () => failedAnswer,
      records: counterRecords,
      after: before.lastId,
      since: windowStart,
      waiting: () => waitingForReady,
    });
    const notReady = await Promise.race([
      page
        .waitForFunction(
          () =>
            (window as unknown as { __measure?: { ready: number | null } })
              .__measure?.ready != null,
          undefined,
          { timeout, polling: 100 },
        )
        .then(
          () => null,
          () => `was not ready in ${timeout / 1000} s`,
        ),
      failed.then((failure): Promise<string> | string =>
        failure === null
          ? new Promise<string>(() => {})
          : `failed before it was ready: ${failure}`,
      ),
    ]).finally(() => {
      waitingForReady = false;
    });
    if (notReady !== null) {
      const url = new URL(page.url());
      const at = url.pathname;
      if (signedOut(at)) {
        // A finding as well as the test's failure: never-send fails on it.
        const finding = `Signed out: ${options.path} ended on ${at}`;
        findings.push(finding);
        throw new Error(finding);
      }
      // With what it heard by then: kept as findings in the last `finally`.
      const heard = [
        ...findings,
        ...(await findingsSince(before.lastId, windowStart, options.refreshes)),
      ];
      const unanswered = await counterState().then(
        (state) => state.inFlight,
        () => null,
      );
      throw new Error(
        `${options.path} ${notReady} (at ${at}${url.search}); ${heardBeforeReady(heard, unanswered)}`,
      );
    }
    await page.waitForLoadState("load", { timeout });
    // The actions the screen sends once it is up, answered before the
    // counter is asked to be quiet: every load counts them the same way.
    if (!(await actionsAnswered(actions, options.ready.actions, 30_000))) {
      notes.push(
        `The screen's server actions once it was up: ${options.ready.actions} expected, ${actions.length} sent, not all answered in 30 s`,
      );
    }
    // The throttled phone waits out the 5 s after ready, whose long tasks
    // are its number (the plan's 2.1); the others are measured as they end.
    const waitedLongTasks =
      options.throttle !== undefined &&
      options.throttle !== null &&
      (await page
        .waitForFunction(
          (ms) => {
            const ready = (
              window as unknown as { __measure?: { ready: number | null } }
            ).__measure?.ready;
            return ready != null && performance.now() >= ready + ms;
          },
          LONG_TASK_WINDOW_MS,
          { polling: 100, timeout: LONG_TASK_WINDOW_MS + 30_000 },
        )
        .then(() => true)
        .catch(() => false));
    if (!(await quiet())) notes.push("Supabase was never quiet after the load");
    const windowEnd = Date.now();
    // Sync and prefetches stay held through the interaction, after the numbers.
    listening = false;

    const pathname = new URL(page.url()).pathname;
    if (signedOut(pathname)) {
      findings.push(`Signed out: the load ended on ${pathname}`);
    }
    const measured = await page.evaluate(() => {
      const nav = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming;
      const state = (
        window as unknown as { __measure: { ready: number | null } }
      ).__measure;
      return {
        ready: state.ready ?? 0,
        timing: {
          requestStart: nav.requestStart,
          responseStart: nav.responseStart,
          responseEnd: nav.responseEnd,
          encodedBodySize: nav.encodedBodySize,
          decodedBodySize: nav.decodedBodySize,
        },
        resources: performance
          .getEntriesByType("resource")
          .map((entry) => entry as PerformanceResourceTiming)
          .map((entry) => ({
            name: entry.name,
            initiatorType: entry.initiatorType,
            transferSize: entry.transferSize,
            decodedBodySize: entry.decodedBodySize,
          })),
      };
    });
    const dom = (await page.evaluate(domScript())) as {
      nodes: number;
      hidden: number;
    };
    const seen = await page.evaluate(() => {
      const state = (
        window as unknown as {
          __vitals?: {
            lcp: number | null;
            shifts: {
              value: number;
              startTime: number;
              hadRecentInput: boolean;
            }[];
            longTasks: { startTime: number; duration: number }[];
          };
        }
      ).__vitals;
      return state
        ? { lcp: state.lcp, shifts: state.shifts, longTasks: state.longTasks }
        : { lcp: null, shifts: [], longTasks: [] };
    });
    const vitals: Load["vitals"] = {
      lcpMs: seen.lcp === null ? null : Math.round(seen.lcp),
      cls: clsOf(seen.shifts),
      longTasksMs: waitedLongTasks
        ? longTasksIn(seen.longTasks, measured.ready, LONG_TASK_WINDOW_MS)
        : null,
    };
    const cdp = perf
      ? await perf
          .send("Performance.getMetrics")
          .then((answer) => cdpMetricsOf(answer.metrics))
          .catch(() => null)
      : null;
    if (perf && cdp === null)
      notes.push("CDP's Performance.getMetrics did not answer");
    const html = (await response.body()).toString("utf8");
    if (options.screenshot) {
      await page.screenshot({
        path: options.screenshot,
        animations: "disabled",
      });
    }
    const records = (await counterRecords(before.lastId)).filter(
      (record) => record.start >= windowStart && record.start <= windowEnd,
    );
    const split = splitAtAction(records, actions[0]?.at ?? null);
    const supabase = supabaseOf(split.render, split.afterMount);
    findings.push(...counterFindings(supabase, options.refreshes));
    const delayed = delayFinding(options.kind, delayMs, records);
    if (delayed !== null) findings.push(delayed);
    counted = true;
    // The database's statements of the load, read before anything after it.
    if (options.statements) await options.statements.close();
    // What the load held, before the press holds more: its own prefetches
    // and syncs are the interaction's, not the load's.
    const heldAtLoad = { ...heldCounts };
    // What the page shows against the database, before the press changes it.
    if (options.onLoad) await options.onLoad(page, findings);
    // The chat's sync with its version unchanged and moved, sent beside the
    // page (never through its routes, which hold it), so the press finds
    // the page as it was.
    const sync = options.sync
      ? await measureSync(context, heldSyncUrl(held), notes, findings)
      : null;
    // The held prefetches let go, and what they cost, apart from the load.
    const prefetch = options.prefetch
      ? await measurePrefetches(held, notes, findings)
      : null;
    let interaction: InteractionResult | null = null;
    if (options.interaction) {
      // Heard as the load was: a page or console error or a 5xx is a finding.
      interaction = await interact(page, options.interaction, {
        held,
        findings,
        notes,
        throttled: Boolean(options.throttle),
        listen: (on) => {
          listening = on;
        },
      });
    }
    holding = false;
    if (options.after) {
      // The write on the screen is heard as the load was: a page or console
      // error or a 5xx during it is a finding too.
      listening = true;
      await options.after(page, findings, interaction !== null);
      listening = false;
    }

    const timing: Timing = measured.timing;
    const resources: Resource[] = measured.resources;
    return {
      sample: options.sample,
      kind: options.kind,
      delayMs,
      url: options.path,
      status: response.status(),
      server: options.throttle
        ? null
        : {
            shellMs: Math.round(timing.responseStart - timing.requestStart),
            endMs: Math.round(timing.responseEnd - timing.requestStart),
          },
      readyMs: Math.round(measured.ready),
      supabase,
      document: {
        // Under the routes Chromium may not say what came over the wire:
        // then gzip at next start's level.
        sent:
          timing.encodedBodySize > 0
            ? timing.encodedBodySize
            : gzipSync(html, { level: 6 }).length,
        ...documentOf(html, options.topKeys),
      },
      js: resourcesOf(resources, /\.m?js$/),
      css: resourcesOf(resources, /\.css$/),
      fonts: resourcesOf(resources, /\.(woff2?|ttf|otf)$/),
      dom,
      vitals,
      cdp,
      interaction,
      held: heldAtLoad,
      prefetch,
      sync,
      findings,
      notes,
    };
  } finally {
    holding = false;
    listening = false;
    waitingForReady = false;
    try {
      for (const route of held) await route.abort().catch(() => {});
      await context.close();
    } finally {
      // A load that failed before its calls were counted: a refresh or a
      // 5xx in them is a finding as it would have been.
      if (before !== null && !counted) {
        const since = await findingsSince(
          before.lastId,
          windowStart,
          options.refreshes,
        );
        findings.push(...since);
      }
      // The hosted pass's round trip off again: left on, every load after
      // it would be slowed, so a counter that won't take it off is a finding.
      if (delayMs > 0) {
        await counterDelay(0).catch((error: Error) => {
          findings.push(
            `The counter's ${delayMs} ms a request could not be taken off: ${error.message}`,
          );
        });
      }
      // Last, so a request refused while the context closes is kept too.
      appendFindings(
        options.findingsTo.run,
        options.findingsTo.where,
        findingLines(options, findings),
      );
    }
  }
}

/**
 * The screen's interaction, once its load is measured: the held prefetches
 * let go first (aborted, so a press never waits on one, as a navigation
 * would on a pending prefetch of its page: the press is timed as if its
 * prefetch hadn't come), then the press, timed from the press's first event
 * to the frame its result shows (`shownNow`) and by Event Timing, once it
 * reported the press (`eventsSettled`), the server actions it sent
 * answered (`Interaction.actions`), and the counter's calls until Supabase
 * is quiet. What can't be pressed, or never shows, is a note and no
 * interaction, never a failure of the load by itself; its calls are read
 * all the same, so a refresh, a 5xx or a silent cut in them is a finding.
 */
async function interact(
  page: Page,
  interaction: Interaction,
  load: {
    held: Route[];
    findings: string[];
    notes: string[];
    throttled: boolean;
    listen: (on: boolean) => void;
  },
): Promise<InteractionResult | null> {
  for (const route of load.held.splice(0)) await route.abort().catch(() => {});
  if (!(await quiet())) {
    load.notes.push("Supabase was never quiet before the interaction");
  }
  const before = (await page.evaluate(
    shownBefore,
    interaction.shown.selector,
  )) as ShownBefore;
  const rsc: Promise<string>[] = [];
  const onResponse = (response: PageResponse) => {
    if (isNavigationRsc(response.request().headers())) {
      rsc.push(
        response
          .body()
          .then((body) => body.toString("utf8"))
          .catch(() => ""),
      );
    }
  };
  // The server actions the press sends (what it opens, once up: the
  // group's read), and when each left.
  const sent: Sent[] = [];
  const onRequest = (request: PageRequest) => {
    if (isServerAction(request.method(), request.headers())) {
      sent.push({ at: Date.now(), request });
    }
  };
  const expected = interaction.actions ?? 0;
  const start = await counterState();
  const startedAt = Date.now();
  const pressFrom = await page.evaluate(() => {
    const state = (
      window as unknown as {
        __vitals?: {
          pressAt: number | null;
          shownAt: number | null;
          polls: number;
        };
      }
    ).__vitals;
    if (state) {
      state.pressAt = null;
      state.shownAt = null;
      state.polls = 0;
    }
    return performance.now();
  });
  page.on("response", onResponse);
  page.on("request", onRequest);
  load.listen(true);
  let stage: NotPressed["stage"] = "press";
  try {
    await interaction.press(page);
    stage = "shown";
    await page.waitForFunction(
      shownScript(interaction.shown, before),
      undefined,
      {
        polling: "raf",
        timeout: interaction.timeoutMs ?? (load.throttled ? 60_000 : 30_000),
      },
    );
    // Event Timing reports the press only after the frame that presents
    // its result: waited for, or its number would be read before it came.
    // A press it never reported, or a wait that failed, has no INP: a note.
    const reported = await page
      .evaluate(eventsSettled, { since: pressFrom, waitMs: EVENTS_WAIT_MS })
      .catch((error: Error) => error);
    const unreported = eventsNote(reported);
    if (unreported !== null) load.notes.push(unreported);
    if (!(await actionsAnswered(sent, expected, 30_000))) {
      load.notes.push(
        `The press's server actions: ${expected} expected, ${sent.length} sent, not all answered in 30 s`,
      );
    }
    if (!(await quiet())) {
      load.notes.push("Supabase was never quiet after the interaction");
    }
  } catch (error) {
    load.notes.push(
      notPressedNote(
        interaction.name,
        stage,
        (error as Error).message.split("\n")[0] ?? "",
      ),
    );
    // What it did send is answered all the same, before the context closes.
    await actionsAnswered(sent, 0, 30_000);
    // And its calls read as a press's are: a refresh, a 5xx or a silent cut
    // in them is a finding, whether or not the press was made.
    load.findings.push(
      ...counterFindings(await callsSince(start.lastId, startedAt)),
    );
    return null;
  } finally {
    load.listen(false);
    page.off("response", onResponse);
    page.off("request", onRequest);
  }
  const endedAt = Date.now();
  const times = await page.evaluate(() => {
    const state = (
      window as unknown as {
        __vitals?: {
          pressAt: number | null;
          shownAt: number | null;
          events: { startTime: number; duration: number }[];
        };
      }
    ).__vitals;
    return {
      pressAt: state?.pressAt ?? null,
      shownAt: state?.shownAt ?? null,
      events: state?.events ?? [],
    };
  });
  const records = (await counterRecords(start.lastId)).filter(
    (record) => record.start >= startedAt && record.start <= endedAt,
  );
  const calls = supabaseOf(records);
  load.findings.push(...counterFindings(calls));
  const bodies = (await Promise.all(rsc)).join("");
  const pressed = times.pressAt ?? pressFrom;
  return {
    name: interaction.name,
    eventMs: eventMsOf(times.events, pressFrom),
    // The page's own clock; by this process's only if the page kept no frame.
    shownMs: Math.round(
      Math.max(
        0,
        times.shownAt !== null ? times.shownAt - pressed : endedAt - startedAt,
      ),
    ),
    requests: calls.count,
    waves: calls.waves,
    cuts: calls.cuts,
    rsc:
      rsc.length > 0
        ? {
            decoded: Buffer.byteLength(bodies, "utf8"),
            brotli: brotliOf(bodies),
          }
        : null,
  };
}

/** The fixed script's median of five, on a blank page of this browser. */
export async function benchmark(
  browser: Browser,
  device: Device,
  cpu: number | null,
): Promise<number> {
  const context = await browser.newContext({ ...device, baseURL: undefined });
  try {
    const page = await context.newPage();
    if (cpu) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpu });
    }
    const times: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      times.push(await page.evaluate(benchmarkScript));
    }
    return Math.round(median(times));
  } finally {
    await context.close();
  }
}
