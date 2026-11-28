import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The phone's side of the error log (closing the pilot, PR 13), with the
// page and its fetch stood in for: one POST to /errors an error, with
// keepalive, no cookie and no referrer, four fields and nothing else; each
// error once; at most five a page load, the error screens' and the
// listener's together; never another origin's script; and nothing thrown,
// whatever fails.

const SITE = "https://www.conceptapp.co.il";
const PERSON = "0b6f5a3e-2d1c-4f8e-9a7b-6c5d4e3f2a1b";

let fetchMock: ReturnType<typeof vi.fn>;

/** This module as a page load has it: none sent yet. */
async function freshPage(pathname = `/team/${PERSON}`) {
  vi.resetModules();
  vi.stubGlobal("window", { location: { pathname, origin: SITE } });
  return import("./error-report");
}

/** The bodies sent, parsed. */
const bodies = () =>
  fetchMock.mock.calls.map(([, init]) =>
    JSON.parse(String((init as RequestInit).body)),
  );

beforeEach(() => {
  fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reportBrowserError", () => {
  it("sends one POST to /errors, with keepalive and no cookie or referrer", async () => {
    const { reportBrowserError, ERRORS_PATH } = await freshPage();
    reportBrowserError("screen", new TypeError("x is not a function"));
    expect(ERRORS_PATH).toBe("/errors");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/errors");
    expect(init).toEqual({
      method: "POST",
      keepalive: true,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: expect.any(String),
    });
    expect(bodies()).toEqual([
      {
        source: "screen",
        path: "/team/:id",
        message: "TypeError: x is not a function",
        digest: null,
      },
    ]);
  });

  it("sends the digest Next.js gave a server's error", async () => {
    const { reportBrowserError } = await freshPage("/clock");
    reportBrowserError(
      "screen",
      Object.assign(new Error("An error occurred in the Server Components"), {
        digest: "1234567890",
      }),
    );
    expect(bodies()[0]).toMatchObject({ digest: "1234567890", path: "/clock" });
  });

  it("sends nothing of the error but its words, scrubbed", async () => {
    const { reportBrowserError } = await freshPage("/clock");
    const error = Object.assign(
      new Error("Nothing for 050-123-4567", { cause: "dana@example.com" }),
      { typed: "דנה כהן", user: PERSON },
    );
    error.stack = "Error\n  at https://x.test/chunk.js?who=dana:1:1";
    reportBrowserError("uncaught", error);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const sent = String((init as RequestInit | undefined)?.body);
    expect(JSON.parse(sent)).toEqual({
      source: "uncaught",
      path: "/clock",
      message: "Nothing for #",
      digest: null,
    });
    for (const never of ["050", "dana", "דנה", PERSON, "chunk.js", "stack"]) {
      expect(sent).not.toContain(never);
    }
  });

  it("sends each error once", async () => {
    const { reportBrowserError } = await freshPage();
    const error = new Error("once");
    reportBrowserError("screen", error);
    reportBrowserError("screen", error);
    reportBrowserError("uncaught", error);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    reportBrowserError("screen", new Error("once"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends at most five a page load, and five again on the next", async () => {
    let page = await freshPage();
    for (let i = 0; i < 8; i += 1) {
      page.reportBrowserError(
        i % 2 ? "screen" : "uncaught",
        new Error(`e${i}`),
      );
    }
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(bodies().map((body) => body.message)).toEqual([
      "e0",
      "e1",
      "e2",
      "e3",
      "e4",
    ]);
    page = await freshPage();
    page.reportBrowserError("screen", new Error("next page"));
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("counts a send that failed, so a broken network doesn't send more", async () => {
    fetchMock.mockImplementation(() =>
      Promise.reject(new TypeError("offline")),
    );
    const { reportBrowserError } = await freshPage();
    for (let i = 0; i < 7; i += 1) {
      reportBrowserError("uncaught", new Error(`e${i}`));
    }
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("never throws, whatever fails", async () => {
    const { reportBrowserError } = await freshPage();
    fetchMock.mockImplementation(() => {
      throw new TypeError("no fetch here");
    });
    expect(() => reportBrowserError("screen", new Error("a"))).not.toThrow();
    const hostile = {
      get message(): string {
        throw new Error("reading me throws");
      },
    };
    expect(() => reportBrowserError("uncaught", hostile)).not.toThrow();
    vi.stubGlobal("window", undefined);
    expect(() => reportBrowserError("screen", new Error("b"))).not.toThrow();
  });

  it("sends a thrown string, and an error with no words", async () => {
    const { reportBrowserError } = await freshPage("/home");
    reportBrowserError("uncaught", "broke");
    reportBrowserError("uncaught", undefined, "Unhandled rejection");
    expect(bodies().map((body) => body.message)).toEqual([
      "broke",
      "Unhandled rejection",
    ]);
  });
});

/** An event as the page's window dispatches it. */
function errorEvent(fields: {
  error: unknown;
  message?: string;
  filename?: string;
}): Event {
  return Object.assign(new Event("error"), {
    message: "",
    filename: "",
    ...fields,
  });
}

const rejection = (reason: unknown): Event =>
  Object.assign(new Event("unhandledrejection"), { reason });

describe("listenForUncaughtErrors", () => {
  it("sends an error the page's own script threw, as uncaught", async () => {
    const { listenForUncaughtErrors } = await freshPage("/schedule");
    const target = new EventTarget();
    listenForUncaughtErrors(target, SITE);
    target.dispatchEvent(
      errorEvent({
        error: new RangeError("bad week"),
        message: "Uncaught RangeError: bad week",
        filename: `${SITE}/_next/static/chunks/app.js`,
      }),
    );
    expect(bodies()).toEqual([
      {
        source: "uncaught",
        path: "/schedule",
        message: "RangeError: bad week",
        digest: null,
      },
    ]);
  });

  it("never sends another origin's script, nor the browser's own note", async () => {
    const { listenForUncaughtErrors } = await freshPage();
    const target = new EventTarget();
    listenForUncaughtErrors(target, SITE);
    target.dispatchEvent(errorEvent({ error: null, message: "Script error." }));
    target.dispatchEvent(
      errorEvent({
        error: new Error("widget"),
        message: "widget",
        filename: "https://challenges.cloudflare.com/turnstile/v0/api.js",
      }),
    );
    target.dispatchEvent(
      errorEvent({
        error: new Error("extension"),
        filename: "chrome-extension://abc/content.js",
      }),
    );
    target.dispatchEvent(
      errorEvent({
        error: null,
        message:
          "ResizeObserver loop completed with undelivered notifications.",
      }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a promise nobody waited on, with words when it has none", async () => {
    const { listenForUncaughtErrors } = await freshPage("/lists");
    const target = new EventTarget();
    listenForUncaughtErrors(target, SITE);
    target.dispatchEvent(rejection(new Error("save failed")));
    target.dispatchEvent(rejection(undefined));
    target.dispatchEvent(rejection({ status: 500 }));
    expect(bodies().map((body) => [body.source, body.message])).toEqual([
      ["uncaught", "save failed"],
      ["uncaught", "Unhandled rejection"],
      ["uncaught", "Unhandled rejection"],
    ]);
  });

  it("shares the page's five with the error screens", async () => {
    const { listenForUncaughtErrors, reportBrowserError } = await freshPage();
    const target = new EventTarget();
    listenForUncaughtErrors(target, SITE);
    reportBrowserError("screen", new Error("screen 1"));
    reportBrowserError("screen", new Error("screen 2"));
    for (let i = 0; i < 10; i += 1) {
      target.dispatchEvent(errorEvent({ error: new Error(`loop ${i}`) }));
    }
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("stops listening when told", async () => {
    const { listenForUncaughtErrors } = await freshPage();
    const target = new EventTarget();
    const stop = listenForUncaughtErrors(target, SITE);
    stop();
    target.dispatchEvent(errorEvent({ error: new Error("after") }));
    target.dispatchEvent(rejection(new Error("after")));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws inside the page's error event", async () => {
    const { listenForUncaughtErrors } = await freshPage();
    const target = new EventTarget();
    listenForUncaughtErrors(target, SITE);
    const odd = new Event("error");
    Object.defineProperty(odd, "error", {
      get() {
        throw new Error("reading me throws");
      },
    });
    expect(() => target.dispatchEvent(odd)).not.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
