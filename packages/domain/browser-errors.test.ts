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
  browserErrorKey,
  browserErrorReport,
  heardError,
  minuteBudget,
  NO_WORDS,
  PAGE_ID,
  pagePathPattern,
} from "./browser-errors";

// The error log hears the phone (closing the pilot, PR 13): a page's path
// goes as a pattern with every id made `:id`, never the address, its query
// or its hash; a report is five fields, scrubbed on the phone and again on
// the server, its release the page's own; and the page reports only its own
// errors, never what the browser marks as another origin's script.

const PERSON = "0b6f5a3e-2d1c-4f8e-9a7b-6c5d4e3f2a1b";
const ORIGIN = "https://www.conceptapp.co.il";
const BUILD = "ABCDEF0123456789abcdef0123456789abcdef01";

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
  it("is five fields: the source, the path's pattern, the message, the digest and the release", () => {
    const error = Object.assign(new TypeError("x is not a function"), {
      digest: "2938471",
    });
    const body = browserErrorBody({
      source: "screen",
      error,
      pathname: `/team/${PERSON}`,
      commit: BUILD,
    });
    expect(body).toEqual({
      source: "screen",
      path: "/team/:id",
      message: "TypeError: x is not a function",
      digest: "2938471",
      release: "abcdef0",
    });
    expect(Object.keys(body).sort()).toEqual([
      "digest",
      "message",
      "path",
      "release",
      "source",
    ]);
    expect(BrowserErrorBody.safeParse(body).success).toBe(true);
  });

  it("has no release when the build had no commit", () => {
    for (const commit of [undefined, "", "not a commit"]) {
      expect(
        browserErrorBody({
          source: "uncaught",
          error: new Error("x"),
          pathname: "/",
          commit,
        }).release,
        String(commit),
      ).toBeNull();
    }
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
      browserErrorBody({
        source: "uncaught",
        error,
        pathname: "/clock",
        commit: undefined,
      }),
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
      release: null,
    });
  });

  it("scrubs the message and cuts it to 300 characters", () => {
    const body = browserErrorBody({
      source: "uncaught",
      error: new Error(
        `No profile for 050-123-4567 (dana@example.com) at /team/${PERSON}?x=1`,
      ),
      pathname: "/team",
      commit: undefined,
    });
    expect(body.message).toBe("No profile for # ([email]) at /team/[id]?…");
    const long = browserErrorBody({
      source: "uncaught",
      error: new Error("מ".repeat(1200)),
      pathname: "/",
      commit: undefined,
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
        commit: undefined,
      }).message,
    ).toBe("Unhandled rejection");
    expect(
      browserErrorBody({
        source: "uncaught",
        error: undefined,
        pathname: "/",
        commit: undefined,
      }).message,
    ).toBe("");
    // A thrown string is its words.
    expect(
      browserErrorBody({
        source: "uncaught",
        error: "broke",
        pathname: "/",
        fallback: NO_WORDS.error,
        commit: undefined,
      }).message,
    ).toBe("broke");
  });

  it("drops a digest that isn't one of Next.js's", () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/home;307;",
    });
    expect(
      browserErrorBody({
        source: "screen",
        error: redirect,
        pathname: "/",
        commit: undefined,
      }).digest,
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
        commit: BUILD,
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
    release: null,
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
    expect(
      BrowserErrorBody.safeParse({ ...good, release: "abcdef0" }).success,
    ).toBe(true);
  });

  it("refuses a field more, a field less or a wrong one", () => {
    for (const bad of [
      { ...good, stack: "at x" },
      { ...good, user: PERSON },
      { source: "screen", path: "/clock", message: "x" },
      { source: "screen", path: "/clock", message: "x", digest: null },
      { ...good, source: "server" },
      { ...good, source: "render" },
      { ...good, path: "clock" },
      { ...good, path: "https://x.test/clock" },
      { ...good, path: `/${"a".repeat(APP_ERROR_ROUTE_MAX)}` },
      { ...good, message: "a".repeat(APP_ERROR_MESSAGE_MAX + 1) },
      { ...good, message: 3 },
      { ...good, digest: "a b" },
      { ...good, digest: "9".repeat(65) },
      { ...good, release: "main" },
      { ...good, release: "ABCDEF0" },
      { ...good, release: "abcdef" },
      { ...good, release: "a".repeat(41) },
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
      const report = browserErrorReport({
        source,
        path: "/clock",
        message: "x",
        digest: null,
        release: null,
      });
      expect(report.kind).toBe(BROWSER_ERROR_KINDS[source]);
      expect(AppErrorReport.safeParse(report).success).toBe(true);
    }
  });

  it("makes the path a pattern and scrubs the message again, as a page from before might not", () => {
    const report = browserErrorReport({
      source: "uncaught",
      path: `/team/${PERSON}/admin/businesses/cafe-noa`,
      message: "Call 050-123-4567 or mail dana@example.com",
      digest: "123",
      release: "abcdef0",
    });
    expect(report).toEqual({
      kind: "browser-uncaught",
      routePath: "/team/:id/admin/businesses/:id",
      message: "Call # or mail [email]",
      digest: "123",
      release: "abcdef0",
    });
  });

  it("keeps the release the page said, cut to 7, and none when it said none", () => {
    const sent = (release: string | null) =>
      browserErrorReport({
        source: "screen",
        path: "/",
        message: "",
        digest: null,
        release,
      }).release;
    // A page from the release before keeps its own.
    expect(sent("0123456")).toBe("0123456");
    expect(sent("abcdef0123456789abcdef0123456789abcdef01")).toBe("abcdef0");
    // Never the server's: none is none.
    expect(sent(null)).toBeNull();
  });

  it("cuts a long pattern to the route's 200", () => {
    // Longer than the body takes: as the function is called, not the route.
    const report = browserErrorReport({
      source: "screen",
      path: `/${"abcd/".repeat(60)}`,
      message: "",
      digest: null,
      release: null,
    });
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

  it("reports a rejection whatever its stack says, since a rejection has no file", () => {
    // Code an extension runs inside the page: only the stack would tell,
    // and it isn't read (docs/production.md, B11, says these can come).
    const extension = new Error("Receiving end does not exist.");
    extension.stack = `Error: Receiving end does not exist.\n    at chrome-extension://abc/inpage.js:1:2`;
    expect(
      heardError({ type: "rejection", reason: extension }, ORIGIN),
    ).toEqual({ error: extension, fallback: NO_WORDS.rejection });
  });
});

describe("browserErrorKey: which error of the log a report is", () => {
  const kept = {
    kind: "browser",
    routePath: "/clock",
    message: "TypeError: x is not a function",
    digest: null,
    release: "abcdef0",
  };

  it("is the same for the same kind, path, message and release, whatever the digest", () => {
    expect(browserErrorKey({ ...kept, digest: "3141592653" })).toBe(
      browserErrorKey(kept),
    );
  });

  it("tells apart each of the four", () => {
    const others = [
      { ...kept, kind: "browser-uncaught" },
      { ...kept, routePath: "/team" },
      { ...kept, message: "TypeError: y is not a function" },
      { ...kept, release: "0123456" },
      { ...kept, release: null },
    ];
    const keys = new Set([kept, ...others].map(browserErrorKey));
    expect(keys.size).toBe(others.length + 1);
  });

  it("can't be made the same by moving words between the fields", () => {
    expect(
      browserErrorKey({ ...kept, routePath: "/a", message: "b" }),
    ).not.toBe(browserErrorKey({ ...kept, routePath: "/a\nb", message: "" }));
  });

  it("is one for bodies that clean to the same row", () => {
    const from = (path: string, message: string) =>
      browserErrorKey(
        browserErrorReport({
          source: "screen",
          path,
          message,
          digest: null,
          release: null,
        }),
      );
    expect(from(`/team/${PERSON}`, "No row for 050-123-4567")).toBe(
      from("/team/1234", "No row for 052-765-4321"),
    );
  });
});

describe("minuteBudget", () => {
  /** A budget whose every call is of another key. */
  function apart(perMinute: number) {
    const take = minuteBudget(perMinute, 1);
    let calls = 0;
    return (now: number) => {
      calls += 1;
      return take(now, `error ${calls}`);
    };
  }

  it("lets so many a minute through, then none until the minute is over", () => {
    const take = apart(3);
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
    const take = apart(1);
    expect(take(1_000)).toBe(true);
    expect(take(100_000)).toBe(true);
    expect(take(159_999)).toBe(false);
    expect(take(160_000)).toBe(true);
  });

  it("starts again if the clock goes back", () => {
    const take = apart(1);
    expect(take(50_000)).toBe(true);
    expect(take(50_001)).toBe(false);
    expect(take(10)).toBe(true);
  });

  it("lets none through at zero", () => {
    expect(apart(0)(0)).toBe(false);
    expect(minuteBudget(5, 0)(0, "a")).toBe(false);
  });

  it("lets one key through so many times a minute, and the others still", () => {
    const take = minuteBudget(4, 2);
    expect([take(0, "a"), take(1, "a")]).toEqual([true, true]);
    // A key sent again and again: refused, and none of it counted.
    for (let at = 2; at < 50; at += 1) expect(take(at, "a")).toBe(false);
    expect([take(50, "b"), take(51, "c")]).toEqual([true, true]);
    // The minute's four are spent: no key, new or not, until it is over.
    expect(take(52, "b")).toBe(false);
    expect(take(53, "d")).toBe(false);
    expect([take(60_000, "a"), take(60_001, "a")]).toEqual([true, true]);
    expect(take(60_002, "a")).toBe(false);
  });

  it("forgets the keys with the minute", () => {
    const take = minuteBudget(60, 1);
    expect(take(0, "a")).toBe(true);
    expect(take(59_999, "a")).toBe(false);
    expect(take(60_000, "a")).toBe(true);
    expect(take(10, "a")).toBe(true);
  });
});
