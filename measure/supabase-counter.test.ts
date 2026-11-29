import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CounterRecordsAnswer, CounterStateAnswer } from "./collect";
import {
  delayOf,
  MAX_DELAY_MS,
  RECORD_KEYS,
  recordOf,
  redactQuery,
  sideOf,
  startCounter,
} from "./supabase-counter";

describe("the counter's delay, for the hosted passes (part 2b)", () => {
  it("takes a whole number of milliseconds up to a second, and nothing else", () => {
    expect(delayOf("0")).toBe(0);
    expect(delayOf("15")).toBe(15);
    expect(delayOf("40")).toBe(40);
    expect(delayOf(String(MAX_DELAY_MS))).toBe(1_000);
    for (const bad of [null, "", "-1", "1001", "4.5", "40ms", "99999"]) {
      expect(delayOf(bad), String(bad)).toBeNull();
    }
  });

  it("waits that long before it forwards each request, says it on each line, and is taken off again", async () => {
    const upstream = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end(body);
      });
    });
    upstream.listen(0, "127.0.0.1");
    await new Promise((resolve) => upstream.once("listening", resolve));
    const dir = mkdtempSync(join(tmpdir(), "counter-delay-"));
    const counter = startCounter({
      port: 0,
      upstreamPort: (upstream.address() as AddressInfo).port,
      log: join(dir, "counter.jsonl"),
      run: "r",
    });
    await new Promise((resolve) => counter.once("listening", resolve));
    const base = `http://127.0.0.1:${(counter.address() as AddressInfo).port}`;
    try {
      const set = CounterStateAnswer.parse(
        await (await fetch(`${base}/__counter/delay?ms=120`)).json(),
      );
      expect(set.delay).toBe(120);
      expect((await fetch(`${base}/__counter/delay?ms=oops`)).status).toBe(400);
      // The body still reaches the server whole, after the wait.
      const answer = await fetch(`${base}/rest/v1/rpc/x`, {
        method: "POST",
        body: "the body",
      });
      expect(await answer.text()).toBe("the body");
      await fetch(`${base}/__counter/delay?ms=0`);
      await fetch(`${base}/rest/v1/y`);
      const records = CounterRecordsAnswer.parse(
        await (await fetch(`${base}/__counter/records?after=0`)).json(),
      );
      expect(records.map((one) => one.delay)).toEqual([120, 0]);
      expect(records[0]?.ms).toBeGreaterThanOrEqual(110);
      expect(records[0]?.requestBytes).toBe("the body".length);
    } finally {
      counter.close();
      upstream.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("what the counter keeps of a request", () => {
  it("redacts token-like query values and keeps the rest", () => {
    expect(redactQuery("")).toBe("");
    expect(redactQuery("?select=id&business_id=eq.x")).toBe(
      "?select=id&business_id=eq.x",
    );
    expect(redactQuery("?grant_type=refresh_token")).toBe(
      "?grant_type=refresh_token",
    );
    for (const key of [
      "token",
      "apikey",
      "access_token",
      "refresh_token",
      "token_hash",
      "code",
      "jwt",
      "Token",
    ]) {
      expect(redactQuery(`?${key}=abc.def&x=1`), key).toBe(
        `?${key}=redacted&x=1`,
      );
    }
  });

  it("tells a browser from the server by the user agent alone", () => {
    expect(sideOf("Mozilla/5.0 (Linux; Android 14; Pixel 7)")).toBe("browser");
    expect(sideOf("node")).toBe("server");
    expect(sideOf(undefined)).toBe("server");
  });

  it("holds only the method, path, query, status, times, bytes, range and side", () => {
    const record = recordOf({
      id: 1,
      run: "r",
      method: "GET",
      url: "/rest/v1/time_entries?select=*&token=secret",
      status: 206,
      start: 1000,
      end: 1042,
      requestBytes: 0,
      responseBytes: 512,
      contentRange: "0-999/26000",
      userAgent: "node",
    });
    expect(Object.keys(record).sort()).toEqual([...RECORD_KEYS].sort());
    expect(record).toMatchObject({
      path: "/rest/v1/time_entries",
      query: "?select=*&token=redacted",
      ms: 42,
      contentRange: "0-999/26000",
      side: "server",
      answered: true,
    });
    expect(JSON.stringify(record)).not.toContain("secret");
  });
});

describe("the counter in front of a server", () => {
  const servers: Server[] = [];
  const dir = mkdtempSync(join(tmpdir(), "counter-"));
  afterAll(() => {
    for (const server of servers) server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const listening = (server: Server) =>
    new Promise<number>((resolve) => {
      if (server.listening) resolve((server.address() as AddressInfo).port);
      else
        server.once("listening", () =>
          resolve((server.address() as AddressInfo).port),
        );
    });

  it("forwards each request, counts it, and writes no header and no body", async () => {
    const SENTINEL = "sb_secret_never_in_the_log";
    const upstream = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => {
        res.writeHead(200, {
          "content-type": "application/json",
          "content-range": "0-1/2",
          "set-cookie": `sb-127-auth-token=${SENTINEL}`,
        });
        res.end(
          JSON.stringify({ echoed: body, auth: req.headers.authorization }),
        );
      });
    });
    upstream.listen(0, "127.0.0.1");
    servers.push(upstream);
    const upstreamPort = await listening(upstream);
    const log = join(dir, "counter.jsonl");
    const counter = startCounter({
      port: 0,
      upstreamPort,
      log,
      run: "test-run",
    });
    servers.push(counter);
    const port = await listening(counter);

    const res = await fetch(
      `http://127.0.0.1:${port}/rest/v1/rpc/payroll_rows?token=${SENTINEL}`,
      {
        method: "POST",
        headers: {
          apikey: SENTINEL,
          authorization: `Bearer ${SENTINEL}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ secret: SENTINEL }),
      },
    );
    const answer = (await res.json()) as { echoed: string; auth: string };
    // Forwarded whole: the body and the headers reached the server.
    expect(answer.echoed).toContain(SENTINEL);
    expect(answer.auth).toBe(`Bearer ${SENTINEL}`);

    // Its answers read through the harness's own schemas (./collect.ts).
    const state = CounterStateAnswer.parse(
      await (await fetch(`http://127.0.0.1:${port}/__counter/state`)).json(),
    );
    expect(state).toMatchObject({ lastId: 1, inFlight: 0 });
    const records = CounterRecordsAnswer.parse(
      await (
        await fetch(`http://127.0.0.1:${port}/__counter/records?after=0`)
      ).json(),
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      run: "test-run",
      method: "POST",
      path: "/rest/v1/rpc/payroll_rows",
      query: "?token=redacted",
      status: 200,
      answered: true,
      contentRange: "0-1/2",
      side: "server",
    });
    expect(records[0]?.requestBytes).toBeGreaterThan(0);
    expect(records[0]?.responseBytes).toBeGreaterThan(0);

    const written = readFileSync(log, "utf8");
    expect(written.trim().split("\n")).toHaveLength(1);
    expect(written).not.toContain(SENTINEL);
    expect(written.toLowerCase()).not.toMatch(/authorization|apikey|cookie/);
    // The harness's own questions are never counted.
    const after = CounterRecordsAnswer.parse(
      await (
        await fetch(`http://127.0.0.1:${port}/__counter/records?after=1`)
      ).json(),
    );
    expect(after).toEqual([]);
  });

  it("says when no answer of Supabase reached it: the caller hung up first, or the connection failed", async () => {
    // A server that takes the request and never answers it.
    const silent = createServer(() => {});
    silent.listen(0, "127.0.0.1");
    servers.push(silent);
    const counter = startCounter({
      port: 0,
      upstreamPort: await listening(silent),
      log: join(dir, "hung-up.jsonl"),
      run: "r",
    });
    servers.push(counter);
    const base = `http://127.0.0.1:${await listening(counter)}`;
    // And a port nothing listens on: the connection fails.
    const gone = createServer();
    gone.listen(0, "127.0.0.1");
    const gonePort = await listening(gone);
    await new Promise((resolve) => gone.close(resolve));
    const refused = startCounter({
      port: 0,
      upstreamPort: gonePort,
      log: join(dir, "refused.jsonl"),
      run: "r",
    });
    servers.push(refused);
    const refusedBase = `http://127.0.0.1:${await listening(refused)}`;
    const recordsAt = async (at: string) =>
      CounterRecordsAnswer.parse(
        await (await fetch(`${at}/__counter/records?after=0`)).json(),
      );
    try {
      await expect(
        fetch(`${base}/rest/v1/time_entries`, {
          signal: AbortSignal.timeout(100),
        }),
      ).rejects.toThrow();
      let records = await recordsAt(base);
      for (let i = 0; records.length === 0 && i < 40; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        records = await recordsAt(base);
      }
      expect(records).toMatchObject([
        { path: "/rest/v1/time_entries", status: 502, answered: false },
      ]);
      expect((await fetch(`${refusedBase}/rest/v1/shifts`)).status).toBe(502);
      expect(await recordsAt(refusedBase)).toMatchObject([
        { path: "/rest/v1/shifts", status: 502, answered: false },
      ]);
    } finally {
      silent.closeAllConnections();
    }
  });
});
