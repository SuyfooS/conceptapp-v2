import { describe, expect, it } from "vitest";
import {
  anchorOf,
  type Finding,
  monthsAt,
  type NeverSendSeen,
  neverSendChecks,
  type OutboundLine,
} from "./run";
import { readRunEnv } from "./run-env";

const ENV = {
  MEASURE_RUN_ID: "2026-11-29T08-00-00-000Z",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:3101",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local",
  SUPABASE_SECRET_KEY: "sb_secret_local_never_echoed",
};

describe("the run's months and moment", () => {
  it("reads the month in Asia/Jerusalem, across a year's end", () => {
    // 23:30 in UTC on 31 December is 01:30 on 1 January in Jerusalem.
    expect(monthsAt(new Date("2026-12-31T23:30:00Z"))).toEqual({
      thisMonth: "2027-01",
      lastMonth: "2026-12",
      twoAgo: "2026-11",
    });
    expect(monthsAt(new Date("2026-02-15T12:00:00Z"))).toEqual({
      thisMonth: "2026-02",
      lastMonth: "2026-01",
      twoAgo: "2025-12",
    });
  });

  it("records the day, the weekday and the hour there", () => {
    // Sunday 29 November 2026, 10:00 in Jerusalem (UTC+2).
    expect(anchorOf(new Date("2026-11-29T08:00:00Z"))).toEqual({
      date: "2026-11-29",
      weekday: 0,
      hour: 10,
    });
  });
});

describe("the run's environment", () => {
  it("takes the local stack's keys and the counter, with its defaults", () => {
    expect(readRunEnv(ENV)).toMatchObject({
      MEASURE_PEOPLE: 300,
      MEASURE_SAMPLES: 3,
      MEASURE_SUPABASE_URL: "http://127.0.0.1:54321",
    });
    expect(
      readRunEnv({ ...ENV, MEASURE_PEOPLE: "30", MEASURE_SAMPLES: "5" }),
    ).toMatchObject({
      MEASURE_PEOPLE: 30,
      MEASURE_SAMPLES: 5,
    });
  });

  it("refuses a build that doesn't reach Supabase through the counter", () => {
    expect(() =>
      readRunEnv({
        ...ENV,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
      }),
    ).toThrow(/must be the counter/);
  });

  it("refuses a size, a sample count or a key that isn't one, and never echoes a key", () => {
    for (const over of [
      { MEASURE_PEOPLE: "250" },
      { MEASURE_SAMPLES: "0" },
      { MEASURE_SAMPLES: "12" },
      { SUPABASE_SECRET_KEY: "eyJhbGciOi_not_a_secret_key" },
      { SUPABASE_SECRET_KEY: undefined },
      { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_wrong_one" },
      { MEASURE_RUN_ID: undefined },
      // The harness signs in on the local stack alone, never another.
      { MEASURE_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co" },
      { MEASURE_SUPABASE_URL: "http://127.0.0.1:3101" },
      { MEASURE_SUPABASE_URL: "http://localhost:54321" },
    ]) {
      let message = "";
      try {
        readRunEnv({ ...ENV, ...over });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, JSON.stringify(over)).toMatch(
        /^The measuring run can't start/,
      );
      expect(message).not.toContain("eyJhbGciOi");
      expect(message).not.toContain("sb_secret_wrong_one");
      expect(message).not.toContain("never_echoed");
    }
  });
});

describe("the never-send checks' verdicts", () => {
  const RUN = "r1";
  const selfCheck = (ok: boolean, run = RUN): OutboundLine => ({
    kind: "self-check",
    run,
    ok,
    seen: { fetch: ok, http: ok, net: ok },
  });
  const request = (
    origin: string,
    loopback: boolean,
    run = RUN,
  ): OutboundLine => ({ kind: "request", run, via: "fetch", origin, loopback });
  const finding = (run = RUN): Finding => ({
    run,
    where: "phone: /clock/pay",
    finding: "/clock/pay, warm #1: 503 from /clock/pay",
  });
  const clean: NeverSendSeen = {
    run: RUN,
    start: {
      run: RUN,
      smsCount: 4,
      smsLastId: 9,
      seedAnchor: "2026-11-29T08:00:00.000Z",
    },
    sms: { count: 4, since: 0 },
    push: { devices: 0, pushed: 0, deliveries: 0 },
    outbound: [selfCheck(true), request("http://127.0.0.1:3101", true)],
    findings: [],
  };
  /** Which checks failed. */
  const failed = (over: Partial<NeverSendSeen>) =>
    neverSendChecks({ ...clean, ...over })
      .filter((check) => !check.ok)
      .map((check) => check.check);

  it("passes a clean run, each check by its name", () => {
    const checks = neverSendChecks(clean);
    expect(checks.map((check) => [check.check, check.ok])).toEqual([
      ["sms", true],
      ["push", true],
      ["outbound", true],
      ["loads", true],
    ]);
  });

  it("fails on an SMS code: no count from before, more than before, or one since the seed", () => {
    expect(failed({ start: null })).toEqual(["sms"]);
    expect(failed({ sms: null })).toEqual(["sms"]);
    expect(failed({ sms: { count: 5, since: 0 } })).toEqual(["sms"]);
    // Counted the same, but one of them made since the seed's anchor.
    expect(failed({ sms: { count: 4, since: 1 } })).toEqual(["sms"]);
  });

  it("fails on a device, a line that went to a phone, or a delivery", () => {
    expect(failed({ push: { devices: 1, pushed: 0, deliveries: 0 } })).toEqual([
      "push",
    ]);
    expect(failed({ push: { devices: 0, pushed: 1, deliveries: 0 } })).toEqual([
      "push",
    ]);
    expect(failed({ push: { devices: 0, pushed: 0, deliveries: 1 } })).toEqual([
      "push",
    ]);
    expect(failed({ push: null })).toEqual(["push"]);
  });

  it("fails on an origin off this machine, also one the recorder marked loopback", () => {
    expect(
      failed({
        outbound: [selfCheck(true), request("https://api.twilio.com", false)],
      }),
    ).toEqual(["outbound"]);
    const marked = neverSendChecks({
      ...clean,
      outbound: [selfCheck(true), request("https://api.twilio.com", true)],
    }).find((check) => check.check === "outbound");
    expect(marked).toMatchObject({
      ok: false,
      detail: "https://api.twilio.com",
    });
  });

  it("fails unless every self-check of the run passed", () => {
    expect(failed({ outbound: [] })).toEqual(["outbound"]);
    expect(failed({ outbound: [selfCheck(false)] })).toEqual(["outbound"]);
    expect(failed({ outbound: [selfCheck(true), selfCheck(false)] })).toEqual([
      "outbound",
    ]);
    // Another run's self-check proves nothing for this one.
    expect(failed({ outbound: [selfCheck(true, "r0")] })).toEqual(["outbound"]);
  });

  it("fails on a load's finding, and reads only this run's lines", () => {
    expect(failed({ findings: [finding()] })).toEqual(["loads"]);
    expect(
      neverSendChecks({ ...clean, findings: [finding()] }).find(
        (check) => check.check === "loads",
      )?.detail,
    ).toBe("phone: /clock/pay: /clock/pay, warm #1: 503 from /clock/pay");
    expect(
      failed({
        findings: [finding("r0")],
        outbound: [
          selfCheck(true),
          selfCheck(false, "r0"),
          request("https://api.twilio.com", false, "r0"),
        ],
      }),
    ).toEqual([]);
  });
});
