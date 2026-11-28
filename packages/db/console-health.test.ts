import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * The console's card for errors and the database's jobs (closing the pilot,
 * PR 14): `public.admin_health` under the person's own session, as the
 * database answers it, its shape checked; null, with only a code logged,
 * before the migration, on a refusal and on a shape it doesn't know.
 */
type Failure = { code?: string; message: string };

const db = vi.hoisted(() => ({
  calls: [] as { fn: string; args: unknown }[],
  answer: { data: null as unknown, error: null as Failure | null },
  throws: null as unknown,
}));

const rpc = async (fn: string, args?: unknown) => {
  db.calls.push({ fn, args });
  if (db.throws) throw db.throws;
  return db.answer;
};
vi.mock("./supabase/server", () => ({ createClient: async () => ({ rpc }) }));

const { getConsoleHealth } = await import("./console-health");

const answer = {
  at: "2026-11-28T12:00:00.123456+00:00",
  errors: {
    day: 21,
    week: 45,
    overflow: {
      server: { day: 11, week: 17 },
      browser: { day: 4, week: 9 },
    },
    shares: {
      server: { day: 17, week: 36, places: 4 },
      browser: { day: 4, week: 9, places: 0 },
    },
    rows: [
      {
        route_path: "/(app)/clock/page",
        kind: "render",
        share: "server",
        day: 5,
        week: 9,
        last_at: "2026-11-28T11:30:00+00:00",
      },
    ],
  },
  jobs: [
    {
      name: "app-errors",
      schedule: "29 4 * * *",
      active: true,
      last_success_at: "2026-11-28T04:29:01.5+00:00",
      last_failure_at: null,
      failures: 0,
    },
  ],
  calls: {
    since: "2026-11-28T08:00:00+00:00",
    unauthorized: 2,
    last_unauthorized_at: "2026-11-28T11:40:00+00:00",
    failed: 0,
    last_failed_at: null,
    answered: 3,
    last_answered_at: "2026-11-28T11:55:00+00:00",
  },
  vault: { app_url: true, cron_secret: false },
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  db.calls = [];
  db.answer = { data: answer, error: null };
  db.throws = null;
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe("getConsoleHealth", () => {
  it("asks for the card now, and reads it", async () => {
    expect(await getConsoleHealth()).toEqual({
      at: "2026-11-28T12:00:00.123456+00:00",
      errors: {
        day: 21,
        week: 45,
        overflow: {
          server: { day: 11, week: 17 },
          browser: { day: 4, week: 9 },
        },
        shares: {
          server: { day: 17, week: 36, places: 4 },
          browser: { day: 4, week: 9, places: 0 },
        },
        rows: [
          {
            routePath: "/(app)/clock/page",
            kind: "render",
            share: "server",
            day: 5,
            week: 9,
            lastAt: "2026-11-28T11:30:00+00:00",
          },
        ],
      },
      jobs: [
        {
          name: "app-errors",
          schedule: "29 4 * * *",
          active: true,
          lastSuccessAt: "2026-11-28T04:29:01.5+00:00",
          lastFailureAt: null,
          failures: 0,
        },
      ],
      calls: {
        since: "2026-11-28T08:00:00+00:00",
        unauthorized: 2,
        lastUnauthorizedAt: "2026-11-28T11:40:00+00:00",
        failed: 0,
        lastFailedAt: null,
        answered: 3,
        lastAnsweredAt: "2026-11-28T11:55:00+00:00",
      },
      vault: { appUrl: true, cronSecret: false },
    });
    // No moment: the database's now.
    expect(db.calls).toEqual([{ fn: "admin_health", args: undefined }]);
    expect(logged).not.toHaveBeenCalled();
  });

  it("keeps the jobs, the calls and Vault null when the database couldn't read them", async () => {
    db.answer = {
      data: { ...answer, jobs: null, calls: null, vault: null },
      error: null,
    };
    expect(await getConsoleHealth()).toMatchObject({
      jobs: null,
      calls: null,
      vault: null,
    });
  });

  it("is null and quiet before the migration reaches the project", async () => {
    db.answer = { data: null, error: { code: "PGRST202", message: "none" } };
    expect(await getConsoleHealth()).toBeNull();
    expect(logged).not.toHaveBeenCalled();
  });

  it("is null for a refusal, logging only its code", async () => {
    db.answer = {
      data: null,
      error: { code: "42501", message: "Platform admins only" },
    };
    expect(await getConsoleHealth()).toBeNull();
    expect(logged).toHaveBeenCalledWith(
      "the errors and jobs card could not be read",
      "42501",
    );
  });

  it("is null when the call throws, logging only a code", async () => {
    db.throws = Object.assign(new Error("fetch failed"), {
      code: "ECONNRESET",
    });
    expect(await getConsoleHealth()).toBeNull();
    expect(logged).toHaveBeenCalledWith(
      "the errors and jobs card could not be read",
      "ECONNRESET",
    );
    db.throws = new Error("no code");
    expect(await getConsoleHealth()).toBeNull();
    expect(logged).toHaveBeenLastCalledWith(
      "the errors and jobs card could not be read",
      "without a code",
    );
  });

  it.each([
    [
      "a count below zero",
      { ...answer, errors: { ...answer.errors, day: -1 } },
    ],
    [
      "a count not whole",
      { ...answer, errors: { ...answer.errors, week: 1.5 } },
    ],
    ["a time that isn't one", { ...answer, at: "yesterday" }],
    ["no errors", { ...answer, errors: undefined }],
    [
      "one overflow for both shares, as before them",
      {
        ...answer,
        errors: {
          ...answer.errors,
          overflow: undefined,
          overflow_day: 15,
          overflow_week: 26,
        },
      },
    ],
    [
      "the browser's overflow missing",
      {
        ...answer,
        errors: {
          ...answer.errors,
          overflow: { server: answer.errors.overflow.server },
        },
      },
    ],
    [
      "one count of places for both shares, as before them",
      {
        ...answer,
        errors: { ...answer.errors, shares: undefined, places: 4 },
      },
    ],
    [
      "the browser's counts missing",
      {
        ...answer,
        errors: {
          ...answer.errors,
          shares: { server: answer.errors.shares.server },
        },
      },
    ],
    [
      "a share without its places",
      {
        ...answer,
        errors: {
          ...answer.errors,
          shares: {
            ...answer.errors.shares,
            browser: { day: 4, week: 9 },
          },
        },
      },
    ],
    [
      "a place without its share",
      {
        ...answer,
        errors: {
          ...answer.errors,
          rows: [{ ...answer.errors.rows[0], share: undefined }],
        },
      },
    ],
    [
      "a place of a share there isn't",
      {
        ...answer,
        errors: {
          ...answer.errors,
          rows: [{ ...answer.errors.rows[0], share: "phone" }],
        },
      },
    ],
    [
      "a job with no schedule",
      { ...answer, jobs: [{ ...answer.jobs[0], schedule: undefined }] },
    ],
    [
      "the calls without their 401s",
      { ...answer, calls: { ...answer.calls, unauthorized: undefined } },
    ],
    [
      "the calls without their last good answer",
      { ...answer, calls: { ...answer.calls, last_answered_at: undefined } },
    ],
    ["no word of Vault", { ...answer, vault: undefined }],
    [
      "a value from Vault instead of whether it is there",
      { ...answer, vault: { app_url: "https://x.test", cron_secret: true } },
    ],
  ])("is null for a shape it doesn't know: %s", async (_, data) => {
    db.answer = { data, error: null };
    expect(await getConsoleHealth()).toBeNull();
    expect(logged).toHaveBeenCalledWith(
      "the errors and jobs card could not be read",
      "a shape it doesn't know",
    );
  });

  it("never keeps a field the database might add", async () => {
    db.answer = {
      data: {
        ...answer,
        errors: {
          ...answer.errors,
          rows: [{ ...answer.errors.rows[0], message: "Dana's phone" }],
        },
      },
      error: null,
    };
    const health = await getConsoleHealth();
    expect(JSON.stringify(health)).not.toContain("Dana");
  });
});
