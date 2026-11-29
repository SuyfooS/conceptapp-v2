import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  brotliOf,
  CounterRecordAnswer,
  CounterRecordsAnswer,
  CounterStateAnswer,
  counterFindings,
  countTree,
  documentOf,
  domScript,
  findingLines,
  flightOf,
  heldKind,
  isRefresh,
  kindOf,
  median,
  messagesFirstKey,
  messagesSpan,
  NOT_DRAWN,
  p90,
  pageMayReach,
  rowsOf,
  serialWaves,
  supabaseOf,
} from "./collect";
import { type CounterRecord, RECORD_KEYS } from "./supabase-counter";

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
      waves: 5,
      refreshes: 1,
      errors: 1,
    });
    expect(summary.slowest).toHaveLength(5);
    expect(summary.slowest[0]).toEqual({
      name: "table:time_entries",
      ms: 299,
      status: 200,
    });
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
  });

  it("reads the counter's answers through zod, and refuses one of another shape", () => {
    expect(Object.keys(CounterRecordAnswer.shape).sort()).toEqual(
      [...RECORD_KEYS].sort(),
    );
    const record = call({ path: "/rest/v1/time_entries", start: 0, end: 5 });
    expect(CounterRecordsAnswer.parse([record])).toEqual([record]);
    expect(
      CounterStateAnswer.parse({ lastId: 3, inFlight: 0, lastEnd: 9 }),
    ).toEqual({ lastId: 3, inFlight: 0, lastEnd: 9 });
    // A 404's body, an old counter's answer, an object for a list.
    expect(() => CounterRecordsAnswer.parse({ error: "not found" })).toThrow();
    expect(() =>
      CounterRecordsAnswer.parse([{ ...record, side: "proxy" }]),
    ).toThrow();
    expect(() => CounterStateAnswer.parse({ lastId: "3" })).toThrow();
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

  it("finds the messages constant brace for brace, strings and escapes skipped", () => {
    const payload = `5:["$","$L6",null,{"locale":"he","messages":${messages},"timeZone":"Asia/Jerusalem"}]\n`;
    const span = messagesSpan(payload, "common");
    expect(span).not.toBeNull();
    expect(payload.slice(span?.start, span?.end)).toBe(messages);
    // Another "messages" (a chat's, say) isn't the constant.
    expect(messagesSpan('{"messages":{"id":1}}', "common")).toBeNull();
    expect(messagesSpan("no messages here", "common")).toBeNull();
  });

  it("puts the messages constant apart from the data, in the document's split", () => {
    const rows = Array.from(
      { length: 50 },
      (_, i) => `{"name":"נועה בדיקה ${i}","minutes":${i * 60}}`,
    ).join(",");
    const html = page([
      `5:["$","$L6",null,{"messages":${messages}}]\n`,
      `7:[${rows}]\n`,
    ]);
    const doc = documentOf(html, "common");
    expect(doc.messages?.decoded).toBe(Buffer.byteLength(messages));
    expect(doc.flight.decoded).toBe(
      doc.data.decoded + (doc.messages?.decoded ?? 0),
    );
    expect(doc.decoded).toBe(Buffer.byteLength(html));
    expect(doc.markup.decoded).toBeLessThan(doc.decoded);
    expect(doc.markup.decoded).toBeGreaterThan(0);
    expect(doc.data.brotli).toBeGreaterThan(0);
    expect(doc.data.brotli).toBeLessThan(doc.data.decoded);
  });

  it("says so when the constant isn't there", () => {
    const doc = documentOf(page(['1:["$","div"]\n']), "common");
    expect(doc.messages).toBeNull();
    expect(doc.data.decoded).toBe(doc.flight.decoded);
  });

  it("finds the constant by messages/he.json's own first key", () => {
    const key = messagesFirstKey();
    expect(key.length).toBeGreaterThan(0);
    expect(brotliOf("")).toBe(0);
  });
});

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
    // The write after a load is heard as the load was.
    expect(body).toMatch(
      /listening = true;\n\s*await options\.after\(page\);\n\s*listening = false;/,
    );
    // A load signed out midway keeps that as a finding, not only as the
    // test's failure.
    expect(body).toMatch(
      /if \(signedOut\(at\)\) \{[\s\S]*?findings\.push\(finding\);\n\s*throw new Error\(finding\);/,
    );
    // A load that failed before its calls were counted reads them in the
    // last `finally`, before the findings are kept: a refresh or a 5xx in
    // it fails the run too.
    expect(body).toMatch(
      /findings\.push\(\.\.\.counterFindings\(supabase\)\);\n\s*counted = true;/,
    );
    expect(body).toMatch(
      /\} finally \{\n(\s*\/\/.*\n)*\s*if \(before !== null && !counted\) \{\n\s*const since = await findingsSince\(before\.lastId, windowStart\);\n\s*findings\.push\(\.\.\.since\);\n\s*\}[\s\S]*appendFindings\(/,
    );
    // Nothing else appends a load's findings, so none is kept twice.
    for (const file of ["test.ts", "pay.measure.ts", "setup.measure.ts"]) {
      expect(readFileSync(join(__dirname, file), "utf8"), file).not.toContain(
        "appendFindings",
      );
    }
  });
});
