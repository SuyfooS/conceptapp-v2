import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CONSOLE_JOBS } from "@domain/console-health";
import { describe, expect, it } from "vitest";
import he from "../messages/he.json";

// Every pg_cron job the migrations schedule is switched off by the local
// seed, so the tests run what it runs at times they choose and nothing runs
// at real time under them, and is named in supabase/README.md with the
// count the paragraph gives, where whoever sets up a hosted project reads
// which jobs run and what each needs (H4's review found `audit-guard`
// missing there). The measurement's guards check the same jobs are off
// (PR 12's review found `app-errors` missing from both). The console's card
// for errors and jobs (PR 14) names each and says one missing from a
// database, so its list is the migrations' too, and B11 of
// docs/production.md gives each card's name its name in the database, for
// the SQL that reads a failed run or switches a job back on.

const root = join(__dirname, "..");
const read = (path: string) =>
  readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

const COUNTS = [
  "none",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];

/** The jobs the migrations schedule and don't unschedule later, in order. */
function scheduledJobs(): string[] {
  const jobs: string[] = [];
  const migrations = readdirSync(join(root, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrations) {
    const sql = read(`supabase/migrations/${name}`).replace(/^\s*--.*$/gm, "");
    for (const [, verb, job = ""] of sql.matchAll(
      /cron\.(schedule|unschedule)\(\s*'([a-z0-9-]+)'/g,
    )) {
      const at = jobs.indexOf(job);
      if (verb === "schedule" && at < 0) jobs.push(job);
      if (verb === "unschedule" && at >= 0) jobs.splice(at, 1);
    }
  }
  return jobs;
}

describe("the scheduled jobs", () => {
  const jobs = scheduledJobs();

  it("are found", () => {
    expect(jobs).toContain("notifications");
    expect(jobs).toContain("audit-guard");
  });

  it("are all switched off by the local seed", () => {
    const list =
      /cron\.alter_job\(j\.jobid, active => false\)\s+from cron\.job j\s+where j\.jobname in \(([^)]*)\)/.exec(
        read("supabase/seed.sql"),
      );
    expect(list).not.toBeNull();
    const off = [...(list?.[1] ?? "").matchAll(/'([a-z0-9-]+)'/g)].map(
      ([, job]) => job,
    );
    expect([...off].sort()).toEqual([...jobs].sort());
  });

  it("are each named in supabase/README.md, with their count", () => {
    const readme = read("supabase/README.md");
    for (const job of jobs) expect(readme, job).toContain(`\`${job}\``);
    const count = COUNTS[jobs.length] ?? String(jobs.length);
    expect(readme).toMatch(new RegExp(`switches all\\s+${count}\\s+off`));
  });

  it.each(["measure/scale/sql/00-guard.sql", "measure/scale/scale.db.test.ts"])(
    "are each what the measurement's guard checks is off, in %s",
    (path) => {
      // The scale run stops when a job is on locally (docs/measure.md); a job
      // left out of its list would pass unseen (PR 12's review).
      const list = /j\.active\s+and\s+j\.jobname in \(([^)]*)\)/.exec(
        read(path),
      );
      expect(list).not.toBeNull();
      const checked = [...(list?.[1] ?? "").matchAll(/'([a-z0-9-]+)'/g)].map(
        ([, job]) => job,
      );
      expect([...checked].sort()).toEqual([...jobs].sort());
    },
  );

  it("are the console's card's own list, in the order they came", () => {
    // @domain/console-health gives each its words and says a missing one.
    expect([...CONSOLE_JOBS]).toEqual(jobs);
  });

  it("are each given in B11 of docs/production.md by the card's name and the database's", () => {
    // "כשמשימה צריכה טיפול": the card says a job in Hebrew, the SQL there
    // needs its name.
    const doc = read("docs/production.md");
    for (const job of CONSOLE_JOBS) {
      expect(doc, job).toContain(
        `| ${he.admin.health.jobs.names[job]} | \`${job}\` |`,
      );
    }
  });

  it("are each named in docs/production.md, where the first apply is checked", () => {
    // B3's check after the first Migrate conceptapp-prod run lists them, so
    // a job a migration adds is looked for there too.
    const doc = read("docs/production.md");
    for (const job of jobs) expect(doc, job).toContain(`\`${job}\``);
  });
});
