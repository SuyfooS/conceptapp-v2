import { existsSync, readFileSync } from "node:fs";
import type { CheckResult } from "./result";
import {
  neverSendChecks,
  OutboundLine,
  readFindings,
  readNeverSendStart,
} from "./run";
import { FILES, outPath, readRunEnv } from "./run-env";
import { localDatabase } from "./scale/guard";
import { PREFIX } from "./scale/ids";
import { runPart } from "./scale/parts";
import { NEIGHBOUR, SCALE } from "./scale/shape";
import { expect, record, test } from "./test";

/**
 * The never-send checks (the plan's 2.6 and 6, docs/measure.md): run last,
 * after every other project, as setup's teardown, so they run even when a
 * project before them failed. Each is an assertion that fails the run: no
 * new SMS code, no notification that went to a phone, no origin off this
 * machine from the server, and every load clean (nothing off this machine
 * from the page, no session refresh inside a load, no sign-out, no 5xx, no
 * page or console error, no silent cut, and what the screen shows as in the
 * database). The guards of the database once more too. Part 3a's writes
 * come before it: their lines are among those checked for a phone, and
 * each write's own findings (a line for a phone, a delivery, an SMS code,
 * a deadlock, an action's body past 1 MB) are among the loads' findings.
 * The verdicts are `neverSendChecks` (./run.ts), unit-tested; this reads
 * what they need.
 */

test("nothing was sent, nothing left this machine, and every load passed its checks", async () => {
  const testInfo = test.info();
  const env = readRunEnv(process.env);
  const run = env.MEASURE_RUN_ID;
  const checks: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail: string) =>
    checks.push({ kind: "check", check: name, ok, detail });
  const start = readNeverSendStart(run);
  const sql = localDatabase(process.env);
  let sms: { count: number; since: number } | null = null;
  let push: { devices: number; pushed: number; deliveries: number } | null =
    null;
  try {
    try {
      await sql.begin((tx) => runPart(tx, "00-guard", {}));
      check("guardEnd", true, "00-guard, at the end");
    } catch (error) {
      check("guardEnd", false, (error as Error).message);
    }

    const [codes] = await sql<{ count: number; since: number }[]>`
      select count(*)::int as count,
        count(*) filter (where created_at >= ${start?.seedAnchor ?? new Date(0).toISOString()}::timestamptz)::int as since
      from dev.sms_codes`;
    sms = codes ?? null;

    const [pushed] = await sql<
      { devices: number; pushed: number; deliveries: number }[]
    >`
      select
        (select count(*)::int from public.push_subscriptions p
          where p.user_id::text like ${`${PREFIX}-%`}) as devices,
        (select count(*)::int from public.notifications n
          where n.business_id in (${SCALE.id}::uuid, ${NEIGHBOUR.id}::uuid)
            and n.push_state <> 'none') as pushed,
        (select count(*)::int from public.push_deliveries d
          join public.notifications n on n.id = d.notification_id
          where n.business_id in (${SCALE.id}::uuid, ${NEIGHBOUR.id}::uuid)) as deliveries`;
    push = pushed ?? null;
  } finally {
    await sql.end();
  }

  const path = outPath(FILES.outbound);
  const outbound = existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => OutboundLine.parse(JSON.parse(line)))
    : [];
  checks.push(
    ...neverSendChecks({
      run,
      start,
      sms,
      push,
      outbound,
      findings: readFindings(run),
    }),
  );

  for (const one of checks) await record(testInfo, one);
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});
