import { describe, expect, it } from "vitest";
import { BROWSER_ERROR_KINDS } from "./browser-errors";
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
  stallMinutes,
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

/** The schedules the migrations give each job. */
const SCHEDULES: Record<(typeof CONSOLE_JOBS)[number], string> = {
  notifications: "* * * * *",
  "notifications-clean": "17 3 * * *",
  payroll: "0 6 * * *",
  lists: "* * * * *",
  "list-photos": "43 3 * * *",
  chat: "*/10 * * * *",
  "order-taking": "23 * * * *",
  "audit-guard": "41 2 * * *",
  "app-errors": "29 4 * * *",
  register: "27 3 * * *",
};

/** Every job with its own schedule, each last run `minutes` before AT. */
const allRanAgo = (minutes: number) =>
  CONSOLE_JOBS.map((name) =>
    run(name, {
      schedule: SCHEDULES[name],
      lastSuccessAt: minutesAgo(minutes),
    }),
  );

/** Neither share's overflow row counted anything. */
const noOverflow: HealthErrors["overflow"] = {
  server: { day: 0, week: 0 },
  browser: { day: 0, week: 0 },
};

/** Neither share had an error in the week. */
const noShares: HealthErrors["shares"] = {
  server: { day: 0, week: 0, places: 0 },
  browser: { day: 0, week: 0, places: 0 },
};

const noErrors: HealthErrors = {
  day: 0,
  week: 0,
  overflow: noOverflow,
  shares: noShares,
  rows: [],
};

/** `count` places of a share, the newest first, each seen once in the day. */
const placesOf = (share: "server" | "browser", count: number, from = 0) =>
  Array.from({ length: count }, (_, n) => ({
    routePath: share === "server" ? `/(app)/p${n}/page` : `/flood-${n}`,
    kind: share === "server" ? "render" : "browser",
    share,
    day: 1,
    week: 1,
    lastAt: minutesAgo(from + n),
  }));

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

describe("stallMinutes", () => {
  it.each([
    ["* * * * *", 10],
    ["*/2 * * * *", 10],
    ["*/5 * * * *", 15],
    ["*/10 * * * *", 30],
    ["23 * * * *", 120],
    ["29 4 * * *", null],
    ["0 6 * * 1", null],
    ["30 seconds", null],
  ] as const)("waits for %s %j minutes", (schedule, minutes) => {
    expect(stallMinutes(cadenceOf(schedule))).toBe(minutes);
  });
});

describe("jobState", () => {
  /** A job's state at AT: once a day unless `over` gives a schedule. */
  const stateOf = (over: Partial<HealthJobRun>) =>
    jobState(run("job", over), AT);

  it("is off when switched off, whatever ran before", () => {
    expect(
      stateOf({
        active: false,
        lastSuccessAt: null,
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("off");
    expect(
      stateOf({
        active: false,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: null,
      }),
    ).toBe("off");
    expect(
      stateOf({
        active: false,
        schedule: "* * * * *",
        lastSuccessAt: minutesAgo(2880),
        lastFailureAt: null,
      }),
    ).toBe("off");
  });

  it("is failing when the last run failed", () => {
    expect(
      stateOf({
        active: true,
        lastSuccessAt: minutesAgo(60),
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("failing");
    expect(
      stateOf({
        active: true,
        lastSuccessAt: null,
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("failing");
    expect(
      stateOf({
        schedule: "* * * * *",
        lastSuccessAt: minutesAgo(2880),
        lastFailureAt: minutesAgo(1),
      }),
    ).toBe("failing");
  });

  it("is ok when it ran well since its last failure", () => {
    expect(
      stateOf({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: minutesAgo(60),
      }),
    ).toBe("ok");
    expect(
      stateOf({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: null,
      }),
    ).toBe("ok");
  });

  it("is ok when a success and a failure end at the same moment", () => {
    expect(
      stateOf({
        active: true,
        lastSuccessAt: minutesAgo(5),
        lastFailureAt: minutesAgo(5),
      }),
    ).toBe("ok");
  });

  it("is never when nothing ran in the week", () => {
    expect(
      stateOf({ active: true, lastSuccessAt: null, lastFailureAt: null }),
    ).toBe("never");
  });

  it("is stalled when the minute job's last run, a success, is two days old", () => {
    // pg_cron stopped: its last tick "succeeded", and nothing ran since.
    expect(
      stateOf({
        schedule: "* * * * *",
        lastSuccessAt: minutesAgo(2880),
        lastFailureAt: null,
      }),
    ).toBe("stalled");
  });

  it.each([
    ["* * * * *", 10],
    ["*/10 * * * *", 30],
    ["23 * * * *", 120],
  ] as const)(
    "is stalled when %s last ran more than %i minutes ago, and ok at that",
    (schedule, minutes) => {
      expect(stateOf({ schedule, lastSuccessAt: minutesAgo(minutes) })).toBe(
        "ok",
      );
      expect(
        stateOf({ schedule, lastSuccessAt: minutesAgo(minutes + 1) }),
      ).toBe("stalled");
    },
  );

  it("judges by the latest run, a failure too", () => {
    expect(
      stateOf({
        schedule: "* * * * *",
        lastSuccessAt: null,
        lastFailureAt: minutesAgo(60),
      }),
    ).toBe("stalled");
    expect(
      stateOf({
        schedule: "*/10 * * * *",
        lastSuccessAt: minutesAgo(600),
        lastFailureAt: minutesAgo(20),
      }),
    ).toBe("failing");
  });

  it("is stalled, not never, when a job that runs often didn't run in the week", () => {
    for (const schedule of ["* * * * *", "*/10 * * * *", "23 * * * *"]) {
      expect(
        stateOf({ schedule, lastSuccessAt: null, lastFailureAt: null }),
        schedule,
      ).toBe("stalled");
    }
  });

  it("leaves a daily job and one as written to its runs, however old", () => {
    expect(stateOf({ lastSuccessAt: minutesAgo(5000) })).toBe("ok");
    expect(
      stateOf({ schedule: "30 seconds", lastSuccessAt: minutesAgo(5000) }),
    ).toBe("ok");
    expect(
      stateOf({
        schedule: "30 seconds",
        lastSuccessAt: null,
        lastFailureAt: null,
      }),
    ).toBe("never");
  });

  it("puts failing, stalled, missing and off in the warning colour", () => {
    expect(
      (["failing", "stalled", "missing", "off", "never", "ok"] as const).map(
        jobNeedsSomeone,
      ),
    ).toEqual([true, true, true, true, false, false]);
  });
});

describe("jobViews", () => {
  it("keeps the migrations' order when every job runs well", () => {
    const views = jobViews([...allWell()].reverse(), AT);
    expect(views.map((job) => job.name)).toEqual([...CONSOLE_JOBS]);
    expect(views.every((job) => job.state === "ok")).toBe(true);
    expect(views[0]).toEqual({
      key: "notifications:9",
      name: "notifications",
      known: "notifications",
      state: "ok",
      cadence: { every: "day" },
      lastSuccessAt: minutesAgo(60),
      lastFailureAt: null,
      failures: 0,
    });
  });

  it("puts what needs someone first: failing, stalled, missing, off, then not run", () => {
    const jobs = allWell()
      .filter((job) => job.name !== "chat")
      .map((job) => {
        if (job.name === "app-errors") {
          return { ...job, lastFailureAt: minutesAgo(2), failures: 3 };
        }
        if (job.name === "notifications") return { ...job, active: false };
        if (job.name === "payroll") return { ...job, lastSuccessAt: null };
        if (job.name === "lists") return { ...job, schedule: "* * * * *" };
        return job;
      });
    expect(jobViews(jobs, AT).map((job) => `${job.name}=${job.state}`)).toEqual(
      [
        "app-errors=failing",
        "lists=stalled",
        "chat=missing",
        "notifications=off",
        "payroll=never",
        "notifications-clean=ok",
        "list-photos=ok",
        "order-taking=ok",
        "audit-guard=ok",
        "register=ok",
      ],
    );
  });

  it("says a job the database lacks, with no cadence and no runs", () => {
    const views = jobViews(
      allWell().filter((job) => job.name !== "lists"),
      AT,
    );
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
    const views = jobViews(
      [
        ...allWell(),
        run("zeta-by-hand", { schedule: "30 seconds" }),
        run("alpha-by-hand"),
        run(""),
      ],
      AT,
    );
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
    const views = jobViews([...allWell(), run("payroll")], AT);
    const keys = views.map((job) => job.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("errorsView", () => {
  it("reads each place as an address, with its kind's words when known", () => {
    const view = errorsView({
      day: 6,
      week: 21,
      overflow: noOverflow,
      shares: { ...noShares, server: { day: 6, week: 21, places: 3 } },
      rows: [
        {
          routePath: "/(app)/clock/page",
          kind: "render",
          share: "server",
          day: 5,
          week: 9,
          lastAt: minutesAgo(30),
        },
        {
          routePath: "?",
          kind: "server",
          share: "server",
          day: 1,
          week: 1,
          lastAt: minutesAgo(90),
        },
        {
          routePath: "/(app)/me/page",
          kind: "client",
          share: "server",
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
        share: "server",
        day: 5,
        week: 9,
        lastAt: minutesAgo(30),
      },
      {
        key: "server:?",
        address: null,
        kind: "server",
        rawKind: "server",
        share: "server",
        day: 1,
        week: 1,
        lastAt: minutesAgo(90),
      },
      {
        key: "client:/(app)/me/page",
        address: "/me",
        kind: null,
        rawKind: "client",
        share: "server",
        day: 0,
        week: 11,
        lastAt: minutesAgo(3000),
      },
    ]);
    expect(view.more).toEqual({ server: 0, browser: 0 });
    expect(view.overflows).toEqual([]);
    expect([view.day, view.week]).toEqual([6, 21]);
  });

  it("gives the phone's kinds their words too", () => {
    // PR 13's /errors writes these; without words the card would say each
    // as "another kind".
    const kinds = Object.values(BROWSER_ERROR_KINDS);
    const view = errorsView({
      ...noErrors,
      day: kinds.length,
      week: kinds.length,
      shares: {
        ...noShares,
        browser: {
          day: kinds.length,
          week: kinds.length,
          places: kinds.length,
        },
      },
      rows: kinds.map((kind, n) => ({
        routePath: "/team/:id",
        kind,
        share: "browser" as const,
        day: 1,
        week: 1,
        lastAt: minutesAgo(n),
      })),
    });
    expect(view.places.map((place) => [place.kind, place.address])).toEqual(
      kinds.map((kind) => [kind, "/team/:id"]),
    );
  });

  it("counts the places not listed, and the overflow apart", () => {
    const view = errorsView({
      day: 40,
      week: 90,
      overflow: { ...noOverflow, server: { day: 0, week: 17 } },
      shares: { ...noShares, server: { day: 40, week: 90, places: 26 } },
      rows: placesOf("server", 20),
    });
    expect(view.more).toEqual({ server: 6, browser: 0 });
    expect(view.overflows).toEqual([{ share: "server", day: 0, week: 17 }]);
  });

  it("lists the server's places before a newer flood from the browser, and counts each share's not listed apart", () => {
    // The finding's flood: the browser's places, refreshed every minute,
    // are newer than every one of the server's, and more than listed.
    const flood = placesOf("browser", 5);
    const server = placesOf("server", 3, 30);
    const view = errorsView({
      ...noErrors,
      day: 8,
      week: 8,
      shares: {
        server: { day: 3, week: 3, places: 3 },
        browser: { day: 5, week: 5, places: 20 },
      },
      rows: [...flood, ...server],
    });
    expect(view.places.map((place) => [place.share, place.rawKind])).toEqual([
      ...server.map(() => ["server", "render"]),
      ...flood.map(() => ["browser", "browser"]),
    ]);
    // Each share's own order, the newest first, is kept.
    expect(view.places.map((place) => place.lastAt)).toEqual(
      [...server, ...flood].map((row) => row.lastAt),
    );
    expect(view.more).toEqual({ server: 0, browser: 15 });
  });

  it("lists each share's overflow apart, the server's first", () => {
    const both = errorsView({
      ...noErrors,
      day: 15,
      week: 26,
      overflow: {
        browser: { day: 4, week: 9 },
        server: { day: 11, week: 17 },
      },
    });
    expect(both.overflows).toEqual([
      { share: "server", day: 11, week: 17 },
      { share: "browser", day: 4, week: 9 },
    ]);
    expect(both.places).toEqual([]);
    // A flood from the browser alone: its overflow only, the server's none.
    expect(
      errorsView({
        ...noErrors,
        day: 80,
        week: 80,
        overflow: { ...noOverflow, browser: { day: 80, week: 80 } },
      }).overflows,
    ).toEqual([{ share: "browser", day: 80, week: 80 }]);
  });

  it("says nothing more when the database lists every place", () => {
    expect(errorsView(noErrors)).toEqual({
      day: 0,
      week: 0,
      places: [],
      more: { server: 0, browser: 0 },
      overflows: [],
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
        jobViews(allWell(), AT),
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
              : job.name === "order-taking"
                ? {
                    ...job,
                    schedule: "23 * * * *",
                    lastSuccessAt: minutesAgo(180),
                  }
                : job,
        ),
      AT,
    );
    const alerts = healthAlerts(
      {
        errors: {
          ...noErrors,
          day: 4,
          week: 9,
          shares: { ...noShares, server: { day: 4, week: 9, places: 2 } },
          rows: [
            {
              routePath: "/(app)/clock/page",
              kind: "render",
              share: "server",
              day: 4,
              week: 4,
              lastAt: minutesAgo(10),
            },
            {
              routePath: "/(app)/me/page",
              kind: "render",
              share: "server",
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
      "jobsStalled",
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
    expect(alerts.find((alert) => alert.key === "jobsStalled")).toMatchObject({
      jobs: [{ name: "order-taking", state: "stalled" }],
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
      share: "server",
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
        jobViews(allWell(), AT),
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
        jobViews(allWell(), AT),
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
            overflow: { ...noOverflow, server: { day: 11, week: 11 } },
            shares: { ...noShares, server: { day: 11, week: 11, places: 0 } },
          },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      {
        key: "errors",
        share: "server",
        count: 0,
        places: 0,
        atLeast: false,
        overflow: 11,
      },
    ]);
  });

  it("gives the places only their own errors, and each share's alert apart, the server's first", () => {
    // The pgTAP fixture's day: 6 by place in two places of the server's,
    // 11 past the server's cap and 4 past the browser's.
    expect(
      healthAlerts(
        {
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
                lastAt: minutesAgo(30),
              },
              {
                routePath: "/(app)/clock/page",
                kind: "action",
                share: "server",
                day: 1,
                week: 1,
                lastAt: minutesAgo(110),
              },
              {
                routePath: "/(app)/home/page",
                kind: "render",
                share: "server",
                day: 0,
                week: 2,
                lastAt: minutesAgo(1440),
              },
              {
                routePath: "/cron/notifications/route",
                kind: "route",
                share: "server",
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
      {
        key: "errors",
        share: "server",
        count: 6,
        places: 2,
        atLeast: false,
        overflow: 11,
      },
      {
        key: "errors",
        share: "browser",
        count: 0,
        places: 0,
        atLeast: false,
        overflow: 4,
      },
    ]);
  });

  it("says at least as many places when every place listed had errors in the day", () => {
    expect(
      healthAlerts(
        {
          errors: {
            ...noErrors,
            day: 30,
            week: 30,
            shares: { ...noShares, server: { day: 30, week: 30, places: 25 } },
            rows: placesOf("server", 20),
          },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      {
        key: "errors",
        share: "server",
        count: 30,
        places: 20,
        atLeast: true,
        overflow: 0,
      },
    ]);
  });

  it("says a flood from the browser apart from the server's own errors, which keep their places and their alert", () => {
    // The finding's flood: 20 places from the browser refreshed every
    // minute, each newer than the server's, 5 of them listed, and 40 more
    // past its share; the server's 3 today in one place, listed first.
    const flood = placesOf("browser", 5).map((row) => ({
      ...row,
      day: 24,
      week: 24,
    }));
    const clock = {
      routePath: "/(app)/clock/page",
      kind: "render",
      share: "server" as const,
      day: 3,
      week: 3,
      lastAt: minutesAgo(50),
    };
    const profile = {
      routePath: "/(app)/me/page",
      kind: "action",
      share: "server" as const,
      day: 0,
      week: 2,
      lastAt: minutesAgo(3000),
    };
    const errors: HealthErrors = {
      day: 523,
      week: 525,
      overflow: { ...noOverflow, browser: { day: 40, week: 40 } },
      shares: {
        server: { day: 3, week: 5, places: 2 },
        browser: { day: 520, week: 520, places: 20 },
      },
      rows: [clock, profile, ...flood],
    };
    expect(healthAlerts({ errors, calls: null, vault: null }, null)).toEqual([
      {
        key: "errors",
        share: "server",
        count: 3,
        places: 1,
        atLeast: false,
        overflow: 0,
      },
      {
        key: "errors",
        share: "browser",
        count: 480,
        places: 5,
        atLeast: true,
        overflow: 40,
      },
    ]);
    // With nothing from the server in the day, the flood raises the
    // browser's alert alone, never the server's.
    expect(
      healthAlerts(
        {
          errors: {
            ...errors,
            day: 520,
            shares: {
              ...errors.shares,
              server: { day: 0, week: 2, places: 1 },
            },
            rows: [profile, ...flood],
          },
          calls: null,
          vault: null,
        },
        null,
      ).map((alert) => (alert.key === "errors" ? alert.share : alert.key)),
    ).toEqual(["browser"]);
  });

  it("never counts more past a share's cap than its day holds", () => {
    // An answer whose overflow rows say more than their share's day (the
    // database's never does, a share's day holds its overflow).
    expect(
      healthAlerts(
        {
          errors: {
            ...noErrors,
            day: 8,
            week: 30,
            overflow: {
              server: { day: 8, week: 20 },
              browser: { day: 5, week: 10 },
            },
            shares: {
              server: { day: 6, week: 20, places: 0 },
              browser: { day: 2, week: 10, places: 0 },
            },
          },
          calls: null,
          vault: null,
        },
        null,
      ),
    ).toEqual([
      {
        key: "errors",
        share: "server",
        count: 0,
        places: 0,
        atLeast: false,
        overflow: 6,
      },
      {
        key: "errors",
        share: "browser",
        count: 0,
        places: 0,
        atLeast: false,
        overflow: 2,
      },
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
      AT,
    );
    expect(
      healthAlerts(
        { errors: noErrors, calls: quietCalls, vault: vaultFull },
        jobs,
      ),
    ).toEqual([{ key: "jobFailing", job: jobs[0] }]);
  });
});

describe("healthAlerts when pg_cron stops", () => {
  const calm = { errors: noErrors, calls: quietCalls, vault: vaultFull };

  it("says nothing while every job ran on time", () => {
    // The minute jobs a minute ago, the chat's within its 10, the hourly
    // within its hour, each daily one within its day.
    const jobs = CONSOLE_JOBS.map((name) =>
      run(name, {
        schedule: SCHEDULES[name],
        lastSuccessAt: minutesAgo(
          name === "chat" ? 9 : name === "order-taking" ? 59 : 1,
        ),
      }),
    );
    expect(healthAlerts(calm, jobViews(jobs, AT))).toEqual([]);
  });

  it("names the four that run often once nothing ran for two days, their last runs successes", () => {
    const jobs = jobViews(allRanAgo(2880), AT);
    expect(
      jobs.filter((job) => job.state === "stalled").map((job) => job.name),
    ).toEqual(["notifications", "lists", "chat", "order-taking"]);
    const alerts = healthAlerts(calm, jobs);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      key: "jobsStalled",
      jobs: [
        { name: "notifications" },
        { name: "lists" },
        { name: "chat" },
        { name: "order-taking" },
      ],
    });
  });

  it("names them too when nothing at all ran in the week", () => {
    const jobs = jobViews(
      CONSOLE_JOBS.map((name) =>
        run(name, { schedule: SCHEDULES[name], lastSuccessAt: null }),
      ),
      AT,
    );
    expect(healthAlerts(calm, jobs)).toEqual([
      {
        key: "jobsStalled",
        jobs: jobs.filter((job) => job.state === "stalled"),
      },
    ]);
    expect(jobs.filter((job) => job.state === "stalled")).toHaveLength(4);
    expect(jobs.filter((job) => job.state === "never")).toHaveLength(6);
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

  it("judges a stall at the moment the database read the card", () => {
    const health = (at: string): ConsoleHealth => ({
      at,
      errors: noErrors,
      jobs: allRanAgo(60),
      calls: quietCalls,
      vault: vaultFull,
    });
    expect(consoleHealthView(health(AT)).alerts).toMatchObject([
      {
        key: "jobsStalled",
        jobs: [{ name: "notifications" }, { name: "lists" }, { name: "chat" }],
      },
    ]);
    expect(consoleHealthView(health(minutesAgo(59))).alerts).toEqual([]);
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
