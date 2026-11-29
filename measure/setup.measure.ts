import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readSnapshot } from "@domain/payroll-diff";
import type { Page, Request } from "@playwright/test";
import { z } from "zod";
import { appWords, monthWords } from "./app-words";
import {
  counterDelay,
  counterState,
  measureLoad,
  messagesFirstKey,
  onGuardedPage,
} from "./collect";
import type { CheckResult, WriteResult } from "./result";
import {
  anchorOf,
  monthsAt,
  type NeverSendStart,
  OutboundLine,
  type RunFile,
  readRunFile,
  writeNeverSendStart,
  writeRunFile,
} from "./run";
import { FILES, outPath, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { runPart } from "./scale/parts";
import {
  anchorRefusal,
  type Person,
  SCALE,
  type Shape,
  shape,
} from "./scale/shape";
import { payPath, payReady, shapeTargets } from "./screens";
import { databaseFacts } from "./statements";
import {
  deviceOf,
  expect,
  findingsTo,
  record,
  signInAs,
  test,
  widthOf,
} from "./test";
import { fill } from "./words";
import { PAYSLIP_TITLE, untouchedCheck } from "./writes";

/**
 * The measuring run's first project (docs/measure.md; the plan's 1.5,
 * "after the commit"): the guards again, the seed it measures and who signs
 * in, then what the screens need before they are measured, through the app
 * as its people do it: the owner closes the two months before this one on
 * /clock/pay, so last month's closed reads are measured, and pairs one
 * clock station. Each step stops the rest when it fails.
 */

test.describe.configure({ mode: "serial" });

const SeedFile = z.object({
  version: z.string(),
  size: z.number(),
  months: z.number(),
  anchor: z.string(),
  ms: z.number(),
  counts: z.record(z.string(), z.record(z.string(), z.number())),
  cost: z
    .object({
      databaseMbAMonth: z.number(),
      // The Storage lines of the cost a month (part 3a's page): ./scale/cost.ts.
      payslipKb: z.number().optional(),
      storageMbAMonth: z.number().optional(),
      monthsUntilFull: z
        .object({ mb50: z.number(), mb200: z.number() })
        .optional(),
      chat: z
        .object({
          picturesADay: z.number(),
          pictureKb: z.number(),
          daysKept: z.object({ mb100: z.number(), mb200: z.number() }),
        })
        .optional(),
    })
    .optional(),
});

/** The cost's Storage lines as the page takes them, or null for a seed file without them. */
function storageOf(cost: z.infer<typeof SeedFile>["cost"]) {
  if (
    !cost ||
    cost.payslipKb === undefined ||
    cost.storageMbAMonth === undefined ||
    !cost.monthsUntilFull ||
    !cost.chat
  ) {
    return null;
  }
  return {
    payslipKb: cost.payslipKb,
    mbAMonth: cost.storageMbAMonth,
    monthsUntilFull: cost.monthsUntilFull,
    chat: cost.chat,
  };
}

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** The outbound recorder's self-check, once the server wrote it: up to 15 seconds. */
async function outboundSelfCheck(run: string): Promise<CheckResult> {
  const path = outPath(FILES.outbound);
  for (let i = 0; i < 150; i += 1) {
    if (existsSync(path)) {
      const checks = readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.includes('"self-check"'))
        .map((line) => OutboundLine.parse(JSON.parse(line)))
        .filter(
          (line): line is Extract<OutboundLine, { kind: "self-check" }> =>
            line.kind === "self-check" && line.run === run,
        );
      if (checks.length > 0) {
        return {
          kind: "check",
          check: "outboundSelfCheck",
          ok: checks.every((c) => c.ok),
          detail: JSON.stringify(checks.map((c) => c.seen)),
        };
      }
    }
    await pause(100);
  }
  return {
    kind: "check",
    check: "outboundSelfCheck",
    ok: false,
    detail: "The server wrote no self-check in 15 seconds",
  };
}

/** What the screens open and press: the shape's, and the team's group, whose id is the database's. */
async function targetsOf(
  sql: ReturnType<typeof localDatabase>,
  s: Shape,
): Promise<RunFile["targets"]> {
  const [team] = await sql<{ id: string }[]>`
    select id::text from public.chat_conversations
    where business_id = ${SCALE.id} and kind = 'team'`;
  if (!team) throw new Error("The test business has no team group");
  return { teamConversation: team.id, ...shapeTargets(s) };
}

test("the guards, the seed it measures, and who signs in", async ({
  browser,
}, testInfo) => {
  const env = readRunEnv(process.env);
  const run = env.MEASURE_RUN_ID;
  const sql = localDatabase(process.env);
  const checks: CheckResult[] = [];
  try {
    await sql.begin((tx) => runPart(tx, "00-guard", {}));
    checks.push({
      kind: "check",
      check: "guard",
      ok: true,
      detail: "00-guard",
    });

    const seedPath = outPath(`seed-${env.MEASURE_PEOPLE}.json`);
    if (!existsSync(seedPath)) {
      throw new Error(
        `${seedPath} is missing: run \`pnpm measure:seed\` with the same MEASURE_PEOPLE first`,
      );
    }
    const seed = SeedFile.parse(JSON.parse(readFileSync(seedPath, "utf8")));

    // The month the seed made is the month measured, and it won't change
    // during the run.
    const now = new Date();
    const months = monthsAt(now);
    const sameMonth =
      monthsAt(new Date(seed.anchor)).thisMonth === months.thisMonth;
    const refusal = anchorRefusal(now, 120);
    checks.push({
      kind: "check",
      check: "months",
      ok: sameMonth && refusal === null,
      detail:
        refusal ??
        (sameMonth
          ? months.thisMonth
          : "seeded in another month: run `pnpm measure:seed` again"),
    });

    // Where the never-send checks start from.
    const [sms] = await sql<{ count: number; last: number }[]>`
      select count(*)::int as count, coalesce(max(id), 0)::int as last
      from dev.sms_codes`;
    const start: NeverSendStart = {
      run,
      smsCount: sms?.count ?? 0,
      smsLastId: sms?.last ?? 0,
      seedAnchor: seed.anchor,
    };
    writeNeverSendStart(start);

    checks.push(await outboundSelfCheck(run));
    await counterState();
    // No hosted pass's round trip left on from a run before (the counter
    // is this run's, but a pass that failed to take its off would slow
    // every load after it).
    await counterDelay(0);

    // Who signs in: the shape of the seed again, from its anchor.
    const s = shape({
      people: env.MEASURE_PEOPLE,
      depth: "history",
      months: seed.months,
      anchor: new Date(seed.anchor),
    });
    const everyone: Person[] = [...s.scale.people, s.admin];
    const person = (id: string | null) => {
      if (id === null) return null;
      const found = everyone.find((p) => p.id === id);
      if (!found) throw new Error(`No person ${id} in the shape`);
      return { id: found.id, email: found.email };
    };
    const need = (id: string) => {
      const found = person(id);
      if (!found) throw new Error(`No person ${id} in the shape`);
      return found;
    };
    const file: RunFile = {
      run,
      people: env.MEASURE_PEOPLE,
      months: seed.months,
      anchor: seed.anchor,
      business: SCALE.id,
      ...months,
      viewers: {
        owner: need(s.viewers.owner),
        scheduler: need(s.viewers.scheduler),
        lead: person(s.viewers.lead),
        worker: need(s.viewers.worker),
        accountant: need(s.viewers.accountant),
        admin: need(s.viewers.admin),
      },
      targets: await targetsOf(sql, s),
    };
    writeRunFile(file);

    // The business as the seed made it: a run before on the same seed left
    // its writes (part 3a's) or its punches (part 3b's, every entry clocked
    // in after the seed's moment), which every screen would read and its
    // own writes would fail on, so a second `pnpm measure` needs a fresh seed.
    const [signs] = await sql<
      {
        published: boolean;
        imported: number;
        payslips: number;
        punched: number;
      }[]
    >`
      select
        exists (
          select 1 from public.schedule_weeks w
          where w.business_id = ${SCALE.id}
            and w.starts_on = ${file.targets.nextWeek}::date
            and w.schedule_published_at is not null
        ) as published,
        (select count(*)::int from public.invites i
          where i.business_id = ${SCALE.id} and i.import_id is not null) as imported,
        (select count(*)::int from public.documents d
          where d.business_id = ${SCALE.id}
            and d.title like ${`${PAYSLIP_TITLE} %`}) as payslips,
        (select count(*)::int from public.time_entries e
          where e.business_id = ${SCALE.id}
            and e.clock_in > ${seed.anchor}::timestamptz) as punched`;
    checks.push(
      untouchedCheck(
        signs ?? { published: false, imported: 0, payslips: 0, punched: 0 },
      ),
    );

    const [pg] = await sql<
      { version: string }[]
    >`select current_setting('server_version') as version`;
    const next = JSON.parse(
      readFileSync(
        join(__dirname, "..", "node_modules", "next", "package.json"),
        "utf8",
      ),
    ) as { version: string };
    await record(testInfo, {
      kind: "meta",
      seed: {
        version: seed.version,
        size: seed.size,
        months: seed.months,
        anchor: seed.anchor,
        ms: seed.ms,
        counts: seed.counts,
        databaseMbAMonth: seed.cost?.databaseMbAMonth ?? null,
        storage: storageOf(seed.cost),
      },
      anchor: anchorOf(now),
      versions: {
        node: process.version,
        chromium: browser.version(),
        next: next.version,
        postgres: pg?.version ?? "",
      },
      // Why an answer could be 500 or more, and whether the screens'
      // statements can be counted (./statements.ts).
      database: await databaseFacts(sql),
    });
  } finally {
    await sql.end();
    for (const check of checks) await record(testInfo, check);
  }
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});

/**
 * Waits for the frame in which the page shows what `shown` looks for,
 * asked in the page every frame (`polling: "raf"`): a write's time to the
 * frame, not to Playwright's assertion retries, which grow to half a second.
 */
async function untilShown(
  page: Page,
  shown: (arg: string) => boolean,
  arg: string,
  timeout: number,
): Promise<void> {
  await page.waitForFunction(shown, arg, { polling: "raf", timeout });
}

/**
 * In the page: a status (role status, or an `<output>`) shown as
 * Playwright's `toBeVisible` takes it, holding `text`, whitespace as
 * `hasText` reads it. Self-contained: Playwright sends its source.
 */
function statusShown(text: string): boolean {
  const flat = (value: string) => value.replace(/\s+/g, " ").trim();
  return Array.from(document.querySelectorAll('[role="status"], output')).some(
    (element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        getComputedStyle(element).visibility !== "hidden" &&
        flat(element.textContent ?? "").includes(flat(text))
      );
    },
  );
}

/** In the page: the station's screen, its QR code shown under `label`. Self-contained. */
function stationShown(label: string): boolean {
  return (
    /\/station$/.test(location.href) &&
    Array.from(document.querySelectorAll('[role="img"]')).some((element) => {
      const box = element.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height > 0 &&
        getComputedStyle(element).visibility !== "hidden" &&
        (element.getAttribute("aria-label") ?? "").includes(label)
      );
    })
  );
}

/**
 * Presses "סגירת החודש" and waits for what the screen says after it: the
 * time from the press to the frame that shows it, and the action's own
 * request. Only an action sent after the press is the close: the screen's
 * note that it was opened is sent once, before.
 */
async function closeOnScreen(page: Page, month: string): Promise<WriteResult> {
  const words = appWords().app.pay;
  const write = "closeMonth";
  if (
    await page
      .getByRole("button", { name: words.reopen.action, exact: true })
      .isVisible()
  ) {
    return {
      kind: "write",
      write,
      detail: month,
      ms: 0,
      actionMs: null,
      done: false,
    };
  }
  const close = page.getByRole("button", {
    name: words.close.action,
    exact: true,
  });
  await expect(close).toBeVisible();
  const actions: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) {
      actions.push(request);
    }
  });
  const done = fill(words.close.done, { month: monthWords(month) });
  const started = Date.now();
  await close.click();
  await untilShown(page, statusShown, done, 180_000);
  const ms = Date.now() - started;
  // What the frame showed, as the screen's role names it.
  await expect(
    page.getByRole("status").filter({ hasText: done }),
  ).toBeVisible();
  const action = actions[0];
  let actionMs: number | null = null;
  if (action) {
    const response = await action.response();
    await response?.finished();
    const timing = action.timing();
    actionMs = timing.responseEnd >= 0 ? Math.round(timing.responseEnd) : null;
  }
  return { kind: "write", write, detail: month, ms, actionMs, done: true };
}

test("the owner closes the two months before this one on /clock/pay", async ({
  browser,
}, testInfo) => {
  test.setTimeout(15 * 60_000);
  const env = readRunEnv(process.env);
  const run = readRunFile(env.MEASURE_RUN_ID);
  const owner = await signInAs(run, "owner");
  const firstKey = messagesFirstKey();
  const checks: CheckResult[] = [];

  for (const [index, month] of [run.twoAgo, run.lastMonth].entries()) {
    const done: { write?: WriteResult } = {};
    const load = await measureLoad({
      browser,
      device: deviceOf(testInfo),
      state: owner,
      path: payPath(month),
      ready: payReady(widthOf(testInfo)),
      // The route's first request since `next start`: its cold load.
      kind: index === 0 ? "cold" : "warm",
      sample: 0,
      firstKey,
      // M-1's load too: only M-2's is recorded as a part, but both loads'
      // findings must fail the run.
      findingsTo: findingsTo(testInfo, run.run),
      after: async (page) => {
        done.write = await closeOnScreen(page, month);
      },
    });
    if (index === 0) {
      await record(testInfo, {
        kind: "cold",
        screen: "pay",
        viewer: "owner",
        month,
        load,
      });
      checks.push({
        kind: "check",
        check: "counter",
        ok: load.supabase.count > 0,
        detail:
          load.supabase.count > 0
            ? `${load.supabase.count} requests`
            : "No request reached the counter: build with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101",
      });
    }
    if (done.write) await record(testInfo, done.write);
  }

  // What the pay screens read last month from: the snapshot each close kept.
  const sql = localDatabase(process.env);
  try {
    const rows = await sql<{ month: string; snapshot: unknown }[]>`
      select to_char(month, 'YYYY-MM') as month, snapshot
      from public.payroll_months
      where business_id = ${run.business}
        and month in (${`${run.twoAgo}-01`}::date, ${`${run.lastMonth}-01`}::date)
        and reopened_at is null`;
    const read = [run.twoAgo, run.lastMonth].map((month) => {
      const row = rows.find((r) => r.month === month);
      return {
        month,
        closed: Boolean(row),
        reads: Boolean(row && readSnapshot(row.snapshot)),
      };
    });
    checks.push({
      kind: "check",
      check: "snapshots",
      ok: read.every((r) => r.closed && r.reads),
      detail: JSON.stringify(read),
    });
  } finally {
    await sql.end();
  }
  for (const check of checks) await record(testInfo, check);
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});

test("the owner locks a device as the clock station", async ({
  browser,
}, testInfo) => {
  const env = readRunEnv(process.env);
  const run = readRunFile(env.MEASURE_RUN_ID);
  const words = appWords().app.clock;
  // A session of its own: locking ends the session on that device.
  const owner = await signInAs(run, "owner");
  // Refused and heard as a load is, and kept in the run's findings when the
  // page closes, a failed test's too: never-send's "loads" fails on them.
  const findings: string[] = [];
  await onGuardedPage(
    browser,
    {
      device: deviceOf(testInfo),
      state: owner,
      findings,
      findingsTo: findingsTo(testInfo, run.run),
    },
    async (page) => {
      await page.goto("/clock/code");
      await page.getByRole("button", { name: words.station.lock.open }).click();
      const sheet = page.getByRole("dialog", {
        name: words.station.lock.title,
      });
      await sheet.getByLabel(words.station.lock.name).fill("השער הראשי");
      const started = Date.now();
      await sheet
        .getByRole("button", { name: words.station.lock.submit })
        .click();
      await untilShown(page, stationShown, words.code.qrLabel, 60_000);
      const ms = Date.now() - started;
      await expect(page).toHaveURL(/\/station$/);
      await expect(
        page.getByRole("img", { name: words.code.qrLabel }),
      ).toBeVisible();
      await record(testInfo, {
        kind: "write",
        write: "pairStation",
        detail: "השער הראשי",
        ms,
        actionMs: null,
        done: true,
      });
    },
  );
  expect(findings).toEqual([]);
});
