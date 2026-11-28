import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The root instrumentation's onRequestError (closing the pilot, PR 12), with
// the database stood in for: on the Node.js runtime it writes one error with
// the five allowed fields and nothing of the request (its address, query,
// headers, method), scrubbed; on the Edge runtime, or with no runtime said,
// it writes nothing; it never throws into the request, whatever fails; and
// it gives up after a second and a half when the database never answers.
// Once registered, the write runs outside the render that called the hook
// (whose store Next.js's fetch and clock read), and it is handed to this
// request's waitUntil.

vi.mock("server-only", () => ({}));

const db = vi.hoisted(() => ({
  calls: [] as { name: string; args: Record<string, unknown> }[],
  answer: (): Promise<{ error: unknown }> | { error: unknown } => ({
    error: null,
  }),
  createThrows: false,
  /** Called as the client is made and as it is asked. */
  onCall: undefined as (() => void) | undefined,
}));

vi.mock("./packages/db/supabase/admin", () => ({
  createAdminClient: () => {
    db.onCall?.();
    if (db.createThrows) throw new Error("no secret key");
    return {
      rpc: (name: string, args: Record<string, unknown>) => {
        db.onCall?.();
        db.calls.push({ name, args });
        return {
          abortSignal: () => Promise.resolve().then(() => db.answer()),
        };
      },
    };
  },
}));

const PHONE = "050-1234567";
const EMAIL = "dana@example.com";
const PERSON = "6f1e2d3c-4b5a-4987-a654-3210fedcba98";

const request = {
  path: `/team/${PERSON}?phone=0501234567&invite=secret-invite-token-1234567890`,
  method: "POST",
  headers: {
    cookie: "sb-abc-auth-token=eyJhbGciOiJIUzI1NiJ9.e30.x; ca_business=b1",
    authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.e30.x",
    "x-forwarded-for": "84.1.2.3",
    "user-agent": "Mozilla/5.0 (iPhone)",
  },
} as const;

const context = {
  routerKind: "App Router",
  routePath: "/(app)/team/[person]/page",
  routeType: "render",
  renderSource: "react-server-components",
  revalidateReason: undefined,
} as const;

function thrown() {
  return Object.assign(
    new TypeError(`No profile for ${EMAIL} (${PHONE}), person ${PERSON}`),
    { digest: "3391482" },
  );
}

async function hook() {
  vi.resetModules();
  const { onRequestError } = await import("./instrumentation");
  return onRequestError;
}

/** Where the platform keeps the request's context (Next.js's `after()`). */
const REQUEST_CONTEXT = Symbol.for("@next/request-context");

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  db.calls = [];
  db.answer = () => ({ error: null });
  db.createThrows = false;
  db.onCall = undefined;
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  vi.stubEnv(
    "VERCEL_GIT_COMMIT_SHA",
    "ef7f7a30c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6",
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  warn.mockRestore();
  Reflect.deleteProperty(globalThis, REQUEST_CONTEXT);
});

describe("onRequestError", () => {
  it("on Node.js writes one error, the five fields and no more, scrubbed", async () => {
    const onRequestError = await hook();
    await onRequestError(thrown(), request, context);
    expect(db.calls).toEqual([
      {
        name: "note_app_error",
        args: {
          kind: "render",
          route_path: "/(app)/team/[person]/page",
          message: "TypeError: No profile for [email] (#), person [id]",
          digest: "3391482",
          release: "ef7f7a3",
        },
      },
    ]);
  });

  it("sends nothing of the request: not its address, query, headers or method", async () => {
    const onRequestError = await hook();
    await onRequestError(thrown(), request, context);
    const sent = JSON.stringify(db.calls);
    for (const never of [
      request.path,
      `/team/${PERSON}`,
      "?",
      "phone=",
      "0501234567",
      "invite",
      "secret",
      "sb-abc-auth-token",
      "ca_business",
      "Bearer",
      "eyJ",
      "84.1.2.3",
      "iPhone",
      "POST",
      PERSON,
      EMAIL,
      PHONE,
      "react-server-components",
      "App Router",
    ]) {
      expect(sent, never).not.toContain(never);
    }
  });

  it("imports its writer only inside the Node.js branch, so a build for Edge drops it", () => {
    // A bundler drops what is inside a branch whose condition it knows is
    // false (NEXT_RUNTIME is a constant in each build), but not a function
    // declared outside it, even one only the branch calls.
    const source = readFileSync(
      join(__dirname, "instrumentation.ts"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    expect(source).not.toMatch(/from "@db\/app-errors"/);
    const imports = source.match(/(?<!typeof )import\("@db\/app-errors"\)/g);
    expect(imports).toHaveLength(1);
    const hook = source.slice(source.indexOf("export const onRequestError"));
    const branch =
      /if \(process\.env\.NEXT_RUNTIME === "nodejs"\) \{([\s\S]*?)\n {2}\}\n/.exec(
        hook,
      )?.[1] ?? "";
    expect(branch).toContain('import("@db/app-errors")');
  });

  it("writes nothing on the Edge runtime, or with no runtime said", async () => {
    for (const runtime of ["edge", ""]) {
      vi.stubEnv("NEXT_RUNTIME", runtime);
      const onRequestError = await hook();
      await expect(
        onRequestError(thrown(), request, context),
      ).resolves.toBeUndefined();
    }
    expect(db.calls).toEqual([]);
  });

  it("never throws into the request, whatever fails", async () => {
    let onRequestError = await hook();
    db.createThrows = true;
    await expect(
      onRequestError(thrown(), request, context),
    ).resolves.toBeUndefined();

    onRequestError = await hook();
    db.createThrows = false;
    db.answer = () => Promise.reject(new Error("socket hang up"));
    await expect(
      onRequestError(thrown(), request, context),
    ).resolves.toBeUndefined();

    onRequestError = await hook();
    db.answer = () => ({ error: { code: "42501", message: "denied" } });
    await expect(
      onRequestError(thrown(), request, context),
    ).resolves.toBeUndefined();

    onRequestError = await hook();
    const hostile = new Error("x");
    Object.defineProperty(hostile, "message", {
      get() {
        throw new Error("no");
      },
    });
    const hostileContext = {
      ...context,
      get routePath(): string {
        throw new Error("no");
      },
    };
    await expect(
      onRequestError(hostile, request, hostileContext),
    ).resolves.toBeUndefined();
    await expect(
      onRequestError(undefined, request, context),
    ).resolves.toBeUndefined();
  });

  it("gives up after a second and a half when the database never answers", async () => {
    const onRequestError = await hook();
    db.answer = () => new Promise(() => {});
    const started = performance.now();
    await onRequestError(thrown(), request, context);
    const took = performance.now() - started;
    expect(took).toBeGreaterThanOrEqual(1_400);
    expect(took).toBeLessThan(3_000);
    expect(db.calls).toHaveLength(1);
  });

  it("says once a server when its writer can't load, and still never throws", async () => {
    vi.resetModules();
    vi.doMock("./packages/db/app-errors", () => {
      throw new Error("could not load");
    });
    try {
      const { onRequestError } = await import("./instrumentation");
      await expect(
        onRequestError(thrown(), request, context),
      ).resolves.toBeUndefined();
      await expect(
        onRequestError(thrown(), request, context),
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain("did not load");
      expect(db.calls).toEqual([]);
    } finally {
      vi.doUnmock("./packages/db/app-errors");
    }
  });

  it("after a failure, asks nothing more of the database for a while", async () => {
    const onRequestError = await hook();
    db.answer = () => ({ error: { code: "PGRST202", message: "missing" } });
    await onRequestError(thrown(), request, context);
    await onRequestError(thrown(), request, context);
    await onRequestError(thrown(), request, context);
    expect(db.calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("onRequestError, called from inside a render", () => {
  // Next.js's own stores are AsyncLocalStorage too: a prerender's store is
  // what makes its fetch hang and its clock cut the render short.
  const render = new AsyncLocalStorage<string>();

  async function registered() {
    vi.resetModules();
    const instrumentation = await import("./instrumentation");
    await instrumentation.register();
    return instrumentation.onRequestError;
  }

  it("writes outside it once registered: the client is made and asked with no store of the render", async () => {
    const seen: (string | undefined)[] = [];
    db.onCall = () => seen.push(render.getStore());
    const onRequestError = await registered();
    await render.run("prerender", () =>
      onRequestError(thrown(), request, context),
    );
    expect(db.calls).toHaveLength(1);
    expect(seen).toEqual([undefined, undefined]);
  });

  it("would write inside it without register(), which is what register() is for", async () => {
    const seen: (string | undefined)[] = [];
    db.onCall = () => seen.push(render.getStore());
    const onRequestError = await hook();
    await render.run("prerender", () =>
      onRequestError(thrown(), request, context),
    );
    expect(seen).toEqual(["prerender", "prerender"]);
  });

  it("writes nothing on the Edge runtime, registered or not", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    const onRequestError = await registered();
    await onRequestError(thrown(), request, context);
    expect(db.calls).toEqual([]);
  });

  it("hands the write to this request's waitUntil, read in the request, and it settles once written", async () => {
    // The platform's request context, as Vercel gives it: its own store.
    const platform = new AsyncLocalStorage<{
      waitUntil: (promise: Promise<unknown>) => void;
    }>();
    Reflect.set(globalThis, REQUEST_CONTEXT, {
      get: () => platform.getStore(),
    });
    const handed: Promise<unknown>[] = [];
    let written = false;
    db.answer = () =>
      new Promise((resolve) =>
        setTimeout(() => {
          written = true;
          resolve({ error: null });
        }, 20),
      );
    const onRequestError = await registered();
    const answered = platform.run(
      { waitUntil: (promise) => handed.push(promise) },
      () =>
        render.run("render", () => onRequestError(thrown(), request, context)),
    );
    expect(handed).toHaveLength(1);
    await handed[0];
    expect(written).toBe(true);
    await expect(answered).resolves.toBeUndefined();
  });

  it("never throws when the platform's context or its waitUntil does", async () => {
    const onRequestError = await registered();
    Reflect.set(globalThis, REQUEST_CONTEXT, {
      get: () => {
        throw new Error("no context");
      },
    });
    await expect(
      onRequestError(thrown(), request, context),
    ).resolves.toBeUndefined();
    Reflect.set(globalThis, REQUEST_CONTEXT, {
      get: () => ({
        waitUntil: () => {
          throw new Error("invocation over");
        },
      }),
    });
    await expect(
      onRequestError(thrown(), request, context),
    ).resolves.toBeUndefined();
    expect(db.calls).toHaveLength(2);
  });
});
