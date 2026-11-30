import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { escapeCellText } from "@domain/payroll-export";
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
// permission; and, after review, the hiring file's module kept on at the
// close, profile photos left to their sweep, the accounts' queue, the
// export's XLSX, the personal data each export carries, what people read
// after a close and what the purge can't reach; and, after the final check,
// the export's one read past today's module switches, the hiring file's
// download of active people only, the running month's words, the purge's
// files counted and deleted as one set, the lawyer's templates, the three
// shapes and the counts as ICU plurals; and, after the second review, chat
// kept from the secret key, the close's order against a claim or a punch at
// the same moment, the purge started under the business's lock, documents
// after the close, N in two copies, the accounts' queue claimed in the
// database, today's reads from their latest definitions, and the guards for
// N and for duties widened. The repo is public, so it names no phone number,
// email or business. It states no legal duty, period or section as fact: the
// seven years and N are the lawyer's and the agreement's.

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
 * allowed, a bare מ too, so "מחייבות" is one), so "למחוק" or "רחוק" never
 * reads as one. "דין" counts once the lawyer is taken out of the line.
 */
const DUTY =
  /(?<![א-ת])(?:ה|ב|ל|ש|ו|מ|מה|שה|וה|כ)?(?:חוק|חוקים|חוקי|חובה|חובות|חובת|חייב|חייבת|חייבים|חייבות|מחויב|מחויבת|מחויבים|מחויבות|נדרש|נדרשת|נדרשים|נדרשות|תקנות|דין)(?![א-ת])/;

/** The lawyer, who is no duty: "עורך הדין" and its forms. */
const THE_LAWYER = /עור(?:ך|כת|כי|כות)\s+ה?דין/g;

/** Whether `line` names a law or a duty. */
const statesDuty = (line: string) => DUTY.test(line.replace(THE_LAWYER, ""));

/** Hebrew numbers in words, as a count is written. */
const NUMBER_WORDS = [
  "אחד",
  "אחת",
  "שניים",
  "שתיים",
  "שני",
  "שתי",
  "שלושה",
  "שלוש",
  "ארבעה",
  "ארבע",
  "חמישה",
  "חמש",
  "שישה",
  "שש",
  "שבעה",
  "שבע",
  "שמונה",
  "תשעה",
  "תשע",
  "עשרה",
  "עשר",
  "עשרים",
  "שלושים",
  "ארבעים",
  "חמישים",
  "שישים",
  "שבעים",
  "שמונים",
  "תשעים",
  "מאה",
  "מאתיים",
];

/** A period of years, in digits or in words. */
const YEARS = new RegExp(
  `(?:\\d+|(?<![א-ת])(?:${NUMBER_WORDS.join("|")}))\\s*(?:שנים|שנות)(?![א-ת])|(?<![א-ת])(?:ל|ב|ו|ה)?שנתיים(?![א-ת])`,
);

/** A retention of seven years, however it is written. */
const SEVEN_YEARS = /(?<!\d)7 שנים|שבע שנים|seven years|7 years/i;

/** An amount of time: digits, a number in words, or a week, month or year. */
const AMOUNT = `(?:\\d+|(?<![א-ת])(?:${NUMBER_WORDS.join("|")}|חודש|חודשיים|שבוע|שבועיים|שנה|שנתיים)(?![א-ת]))`;

/** The same, less "one", which the doc writes as a word ("כל אחד בקוד שלו"). */
const COUNT = `(?:\\d+|(?<![א-ת])(?:${NUMBER_WORDS.filter((w) => w !== "אחד" && w !== "אחת").join("|")})(?![א-ת]))`;

/**
 * N given a number, in the ways people write it: an amount after the close,
 * the close plus an amount, the purge after an amount, and a number where
 * the doc names N ("N, הימים בין הסגירה", "N מההסכם", "N בקוד", "N אחד לכל
 * העסקים", "N לכל עסק").
 */
const N_WRITTEN: readonly RegExp[] = [
  new RegExp(
    `${AMOUNT}(?:\\s+(?:ימים|יום|שבועות|חודשים|שנים))?\\s+(?:(?:אחרי|לאחר)\\s+|מ)(?:ה?סגירה|סגירת|ש?העסק נסגר|שנסגר)`,
  ),
  new RegExp(`(?<![א-ת])(?:מ|ל|ב|ו|ש)?ה?סגירה\\s+ועוד\\s+${AMOUNT}`),
  new RegExp(`(?<![א-ת])ה?מחיקה\\s+(?:אחרי|לאחר)\\s+${AMOUNT}`),
  new RegExp(
    `${COUNT},?\\s+(?:הימים בין הסגירה|מההסכם|בקוד|אחד לכל העסקים|לכל עסק)`,
  ),
];

/** Whether `line` gives N a number. */
const writesN = (line: string) =>
  N_WRITTEN.some((pattern) => pattern.test(line));

/** The letter N as a word of its own, as the doc names the days. */
const STANDALONE_N = /(?<![\w-])N(?![\w-])/g;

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

/** The inside of the first `using ( … )` in `text`, its parentheses matched. */
function usingOf(text: string): string {
  const at = text.search(/\busing\s*\(/);
  if (at < 0) return "";
  const open = text.indexOf("(", at);
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === "(") depth += 1;
    if (text[i] === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return "";
}

/** `text` with whatever is inside parentheses taken out: its top level. */
function topLevel(text: string): string {
  let depth = 0;
  let out = "";
  for (const ch of text) {
    if (ch === "(") depth += 1;
    if (depth === 0) out += ch;
    if (ch === ")") depth -= 1;
  }
  return out;
}

type Policy = { command: string; using: string; file: string };

/**
 * The policies on `table` as the migrations leave them, by name: each one's
 * command, its `using` and the file that last changed it, following every
 * `alter policy` (a rename or a new `using`) and `drop policy`.
 */
function currentPolicies(table: string): Map<string, Policy> {
  const found = new Map<string, Policy>();
  const statement = new RegExp(
    `(create|alter|drop) policy (?:if exists )?"([^"]+)"\\s+on\\s+${table.replace(/\./g, "\\.")}\\b([^;]*);`,
    "g",
  );
  for (const file of MIGRATIONS) {
    const sql = withoutComments(migration(file));
    for (const [, verb, name = "", rest = ""] of sql.matchAll(statement)) {
      const was = found.get(name);
      if (verb === "drop") {
        found.delete(name);
        continue;
      }
      if (verb === "create") {
        const command =
          /\bfor (select|insert|update|delete|all)\b/.exec(rest)?.[1] ?? "all";
        found.set(name, { command, using: usingOf(rest), file });
        continue;
      }
      expect(was, `${file}: ${name}`).toBeDefined();
      if (!was) continue;
      const renamed = /^\s*rename to "([^"]+)"/.exec(rest)?.[1];
      if (renamed) {
        found.delete(name);
        found.set(renamed, { ...was, file });
      } else {
        found.set(name, { ...was, using: usingOf(rest) || was.using, file });
      }
    }
  }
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

/** The functions the scheduled jobs call: `cron.schedule('job', '…', $$select f(`. */
function jobFunctions(): string[] {
  const found = new Set<string>();
  for (const name of MIGRATIONS) {
    const sql = withoutComments(migration(name));
    for (const [, fn = ""] of sql.matchAll(
      /cron\.schedule\(\s*'[a-z0-9-]+',\s*'[^']+',\s*\$\$select ((?:public|private)\.\w+)\(/g,
    )) {
      found.add(fn);
    }
  }
  return [...found].sort();
}

/** The doc's bullets under `heading`, each one line. */
const bullets = (heading: string) =>
  part(doc, heading)
    .split("\n")
    .filter((line) => line.startsWith("- "));

/** Build PR `n` of the doc's section 5: its line and the lines under it. */
function buildPr(n: number): string {
  const lines = part(doc, "## 5. ").split("\n");
  const start = lines.findIndex((line) => line.startsWith(`${n}. `));
  expect(start, `PR ${n}`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^\d+\. /.test(line));
  return [lines[start], ...rest.slice(0, end < 0 ? undefined : end)].join("\n");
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

  it("states no legal duty, period of years or section as fact", () => {
    expect(doc).not.toMatch(LAW_SECTION);
    const duties = doc
      .split("\n")
      .filter((line) => statesDuty(line) || YEARS.test(line));
    expect(duties.length).toBeGreaterThan(0);
    for (const line of duties) {
      expect(line.includes(ASK_THE_LAWYER) || line.includes(LAWYER), line).toBe(
        true,
      );
    }
    // The ways people write a duty or a period, each caught.
    for (const written of [
      "התקנות מחייבות לשמור את השעות של העסק.",
      "לפי הדין, השכר נשמר אצל העסק.",
      "נדרש לשמור את השעות אצל ConceptApp.",
      "החוק מחייב לשמור את השכר.",
    ]) {
      expect(statesDuty(written), written).toBe(true);
    }
    for (const written of [
      "את השכר והשעות שומרים 3 שנים.",
      "שבע שנות מס",
      "שומרים שנתיים.",
    ]) {
      expect(written).toMatch(YEARS);
    }
    // The lawyer, and words that only look like one, are no duty.
    for (const plain of [
      "לשאול את עורך הדין, לפני הבנייה:",
      "עד שעורך הדין אומר אחרת",
      "למחוק",
      "רחוק",
    ]) {
      expect(statesDuty(plain), plain).toBe(false);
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
    for (const [at, each] of doc.split("\n").entries()) {
      expect(writesN(each), `line ${at + 1}: ${each}`).toBe(false);
    }
    for (const written of [
      "30 ימים אחרי הסגירה",
      "30 יום אחרי הסגירה",
      "90 ימים לאחר הסגירה",
      "30 ימים מהסגירה",
      "תאריך המחיקה: הסגירה ועוד 30 ימים (סעיף 4)",
      "חודש אחרי הסגירה",
      "שלושים ימים אחרי הסגירה",
      "30 ימים אחרי שהעסק נסגר",
      "## 3. המחיקה אחרי 30 ימים",
    ]) {
      expect(writesN(written), written).toBe(true);
    }
    // Every line of the doc that names N, with a number in the place of any
    // one of its N, is caught.
    const own = doc
      .split("\n")
      .filter((each) => new RegExp(STANDALONE_N.source).test(each));
    expect(own.length).toBeGreaterThanOrEqual(10);
    for (const each of own) {
      for (const { index = 0 } of each.matchAll(STANDALONE_N)) {
        const numbered = `${each.slice(0, index)}30${each.slice(index + 1)}`;
        expect(writesN(numbered), numbered).toBe(true);
      }
    }
    // N lives in the code and, for the close's refusal, in the database,
    // held equal as FILE_IDLE_MS is; no date before the close plus N goes.
    expect(line).toContain("`@domain`");
    expect(line).toContain("ואותו מספר במיגרציה של `public.close_business`");
    expect(line).toContain(
      "`tooling/end-of-contract.test.ts` מחזיק את שניהם שווים",
    );
    expect(line).toContain("`tooling/employee-files-guard.test.ts`");
    expect(readRepoFile("tooling/employee-files-guard.test.ts")).toContain(
      "FILE_IDLE_MS / 60_000",
    );
    expect(
      readRepoFile("supabase/migrations/20261127000400_file_step_up.sql"),
    ).toContain("(tooling/employee-files-guard.test.ts keeps them the same)");
    expect(buildPr(2)).toContain("N בקוד ובמסד (סעיף 4)");
    expect(line).toContain("מסרבים לתאריך מוקדם מהסגירה ועוד N");
    expect(part(doc, "## 2. ")).toContain(
      "הצוות יכול לבחור תאריך מאוחר יותר, אף פעם לא מוקדם יותר",
    );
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
      // The one database path that signs another person out is the console's
      // change of a sign-in number (PR 23), which ends every session of
      // theirs, in every business: the spec names it and says why the close
      // takes no such path.
      const signsOut = MIGRATIONS.filter((name) =>
        withoutComments(migration(name)).includes("auth.sessions"),
      );
      expect(signsOut).toEqual(["20261128001200_phone_change.sql"]);
      expect(part(doc, "### מה לא נוגעים בו")).toContain(
        "`supabase/migrations/20261128001200_phone_change.sql`",
      );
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
    // Nor does any later migration make it a business's, or make it again.
    for (const name of MIGRATIONS) {
      const sql = withoutComments(migration(name));
      for (const [statement] of sql.matchAll(
        /alter table (?:if exists )?(?:only )?public\.push_subscriptions\b[^;]*;/g,
      )) {
        expect(statement, name).not.toContain("business_id");
      }
      if (name !== "20261109000500_push.sql") {
        expect(sql, name).not.toMatch(
          /create table (?:if not exists )?public\.push_subscriptions\b/,
        );
      }
    }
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
    // Who reads a conversation, as the migrations leave it: a private chat
    // only its two people, and no branch for an owner.
    const reads = lastFunction("private.chat_reads_from").body;
    const from = reads.indexOf("when 'direct' then");
    const to = reads.indexOf("when 'team' then");
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const direct = reads.slice(from, to);
    expect(direct).toContain("person in (c.person_a, c.person_b)");
    for (const branch of [
      "owner",
      "has_role",
      "holds_perm",
      "businesses_holding",
      "chat_moderates",
    ]) {
      expect(direct, branch).not.toContain(branch);
    }
    expect(part(doc, "### מה מוצע")).toContain("`private.chat_reads_from`");
    const chat = readRepoFile("supabase/migrations/20261111000200_chat.sql");
    expect(chat).toContain(
      "a private chat is read by its two people and by nobody else",
    );
    expect(part(doc, "### מה נשאר לבעלים עד המחיקה")).toContain(
      "**הקובץ של העסק, בלי הצ'אט.**",
    );
  });

  it("keeps the hiring file's module on at the close, so a former worker still reads their own file", () => {
    // The file answers "off" before anything else while its module is off,
    // and the past file then shows only that.
    const file = lastFunction("public.employee_file").body;
    const off = file.indexOf(
      "if not private.module_enabled(business, 'employee_files'::public.module_key) then\n    return jsonb_build_object('access', 'denied', 'reason', 'off');",
    );
    expect(off).toBeGreaterThan(0);
    expect(off).toBeLessThan(file.indexOf("private.file_reader("));
    expect(readRepoFile("app/(account)/me/past/past-file.ts")).toContain(
      'if (read.reason === "off") return { kind: "off", ...frame };',
    );
    // 'self' is any membership of theirs, active or not; every write needs
    // an active one; and no job writes for the module.
    const reader = lastFunction("private.file_reader").body;
    const self = reader.slice(
      reader.indexOf("then 'viewing'::text"),
      reader.indexOf("then 'self'::text"),
    );
    expect(self).toContain("m.user_id = (select auth.uid())");
    expect(self).not.toContain("m.active");
    expect(lastFunction("private.check_file_actor").body).toContain(
      "and m.active",
    );
    const jobs = [...jobFunctions(), "private.run_reminders"];
    expect(jobs).toContain("private.notifications_tick");
    for (const name of jobs) {
      expect(withoutComments(lastFunction(name).body), name).not.toContain(
        "employee_files",
      );
    }
    const step =
      part(doc, "### מה הסגירה עושה")
        .split("\n")
        .find((line) => line.startsWith("8. ")) ?? "";
    expect(step).toContain("חוץ מ-`employee_files`");
    expect(part(doc, "## 5. ")).toContain(
      "עדיין מקבל `self` מ-`public.employee_file` אחרי הסגירה, עד המחיקה",
    );
  });

  it("leaves profile photos to the daily sweep, which removes a deleted account's", () => {
    const sweep = withoutComments(lastFunction("public.expired_avatars").body);
    expect(sweep).toContain("where s.bucket_id = 'avatars'");
    expect(sweep).toContain("select 1 from public.profiles p");
    expect(lastFunction("private.list_photos_tick").body).toContain(
      "public.expired_avatars(",
    );
    const files = part(doc, "### הקבצים ב-Storage");
    const avatars = rows(files).find(([first = ""]) => first === "`avatars`");
    expect(avatars?.[2]).toContain("שום דבר בדרך של המחיקה");
    expect(avatars?.[2]).toContain("`public.expired_avatars`");
    expect(files).not.toContain("profilePhotoOwner");
    expect(part(doc, "## 5. ")).toContain("ושום דבר מ-`avatars`");
  });

  it("keeps the accounts to delete in a queue until each one is deleted", () => {
    const step =
      part(doc, "### מה הדרך של המחיקה עושה")
        .split("\n")
        .find((line) => line.startsWith("5. ")) ?? "";
    expect(step).toContain("באותה טרנזקציה");
    expect(step).toContain("`private.accounts_to_remove`");
    expect(step).toContain("רק אחרי שהמחיקה הצליחה");
    expect(step).toContain("בודק שוב");
    expect(part(doc, "## 5. ")).toContain(
      "`auth.admin.deleteUser` שנכשל פעם אחת משאיר את השורה בתור",
    );
    // Deleting an account takes its profile and every membership with it,
    // and outside any transaction of the database: the queue's row is
    // claimed in the database first, and a claim of an invite waits for it.
    const tenancy = readRepoFile(
      "supabase/migrations/20261013000100_tenancy.sql",
    );
    expect(tenancy).toContain(
      "id uuid primary key references auth.users (id) on delete cascade",
    );
    expect(tenancy).toContain(
      "user_id uuid not null references public.profiles (id) on delete cascade",
    );
    for (const words of [
      "`public.claim_account_removal`",
      "נועלת את השורה בתור (`for update`) ומסמנת בה `deleting_at`",
      "`public.claim_invite` נועל את השורה של האדם בתור, כשיש (`for share`), ומסרב כל עוד היא מסומנת",
      "`public.platform_staff`",
      "השרת מוחק רק חשבון שהשורה שלו סומנה כך",
      "שורה שהמחיקה שלה נכשלה משתחררת",
    ]) {
      expect(step, words).toContain(words);
    }
    const purge = buildPr(4);
    expect(purge).toContain("`public.claim_account_removal`");
    expect(purge).toContain(
      "`public.claim_invite` מסרב כל עוד השורה שלו בתור מסומנת",
    );
    expect(purge).toContain("הזמנה שמנצלים בזמן שהשורה מסומנת מסורבת");
  });

  it("says what the purge can't reach, each provider's records to check, and that the error log can keep a name", () => {
    const cant = bullets("### מה המחיקה לא מגיעה אליו");
    for (const words of ["PITR", "Twilio Verify", "`auth.audit_log_entries`"]) {
      const line = cant.find((each) => each.includes(words)) ?? "";
      expect(line, words).toContain("לבדוק");
    }
    const errors = cant.find((each) => each.includes("`private.app_errors`"));
    expect(errors).toContain("שם שכתוב בתוך הודעת שגיאה יכול להישאר");
    expect(errors).toContain("תקלה ידועה 112");
    expect(roadmap).toContain(
      "112. **שם של אדם בתוך הודעת שגיאה נשאר ביומן השגיאות",
    );
    expect(part(production, "## ב1.")).toContain(
      "שם שכתוב בתוך הודעה יכול להישאר",
    );
  });

  it("names everyone pay may be given to, and the personal data the payroll file and the hiring file's export carry", () => {
    expect(readRepoFile("modules/time_clock/manifest.ts")).toMatch(
      /key: "clock\.payroll",\s+area: "time_clock",\s+defaultRole: "owner",\s+byOwner: true,/,
    );
    const [pay = [], , hiring = []] = rows(
      part(doc, "### מה כבר יורד היום"),
    ).slice(1);
    expect(pay[3]).toContain("לעובדים או לאדם אחד");
    // The payroll file: the Hours law, the rest day, the remarks on minors.
    const sheets = readRepoFile("packages/domain/payroll-export.ts");
    expect(sheets).toContain("text(words.hoursLaw(info.hoursLaw))");
    expect(sheets).toContain("words.rest(restNameOf(info.restDay))");
    expect(sheets).toContain("remarks (minors first");
    for (const words of ["שעות העבודה והמנוחה", "יום המנוחה", "מי נוער"]) {
      expect(pay[4], words).toContain(words);
    }
    // The hiring file's export: the plain part of each file, and more.
    const plain = lastFunction("private.file_plain").body;
    const exported = lastFunction("public.export_employee_files").body;
    expect(exported).toContain("private.file_plain(e)");
    for (const [field, words] of [
      ["legal_first_name", "השם הפרטי"],
      ["legal_last_name", "שם המשפחה הרשמיים"],
      ["birth_date", "תאריך לידה"],
      ["id_kind", "סוג התעודה"],
      ["id_country", "המדינה שלה"],
      ["id_expires_on", "התוקף שלה"],
      ["city_code", "יישוב"],
      ["bank_code", "בנק"],
      ["bank_branch", "סניף"],
      ["pension_fund", "קרן הפנסיה"],
    ] as const) {
      expect(plain, field).toContain(`'${field}'`);
      expect(hiring[4], field).toContain(words);
    }
    expect(exported).toContain("'bank_holder'");
    expect(hiring[4]).toContain("בעל החשבון");
  });

  it("writes the export's tables as XLSX, ids and phones as text, files in folders", () => {
    // A CSV can't mark a cell as text; the payroll file's writer does, and
    // gives any text that starts with + a leading apostrophe.
    const writer = readRepoFile("app/(app)/clock/pay/export/xlsx.ts");
    expect(writer).toContain('identifiers such as "007" marked as text');
    expect(writer).toContain("strings.add(escapeCellText(cell.v))");
    expect(escapeCellText("+1")).toBe("'+1");
    expect(readRepoFile("packages/domain/phone.ts")).toContain(
      "export function displayIsraeliPhone(",
    );
    expect(
      readRepoFile("supabase/migrations/20261013000100_tenancy.sql"),
    ).toContain("timezone text not null default 'Asia/Jerusalem'");
    const proposed = part(doc, "### מה מוצע");
    const format =
      proposed.split("\n").find((line) => line.startsWith("- **הפורמט:**")) ??
      "";
    for (const words of [
      "`app/(app)/clock/pay/export/xlsx.ts`",
      "`displayIsraeliPhone`",
      "`public.businesses.timezone`",
      "אף פעם לא ZIP בתוך ה-ZIP",
    ]) {
      expect(format, words).toContain(words);
    }
    for (const [name = "", kind = ""] of rows(proposed).slice(1)) {
      expect(kind, name).not.toMatch(/\bCSV\b|ZIP/);
    }
  });

  it("says the export marks unopened documents received, with the count first, and that the purge is the one exception to keeping them", () => {
    expect(readRepoFile("app/document-files/download/route.ts")).toContain(
      'nobody in the office had opened is marked "התקבל בעסק"',
    );
    const proposed = part(doc, "### מה מוצע");
    expect(proposed).toContain("{count, plural, one {");
    expect(proposed).toContain("שעוד לא נפתחו יסומנו שהתקבלו בעסק");
    expect(
      readRepoFile("supabase/migrations/20261111000700_documents.sql"),
    ).toContain("forever, while the project lasts");
    const kept = part(doc, "### המסמכים, שנשמרים לתמיד");
    expect(kept).toContain(
      "`supabase/migrations/20261111000700_documents.sql`",
    );
    expect(kept).toContain("החריג היחיד");
    expect(part(doc, "## 7. ")).toContain('החריג היחיד ל"מסמכים נשמרים לתמיד"');
    expect(
      bullets("## 4. ").some(
        (line) =>
          line.includes("המסמכים הרשמיים") && line.includes(ASK_THE_LAWYER),
      ),
    ).toBe(true);
  });

  it("shows the last month for payroll before the close, and puts it first in Orel's steps", () => {
    const tick = lastFunction("private.payroll_tick").body;
    expect(tick).toContain(
      "if private.month_closed(due.business_id, due.last_month) then",
    );
    expect(tick).toContain("count(*) filter (where e.clock_out is null)");
    const sheet =
      bullets("## 2. ").find((line) =>
        line.startsWith("- **החודש האחרון לשכר,**"),
      ) ?? "";
    expect(sheet).toContain("`private.month_closed`");
    expect(sheet).toContain("`private.payroll_tick`");
    // The close's own month can't be closed for payroll while it runs, and
    // nobody closes it after: its words say when to close the business.
    expect(
      withoutComments(lastFunction("public.close_payroll_month").body),
    ).toContain(
      "raise exception 'The month has not ended yet' using errcode = '22023';",
    );
    expect(sheet).toContain(
      '"בחודש הזה יש שעות, ואפשר לסגור אותו לשכר רק אחרי שייגמר. כדאי לסגור את העסק אחרי ה-10 בחודש הבא"',
    );
    expect(sheet).toContain("`public.close_payroll_month`");
    expect(buildPr(2)).toContain(
      "נסגר, נגמר ולא נסגר, ועוד לא נגמר, כל אחד במילים שלו",
    );
    const steps = part(doc, "## 5. ");
    const order = [
      "וסוגרים אותו לשכר",
      "הבעלים מורידים את הקובץ של העסק",
      "הצוות סוגר את העסק אחרי ה-10",
    ].map((words) => steps.indexOf(words));
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("says what people read after a close, never today's \"if it's a mistake\"", () => {
    const he = JSON.parse(readRepoFile("messages/he.json")) as {
      app: {
        noBusiness: { left: { body: string } };
        departure: { body: string };
      };
    };
    expect(he.app.noBusiness.left.body).toContain("אם זו טעות");
    expect(he.app.departure.body).toContain("אם זו טעות");
    expect(lastFunction("public.own_departures").body).toContain(
      "and not m.active",
    );
    const after = bullets("### מה האנשים רואים אחרי הסגירה");
    const said = after
      .flatMap((line) => [...line.matchAll(/"([^"]+)"/g)])
      .map(([, words = ""]) => words)
      .filter((words) => words.includes("{business}"));
    expect(said.length).toBeGreaterThanOrEqual(3);
    for (const words of said) expect(words).not.toContain("אם זו טעות");
    expect(after.join("\n")).toContain("`/me/closed/<business>`");
    expect(part(doc, "## 5. ")).toContain('ואף אחד מהם לא קורא "אם זו טעות"');
  });

  it("reads the export through one read that skips today's module switches, before the close and after it", () => {
    // Each of today's reads asks whether its module is on now, as every
    // select policy on its table stands after the last migration that
    // changed it, so a module switched off would drop its part, and the
    // purge then delete it.
    const proposed = part(doc, "### מה מוצע");
    for (const [table, module] of [
      ["time_entries", "time_clock"],
      ["time_breaks", "time_clock"],
      ["lists", "lists"],
      ["availability_submissions", "scheduling"],
      ["schedule_shifts", "scheduling"],
    ] as const) {
      const reads = [...currentPolicies(`public.${table}`)].filter(
        ([, { command }]) => command === "select" || command === "all",
      );
      expect(reads.length, table).toBeGreaterThan(0);
      // The clock's asks it once per query since the measuring plan's fix
      // F4 (20261130000100_hours_read_once.sql): the businesses with the
      // clock on, of those the reader is in or views, a set.
      const asks =
        module === "time_clock"
          ? "business_id in (select private.clock_on_businesses())"
          : `private.module_enabled(business_id, '${module}')`;
      for (const [name, { using }] of reads) {
        expect(using, name).toContain(asks);
        // The switch is a condition of the whole policy, never one side of
        // an "or".
        const top = topLevel(using.replace(asks, "MODULE_ON"));
        expect(top, name).toContain("MODULE_ON");
        expect(top, name).not.toMatch(/\bor\b/);
      }
      const latest = reads
        .map(([, { file }]) => file)
        .sort()
        .at(-1);
      expect(proposed, table).toContain(`\`supabase/migrations/${latest}\``);
    }
    expect(lastFunction("private.documents_on").body).toContain(
      "private.module_enabled(business, 'chat'::public.module_key)",
    );
    // The set asks the clock's switch of every business in it, and nothing
    // in it says "or" around the switch.
    const clockOn = lastFunction("private.clock_on_businesses").body;
    expect(clockOn).toContain(
      "where private.module_enabled(ours.business_id, 'time_clock')",
    );
    expect(clockOn.slice(clockOn.lastIndexOf(") as ours"))).not.toMatch(
      /\bor\b/,
    );
    for (const words of [
      "`public.business_export_part`",
      "`private.documents_on`",
      "`private.business_closures`",
      '"הכלי כבוי עכשיו, והנתונים שלו בקובץ"',
    ]) {
      expect(proposed, words).toContain(words);
    }
    expect(doc).not.toContain("שלא היה דלוק בעסק לא נכנס");
    expect(doc).not.toContain("דרך הבדיקות שכבר קיימות");
    // One read for PR 1 and PR 3, and for the former owners until the purge.
    expect(buildPr(1)).toContain("`public.business_export_part`");
    expect(buildPr(1)).toContain("הכלי כבוי עכשיו, והנתונים שלו בקובץ");
    expect(buildPr(1)).not.toContain("של מודול שלא היה דלוק");
    expect(buildPr(3)).toContain("`public.business_export_part`");
    expect(buildPr(3)).toContain("גם את החלקים של המודולים שהסגירה כיבתה");
    expect(part(doc, "### מה נשאר לבעלים עד המחיקה")).toContain(
      "`public.business_export_part`",
    );
  });

  it("says the hiring file's download holds only active managers and workers, and refuses after the close", () => {
    expect(
      withoutComments(lastFunction("public.export_employee_files").body),
    ).toMatch(
      /where m\.business_id = business\s+and m\.active\s+and m\.role in \('manager', 'worker'\)/,
    );
    expect(lastFunction("private.file_holder_gate").body).toMatch(
      /and m\.active\s+\) then 'not_member'::text/,
    );
    const [, , hiring = []] = rows(part(doc, "### מה כבר יורד היום")).slice(1);
    expect(hiring[3]).toContain("לא מי שעזב");
    expect(hiring[3]).toContain("`not_member`");
    const row = rows(part(doc, "## 4. ")).find(([what = ""]) =>
      what.startsWith("התיק לשכר"),
    );
    expect(row?.[1]).toContain("רק לפני הסגירה");
    expect(row?.[1]).toContain("התיק של מי שעזב לא בשום הורדה");
    expect(row?.[2]).toContain(ASK_THE_LAWYER);
    expect(buildPr(5)).toContain("מי שמחזיק בתיקים מוריד גם אותו");
  });

  it("has the purge's refusal and the server's delete cover the same files, one not in the app's shape too", () => {
    expect(readRepoFile("packages/domain/documents.ts")).toContain(
      "export function isDocumentFilePath(",
    );
    const files =
      part(doc, "### מה הדרך של המחיקה עושה")
        .split("\n")
        .find((line) => line.startsWith("2. ")) ?? "";
    expect(files).toContain(
      "בדיוק את מה ש-`public.closed_business_files` מחזירה",
    );
    expect(files).toContain("והשרת מוחק כל מה שזו מחזירה");
    const storage = bullets("### הקבצים ב-Storage");
    const how = storage.find((line) => line.startsWith("- **איך:**")) ?? "";
    expect(how).toContain("גם קובץ שלא בצורה של האפליקציה");
    expect(how).not.toContain("ורק נתיבים בצורה של האפליקציה");
    // Today's sweep reads storage.objects by each name's whole shape, not
    // by its first folder, and the doc says so.
    expect(withoutComments(lastFunction("public.expired_files").body)).toMatch(
      /where s\.bucket_id = 'documents'[\s\S]*?and s\.name ~ '\^/,
    );
    expect(how).toContain(
      "(`public.expired_files` קוראת היום את `storage.objects` לפי הצורה המלאה של השם)",
    );
    expect(how).not.toContain("כמו ש-`public.expired_files` קורא היום");
    expect(storage.join("\n")).toContain("כמה קבצים עוד מחזיקים את המחיקה");
    const purge = buildPr(4);
    expect(purge).toContain("`documents/<business>/notes.txt`");
    expect(purge).toContain("גם קובץ שלא בצורה של האפליקציה בה");
    expect(purge).toContain("וכמה קבצים עוד מחזיקים את המחיקה");
    expect(purge).not.toContain("רק נתיבים בצורה של האפליקציה");
  });

  it("marks who keeps pay and hours after the purge as the spec's assumption, while the lawyer is asked", () => {
    const summary =
      part(doc, "## בקצרה")
        .split("\n")
        .find((line) => line.startsWith("4. ")) ?? "";
    const keeps =
      part(doc, "## 4. ")
        .split("\n")
        .find((line) => line.startsWith("אחרי המחיקה ל-ConceptApp")) ?? "";
    for (const line of [summary, keeps]) {
      expect(line).toContain("ההנחה של המפרט");
      expect(line).toContain(ASK_THE_LAWYER);
    }
    expect(
      bullets("## 4. ").some(
        (line) =>
          line.includes("או גם של ConceptApp") && line.includes(ASK_THE_LAWYER),
      ),
    ).toBe(true);
  });

  it("puts the lawyer's two templates in the build's docs, and links the spec from them now", () => {
    const definitions = readRepoFile("docs/templates/database-definitions.md");
    const security = readRepoFile("docs/templates/security-procedure.md");
    const kept = part(definitions, "## 6. ");
    expect(kept).toContain("- **לא נמחקים אף פעם בעסק אמיתי:**");
    expect(kept).toContain("- **אין באפליקציה מחיקה של חשבון.**");
    const docs = buildPr(5);
    for (const words of [
      "`docs/templates/database-definitions.md`",
      "`docs/templates/security-procedure.md`",
      '"לא נמחקים אף פעם בעסק אמיתי"',
      '"אין באפליקציה מחיקה של חשבון"',
    ]) {
      expect(docs, words).toContain(words);
    }
    expect(part(security, "## 10. ")).toContain("(../end-of-contract.md)");
    const end =
      kept
        .split("\n")
        .find((line) => line.startsWith("- **בסוף ההתקשרות עם העסק:**")) ?? "";
    expect(end).toContain("(../end-of-contract.md)");
  });

  it("gives the export screen its own shape on each device, with the same data and words", () => {
    const where =
      bullets("### מה מוצע").find((line) => line.startsWith("- **איפה:**")) ??
      "";
    expect(where).not.toContain("אותו מסך");
    for (const words of [
      "בטלפון",
      "בטאבלט",
      "במחשב",
      "הנתונים והמילים זהים בשלושתן",
    ]) {
      expect(where, words).toContain(words);
    }
  });

  it("writes every count in the proposed copy as an ICU plural", () => {
    expect(readRepoFile("CLAUDE.md")).toContain("Use ICU plurals for counts");
    // A count read straight into a sentence says "1 אנשים".
    expect(doc).not.toMatch(/\{(?:count|people|invites|devices)\}/);
    for (const name of ["count", "people", "invites", "devices"]) {
      expect(doc, name).toContain(`{${name}, plural, one {`);
    }
  });

  it("reads chat for the export only under the owner's own session, never with the secret key", () => {
    // No console page or script with the secret key reads a chat today: its
    // tables are revoked from service_role, and the read that returns
    // messages takes its reader from the session, granted to no server.
    expect(
      withoutComments(
        readRepoFile("supabase/migrations/20261111000200_chat.sql"),
      ),
    ).toMatch(
      /revoke all on\s+public\.chat_conversations, public\.chat_messages, public\.chat_reads, public\.chat_acks\s+from anon, authenticated, service_role;/,
    );
    expect(lastFunction("public.chat_page").body).toContain(
      "private.chat_reads_from(c.id, (select auth.uid()))",
    );
    let grants = 0;
    for (const name of MIGRATIONS) {
      for (const [grant] of withoutComments(migration(name)).matchAll(
        /grant execute on function public\.chat_page\([^)]*\)\s+to [^;]+;/g,
      )) {
        grants += 1;
        expect(grant, name).not.toContain("service_role");
      }
    }
    expect(grants).toBeGreaterThan(0);
    // Documents already go through the server's call, its actor an argument.
    expect(lastFunction("public.open_document").body).toMatch(
      /function public\.open_document\(\s+actor uuid,/,
    );
    const said = bullets("### מה מוצע");
    const chat = said.find((line) => line.startsWith("- **הצ'אט:**")) ?? "";
    for (const words of [
      "לא דרך `public.business_export_part`",
      "`public.business_export_chat`",
      "(`authenticated`)",
      "מ-`auth.uid()`, אף פעם לא מארגומנט, כמו `public.chat_page`",
      "היא לא ניתנת ל-`service_role`",
    ]) {
      expect(chat, words).toContain(words);
    }
    const key =
      said.find((line) => line.startsWith("- **המפתח הסודי:**")) ?? "";
    expect(key).toContain("לא קורא צ'אט בשום דרך");
    expect(key).toContain("`supabase/migrations/20261111000200_chat.sql`");
    expect(key).toContain("`public.open_document` מקבלת את מי שפותח כארגומנט");
    expect(doc).not.toContain("ולכן גם הקונסולה לא יכולה לבנות את הקובץ");
    expect(buildPr(1)).toContain(
      "`public.business_export_chat` לא ניתנת ל-`service_role` ועונה רק למי שמחובר, לפי `auth.uid()`",
    );
  });

  it("serves documents after the close to the owners kept at it, each logged and none marked received", () => {
    // Today's office branch needs an active membership: after the close it
    // answers nobody, and the mark and the log row are its alone.
    expect(lastFunction("private.in_office").body).toContain(
      "private.holds_perm(business, person, 'clock.payroll')",
    );
    expect(lastFunction("private.holds_perm").body).toContain("and m.active");
    const open = lastFunction("public.open_document").body;
    expect(open).toMatch(
      /and private\.in_office\(doc\.business_id, actor\)\s+then\s+update public\.documents d/,
    );
    expect(open).toContain(
      "if serves and not own and private.in_office(doc.business_id, actor) then",
    );
    const documents =
      bullets("### מה מוצע").find((line) =>
        line.startsWith("- **המסמכים:**"),
      ) ?? "";
    for (const words of [
      "אחרי הסגירה `private.in_office` כבר לא עונה לאף אחד",
      "`private.holds_perm`",
      "`private.business_closures`, עד תאריך המחיקה",
      "נרשם ביומן (`document.open`), כמו בענף של המשרד",
      'ולא מסומן "התקבל בעסק"',
    ]) {
      expect(documents, words).toContain(words);
    }
    const after = buildPr(3);
    expect(after).toContain(
      "כל מסמך של מישהו אחר שהם מקבלים כותב שורה `document.open`",
    );
    expect(after).toContain('ואף מסמך לא מסומן "התקבל בעסק" אחרי הסגירה');
  });

  it("closes in an order that an invite claimed or a punch made at the same moment can't slip past", () => {
    // A claim locks its invite and nothing of the business; a removal locks
    // the membership before it looks for an open shift; a swap request
    // takes its member's row for share, as the close asks clock_in to.
    expect(lastFunction("public.claim_invite").body).toMatch(
      /where i\.token_hash = claim_invite\.token_hash\s+for update;/,
    );
    const removal = lastFunction("public.remove_member").body;
    expect(removal.indexOf("for update;")).toBeGreaterThan(0);
    expect(removal.indexOf("for update;")).toBeLessThan(
      removal.indexOf("hint = 'clocked_in'"),
    );
    expect(lastFunction("public.request_shift_swap").body).toMatch(
      /from public\.memberships m\s+where m\.business_id = s\.business_id and m\.user_id = actor\s+for share;/,
    );
    const steps = part(doc, "### מה הסגירה עושה")
      .split("\n")
      .filter((line) => /^\d+\. /.test(line));
    const [refuses = "", invites = "", members = ""] = steps;
    expect(refuses).toMatch(/^1\. \*\*מסרבת\*\*/);
    expect(refuses).not.toContain("clocked_in");
    expect(invites).toMatch(/^2\. \*\*הזמנות, לפני שחברות אחת נגמרת:\*\*/);
    expect(invites).toContain(
      "נועלת את כל ההזמנות הפתוחות של העסק (`for update`)",
    );
    expect(invites).toContain(
      "`public.claim_invite` מסרב לעסק סגור אחרי שנעל את ההזמנה",
    );
    expect(members).toMatch(/^3\. \*\*החברות של כולם נגמרת,\*\*/);
    const order = [
      "נועלת את כל החברויות של העסק (`for update`",
      "`clocked_in`",
      "`public.clock_in` לוקח `for share`",
      "`memberships.active` נהיה false",
    ].map((words) => members.indexOf(words));
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(members).toContain("`public.request_shift_swap`");
    const close = buildPr(2);
    expect(close).toContain(
      "`public.claim_invite` שמסרב לעסק סגור אחרי שנעל את ההזמנה",
    );
    expect(close).toContain("`public.clock_in` שלוקח `for share`");
    expect(close).toContain(
      "`public.claim_invite` מסרב להזמנה פתוחה בעסק סגור, ואחרי הסגירה אין בעסק שום חברות פעילה",
    );
  });

  it("starts the purge under the business's lock before any file goes, and the postponement takes turns with it", () => {
    // The demo reset locks the business before it purges.
    const reset = lastFunction("public.reset_demo_business").body;
    const lock = reset.indexOf(
      "from public.businesses b where b.id = business for update;",
    );
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(reset.indexOf("private.purge_business_records("));
    const how = part(doc, "### מה הדרך של המחיקה עושה").split("\n");
    const intro =
      how.find((line) => line.startsWith("שתי פונקציות חדשות")) ?? "";
    for (const words of [
      "נועלת קודם את השורה של העסק (`for update`), ורק אז בודקת",
      "`public.begin_business_purge(business, at_time)`, באה לפני שקובץ אחד נמחק",
      "`private.business_closures`",
      "ורק אז מסמנת בשורה הזו `purge_started_at`",
      '"דחיית המחיקה" לוקחת את אותה נעילה ומסרבת כשהסימון שם',
      "`public.closed_business_files` מחזירה קבצים רק לעסק מסומן",
      "`public.purge_closed_business(business, at_time)`, באה אחרי שהשרת מחק את הקבצים",
    ]) {
      expect(intro, words).toContain(words);
    }
    const first = how.find((line) => line.startsWith("1. ")) ?? "";
    expect(first).toContain("נועלת את השורה של העסק, ורק אז מסרבת");
    expect(first).toContain("`purge_started_at`");
    const runs = how.find((line) => line.startsWith("**מי מפעיל:**")) ?? "";
    const order = [
      "`public.begin_business_purge`",
      "מוחקת את הקבצים של כל עסק שזו סימנה",
      "`public.purge_closed_business`",
      "מוחקת את החשבונות שבתור",
    ].map((words) => runs.indexOf(words));
    for (const at of order) expect(at).toBeGreaterThan(0);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(runs).toContain("ורק לפני שהמחיקה התחילה");
    const files =
      bullets("### הקבצים ב-Storage").find((line) =>
        line.startsWith("- **איך:**"),
      ) ?? "";
    expect(files).toContain("רק לעסק ש-`public.begin_business_purge` סימנה");
    const purge = buildPr(4);
    expect(purge).toContain("`public.begin_business_purge`");
    expect(purge).toContain(
      "`public.closed_business_files` לא מחזירה כלום לעסק שלא סומן או שהמחיקה שלו נדחתה",
    );
    expect(purge).toContain(
      "`public.purge_closed_business` מסרבת לעסק שלא סומן",
    );
    expect(purge).toContain("עם `at_time`");
  });
});
