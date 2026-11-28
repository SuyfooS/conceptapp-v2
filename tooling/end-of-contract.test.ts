import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { PLATFORM_ACTIONS, platformCan } from "@domain/platform";
import { describe, expect, it } from "vitest";
import { BUCKETS } from "./backup-files.mjs";
import { readRepoFile } from "./workflows";

// Closing the pilot, PR 25: docs/end-of-contract.md, the spec for the end of
// a contract with a business (the owner's export, the close in the console,
// the purge after N days), written before any of it is built. It is linked
// from where Orel reads about the agreement and from the roadmap's deferred
// list, and every link and repo path in it leads somewhere. It keeps up with
// the code it rests on: every bucket the migrations create, every table
// whose deletes are refused (known issue 1), every scheduled job, and the
// facts it says about the exports, signing out, devices and the console's
// permission. The repo is public, so it names no phone number, email or
// business. It states no legal duty, period or section as fact: the seven
// years and N are the lawyer's and the agreement's.

const root = join(__dirname, "..");
const DOC = "docs/end-of-contract.md";
const ASK_THE_LAWYER = "לבדוק עם עורך הדין";
const LAWYER = "[ימלא עורך הדין";

const doc = readRepoFile(DOC);
const production = readRepoFile("docs/production.md");
const roadmap = readRepoFile("docs/ROADMAP.md");

/**
 * The part of a markdown file under the heading that starts with `heading`,
 * up to the next heading of its level or higher.
 */
function part(text: string, heading: string): string {
  const lines = text.split("\n");
  const level = /^#+/.exec(heading)?.[0].length ?? 2;
  const start = lines.findIndex((line) => line.startsWith(heading));
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => {
    const hashes = /^(#+) /.exec(line)?.[1];
    return hashes !== undefined && hashes.length <= level;
  });
  return rest.slice(0, end < 0 ? undefined : end).join("\n");
}

/** The cells of each table row in `text`, the header's rule left out. */
function rows(text: string): string[][] {
  return text
    .split("\n")
    .filter((line) => /^\s*\|/.test(line) && !/^\s*\|\s*-/.test(line))
    .map((line) =>
      line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((cell) => cell.trim()),
    );
}

/** The names in backticks in `text`. */
const ticked = (text: string) =>
  [...text.matchAll(/`([^`]+)`/g)].map(([, name = ""]) => name);

/** Every `[words](target)` link's target in `text`. */
function linkTargets(text: string): string[] {
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(
    ([, target = ""]) => target,
  );
}

/** Whether a link leaves the repo's own files: a site, mail, or this page. */
const external = (target: string) =>
  /^(https?:|mailto:|#)/.test(target) || target.startsWith("//");

/** A repo path in backticks: it starts at one of the repo's own folders. */
const REPO_PATH =
  /^(?:app|packages|modules|supabase|tooling|docs|e2e|messages|public|i18n|measure|\.github)\//;

/** What a real business's own name or registration brings with it. */
const NAMED_BUSINESS: readonly RegExp[] = [
  /בע["״]מ/,
  /\b(?:Ltd|Inc|LLC|GmbH)\b/,
  /ח["״.]\s?פ(?![א-ת])/,
  /(?<![א-ת])ע["״.]\s?מ(?![א-ת])/,
  /עוסק (?:מורשה|פטור)/,
  /(?<![\w-])\d{9}(?![\w-])/,
];

/** A phone number in any of the shapes people write one. */
const PHONE: readonly RegExp[] = [
  /(?<![\w.+])\(?0(?:5\d|7\d|[2-489])\)?(?:[- .]?\d){7}(?!\w)/,
  /(?<!\w)\+?972[- .]?\d{1,2}[- .]?\d{3}[- .]?\d{4}(?!\w)/,
  /\+\d[\d ().-]{6,}\d/,
];

const EMAIL = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/;

/** What looks like a secret (as tooling/production-doc.test.ts reads it). */
const SECRET: readonly RegExp[] = [
  /sb_secret_[A-Za-z0-9]/,
  /sb_publishable_[A-Za-z0-9]/,
  /eyJ[A-Za-z0-9_-]{10,}/,
  /\b[0-9a-f]{64}\b/,
  /PRIVATE KEY/,
  /(VAPID_PRIVATE_KEY|CRON_SECRET|EMPLOYEE_DATA_KEKS|SUPABASE_SECRET_KEY)=\S/,
];

/** A section of a law or regulation, by its number. */
const LAW_SECTION =
  /תקנה\s+\d|תקנות\s+\d|סעיף\s+\d+[א-ת]?\s*ל(?:חוק|תקנות)|\b(?:reg|s)\.\s?\d/;

/**
 * A word for a law or a duty, as a word of its own (a prefix letter or two
 * allowed), so "למחוק" or "רחוק" never reads as one.
 */
const DUTY =
  /(?<![א-ת])(?:ה|ב|ל|ש|ו|מה|שה|וה|כ)?(?:חוק|חוקים|חוקי|חובה|חובות|חובת|חייב|חייבת|חייבים|מחויב|מחויבת)(?![א-ת])/;

/** A retention of seven years, however it is written. */
const SEVEN_YEARS = /(?<!\d)7 שנים|שבע שנים|seven years|7 years/i;

/** The migrations, in the order Migrate applies them. */
const MIGRATIONS = readdirSync(join(root, "supabase/migrations"))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const migrationText = new Map<string, string>();

/** A migration's SQL, read once. */
function migration(name: string): string {
  const known = migrationText.get(name);
  if (known !== undefined) return known;
  const sql = readRepoFile(`supabase/migrations/${name}`);
  migrationText.set(name, sql);
  return sql;
}

/** SQL without its whole-line comments: what the database runs. */
const withoutComments = (sql: string) => sql.replace(/^\s*--.*$/gm, "");

/** Each bucket the migrations insert into storage.buckets, with its file. */
function bucketsInMigrations(): Map<string, string> {
  const found = new Map<string, string>();
  for (const name of MIGRATIONS) {
    const sql = withoutComments(migration(name));
    for (const [, id = ""] of sql.matchAll(
      /insert into storage\.buckets\s*\([^)]*\)\s*values\s*\(\s*'([a-z0-9-]+)'/g,
    )) {
      if (!found.has(id)) found.set(id, name);
    }
  }
  return found;
}

/**
 * The tables a trigger keeps from any delete, as the migrations leave them:
 * `create trigger … before [update or] delete … on table`, less one dropped
 * later.
 */
function tablesKeptFromDeletes(): string[] {
  const kept = new Map<string, string>();
  for (const name of MIGRATIONS) {
    const sql = withoutComments(migration(name));
    for (const match of sql.matchAll(
      /create trigger (\w+)\s+before\s+((?:\w+\s+or\s+)*delete(?:\s+or\s+\w+)*)\s+on\s+((?:public|private)\.\w+)|drop trigger (?:if exists )?(\w+)\s+on\s+((?:public|private)\.\w+)/g,
    )) {
      const [, made, , table, dropped, from] = match;
      if (made && table) kept.set(`${table}:${made}`, table);
      if (dropped && from) kept.delete(`${from}:${dropped}`);
    }
  }
  return [...new Set(kept.values())].sort();
}

/**
 * `name` as the migrations leave it: from the last `create [or replace]
 * function name(` to the `$$` that closes its body, with the file it is in.
 */
function lastFunction(name: string): { file: string; body: string } {
  const escaped = name.replace(/\./g, "\\.");
  const head = new RegExp(
    `^create (?:or replace )?function ${escaped}\\(`,
    "gm",
  );
  let found = { file: "", body: "" };
  for (const file of MIGRATIONS) {
    const sql = migration(file);
    for (const match of sql.matchAll(head)) {
      const from = sql.slice(match.index);
      const open = from.indexOf("$$");
      const close = from.indexOf("$$", open + 2);
      expect(open, `${file}: ${name}`).toBeGreaterThan(0);
      expect(close, `${file}: ${name}`).toBeGreaterThan(open);
      found = { file, body: from.slice(0, close + 2) };
    }
  }
  expect(found.body, name).not.toBe("");
  return found;
}

/** The jobs the migrations schedule and don't unschedule later. */
function scheduledJobs(): string[] {
  const jobs: string[] = [];
  for (const name of MIGRATIONS) {
    const sql = withoutComments(migration(name));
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

/** Reading every source file of app/ and packages/ takes seconds on Windows. */
const READS_SOURCES = 60_000;

const sourceText = new Map<string, Map<string, string>>();

/**
 * Every .ts and .tsx file under `folder`, tests left out, by its repo path,
 * with its text: read once.
 */
function sourcesUnder(folder: string): Map<string, string> {
  const known = sourceText.get(folder);
  if (known) return known;
  const found = new Map<string, string>();
  const walk = (at: string) => {
    for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
      const path = posix.join(at, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") walk(path);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(path)) {
        found.set(path, readRepoFile(path));
      }
    }
  };
  walk(folder);
  sourceText.set(folder, found);
  return found;
}

/** The source files under `folders` whose text contains `words`. */
function sourcesWith(folders: readonly string[], words: string): string[] {
  return folders
    .flatMap((folder) => [...sourcesUnder(folder)])
    .filter(([, text]) => text.includes(words))
    .map(([path]) => path)
    .sort();
}

describe("docs/end-of-contract.md", () => {
  it("is linked from production.md's B1, where the agreement and the lawyer are, and from the roadmap's deferred list", () => {
    const b1 = part(production, "## ב1.");
    expect(b1).toContain("(end-of-contract.md)");
    expect(b1).toContain("עורך הדין");
    expect(part(roadmap, "### אחר כך")).toContain("(end-of-contract.md)");
  });

  it("says first that it is a spec, with nothing built yet", () => {
    const [title = "", first = ""] = doc
      .split("\n")
      .filter((line) => line.trim() !== "");
    expect(title).toMatch(/^# /);
    expect(first).toContain("מפרט בלבד");
    expect(first).toContain("שום דבר כאן עוד לא בנוי");
    expect(first).toContain(ASK_THE_LAWYER);
  });

  it("has the export, the close, the purge, what the business keeps and the build's tests, in that order", () => {
    const titles = [...doc.matchAll(/^## (.+)$/gm)].map(([, t = ""]) => t);
    const order = [
      "1. הקובץ של העסק",
      "2. סגירת העסק בקונסולה",
      "3. המחיקה אחרי N ימים",
      "4. מה העסק שומר אחרי המחיקה",
      "5. הבדיקות שהבנייה צריכה",
    ];
    const at = order.map((title) =>
      titles.findIndex((each) => each.startsWith(title)),
    );
    for (const [i, index] of at.entries()) {
      expect(index, order[i]).toBeGreaterThanOrEqual(0);
    }
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("has every relative link lead to a file of the repo", () => {
    const targets = linkTargets(doc).filter((t) => !external(t));
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      const path = target.split("#")[0] ?? "";
      expect(path, target).not.toBe("");
      const full = resolve(root, dirname(DOC), decodeURIComponent(path));
      expect(existsSync(full), target).toBe(true);
      const inside = relative(realpathSync(root), realpathSync(full));
      expect(inside.startsWith(".."), target).toBe(false);
      expect(inside.split(sep).join(posix.sep), target).not.toMatch(
        /^node_modules\//,
      );
    }
  });

  it("names only repo paths that exist", () => {
    const prose = doc.replace(/^\s*```[\s\S]*?^\s*```$/gm, "");
    const paths = ticked(prose).filter((name) => REPO_PATH.test(name));
    expect(paths.length).toBeGreaterThan(10);
    for (const path of paths) {
      expect(existsSync(join(root, path)), path).toBe(true);
    }
  });

  it("carries no business's registration, phone number or email, and nothing like a secret", () => {
    for (const pattern of [...NAMED_BUSINESS, ...PHONE, EMAIL, ...SECRET]) {
      expect(doc, String(pattern)).not.toMatch(pattern);
    }
  });

  it("states no legal duty, period or section as fact", () => {
    expect(doc).not.toMatch(LAW_SECTION);
    const duties = doc.split("\n").filter((line) => DUTY.test(line));
    expect(duties.length).toBeGreaterThan(0);
    for (const line of duties) {
      expect(line.includes(ASK_THE_LAWYER) || line.includes(LAWYER), line).toBe(
        true,
      );
    }
  });

  it("marks the seven years as the lawyer's to check, in what the business keeps", () => {
    const lines = doc.split("\n").filter((line) => SEVEN_YEARS.test(line));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line, line).toContain(ASK_THE_LAWYER);
    const keeps = part(doc, "## 4. ");
    expect(keeps).toMatch(SEVEN_YEARS);
    // Payroll and hours, kept by the business from its export.
    const row = rows(keeps).find((cells) =>
      cells.some((cell) => SEVEN_YEARS.test(cell)),
    );
    expect(row?.[0]).toContain("השכר והשעות");
    expect(row?.[2]).toContain("העסק, מהקובץ");
  });

  it("leaves N blank for the lawyer and the agreement", () => {
    const line =
      part(doc, "## 4. ")
        .split("\n")
        .find((each) => each.startsWith("- **N")) ?? "";
    expect(line).toContain(LAWYER);
    expect(line).toContain("לפי ההסכם");
    expect(line).not.toMatch(/\d/);
    expect(doc).not.toMatch(/\bN\s*=\s*\d/);
    expect(doc).not.toMatch(/\d+\s*ימים\s+(?:אחרי|מ)הסגירה/);
  });

  it("names every bucket the migrations create, with the migration that creates it", () => {
    const made = bucketsInMigrations();
    expect([...made.keys()].sort()).toEqual([...BUCKETS].sort());
    const files = part(doc, "### הקבצים ב-Storage");
    const table = rows(files).slice(1);
    for (const [bucket, file] of made) {
      const row = table.find(([first = ""]) => first === `\`${bucket}\``);
      expect(row, bucket).toBeDefined();
      expect(row?.[1], bucket).toBe(`\`supabase/migrations/${file}\``);
    }
    expect(table.length).toBe(made.size);
  });

  it("names every table whose deletes a trigger refuses, as known issue 1 stands", () => {
    const kept = tablesKeptFromDeletes();
    expect(kept).toContain("public.time_entries");
    expect(kept).toContain("public.absences");
    const why = part(doc, "### למה אי אפשר");
    for (const table of kept) expect(why, table).toContain(`\`${table}\``);
    // The roadmap's known issue 1 and the migration it rests on still say so.
    expect(part(roadmap, "## תקלות ידועות")).toContain(
      "מחיקת אדם או עסק שיש לו שעות נכשלת",
    );
    const hours = readRepoFile(
      "supabase/migrations/20261110000100_hours_kept.sql",
    );
    expect(hours).toContain("on delete restrict");
    expect(hours).toContain("using errcode = '42501'");
    expect(hours).toContain("current_setting('ca.records_purge', true)");
    for (const word of ["`23503`", "`42501`", "`ca.records_purge`"]) {
      expect(why, word).toContain(word);
    }
    expect(why).toContain("(ROADMAP.md)");
  });

  it("rests on the demo reset's purge, which deletes from every kept table", () => {
    const purge = lastFunction("private.purge_business_records");
    for (const table of tablesKeptFromDeletes()) {
      expect(purge.body, table).toContain(`delete from ${table} `);
    }
    expect(purge.body).toContain(
      "perform set_config('ca.records_purge', business::text, true);",
    );
    expect(part(doc, "### למה אי אפשר")).toContain(
      `\`supabase/migrations/${purge.file}\``,
    );
    // The demo reset refuses a business that isn't a demo.
    expect(lastFunction("public.reset_demo_business").body).toContain(
      "using errcode = 'P0002'",
    );
  });

  it("names every job the migrations schedule, each once, with what the close does to it", () => {
    const jobs = scheduledJobs();
    expect(jobs).toContain("notifications");
    const table = rows(part(doc, "### המשימות של המסד"))
      .slice(1)
      .flatMap(([job = ""]) => ticked(job));
    expect([...table].sort()).toEqual([...jobs].sort());
    // The jobs that write for a business stop by their module's switch.
    expect(lastFunction("private.payroll_tick").body).toContain(
      "private.module_enabled(b.id, 'time_clock'::public.module_key)",
    );
    expect(lastFunction("private.lists_tick").body).toContain(
      "private.module_enabled(b.id, 'lists'::public.module_key)",
    );
    expect(lastFunction("private.run_reminders").body).toContain(
      "private.module_enabled(",
    );
  });

  it("says what the two exports that exist do: the payroll file logged first, the documents for the office", () => {
    const pay = readRepoFile("app/(app)/clock/pay/export/route.ts");
    expect(pay.indexOf("await notePayrollExport(")).toBeGreaterThan(0);
    expect(pay.indexOf("await notePayrollExport(")).toBeLessThan(
      pay.indexOf("return fileResponse(file)"),
    );
    const documents = readRepoFile("app/document-files/download/route.ts");
    expect(documents).toContain(
      "if (!access || access.viewing || !access.office) return missing();",
    );
    expect(documents).toMatch(
      /export function GET\(\): Response \{\s+return onlyPost\(\);/,
    );
    expect(readRepoFile("packages/domain/documents-download.ts")).toMatch(
      /export const DOCUMENTS_DOWNLOAD_MAX = 5000;/,
    );
    const exportsRow = rows(part(doc, "### מה כבר יורד היום")).slice(1);
    expect(exportsRow[0]?.[1]).toContain(
      "`app/(app)/clock/pay/export/route.ts`",
    );
    expect(exportsRow[1]?.[1]).toContain(
      "`app/document-files/download/route.ts`",
    );
  });

  it(
    "says the hiring file's export is in the database with no screen",
    () => {
      expect(lastFunction("public.export_employee_files").body).toContain(
        "'employee.export'",
      );
      expect(readRepoFile("packages/db/employee-files.ts")).toContain(
        "export async function exportEmployeeFiles(",
      );
      expect(sourcesWith(["app"], "exportEmployeeFiles")).toEqual([]);
      expect(part(doc, "### מה כבר יורד היום")).toContain("בלי מסך");
    },
    READS_SOURCES,
  );

  it(
    "says why nobody is signed out: no path signs another person out",
    () => {
      expect(sourcesWith(["app", "packages"], "admin.signOut(")).toEqual([
        "app/(auth)/otp.ts",
      ]);
      for (const name of MIGRATIONS) {
        expect(withoutComments(migration(name)), name).not.toContain(
          "auth.sessions",
        );
      }
      expect(part(doc, "### מה לא נוגעים בו")).toContain("`app/(auth)/otp.ts`");
    },
    READS_SOURCES,
  );

  it("says devices belong to a person, not to a business", () => {
    const push = readRepoFile("supabase/migrations/20261109000500_push.sql");
    const from = push.indexOf("create table public.push_subscriptions (");
    expect(from).toBeGreaterThan(0);
    const table = push.slice(from, push.indexOf(");", from));
    expect(table).toContain(
      "user_id uuid not null references public.profiles (id) on delete cascade",
    );
    expect(table).not.toContain("business_id");
    expect(part(doc, "### מה הסגירה עושה")).toContain(
      "`public.push_subscriptions` הם של אדם, לא של עסק",
    );
  });

  it("says a membership's end closes its employment period, which the close must skip", () => {
    expect(lastFunction("private.track_employment").body).toContain(
      "set ended_on = greatest(p.started_on, local_day)",
    );
    expect(part(doc, "### מה הסגירה עושה")).toContain(
      "`private.track_employment`",
    );
  });

  it(
    "gives the close to platform admins by the console's unused delete permission",
    () => {
      expect(PLATFORM_ACTIONS).toContain("businesses.delete");
      expect(platformCan("platform_admin", "businesses.delete")).toBe(true);
      expect(platformCan("onboarder", "businesses.delete")).toBe(false);
      expect(sourcesWith(["app", "packages"], "businesses.delete")).toEqual([
        "packages/domain/platform.ts",
      ]);
      expect(part(doc, "## 2. ")).toContain(
        "`businesses.delete`, שכבר מוגדרת ב-`packages/domain/platform.ts` ולא בשימוש בשום מקום",
      );
    },
    READS_SOURCES,
  );

  it("keeps chat out after the close, since chat has no branch for owners", () => {
    const chat = readRepoFile("supabase/migrations/20261111000200_chat.sql");
    expect(chat).toContain(
      "a private chat is read by its two people and by nobody else",
    );
    expect(chat).toContain("No policy or function here has a branch for");
    expect(part(doc, "### מה נשאר לבעלים עד המחיקה")).toContain(
      "**הקובץ של העסק, בלי הצ'אט.**",
    );
  });
});
