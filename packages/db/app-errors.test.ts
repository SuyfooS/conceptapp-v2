import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The error log's writer, with the database stood in for (closing the
// pilot, PR 12): it sends the five fields under the database's names and
// nothing else, with an AbortSignal; it gives up at its timeout even when the
// client pays the signal no heed; it never throws, whatever fails; after a
// failure it writes nothing on this server for a minute, saying so once by
// the error's code only; and a report that isn't one is never sent.

vi.mock("server-only", () => ({}));

type Answer = { error: { code?: string; message: string } | null };

const db = vi.hoisted(() => ({
  calls: [] as { name: string; args: Record<string, unknown> }[],
  signals: [] as AbortSignal[],
  answer: (): Promise<Answer> | Answer => ({ error: null }),
  createThrows: false,
}));

vi.mock("./supabase/admin", () => ({
  createAdminClient: () => {
    if (db.createThrows) {
      throw new Error("Supabase secret key missing or invalid");
    }
    return {
      rpc: (name: string, args: Record<string, unknown>) => {
        db.calls.push({ name, args });
        return {
          // The client's builder is awaited; a promise stands in for it.
          abortSignal(signal: AbortSignal) {
            db.signals.push(signal);
            return Promise.resolve().then(() => db.answer());
          },
        };
      },
    };
  },
}));

const REPORT = {
  kind: "render",
  routePath: "/(app)/clock/page",
  message: "boom #",
  digest: "3391482",
  release: "ef7f7a3",
} as const;

let warn: ReturnType<typeof vi.spyOn>;

async function fresh() {
  vi.resetModules();
  return import("./app-errors");
}

beforeEach(() => {
  db.calls = [];
  db.signals = [];
  db.answer = () => ({ error: null });
  db.createThrows = false;
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  warn.mockRestore();
});

describe("noteAppError", () => {
  it("sends the five fields under the database's names, with a signal", async () => {
    const { noteAppError } = await fresh();
    await noteAppError(REPORT);
    expect(db.calls).toEqual([
      {
        name: "note_app_error",
        args: {
          kind: "render",
          route_path: "/(app)/clock/page",
          message: "boom #",
          digest: "3391482",
          release: "ef7f7a3",
        },
      },
    ]);
    expect(db.signals[0]).toBeInstanceOf(AbortSignal);
    expect(warn).not.toHaveBeenCalled();
  });

  it("leaves out a digest or release there is none of", async () => {
    const { noteAppError } = await fresh();
    await noteAppError({ ...REPORT, digest: null, release: null });
    expect(Object.keys(db.calls[0]?.args ?? {}).sort()).toEqual([
      "kind",
      "message",
      "route_path",
    ]);
  });

  it("sends nothing that isn't a report", async () => {
    const { noteAppError } = await fresh();
    for (const report of [
      { ...REPORT, path: "/clock?phone=0501234567" },
      { ...REPORT, kind: "overflow" },
      { ...REPORT, message: "x".repeat(301) },
      { ...REPORT, routePath: "" },
    ]) {
      await noteAppError(report);
    }
    expect(db.calls).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("writes again and again while the database answers", async () => {
    const { noteAppError } = await fresh();
    await noteAppError(REPORT);
    await noteAppError(REPORT);
    await noteAppError(REPORT);
    expect(db.calls).toHaveLength(3);
  });

  it("gives up at its timeout, even when the client never answers, and its signal aborts", async () => {
    const { noteAppError } = await fresh();
    db.answer = () => new Promise<Answer>(() => {});
    const started = performance.now();
    await noteAppError(REPORT, { timeoutMs: 40 });
    const took = performance.now() - started;
    expect(took).toBeGreaterThanOrEqual(30);
    expect(took).toBeLessThan(1_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(db.signals[0]?.aborted).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("(timeout)");
  });

  it("gives up after a second and a half by default", async () => {
    const { APP_ERROR_TIMEOUT_MS } = await fresh();
    expect(APP_ERROR_TIMEOUT_MS).toBe(1_500);
  });

  it("after a failure, writes nothing on this server for a minute, and says so once", async () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { APP_ERROR_PAUSE_MS, noteAppError } = await fresh();
    expect(APP_ERROR_PAUSE_MS).toBe(60_000);
    db.answer = () => ({
      error: { code: "PGRST202", message: "Could not find the function" },
    });
    await noteAppError(REPORT);
    expect(db.calls).toHaveLength(1);
    db.answer = () => ({ error: null });
    await noteAppError(REPORT);
    vi.advanceTimersByTime(59_000);
    await noteAppError(REPORT);
    expect(db.calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("(PGRST202)");
    vi.advanceTimersByTime(2_000);
    await noteAppError(REPORT);
    expect(db.calls).toHaveLength(2);
  });

  it("never reads the date, which Next.js counts as I/O inside a prerender", async () => {
    const { noteAppError } = await fresh();
    const date = vi.spyOn(Date, "now");
    try {
      db.answer = () => ({ error: { code: "PGRST202", message: "missing" } });
      await noteAppError(REPORT);
      await noteAppError(REPORT);
      db.answer = () => ({ error: null });
      const fresher = await fresh();
      await fresher.noteAppError(REPORT);
      expect(date).not.toHaveBeenCalled();
    } finally {
      date.mockRestore();
    }
  });

  it("says a failure by its code only, never its message", async () => {
    const { noteAppError } = await fresh();
    db.answer = () => ({
      error: {
        code: "23514",
        message: 'new row violates check constraint for "050-1234567"',
      },
    });
    await noteAppError(REPORT);
    const said = String(warn.mock.calls[0]?.[0]);
    expect(said).toContain("(23514)");
    expect(said).not.toContain("050");
    expect(said).not.toContain("violates");
  });

  it("says failed for a code that isn't a short word", async () => {
    const { noteAppError } = await fresh();
    db.answer = () => ({
      error: { code: "dana@example.com 0501234567", message: "x" },
    });
    await noteAppError(REPORT);
    expect(String(warn.mock.calls[0]?.[0])).toContain("(failed)");
  });

  it("never throws: no secret key, a client that throws, a write that rejects", async () => {
    let module = await fresh();
    db.createThrows = true;
    await expect(module.noteAppError(REPORT)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);

    module = await fresh();
    db.createThrows = false;
    db.answer = () => Promise.reject(new Error("socket hang up"));
    await expect(module.noteAppError(REPORT)).resolves.toBeUndefined();
    expect(String(warn.mock.calls[1]?.[0])).toContain("(failed)");
    expect(String(warn.mock.calls[1]?.[0])).not.toContain("socket");
  });
});

describe("noteRequestError", () => {
  it("builds the report from the error and the route alone, with the release", async () => {
    vi.stubEnv(
      "VERCEL_GIT_COMMIT_SHA",
      "ef7f7a30c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6",
    );
    const { noteRequestError } = await fresh();
    const error = Object.assign(
      new Error("No member +972501234567 (dana@example.com)"),
      { digest: "3391482" },
    );
    await noteRequestError(error, {
      routePath: "/(app)/team/[person]/page",
      routeType: "render",
      // What else Next.js gives is never read.
      renderSource: "react-server-components",
      user: "6f1e2d3c-4b5a-4987-a654-3210fedcba98",
    } as { routePath: string; routeType: string });
    expect(db.calls[0]?.args).toEqual({
      kind: "render",
      route_path: "/(app)/team/[person]/page",
      message: "No member # ([email])",
      digest: "3391482",
      release: "ef7f7a3",
    });
  });

  it("has no release without the deployment's commit", async () => {
    vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "");
    const { noteRequestError } = await fresh();
    await noteRequestError(new Error("x"), { routeType: "action" });
    expect(db.calls[0]?.args).toEqual({
      kind: "action",
      route_path: "?",
      message: "x",
    });
  });

  it("never throws, whatever it is given", async () => {
    const { noteRequestError } = await fresh();
    const context = {
      get routePath(): string {
        throw new Error("no");
      },
      routeType: "render",
    };
    await expect(noteRequestError(new Error("x"), context)).resolves.toBe(
      undefined,
    );
    await expect(
      noteRequestError(undefined, {} as { routePath?: unknown }),
    ).resolves.toBeUndefined();
  });
});
