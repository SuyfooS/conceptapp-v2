import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  hostOfOrigin,
  httpOrigin,
  isLoopbackHost,
  type OutboundRecord,
  originOf,
  socketOrigin,
  startRecorder,
} from "./outbound";
import { OutboundLine } from "./run";

describe("the outbound recorder's allow-list", () => {
  it("takes this machine alone as loopback", () => {
    for (const host of [
      "127.0.0.1",
      "localhost",
      "LOCALHOST",
      "::1",
      "[::1]",
      "::ffff:127.0.0.1",
    ]) {
      expect(isLoopbackHost(host), host).toBe(true);
    }
    for (const host of [
      "127.0.0.2",
      "0.0.0.0",
      "10.0.0.5",
      "192.168.1.1",
      "abcdefghijklmnop.supabase.co",
      "api.twilio.com",
      "fcm.googleapis.com",
      "challenges.cloudflare.com",
      "localhost.example.com",
      "127.0.0.1.nip.io",
      "",
    ]) {
      expect(isLoopbackHost(host), host).toBe(false);
    }
  });

  it("reads the origin of a fetch, a node:http request and a socket", () => {
    expect(originOf("http://127.0.0.1:3101/rest/v1/x?y=1")).toBe(
      "http://127.0.0.1:3101",
    );
    expect(originOf(new URL("https://api.twilio.com/2010-04-01"))).toBe(
      "https://api.twilio.com",
    );
    expect(originOf("not a url")).toBeNull();
    expect(
      httpOrigin({ protocol: "https:", getHeader: () => "fcm.googleapis.com" }),
    ).toBe("https://fcm.googleapis.com");
    expect(httpOrigin({ host: "127.0.0.1" })).toBe("http://127.0.0.1");
    expect(httpOrigin({})).toBeNull();
    expect(socketOrigin({ remoteAddress: "127.0.0.1", remotePort: 3101 })).toBe(
      "tcp://127.0.0.1:3101",
    );
    expect(socketOrigin({ remoteAddress: "::1", remotePort: 443 })).toBe(
      "tcp://[::1]:443",
    );
    expect(socketOrigin({})).toBeNull();
  });

  it("finds the host in each kind of origin it writes", () => {
    expect(isLoopbackHost(hostOfOrigin("http://127.0.0.1:3101"))).toBe(true);
    expect(isLoopbackHost(hostOfOrigin("tcp://[::1]:443"))).toBe(true);
    expect(isLoopbackHost(hostOfOrigin("tcp://10.0.0.5:5432"))).toBe(false);
    expect(isLoopbackHost(hostOfOrigin("https://api.twilio.com"))).toBe(false);
  });
});

describe("the recorder's self-check", () => {
  const dir = mkdtempSync(join(tmpdir(), "outbound-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("hears its own test fetch and node:http request, on loopback", async () => {
    const log = join(dir, "outbound.jsonl");
    startRecorder(log, "test-run");
    let records: OutboundRecord[] = [];
    for (let i = 0; i < 100; i += 1) {
      if (existsSync(log)) {
        records = readFileSync(log, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as OutboundRecord);
        if (records.some((r) => r.kind === "self-check")) break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const check = records.find((r) => r.kind === "self-check");
    expect(check).toMatchObject({
      kind: "self-check",
      run: "test-run",
      ok: true,
      seen: { fetch: true, http: true },
    });
    const requests = records.filter((r) => r.kind === "request");
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.every((r) => r.kind === "request" && r.loopback)).toBe(
      true,
    );
    // Every line reads through the schema setup and never-send parse it with.
    for (const one of records) {
      expect(OutboundLine.safeParse(one).success, JSON.stringify(one)).toBe(
        true,
      );
    }
    expect(OutboundLine.parse(check)).toMatchObject({
      kind: "self-check",
      seen: { fetch: true, http: true },
    });
  });
});
