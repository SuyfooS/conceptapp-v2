import { existsSync, readFileSync } from "node:fs";
import { z } from "zod";
import { hostOfOrigin, isLoopbackHost } from "./outbound";
import type { CheckResult } from "./result";
import { readFindings, readNeverSendStart } from "./run";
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
 * from the page, no session refresh inside a load, no sign-out, no 5xx and
 * no page or console error). The guards of the database once more too.
 */

const Outbound = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("request"),
    run: z.string(),
    via: z.string(),
    origin: z.string(),
    loopback: z.boolean(),
  }),
  z.object({ kind: z.literal("self-check"), run: z.string(), ok: z.boolean() }),
]);

test("nothing was sent, and nothing left this machine", async () => {
  const testInfo = test.info();
  const env = readRunEnv(process.env);
  const run = env.MEASURE_RUN_ID;
  const checks: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail: string) =>
    checks.push({ kind: "check", check: name, ok, detail });
  const sql = localDatabase(process.env);
  try {
    try {
      await sql.begin((tx) => runPart(tx, "00-guard", {}));
      check("guard", true, "00-guard, at the end");
    } catch (error) {
      check("guard", false, (error as Error).message);
    }

    const start = readNeverSendStart(run);
    const [sms] = await sql<{ count: number; since: number }[]>`
      select count(*)::int as count,
        count(*) filter (where created_at >= ${start?.seedAnchor ?? new Date(0).toISOString()}::timestamptz)::int as since
      from dev.sms_codes`;
    check(
      "sms",
      start !== null && sms?.count === start.smsCount && sms.since === 0,
      start
        ? `${sms?.count ?? 0} codes now, ${start.smsCount} before the run, ${sms?.since ?? 0} since the seed`
        : "No count from before the run: setup did not get that far",
    );

    const [push] = await sql<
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
    check(
      "push",
      push?.devices === 0 && push.pushed === 0 && push.deliveries === 0,
      `${push?.devices ?? "?"} devices, ${push?.pushed ?? "?"} lines not 'none', ${push?.deliveries ?? "?"} deliveries`,
    );
  } finally {
    await sql.end();
  }

  const path = outPath(FILES.outbound);
  const outbound = existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => Outbound.parse(JSON.parse(line)))
        .filter((line) => line.run === run)
    : [];
  const away = outbound.filter(
    (line) =>
      line.kind === "request" &&
      (!line.loopback || !isLoopbackHost(hostOfOrigin(line.origin))),
  );
  const heard = outbound.some((line) => line.kind === "self-check" && line.ok);
  check(
    "outbound",
    heard && away.length === 0,
    heard
      ? away.length === 0
        ? `${outbound.length} records, all on this machine`
        : away
            .map((line) => (line.kind === "request" ? line.origin : ""))
            .join(", ")
      : "The recorder's self-check never passed, so it proves nothing",
  );

  const findings = readFindings(run);
  check(
    "loads",
    findings.length === 0,
    findings.length === 0
      ? "none"
      : findings.map((f) => `${f.where}: ${f.finding}`).join("\n"),
  );

  for (const one of checks) await record(testInfo, run, one);
  expect(
    checks.filter((c) => !c.ok).map((c) => `${c.check}: ${c.detail}`),
  ).toEqual([]);
});
