import { describe, expect, it } from "vitest";
import {
  APP_ERROR_MESSAGE_MAX,
  APP_ERROR_ROUTE_MAX,
  AppErrorReport,
} from "./app-errors";
import {
  BROWSER_ERROR_BODY_MAX,
  BROWSER_ERROR_KINDS,
  BROWSER_ERROR_SOURCES,
  BrowserErrorBody,
  browserErrorBody,
  browserErrorReport,
  heardError,
  minuteBudget,
  NO_WORDS,
  PAGE_ID,
  pagePathPattern,
} from "./browser-errors";

// The error log hears the phone (closing the pilot, PR 13): a page's path
// goes as a pattern with every id made `:id`, never the address, its query
// or its hash; a report is four fields, scrubbed on the phone and again on
// the server; and the page reports only its own errors, never another
// origin's script.

const PERSON = "0b6f5a3e-2d1c-4f8e-9a7b-6c5d4e3f2a1b";
const ORIGIN = "https://www.conceptapp.co.il";

describe("pagePathPattern", () => {
  it("makes UUIDs and numbers :id", () => {
    expect(pagePathPattern(`/team/${PERSON}`)).toBe("/team/:id");
    expect(pagePathPattern(`/team/${PERSON.toUpperCase()}`)).toBe("/team/:id");
    expect(pagePathPattern(`/chat/with/${PERSON}`)).toBe("/chat/with/:id");
    expect(pagePathPattern(`/clock/pay/${PERSON}`)).toBe("/clock/pay/:id");
    expect(pagePathPattern("/orders/till/12345")).toBe("/orders/till/:id");
    expect(pagePathPattern("/lists/7")).toBe("/lists/:id");
    // A month, a date: a segment with a digit is one id, not three.
    expect(pagePathPattern("/clock/pay/2026-11")).toBe("/clock/pay/:id");
    expect(pagePathPattern("/schedule/2026-11-28")).toBe("/schedule/:id");
    expect(pagePathPattern("/a/h1")).toBe("/a/:id");
  });

  it("makes an invite's token :id, with digits or without", () => {
    expect(pagePathPattern(`/join/${"Ab3_-".repeat(8)}xyz`)).toBe("/join/:id");
    // 43 letters, no digit, no capital: long for a folder's word.
    expect(pagePathPattern(`/join/${"q".repeat(43)}`)).toBe("/join/:id");
    expect(pagePathPattern(`/join/${"q".repeat(33)}`)).toBe("/join/:id");
  });

  it("makes a business's address :id after businesses", () => {
    expect(pagePathPattern("/admin/businesses/cafe-noa")).toBe(
      "/admin/businesses/:id",
    );
    expect(pagePathPattern("/admin/businesses/cafe-noa/settings")).toBe(
      "/admin/businesses/:id/settings",
    );
    expect(pagePathPattern(`/admin/businesses/bar-hayam/lists/${PERSON}`)).toBe(
      "/admin/businesses/:id/lists/:id",
    );
    expect(pagePathPattern("/design/console/businesses/demo-restaurant")).toBe(
      "/design/console/businesses/:id",
    );
    // The list of businesses itself stays.
    expect(pagePathPattern("/admin/businesses")).toBe("/admin/businesses");
  });

  it("makes anything encoded, Hebrew, capital or dotted :id", () => {
    expect(pagePathPattern("/me/past/%D7%A7%D7%A4%D7%94")).toBe("/me/past/:id");
    expect(pagePathPattern("/me/past/קפה")).toBe("/me/past/:id");
    expect(pagePathPattern("/team/Dana")).toBe("/team/:id");
    expect(pagePathPattern("/team/dana.cohen")).toBe("/team/:id");
    expect(pagePathPattern("/team/dana@example.com")).toBe("/team/:id");
    expect(pagePathPattern("/team/..")).toBe("/team/:id");
    expect(pagePathPattern("/team/a\u0000b")).toBe("/team/:id");
    expect(pagePathPattern("/team/a\\b")).toBe("/team/:id");
  });

  it("keeps the app's own words, a module's key among them", () => {
    expect(pagePathPattern("/")).toBe("/");
    expect(pagePathPattern("")).toBe("/");
    expect(pagePathPattern("/home")).toBe("/home");
    expect(pagePathPattern("/clock")).toBe("/clock");
    expect(pagePathPattern("/team/invite")).toBe("/team/invite");
    expect(pagePathPattern("/design/screens/error-boundary")).toBe(
      "/design/screens/error-boundary",
    );
    expect(pagePathPattern("/manage/scheduling")).toBe("/manage/scheduling");
    expect(pagePathPattern("/manage/time_clock")).toBe("/manage/time_clock");
    expect(pagePathPattern("/schedule/availability-missing")).toBe(
      "/schedule/availability-missing",
    );
  });

  it("drops the query, the hash, empty segments and the last slash", () => {
    expect(pagePathPattern("/clock?phone=0501234567")).toBe("/clock");
    expect(pagePathPattern("/clock#dana")).toBe("/clock");
    expect(pagePathPattern(`/team/${PERSON}?tab=pay#x`)).toBe("/team/:id");
    expect(pagePathPattern("/team/?q=dana")).toBe("/team");
    expect(pagePathPattern("//team///invite/")).toBe("/team/invite");
    expect(pagePathPattern("?only=query")).toBe("/");
  });

  it("changes nothing run again", () => {
    for (const path of [
      `/team/${PERSON}`,
      "/admin/businesses/cafe-noa/settings",
      "/clock/pay/2026-11",
      "/me/past/%D7%A7",
      `/join/${"q".repeat(43)}`,
      "/manage/scheduling",
    ]) {
      const once = pagePathPattern(path);
      expect(pagePathPattern(once), path).toBe(once);
    }
  });

  it("reads only so much of a huge path", () => {
    const huge = `/${"a/".repeat(5000)}`;
    expect(pagePathPattern(huge).length).toBeLessThanOrEqual(1001);
  });
});

describe("browserErrorBody: what a phone sends", () => {
  it("is four fields: the source, the path's pattern, the message and the digest", () => {
    const error = Object.assign(new TypeError("x is not a function"), {
      digest: "2938471",
    });
    const body = browserErrorBody({
      source: "screen",
      error,
      pathname: `/team/${PERSON}`,
    });
    expect(body).toEqual({
      source: "screen",
      path: "/team/:id",
      message: "TypeError: x is not a function",
      digest: "2938471",
    });
    expect(Object.keys(body).sort()).toEqual([
      "digest",
      "message",
      "path",
      "source",
    ]);
    expect(BrowserErrorBody.safeParse(body).success).toBe(true);
  });

  it("never takes the stack, the cause or the error's other fields", () => {
    const error = Object.assign(
      new Error("Failed", { cause: "dana@example.com" }),
      {
        user: PERSON,
        typed: "050-123-4567",
      },
    );
    error.stack = "Error: Failed\n    at https://x.test/a.js?who=dana:1:2";
    const sent = JSON.stringify(
      browserErrorBody({ source: "uncaught", error, pathname: "/clock" }),
    );
    expect(sent).not.toContain("dana");
    expect(sent).not.toContain(PERSON);
    expect(sent).not.toContain("050");
    expect(sent).not.toContain("a.js");
    expect(JSON.parse(sent)).toEqual({
      source: "uncaught",
      path: "/clock",
      message: "Failed",
      digest: null,
    });
  });

  it("scrubs the message and cuts it to 300 characters", () => {
    const body = browserErrorBody({
      source: "uncaught",
      error: new Error(
        `No profile for 050-123-4567 (dana@example.com) at /team/${PERSON}?x=1`,
      ),
      pathname: "/team",
    });
    expect(body.message).toBe("No profile for # ([email]) at /team/[id]?…");
    const long = browserErrorBody({
      source: "uncaught",
      error: new Error("מ".repeat(1200)),
      pathname: "/",
    });
    expect(Array.from(long.message)).toHaveLength(APP_ERROR_MESSAGE_MAX);
  });

  it("takes the fallback's words when the error has none", () => {
    expect(
      browserErrorBody({
        source: "uncaught",
        error: { reason: 1 },
        pathname: "/",
        fallback: NO_WORDS.rejection,
      }).message,
    ).toBe("Unhandled rejection");
    expect(
      browserErrorBody({ source: "uncaught", error: undefined, pathname: "/" })
        .message,
    ).toBe("");
    // A thrown string is its words.
    expect(
      browserErrorBody({
        source: "uncaught",
        error: "broke",
        pathname: "/",
        fallback: NO_WORDS.error,
      }).message,
    ).toBe("broke");
  });

  it("drops a digest that isn't one of Next.js's", () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/home;307;",
    });
    expect(
      browserErrorBody({ source: "screen", error: redirect, pathname: "/" })
        .digest,
    ).toBeNull();
  });

  it("fits the body's 2 KB whatever the message and path", () => {
    for (const char of ["\u{1F600}", '"', "\\", "מ", "\u0001"]) {
      const body = browserErrorBody({
        source: "screen",
        error: Object.assign(new Error(char.repeat(5000)), {
          digest: "9".repeat(64),
        }),
        pathname: `/${"é".repeat(900)}/${"a".repeat(30)}/`.repeat(5),
      });
      expect(BrowserErrorBody.safeParse(body).success, char).toBe(true);
      expect(
        new TextEncoder().encode(JSON.stringify(body)).length,
        char,
      ).toBeLessThanOrEqual(BROWSER_ERROR_BODY_MAX);
    }
  });
});

describe("BrowserErrorBody: what /errors takes", () => {
  const good = {
    source: "screen",
    path: "/clock",
    message: "x",
    digest: null,
  };

  it("takes a report", () => {
    expect(BrowserErrorBody.safeParse(good).success).toBe(true);
    expect(
      BrowserErrorBody.safeParse({ ...good, source: "uncaught", digest: "12" })
        .success,
    ).toBe(true);
    expect(BrowserErrorBody.safeParse({ ...good, message: "" }).success).toBe(
      true,
    );
  });

  it("refuses a field more, a field less or a wrong one", () => {
    for (const bad of [
      { ...good, stack: "at x" },
      { ...good, user: PERSON },
      { source: "screen", path: "/clock", message: "x" },
      { ...good, source: "server" },
      { ...good, source: "render" },
      { ...good, path: "clock" },
      { ...good, path: "https://x.test/clock" },
      { ...good, path: `/${"a".repeat(APP_ERROR_ROUTE_MAX)}` },
      { ...good, message: "a".repeat(APP_ERROR_MESSAGE_MAX + 1) },
      { ...good, message: 3 },
      { ...good, digest: "a b" },
      { ...good, digest: "9".repeat(65) },
      null,
      "report",
      [good],
    ]) {
      expect(BrowserErrorBody.safeParse(bad).success, JSON.stringify(bad)).toBe(
        false,
      );
    }
  });

  it("counts characters, not units, as the database does", () => {
    expect(
      BrowserErrorBody.safeParse({
        ...good,
        message: "\u{1F600}".repeat(APP_ERROR_MESSAGE_MAX),
      }).success,
    ).toBe(true);
  });
});

describe("browserErrorReport: what the log keeps", () => {
  it("has its own kinds, one for each source", () => {
    expect(BROWSER_ERROR_SOURCES).toEqual(["screen", "uncaught"]);
    expect(BROWSER_ERROR_KINDS).toEqual({
      screen: "browser",
      uncaught: "browser-uncaught",
    });
    for (const source of BROWSER_ERROR_SOURCES) {
      const report = browserErrorReport(
        { source, path: "/clock", message: "x", digest: null },
        undefined,
      );
      expect(report.kind).toBe(BROWSER_ERROR_KINDS[source]);
      expect(AppErrorReport.safeParse(report).success).toBe(true);
    }
  });

  it("makes the path a pattern and scrubs the message again, as a page from before might not", () => {
    const report = browserErrorReport(
      {
        source: "uncaught",
        path: `/team/${PERSON}/admin/businesses/cafe-noa`,
        message: "Call 050-123-4567 or mail dana@example.com",
        digest: "123",
      },
      "ABCDEF0123456789abcdef0123456789abcdef01",
    );
    expect(report).toEqual({
      kind: "browser-uncaught",
      routePath: "/team/:id/admin/businesses/:id",
      message: "Call # or mail [email]",
      digest: "123",
      release: "abcdef0",
    });
  });

  it("has no release without the deployment's commit", () => {
    expect(
      browserErrorReport(
        { source: "screen", path: "/", message: "", digest: null },
        undefined,
      ).release,
    ).toBeNull();
  });

  it("cuts a long pattern to the route's 200", () => {
    // Longer than the body takes: as the function is called, not the route.
    const report = browserErrorReport(
      {
        source: "screen",
        path: `/${"abcd/".repeat(60)}`,
        message: "",
        digest: null,
      },
      undefined,
    );
    expect(report.routePath).toHaveLength(APP_ERROR_ROUTE_MAX);
    expect(AppErrorReport.safeParse(report).success).toBe(true);
  });

  it("is never the database's overflow", () => {
    expect(Object.values(BROWSER_ERROR_KINDS)).not.toContain("overflow");
  });

  it("names :id what it took out", () => {
    expect(PAGE_ID).toBe(":id");
  });
});

describe("heardError: only the page's own errors", () => {
  const thrown = new Error("boom");

  it("reports an error the page's own script threw", () => {
    expect(
      heardError(
        {
          type: "error",
          error: thrown,
          message: "Uncaught Error: boom",
          filename: `${ORIGIN}/_next/static/chunks/a.js`,
        },
        ORIGIN,
      ),
    ).toEqual({ error: thrown, fallback: NO_WORDS.error });
    // An inline script has no file.
    expect(
      heardError(
        { type: "error", error: thrown, message: "boom", filename: "" },
        ORIGIN,
      ),
    ).toEqual({ error: thrown, fallback: NO_WORDS.error });
    // A thrown string is an error too.
    expect(
      heardError(
        { type: "error", error: "broke", message: "broke", filename: "" },
        ORIGIN,
      ),
    ).toEqual({ error: "broke", fallback: NO_WORDS.error });
  });

  it("never another origin's script, which the browser hides", () => {
    for (const message of [
      "Script error.",
      "Script error",
      "script error.",
      "Uncaught Script error.",
    ]) {
      expect(
        heardError(
          { type: "error", error: null, message, filename: "" },
          ORIGIN,
        ),
        message,
      ).toBeNull();
      // Even said with an error, by a browser that gives one.
      expect(
        heardError(
          { type: "error", error: thrown, message, filename: "" },
          ORIGIN,
        ),
        message,
      ).toBeNull();
    }
  });

  it("never an error whose file is on another origin", () => {
    for (const filename of [
      "https://challenges.cloudflare.com/turnstile/v0/api.js",
      "chrome-extension://abcdefghijklmnop/content.js",
      "moz-extension://1234/inject.js",
      "safari-web-extension://x/y.js",
      "http://www.conceptapp.co.il/_next/a.js",
      "https://www.conceptapp.co.il.evil.test/a.js",
      "not an address",
    ]) {
      expect(
        heardError(
          { type: "error", error: thrown, message: "boom", filename },
          ORIGIN,
        ),
        filename,
      ).toBeNull();
    }
  });

  it("never the browser's own note, which comes with no error", () => {
    expect(
      heardError(
        {
          type: "error",
          error: null,
          message:
            "ResizeObserver loop completed with undelivered notifications.",
          filename: "",
        },
        ORIGIN,
      ),
    ).toBeNull();
    expect(
      heardError(
        { type: "error", error: undefined, message: "x", filename: "" },
        ORIGIN,
      ),
    ).toBeNull();
  });

  it("reports a promise nobody waited on, with words when it has none", () => {
    expect(heardError({ type: "rejection", reason: thrown }, ORIGIN)).toEqual({
      error: thrown,
      fallback: NO_WORDS.rejection,
    });
    expect(
      heardError({ type: "rejection", reason: undefined }, ORIGIN),
    ).toEqual({ error: undefined, fallback: NO_WORDS.rejection });
  });
});

describe("minuteBudget", () => {
  it("lets so many a minute through, then none until the minute is over", () => {
    const take = minuteBudget(3);
    expect([take(0), take(1), take(2), take(3), take(59_999)]).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(take(60_000)).toBe(true);
    expect(take(60_001)).toBe(true);
    expect(take(60_002)).toBe(true);
    expect(take(60_003)).toBe(false);
  });

  it("starts the next minute with the first write after it", () => {
    const take = minuteBudget(1);
    expect(take(1_000)).toBe(true);
    expect(take(100_000)).toBe(true);
    expect(take(159_999)).toBe(false);
    expect(take(160_000)).toBe(true);
  });

  it("starts again if the clock goes back", () => {
    const take = minuteBudget(1);
    expect(take(50_000)).toBe(true);
    expect(take(50_001)).toBe(false);
    expect(take(10)).toBe(true);
  });

  it("lets none through at zero", () => {
    const take = minuteBudget(0);
    expect(take(0)).toBe(false);
  });
});
