import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BROWSER_ERROR_BODY_MAX,
  BROWSER_ERRORS_A_MINUTE,
  BROWSER_ERRORS_A_MINUTE_EACH,
} from "@domain/browser-errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// POST /errors (closing the pilot, PR 13) with the origin check and the
// writer stood in for: refused from another site, with no word of where
// from, over 2 KB (never read past them), and when it isn't a report; else
// 204, written through PR 12's writer with the browser's own kinds, the
// path a pattern and the message scrubbed again, and the release the page
// said, never the server's; 204 too when the write fails or the minute is
// full, the answer the same every time; and no session anywhere.

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  sameOrigin: vi.fn(),
  noteAppError: vi.fn(),
}));
vi.mock("@/app/origin", () => ({ sameOriginRequest: mocks.sameOrigin }));
vi.mock("@db/app-errors", () => ({ noteAppError: mocks.noteAppError }));

const { POST } = await import("./route");

const SITE = "https://www.conceptapp.co.il";
const PERSON = "0b6f5a3e-2d1c-4f8e-9a7b-6c5d4e3f2a1b";
/** The release this server is of: newer than the pages that send. */
const COMMIT = "9f8e7d6c5b4a39281706f5e4d3c2b1a098765432";

const report = {
  source: "screen",
  path: "/clock",
  message: "TypeError: x is not a function",
  digest: null,
  release: null,
};

/** As the app's own page sends it: Origin and Sec-Fetch-Site both. */
const OWN = { origin: SITE, "sec-fetch-site": "same-origin" };

function post(
  content: unknown,
  headers: Record<string, string> = OWN,
): Promise<Response> {
  return POST(
    new Request(`${SITE}/errors`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof content === "string" ? content : JSON.stringify(content),
    }),
  );
}

/**
 * A body that streams `chunks` of `size` bytes, saying nothing of its
 * length unless `headers` do.
 */
function streamed(
  chunks: number,
  size: number,
  headers: Record<string, string> = OWN,
) {
  let pulled = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (pulled >= chunks) {
        controller.close();
        return;
      }
      pulled += 1;
      controller.enqueue(new Uint8Array(size).fill(0x20));
    },
    cancel() {
      cancelled = true;
    },
  });
  const request = new Request(`${SITE}/errors`, {
    method: "POST",
    headers,
    body: stream,
    duplex: "half",
  } as RequestInit);
  return {
    request,
    pulled: () => pulled,
    cancelled: () => cancelled,
  };
}

/** The clock the minute's count reads, moved on by each test. */
let clock = 0;

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.sameOrigin.mockResolvedValue(true);
  mocks.noteAppError.mockResolvedValue(undefined);
  clock += 10 * 60_000;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", COMMIT);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** What every answer is: its status, never kept, and nothing in it. */
async function expectAnswer(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(await response.text()).toBe("");
}

describe("POST /errors: who may send", () => {
  it("refuses another site, as the origin check says", async () => {
    mocks.sameOrigin.mockResolvedValue(false);
    await expectAnswer(
      await post(report, {
        origin: "https://evil.test",
        "sec-fetch-site": "cross-site",
      }),
      403,
    );
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("asks the origin check with the request itself", async () => {
    await expectAnswer(await post(report), 204);
    expect(mocks.sameOrigin).toHaveBeenCalledTimes(1);
    const [asked] = mocks.sameOrigin.mock.calls[0] ?? [];
    expect((asked as Request).headers.get("origin")).toBe(SITE);
  });

  it("refuses a request that says neither where it came from nor what site", async () => {
    await expectAnswer(await post(report, {}), 403);
    expect(mocks.sameOrigin).not.toHaveBeenCalled();
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("takes either header alone, as the check does", async () => {
    await expectAnswer(await post(report, { origin: SITE }), 204);
    await expectAnswer(
      await post(report, { "sec-fetch-site": "same-origin" }),
      204,
    );
    expect(mocks.noteAppError).toHaveBeenCalledTimes(2);
  });

  it("refuses when the check itself fails", async () => {
    mocks.sameOrigin.mockRejectedValue(new Error("No host header"));
    await expectAnswer(await post(report), 403);
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("reads no session, no cookie and nothing of the request but its body and these headers", () => {
    const source = readFileSync(join(__dirname, "route.ts"), "utf8");
    const intake = readFileSync(join(__dirname, "intake.ts"), "utf8");
    for (const file of [source, intake]) {
      expect(file).not.toMatch(/@db\/session|@db\/supabase\/server|cookies\(/);
      expect(file).not.toMatch(/\.url\b|nextUrl|searchParams|user-agent/i);
    }
  });
});

describe("POST /errors: what it takes", () => {
  it("refuses a body that says it is over 2 KB, before reading it", async () => {
    const big = streamed(1000, 1024, {
      ...OWN,
      "content-length": String(BROWSER_ERROR_BODY_MAX + 1),
    });
    await expectAnswer(await POST(big.request), 413);
    // At most what the stream took in as it was made: nothing was read.
    expect(big.pulled()).toBeLessThanOrEqual(1);
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("stops reading a body past 2 KB, whatever it said", async () => {
    // 1000 chunks of 1 KB, never read to the end.
    const big = streamed(1000, 1024);
    await expectAnswer(await POST(big.request), 413);
    expect(big.pulled()).toBeLessThanOrEqual(4);
    expect(big.cancelled()).toBe(true);
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("takes 2 KB exactly, and refuses one byte more", async () => {
    const padded = (bytes: number) => {
      const base = JSON.stringify(report);
      return `${base}${" ".repeat(bytes - base.length)}`;
    };
    await expectAnswer(await post(padded(BROWSER_ERROR_BODY_MAX)), 204);
    await expectAnswer(await post(padded(BROWSER_ERROR_BODY_MAX + 1)), 413);
    expect(mocks.noteAppError).toHaveBeenCalledTimes(1);
  });

  it("counts bytes, not characters", async () => {
    // 1100 Hebrew letters are 2200 bytes.
    await expectAnswer(await post(`"${"מ".repeat(1100)}"`), 413);
  });

  it("refuses what isn't a report", async () => {
    for (const bad of [
      "",
      "{not json",
      "null",
      "[]",
      JSON.stringify({ ...report, stack: "at x (a.js:1:2)" }),
      JSON.stringify({ ...report, user: PERSON }),
      JSON.stringify({ ...report, source: "render" }),
      JSON.stringify({ ...report, path: "clock" }),
      JSON.stringify({ ...report, message: "a".repeat(301) }),
      JSON.stringify({ ...report, digest: "not one" }),
      JSON.stringify({ ...report, release: "main" }),
      JSON.stringify({ source: "screen", path: "/clock", message: "x" }),
      JSON.stringify({
        source: "screen",
        path: "/clock",
        message: "x",
        digest: null,
      }),
    ]) {
      await expectAnswer(await post(bad), 400);
    }
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });

  it("refuses a body that breaks off", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("the phone went away"));
      },
    });
    const request = new Request(`${SITE}/errors`, {
      method: "POST",
      headers: OWN,
      body: stream,
      duplex: "half",
    } as RequestInit);
    await expectAnswer(await POST(request), 400);
    expect(mocks.noteAppError).not.toHaveBeenCalled();
  });
});

describe("POST /errors: what it writes", () => {
  it("writes a screen's error with the kind browser and the page's release", async () => {
    await expectAnswer(
      await post({ ...report, digest: "3141592653", release: "1a2b3c4" }),
      204,
    );
    expect(mocks.noteAppError).toHaveBeenCalledTimes(1);
    expect(mocks.noteAppError).toHaveBeenCalledWith({
      kind: "browser",
      routePath: "/clock",
      message: "TypeError: x is not a function",
      digest: "3141592653",
      release: "1a2b3c4",
    });
  });

  it("keeps an old build's release, never this server's", async () => {
    // A page left open from the release before, sent after this one shipped.
    await expectAnswer(
      await post({
        ...report,
        release: "0123456789abcdef0123456789abcdef01234567",
      }),
      204,
    );
    expect(mocks.noteAppError).toHaveBeenCalledWith(
      expect.objectContaining({ release: "0123456" }),
    );
    const source = readFileSync(join(__dirname, "route.ts"), "utf8");
    expect(source).not.toContain("VERCEL_GIT_COMMIT_SHA");
  });

  it("writes an error nothing caught with the kind browser-uncaught", async () => {
    await expectAnswer(
      await post({ ...report, source: "uncaught", message: "boom" }),
      204,
    );
    expect(mocks.noteAppError).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "browser-uncaught", message: "boom" }),
    );
  });

  it("makes the path a pattern and scrubs the message again", async () => {
    await expectAnswer(
      await post({
        source: "uncaught",
        path: `/team/${PERSON}/admin/businesses/cafe-noa`,
        message: "No row for 050-123-4567, dana@example.com",
        digest: null,
        release: null,
      }),
      204,
    );
    expect(mocks.noteAppError).toHaveBeenCalledWith({
      kind: "browser-uncaught",
      routePath: "/team/:id/admin/businesses/:id",
      message: "No row for #, [email]",
      digest: null,
      release: null,
    });
  });

  it("has no release when the page says none, whatever this server's", async () => {
    await expectAnswer(await post(report), 204);
    expect(mocks.noteAppError).toHaveBeenCalledWith(
      expect.objectContaining({ release: null }),
    );
  });

  it("answers 204 the same when the write fails, and says nothing of it", async () => {
    mocks.noteAppError.mockRejectedValue(new Error("database down"));
    await expectAnswer(await post(report), 204);
    mocks.noteAppError.mockResolvedValue(undefined);
    await expectAnswer(await post(report), 204);
    expect(mocks.noteAppError).toHaveBeenCalledTimes(2);
  });

  it("writes so many a minute on this server, then answers without writing", async () => {
    for (let i = 0; i < BROWSER_ERRORS_A_MINUTE + 5; i += 1) {
      await expectAnswer(await post({ ...report, message: `e${i}` }), 204);
    }
    expect(mocks.noteAppError).toHaveBeenCalledTimes(BROWSER_ERRORS_A_MINUTE);
    clock += 60_000;
    await expectAnswer(await post(report), 204);
    expect(mocks.noteAppError).toHaveBeenCalledTimes(
      BROWSER_ERRORS_A_MINUTE + 1,
    );
  });

  it("writes one error five times a minute, and every other one still", async () => {
    // One forged report sent again and again can't spend the minute.
    for (let i = 0; i < BROWSER_ERRORS_A_MINUTE + 5; i += 1) {
      await expectAnswer(await post(report), 204);
    }
    expect(mocks.noteAppError).toHaveBeenCalledTimes(
      BROWSER_ERRORS_A_MINUTE_EACH,
    );
    const others = BROWSER_ERRORS_A_MINUTE - BROWSER_ERRORS_A_MINUTE_EACH;
    for (let i = 0; i < others; i += 1) {
      await expectAnswer(await post({ ...report, message: `e${i}` }), 204);
    }
    expect(mocks.noteAppError).toHaveBeenCalledTimes(BROWSER_ERRORS_A_MINUTE);
    await post({ ...report, message: "one more" });
    expect(mocks.noteAppError).toHaveBeenCalledTimes(BROWSER_ERRORS_A_MINUTE);
    clock += 60_000;
    await expectAnswer(await post(report), 204);
    expect(mocks.noteAppError).toHaveBeenCalledTimes(
      BROWSER_ERRORS_A_MINUTE + 1,
    );
  });

  it("counts as one error what the log keeps as one row", async () => {
    // Another id in the path, another number in the words, another digest,
    // a longer release: the same row once cleaned, so the same five.
    for (let i = 0; i < 20; i += 1) {
      await expectAnswer(
        await post({
          source: "uncaught",
          path: `/team/${1000 + i}`,
          message: `No row for 050-123-${4000 + i}`,
          digest: `d${i}`,
          release: i % 2 === 0 ? "1a2b3c4d" : "1a2b3c4",
        }),
        204,
      );
    }
    expect(mocks.noteAppError).toHaveBeenCalledTimes(
      BROWSER_ERRORS_A_MINUTE_EACH,
    );
    // Another kind, path, message or release is another error.
    for (const other of [
      { source: "screen" },
      { path: "/clock" },
      { message: "No row" },
      { release: null },
    ]) {
      await post({
        source: "uncaught",
        path: "/team/1",
        message: "No row for 050-123-4000",
        digest: null,
        release: "1a2b3c4",
        ...other,
      });
    }
    expect(mocks.noteAppError).toHaveBeenCalledTimes(
      BROWSER_ERRORS_A_MINUTE_EACH + 4,
    );
  });

  it("counts only what it takes against the minute", async () => {
    mocks.sameOrigin.mockResolvedValue(false);
    for (let i = 0; i < BROWSER_ERRORS_A_MINUTE + 5; i += 1) {
      await post(report);
    }
    mocks.sameOrigin.mockResolvedValue(true);
    for (let i = 0; i < BROWSER_ERRORS_A_MINUTE + 5; i += 1) {
      await post("{not json");
    }
    await expectAnswer(await post(report), 204);
    expect(mocks.noteAppError).toHaveBeenCalledTimes(1);
  });
});
