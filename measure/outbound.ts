import { subscribe } from "node:diagnostics_channel";
import { appendFileSync, mkdirSync } from "node:fs";
import { createServer, get } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { dirname } from "node:path";

/**
 * The outbound recorder (docs/measure.md): imported into the measuring
 * run's `next start` (`NODE_OPTIONS=--import ./measure/outbound.ts`), it
 * notes every origin the server's process connects to, through Node's own
 * diagnostics channels: fetch (`undici:request:create`), node:http
 * (`http.client.request.*`) and every TCP socket (`net.client.socket`).
 * Channels, not a wrapper around fetch, which Next wraps again after it.
 * Loopback origins are written once each; any other is written every time,
 * and the run's last project fails on it.
 *
 * At start it checks itself: a test fetch and a test node:http request to a
 * server of its own on loopback must each be seen, or the run fails, since
 * a recorder that hears nothing proves nothing.
 *
 * Run by Node itself (types stripped), so it imports nothing local. It does
 * nothing unless MEASURE_OUTBOUND_LOG names its file.
 */

export type OutboundVia = "fetch" | "http" | "net";

export type OutboundRecord =
  | {
      kind: "request";
      run: string;
      via: OutboundVia;
      origin: string;
      loopback: boolean;
      pid: number;
      at: number;
    }
  | {
      kind: "self-check";
      run: string;
      ok: boolean;
      seen: Record<OutboundVia, boolean>;
      pid: number;
      at: number;
      error?: string;
    };

/** This machine only: the hosts the guards take as loopback (measure/scale/guard.ts). */
export function isLoopbackHost(host: string): boolean {
  const bare = host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
  return (
    bare === "127.0.0.1" ||
    bare === "localhost" ||
    bare === "::1" ||
    bare === "::ffff:127.0.0.1"
  );
}

/** `protocol//host:port` of a URL, or null when it can't be read. */
export function originOf(url: string | URL): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.host === "") return null;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return null;
  }
}

/** The host of an origin as `originOf` writes it, for the loopback test. */
export function hostOfOrigin(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    // tcp://[::1]:443 and the like, which URL may not read.
    return origin.replace(/^[a-z]+:\/\//, "").replace(/:\d+$/, "");
  }
}

/** The origin a node:http request goes to, from its Host header and protocol. */
export function httpOrigin(request: {
  protocol?: string;
  host?: string;
  getHeader?: (name: string) => unknown;
}): string | null {
  const header = request.getHeader?.("host");
  const host = typeof header === "string" ? header : request.host;
  if (!host) return null;
  return `${request.protocol ?? "http:"}//${host}`;
}

/** The origin of a TCP socket once it connected, or null for a pipe. */
export function socketOrigin(socket: {
  remoteAddress?: string;
  remotePort?: number;
}): string | null {
  if (!socket.remoteAddress) return null;
  const address = socket.remoteAddress.includes(":")
    ? `[${socket.remoteAddress}]`
    : socket.remoteAddress;
  return `tcp://${address}:${socket.remotePort ?? 0}`;
}

export function startRecorder(log: string, run: string) {
  mkdirSync(dirname(log), { recursive: true });
  const write = (record: OutboundRecord) =>
    appendFileSync(log, `${JSON.stringify(record)}\n`);
  const written = new Set<string>();
  // The self-check's server: what each channel saw of it.
  let checkHost = "";
  const seen: Record<OutboundVia, boolean> = {
    fetch: false,
    http: false,
    net: false,
  };

  function note(via: OutboundVia, origin: string | null) {
    if (!origin) return;
    if (checkHost !== "" && origin.endsWith(checkHost)) seen[via] = true;
    const loopback = isLoopbackHost(hostOfOrigin(origin));
    const key = `${via} ${origin}`;
    if (loopback && written.has(key)) return;
    written.add(key);
    write({
      kind: "request",
      run,
      via,
      origin,
      loopback,
      pid: process.pid,
      at: Date.now(),
    });
  }

  subscribe("undici:request:create", (message) => {
    const { request } = message as {
      request: { origin?: string | URL; path?: string };
    };
    note("fetch", request.origin ? originOf(request.origin) : null);
  });
  const requests = new WeakSet<object>();
  for (const channel of [
    "http.client.request.created",
    "http.client.request.start",
  ]) {
    subscribe(channel, (message) => {
      const { request } = message as {
        request: {
          protocol?: string;
          host?: string;
          getHeader?: (name: string) => unknown;
        };
      };
      if (requests.has(request)) return;
      requests.add(request);
      note("http", httpOrigin(request));
    });
  }
  subscribe("net.client.socket", (message) => {
    const { socket } = message as { socket: Socket };
    socket.once("connect", () => note("net", socketOrigin(socket)));
  });

  // The self-check: one fetch and one node:http request to a server of its
  // own, each answered before the result is written.
  const server = createServer((_req, res) => {
    res.writeHead(204);
    res.end();
  });
  server.listen(0, "127.0.0.1", async () => {
    const { port } = server.address() as AddressInfo;
    checkHost = `127.0.0.1:${port}`;
    const url = `http://${checkHost}/outbound-self-check`;
    let error: string | undefined;
    try {
      await fetch(url);
      await new Promise<void>((resolve, reject) => {
        get(url, (res) => {
          res.resume();
          res.on("end", resolve);
        }).on("error", reject);
      });
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure);
    }
    server.close();
    write({
      kind: "self-check",
      run,
      ok: error === undefined && seen.fetch && seen.http,
      seen: { ...seen },
      pid: process.pid,
      at: Date.now(),
      ...(error ? { error } : {}),
    });
  });
}

// In the measuring server only: a test that imports this starts nothing.
const log = process.env.MEASURE_OUTBOUND_LOG;
if (log) startRecorder(log, process.env.MEASURE_RUN_ID ?? "");
