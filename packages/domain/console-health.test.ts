import { describe, expect, it } from "vitest";
import {
  CONSOLE_JOBS,
  type ConsoleHealth,
  cadenceOf,
  callsView,
  consoleHealthView,
  errorsView,
  type HealthCalls,
  type HealthErrors,
  type HealthJobRun,
  type HealthVault,
  healthAlerts,
  jobNeedsSomeone,
  jobState,
  jobViews,
  routeAddress,
  vaultMissing,
} from "./console-health";

const AT = "2026-11-28T12:00:00+00:00";
const minutesAgo = (minutes: number) =>
  new Date(Date.parse(AT) - minutes * 60_000).toISOString();

const run = (name: string, over: Partial<HealthJobRun> = {}): HealthJobRun => ({
  name,
  schedule: "29 4 * * *",
  active: true,
  lastSuccessAt: minutesAgo(60),
  lastFailureAt: null,
  failures: 0,
  ...over,
});

/** Every job the migrations make, each running well. */
const allWell = () => CONSOLE_JOBS.map((name) => run(name));

const noErrors: HealthErrors = {
  day: 0,
  week: 0,
  overflowDay: 0,
  overflowWeek: 0,
  places: 0,
  rows: [],
};

const quietCalls: HealthCalls = {
  since: minutesAgo(240),
  unauthorized: 0,
  lastUnauthorizedAt: null,
  failed: 0,
  lastFailedAt: null,
  answered: 12,
  lastAnsweredAt: minutesAgo(1),
};

/** Vault with both values the jobs call with. */
const vaultFull: HealthVault = { appUrl: true, cronSecret: true };

describe("cadenceOf", () => {
  it.each([
    ["* * * * *", { every: "minute" }],
    ["*/1 * * * *", { every: "minute" }],
    ["*/10 * * * *", { every: "minutes", count: 10 }],
    ["23 * * * *", { every: "hour" }],
    ["0 6 * * *", { every: "day" }],
    ["29 4 * * *", { every: "day" }],
    ["07 3 * * *", { every: "day" }],
    ["  17   3 * * *  ", { every: "day" }],
  ] as const)("reads %s", (schedule, cadence) => {
    expect(cadenceOf(schedule)).toEqual(cadence);
  });

  it.each([
    "30 seconds",
    "0 6 * * 1",
    "0 6 1 * *",
    "0-30 * * * *",
    "*/60 * * * *",
    "*/0 * * * *",
    "61 * * * *",
    "0 24 * * *",
    "",
  ])("says %j as written", (schedule) => {
    expect(cadenceOf(schedule)).toEqual({
      every: "other",
      schedule: schedule.trim(),
    });
  });
});

describe("routeAddress", () => {
  it.each([
    ["/(app)/team/[person]/page", "/team/[person]"],
    ["/(admin)/admin/page", "/admin"],
    ["/(app)/chat/(talk)/with/[person]/page", "/chat/with/[person]"],
    ["/cron/notifications/route", "/cron/notifications"],
    ["/health/db/route", "/health/db"],
    ["/page", "/"],
    ["/(app)/page", "/"],
    ["/(app)/@sheet/clock/page", "/clock"],
    ["/proxy", "/proxy"],
    ["  /(app)/clock/page ", "/clock"],
  ])("reads %s as %s", (pattern, address) => {
    expect(routeAddress(pattern)).toBe(address);
  });

  it.each(["?", "-", "", "  "])("knows no place for %j", (pattern) => {
    expect(routeAddress(pattern)).toBeNull();
  });
});

describe("jobState", () => {
  it("is off when switched off, whatever ran before", () => {
    expect(
      jobState({
        active: false,
        lastSuccessAt: null,
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("off");
    expect(
      jobState({
        active: false,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: null,
      }),
    ).toBe("off");
  });

  it("is failing when the last run failed", () => {
    expect(
      jobState({
        active: true,
        lastSuccessAt: minutesAgo(60),
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("failing");
    expect(
      jobState({
        active: true,
        lastSuccessAt: null,
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("failing");
  });

  it("is ok when it ran well since its last failure", () => {
    expect(
      jobState({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: minutesAgo(60),
      }),
    ).toBe("ok");
    expect(
      jobState({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: null,
      }),
    ).toBe("ok");
  });

  it("is ok when a success and a failure end at the same moment", () => {
    expect(
      jobState({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("ok");
  });

  it("is never when nothing ran in the week", () => {
    expect(
      jobState({ active: true, lastSuccessAt: null, lastFailureAt: null }),
    ).toBe("never");
  });

  it("puts failing, missing and off in the warning colour", () => {
    expect(
      (["failing", "missing", "off", "never", "ok"] as const).map(
        jobNeedsSomeone,
      ),
    ).toEqual([true, true, true, false, false]);
  });
});

describe("jobViews", () => {
  it("keeps the migrations' order when every job runs well", () => {
    const views = jobViews([...allWell()].reverse());
    expect(views.map((job) => job.name)).toEqual([...CONSOLE_JOBS]);
    expect(views.every((job) => job.state === "ok")).toBe(true);
    expect(views[0]).toEqual({
      key: "notifications:8",
      name: "notifications",
      known: "notifications",
      state: "ok",
      cadence: { every: "day" },
      lastSuccessAt: minutesAgo(60),
      lastFailureAt: null,
      failures: 0,
    });
  });

  it("puts what needs someone first: failing, missing, off, then not run", () => {
    const jobs = allWell()
      .filter((job) => job.name !== "chat")
      .map((job) => {
        if (job.name === "app-errors") {
          return { ...job, lastFailureAt: minutesAgo(2), failures: 3 };
        }
        if (job.name === "notifications") return { ...job, active: false };
        if (job.name === "payroll") return { ...job, lastSuccessAt: null };
        return job;
      });
    expect(jobViews(jobs).map((job) => `${job.name}=${job.state}`)).toEqual([
      "app-errors=failing",
      "chat=missing",
      "notifications=off",
      "payroll=never",
      "notifications-clean=ok",
      "lists=ok",
      "list-photos=ok",
      "order-taking=ok",
      "audit-guard=ok",
    ]);
  });

  it("says a job the database lacks, with no cadence and no runs", () => {
    const views = jobViews(allWell().filter((job) => job.name !== "lists"));
    expect(views[0]).toEqual({
      key: "lists:missing",
      name: "lists",
      known: "lists",
      state: "missing",
      cadence: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      failures: 0,
    });
  });

  it("lists a job no migration makes after the known ones of its state, by name", () => {
    const views = jobViews([
      ...allWell(),
      run("zeta-by-hand", { schedule: "30 seconds" }),
      run("alpha-by-hand"),
      run(""),
    ]);
    expect(views.slice(-3).map((job) => [job.name, job.known])).toEqual([
      ["", null],
      ["alpha-by-hand", null],
      ["zeta-by-hand", null],
    ]);
    expect(views.at(-1)?.cadence).toEqual({
      every: "other",
      schedule: "30 seconds",
    });
  });

  it("gives a name seen twice two keys", () => {
    const views = jobViews([...allWell(), run("payroll")]);
    const keys = views.map((job) => job.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("errorsView", () => {
  it("reads each place as an address, with its kind's words when known", () => {
    const view = errorsView({
      day: 6,
      week: 21,
      overflowDay: 0,
      overflowWeek: 0,
      places: 3,
      rows: [
        {
          routePath: "/(app)/clock/page",
          kind: "render",
          day: 5,
          week: 9,
          lastAt: minutesAgo(30),
        },
        {
          routePath: "?",
          kind: "server",
          day: 1,
          week: 1,
          lastAt: minutesAgo(90),
        },
        {
          routePath: "/(app)/me/page",
          kind: "client",
          day: 0,
          week: 11,
          lastAt: minutesAgo(3000),
        },
      ],
    });
    expect(view.places).toEqual([
      {
        key: "render:/(app)/clock/page",
        address: "/clock",
        kind: "render",
        rawKind: "render",
        day: 5,
        week: 9,
        lastAt: minutesAgo(30),
      },
      {
        key: "server:?",
        address: null,
        kind: "server",
        rawKind: "server",
        day: 1,
        week: 1,
        lastAt: minutesAgo(90),
      },
      {
        key: "client:/(app)/me/page",
        address: "/me",
        kind: null,
        rawKind: "client",
        day: 0,
        week: 11,
        lastAt: minutesAgo(3000),
      },
    ]);
    expect(view.more).toBe(0);
    expect(view.overflow).toBeNull();
    expect([view.day, view.week]).toEqual([6, 21]);
  });

  it("counts the places not listed, and the overflow apart", () => {
    const view = errorsView({
      day: 40,
      week: 90,
      overflowDay: 0,
      overflowWeek: 17,
      places: 26,
      rows: Array.from({ length: 20 }, (_, n) => ({
        routePath: `/(app)/p${n}/page`,
        kind: "render",
        day: 1,
        week: 2,
        lastAt: minutesAgo(n),
      })),
    });
    expect(view.more).toBe(6);
    expect(view.overflow).toEqual({ day: 0, week: 17 });
  });

  it("says nothing more when the database lists every place", () => {
    expect(errorsView(noErrors)).toEqual({
      day: 0,
      week: 0,
      places: [],
      more: 0,
      overflow: null,
    });
  });
});

describe("callsView", () => {
  it("keeps a 401 on while no good answer came after it", () => {
    const calls = callsView({
      ...quietCalls,
      unauthorized: 7,
      lastUnauthorizedAt: minutesAgo(3),
      lastAnsweredAt: minutesAgo(30),
    });
    expect(calls.refusedNow).toBe(true);
    expect(calls.failingNow).toBe(false);
  });

  it("keeps it on when nothing ever answered well", () => {
    expect(
      callsView({
        ...quietCalls,
        unauthorized: 2,
        lastUnauthorizedAt: minutesAgo(200),
        answered: 0,
        lastAnsweredAt: null,
      }).refusedNow,
    ).toBe(true);
  });

  it("says the 401s are over once good answers came after them", () => {
    // 401s until 10:30, the secret fixed at 10:31, 202s every minute since,
    // read at 11:00 (pg_net still keeps the 401s for hours).
    const calls = callsView({
      ...quietCalls,
      unauthorized: 40,
      lastUnauthorizedAt: minutesAgo(30),
      answered: 29,
      lastAnsweredAt: minutesAgo(1),
    });
    expect(calls).toMatchObject({
      unauthorized: 40,
      refusedNow: false,
      failingNow: false,
    });
  });

  it("says the other failures are over the same way, and a tie is over", () => {
    expect(
      callsView({
        ...quietCalls,
        failed: 3,
        lastFailedAt: minutesAgo(20),
        lastAnsweredAt: minutesAgo(2),
      }).failingNow,
    ).toBe(false);
    expect(
      callsView({
        ...quietCalls,
        failed: 1,
        lastFailedAt: minutesAgo(2),
        lastAnsweredAt: minutesAgo(2),
      }).failingNow,
    ).toBe(false);
    expect(
      callsView({
        ...quietCalls,
        failed: 1,
        lastFailedAt: minutesAgo(1),
        lastAnsweredAt: minutesAgo(2),
      }).failingNow,
    ).toBe(true);
  });

  it("takes a count with no time as on, and none as off", () => {
    expect(
      callsView({ ...quietCalls, unauthorized: 1, lastUnauthorizedAt: null })
        .refusedNow,
    ).toBe(true);
    expect(callsView(quietCalls)).toMatchObject({
      refusedNow: false,
      failingNow: false,
    });
  });
});

describe("vaultMissing", () => {
  it.each([
    [{ appUrl: true, cronSecret: true }, null],
    [{ appUrl: false, cronSecret: true }, "app_url"],
    [{ appUrl: true, cronSecret: false }, "cron_secret"],
    [{ appUrl: false, cronSecret: false }, "both"],
    [null, null],
  ] as const)("reads %j as %j", (vault, missing) => {
    expect(vaultMissing(vault)).toBe(missing);
  });
});

describe("healthAlerts", () => {
  it("says nothing when all is well", () => {
    expect(
      healthAlerts(
        { errors: noErrors, calls: quietCalls, vault: vaultFull },
        jobViews(allWell()),
      ),
    ).toEqual([]);
  });

  it("says Vault first, then the 401s, then other failed calls, then the jobs, then the errors", () => {
    const jobs = jobViews(
      allWell()
        .filter((job) => job.name !== "audit-guard")
        .map((job) =>
          job.name === "payroll" || job.name === "chat"
            ? { ...job, lastFailureAt: minutesAgo(1) }
            : job.name === "lists"
              ? { ...job, active: false }
              : job,
        ),
    );
    const alerts = healthAlerts(
      {
        errors: {
          ...noErrors,
          day: 4,
          week: 9,
          places: 2,
          rows: [
            {
              routePath: "/(app)/clock/page",
              kind: "render",
              day: 4,
              week: 4,
              lastAt: minutesAgo(10),
            },
            {
              routePath: "/(app)/me/page",
              kind: "render",
              day: 0,
              week: 5,
              lastAt: minutesAgo(3000),
            },
          ],
        },
        calls: {
          ...quietCalls,
          unauthorized: 7,
          lastUnauthorizedAt: minutesAgo(3),
          failed: 2,
          lastFailedAt: minutesAgo(20),
          lastAnsweredAt: minutesAgo(30),
        },
        vault: { appUrl: false, cronSecret: true },
      },
      jobs,
    );
    expect(
      alerts.map((alert) =>
        alert.key === "jobFailing" ? `jobFailing:${alert.job.name}` : alert.key,
      ),
    ).toEqual([
      "vaultMissing",
      "unauthorized",
      "callsFailed",
      "jobFailing:payroll",
      "jobFailing:chat",
      "jobsMissing",
      "jobsOff",
      "errors",
    ]);
    expect(alerts[0]).toEqual({ key: "vaultMissing", missing: "app_url" });
    expect(alerts[1]).toEqual({
      key: "unauthorized",
      count: 7,
      lastAt: minutesAgo(3),
    });
    expect(alerts[2]).toEqual({
      key: "callsFailed",
      count: 2,
      lastAt: minutesAgo(20),
    });
    expect(alerts.find((alert) => alert.key === "jobsMissing")).toMatchObject({
      jobs: [{ name: "audit-guard", state: "missing" }],
    });
    expect(alerts.find((alert) => alert.key === "jobsOff")).toEqual({
      key: "jobsOff",
      count: 1,
    });
    expect(alerts.at(-1)).toEqual({
      key: "errors",
      count: 4,
      places: 1,
      atLeast: false,
      overflow: 0,
    });
  });

  it("says Vault lacks both, with nothing in pg_net", () => {
    expect(
      healthAlerts(
        {
          errors: noErrors,
          calls: {
            ...quietCalls,
            since: null,
            answered: 0,
            lastAnsweredAt: null,
          },
          vault: { appUrl: false, cronSecret: false },
        },
        jobViews(allWell()),
      ),
    ).toEqual([{ key: "vaultMissing", missing: "both" }]);
  });

  it("says nothing of Vault it couldn't read", () => {
    expect(
      healthAlerts({ errors: noErrors, calls: quietCalls, vault: null }, null),
    ).toEqual([]);
  });

  it("raises no 401 or failed call once good answers came after them", () => {
    // 401s and a timeout until 10:30, the secret fixed at 10:31, 202s every
    // minute since, read at 11:00: pg_net still keeps the old answers.
    expect(
      healthAlerts(
        {
          errors: noErrors,
          calls: {
            ...quietCalls,
            unauthorized: 40,
            lastUnauthorizedAt: minutesAgo(30),
            failed: 1,
            lastFailedAt: minutesAgo(31),
            answered: 29,
            lastAnsweredAt: minutesAgo(1),
          },
          vault: vaultFull,
        },
        jobViews(allWell()),
      ),
    ).toEqual([]);
  });

  it("counts the day's errors past the cap with no place", () => {
    expect(
      healthAlerts(
        {
          errors: {
            ...noErrors,
            day: 11,
            week: 11,
            overflowDay: 11,
            overflowWeek: 11,
          },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      { key: "errors", count: 0, places: 0, atLeast: false, overflow: 11 },
    ]);
  });

  it("gives the places only their own errors, and the overflow's apart", () => {
    // The pgTAP fixture's day: 6 by place in two places, 11 past the cap.
    expect(
      healthAlerts(
        {
          errors: {
            day: 17,
            week: 36,
            overflowDay: 11,
            overflowWeek: 17,
            places: 4,
            rows: [
              {
                routePath: "/(app)/clock/page",
                kind: "render",
                day: 5,
                week: 9,
                lastAt: minutesAgo(30),
              },
              {
                routePath: "/(app)/clock/page",
                kind: "action",
                day: 1,
                week: 1,
                lastAt: minutesAgo(110),
              },
              {
                routePath: "/(app)/home/page",
                kind: "render",
                day: 0,
                week: 2,
                lastAt: minutesAgo(1440),
              },
              {
                routePath: "/cron/notifications/route",
                kind: "route",
                day: 0,
                week: 7,
                lastAt: minutesAgo(7200),
              },
            ],
          },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      { key: "errors", count: 6, places: 2, atLeast: false, overflow: 11 },
    ]);
  });

  it("says at least as many places when every place listed had errors in the day", () => {
    const rows = Array.from({ length: 20 }, (_, n) => ({
      routePath: `/(app)/p${n}/page`,
      kind: "render",
      day: 1,
      week: 1,
      lastAt: minutesAgo(n),
    }));
    expect(
      healthAlerts(
        {
          errors: { ...noErrors, day: 30, week: 30, places: 25, rows },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      { key: "errors", count: 30, places: 20, atLeast: true, overflow: 0 },
    ]);
  });

  it("says nothing of the jobs or the calls it couldn't read", () => {
    expect(
      healthAlerts({ errors: noErrors, calls: null, vault: null }, null),
    ).toEqual([]);
  });

  it("names a job whose last run failed even with no success in the week", () => {
    const jobs = jobViews(
      allWell().map((job) =>
        job.name === "notifications"
          ? {
              ...job,
              lastSuccessAt: null,
              lastFailureAt: minutesAgo(1),
              failures: 1440,
            }
          : job,
      ),
    );
    expect(
      healthAlerts(
        { errors: noErrors, calls: quietCalls, vault: vaultFull },
        jobs,
      ),
    ).toEqual([{ key: "jobFailing", job: jobs[0] }]);
  });
});

describe("consoleHealthView", () => {
  it("draws the card from the database's answer", () => {
    const health: ConsoleHealth = {
      at: AT,
      errors: noErrors,
      jobs: allWell(),
      calls: quietCalls,
      vault: vaultFull,
    };
    const view = consoleHealthView(health);
    expect(view.at).toBe(AT);
    expect(view.alerts).toEqual([]);
    expect(view.errors.places).toEqual([]);
    expect(view.jobs?.map((job) => job.name)).toEqual([...CONSOLE_JOBS]);
    expect(view.calls).toEqual({
      ...quietCalls,
      refusedNow: false,
      failingNow: false,
    });
    expect(view.vault).toBe(vaultFull);
  });

  it("keeps a part it couldn't read as null", () => {
    const view = consoleHealthView({
      at: AT,
      errors: noErrors,
      jobs: null,
      calls: null,
      vault: null,
    });
    expect(view.jobs).toBeNull();
    expect(view.calls).toBeNull();
    expect(view.vault).toBeNull();
    expect(view.alerts).toEqual([]);
  });

  it("says every job missing from a database that has none", () => {
    const view = consoleHealthView({
      at: AT,
      errors: noErrors,
      jobs: [],
      calls: null,
      vault: vaultFull,
    });
    expect(view.jobs?.every((job) => job.state === "missing")).toBe(true);
    expect(view.alerts).toEqual([{ key: "jobsMissing", jobs: view.jobs }]);
  });
});
