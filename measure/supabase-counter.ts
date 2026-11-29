import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import {
  Agent,
  createServer,
  type IncomingMessage,
  request,
  type ServerResponse,
} from "node:http";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The counter (docs/measure.md): a proxy on 127.0.0.1:3101 in front of the
 * local stack's API on 127.0.0.1:54321. The measuring build reaches Supabase
 * through it (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101`), the server
 * and the browser alike, so every request a screen makes is counted: one
 * line of JSON each, to a file for the artifact and in memory for the
 * harness (`/__counter/records`).
 *
 * A line holds the method, the path, the query (its tokens redacted), the
 * status, whether it was Supabase's (`answered`), the times, the bytes each
 * way and `Content-Range`. Never a header
 * (`apikey` and `Authorization` carry the local keys and the sessions) and
 * never a body: the artifact of a public repo can be downloaded by anyone
 * signed in to GitHub. Which side sent a request is read from its user
 * agent and only the side is kept.
 *
 * For the hosted estimate (part 2b), the harness can ask it to wait a
 * moment before it forwards each request (`/__counter/delay?ms=`, 0 to
 * 1,000): every Supabase call of the load then costs that much more, as a
 * round trip to a hosted project would. Each line says the delay it took.
 *
 * Run by Node itself (`node measure/supabase-counter.ts`, its types
 * stripped), so it imports nothing local: type stripping reads no tsconfig
 * aliases, and a relative import would need a `.ts` that tsc refuses.
 */

export const COUNTER_PORT = 3101;
export const SUPABASE_PORT = 54321;
const HOST = "127.0.0.1";

/** One request through the counter, as the JSONL and the harness get it. */
export type CounterRecord = {
  id: number;
  /** MEASURE_RUN_ID: which run of the harness the request belongs to. */
  run: string;
  method: string;
  path: string;
  /** The query string with `?`, its token-like values redacted; "" for none. */
  query: string;
  status: number;
  /** Epoch milliseconds, on the clock the harness reads too. */
  start: number;
  end: number;
  ms: number;
  requestBytes: number;
  /** As sent on the wire (compressed when the API compressed it). */
  responseBytes: number;
  contentRange: string | null;
  side: "server" | "browser";
  /** What the counter waited before forwarding it (ms): 0, or a hosted pass's. */
  delay: number;
  /**
   * Whether Supabase's answer reached the counter: false when the caller
   * hung up first or the connection to Supabase failed, and the status is
   * the counter's own 502, never Supabase's.
   */
  answered: boolean;
};

/** What `/__counter/state` answers: enough to wait for a quiet moment. */
export type CounterState = {
  lastId: number;
  inFlight: number;
  /** When the last request ended (epoch ms), or 0. */
  lastEnd: number;
  /** What it waits before forwarding each request now (ms). */
  delay: number;
};

/** The keys of a record: a test holds that no header or body is among them. */
export const RECORD_KEYS = [
  "id",
  "run",
  "method",
  "path",
  "query",
  "status",
  "start",
  "end",
  "ms",
  "requestBytes",
  "responseBytes",
  "contentRange",
  "side",
  "delay",
  "answered",
] as const satisfies readonly (keyof CounterRecord)[];

/** Query parameters whose values are secrets of a kind: a signed URL's token, a key. */
const SECRET_PARAMS = new Set([
  "token",
  "apikey",
  "access_token",
  "refresh_token",
  "token_hash",
  "code",
  "jwt",
]);

/** The query string, each secret-like value replaced. */
export function redactQuery(search: string): string {
  if (search === "" || search === "?") return "";
  const params = new URLSearchParams(search);
  const out = new URLSearchParams();
  for (const [key, value] of params) {
    out.append(key, SECRET_PARAMS.has(key.toLowerCase()) ? "redacted" : value);
  }
  const text = out.toString();
  return text === "" ? "" : `?${text}`;
}

/** A browser's user agent starts with Mozilla/; Node's fetch sends "node" or none. */
export function sideOf(userAgent: string | undefined): "server" | "browser" {
  return userAgent?.startsWith("Mozilla/") ? "browser" : "server";
}

/** The record of one request, from what the counter saw of it and nothing else. */
export function recordOf(seen: {
  id: number;
  run: string;
  method: string | undefined;
  url: string | undefined;
  status: number;
  start: number;
  end: number;
  requestBytes: number;
  responseBytes: number;
  contentRange: string | string[] | undefined;
  userAgent: string | undefined;
  delay?: number;
  /** Whether Supabase's answer came (its headers): true unless said. */
  answered?: boolean;
}): CounterRecord {
  const url = new URL(seen.url ?? "/", `http://${HOST}`);
  const range = Array.isArray(seen.contentRange)
    ? (seen.contentRange[0] ?? null)
    : (seen.contentRange ?? null);
  return {
    id: seen.id,
    run: seen.run,
    method: seen.method ?? "GET",
    path: url.pathname,
    query: redactQuery(url.search),
    status: seen.status,
    start: seen.start,
    end: seen.end,
    ms: seen.end - seen.start,
    requestBytes: seen.requestBytes,
    responseBytes: seen.responseBytes,
    contentRange: range,
    side: sideOf(seen.userAgent),
    delay: seen.delay ?? 0,
    answered: seen.answered ?? true,
  };
}

/** The most a pass may add to each request: a round trip, not a stall. */
export const MAX_DELAY_MS = 1_000;

/** A delay asked for (`/__counter/delay?ms=`), or null when it isn't one. */
export function delayOf(asked: string | null): number | null {
  if (asked === null || !/^\d{1,4}$/.test(asked)) return null;
  const ms = Number(asked);
  return ms <= MAX_DELAY_MS ? ms : null;
}

/** The most records kept in memory; the file keeps them all. */
const KEPT = 200_000;

export function startCounter(options: {
  port?: number;
  upstreamPort?: number;
  log: string;
  run: string;
}) {
  const port = options.port ?? COUNTER_PORT;
  const upstreamPort = options.upstreamPort ?? SUPABASE_PORT;
  mkdirSync(dirname(options.log), { recursive: true });
  writeFileSync(options.log, "");
  const records: CounterRecord[] = [];
  const state: CounterState = {
    lastId: 0,
    inFlight: 0,
    lastEnd: 0,
    delay: 0,
  };
  const agent = new Agent({ keepAlive: true, maxSockets: 64 });

  function answer(res: ServerResponse, body: unknown) {
    const text = JSON.stringify(body);
    res.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(text);
  }

  function control(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", `http://${HOST}`);
    if (url.pathname === "/__counter/state") return answer(res, state);
    if (url.pathname === "/__counter/delay") {
      const ms = delayOf(url.searchParams.get("ms"));
      if (ms === null) {
        res.writeHead(400);
        res.end();
        return;
      }
      state.delay = ms;
      return answer(res, state);
    }
    if (url.pathname === "/__counter/records") {
      const after = Number(url.searchParams.get("after") ?? 0);
      return answer(
        res,
        records.filter((record) => record.id > after),
      );
    }
    res.writeHead(404);
    res.end();
  }

  const server = createServer((req, res) => {
    if ((req.url ?? "").startsWith("/__counter/")) {
      control(req, res);
      return;
    }
    state.lastId += 1;
    const id = state.lastId;
    state.inFlight += 1;
    const start = Date.now();
    // The pass's delay as the request came: a change mid-request never
    // splits one.
    const delay = state.delay;
    let requestBytes = 0;
    let responseBytes = 0;
    // The counter's own 502 until Supabase's answer comes: kept when the
    // caller hangs up first or the connection to Supabase fails, and said
    // apart (`answered`), since it is no answer of Supabase's.
    let status = 502;
    let answered = false;
    let contentRange: string | string[] | undefined;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const end = Date.now();
      state.inFlight -= 1;
      state.lastEnd = end;
      const record = recordOf({
        id,
        run: options.run,
        method: req.method,
        url: req.url,
        status,
        start,
        end,
        requestBytes,
        responseBytes,
        contentRange,
        userAgent: req.headers["user-agent"],
        delay,
        answered,
      });
      records.push(record);
      if (records.length > KEPT) records.shift();
      appendFileSync(options.log, `${JSON.stringify(record)}\n`);
    };

    // The request's body waits, paused, until it is piped on: nothing is
    // read from it during the delay.
    const forward = () => {
      if (done) return;
      const upstream = request(
        {
          host: HOST,
          port: upstreamPort,
          method: req.method,
          path: req.url,
          headers: { ...req.headers, host: `${HOST}:${upstreamPort}` },
          agent,
        },
        (reply) => {
          status = reply.statusCode ?? 502;
          answered = true;
          contentRange = reply.headers["content-range"];
          res.writeHead(status, reply.headers);
          reply.on("data", (chunk: Buffer) => {
            responseBytes += chunk.length;
          });
          reply.on("end", finish);
          reply.on("error", finish);
          reply.pipe(res);
        },
      );
      upstream.on("error", () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
        finish();
      });
      req.on("data", (chunk: Buffer) => {
        requestBytes += chunk.length;
      });
      req.pipe(upstream);
    };
    res.on("close", finish);
    if (delay > 0) setTimeout(forward, delay);
    else forward();
  });
  server.listen(port, HOST);
  return server;
}

// Started as a program (Playwright's webServer), never when a test imports it.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  startCounter({
    log: process.env.MEASURE_COUNTER_LOG ?? "measure/out/counter.jsonl",
    run: process.env.MEASURE_RUN_ID ?? "",
  });
  console.log(
    `The counter: 127.0.0.1:${COUNTER_PORT} in front of 127.0.0.1:${SUPABASE_PORT}`,
  );
}
