import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, BrowserContext, Page, Route } from "@playwright/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ActionRequest,
  actionsAnswered,
  brotliOf,
  CounterRecordAnswer,
  CounterRecordsAnswer,
  CounterStateAnswer,
  cdpMetricsOf,
  chainOf,
  clsOf,
  counterFindings,
  countTree,
  delayFinding,
  documentOf,
  domScript,
  EVENTS_WAIT_MS,
  eventMsOf,
  eventsNote,
  eventsSettled,
  FAILED_POLL_MS,
  failedBeforeReady,
  failsTheLoad,
  fiberMounted,
  findingLines,
  findingsSince,
  flightOf,
  flightRows,
  hear,
  heardBeforeReady,
  heldKind,
  heldSyncUrl,
  isNavigationRsc,
  isRefresh,
  isServerAction,
  kindOf,
  LONG_TASK_WINDOW_MS,
  listPollUrl,
  longestChain,
  longTasksIn,
  MAX_ROWS,
  measureSync,
  median,
  messagesSpans,
  messagesTopKeys,
  NOT_DRAWN,
  notPressedIn,
  notPressedNote,
  oneLoadAtATime,
  onGuardedPage,
  PHONE_THROTTLE,
  PHONE_THROTTLE_6X,
  p90,
  pageMayReach,
  pressOf,
  READY_TIMEOUT_MS,
  rangeOf,
  readyScript,
  routeFor,
  rowsOf,
  type Sent,
  serialWaves,
  shownNow,
  shownScript,
  silentCuts,
  splitAtAction,
  supabaseOf,
  syncCall,
  syncVersionOf,
  timeFromNextPress,
  vitalsScript,
  wholeJsonOf,
  withoutCallLog,
} from "./collect";
import { appendFindings } from "./run";
import { throttleOf } from "./screens";
import { type CounterRecord, RECORD_KEYS } from "./supabase-counter";

// The findings file is the run's: a test never writes to measure/out.
vi.mock("./run", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run")>()),
  appendFindings: vi.fn(),
}));

const call = (
  over: Partial<CounterRecord> & Pick<CounterRecord, "path" | "start" | "end">,
): CounterRecord => ({
  id: 1,
  run: "r",
  method: "GET",
  query: "",
  status: 200,
  ms: over.end - over.start,
  requestBytes: 10,
  responseBytes: 100,
  contentRange: null,
  side: "server",
  delay: 0,
  answered: true,
  ...over,
});

describe("numbers", () => {
  it("takes the median and the nearest-rank 90th percentile", () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(p90([])).toBe(0);
    expect(p90([5])).toBe(5);
    expect(p90([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toBe(9);
    expect(p90([10, 1, 2])).toBe(10);
  });
});

describe("Supabase calls", () => {
  it("names what each asked for", () => {
    expect(kindOf("/rest/v1/rpc/week_shifts")).toEqual({
      kind: "rpc",
      name: "rpc:week_shifts",
    });
    expect(kindOf("/rest/v1/time_entries")).toEqual({
      kind: "table",
      name: "table:time_entries",
    });
    expect(kindOf("/auth/v1/user")).toEqual({
      kind: "auth",
      name: "auth:user",
    });
    expect(kindOf("/storage/v1/object/sign/documents/x.pdf").kind).toBe(
      "storage",
    );
    expect(kindOf("/somewhere").kind).toBe("other");
  });

  it("reads rows from Content-Range, and none from an empty answer", () => {
    expect(rowsOf("0-999/26000")).toBe(1000);
    expect(rowsOf("1000-1499/*")).toBe(500);
    expect(rowsOf("0-0/1")).toBe(1);
    expect(rowsOf("*/0")).toBe(0);
    expect(rowsOf(null)).toBe(0);
  });

  it("knows a session refresh from a sign-in's other calls", () => {
    expect(
      isRefresh({ path: "/auth/v1/token", query: "?grant_type=refresh_token" }),
    ).toBe(true);
    expect(
      isRefresh({ path: "/auth/v1/token", query: "?grant_type=pkce" }),
    ).toBe(false);
    expect(isRefresh({ path: "/auth/v1/user", query: "" })).toBe(false);
  });

  it("counts serial waves as the longest chain of calls, one after another", () => {
    expect(serialWaves([])).toBe(0);
    // Three at once are one wave.
    expect(
      serialWaves([
        { start: 0, end: 10 },
        { start: 1, end: 12 },
        { start: 2, end: 9 },
      ]),
    ).toBe(1);
    // The longest chain, not the count of starts: 0-10, 11-20, 21-30 and
    // 41-50 follow one another; the slow 11-40 is beside them.
    expect(
      serialWaves([
        { start: 0, end: 10 },
        { start: 11, end: 20 },
        { start: 11, end: 40 },
        { start: 21, end: 30 },
        { start: 41, end: 50 },
      ]),
    ).toBe(4);
    // Two at once, then one that waits for the slower of them.
    expect(
      serialWaves([
        { start: 0, end: 10 },
        { start: 0, end: 30 },
        { start: 31, end: 40 },
      ]),
    ).toBe(2);
    // Pages read one after another: one wave a page.
    expect(
      serialWaves(
        Array.from({ length: 27 }, (_, i) => ({
          start: i * 10,
          end: i * 10 + 9,
        })),
      ),
    ).toBe(27);
    // A call that starts as the one before ends follows it.
    expect(
      serialWaves([
        { start: 0, end: 5 },
        { start: 5, end: 9 },
      ]),
    ).toBe(2);
  });

  it("names the longest chain, first to last, as long as the waves (F6)", () => {
    expect(longestChain([])).toEqual([]);
    const calls = [
      { id: "a", start: 0, end: 10 },
      { id: "b", start: 11, end: 20 },
      { id: "slow", start: 11, end: 40 },
      { id: "c", start: 21, end: 30 },
      { id: "d", start: 41, end: 50 },
    ];
    // d waits for the slow one, which ended last of those before it.
    expect(longestChain(calls).map((call) => call.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(longestChain(calls)).toHaveLength(serialWaves(calls));
    // Of two links as long, the one that ended last before the next began;
    // of two chains as long, the one that ended last.
    expect(
      longestChain([
        { id: "early", start: 0, end: 5 },
        { id: "late", start: 0, end: 8 },
        { id: "next", start: 9, end: 12 },
        { id: "other", start: 9, end: 15 },
      ]).map((call) => call.id),
    ).toEqual(["late", "other"]);
    // Pages one after another: every one of them, in order.
    const pages = Array.from({ length: 5 }, (_, i) => ({
      id: String(i),
      start: i * 10,
      end: i * 10 + 9,
    }));
    expect(longestChain([...pages].reverse()).map((call) => call.id)).toEqual([
      "0",
      "1",
      "2",
      "3",
      "4",
    ]);
  });

  it("gives the chain by name, each link's time and the gap after the link before", () => {
    expect(
      chainOf([
        call({ path: "/rest/v1/profiles", start: 0, end: 12 }),
        call({ path: "/rest/v1/rpc/my_permissions", start: 15, end: 24 }),
        call({ path: "/rest/v1/view_sessions", start: 1, end: 9 }),
        call({ path: "/rest/v1/time_entries", start: 24, end: 60 }),
      ]),
    ).toEqual([
      { name: "table:profiles", ms: 12, gap: 0 },
      { name: "rpc:my_permissions", ms: 9, gap: 3 },
      { name: "table:time_entries", ms: 36, gap: 0 },
    ]);
  });

  it("sums a load's calls: kinds, sides, bytes, rows, waves, the slowest, refreshes and errors", () => {
    const summary = supabaseOf([
      call({ path: "/auth/v1/user", start: 0, end: 5 }),
      call({
        path: "/rest/v1/memberships",
        start: 6,
        end: 20,
        contentRange: "0-0/1",
      }),
      call({
        path: "/rest/v1/time_entries",
        start: 21,
        end: 300,
        contentRange: "0-999/2600",
      }),
      call({
        path: "/rest/v1/time_entries",
        start: 301,
        end: 600,
        contentRange: "1000-1999/2600",
      }),
      call({
        path: "/rest/v1/rpc/payroll_view",
        start: 21,
        end: 60,
        status: 503,
        side: "browser",
      }),
      call({
        path: "/auth/v1/token",
        query: "?grant_type=refresh_token",
        start: 601,
        end: 610,
      }),
    ]);
    expect(summary).toMatchObject({
      count: 6,
      auth: 2,
      byKind: {
        "auth:user": 1,
        "auth:token": 1,
        "table:memberships": 1,
        "table:time_entries": 2,
        "rpc:payroll_view": 1,
      },
      bySide: { server: 5, browser: 1 },
      bytesIn: 600,
      bytesOut: 60,
      rows: 2001,
      rowsByKind: { "table:time_entries": 2000, "table:memberships": 1 },
      waves: 5,
      refreshes: 1,
      errors: 1,
    });
    expect(summary.chain).toHaveLength(summary.waves);
    expect(summary.slowest).toHaveLength(5);
    expect(summary.slowest[0]).toEqual({
      name: "table:time_entries",
      ms: 299,
      status: 200,
    });
  });

  it("counts the render's calls apart from those of the action the screen sends once it is up", () => {
    const render = [
      call({ path: "/auth/v1/user", start: 0, end: 10 }),
      call({
        path: "/rest/v1/time_entries",
        start: 11,
        end: 40,
        contentRange: "0-999/2000",
      }),
    ];
    // NoteView's note: the proxy's claims, the member, pay access, the rpc.
    const after = [
      call({ path: "/auth/v1/user", start: 900, end: 910 }),
      call({ path: "/rest/v1/memberships", start: 911, end: 930 }),
      call({
        path: "/rest/v1/rpc/note_payroll_access",
        start: 931,
        end: 960,
        status: 503,
      }),
    ];
    const split = splitAtAction([...render, ...after], 850);
    expect(split).toEqual({ render, afterMount: after });
    const summary = supabaseOf(split.render, split.afterMount);
    expect(summary).toMatchObject({
      count: 2,
      waves: 2,
      rows: 1000,
      afterMount: 3,
      // A 5xx is a hard failure wherever it is.
      errors: 1,
    });
    // Counted together, the action's calls would chain onto the render's.
    expect(supabaseOf([...render, ...after]).waves).toBe(5);
    // No action sent: every call is the render's.
    expect(splitAtAction(render, null)).toEqual({ render, afterMount: [] });
    expect(supabaseOf(render).afterMount).toBe(0);
  });

  it("names a refresh and a 5xx as hard failures, and nothing when there is none", () => {
    expect(counterFindings({ refreshes: 0, errors: 0 })).toEqual([]);
    expect(counterFindings({ refreshes: 1, errors: 2 })).toEqual([
      "1 session refresh inside the load",
      "2 Supabase answers of 500 or more",
    ]);
    expect(counterFindings({ refreshes: 3, errors: 0 })).toEqual([
      "3 session refreshes inside the load",
    ]);
    // The load made due for refresh measures them: none is its finding,
    // and a 5xx still is.
    expect(counterFindings({ refreshes: 2, errors: 0 }, "due")).toEqual([]);
    expect(counterFindings({ refreshes: 2, errors: 1 }, "due")).toEqual([
      "1 Supabase answers of 500 or more",
    ]);
    // A silent cut is one too.
    expect(
      counterFindings({
        refreshes: 0,
        errors: 0,
        cuts: [{ name: "table:time_entries", range: "0-999/*" }],
      }),
    ).toEqual([
      "A silent cut: table:time_entries answered rows 0-999/* and the page after it was never asked for",
    ]);
  });

  it("reads the counter's answers through zod, and refuses one of another shape", () => {
    expect(Object.keys(CounterRecordAnswer.shape).sort()).toEqual(
      [...RECORD_KEYS].sort(),
    );
    const record = call({ path: "/rest/v1/time_entries", start: 0, end: 5 });
    expect(CounterRecordsAnswer.parse([record])).toEqual([record]);
    expect(
      CounterStateAnswer.parse({
        lastId: 3,
        inFlight: 0,
        lastEnd: 9,
        delay: 0,
      }),
    ).toEqual({ lastId: 3, inFlight: 0, lastEnd: 9, delay: 0 });
    // The delay is the counter's word, never left out.
    expect(() =>
      CounterStateAnswer.parse({ lastId: 3, inFlight: 0, lastEnd: 9 }),
    ).toThrow();
    // A 404's body, an old counter's answer, an object for a list.
    expect(() => CounterRecordsAnswer.parse({ error: "not found" })).toThrow();
    expect(() =>
      CounterRecordsAnswer.parse([{ ...record, side: "proxy" }]),
    ).toThrow();
    expect(() => CounterStateAnswer.parse({ lastId: "3" })).toThrow();
  });
});

describe("the silent cut, from Content-Range alone (part 2b)", () => {
  const page = (
    path: string,
    query: string,
    contentRange: string | null,
    start = 0,
  ) => call({ path, query, contentRange, start, end: start + 10 });

  it("reads PostgREST's ranges: a page's first and last row, and the total when it says", () => {
    expect(rangeOf("0-999/*")).toEqual({ first: 0, last: 999, total: null });
    expect(rangeOf("1000-1999/2600")).toEqual({
      first: 1000,
      last: 1999,
      total: 2600,
    });
    expect(rangeOf("*/0")).toBeNull();
    expect(rangeOf(null)).toBeNull();
    expect(MAX_ROWS).toBe(1000);
  });

  it("finds a whole page with no request for the next, a table's and a function's alike", () => {
    // A read cut at max_rows: 1,000 rows, and nothing after.
    expect(
      silentCuts([
        page("/rest/v1/time_entries", "?select=*&business_id=eq.x", "0-999/*"),
      ]),
    ).toEqual([{ name: "table:time_entries", range: "0-999/*" }]);
    // A function that returns a table is cut the same way.
    expect(
      silentCuts([page("/rest/v1/rpc/announcement_readers", "", "0-999/*")]),
    ).toEqual([{ name: "rpc:announcement_readers", range: "0-999/*" }]);
    // A later page cut too.
    expect(
      silentCuts([
        page("/rest/v1/notifications", "?offset=0&limit=1000", "0-999/*"),
        page(
          "/rest/v1/notifications",
          "?offset=1000&limit=1000",
          "1000-1999/*",
          20,
        ),
      ]),
    ).toEqual([{ name: "table:notifications", range: "1000-1999/*" }]);
  });

  it("passes a read that pages on, a short page, one whose total came whole, and one value", () => {
    // Paged: the next page asked for at the next offset, the same filters
    // in another order.
    expect(
      silentCuts([
        page(
          "/rest/v1/time_entries",
          "?business_id=eq.x&order=clock_in&offset=0&limit=1000",
          "0-999/*",
        ),
        page(
          "/rest/v1/time_entries",
          "?offset=1000&limit=1000&order=clock_in&business_id=eq.x",
          "1000-1600/*",
          20,
        ),
      ]),
    ).toEqual([]);
    // Another read's next page is not this one's.
    expect(
      silentCuts([
        page("/rest/v1/time_entries", "?user_id=eq.a&offset=0", "0-999/*"),
        page(
          "/rest/v1/time_entries",
          "?user_id=eq.b&offset=1000",
          "1000-1100/*",
          20,
        ),
      ]),
    ).toHaveLength(1);
    expect(silentCuts([page("/rest/v1/x", "", "0-998/*")])).toEqual([]);
    expect(silentCuts([page("/rest/v1/x", "", "0-999/1000")])).toEqual([]);
    expect(silentCuts([page("/rest/v1/rpc/week_shifts", "", "0-0/*")])).toEqual(
      [],
    );
  });

  it("follows a read by keyset: each whole page by an ask after a row, the same read, asked after it (fix F4)", () => {
    // packages/db's pages of the pay window: the first from the span's
    // start, each next one after the row before, every one `0-999`.
    const base =
      "?select=id&business_id=eq.x&cancelled_at=is.null&clock_in=gte.2026-08-01T00%3A00%3A00.000Z&clock_in=lt.2026-12-06T00%3A00%3A00.000Z&order=clock_in.asc%2Cid.asc&limit=1000";
    const afterRow = (at: string, id: string) =>
      `${base}&clock_in=gte.${encodeURIComponent(at)}&or=${encodeURIComponent(`(clock_in.gt.${at},id.gt.${id})`)}`;
    const t1 = "2026-08-20T05:00:00.123456+00:00";
    const t2 = "2026-09-30T05:00:00.5+00:00";
    const keyed = (
      query: string,
      range: string,
      start: number,
      id: number,
    ) => ({
      ...page("/rest/v1/time_entries", query, range, start),
      id,
    });
    const pages = [
      keyed(base, "0-999/*", 0, 1),
      keyed(afterRow(t1, "a1"), "0-999/*", 20, 2),
      keyed(afterRow(t2, "b2"), "0-411/*", 40, 3),
    ];
    expect(silentCuts(pages)).toEqual([]);
    // The last whole page with nothing after it: a cut, of that page.
    expect(silentCuts(pages.slice(0, 2))).toEqual([
      { name: "table:time_entries", range: "0-999/*" },
    ]);
    // An ask after a row that came first is not this page's next.
    expect(
      silentCuts([
        keyed(afterRow(t1, "a1"), "0-100/*", 0, 1),
        keyed(base, "0-999/*", 20, 2),
      ]),
    ).toHaveLength(1);
    // Nor is another read's: another business's hours.
    expect(
      silentCuts([
        keyed(base, "0-999/*", 0, 1),
        keyed(
          afterRow(t1, "a1").replace("business_id=eq.x", "business_id=eq.y"),
          "0-10/*",
          20,
          2,
        ),
      ]),
    ).toHaveLength(1);
    // Two of the same read at once: each whole page takes an ask of its own.
    expect(
      silentCuts([
        keyed(base, "0-999/*", 0, 1),
        keyed(base, "0-999/*", 0, 2),
        keyed(afterRow(t1, "a1"), "0-5/*", 20, 3),
      ]),
    ).toHaveLength(1);
    // A whole keyset page is never its own next.
    expect(
      silentCuts([keyed(afterRow(t1, "a1"), "0-999/*", 0, 1)]),
    ).toHaveLength(1);
    // An `or` of the read itself, not a keyset's, is part of the read.
    const own = encodeURIComponent(
      "(in_proof.in.(none,self),out_proof.in.(none,self))",
    );
    expect(
      silentCuts([
        keyed(`${base}&or=${own}`, "0-999/*", 0, 1),
        keyed(afterRow(t1, "a1"), "0-5/*", 20, 2),
      ]),
    ).toHaveLength(1);
  });

  it("reports the functions that answer one jsonb by their bytes", () => {
    expect(
      wholeJsonOf([
        call({
          path: "/rest/v1/rpc/week_shifts",
          start: 0,
          end: 5,
          responseBytes: 90_000,
        }),
        call({
          path: "/rest/v1/rpc/admin_business",
          start: 0,
          end: 5,
          responseBytes: 40_000,
        }),
        call({ path: "/rest/v1/memberships", start: 0, end: 5 }),
      ]),
    ).toEqual({ "rpc:week_shifts": 90_000, "rpc:admin_business": 40_000 });
    // In a load's sums.
    const sums = supabaseOf([
      call({ path: "/auth/v1/user", start: 0, end: 10 }),
      call({ path: "/rest/v1/memberships", start: 11, end: 20 }),
      call({
        path: "/auth/v1/token",
        query: "?grant_type=refresh_token",
        start: 21,
        end: 30,
      }),
      call({
        path: "/rest/v1/rpc/week_shifts",
        start: 31,
        end: 40,
        responseBytes: 7,
        contentRange: "0-0/*",
      }),
    ]);
    expect(sums).toMatchObject({
      waves: 4,
      auth: 2,
      refreshes: 1,
      refreshesServer: 1,
      cuts: [],
      wholeJson: { "rpc:week_shifts": 7 },
    });
  });

  it("fails a load whose requests did not wait at the counter what its kind takes", () => {
    const waited = (delay: number, n = 3) =>
      Array.from({ length: n }, () => ({ delay }));
    expect(delayFinding("hosted40", 40, waited(40))).toBeNull();
    expect(delayFinding("hosted15", 15, waited(15))).toBeNull();
    expect(delayFinding("warm", 0, waited(0))).toBeNull();
    expect(delayFinding("due", 0, [])).toBeNull();
    // A hosted pass sent without its round trip: its estimate would be the
    // local time.
    expect(delayFinding("hosted40", 0, waited(0))).toBe(
      "A hosted40 load asked the counter for 0 ms a request, not its 40 ms",
    );
    expect(delayFinding("warm", 40, waited(40))).toBe(
      "A warm load asked the counter for 40 ms a request, not its 0 ms",
    );
    // The counter never took it, or the load before left its own on.
    expect(delayFinding("hosted40", 40, [...waited(0, 2), { delay: 40 }])).toBe(
      "2 of the load's 3 Supabase requests waited another time at the counter than the 40 ms of a hosted40 load",
    );
    expect(delayFinding("warm", 0, [{ delay: 15 }])).not.toBeNull();
  });

  it("finds the chat's sync a load held, by its path", () => {
    const held = (url: string) => ({ request: () => ({ url: () => url }) });
    expect(
      heldSyncUrl([
        held("http://127.0.0.1:3100/clock?_rsc=1"),
        held("http://127.0.0.1:3100/chat-sync?v=abc"),
      ] as unknown as Parameters<typeof heldSyncUrl>[0]),
    ).toBe("http://127.0.0.1:3100/chat-sync?v=abc");
    expect(
      heldSyncUrl([
        held("http://127.0.0.1:3100/clock"),
      ] as unknown as Parameters<typeof heldSyncUrl>[0]),
    ).toBeNull();
  });
});

/** A document with flight data as Next writes it: each chunk a JSON array in a script. */
function page(chunks: string[], markup = "<main><h1>שעות לשכר</h1></main>") {
  const scripts = chunks
    .map(
      (chunk) =>
        `<script>self.__next_f.push(${JSON.stringify([1, chunk]).replace(/</g, "\\u003c")})</script>`,
    )
    .join("");
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head></head><body>${markup}<script>self.__next_f.push([0])</script>${scripts}</body></html>`;
}

describe("a document's bytes", () => {
  const messages = JSON.stringify({
    common: { save: "שמירה", quote: 'אמר "שלום" {name}' },
    app: { pay: { title: "שעות לשכר", note: "a } in a string, and a \\" } },
  });

  it("reads the flight data out of its scripts, text and binary chunks", () => {
    const html = `${page(['0:{"a":1}\n', '1:["$","div"]\n'])}<script>self.__next_f.push([3,"${Buffer.from("abcd").toString("base64")}"])</script>`;
    const flight = flightOf(html);
    expect(flight.payload).toBe('0:{"a":1}\n1:["$","div"]\n');
    expect(flight.binary).toBe(4);
    expect(flight.scripts).toBeGreaterThan(0);
  });

  // The top-level keys the detector knows, as messages/he.json's would be.
  const TOP = ["common", "app", "errors"];

  it("finds the browser's words brace for brace, strings and escapes skipped", () => {
    const payload = `5:["$","$L6",null,{"locale":"he","messages":${messages},"timeZone":"Asia/Jerusalem"}]\n`;
    const spans = messagesSpans(payload, TOP);
    expect(spans).toHaveLength(1);
    expect(payload.slice(spans[0]?.start, spans[0]?.end)).toBe(messages);
    expect(messagesSpans("no messages here", TOP)).toEqual([]);
  });

  it("never takes another object called messages for the words", () => {
    // A chat's messages, an object of other keys, an empty one, one whose
    // keys are partly the words', and one that never closes.
    for (const payload of [
      '{"messages":{"id":1}}',
      '{"messages":[{"id":"a","body":"שלום"}]}',
      '{"messages":{}}',
      '{"messages":{"app":{"a":"b"},"id":1}}',
      // Cut off before it closes.
      '{"messages":{"common":{"a":"b"}',
    ]) {
      expect(messagesSpans(payload, TOP), payload).toEqual([]);
    }
    // A word whose text holds a key and braces is still one span.
    const tricky = JSON.stringify({
      app: { a: 'id: {"id":1} } "messages":{' },
    });
    const payload = `1:{"messages":${tricky}}\n`;
    expect(
      messagesSpans(payload, TOP).map(({ start, end }) =>
        payload.slice(start, end),
      ),
    ).toEqual([tricky]);
  });

  it("finds every provider's words, a part of them too, and a second copy (fix F8)", () => {
    // After F8 the root sends errors' words alone and each area its own
    // part, none starting with he.json's first key; a dynamic page's
    // document carries its flight twice (the copy Next keeps for the next
    // screen), so each provider's words come twice.
    const root = JSON.stringify({ errors: { title: "משהו השתבש" } });
    const area = JSON.stringify({ app: { team: { title: "הצוות" } } });
    const once = `3:["$","$L4",null,{"messages":${root},"children":["$","$L5",null,{"messages":${area}}]}]\n`;
    const payload = `${once}9:{"p":"$a"}\na:${once.slice(2)}`;
    const spans = messagesSpans(payload, TOP);
    expect(spans.map(({ start, end }) => payload.slice(start, end))).toEqual([
      root,
      area,
      root,
      area,
    ]);
  });

  it("puts the browser's words apart from the data, every copy, in the document's split", () => {
    const rows = Array.from(
      { length: 50 },
      (_, i) => `{"name":"נועה בדיקה ${i}","minutes":${i * 60}}`,
    ).join(",");
    const area = JSON.stringify({ app: { team: { title: "הצוות" } } });
    const html = page([
      `5:["$","$L6",null,{"messages":${messages}}]\n`,
      `7:[${rows}]\n`,
      `8:["$","$L9",null,{"messages":${area}}]\n`,
      `a:["$","$L6",null,{"messages":${messages}}]\n`,
    ]);
    const doc = documentOf(html, TOP);
    expect(doc.messages?.spans).toBe(3);
    expect(doc.messages?.decoded).toBe(
      2 * Buffer.byteLength(messages) + Buffer.byteLength(area),
    );
    // Both copies are out of the data: no word of them is left in it.
    expect(doc.flight.decoded).toBe(
      doc.data.decoded + (doc.messages?.decoded ?? 0),
    );
    // The four chunks' scripts and Next's first one.
    expect(doc.flight.scripts).toBe(5);
    expect(doc.decoded).toBe(Buffer.byteLength(html));
    expect(doc.markup.decoded).toBeLessThan(doc.decoded);
    expect(doc.markup.decoded).toBeGreaterThan(0);
    expect(doc.data.brotli).toBeGreaterThan(0);
    expect(doc.data.brotli).toBeLessThan(doc.data.decoded);
    // A second copy costs brotli almost nothing: its window reaches back.
    const one = documentOf(
      page([`5:["$","$L6",null,{"messages":${messages}}]\n`]),
      TOP,
    );
    expect(doc.messages?.brotli ?? 0).toBeLessThan(
      2 * (one.messages?.brotli ?? 0),
    );
  });

  it("joins the flight kept for the next screen back before it reads its words, however it was cut", () => {
    // The runtime prefetch rides as typed-array rows of one id, each its
    // length in bytes, cut where its writer flushed: here inside a word and
    // inside a top-level key, with the page's own rows between the pieces.
    const root = JSON.stringify({ errors: { title: "משהו השתבש" } });
    const area = JSON.stringify({ app: { team: "הצוות" }, errors: { x: "y" } });
    const kept = `0:["$","$L1",null,{"messages":${area}}]\n`;
    const inWord = kept.indexOf("הצ") + 1;
    const inKey = kept.indexOf('"errors') + 4;
    const pieces = [
      kept.slice(0, inWord),
      kept.slice(inWord, inKey),
      kept.slice(inKey),
    ];
    const header = (piece: string) =>
      `26:o${Buffer.byteLength(piece).toString(16)},`;
    const own = [
      '0:{"a":1}\n',
      `2:["$","$L4",null,{"messages":${root}}]\n`,
      '3:{"p":"$26"}\n',
    ];
    const payload = [
      own[0],
      header(pieces[0] ?? ""),
      pieces[0],
      own[1],
      header(pieces[1] ?? ""),
      pieces[1],
      own[2],
      header(pieces[2] ?? ""),
      pieces[2],
    ].join("");
    const rows = flightRows(payload);
    expect(rows.main).toBe(own.join(""));
    expect(rows.streams).toEqual([kept]);
    expect(rows.headers).toBe(pieces.map((p) => header(p)).join(""));
    // Read as it came, the cut key hid the kept copy's words.
    expect(messagesSpans(payload, TOP)).toHaveLength(1);

    const doc = documentOf(page([payload]), TOP);
    expect(doc.messages?.spans).toBe(2);
    expect(doc.messages?.decoded).toBe(
      Buffer.byteLength(root) + Buffer.byteLength(area),
    );
    expect(doc.flight.decoded).toBe(
      doc.data.decoded + (doc.messages?.decoded ?? 0),
    );
  });

  it("keeps a payload that stops reading as rows as it is", () => {
    const text = `not rows at all, {"messages":${messages}}`;
    expect(flightRows(text)).toEqual({ main: text, streams: [], headers: "" });
    const rows = flightRows(`1:{"a":1}\n${text}`);
    expect(rows.main).toBe(`1:{"a":1}\n${text}`);
    // A text row is the page's own, length and all.
    const long = "טקסט ארוך";
    const textRow = `5:T${Buffer.byteLength(long).toString(16)},${long}6:{}\n`;
    expect(flightRows(textRow)).toEqual({
      main: textRow,
      streams: [],
      headers: "",
    });
  });

  it("says so when there are no words", () => {
    const doc = documentOf(page(['1:["$","div"]\n']), TOP);
    expect(doc.messages).toBeNull();
    expect(doc.data.decoded).toBe(doc.flight.decoded);
    expect(doc.flight.scripts).toBe(2);
  });

  it("knows the words by messages/he.json's own top-level keys", () => {
    const keys = messagesTopKeys();
    expect(keys).toContain("app");
    expect(keys).toContain("errors");
    expect(new Set(keys).size).toBe(keys.length);
    expect(brotliOf("")).toBe(0);
  });
});

/** A route as `routeFor` takes it, and what was done with it. */
function fakeRoute(url: string, headers: Record<string, string> = {}) {
  const done: string[] = [];
  const route = {
    request: () => ({ url: () => url, headers: () => headers }),
    abort: async (code?: string) => {
      done.push(`abort:${code ?? ""}`);
    },
    continue: async () => {
      done.push("continue");
    },
  } as unknown as Route;
  return { route, done };
}

/** A page as `hear` listens to it, and a way to send it events. */
function fakePage() {
  const handlers = new Map<string, ((value: unknown) => void)[]>();
  const page = {
    on: (event: string, handler: (value: unknown) => void) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    },
  } as unknown as Page;
  const emit = (event: string, value: unknown) => {
    for (const handler of handlers.get(event) ?? []) handler(value);
  };
  return { page, emit };
}

/** A browser whose one context takes a route and opens a fake page. */
function fakeBrowser() {
  const { page, emit } = fakePage();
  let route: ((route: Route) => Promise<void>) | null = null;
  let closed = false;
  let options: unknown = null;
  const context = {
    route: async (_url: string, handler: (route: Route) => Promise<void>) => {
      route = handler;
    },
    newPage: async () => page,
    close: async () => {
      closed = true;
    },
  };
  const browser = {
    newContext: async (given: unknown) => {
      options = given;
      return context;
    },
  } as unknown as Browser;
  return {
    browser,
    emit,
    request: async (url: string) => {
      await route?.(fakeRoute(url).route);
    },
    closed: () => closed,
    options: () => options,
  };
}

type Fake = {
  tagName: string;
  shown: boolean;
  children: Fake[];
  checkVisibility: () => boolean;
};
const node = (
  tagName: string,
  shown: boolean,
  children: Fake[] = [],
): Fake => ({
  tagName,
  shown,
  children,
  checkVisibility: () => shown,
});

describe("the page's nodes", () => {
  // The phone's list shown, the tablet's and the desktop's hidden, as the
  // three shapes ship in one page.
  const tree = node("HTML", true, [
    node("HEAD", false, [node("TITLE", false), node("SCRIPT", false)]),
    node("BODY", true, [
      node("DIV", true, [node("A", true), node("A", true)]),
      node("DIV", false, [node("A", true), node("A", true), node("A", true)]),
      node("DIV", false, [node("TABLE", false, [node("TR", false)])]),
      node("SCRIPT", false),
    ]),
  ]);

  it("counts every element, and those under a hidden subtree", () => {
    expect(countTree(tree, (n) => n.shown)).toEqual({ nodes: 16, hidden: 11 });
  });

  it("counts in the page as it does here, leaving out what a page never draws", () => {
    const run = new Function("document", `return ${domScript()}`) as (doc: {
      documentElement: Fake;
    }) => { nodes: number; hidden: number };
    // HEAD, TITLE and the two SCRIPTs are never drawn: not counted as hidden.
    expect(run({ documentElement: tree })).toEqual({ nodes: 16, hidden: 7 });
    expect(NOT_DRAWN).toContain("SCRIPT");
  });
});

/** A fiber as React keeps one: the fields `getNearestMountedFiber` reads. */
type FakeFiber = {
  tag: number;
  flags: number;
  return: FakeFiber | null;
  alternate: FakeFiber | null;
};
const HOST_ROOT = 3;
const HOST = 5;
const SUSPENSE = 13;
const OFFSCREEN = 22;
/** What React sets on a hydrating subtree's new top fiber: Hydrating (4096) and one more. */
const HYDRATING = 134221824;
const PLACEMENT = 2;

const fiber = (
  tag: number,
  parent: FakeFiber | null,
  flags = 0,
  alternate: FakeFiber | null = null,
): FakeFiber => ({ tag, flags, return: parent, alternate });

/** Two fibers of one node, current and work in progress, pointing at each other. */
function pair(tag: number, current: FakeFiber | null, wip: FakeFiber | null) {
  const a = fiber(tag, current);
  const b = fiber(tag, wip, 0, a);
  a.alternate = b;
  return { current: a, wip: b };
}

/** A DOM node as React marks it: its fiber, and its props. */
const element = (of: FakeFiber | null) => ({
  ...(of ? { __reactFiber$abc: of } : {}),
  __reactProps$abc: { href: "/clock/pay/x" },
});

/**
 * The page's last row in each case React has: a Suspense boundary that is
 * still hydrating and once committed, the root's own hydration, a subtree
 * placed, a node detached, and one whose `.return` chain a later commit
 * left through the tree before.
 */
function cases() {
  const root = pair(HOST_ROOT, null, null);
  const suspense = pair(SUSPENSE, root.current, root.wip);
  const offscreen = fiber(OFFSCREEN, suspense.wip, HYDRATING);
  const boundaryRow = fiber(HOST, fiber(HOST, offscreen));

  const root2 = pair(HOST_ROOT, null, null);
  const shell = fiber(0, root2.wip, HYDRATING);
  const shellRow = fiber(HOST, fiber(HOST, shell));

  const root3 = pair(HOST_ROOT, null, null);
  const placed = fiber(HOST, root3.wip, PLACEMENT);
  const placedRow = fiber(HOST, placed);

  const detached = fiber(HOST, fiber(HOST, null));

  // Committed once (no flag left), then a later render cloned the path
  // above it and committed: its chain still ends at the root before.
  const root4 = pair(HOST_ROOT, null, null);
  const parent = pair(0, root4.current, root4.wip);
  const staleRow = fiber(HOST, fiber(HOST, parent.current));

  return {
    offscreen,
    shell,
    placed,
    rows: {
      boundaryRow,
      shellRow,
      placedRow,
      detached,
      staleRow,
      alternateRow: fiber(HOST, root.current, 0, fiber(HOST, root.wip)),
    },
  };
}

/** The installed React's own function, from the file the build ships. */
function reactNearestMounted(): (of: FakeFiber) => FakeFiber | null {
  const react = readFileSync(
    join(
      __dirname,
      "..",
      "node_modules",
      "next",
      "dist",
      "compiled",
      "react-dom",
      "cjs",
      "react-dom-client.production.js",
    ),
    "utf8",
  );
  // React keeps the flags it hydrates with, and clears Hydrating at commit.
  expect(react).toContain(`flags |= ${HYDRATING}`);
  expect(react).toContain("flags & 4096 && (finishedWork.flags &= -4097)");
  const source =
    /^function getNearestMountedFiber\(fiber\) \{[\s\S]*?^\}/m.exec(react)?.[0];
  expect(source).toBeDefined();
  return new Function(`${source}\nreturn getNearestMountedFiber;`)() as (
    of: FakeFiber,
  ) => FakeFiber | null;
}

describe("when the screen is ready", () => {
  it("takes a row as committed only once React has committed it, as React's own function does", () => {
    const { offscreen, shell, placed, rows } = cases();
    const nearest = reactNearestMounted();
    const verdicts = () =>
      Object.fromEntries(
        Object.entries(rows).map(([name, row]) => {
          const mine = fiberMounted(element(row));
          expect(mine, name).toBe(nearest(row) === row);
          return [name, mine];
        }),
      );
    // While it renders: props and fiber set, nothing committed yet.
    expect(verdicts()).toEqual({
      boundaryRow: false,
      shellRow: false,
      placedRow: false,
      detached: false,
      staleRow: true,
      alternateRow: true,
    });
    // Its commit clears the flags.
    offscreen.flags = 0;
    shell.flags = 0;
    placed.flags = 0;
    expect(verdicts()).toMatchObject({
      boundaryRow: true,
      shellRow: true,
      placedRow: true,
      detached: false,
    });
    // A node React never marked, or marked with props alone.
    expect(fiberMounted({})).toBe(false);
    expect(fiberMounted(element(null))).toBe(false);
  });

  it("is ready at the first frame its last row is committed, not when React gave it props", () => {
    const { offscreen, rows } = cases();
    const row = {
      ...element(rows.boundaryRow),
      isConnected: true,
      checkVisibility: () => true,
    };
    const frames: (() => void)[] = [];
    let now = 0;
    const page: { __measure?: { ready: number | null; count: number } } = {};
    new Function(
      "window",
      "document",
      "requestAnimationFrame",
      "MutationObserver",
      "performance",
      readyScript({ selector: "a", min: 1, actions: 1 }),
    )(
      page,
      { querySelectorAll: () => [row] },
      (next: () => void) => frames.push(next),
      class {
        observe() {}
      },
      { now: () => now },
    );
    const frame = () => {
      now += 16;
      for (const next of frames.splice(0)) next();
    };
    frame();
    frame();
    expect(page.__measure).toEqual({ ready: null, count: 0 });
    offscreen.flags = 0;
    frame();
    expect(page.__measure).toEqual({ ready: 48, count: 1 });
  });
});

describe("what a load holds and refuses", () => {
  it("holds background sync and link prefetches, nothing else", () => {
    expect(heldKind("/chat-sync", {})).toBe("sync");
    expect(heldKind("/orders-sync", {})).toBe("sync");
    expect(heldKind("/chat-syncs", {})).toBeNull();
    expect(heldKind("/clock/pay", { "next-router-prefetch": "1" })).toBe(
      "prefetch",
    );
    expect(
      heldKind("/clock/pay/x", { "next-router-segment-prefetch": "/_tree" }),
    ).toBe("prefetch");
    expect(heldKind("/clock/pay", { rsc: "1" })).toBeNull();
    expect(heldKind("/clock/pay", {})).toBeNull();
  });

  it("lets the page reach this machine alone", () => {
    for (const url of [
      "http://127.0.0.1:3100/clock/pay",
      "http://127.0.0.1:3101/storage/v1/object/x",
      "http://localhost:3100/",
      "data:image/png;base64,AAAA",
      "blob:http://127.0.0.1:3100/abc",
      "about:blank",
    ]) {
      expect(pageMayReach(url), url).toBe(true);
    }
    for (const url of [
      "https://challenges.cloudflare.com/turnstile/v0/api.js",
      "https://fonts.googleapis.com/css2",
      "https://abcdefghijklmnop.supabase.co/rest/v1/x",
      "http://10.0.0.5:3100/",
      "not a url",
    ]) {
      expect(pageMayReach(url), url).toBe(false);
    }
  });

  it("slows the phone as Chrome's Slow 4G does: a delay on each request, 0.9 of the throughput", () => {
    expect(PHONE_THROTTLE).toEqual({
      cpu: 4,
      latency: 562.5,
      download: 180_000,
      upload: 84_375,
    });
  });

  it("applies the phone's throttle before the page is opened, each value in CDP's field for it", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    const body = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("export async function benchmark("),
    );
    // CDP takes the latency in ms a request and the throughput in bytes a
    // second, PHONE_THROTTLE's units: a field swapped or dropped would read
    // as a fast phone with nothing else to say so.
    expect(body).toMatch(
      /if \(options\.throttle\) \{\n\s*const cdp = await context\.newCDPSession\(page\);\n\s*await cdp\.send\("Emulation\.setCPUThrottlingRate", \{\n\s*rate: options\.throttle\.cpu,\n\s*\}\);\n\s*await cdp\.send\("Network\.enable"\);\n\s*await cdp\.send\("Network\.emulateNetworkConditions", \{\n\s*offline: false,\n\s*latency: options\.throttle\.latency,\n\s*downloadThroughput: options\.throttle\.download,\n\s*uploadThroughput: options\.throttle\.upload,\n\s*\}\);\n\s*\}/,
    );
    expect(body.indexOf('"Network.emulateNetworkConditions"')).toBeLessThan(
      body.indexOf("await page.goto(options.path"),
    );
    // And every screen's throttled samples ask for it (./screens.ts,
    // throttleOf, which screen-run.ts passes each load).
    expect(throttleOf("throttled")).toBe(PHONE_THROTTLE);
    const run = readFileSync(join(__dirname, "screen-run.ts"), "utf8");
    expect(run).toContain("throttle: throttleOf(kind),");
  });

  it("refuses a request off this machine and keeps it, holds sync and prefetches while holding, sends the rest", async () => {
    const findings: string[] = [];
    let holding = true;
    const hold = {
      holding: () => holding,
      held: [] as Route[],
      counts: { sync: 0, prefetch: 0 },
    };
    const route = routeFor(findings, hold);
    const away = fakeRoute("https://challenges.cloudflare.com/x.js");
    const sync = fakeRoute("http://127.0.0.1:3100/chat-sync");
    const prefetch = fakeRoute("http://127.0.0.1:3100/clock", {
      "next-router-prefetch": "1",
    });
    const page = fakeRoute("http://127.0.0.1:3100/clock/pay?month=2026-11");
    for (const one of [away, sync, prefetch, page]) await route(one.route);
    expect(findings).toEqual([
      "The page asked for https://challenges.cloudflare.com/x.js, off this machine",
    ]);
    expect(away.done).toEqual(["abort:blockedbyclient"]);
    expect(sync.done).toEqual([]);
    expect(prefetch.done).toEqual([]);
    expect(page.done).toEqual(["continue"]);
    expect(hold.held).toEqual([sync.route, prefetch.route]);
    expect(hold.counts).toEqual({ sync: 1, prefetch: 1 });
    // Once the load is over, nothing more is held.
    holding = false;
    const later = fakeRoute("http://127.0.0.1:3100/chat-sync");
    await route(later.route);
    expect(later.done).toEqual(["continue"]);
    // Without a hold (a page that isn't measured), sync goes on, and off
    // this machine is still refused.
    const plain: string[] = [];
    const unheld = fakeRoute("http://127.0.0.1:3100/chat-sync");
    const off = fakeRoute("http://10.0.0.5:3100/");
    await routeFor(plain)(unheld.route);
    await routeFor(plain)(off.route);
    expect(unheld.done).toEqual(["continue"]);
    expect(off.done).toEqual(["abort:blockedbyclient"]);
    expect(plain).toHaveLength(1);
  });

  it("hears a page error, a console error and a 5xx while listening, nothing else", () => {
    const findings: string[] = [];
    let listening = true;
    const { page, emit } = fakePage();
    hear(page, findings, () => listening);
    emit("pageerror", new Error("boom"));
    emit("console", { type: () => "error", text: () => "failed" });
    emit("console", { type: () => "warning", text: () => "a warning" });
    emit("response", {
      status: () => 503,
      url: () => "http://127.0.0.1:3100/clock/pay?month=2026-11",
    });
    emit("response", { status: () => 404, url: () => "http://x/y" });
    listening = false;
    emit("pageerror", new Error("after"));
    expect(findings).toEqual([
      "Page error: boom",
      "Console error: failed",
      "503 from /clock/pay",
    ]);
  });

  it("keeps what a page that isn't measured finds, refused and heard as a load, a failed one's too", async () => {
    const append = vi.mocked(appendFindings);
    append.mockClear();
    const fake = fakeBrowser();
    const findings: string[] = [];
    const options = {
      device: { viewport: { width: 1440, height: 900 } },
      state: { cookies: [], origins: [] },
      findings,
      findingsTo: { run: "r", where: "setup: the station" },
    };
    await expect(
      onGuardedPage(fake.browser, options, async () => {
        await fake.request("https://api.example.com/x");
        fake.emit("console", { type: () => "error", text: () => "failed" });
        throw new Error("not locked in 60 s");
      }),
    ).rejects.toThrow("not locked");
    expect(findings).toEqual([
      "The page asked for https://api.example.com/x, off this machine",
      "Console error: failed",
    ]);
    expect(fake.closed()).toBe(true);
    expect(append).toHaveBeenCalledWith("r", "setup: the station", findings);
    expect(fake.options()).toMatchObject({
      viewport: { width: 1440, height: 900 },
      storageState: { cookies: [], origins: [] },
      serviceWorkers: "block",
    });
    // And what it returns when nothing fails, its findings kept all the same.
    append.mockClear();
    const quiet = fakeBrowser();
    expect(
      await onGuardedPage(quiet.browser, { ...options, findings: [] }, () =>
        Promise.resolve(7),
      ),
    ).toBe(7);
    expect(append).toHaveBeenCalledWith("r", "setup: the station", []);
  });

  it("keeps its findings saying which load they came from", () => {
    expect(
      findingLines(
        { path: "/clock/pay?month=2026-10", kind: "warm", sample: 0 },
        ["2 Supabase answers of 500 or more", "Console error: x"],
      ),
    ).toEqual([
      "/clock/pay?month=2026-10, warm #0: 2 Supabase answers of 500 or more",
      "/clock/pay?month=2026-10, warm #0: Console error: x",
    ]);
    expect(
      findingLines({ path: "/clock/pay", kind: "throttled", sample: 5 }, []),
    ).toEqual([]);
  });

  it("keeps every load's findings itself, as it ends, a failed load's too", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    // Required, so no caller can leave a load's findings out.
    expect(source).toMatch(/^ {2}findingsTo: FindingsTo;$/m);
    // In measureLoad's last `finally`, after the context is closed.
    const body = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("export async function benchmark("),
    );
    expect(body).toMatch(
      /await context\.close\(\);\n\s*\} finally \{[\s\S]*appendFindings\(\s*options\.findingsTo\.run,\s*options\.findingsTo\.where,\s*findingLines\(options, findings\),?\s*\);/,
    );
    // The write after a load is heard as the load was, and what it finds
    // (a check of what the press showed) is the load's; it is told whether
    // the press was made, so a press that failed is never read as shown.
    expect(body).toMatch(
      /listening = true;\n\s*await options\.after\(page, findings, interaction !== null\);\n\s*listening = false;/,
    );
    expect(body).toContain(
      "interaction = await interact(page, options.interaction, {",
    );
    // A load signed out midway keeps that as a finding, not only as the
    // test's failure.
    expect(body).toMatch(
      /if \(signedOut\(at\)\) \{[\s\S]*?findings\.push\(finding\);\n\s*throw new Error\(finding\);/,
    );
    // A load that failed before its calls were counted reads them in the
    // last `finally`, before the findings are kept: a refresh or a 5xx in
    // it fails the run too.
    // A refresh is a finding in every load but the one made due for it.
    expect(body).toMatch(
      /findings\.push\(\.\.\.counterFindings\(supabase, options\.refreshes\)\);\n\s*const delayed = delayFinding\(options\.kind, delayMs, records\);\n\s*if \(delayed !== null\) findings\.push\(delayed\);\n\s*counted = true;/,
    );
    // A hosted pass's round trip is put on before the load and taken off
    // in its last `finally`, a failed load's too, a counter that won't a
    // finding.
    expect(body).toMatch(
      /if \(delayMs > 0\) await counterDelay\(delayMs\);\n\s*if \(!\(await quiet\(\)\)\)/,
    );
    expect(body).toMatch(
      /\} finally \{[\s\S]*if \(delayMs > 0\) \{\n\s*await counterDelay\(0\)\.catch\(\(error: Error\) => \{\n\s*findings\.push\([\s\S]*?appendFindings\(/,
    );
    expect(body).toMatch(
      /\} finally \{\n(\s*\/\/.*\n)*\s*if \(before !== null && !counted\) \{\n\s*const since = await findingsSince\(\s*before\.lastId,\s*windowStart,\s*options\.refreshes,?\s*\);\n\s*findings\.push\(\.\.\.since\);\n\s*\}[\s\S]*appendFindings\(/,
    );
    // Only collect.ts appends (run.ts writes the file), so nothing is kept
    // twice, and a page that isn't measured keeps its findings through
    // `onGuardedPage`, as the station's lock does.
    const others = readdirSync(__dirname).filter(
      (file) =>
        file.endsWith(".ts") &&
        !file.endsWith(".test.ts") &&
        !["collect.ts", "run.ts"].includes(file),
    );
    expect(others).toEqual(
      expect.arrayContaining([
        "setup.measure.ts",
        "pay.measure.ts",
        "screens.measure.ts",
        "screen-run.ts",
        "put-back.ts",
        "test.ts",
      ]),
    );
    for (const file of others) {
      expect(readFileSync(join(__dirname, file), "utf8"), file).not.toContain(
        "appendFindings",
      );
    }
    const setup = readFileSync(join(__dirname, "setup.measure.ts"), "utf8");
    expect(setup).toContain("await onGuardedPage(");
    expect(setup).not.toMatch(/browser\.newContext\(|context\.route\(/);
  });

  it("refuses and hears every load through the same route and listeners, and waits for the screen's actions", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    const body = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("export async function benchmark("),
    );
    expect(body).toContain(
      "routeFor(findings, { holding: () => holding, held, counts: heldCounts })",
    );
    // The load's held counts are taken before the press holds its own.
    const load = body.slice(0, body.indexOf("async function interact("));
    expect(load).toMatch(
      /const heldAtLoad = \{ \.\.\.heldCounts \};\n[\s\S]*?interaction = await interact\(/,
    );
    expect(load).toContain("held: heldAtLoad,");
    expect(load).not.toContain("held: heldCounts");
    expect(body).toContain("hear(page, findings, () => listening);");
    expect(body).toContain(
      "await context.addInitScript(readyScript(options.ready));",
    );
    // The actions answered before the counter is asked to be quiet, and
    // the window's calls split at the first one.
    expect(body).toMatch(
      /waitForLoadState\("load"[\s\S]*?actionsAnswered\(actions, options\.ready\.actions, [\d_]+\)[\s\S]*?await quiet\(\)[\s\S]*?const windowEnd = Date\.now\(\);/,
    );
    expect(body).toContain(
      "const split = splitAtAction(records, actions[0]?.at ?? null);",
    );
    expect(body).toContain(
      "const supabase = supabaseOf(split.render, split.afterMount);",
    );
    // The actions are heard from before the page is opened, while the load
    // holds: without them the split puts the action's calls in the render's.
    expect(body).toMatch(
      /const actions: Sent\[\] = \[\];\n\s*page\.on\("request", \(request\) => \{\n\s*if \(holding && isServerAction\(request\.method\(\), request\.headers\(\)\)\) \{\n\s*actions\.push\(\{ at: Date\.now\(\), request \}\);\n\s*\}\n\s*\}\);/,
    );
    const goto = body.indexOf("await page.goto(options.path");
    expect(goto).toBeGreaterThan(0);
    expect(body.indexOf('page.on("request"')).toBeLessThan(goto);
    // A page that isn't measured takes the same route and listeners.
    const guarded = source.slice(
      source.indexOf("export async function onGuardedPage<"),
      source.indexOf("/** An action the page sent"),
    );
    expect(guarded).toContain(
      'context.route("**/*", routeFor(options.findings))',
    );
    expect(guarded).toContain("hear(page, options.findings);");
  });

  it("times the writes to the frame the screen shows them, not to an assertion's retries", () => {
    const setup = readFileSync(join(__dirname, "setup.measure.ts"), "utf8");
    expect(setup).toContain('{ polling: "raf", timeout }');
    expect(setup).toMatch(
      /await close\.click\(\);\n\s*await untilShown\(page, statusShown, done, [\d_]+\);\n\s*const ms = Date\.now\(\) - started;/,
    );
    expect(setup).toMatch(
      /\.click\(\);\n\s*await untilShown\(page, stationShown, words\.code\.qrLabel, [\d_]+\);\n\s*const ms = Date\.now\(\) - started;/,
    );
    expect(setup).not.toMatch(/toBeVisible\(\{ timeout/);
  });
});

describe("what the browser says of a load, and the press after it (part 2a)", () => {
  it("reads CLS as its largest session window, leaving out shifts right after an input", () => {
    expect(clsOf([])).toBe(0);
    // Three shifts within a second of each other are one window.
    expect(
      clsOf([
        { value: 0.05, startTime: 100, hadRecentInput: false },
        { value: 0.05, startTime: 900, hadRecentInput: false },
        { value: 0.02, startTime: 1_500, hadRecentInput: false },
      ]),
    ).toBe(0.12);
    // A gap of more than a second starts a new one; the larger counts.
    expect(
      clsOf([
        { value: 0.05, startTime: 100, hadRecentInput: false },
        { value: 0.2, startTime: 3_000, hadRecentInput: false },
        { value: 0.3, startTime: 3_500, hadRecentInput: true },
      ]),
    ).toBe(0.2);
    // A window is at most 5 s long, however close its shifts.
    const steady = Array.from({ length: 12 }, (_, i) => ({
      value: 0.01,
      startTime: i * 900,
      hadRecentInput: false,
    }));
    expect(clsOf(steady)).toBe(0.06);
  });

  it("counts the long tasks inside the 5 s after ready, each cut to the window", () => {
    const tasks = [
      { startTime: 900, duration: 200 }, // 100 of it after ready at 1,000
      { startTime: 2_000, duration: 120 },
      { startTime: 5_950, duration: 100 }, // 50 of it before 6,000
      { startTime: 7_000, duration: 300 }, // after the window
    ];
    expect(longTasksIn(tasks, 1_000, LONG_TASK_WINDOW_MS)).toBe(270);
    expect(longTasksIn([], 1_000, LONG_TASK_WINDOW_MS)).toBe(0);
    expect(LONG_TASK_WINDOW_MS).toBe(5_000);
  });

  it("takes the press's largest Event Timing duration, no number when the browser reported none", () => {
    const events = [
      { startTime: 50, duration: 400 }, // before the press: the load's
      { startTime: 1_200, duration: 48 },
      { startTime: 1_210, duration: 136 },
    ];
    expect(eventMsOf(events, 1_000)).toBe(136);
    // Never 0, which the bands would read as a fine press.
    expect(eventMsOf(events, 2_000)).toBeNull();
    expect(eventMsOf([], 0)).toBeNull();
  });

  it("leaves a note when Event Timing never reported the press, or its wait failed, and none when it did", () => {
    expect(eventsNote(true)).toBeNull();
    expect(eventsNote(false)).toBe(
      "Event Timing reported no entry of the press within 1 s of its result, so it has no INP",
    );
    expect(
      eventsNote(new Error("page.evaluate: Target closed\n    at x.ts:1")),
    ).toBe(
      "The wait for Event Timing failed, so the press has no INP: page.evaluate: Target closed",
    );
  });

  describe("waits in the page for Event Timing to report the press, which it does a frame or more after its result", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
      vi.setSystemTime(10_000);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    });

    type Timed = { startTime: number; duration: number };

    /**
     * `eventsSettled` as Playwright sends it, compiled from its source: a
     * name it took from this module would throw here as in the page, where
     * only the page's globals are.
     */
    const inPage = new Function(
      `return (${eventsSettled.toString()})`,
    )() as typeof eventsSettled;

    /** A page of frames every 16 ms, whose observer gets its entries when `deliver` says. */
    const page = (pressAt: number | null, events: Timed[] = []) => {
      const vitals = { pressAt, events: [...events] };
      vi.stubGlobal("window", { __vitals: vitals });
      vi.stubGlobal("performance", { now: () => Date.now() });
      vi.stubGlobal("requestAnimationFrame", (frame: (at: number) => void) =>
        setTimeout(() => frame(Date.now()), 16),
      );
      return {
        vitals,
        deliver: (ms: number, entry: Timed) => {
          setTimeout(() => vitals.events.push(entry), ms);
        },
      };
    };

    it("until the press's entry came, a frame late, and then reads it", async () => {
      // Pressed 30 ms ago; its result painted, its entry three frames on.
      const { vitals, deliver } = page(9_970);
      deliver(50, { startTime: 9_966, duration: 120 });
      const settled = inPage({
        since: 9_960,
        waitMs: EVENTS_WAIT_MS,
      });
      expect((await settledBy(settled, 40)).settled).toBe(false);
      expect(eventMsOf(vitals.events, 9_960)).toBeNull();
      expect(await settledBy(settled, 30)).toEqual({
        settled: true,
        value: true,
      });
      expect(eventMsOf(vitals.events, 9_960)).toBe(120);
    });

    it("waits out two frames and a task first, even with an entry there", async () => {
      const { vitals } = page(9_970, [{ startTime: 9_966, duration: 24 }]);
      const settled = inPage({ since: 9_960, waitMs: EVENTS_WAIT_MS });
      expect((await settledBy(settled, 20)).settled).toBe(false);
      expect((await settledBy(settled, 20)).settled).toBe(true);
      expect(eventMsOf(vitals.events, 9_960)).toBe(24);
    });

    it("of a press of two steps, until its last step's entry came, not its first's", async () => {
      // The first step's entry ended before the second step's first event.
      const { vitals, deliver } = page(9_990, [
        { startTime: 9_900, duration: 40 },
      ]);
      deliver(80, { startTime: 9_988, duration: 64 });
      const settled = inPage({ since: 9_880, waitMs: EVENTS_WAIT_MS });
      expect((await settledBy(settled, 60)).settled).toBe(false);
      expect((await settledBy(settled, 40)).value).toBe(true);
      expect(eventMsOf(vitals.events, 9_880)).toBe(64);
    });

    it("up to its wait when none comes, and says so", async () => {
      const { vitals } = page(9_970);
      const settled = inPage({ since: 9_960, waitMs: EVENTS_WAIT_MS });
      expect((await settledBy(settled, EVENTS_WAIT_MS - 100)).settled).toBe(
        false,
      );
      expect(await settledBy(settled, 200)).toEqual({
        settled: true,
        value: false,
      });
      expect(eventMsOf(vitals.events, 9_960)).toBeNull();
      expect(EVENTS_WAIT_MS).toBe(1_000);
    });
  });

  it("times a press of two steps from its second, forgetting the first step's event in the page", async () => {
    const vitals = { pressAt: 1_200 as number | null, shownAt: null };
    vi.stubGlobal("window", { __vitals: vitals });
    try {
      const page = { evaluate: async (fn: () => void) => fn() };
      await timeFromNextPress(page as unknown as Page);
      expect(vitals.pressAt).toBeNull();
      // A page without the init script is left as it is.
      vi.stubGlobal("window", {});
      await expect(
        timeFromNextPress(page as unknown as Page),
      ).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("reads back why a press was not measured from its load's note, and takes a press only where a sample measured it", () => {
    const note = notPressedNote(
      "scan",
      "press",
      "the circle punches without a code here",
    );
    expect(notPressedIn(["Supabase was never quiet", note], "scan")).toEqual({
      interaction: "scan",
      stage: "press",
      why: "the circle punches without a code here",
    });
    expect(
      notPressedIn(
        [notPressedNote("older", "shown", "Timeout 60000ms exceeded.")],
        "older",
      ),
    ).toMatchObject({ stage: "shown", why: "Timeout 60000ms exceeded." });
    // Another press's note is not this one's.
    expect(notPressedIn([note], "older")).toBeNull();
    // The press's stage until it returns, then its result's.
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    expect(source).toMatch(
      /await interaction\.press\(page\);\n\s*stage = "shown";\n\s*await page\.waitForFunction\(/,
    );
    expect(source).toMatch(
      /load\.notes\.push\(\n\s*notPressedNote\(\n\s*interaction\.name,\n\s*stage,/,
    );
    const measured = {
      name: "scan",
      eventMs: 40,
      shownMs: 120,
      requests: 0,
      waves: 0,
      cuts: [],
      rsc: null,
    };
    expect(
      pressOf(
        [
          { interaction: null, notes: [note] },
          { interaction: measured, notes: [] },
        ],
        "scan",
      ),
    ).toEqual({ interaction: "scan", notPressed: null });
    expect(pressOf([{ interaction: null, notes: [note] }], "scan")).toEqual({
      interaction: null,
      notPressed: {
        interaction: "scan",
        stage: "press",
        why: "the circle punches without a code here",
      },
    });
    // No note: not measured all the same, with nothing more to say.
    expect(pressOf([{ interaction: null, notes: [] }], "scan")).toEqual({
      interaction: null,
      notPressed: { interaction: "scan", stage: "press", why: "" },
    });
    // A width with no press to make has neither.
    expect(pressOf([{ interaction: null, notes: [] }], null)).toEqual({
      interaction: null,
      notPressed: null,
    });
  });

  it("reads CDP's metrics in the result's units: counts, bytes, and seconds as ms", () => {
    expect(
      cdpMetricsOf([
        { name: "Nodes", value: 41_230 },
        { name: "JSHeapUsedSize", value: 52_428_800 },
        { name: "ScriptDuration", value: 1.2345 },
        { name: "LayoutDuration", value: 0.25 },
        { name: "RecalcStyleDuration", value: 0.1 },
        { name: "Documents", value: 3 },
      ]),
    ).toEqual({
      nodes: 41_230,
      heapBytes: 52_428_800,
      scriptMs: 1_235,
      layoutMs: 250,
      styleMs: 100,
    });
    expect(cdpMetricsOf([])).toEqual({
      nodes: 0,
      heapBytes: 0,
      scriptMs: 0,
      layoutMs: 0,
      styleMs: 0,
    });
  });

  it("slows the cheaper phone at 6× on the same network, and each kind of sample takes its throttle", () => {
    expect(PHONE_THROTTLE_6X).toEqual({ ...PHONE_THROTTLE, cpu: 6 });
    expect(throttleOf("throttled")).toBe(PHONE_THROTTLE);
    expect(throttleOf("throttled6")).toBe(PHONE_THROTTLE_6X);
    expect(throttleOf("warm")).toBeNull();
    expect(throttleOf("cold")).toBeNull();
  });

  it("tells a navigation's RSC answer from a prefetch's", () => {
    expect(isNavigationRsc({ rsc: "1" })).toBe(true);
    expect(isNavigationRsc({ rsc: "1", "next-router-prefetch": "1" })).toBe(
      false,
    );
    expect(
      isNavigationRsc({ rsc: "1", "next-router-segment-prefetch": "/_tree" }),
    ).toBe(false);
    expect(isNavigationRsc({})).toBe(false);
  });

  it("knows the result of a press in the page: where, how many, what it says, committed", () => {
    type Fake = {
      textContent: string;
      checkVisibility: () => boolean;
      mounted: boolean;
    };
    const el = (text: string, mounted = true, visible = true): Fake => ({
      textContent: text,
      checkVisibility: () => visible,
      mounted,
    });
    const run = (
      spec: Parameters<typeof shownScript>[0],
      before: Parameters<typeof shownScript>[1],
      found: Fake[],
      here = "/schedule",
    ) => {
      // A poll after the first, which is never taken (below).
      const page: { __vitals: { shownAt: number | null; polls: number } } = {
        __vitals: { shownAt: null, polls: 1 },
      };
      const shown = new Function(
        "window",
        "document",
        "location",
        "performance",
        `return ${shownScript(spec, before)}`,
      )(
        page,
        { querySelectorAll: () => found },
        {
          pathname: here.split("?")[0],
          search: here.includes("?") ? `?${here.split("?")[1]}` : "",
        },
        { now: () => 1_234 },
      ) as boolean;
      return { shown, at: page.__vitals.shownAt };
    };
    // `fiberMounted` reads React's fiber, which a fake node lacks: the
    // check's own source is run with a stand-in for it.
    const mounted = (element: object) =>
      (element as { mounted?: boolean }).mounted === true;
    const real = shownNow;
    const check = (
      spec: Parameters<typeof shownNow>[0],
      before: Parameters<typeof shownNow>[1],
      found: Fake[],
      here = "/schedule",
      page = { __vitals: { shownAt: null as number | null, polls: 1 } },
    ) => {
      const shown = new Function(
        "window",
        "document",
        "location",
        "performance",
        "spec",
        "before",
        "mounted",
        `return (${real.toString()})(spec, before, mounted)`,
      )(
        page,
        { querySelectorAll: () => found },
        {
          pathname: here.split("?")[0],
          search: here.includes("?") ? `?${here.split("?")[1]}` : "",
        },
        { now: () => 1_234 },
        spec,
        before,
        mounted,
      ) as boolean;
      return { shown, at: page.__vitals.shownAt };
    };
    const none = { count: 0, text: "" };
    expect(check({ selector: "a" }, none, [el("x")])).toEqual({
      shown: true,
      at: 1_234,
    });
    // Playwright's first ask comes at once, between frames, before the
    // frame that paints what it sees: never taken, shown as it may be. The
    // next, a frame's, is, with that frame's time.
    const fresh = { __vitals: { shownAt: null as number | null, polls: 0 } };
    expect(
      check({ selector: "a" }, none, [el("x")], "/schedule", fresh),
    ).toEqual({ shown: false, at: null });
    expect(
      check({ selector: "a" }, none, [el("x")], "/schedule", fresh),
    ).toEqual({ shown: true, at: 1_234 });
    expect(fresh.__vitals.polls).toBe(2);
    // Not yet committed, not visible, or nothing there.
    expect(check({ selector: "a" }, none, [el("x", false)]).shown).toBe(false);
    expect(check({ selector: "a" }, none, [el("x", true, false)]).shown).toBe(
      false,
    );
    expect(check({ selector: "a" }, none, []).shown).toBe(false);
    // Another screen: only once the address is the one asked for.
    expect(
      check({ selector: "a", at: "/team/5ca1e300" }, none, [el("x")], "/team")
        .shown,
    ).toBe(false);
    expect(
      check(
        { selector: "a", at: "/notifications?before=" },
        none,
        [el("x")],
        "/notifications?before=2026",
      ).shown,
    ).toBe(true);
    // More than before (older messages), a text, a text that changed.
    const two = [el("a"), el("b")];
    expect(
      check({ selector: "a", more: true }, { count: 2, text: "b" }, two).shown,
    ).toBe(false);
    expect(
      check({ selector: "a", more: true }, { count: 1, text: "a" }, two).shown,
    ).toBe(true);
    expect(
      check({ selector: "a", text: "השבוע הבא" }, none, [el("השבוע")]).shown,
    ).toBe(false);
    expect(
      check({ selector: "a", text: "השבוע הבא" }, none, [el(" השבוע  הבא ")])
        .shown,
    ).toBe(true);
    expect(
      check({ selector: "a", changed: true }, { count: 1, text: "x" }, [
        el("x"),
      ]).shown,
    ).toBe(false);
    expect(
      check({ selector: "a", changed: true }, { count: 1, text: "x" }, [
        el("y"),
      ]).shown,
    ).toBe(true);
    expect(check({ selector: "a", min: 3 }, none, two).shown).toBe(false);
    // And the script `waitForFunction` asks is that source, with React's
    // own check beside it: a node without a fiber is never shown.
    expect(run({ selector: "a" }, none, [el("x")]).shown).toBe(false);
  });

  it("sends its init script and its check as sources that compile", () => {
    expect(() => new Function(vitalsScript())).not.toThrow();
    // The wait for Event Timing too, which the fake page runs from its source.
    expect(
      () => new Function(`return (${eventsSettled.toString()})`),
    ).not.toThrow();
    // Each press counts its polls from none.
    expect(vitalsScript()).toMatch(/polls: 0\b/);
    expect(
      () =>
        new Function(
          `return ${shownScript({ selector: '[role="dialog"] li', at: "/x" }, { count: 0, text: "" })}`,
        ),
    ).not.toThrow();
    // The observers it keeps, and the press's first event, on the page.
    const source = vitalsScript();
    for (const type of [
      "largest-contentful-paint",
      "layout-shift",
      "longtask",
      '"event"',
      "durationThreshold: 16",
      "pointerdown",
    ]) {
      expect(source, type).toContain(type);
    }
  });

  it("reads the vitals, CDP and the press in every load, and waits out the 5 s after ready only when throttled", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    const body = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("export async function benchmark("),
    );
    expect(body).toContain("await context.addInitScript(vitalsScript());");
    expect(body).toMatch(
      /const perf = await context\.newCDPSession\(page\)[\s\S]*?Performance\.enable[\s\S]*?await page\.goto\(options\.path/,
    );
    // The long tasks' wait between the actions and the quiet moment, under a throttle only.
    expect(body).toMatch(
      /actionsAnswered\([\s\S]*?const waitedLongTasks =\n\s*options\.throttle !== undefined &&\n\s*options\.throttle !== null &&[\s\S]*?LONG_TASK_WINDOW_MS[\s\S]*?await quiet\(\)/,
    );
    // The press after the load's calls are counted, sync and prefetches
    // still held through it, and let go before a write.
    expect(body).toMatch(
      /counted = true;\n[\s\S]*?interaction = await interact\(page, options\.interaction,[\s\S]*?holding = false;\n\s*if \(options\.after\)/,
    );
    // The press's own calls fail the run on a refresh or a 5xx, as the load's do.
    const interact = source.slice(
      source.indexOf("async function interact("),
      source.indexOf("/** The fixed script's median of five"),
    );
    expect(interact).toContain(
      "load.findings.push(...counterFindings(calls));",
    );
    expect(interact).toMatch(
      /for \(const route of load\.held\.splice\(0\)\) await route\.abort\(\)/,
    );
    expect(interact).toContain('polling: "raf"');
  });

  it("hears the press as the load is heard, and waits for its Event Timing and its server actions before the context closes", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    const load = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("async function interact("),
    );
    const interact = source.slice(
      source.indexOf("async function interact("),
      source.indexOf("/** The fixed script's median of five"),
    );
    // A page or console error or a 5xx during the press is a finding: the
    // load's listening, turned on for the press and off after it.
    expect(load).toMatch(
      /listen: \(on\) => \{\n\s*listening = on;\n\s*\},\n\s*\}\);/,
    );
    expect(interact).toMatch(
      /load\.listen\(true\);\n\s*let stage: NotPressed\["stage"\] = "press";\n\s*try \{\n\s*await interaction\.press\(page\);/,
    );
    expect(interact).toMatch(/\} finally \{\n\s*load\.listen\(false\);/);
    // Its server actions heard from before the press, and its polls
    // counted from none.
    const onRequest = interact.indexOf('page.on("request", onRequest);');
    expect(onRequest).toBeGreaterThan(0);
    expect(onRequest).toBeLessThan(
      interact.indexOf("await interaction.press(page);"),
    );
    expect(interact).toMatch(/state\.polls = 0;/);
    expect(interact).toMatch(
      /\} finally \{\n[\s\S]*?page\.off\("request", onRequest\);/,
    );
    // Once its result shows: Event Timing's entry, awaited (without it the
    // numbers are read before the entry came), then the actions it sent
    // answered (as many as it expects, the group's read), then the quiet
    // moment, all before the numbers are read.
    expect(interact).toMatch(
      /await page\.waitForFunction\(\n\s*shownScript\(interaction\.shown, before\),[\s\S]*?await page\s*\.evaluate\(eventsSettled, \{ since: pressFrom, waitMs: EVENTS_WAIT_MS \}\)[\s\S]*?await actionsAnswered\(sent, expected, [\d_]+\)[\s\S]*?await quiet\(\)[\s\S]*?const times = await page\.evaluate\(/,
    );
    // An entry that never came, or a wait that failed, leaves a note.
    expect(interact).toMatch(
      /const reported = await page\s*\.evaluate\(eventsSettled, [^)]*\)\s*\.catch\(\(error: Error\) => error\);\n\s*const unreported = eventsNote\(reported\);\n\s*if \(unreported !== null\) load\.notes\.push\(unreported\);/,
    );
    expect(interact).toContain("const expected = interaction.actions ?? 0;");
    // A press that failed still has what it sent answered, and its calls
    // read: a refresh, a 5xx or a silent cut in them is a finding all the same.
    expect(interact).toMatch(
      /notPressedNote\([\s\S]*?\);\n(\s*\/\/.*\n)*\s*await actionsAnswered\(sent, 0, [\d_]+\);\n(\s*\/\/.*\n)*\s*load\.findings\.push\(\n\s*\.\.\.counterFindings\(await callsSince\(start\.lastId, startedAt\)\),\n\s*\);\n\s*return null;/,
    );
    // Each collector keeps its calls' cuts, as the page lists them.
    const collector = (from: string, to: string) =>
      source.slice(source.indexOf(from), source.indexOf(to));
    for (const [from, to] of [
      ["async function syncCall(", "export const listPollUrl"],
      [
        "async function measurePrefetches(",
        "export async function measureLoad(",
      ],
      ["async function interact(", "/** The fixed script's median of five"],
    ] as const) {
      const body = collector(from, to);
      expect(body.length, from).toBeGreaterThan(0);
      expect(body, from).toContain("findings.push(...counterFindings(calls));");
      expect(body, from).toMatch(/\n\s*cuts: calls\.cuts,\n/);
    }
    expect(interact).toContain("eventMs: eventMsOf(times.events, pressFrom),");
  });
});

/** A promise that never settles: an answer, or a body's end, that never comes. */
const never = <T>() => new Promise<T>(() => {});

/** A server action as `actionsAnswered` reads it, answered as `end` says. */
function action(
  end: "answered" | "no answer" | "never answered" | "rejected" | Error | null,
): ActionRequest {
  if (end === "no answer") return { response: () => Promise.resolve(null) };
  if (end === "never answered") return { response: () => never() };
  if (end === "rejected") {
    return { response: () => Promise.reject(new Error("Target closed")) };
  }
  // Playwright's `finished()` resolves on requestFinished alone, so a body
  // that fails after its headers never resolves: `null` here.
  const finished =
    end === "answered"
      ? () => Promise.resolve(null)
      : end === null
        ? () => never<Error | null>()
        : () => Promise.resolve(end);
  return { response: () => Promise.resolve({ finished }) };
}

const sent = (...requests: ActionRequest[]): Sent[] =>
  requests.map((request, i) => ({ at: i, request }));

/** Whether `promise` settled once the fake clock ran on by `ms`, and with what. */
async function settledBy<T>(promise: Promise<T>, ms: number) {
  const state: { settled: boolean; value?: T } = { settled: false };
  promise.then((value) => {
    state.settled = true;
    state.value = value;
  });
  await vi.advanceTimersByTimeAsync(ms);
  return state;
}

describe("the screen's server actions, once it is up", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("knows a server action by its POST and Next's header, nothing else", () => {
    expect(isServerAction("POST", { "next-action": "7f3a9c" })).toBe(true);
    expect(isServerAction("POST", { "next-action": "" })).toBe(true);
    expect(isServerAction("GET", { "next-action": "7f3a9c" })).toBe(false);
    expect(isServerAction("POST", {})).toBe(false);
    expect(isServerAction("POST", { "next-router-prefetch": "1" })).toBe(false);
  });

  it("waits for the action the screen sends, and is true once it is answered in full", async () => {
    const actions: Sent[] = [];
    const waiting = actionsAnswered(actions, 1, 30_000);
    expect((await settledBy(waiting, 2_000)).settled).toBe(false);
    actions.push({ at: Date.now(), request: action("answered") });
    expect(await settledBy(waiting, 100)).toEqual({
      settled: true,
      value: true,
    });
  });

  it("is false when no action is sent, after the whole wait and not before", async () => {
    const waiting = actionsAnswered([], 1, 30_000);
    expect((await settledBy(waiting, 29_000)).settled).toBe(false);
    expect(await settledBy(waiting, 1_100)).toEqual({
      settled: true,
      value: false,
    });
    // A screen that sends none is answered at once.
    expect(await settledBy(actionsAnswered([], 0, 30_000), 0)).toEqual({
      settled: true,
      value: true,
    });
  });

  it("waits for every action sent by then, more than it expected too", async () => {
    expect(
      await settledBy(
        actionsAnswered(
          sent(action("answered"), action("answered")),
          1,
          30_000,
        ),
        0,
      ),
    ).toEqual({ settled: true, value: true });
    const second = actionsAnswered(
      sent(action("answered"), action("never answered")),
      1,
      30_000,
    );
    expect((await settledBy(second, 29_000)).settled).toBe(false);
    expect(await settledBy(second, 1_100)).toEqual({
      settled: true,
      value: false,
    });
  });

  it("is false on an action with no answer, an answer that failed, or a body that failed", async () => {
    for (const end of [
      "no answer",
      "rejected",
      new Error("aborted"),
    ] as const) {
      expect(
        await settledBy(actionsAnswered(sent(action(end)), 1, 30_000), 0),
        String(end),
      ).toEqual({ settled: true, value: false });
    }
  });

  it("stops at its deadline on a body that never ends, and says it wasn't answered", async () => {
    const waiting = actionsAnswered(sent(action(null)), 1, 30_000);
    expect((await settledBy(waiting, 29_000)).settled).toBe(false);
    expect(await settledBy(waiting, 1_100)).toEqual({
      settled: true,
      value: false,
    });
  });
});

describe("one load at a time", () => {
  it("refuses a run of any other number of workers than one", () => {
    expect(() => oneLoadAtATime(1)).not.toThrow();
    expect(() => oneLoadAtATime(3)).toThrow(
      "The measuring run takes one worker, not 3",
    );
    expect(() => oneLoadAtATime(2)).toThrow("counter window");
  });
});

describe("a load that fails while it waits to be ready", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(100_000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const answer = (id: number, status: number, start: number) =>
    call({ id, status, path: "/rest/v1/time_entries", start, end: start + 10 });

  it("knows the answers that end it: its document's, or a navigation's RSC, of 500 or more", () => {
    expect(failsTheLoad(500, "document", {})).toBe(true);
    expect(failsTheLoad(503, "fetch", { rsc: "1" })).toBe(true);
    // A prefetch is held, and any other 5xx is a finding, not the end.
    expect(
      failsTheLoad(500, "fetch", { rsc: "1", "next-router-prefetch": "1" }),
    ).toBe(false);
    expect(failsTheLoad(500, "script", {})).toBe(false);
    expect(failsTheLoad(499, "document", {})).toBe(false);
    expect(failsTheLoad(200, "document", {})).toBe(false);
  });

  it("ends on Supabase's first answer of 500 or more since the load began, asking from the last record seen", async () => {
    const asked: number[] = [];
    const answers = [
      [answer(11, 200, 100_100)],
      // Before the load began: not its own.
      [answer(12, 500, 99_000)],
      [answer(13, 404, 100_900), answer(14, 504, 101_000)],
    ];
    const failed = failedBeforeReady({
      heard: () => null,
      records: async (after) => {
        asked.push(after);
        return answers.shift() ?? [];
      },
      after: 10,
      since: 100_000,
      waiting: () => true,
    });
    // A load ready inside the first second never asks.
    expect((await settledBy(failed, FAILED_POLL_MS - 1)).settled).toBe(false);
    expect(asked).toEqual([]);
    expect((await settledBy(failed, 1)).settled).toBe(false);
    expect((await settledBy(failed, FAILED_POLL_MS)).settled).toBe(false);
    expect(await settledBy(failed, FAILED_POLL_MS)).toEqual({
      settled: true,
      value: "Supabase answered 504 to table:time_entries",
    });
    expect(asked).toEqual([10, 11, 12]);
    expect(FAILED_POLL_MS).toBe(1_000);
  });

  it("ends on its document's 5xx as it was heard, and asks a counter that couldn't answer again", async () => {
    let heard: string | null = null;
    let asks = 0;
    const failed = failedBeforeReady({
      heard: () => heard,
      records: async () => {
        asks += 1;
        throw new Error("The counter answered 500 for /__counter/records");
      },
      after: 0,
      since: 100_000,
      waiting: () => true,
    });
    expect((await settledBy(failed, 2 * FAILED_POLL_MS)).settled).toBe(false);
    expect(asks).toBe(2);
    heard = "500 from /clock/pay";
    expect(await settledBy(failed, FAILED_POLL_MS)).toEqual({
      settled: true,
      value: "500 from /clock/pay",
    });
  });

  it("ends nothing on Supabase answers under 500, and stops once the load is ready", async () => {
    let waiting = true;
    let asks = 0;
    const failed = failedBeforeReady({
      heard: () => null,
      records: async () => {
        asks += 1;
        return [answer(1, 200, 100_100), answer(2, 401, 100_200)];
      },
      after: 0,
      since: 100_000,
      waiting: () => waiting,
    });
    expect((await settledBy(failed, 3 * FAILED_POLL_MS)).settled).toBe(false);
    waiting = false;
    expect(await settledBy(failed, FAILED_POLL_MS)).toEqual({
      settled: true,
      value: null,
    });
    expect(asks).toBe(3);
  });

  it("says in its error what it heard by then, each once, and what Supabase still owed it", () => {
    expect(
      heardBeforeReady(
        [
          "Console error: Error: Minified React error #441",
          "Console error: Error: Minified React error #441",
          "2 Supabase answers of 500 or more",
        ],
        0,
      ),
    ).toBe(
      "heard: Console error: Error: Minified React error #441; 2 Supabase answers of 500 or more; 0 Supabase calls unanswered",
    );
    // Only slow: nothing heard, calls still out.
    expect(heardBeforeReady([], 1)).toBe(
      "nothing heard; 1 Supabase call unanswered",
    );
    expect(heardBeforeReady([], null)).toBe(
      "nothing heard; the counter could not say which Supabase calls were unanswered",
    );
  });
});

describe("how long a load may take before it is never ready", () => {
  const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
  const load = source.slice(
    source.indexOf("export async function measureLoad("),
    source.indexOf("async function interact("),
  );

  it("keeps the ready timeouts in one place, above the slowest loads that became ready at 300", () => {
    // Last month's pay at about 51 s on the tablet and the desktop, this
    // month's at about 68 s on the throttled phone (run 46235220229), the
    // accountant's Today at about 86 s on the desktop (run 46241127751).
    expect(READY_TIMEOUT_MS).toEqual({ warm: 120_000, throttled: 180_000 });
    expect(load).toMatch(
      /const timeout =\n\s*options\.timeoutMs \?\?\n\s*\(options\.throttle \? READY_TIMEOUT_MS\.throttled : READY_TIMEOUT_MS\.warm\);/,
    );
  });

  it("races the ready wait against the load's hard failures, and its error names the query and what it heard", () => {
    // The page's answers heard from before it is opened, while it waits.
    const goto = load.indexOf("await page.goto(options.path");
    expect(goto).toBeGreaterThan(0);
    expect(load).toMatch(
      /page\.on\("response", \(response\) => \{\n\s*if \(\n\s*waitingForReady &&\n\s*failedAnswer === null &&\n\s*failsTheLoad\(/,
    );
    expect(load.indexOf("failsTheLoad(")).toBeLessThan(goto);
    const waiting = load.indexOf("waitingForReady = true;");
    expect(waiting).toBeGreaterThan(0);
    expect(waiting).toBeLessThan(goto);
    // Ready, its timeout or a failure, whichever comes first; the watch
    // stops with it.
    expect(load).toMatch(
      /const failed = failedBeforeReady\(\{\n\s*heard: \(\) => failedAnswer,\n\s*records: counterRecords,\n\s*after: before\.lastId,\n\s*since: windowStart,\n\s*waiting: \(\) => waitingForReady,\n\s*\}\);\n\s*const notReady = await Promise\.race\(\[\n\s*page\n\s*\.waitForFunction\([\s\S]*?\{ timeout, polling: 100 \},?\n\s*\)\n\s*\.then\([\s\S]*?\),\n\s*failed\.then\([\s\S]*?`failed before it was ready: \$\{failure\}`,?\n\s*\),?\n\s*\]\)\.finally\(\(\) => \{\n\s*waitingForReady = false;\n\s*\}\);\n\s*if \(notReady !== null\) \{/,
    );
    // The error: the URL with its query, and what it had heard by then
    // with the counter's findings since it began (the path alone is
    // checked for a sign-out).
    expect(load).toMatch(
      /\.\.\.\(await findingsSince\(\s*before\.lastId,\s*windowStart,\s*options\.refreshes,?\s*\)\),/,
    );
    expect(load).toContain(
      [
        "`$",
        "{options.path} $",
        "{notReady} (at $",
        "{at}$",
        "{url.search}); $",
        "{heardBeforeReady(heard, unanswered)}`",
      ].join(""),
    );
    expect(load).toContain("if (signedOut(at)) {");
  });
});

describe("part 2b after review: the chat's poll, the statements' window, and a due load that fails", () => {
  /** The counter, stood in: quiet, or never (`inFlight`), with these records. */
  const counter = (records: CounterRecord[], inFlight = 0) => {
    vi.stubGlobal("fetch", async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes("/__counter/records")
          ? records
          : { lastId: 0, inFlight, lastEnd: 0, delay: 0 },
    }));
  };
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** A context whose request API answers the moved sync with this version, and any poll 204. */
  const contextAnswering = (version: string | null) => {
    const asked: string[] = [];
    const context = {
      request: {
        get: async (url: string) => {
          asked.push(url);
          const moved = url === "/chat-sync";
          const body =
            moved && version !== null
              ? JSON.stringify({ inbox: { version, rows: [] } })
              : "";
          return {
            status: () => (moved ? 200 : 204),
            body: async () => Buffer.from(body),
          };
        },
      },
    } as unknown as BrowserContext;
    return { context, asked };
  };

  it("takes the list's own poll for the version its moved answer brought, since the list first asks 30 s after it opens", async () => {
    counter([]);
    const { context, asked } = contextAnswering("v7");
    const notes: string[] = [];
    const findings: string[] = [];
    const sync = await measureSync(context, null, notes, findings);
    // The moved first, then the poll as the list sends it.
    expect(asked).toEqual(["/chat-sync", "/chat-sync?v=v7"]);
    expect(listPollUrl("v7")).toBe("/chat-sync?v=v7");
    expect(sync).toMatchObject({
      pollFrom: "moved",
      poll: { status: 204, bytes: 0 },
      moved: { status: 200 },
    });
    expect(notes).toEqual([]);
    expect(findings).toEqual([]);
  });

  it("takes the screen's own poll first when the load held one, and none when the moved answer had no version", async () => {
    counter([]);
    const held = contextAnswering("v7");
    const own = "http://127.0.0.1:3100/chat-sync?v=v6";
    const sync = await measureSync(held.context, own, [], []);
    expect(held.asked).toEqual([own, "/chat-sync"]);
    expect(sync.pollFrom).toBe("held");
    expect(sync.poll?.status).toBe(204);
    const none = contextAnswering(null);
    const nothing = await measureSync(none.context, null, [], []);
    expect(none.asked).toEqual(["/chat-sync"]);
    expect(nothing).toMatchObject({ poll: null, pollFrom: null });
    // The version read from the answer, and nothing from one that isn't.
    expect(syncVersionOf(JSON.stringify({ inbox: { version: "a" } }))).toBe(
      "a",
    );
    expect(syncVersionOf(JSON.stringify({ open: {} }))).toBeNull();
    expect(syncVersionOf("")).toBeNull();
  });

  it("never lets a failed sync bring Playwright's call log, and the session's cookie in it, into the error the job's log prints", async () => {
    counter([]);
    // As playwright-core words an API request that met a closed server:
    // the call log after the message, every header it sent in it.
    const refused = [
      "apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:3100",
      "Call log:",
      "  - → GET http://127.0.0.1:3100/chat-sync",
      "    - user-agent: Playwright",
      "    - cookie: sb-127-auth-token=base64-eyJhY2Nlc3NfdG9rZW4i; business=b",
    ].join("\n");
    const failing = (stage: "get" | "body") =>
      ({
        request: {
          get: async () => {
            if (stage === "get") throw new Error(refused);
            return {
              status: () => 200,
              body: async () => {
                throw new Error(`apiResponse.body: closed\n${refused}`);
              },
            };
          },
        },
      }) as unknown as BrowserContext;
    for (const stage of ["get", "body"] as const) {
      const error = await syncCall(failing(stage), "/chat-sync", [], []).then(
        () => null,
        (one: unknown) => one as Error,
      );
      expect(error, stage).toBeInstanceOf(Error);
      expect(error?.message, stage).toMatch(/^\/chat-sync failed: api/);
      expect(error?.cause, stage).toBeUndefined();
      for (const text of [error?.message ?? "", error?.stack ?? ""]) {
        expect(text, stage).not.toMatch(/Call log|cookie|auth-token|eyJ/);
      }
    }
    expect(withoutCallLog(new Error(refused), "/chat-sync").message).toBe(
      "/chat-sync failed: apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:3100",
    );
    // A message with its log on the same line keeps only what came before it.
    expect(withoutCallLog("timed out Call log: cookie: x", "x").message).toBe(
      "x failed: timed out",
    );
  });

  it("notes a counter never quiet before a sync, as before a load, never a finding", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(1_000_000);
    counter([], 1);
    const { context } = contextAnswering("v7");
    const notes: string[] = [];
    const findings: string[] = [];
    const measured = measureSync(context, null, notes, findings);
    // Each sync waits up to 15 s before it and 15 s after: two syncs.
    await vi.advanceTimersByTimeAsync(70_000);
    await measured;
    expect(notes).toEqual([
      "Supabase was never quiet before a sync",
      "Supabase was never quiet before a sync",
    ]);
    expect(findings).toEqual([]);
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    expect(source).not.toMatch(
      /findings\.push\(\s*"Supabase was never quiet before a sync"/,
    );
  });

  it("keeps a due load's refreshes out of its findings when it fails before they were counted, and a 5xx in", async () => {
    const refresh = call({
      path: "/auth/v1/token",
      query: "grant_type=refresh_token",
      start: 10,
      end: 20,
    });
    counter([refresh]);
    expect(await findingsSince(0, 0, "due")).toEqual([]);
    // Every other load: still its finding.
    expect(await findingsSince(0, 0)).toEqual([
      "1 session refresh inside the load",
    ]);
    counter([
      refresh,
      call({ path: "/rest/v1/shifts", status: 500, start: 11, end: 12 }),
    ]);
    expect(await findingsSince(0, 0, "due")).toEqual([
      "1 Supabase answers of 500 or more",
    ]);
  });

  it("opens the statements' window once Supabase is quiet before the page, and closes it once the numbers are taken, before the checks, the sync, the prefetches and the press", () => {
    const source = readFileSync(join(__dirname, "collect.ts"), "utf8");
    const body = source.slice(
      source.indexOf("export async function measureLoad("),
      source.indexOf("export async function benchmark("),
    );
    expect(body).toMatch(
      /notes\.push\("Supabase was never quiet before the load"\);\n\s*if \(options\.statements\) await options\.statements\.open\(\);\n\s*before = await counterState\(\);/,
    );
    const close = body.indexOf("await options.statements.close();");
    expect(close).toBeGreaterThan(body.indexOf("counted = true;"));
    for (const after of [
      "await options.onLoad(page, findings)",
      "await measureSync(",
      "await measurePrefetches(",
      "interaction = await interact(",
      "await options.after(page, findings, interaction !== null)",
    ]) {
      expect(body.indexOf(after), after).toBeGreaterThan(close);
    }
    // Every warm sample of a screen has its window, summed once all are
    // in: the rows say "warm", so no other kind is in them.
    const run = readFileSync(join(__dirname, "screen-run.ts"), "utf8");
    expect(run).toContain("const statements = statementsWindow(db, schema);");
    expect(run).toContain(
      'statements: kind === "warm" ? statements : undefined,',
    );
    expect(run).toContain("statements: statements.result(),");
    expect(run).not.toContain("readStatements(");
    expect(run).not.toContain("resetStatements(");
  });
});
