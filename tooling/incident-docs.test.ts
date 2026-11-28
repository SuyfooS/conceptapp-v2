import { existsSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { BUCKETS } from "./backup-files.mjs";
import { readRepoFile } from "./workflows";

// Closing the pilot, PR 21: docs/incident.md, what Orel does when a secret
// leaks, an account is broken into or a detail gets out, and the lawyer's two
// drafts in docs/templates/, written from what the code does. All three are
// linked from where Orel and a session look, and every link and every repo
// path they name leads somewhere. The repo is public, so none of them names a
// business, a phone number or an email, or holds what looks like a secret.
// The drafts say at the top that the lawyer hasn't approved them, leave the
// database owner and the registration blank, and keep up with the code: every
// scheduled job and every bucket the migrations make, and the backup kept as
// B8 says. The plan states no legal duty or deadline as fact: those wait for
// the lawyer. Its commands paste into PowerShell 5 one line at a time, and it
// names every secret production.md's appendix rotates.

const root = join(__dirname, "..");
const INCIDENT = "docs/incident.md";
const DEFINITIONS = "docs/templates/database-definitions.md";
const SECURITY = "docs/templates/security-procedure.md";
const FILES = [INCIDENT, DEFINITIONS, SECURITY] as const;
const TEMPLATES = [DEFINITIONS, SECURITY] as const;
const DRAFT = "טיוטה לעורך הדין, לא אושר";
const LAWYER = "[ימלא עורך הדין]";
const BUSINESS = "[ימלא העסק]";
const ASK_THE_LAWYER = "לבדוק עם עורך הדין";

const text = Object.fromEntries(
  FILES.map((file) => [file, readRepoFile(file)]),
) as Record<(typeof FILES)[number], string>;
const production = readRepoFile("docs/production.md");

/** The part of a markdown file under the `## ` title that starts with `title`. */
function section(doc: string, title: string): string {
  const found = doc.split(/^## /m).find((part) => part.startsWith(title));
  expect(found, title).toBeDefined();
  return found ?? "";
}

/** The cells of each table row in `doc`, the header's rule left out. */
function rows(doc: string): string[][] {
  return doc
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

/** Each fenced block of `doc`, with the language its fence names. */
function fences(doc: string): { lang: string; body: string }[] {
  return [...doc.matchAll(/^\s*```(\w*)\n([\s\S]*?)^\s*```$/gm)].map(
    ([, lang = "", body = ""]) => ({ lang, body }),
  );
}

/** The names in backticks in `cell`. */
const ticked = (cell: string) =>
  [...cell.matchAll(/`([^`]+)`/g)].map(([, name = ""]) => name);

/** Every `[words](target)` link's target in `doc`. */
function linkTargets(doc: string): string[] {
  return [...doc.matchAll(/\]\(([^)\s]+)\)/g)].map(([, target = ""]) => target);
}

/** Whether a link leaves the repo's own files: a site, mail, or this page. */
const external = (target: string) =>
  /^(https?:|mailto:|#)/.test(target) || target.startsWith("//");

/** A repo path in backticks: it starts at one of the repo's own folders. */
const REPO_PATH =
  /^(?:app|packages|modules|supabase|tooling|docs|e2e|messages|public|i18n|measure|\.github)\//;

/** What a real business's own name or registration brings with it. */
const NAMED_BUSINESS: readonly RegExp[] = [
  // Ltd. and its kin, in Hebrew and in English.
  /בע["״]מ/,
  /\b(?:Ltd|Inc|LLC|GmbH)\b/,
  // A company's or a dealer's number, and the words that come with it.
  /ח["״.]\s?פ(?![א-ת])/,
  /(?<![א-ת])ע["״.]\s?מ(?![א-ת])/,
  /עוסק (?:מורשה|פטור)/,
  /(?<![\w-])5\d-\d{6}-\d(?![\w-])/,
  // Nine digits: an ID or a company's number.
  /(?<![\w-])\d{9}(?![\w-])/,
];

/**
 * A phone number in any of the shapes people write one: an Israeli number's
 * seven digits after its prefix in any grouping, the prefix in brackets too.
 */
const PHONE: readonly RegExp[] = [
  /(?<![\w.+])\(?0(?:5\d|7\d|[2-489])\)?(?:[- .]?\d){7}(?!\w)/,
  /(?<!\w)\+?972[- .]?\d{1,2}[- .]?\d{3}[- .]?\d{4}(?!\w)/,
  /\+\d[\d ().-]{6,}\d/,
];

const EMAIL = /[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/;

/** A PowerShell line that is one command: no ;, pipe, & or redirect in it. */
const oneCommand = (line: string) => !/[;|&<>]/.test(line);

/** What looks like a secret (as tooling/production-doc.test.ts reads it). */
const SECRET: readonly RegExp[] = [
  /sb_secret_[A-Za-z0-9]/,
  /sb_publishable_[A-Za-z0-9]/,
  /eyJ[A-Za-z0-9_-]{10,}/,
  /0x4[A-Za-z0-9_-]{8,}/,
  /\bAC[0-9a-f]{32}\b/,
  /\bVA[0-9a-f]{32}\b/,
  /\b[0-9a-f]{64}\b/,
  /PRIVATE KEY/,
  /(VAPID_PRIVATE_KEY|CRON_SECRET|EMPLOYEE_DATA_KEKS|SUPABASE_SECRET_KEY)=\S/,
];

/** A line that ties a report or a notice to a time. */
const REPORTING = /(לדווח|דיווח|מדווח|להודיע|מודיע|הודעה לרשות)/;
const DURATION =
  /\d+\s*(?:שעות|שעה|ימים|יום|ימי)|(?:תוך|בתוך|עד)\s+(?:שעה|שעתיים|יום|יומיים|שבוע|חודש)/;

/** A section of a law or regulation, by its number. */
const LAW_SECTION =
  /תקנה\s+\d|תקנות\s+\d|סעיף\s+\d+[א-ת]?\s*ל(?:חוק|תקנות)|\b(?:reg|s)\.\s?\d/;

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

/** Every migration's SQL in order, its comment lines left out. */
const allMigrationSql = () =>
  MIGRATIONS.map((name) => migration(name).replace(/^\s*--.*$/gm, "")).join(
    "\n",
  );

/**
 * `name` as the migrations leave it: from the last `create [or replace]
 * function name(` to the `$$` that closes its body. An applied migration is
 * never edited, so a change comes as a new migration replacing the function,
 * and a test that read one fixed file would stay green after it.
 */
function lastFunction(name: string): string {
  const escaped = name.replace(/\./g, "\\.");
  const head = new RegExp(
    `^(?:create (?:or replace )?function ${escaped}\\(|drop function (?:if exists )?${escaped}\\b)`,
    "gm",
  );
  let found = "";
  for (const file of MIGRATIONS) {
    const sql = migration(file);
    for (const match of sql.matchAll(head)) {
      if (match[0].startsWith("drop")) {
        found = "";
        continue;
      }
      const from = sql.slice(match.index);
      const open = from.indexOf("$$");
      const close = from.indexOf("$$", open + 2);
      expect(open, `${file}: ${name}`).toBeGreaterThan(0);
      expect(close, `${file}: ${name}`).toBeGreaterThan(open);
      found = from.slice(0, close + 2);
    }
  }
  expect(found, name).not.toBe("");
  return found;
}

/** The jobs the migrations schedule and don't unschedule later. */
function scheduledJobs(): string[] {
  const jobs: string[] = [];
  for (const name of MIGRATIONS) {
    const sql = migration(name).replace(/^\s*--.*$/gm, "");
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

/** Every table and function a migration creates, as `schema.name`. */
function createdInMigrations(): Set<string> {
  const made = new Set<string>();
  for (const name of MIGRATIONS) {
    for (const [, what = ""] of migration(name).matchAll(
      /create (?:or replace )?(?:function|table) ((?:public|private)\.[a-z_]+)/g,
    )) {
      made.add(what);
    }
  }
  return made;
}

describe("the incident plan and the lawyer's two drafts", () => {
  it("are linked from production.md where the lawyer's step is, from B11, the READMEs, the roadmap and the brief", () => {
    const b1 = section(production, "ב1.");
    for (const link of [
      "(templates/database-definitions.md)",
      "(templates/security-procedure.md)",
      "(incident.md)",
    ]) {
      expect(b1, link).toContain(link);
    }
    expect(b1).not.toContain("תבנית יכין סשן בהמשך");
    const b11 = section(production, "ב11.");
    expect(b11).toContain("(incident.md)");
    // The contacts stay out of the repo: B11 says where they are.
    expect(b11).toContain('בפתק "אנשי קשר לאירוע"');
    expect(text[INCIDENT]).toContain('בפתק "אנשי קשר לאירוע"');
    const readme = readRepoFile("README.md");
    for (const file of FILES) {
      expect(readme, file).toContain(`(${file})`);
    }
    const roadmap = readRepoFile("docs/ROADMAP.md");
    for (const link of [
      "(incident.md)",
      "(templates/database-definitions.md)",
      "(templates/security-procedure.md)",
    ]) {
      expect(roadmap, link).toContain(link);
    }
    expect(readRepoFile("docs/AGENT.md")).toContain("`docs/incident.md`");
  });

  for (const file of FILES) {
    it(`have every relative link lead to a file of the repo (${file})`, () => {
      const targets = linkTargets(text[file]).filter((t) => !external(t));
      expect(targets.length, file).toBeGreaterThan(0);
      for (const target of targets) {
        const path = target.split("#")[0] ?? "";
        expect(path, target).not.toBe("");
        const full = resolve(root, dirname(file), decodeURIComponent(path));
        expect(existsSync(full), target).toBe(true);
        const inside = relative(realpathSync(root), realpathSync(full));
        expect(inside.startsWith(".."), target).toBe(false);
        expect(inside.split(sep).join(posix.sep), target).not.toMatch(
          /^node_modules\//,
        );
      }
    });

    it(`name only repo paths that exist (${file})`, () => {
      const prose = text[file].replace(/^\s*```[\s\S]*?^\s*```$/gm, "");
      const paths = ticked(prose).filter((name) => REPO_PATH.test(name));
      expect(prose).not.toContain("```");
      for (const path of paths) {
        expect(existsSync(join(root, path)), path).toBe(true);
      }
    });

    // The repo holds no list of customers to check against, so this catches
    // what a registered business's name brings with it (בע"מ, a company's
    // number), not a plain name.
    it(`carry no business's registration, phone number or email, and nothing like a secret (${file})`, () => {
      for (const pattern of [...NAMED_BUSINESS, ...PHONE, EMAIL, ...SECRET]) {
        expect(text[file], String(pattern)).not.toMatch(pattern);
      }
    });

    it(`cite only sections that exist (${file})`, () => {
      // B and A sections of production.md by their number: ב8, בב3, מב7, א1.
      const numbered = [
        ...text[file].matchAll(/(?<![א-ת])[מבוש]?([אב])(\d{1,2})(?!\d)/g),
      ].map(([, letter = "", n = ""]) => `${letter}${n}`);
      expect(numbered.length, file).toBeGreaterThan(0);
      for (const name of new Set(numbered)) {
        expect(production, name).toMatch(new RegExp(`^## ${name}\\. `, "m"));
      }
      // A section by its title or number, right after a link to its file.
      for (const [, target = "", title = ""] of text[file].matchAll(
        /\]\(([^)\s]+\.md)\),? "([^"]+)"/g,
      )) {
        const cited = readRepoFile(posix.join(posix.dirname(file), target));
        expect(cited, `${target} "${title}"`).toMatch(
          new RegExp(
            `^## ${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
            "m",
          ),
        );
      }
      for (const [, target = "", n = ""] of text[file].matchAll(
        /\]\(([^)\s]+\.md)\),? סעיף (\d+)/g,
      )) {
        const cited = readRepoFile(posix.join(posix.dirname(file), target));
        expect(cited, `${target} ${n}`).toMatch(
          new RegExp(`^## ${n}\\. `, "m"),
        );
      }
    });

    it(`state no legal duty, deadline or section as fact (${file})`, () => {
      expect(text[file]).not.toMatch(LAW_SECTION);
      for (const line of text[file].split("\n")) {
        if (!REPORTING.test(line) || !DURATION.test(line)) continue;
        expect(
          line.includes(ASK_THE_LAWYER) || line.includes(LAWYER),
          line,
        ).toBe(true);
      }
    });
  }

  for (const file of TEMPLATES) {
    it(`say at the top that the lawyer hasn't approved them (${file})`, () => {
      const [title = "", ...rest] = text[file]
        .split("\n")
        .filter((line) => line.trim() !== "");
      expect(title).toMatch(/^# /);
      expect(rest[0]).toContain(DRAFT);
      // Blanks the business and the lawyer fill, said what they are.
      expect(text[file]).toContain(LAWYER);
      expect(text[file]).toContain(BUSINESS);
      expect(rest[1]).toContain(LAWYER);
      expect(rest[1]).toContain(BUSINESS);
    });

    it(`keep the files' backup as B8 says (${file})`, () => {
      const kept = "הגיבוי של כל חודש משלושת החודשים האחרונים";
      expect(section(production, "ב8.").replace(/,/g, "")).toContain(
        "שומרים את הגיבוי של כל חודש משלושת החודשים האחרונים",
      );
      expect(text[file]).toContain(kept);
      expect(text[file]).toContain("BitLocker");
    });
  }

  it("leave the database owner's details and the registration blank", () => {
    const details = rows(section(text[DEFINITIONS], "1. "));
    const owner = details.find(([what = ""]) => what.startsWith("בעל המאגר"));
    expect(owner).toBeDefined();
    expect(owner?.slice(1).length).toBeGreaterThan(0);
    for (const cell of owner?.slice(1) ?? []) expect(cell).toBe(BUSINESS);
    const registration = details.find(([what = ""]) => what.includes("רישום"));
    expect(registration).toBeDefined();
    for (const cell of registration?.slice(1) ?? []) expect(cell).toBe(LAWYER);
    // How many databases there are, and whose, is the lawyer's too.
    expect(section(text[DEFINITIONS], "0. ")).toContain(LAWYER);
  });

  it("name every job the migrations schedule, each once, in the retention table", () => {
    const jobs = scheduledJobs();
    expect(jobs).toContain("app-errors");
    const table = rows(section(text[DEFINITIONS], "6. "))
      .slice(1)
      .flatMap(([job = ""]) => ticked(job));
    expect([...table].sort()).toEqual([...jobs].sort());
  });

  it("name every bucket the migrations make", () => {
    expect(BUCKETS.length).toBeGreaterThan(0);
    for (const bucket of BUCKETS) {
      expect(text[DEFINITIONS], bucket).toContain(`\`${bucket}\``);
    }
  });

  it("hold the hiring file off and real values shut, as the code does", () => {
    expect(readRepoFile("modules/employee_files/manifest.ts")).toContain(
      "Off in every template and every business",
    );
    // Real values stay shut until Orel opens them by hand on production: the
    // one row starts false, no migration sets it true, and the gate reads it.
    const sql = allMigrationSql();
    expect(sql).toMatch(
      /create table private\.file_settings \([^;]*real_values boolean not null default false/,
    );
    expect(sql).toContain("insert into private.file_settings default values;");
    expect(sql).not.toMatch(/insert into private\.file_settings(?! default)/);
    expect(sql).not.toMatch(/real_values\s*(?:=|set default)\s*true/);
    expect(lastFunction("private.takes_real_files")).toContain(
      "select coalesce((select s.real_values from private.file_settings s where s.only_row), false)",
    );
    expect(section(text[DEFINITIONS], "3. ")).toContain("כבוי");
    expect(section(text[DEFINITIONS], "2. ")).toContain("ב9");
  });

  it("say the sign-in counts' hash has no key, so the number can be worked back", () => {
    // The keys are a plain SHA-256, in note_auth_attempt as the last migration
    // leaves it: a key added to them changes these words.
    const limit = lastFunction("public.note_auth_attempt");
    expect(limit).not.toMatch(/\bhmac\(/);
    expect(limit).toContain(
      "encode(sha256(convert_to('phone:' || btrim(phone), 'UTF8')), 'hex')",
    );
    expect(limit).toContain(
      "encode(sha256(convert_to('caller:' || btrim(caller), 'UTF8')), 'hex')",
    );
    for (const file of TEMPLATES) {
      expect(text[file], file).toContain("בלי מפתח סודי");
      expect(text[file], file).toContain("אם ינסה את כולם");
      expect(text[file], file).not.toContain("לא המספר ולא הכתובת");
      expect(text[file], file).not.toContain("של הרשת, לא אותם");
    }
  });

  it("say what the ConceptApp team reaches in a business, as the code lets it", () => {
    // Onboarders invite in any role and view as a role; a view as the
    // accountant reads pay.
    const platform = readRepoFile("packages/domain/platform.ts");
    const from = platform.slice(platform.indexOf("const ONBOARDER"));
    const onboarder = from.slice(0, from.indexOf("]);"));
    expect(onboarder).toContain('"staff.invite"');
    expect(onboarder).toContain('"businesses.view_as"');
    expect(
      readRepoFile("app/(admin)/admin/businesses/[slug]/actions.ts"),
    ).toContain('parseTeamInvite(values, { role: "owner", perms: [] })');
    expect(lastFunction("private.viewing_payroll")).toContain(
      "and v.role = 'accountant'",
    );
    // The hours, the breaks and the absences are read by whoever holds
    // clock.edit, a view session included: as the owner, or as a role
    // holding it (the manager's by default), and any role may be viewed as.
    expect(lastFunction("private.businesses_holding")).toMatch(
      /from public\.view_sessions v[\s\S]*not k\.by_owner\s+and \(v\.role = 'owner' or private\.role_holds\(v\.business_id, v\.role, k\.key, v\.named_role\)\)/,
    );
    expect(allMigrationSql()).toContain(
      "('clock.edit', 'time_clock', '{manager}'::public.member_role[], false)",
    );
    // Each read policy as the last migration that names it leaves it.
    const policies = allMigrationSql();
    for (const [table, name] of [
      [
        "time_entries",
        "people read their own entries, editors and pay holders all",
      ],
      ["time_breaks", "breaks are read like the entries they belong to"],
      [
        "absences",
        "people read their own absences, the clock's editors and pay holders all",
      ],
    ] as const) {
      const at = policies.lastIndexOf(`policy "${name}"`);
      expect(at, table).toBeGreaterThan(0);
      const policy = policies.slice(at, policies.indexOf(";", at));
      expect(policy, table).toContain(`on public.${table}`);
      expect(policy, table).toContain(
        "business_id in (select private.businesses_holding('clock.edit'))",
      );
    }
    expect(readRepoFile("packages/domain/view-as.ts")).toContain(
      "export const VIEW_AS_ROLES: readonly Role[] = ROLES;",
    );
    const team = section(text[SECURITY], "3. ");
    expect(team).toContain("הצוות של ConceptApp בצפייה בתור מנהל חשבונות");
    expect(team).not.toContain("**שכר:** רק");
    expect(team).toContain("**מה הצוות משנה בעסק:** מוסיף אדם בכל תפקיד");
    expect(team).toContain(
      "בתור הבעלים, או בתור תפקיד שעורך את השעון (המנהל, כברירת מחדל), את השעות, ההפסקות וההיעדרויות",
    );
    const access = section(text[DEFINITIONS], "8. ");
    expect(access).toContain("מוסיף אנשים לעסק בכל תפקיד");
    expect(access).not.toContain("ובתור מנהל חשבונות הוא רואה את השעות");
    expect(access).toContain(
      "בתור הבעלים, או בתור תפקיד שעורך את השעון (המנהל, כברירת מחדל), הוא רואה את השעות, ההפסקות וההיעדרויות עם הסוג וההערה, ובתור מנהל חשבונות גם את השכר",
    );
    const part = (n: string) => {
      const held = text[DEFINITIONS].slice(
        text[DEFINITIONS].indexOf(`### ${n}`),
      );
      return held.slice(0, held.indexOf("\n### "));
    };
    for (const n of ["3.5 ", "3.6 "]) {
      expect(part(n), n).toContain(
        "בצפייה בתור הבעלים, בתור תפקיד שעורך את השעון (המנהל, כברירת מחדל) או בתור מנהל חשבונות",
      );
    }
    // Pay only as the accountant.
    expect(part("3.7 ")).toContain("בצפייה בתור מנהל חשבונות");
    expect(part("3.7 ")).not.toContain("בתור הבעלים");
    const risks = section(text[DEFINITIONS], "9. ");
    expect(risks).toContain("**הצוות של ConceptApp**");
    expect(risks).toContain(
      "בתור הבעלים או המנהל הוא רואה את השעות וההיעדרויות, גם מחלה וההערה שלה, ובתור מנהל חשבונות גם את השכר",
    );
    for (const file of TEMPLATES) {
      expect(text[file], file).toContain(LAWYER);
    }
  });

  it("describe the hiring file's plain hints, its emergency contacts and its log as the code keeps them", () => {
    // The table as its migration made it, and no later one changing it; the
    // functions as the last migration leaves them.
    const files = readRepoFile(
      "supabase/migrations/20261126000200_employee_files.sql",
    );
    expect(files).toContain("id_hint text check (id_hint ~ '^[0-9A-Z]{4}$')");
    expect(files).toContain(
      "bank_account_hint text check (bank_account_hint ~ '^[0-9]{3,4}$')",
    );
    expect(allMigrationSql()).not.toMatch(
      /alter table public\.employee_details(?! enable row level security;)/,
    );
    expect(lastFunction("public.team_emergency_contacts")).toMatch(
      /team_emergency_contacts\.business, \(select auth\.uid\(\)\), 'team\.view'/,
    );
    expect(lastFunction("private.log_file_denial")).toContain(
      "when so_far = 21 then 'many'::text",
    );
    const hiring = text[DEFINITIONS].slice(
      text[DEFINITIONS].indexOf("### 3.9 "),
    );
    const part = hiring.slice(0, hiring.indexOf("\n### "));
    for (const words of [
      "ארבעה תווים ממספר הזהות ו-3 או 4 ספרות ממספר החשבון",
      "השם של בן המשפחה שהחשבון שלו",
      "(`team.view`) רואה אותם, בלי קוד ב-SMS, והקריאה הזו לא נרשמת",
      "סירוב נרשם עד 20 פעמים ביום לכל מבקש בעסק, ואחר כך בשורה אחת",
    ]) {
      expect(part, words).toContain(words);
    }
    const inBusiness = section(text[SECURITY], "3. ");
    expect(inBusiness).not.toContain("כל קריאה נרשמת, וגם כל סירוב");
    expect(inBusiness).toContain("סירוב נרשם עד 20 פעמים ביום");
    expect(inBusiness).toContain(
      "אנשי הקשר לחירום פתוחים גם למי שמותר לו לראות את הצוות",
    );
    // The birth date is kept in the file, never in the pay details.
    expect(files).toContain(
      "-- Here, never in member_payroll_details, which keeps only youth_until.",
    );
    expect(text[DEFINITIONS]).not.toContain("תאריך לידה לא נשמר:");
    expect(text[DEFINITIONS]).toContain("בפרטי השכר תאריך הלידה לא נשמר");
  });

  it("say which openings of a document the log keeps, as open_document writes them", () => {
    // Only the office's opening of someone else's document, and only when no
    // line for that reader, document and day is there yet.
    const open = lastFunction("public.open_document");
    expect(open).toContain(
      "if serves and not own and private.in_office(doc.business_id, actor) then",
    );
    expect(open).toMatch(
      /if not exists \(\s+select 1\s+from public\.audit_log a\s+where a\.business_id = doc\.business_id\s+and a\.created_at >= \(\(local_day::timestamp\) at time zone tz\)\s+and a\.created_at < \(\(\(local_day \+ 1\)::timestamp\) at time zone tz\)\s+and a\.actor_id = actor\s+and a\.action = 'document\.open'\s+and a\.details ->> 'document' = doc\.id::text\s+\) then/,
    );
    for (const file of TEMPLATES) {
      expect(text[file], file).not.toContain("כל פתיחה של קובץ נרשמת");
      expect(text[file], file).toContain("פעם ביום לכל קורא ומסמך");
    }
  });

  it("say main's ruleset is Orel's step still to check, and name the first day's browsers", () => {
    const release = section(text[SECURITY], "7. ");
    const line =
      release.split("\n").find((each) => each.includes("כלל ב-GitHub")) ?? "";
    expect(line).toContain("צעד של אורל, לבדוק שבוצע");
    expect(line).toContain("WebKit ברוחב 390 וב-Chromium ברוחב 320");
    expect(section(production, "א1.")).toContain("`e2e (first day)`");
    expect(readRepoFile(".github/workflows/ci.yml")).toContain(
      "--project=webkit-390 --project=chromium-320",
    );
  });

  it("name the business's own name for a person among what is held", () => {
    expect(createdInMigrations().has("public.member_names")).toBe(true);
    const identity = text[DEFINITIONS].slice(
      text[DEFINITIONS].indexOf("### 3.1 "),
    );
    const part = identity.slice(0, identity.indexOf("\n### "));
    expect(part).toContain("`public.member_names`");
    expect(part).toContain("בעסק שם משלו");
  });

  it("say what the error log may keep, as B11 says it", () => {
    const b11 = section(production, "ב11.");
    for (const kept of ["כתובת IPv6", "`%40`", "נקודתיים"]) {
      expect(b11, kept).toContain(kept);
      expect(section(text[DEFINITIONS], "3. "), kept).toContain(kept);
    }
    expect(section(text[DEFINITIONS], "9. ")).toContain("כתובת IPv6");
  });

  it("say a corrected shift deletes the breaks left outside it, its times kept in the log", () => {
    // fit_breaks_to_entry, as the last migration leaves it: a live break
    // wholly outside the corrected times is deleted, and the correction's
    // log line keeps where it was.
    const fit = lastFunction("private.fit_breaks_to_entry");
    expect(fit).toMatch(
      /delete from public\.time_breaks b\s+where b\.entry_id = new\.id\s+and b\.removed_at is null/,
    );
    expect(fit).toContain("'clock.break_fit'");
    const kept = section(text[DEFINITIONS], "6. ");
    const never = kept.slice(kept.indexOf("- **לא נמחקים אף פעם"));
    expect(never.slice(0, never.indexOf("\n"))).not.toContain("ההפסקות");
    expect(kept).toContain(
      "הפסקה שנשארת כולה מחוץ לשעות של משמרת שתוקנה נמחקת, והשעות שלה נשארות ביומן הפעולות",
    );
  });
});

describe("docs/incident.md", () => {
  const doc = text[INCIDENT];

  it("has commands PowerShell 5 runs one line at a time, each after git pull", () => {
    // Windows PowerShell 5 has no && or ||, and a ; anywhere makes a line two
    // commands, as a pipe or a redirect makes it more than the one it says.
    expect(doc).not.toContain("&&");
    const blocks = fences(doc);
    expect(blocks.some(({ lang }) => lang === "powershell")).toBe(true);
    for (const { lang, body } of blocks) {
      expect(["powershell", "sql"], body).toContain(lang);
      if (lang !== "powershell") continue;
      const lines = body
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => line !== "");
      expect(lines[0], body).toBe("git pull");
      for (const line of lines.slice(1)) {
        expect(oneCommand(line), line).toBe(true);
        const script = /^node (tooling\/[a-z-]+\.mjs)(?: \S+)*$/.exec(
          line,
        )?.[1];
        expect(script, line).toBeDefined();
        expect(existsSync(join(root, script ?? "")), line).toBe(true);
      }
    }
  });

  it("asks the database only for jobs, tables and functions the migrations make", () => {
    const made = createdInMigrations();
    const jobs = scheduledJobs();
    const sql = fences(doc)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body)
      .join("\n");
    const named = [...sql.matchAll(/\b((?:public|private)\.[a-z_]+)/g)].map(
      ([, name = ""]) => name,
    );
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) expect(made.has(name), name).toBe(true);
    for (const [, job = ""] of sql.matchAll(/jobname = '([a-z0-9-]+)'/g)) {
      expect(jobs, job).toContain(job);
    }
    // Stopped and started again with the same words B8 uses for the drill.
    expect(sql).toContain(
      "select cron.alter_job(j.jobid, active => false) from cron.job j;",
    );
    expect(sql).toContain(
      "select cron.alter_job(j.jobid, active => true) from cron.job j;",
    );
    expect(production).toContain(
      "select cron.alter_job(j.jobid, active => false) from cron.job j;",
    );
  });

  it("rotates every secret production.md's appendix does, by that table", () => {
    const appendix = rows(section(production, "נספח: החלפת סוד"))
      .slice(1)
      .flatMap(([name = ""]) => ticked(name));
    expect(appendix).toContain("SUPABASE_SECRET_KEY");
    const first = section(doc, "השעה הראשונה");
    const block = first.slice(first.indexOf("| מה דלף |"));
    const leaked = rows(block.slice(0, block.search(/\n\s*\n/)))
      .slice(1)
      .flatMap(([name = ""]) => ticked(name));
    expect([...leaked].sort()).toEqual([...appendix].sort());
    expect(first).toContain(
      '[production.md](production.md), "נספח: החלפת סוד"',
    );
    // The key that opens everything comes first.
    expect(leaked[0]).toBe("SUPABASE_SECRET_KEY");
  });

  it("has who decides, the first hour, the logs, what to tell, the contacts and the after, in that order", () => {
    const titles = [...doc.matchAll(/^## (.+)$/gm)].map(([, t = ""]) => t);
    const order = [
      "מי מחליט",
      "השעה הראשונה",
      "לשמור את היומנים",
      "מה אומרים לעסק ולרשות להגנת הפרטיות",
      "אנשי קשר",
      "אחרי",
    ];
    const at = order.map((title) => titles.indexOf(title));
    for (const [i, index] of at.entries()) {
      expect(index, order[i]).toBeGreaterThanOrEqual(0);
    }
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(section(doc, "מי מחליט")).toContain("**אתה.**");
  });

  it("leaves the duties to the lawyer, and asks him before an incident", () => {
    const tell = section(doc, "מה אומרים לעסק ולרשות להגנת הפרטיות");
    expect(tell).toContain(ASK_THE_LAWYER);
    expect(tell).toContain("לפני אירוע");
    expect(tell.split(LAWYER).length - 1).toBeGreaterThanOrEqual(4);
    // No hour or day count at all where the duties are.
    expect(tell).not.toMatch(DURATION);
  });

  it("keeps the logs on Orel's computer, never on GitHub, and says how long each lasts", () => {
    const logs = section(doc, "לשמור את היומנים");
    for (const word of [
      "BitLocker",
      "מחוץ לכל תיקייה של git",
      "אף פעם לא ב-GitHub",
      "`uptime`",
      "`Logs`",
      "cron.job_run_details",
    ]) {
      expect(logs, word).toContain(word);
    }
    // The log's guard checked now, not read from last night's run: the
    // status is the newest stored row only, written by a job step 2 stops.
    expect(lastFunction("public.audit_guard_status")).toMatch(
      /from private\.audit_guard_runs r\s+order by r\.checked_at desc, r\.id desc\s+limit 1/,
    );
    const problems = lastFunction("private.audit_guard_problems");
    expect(problems).toContain("stable");
    expect(problems).not.toMatch(/\b(?:insert|update|delete)\b/);
    const logQueries = fences(logs)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body.trim());
    expect(logQueries).toContain("select private.audit_guard_problems();");
    expect(logQueries).toContain(
      "select r.checked_at, r.problems from private.audit_guard_runs r order by r.checked_at;",
    );
    expect(logQueries).not.toContain("select public.audit_guard_status();");
    expect(logs).not.toContain("`problems` ריק אומר שהכול במקום");
    // The jobs' history lasts as long as notifications-clean leaves it, and
    // the error log as long as app-errors does, each as the last migration
    // leaves its function and its job.
    const sql = allMigrationSql();
    const job = (name: string) =>
      [
        ...sql.matchAll(
          new RegExp(
            `cron\\.schedule\\(\\s*'${name}',\\s*'[^']+',\\s*\\$\\$([^$]+)\\$\\$`,
            "g",
          ),
        ),
      ].at(-1)?.[1];
    expect(job("notifications-clean")).toBe(
      "select private.clean_notifications()",
    );
    expect(lastFunction("private.clean_notifications")).toMatch(
      /delete from cron\.job_run_details r\s+where r\.start_time < at_time - interval '7 days'/,
    );
    expect(job("app-errors")).toBe("select private.app_errors_tick()");
    expect(lastFunction("private.app_errors_tick")).toMatch(
      /delete from private\.app_errors e\s+where e\.in_hour < app_errors_tick\.at_time - interval '30 days'/,
    );
    expect(logs).toContain("7 ימים: המשימה `notifications-clean`");
    expect(logs).toContain("30 יום (המשימה `app-errors`)");
    // Saved whole, the day it is found: no query here stops at a count of
    // rows, and the error log is exported from the plan itself.
    const queries = fences(doc)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body)
      .join("\n");
    expect(queries).not.toMatch(/\blimit\b/i);
    const saved = fences(logs)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body);
    expect(
      saved.some((body) => body.includes("from cron.job_run_details d")),
    ).toBe(true);
    expect(
      saved.some((body) => body.includes("from private.app_errors e")),
    ).toBe(true);
    expect(saved.join("\n")).not.toMatch(/\bwhere\b[^;]*\binterval\b/);
    expect(logs).not.toContain("שתי השאילתות ב-[production.md]");
    expect(logs).toContain("`Export` → CSV");
  });

  it("tells the business early and the Authority only after the lawyer, the same in both places", () => {
    const decides = section(doc, "מי מחליט");
    expect(decides).toContain("לעסק מספרים מוקדם");
    expect(decides).toContain(
      "לרשות להגנת הפרטיות פונים רק אחרי שעורך הדין אמר",
    );
    expect(decides).not.toMatch(/לעסק[^.\n]*רק אחרי/);
    const tell = section(doc, "מה אומרים לעסק ולרשות להגנת הפרטיות");
    expect(tell).toContain("**לעסק:** מוקדם");
    expect(tell).toContain("**לרשות להגנת הפרטיות:** רק אחרי שעורך הדין");
  });

  it("after a broken-into GitHub or Vercel account, looks at what reached the real site", () => {
    // Releases are a plain push to `production`: its ruleset asks for no PR.
    expect(section(production, "א1.")).toContain(
      "מסמנים רק `Restrict deletions` ו-`Block force pushes`",
    );
    const first = section(doc, "השעה הראשונה");
    const account = first.slice(first.indexOf("**חשבון נפרץ**"));
    const bullet = account.slice(0, account.indexOf("**אדם בעסק**"));
    for (const words of [
      "`Settings → SSH and GPG keys`",
      "`Settings → Deploy keys`",
      "`Settings → Webhooks`",
      "`Account → Access Tokens`",
      "`Account Settings → Tokens`",
      "`Bypass list`",
      "`Actions → Migrate conceptapp-prod`",
      "`Deployments`",
      "`Instant Rollback`",
      "ורק אחר כך כל `Redeploy`",
      "מחליפים כל סוד בטבלה, לפי הסדר, `SUPABASE_SECRET_KEY` ראשון",
      "`Settings → Collaborators`",
      "`Members`",
    ]) {
      expect(bullet, words).toContain(words);
    }
  });

  it("after a broken-into Supabase account, clears what it could leave and treats it as people's data out", () => {
    // The appendix deletes only the key the site used: a second one made in
    // the account would still open everything.
    expect(section(production, "נספח: החלפת סוד")).toContain("ומוחקים את הישן");
    const first = section(doc, "השעה הראשונה");
    const at = first.indexOf("- ב-Supabase גם:");
    expect(at).toBeGreaterThan(0);
    const line = first.slice(at, first.indexOf("\n", at));
    for (const words of [
      "`Account → Access Tokens`",
      "`Team`",
      "מוחקים כל מפתח סודי שאינו החדש",
      "`service_role`",
      "ב3, צעד 4",
      "`documents`",
      "תשע המשימות",
      "וב4, צעדים 3 ו-4",
      'ממשיכים גם ל"מה אומרים לעסק ולרשות להגנת הפרטיות"',
    ]) {
      expect(line, words).toContain(words);
    }
    // What the line sends Orel back to is still there.
    const b3 = section(production, "ב3.");
    expect(b3).toContain("אין אף מדיניות ל-`documents`");
    expect(b3).toContain("תשע משימות");
    const b4 = section(production, "ב4.");
    expect(b4).toContain("3. `Allow new users to sign up`: כבוי");
    expect(b4).toContain("4. **בלי מספרי בדיקה.**");
  });

  it("removes a person in a business only where the code can, and brings them back the same way", () => {
    // Never oneself, never the last owner.
    const remove = lastFunction("public.remove_member");
    expect(remove).toContain("using errcode = '22023'");
    expect(remove).toContain("using errcode = '23P01'");
    const first = section(doc, "השעה הראשונה");
    const person = first.slice(first.indexOf("**אדם בעסק**"));
    const line = person.slice(0, person.indexOf("\n"));
    expect(line).toContain(
      "ואת הבעלים היחיד של העסק אף אחד לא מסיר: אז לא מסירים, ונשארת רק החסימה",
    );
    expect(line.indexOf("הבעלים היחיד")).toBeLessThan(
      line.indexOf("`Ban user`"),
    );
    const after = section(doc, "אחרי");
    expect(after).toContain("מי שרק נחסם, כמו בעלים יחיד, חוזר בזה בלבד");
    expect(after).toContain("מי שגם הוסר מהצוות מוזמן שוב");
    expect(after).not.toContain("ואז הבעלים מזמינים אותו שוב");
  });

  it("says why each secret is urgent without claiming more than it opens", () => {
    // Turnstile's secret only checks a token Cloudflare gave: it makes none.
    const first = section(doc, "השעה הראשונה");
    const row = rows(first).find(([what = ""]) => what.includes("Turnstile"));
    expect(row).toBeDefined();
    expect(row?.[1]).not.toContain("מי שמחזיק בו עוקף");
    expect(row?.[1]).toContain("הוא לא עוקף את הבדיקה");
  });

  it("treats a lost backups computer as people's data out, not only secrets", () => {
    const first = section(doc, "השעה הראשונה");
    const lost = first.slice(first.indexOf("לא ברור מה דלף"));
    const line = lost.slice(0, lost.indexOf("\n"));
    expect(line).toContain("ב8");
    expect(line).toContain('"מה אומרים לעסק ולרשות להגנת הפרטיות"');
    expect(line).toContain("סיסמה חדשה");
    expect(line).toContain('"חשבון נפרץ"');
  });

  it("saves what a ConceptApp team member did before removing them, since the delete takes their view sessions", () => {
    expect(
      readRepoFile("supabase/migrations/20261025000100_view_as.sql"),
    ).toContain(
      "staff_id uuid not null references public.platform_staff (user_id) on delete cascade",
    );
    const sql = fences(doc)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body)
      .join("\n");
    const removed = sql.indexOf("delete from public.platform_staff");
    expect(removed).toBeGreaterThan(0);
    for (const saved of [
      "join auth.users u on u.id = s.user_id",
      "from public.view_sessions v where v.staff_id = '<user id>'",
      "from public.audit_log a where a.actor_id = '<user id>'",
    ]) {
      const at = sql.indexOf(saved);
      expect(at, saved).toBeGreaterThanOrEqual(0);
      expect(at, saved).toBeLessThan(removed);
    }
    const first = section(doc, "השעה הראשונה");
    expect(first).toContain("**אם זה האדם השני שמגיע לייצור** (ב10)");
    // Everything they wrote in the log, not only invites and roles: the
    // console also changes settings, modules, wording, lists and the menu.
    const audit = sql.slice(sql.indexOf("from public.audit_log a"));
    const query = audit.slice(0, audit.indexOf(";"));
    expect(query).toBe(
      "from public.audit_log a where a.actor_id = '<user id>' order by a.created_at",
    );
    const actions = new Set(
      [...allMigrationSql().matchAll(/'((?:module|wording)\.[a-z_]+)'/g)].map(
        ([, action = ""]) => action,
      ),
    );
    for (const action of [
      "module.settings",
      "module.enabled",
      "wording.change",
    ]) {
      expect(actions, action).toContain(action);
    }
    expect(first).toContain("מחזירים מהקונסולה או מ-`/manage` של העסק");
  });

  it("checks the demo door where it is open, before B7 and from it, and lets back in who was banned", () => {
    const first = section(doc, "השעה הראשונה");
    const door = first.slice(first.indexOf("**דלת ההדגמה**"));
    const part = door.slice(0, door.indexOf("**SMS בכמויות**"));
    const checked = fences(part)
      .filter(({ lang }) => lang === "powershell")
      .map(({ body }) => body)
      .join("\n");
    expect(checked).toContain("check-site.mjs https://www.conceptapp.co.il");
    expect(checked).toContain("check-site.mjs https://demo.conceptapp.co.il");
    expect(part).toContain("`Ban user`");
    const after = section(doc, "אחרי");
    expect(after).toContain("https://demo.conceptapp.co.il");
    expect(after).toContain("`Unban`");
    expect(after).toContain("שעות שנרשמו על דף");
    expect(after).toContain("`VAPID_PRIVATE_KEY` שוב ב-`Production`");
  });

  it("cuts a direct reader of the database with the database's own password, after saving who is connected", () => {
    const first = section(doc, "השעה הראשונה");
    const direct = first.slice(first.indexOf("**המסד חשוף ישירות**"));
    const part = direct.slice(0, direct.indexOf("**אף פעם:**"));
    expect(part).toContain("from pg_stat_activity a");
    expect(part.indexOf("pg_stat_activity")).toBeLessThan(
      part.indexOf("`PROD_SUPABASE_DB_PASSWORD`"),
    );
    expect(part).toContain("וחיבור ישיר למסד לא נעצר כך");
  });

  it("never offers stopping the jobs as the cut for a leaked CRON_SECRET", () => {
    const first = section(doc, "השעה הראשונה");
    const jobs = first.slice(first.indexOf("2. **לעצור את המשימות"));
    const reasons = jobs.slice(0, jobs.indexOf("\n"));
    expect(reasons).toContain("`CRON_SECRET` שדלף לא נעצר כך");
    expect(jobs).toContain("מוציאים את `VAPID_PRIVATE_KEY` מ-`Production`");
  });

  it("after a key, a password or anything that reached the project, looks for what it left, and treats it as people's data out", () => {
    // The secret key writes the console's staff and any membership: only the
    // API's two roles lose platform_staff, and no migration takes either
    // table from service_role.
    const sql = allMigrationSql();
    expect(sql).toContain(
      "revoke all on public.platform_staff from anon, authenticated;",
    );
    expect(sql).not.toMatch(
      /revoke [^;]*on (?:table )?public\.(?:platform_staff|memberships)\b[^;]*service_role/,
    );
    const first = section(doc, "השעה הראשונה");
    const at = first.indexOf("- **מה נשאר בפרויקט**");
    expect(at).toBeGreaterThan(0);
    const left = first.slice(at, first.indexOf("\n2. **לעצור", at));
    for (const words of [
      '"מישהו בצוות של ConceptApp"',
      "from auth.users u order by u.created_at desc",
      "from public.memberships m order by m.updated_at desc",
      "from public.role_permissions p order by p.granted_at desc",
      "`command`",
      "from pg_roles r where r.rolcanlogin",
      "from pg_policies p",
      "`supabase/migrations`",
      "`app_url` הוא `https://www.conceptapp.co.il` בדיוק",
      "ולפני ש-`cron_secret` החדש נכנס ל-Vault",
      "`select private.audit_guard_problems();`",
      "`Authentication → Hooks`",
      "`Edge Functions`",
      "`Database → Webhooks`",
      "`Ban user`",
    ]) {
      expect(left, words).toContain(words);
    }
    // Sent there from each way in, and the key and the password also on to
    // what the business and the Authority are told.
    const see = '"מה נשאר בפרויקט"';
    const leaked = first.slice(
      first.indexOf("אחרי `SUPABASE_SECRET_KEY`, מפתחות ה-JWT"),
    );
    const leakedLine = leaked.slice(0, leaked.indexOf("\n"));
    expect(leakedLine).toContain("`PROD_SUPABASE_DB_PASSWORD`");
    expect(leakedLine).toContain(see);
    expect(leakedLine).toContain(
      'ממשיכים גם ל"מה אומרים לעסק ולרשות להגנת הפרטיות"',
    );
    const supabase = first.slice(first.indexOf("- ב-Supabase גם:"));
    expect(supabase.slice(0, supabase.indexOf("\n"))).toContain(see);
    const reached = first.slice(
      first.indexOf("**אחרי GitHub או Vercel, מה הגיע לאתר.**"),
    );
    expect(reached.slice(0, reached.indexOf("\n"))).toContain(see);
    const direct = first.slice(first.indexOf("**המסד חשוף ישירות**"));
    const directPart = direct.slice(0, direct.indexOf("**נתונים נמחקו**"));
    expect(directPart).toContain(see);
    expect(directPart).toContain(
      'ממשיכים גם ל"מה אומרים לעסק ולרשות להגנת הפרטיות"',
    );
  });

  it("checks each job's command, not only its name, before and after stopping them", () => {
    // Every job the migrations schedule runs one private function.
    const commands = [
      ...allMigrationSql().matchAll(
        /cron\.schedule\(\s*'([a-z0-9-]+)',\s*'[^']+',\s*\$\$([^$]+)\$\$/g,
      ),
    ];
    expect(commands.length).toBeGreaterThanOrEqual(scheduledJobs().length);
    for (const [, job = "", command = ""] of commands) {
      expect(command, job).toMatch(/^select private\.[a-z_]+\(\)$/);
    }
    const first = section(doc, "השעה הראשונה");
    const stop = first.slice(first.indexOf("2. **לעצור את המשימות"));
    const snapshot = fences(stop)[0]?.body.trim();
    expect(snapshot).toBe(
      "select j.jobid, j.jobname, j.schedule, j.command, j.username, j.database, j.active from cron.job j order by j.jobname;",
    );
    expect(stop).toContain("`command` הוא `select private.` ופונקציה אחת");
    expect(stop).toContain("`select private.notifications_tick()`");
    expect(stop).toContain("`select private.clean_notifications()`");
  });

  it("exports every job run, a removed job's too, with its command and the times as kept", () => {
    const logs = section(doc, "לשמור את היומנים");
    const queries = fences(logs)
      .filter(({ lang }) => lang === "sql")
      .map(({ body }) => body);
    const runs =
      queries.find((body) => body.includes("left join cron.job j")) ?? "";
    expect(runs).not.toMatch(/(?<!left )join cron\.job j/);
    for (const column of [
      "d.jobid",
      "d.runid",
      "d.username",
      "d.database",
      "d.command",
      "d.start_time, d.end_time\n",
    ]) {
      expect(runs, column).toContain(column);
    }
    const errors =
      queries.find((body) =>
        body.includes("from private.app_errors e\norder"),
      ) ?? "";
    expect(errors).toContain("e.in_hour, e.first_at, e.last_at\n");
    // The check of a whole file is the count and its newest row: a cap on
    // an oldest-first list keeps the oldest rows.
    expect(queries).toContain(
      "select count(*), min(d.start_time), max(d.start_time) from cron.job_run_details d;\n",
    );
    expect(queries).toContain(
      "select count(*), min(e.in_hour), max(e.in_hour) from private.app_errors e;\n",
    );
    expect(logs).toContain("והשורה האחרונה בו לא מוקדמת מה-`max`");
    expect(logs).not.toContain("אם היא מהיום, הקובץ קיבל רק חלק");
  });

  it("saves deleted data before the database's backups age out", () => {
    expect(section(production, "ב8.")).toContain(
      "נשמרים שם הגיבויים של שבעת הימים האחרונים",
    );
    expect(section(production, "ב8.")).toContain("5. **שחזור אמיתי:**");
    const first = section(doc, "השעה הראשונה");
    const deleted = first.slice(first.indexOf("**נתונים נמחקו**"));
    const line = deleted.slice(0, deleted.indexOf("\n"));
    for (const words of [
      "מתי הייתה הכתיבה הרעה הראשונה",
      "שבעת הימים האחרונים (ב8, צעד 1)",
      "עוד באותו יום פותחים סשן",
      "ב8, צעד 5",
      "את הגיבויים מלפני הכתיבה הרעה לא מוחקים",
    ]) {
      expect(line, words).toContain(words);
    }
    const backups = rows(section(doc, "לשמור את היומנים")).find(
      ([what = ""]) => what === "הגיבויים של המסד",
    );
    expect(backups?.[1]).toContain("`Database → Backups`");
    expect(backups?.[2]).toContain("7 ימים");
  });

  it("rotates the JWT signing keys after a Supabase account, and checks only the new one is left", () => {
    const appendix = rows(section(production, "נספח: החלפת סוד")).find(
      ([name = ""]) => name.includes("`JWT Keys`"),
    );
    expect(appendix?.[1]).toContain("`Project Settings → JWT Keys`");
    expect(appendix?.[1]).toContain("`Revoke`");
    expect(appendix?.[2]).toContain("ב4");
    const first = section(doc, "השעה הראשונה");
    const supabase = first.slice(first.indexOf("- ב-Supabase גם:"));
    const line = supabase.slice(0, supabase.indexOf("\n"));
    for (const words of [
      "`Project Settings → JWT Keys`",
      "`CRON_SECRET` (ב-Vault)",
      "ה-`Auth Token` של Twilio (ב-`Phone`)",
      "ה-`Secret Key` של Turnstile (ב-`Attack Protection`)",
    ]) {
      expect(line, words).toContain(words);
    }
    expect(section(doc, "אחרי")).toContain(
      "ב-`Project Settings → JWT Keys` (לבדוק) רק המפתח החדש בתוקף",
    );
  });

  it("after Vercel or the domain, checks what leaks with no new release", () => {
    const first = section(doc, "השעה הראשונה");
    const vercel = first.slice(first.indexOf("- ב-Vercel גם:"));
    const line = vercel.slice(0, vercel.indexOf("\n"));
    for (const words of [
      "`Log Drains`",
      "`Integrations`",
      "`Deploy Hooks`",
      "`Settings → Git`",
      "ולפני כל `Redeploy`: כל משתנה ב-`Production`",
    ]) {
      expect(line, words).toContain(words);
    }
    const domain = first.slice(first.indexOf("- ברשם הדומיין גם:"));
    const records = domain.slice(0, domain.indexOf("\n"));
    for (const words of [
      "`Settings → Domains`",
      "`www.conceptapp.co.il`",
      "`conceptapp.co.il`",
      "DNSSEC",
      "מחליפים את `CRON_SECRET` ואת מפתחות ה-JWT",
      'ממשיכים גם ל"מה אומרים לעסק ולרשות להגנת הפרטיות"',
    ]) {
      expect(records, words).toContain(words);
    }
  });

  it("sends Orel to the console's card for the quick look, now that it exists", () => {
    expect(existsSync(join(root, "app/(admin)/admin/health-card.tsx"))).toBe(
      true,
    );
    const he = JSON.parse(readRepoFile("messages/he.json")) as {
      admin: { health: { title: string } };
    };
    const card = `"${he.admin.health.title}"`;
    expect(section(production, "ב11.")).toContain(card);
    const logs = section(doc, "לשמור את היומנים");
    expect(logs).toContain(`את הכרטיס ${card}`);
    expect(logs).toContain("`/admin`");
    expect(logs).not.toContain("עוד אין כרטיס בקונסולה");
    const team = section(text[SECURITY], "3. ");
    expect(team).toContain(`הכרטיס ${card}`);
  });
});

describe("the guards themselves", () => {
  const catches = (patterns: readonly RegExp[], sample: string) =>
    patterns.some((pattern) => pattern.test(sample));

  it("catch a phone number however it is written", () => {
    for (const sample of [
      "050-1234567",
      "0501234567",
      "050 123 4567",
      "03-1234567",
      "077-1234567",
      "+972501234567",
      "+972 50-123-4567",
      "972501234567",
      "+1 (555) 010-0199",
      "(050) 123-4567",
      "050-123-45-67",
      "054-12-34-567",
      "03 123 45 67",
    ]) {
      expect(catches(PHONE, sample), sample).toBe(true);
    }
  });

  it("let through dates, times, migrations and the repo's placeholders", () => {
    for (const sample of [
      "28.11.2026",
      "03.12.2026",
      "03.12.2026 08:00",
      "28.11.2026, 04:29",
      "04:29",
      "`20261127000400_file_step_up.sql`",
      "9725XXXXXXXX",
      "65 שניות",
      "עד 30 אנשים בשעה",
    ]) {
      expect(catches(PHONE, sample), sample).toBe(false);
      expect(catches(NAMED_BUSINESS, sample), sample).toBe(false);
    }
  });

  it("catch an email, and a business's registration", () => {
    expect(EMAIL.test("someone@example.co.il")).toBe(true);
    expect(EMAIL.test("[ימלא העסק]")).toBe(false);
    for (const sample of [
      'דוגמה בע"מ',
      "דוגמה בע״מ",
      "Example Ltd",
      'ח"פ',
      "ח.פ.",
      "עוסק מורשה",
      "51-123456-7",
      "123456789",
    ]) {
      expect(catches(NAMED_BUSINESS, sample), sample).toBe(true);
    }
    // Words that only look like it: "on the page", VAT.
    for (const sample of ["בעמוד", 'מע"מ']) {
      expect(catches(NAMED_BUSINESS, sample), sample).toBe(false);
    }
  });

  it("take a PowerShell line as one command only when it is one", () => {
    for (const line of [
      "node tooling/check-site.mjs https://www.conceptapp.co.il",
      'node tooling/restore-files.mjs "FILE" --overwrite',
    ]) {
      expect(oneCommand(line), line).toBe(true);
    }
    for (const line of [
      "node tooling/check-site.mjs https://x; Remove-Item -Recurse x",
      "node tooling/check-site.mjs https://x;",
      "node tooling/check-site.mjs https://x | Out-File a.txt",
      "node tooling/check-site.mjs https://x || echo no",
      "node tooling/check-site.mjs https://x > a.txt",
      "node tooling/check-site.mjs https://x & echo no",
    ]) {
      expect(oneCommand(line), line).toBe(false);
    }
  });

  it("catch a deadline said as fact, and a section of a law", () => {
    expect(
      REPORTING.test("מדווחים לרשות תוך 72 שעות") &&
        DURATION.test("מדווחים לרשות תוך 72 שעות"),
    ).toBe(true);
    expect(DURATION.test("להודיע בתוך יומיים")).toBe(true);
    expect(LAW_SECTION.test("לפי תקנה 11")).toBe(true);
    expect(LAW_SECTION.test("סעיף 7 לחוק")).toBe(true);
    expect(LAW_SECTION.test("[נוהל אבטחת מידע](x.md), סעיף 3")).toBe(false);
  });
});
