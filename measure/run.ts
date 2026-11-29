import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dateIn } from "@domain/availability";
import { addMonths } from "@domain/time-clock-format";
import { z } from "zod";
import { hostOfOrigin, isLoopbackHost } from "./outbound";
import type { CheckResult } from "./result";
import { FILES, outPath } from "./run-env";
import { ZONE } from "./scale/ids";

/**
 * The run's own facts, written once by the setup project and read by the
 * others (docs/measure.md): the seed they measure, its months, and who
 * signs in. Each project runs in a worker of its own, so they share a file
 * under measure/out, never memory. Also the findings: each load's hard
 * failures, appended as they are seen, which the last project asserts.
 */

const Person = z.object({ id: z.uuid(), email: z.email() });

export const RunFile = z.object({
  run: z.string(),
  people: z.number(),
  months: z.number(),
  /** The seed's anchor, as seed-<people>.json has it. */
  anchor: z.string(),
  business: z.uuid(),
  /** `YYYY-MM`: this month, the one before, and the one before that. */
  thisMonth: z.string(),
  lastMonth: z.string(),
  twoAgo: z.string(),
  viewers: z.object({
    owner: Person,
    scheduler: Person,
    lead: Person.nullable(),
    worker: Person,
    accountant: Person,
    admin: Person,
  }),
  /**
   * What the screens open and press (./screens.ts), found once by setup in
   * the shape and the database: the team's group (its id is the
   * database's), the procedure sent to everyone, the biggest department,
   * next week's biggest shift on the first day it runs, and the person whose
   * pages are opened (the worker).
   */
  targets: z.object({
    teamConversation: z.uuid(),
    procedureDocument: z.uuid(),
    bigDepartment: z.object({ id: z.uuid(), name: z.string() }),
    bigShift: z
      .object({ name: z.string(), day: z.string(), needed: z.number() })
      .nullable(),
    /** Next week's first day (`YYYY-MM-DD`), the week the builder opens: its shifts are checked against the database. */
    nextWeek: z.string().nullable(),
    person: z.uuid(),
  }),
});
export type RunFile = z.infer<typeof RunFile>;
export type Viewer = keyof RunFile["viewers"];

export function writeRunFile(run: RunFile): void {
  writeFileSync(
    outPath(FILES.run),
    `${JSON.stringify(RunFile.parse(run), null, 2)}\n`,
  );
}

export function readRunFile(run: string): RunFile {
  const path = outPath(FILES.run);
  if (!existsSync(path)) {
    throw new Error(
      "measure/out/run.json is missing: the setup project writes it, so run the whole of `pnpm measure`",
    );
  }
  const parsed = RunFile.parse(JSON.parse(readFileSync(path, "utf8")));
  if (parsed.run !== run) {
    throw new Error(
      "measure/out/run.json is from another run: run the whole of `pnpm measure`",
    );
  }
  return parsed;
}

/** This month in Asia/Jerusalem, and the two before it. */
export function monthsAt(now: Date): {
  thisMonth: string;
  lastMonth: string;
  twoAgo: string;
} {
  const thisMonth = dateIn(now, ZONE).slice(0, 7);
  return {
    thisMonth,
    lastMonth: addMonths(thisMonth, -1),
    twoAgo: addMonths(thisMonth, -2),
  };
}

/** The run's moment, as every result carries it: this month's rows move with it. */
export function anchorOf(now: Date): {
  date: string;
  weekday: number;
  hour: number;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONE,
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    parts.find((p) => p.type === "weekday")?.value ?? "",
  );
  return {
    date: dateIn(now, ZONE),
    weekday,
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 0),
  };
}

/** Where the never-send checks start from: the SMS codes before the run, and the seed's moment. */
export const NeverSendStart = z.object({
  run: z.string(),
  smsCount: z.number(),
  smsLastId: z.number(),
  seedAnchor: z.string(),
});
export type NeverSendStart = z.infer<typeof NeverSendStart>;

export function writeNeverSendStart(start: NeverSendStart): void {
  writeFileSync(
    outPath(FILES.neverSendStart),
    `${JSON.stringify(NeverSendStart.parse(start))}\n`,
  );
}

export function readNeverSendStart(run: string): NeverSendStart | null {
  const path = outPath(FILES.neverSendStart);
  if (!existsSync(path)) return null;
  const start = NeverSendStart.parse(JSON.parse(readFileSync(path, "utf8")));
  return start.run === run ? start : null;
}

/**
 * A line of outbound.jsonl as ./outbound.ts writes it (`OutboundRecord`),
 * read by setup for the self-check and by never-send for every origin.
 */
export const OutboundLine = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("request"),
    run: z.string(),
    via: z.string(),
    origin: z.string(),
    loopback: z.boolean(),
    pid: z.number().optional(),
  }),
  z.object({
    kind: z.literal("self-check"),
    run: z.string(),
    ok: z.boolean(),
    seen: z.object({ fetch: z.boolean(), http: z.boolean(), net: z.boolean() }),
    /** The server's process the recorder is in: part 3a samples its memory during the ZIP. */
    pid: z.number().optional(),
    error: z.string().optional(),
  }),
]);
export type OutboundLine = z.infer<typeof OutboundLine>;

export const Finding = z.object({
  run: z.string(),
  where: z.string(),
  finding: z.string(),
});
export type Finding = z.infer<typeof Finding>;

export function appendFindings(
  run: string,
  where: string,
  findings: readonly string[],
): void {
  for (const finding of findings) {
    appendFileSync(
      outPath(FILES.findings),
      `${JSON.stringify(Finding.parse({ run, where, finding }))}\n`,
    );
  }
}

export function readFindings(run: string): Finding[] {
  const path = outPath(FILES.findings);
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => Finding.parse(JSON.parse(line)))
    .filter((finding) => finding.run === run);
}

/** What the never-send checks read: the database's counts now, and the run's files. */
export type NeverSendSeen = {
  run: string;
  /** Where setup started from, or null when it never got that far. */
  start: NeverSendStart | null;
  /** dev.sms_codes now: every code, and those since the seed's anchor. */
  sms: { count: number; since: number } | null;
  /** The prefix's devices, the test businesses' lines not 'none', their deliveries. */
  push: { devices: number; pushed: number; deliveries: number } | null;
  outbound: readonly OutboundLine[];
  findings: readonly Finding[];
};

/**
 * The never-send checks' verdicts (never-send.measure.ts, which adds the
 * database's guard): no new SMS code, no notification that went to a
 * phone, no origin off this machine from the server, by a recorder whose
 * every self-check of this run passed, and no load's finding. Only this
 * run's lines count. Each is a check that fails the run.
 */
export function neverSendChecks(seen: NeverSendSeen): CheckResult[] {
  const checks: CheckResult[] = [];
  const check = (name: string, ok: boolean, detail: string) =>
    checks.push({ kind: "check", check: name, ok, detail });

  const { start, sms, push } = seen;
  check(
    "sms",
    start !== null &&
      sms !== null &&
      sms.count === start.smsCount &&
      sms.since === 0,
    start
      ? `${sms?.count ?? "?"} codes now, ${start.smsCount} before the run, ${sms?.since ?? "?"} since the seed`
      : "No count from before the run: setup did not get that far",
  );

  check(
    "push",
    push !== null &&
      push.devices === 0 &&
      push.pushed === 0 &&
      push.deliveries === 0,
    `${push?.devices ?? "?"} devices, ${push?.pushed ?? "?"} lines not 'none', ${push?.deliveries ?? "?"} deliveries`,
  );

  const outbound = seen.outbound.filter((line) => line.run === seen.run);
  // The recorder's own word is checked again: a line it marked loopback
  // whose origin isn't this machine is off it all the same.
  const away = outbound.filter(
    (line) =>
      line.kind === "request" &&
      (!line.loopback || !isLoopbackHost(hostOfOrigin(line.origin))),
  );
  const selfChecks = outbound.filter((line) => line.kind === "self-check");
  // Every one, as setup reads them: a second server whose recorder heard
  // nothing proves nothing for that server.
  const heard =
    selfChecks.length > 0 &&
    selfChecks.every((line) => line.kind === "self-check" && line.ok);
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

  const findings = seen.findings.filter((one) => one.run === seen.run);
  check(
    "loads",
    findings.length === 0,
    findings.length === 0
      ? "none"
      : findings.map((f) => `${f.where}: ${f.finding}`).join("\n"),
  );
  return checks;
}
