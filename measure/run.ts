import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dateIn } from "@domain/availability";
import { addMonths } from "@domain/time-clock-format";
import { z } from "zod";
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
  }),
  z.object({
    kind: z.literal("self-check"),
    run: z.string(),
    ok: z.boolean(),
    seen: z.object({ fetch: z.boolean(), http: z.boolean(), net: z.boolean() }),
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
