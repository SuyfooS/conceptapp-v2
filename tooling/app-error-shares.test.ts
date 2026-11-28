import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  OTHER_SERVER_ERROR,
  SERVER_ERROR_KINDS,
  serverErrorKind,
} from "@domain/app-errors";
import { BROWSER_ERROR_KINDS } from "@domain/browser-errors";
import { HEALTH_ERROR_KINDS, HOURLY_ROWS } from "@domain/console-health";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import he from "../messages/he.json";

// Each source's share of an hour's new rows in the error log (closing the
// pilot, PR 14, from PR 13's review): public.note_app_error gives the
// browser's kinds 80 different errors an hour and every other kind 200,
// each with its overflow row, so a flood from POST /errors can't push the
// server's own errors out of their place. The console's card says both
// numbers (`HOURLY_ROWS`, in its words for the overflow rows): these hold
// them to the latest definition of the write, hold its two tests of a
// browser kind to one rule, which every kind /errors writes
// (`BROWSER_ERROR_KINDS`, PR 13) meets, and keep every server kind
// (instrumentation.ts's, and the card's) out of the browser's share.
// public.admin_health tells the shares apart by the same rule, so the card
// counts and lists each as the write keeps it, and gives every kind its
// words, the phone's too.

const migrations = join(__dirname, "..", "supabase", "migrations");

/** public.note_app_error's definition, its body caught. */
const WRITE =
  /create (?:or replace )?function public\.note_app_error\([\s\S]*?\bas \$\$\n([\s\S]*?)\n\$\$;/;

/** public.admin_health's, the console's card. */
const CARD =
  /create (?:or replace )?function public\.admin_health\([\s\S]*?\bas \$\$\n([\s\S]*?)\n\$\$;/;

/** A function's body as the latest migration that defines it has it. */
function latestBody(definition: RegExp): string {
  let body = "";
  const files = readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = readFileSync(join(migrations, file), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    const found = definition.exec(sql);
    if (found) body = found[1] ?? "";
  }
  return body;
}

/** The rules a body tells a browser kind by. */
const rulesOf = (body: string) =>
  [...body.matchAll(/kind ~ '([^']+)'/g)].map(([, rule]) => rule);

describe("the error log's hourly shares", () => {
  const body = latestBody(WRITE);

  /** A constant the write declares, as a number. */
  const constant = (name: string) =>
    Number(
      new RegExp(`\\b${name} constant integer := ([0-9]+);`).exec(body)?.[1],
    );

  it("are found", () => {
    expect(body).toContain("pg_advisory_xact_lock");
  });

  it("are the card's numbers", () => {
    expect(constant("server_rows")).toBe(HOURLY_ROWS.server);
    expect(constant("browser_rows")).toBe(HOURLY_ROWS.browser);
  });

  it("tell a browser kind by one rule, which no server kind meets", () => {
    const rules = rulesOf(body);
    // The kind given, and the kinds of the hour's rows counted.
    expect(rules).toEqual(["^browser(-|$)", "^browser(-|$)"]);
    const browser = new RegExp(rules[0] ?? "");
    const browserKinds: string[] = Object.values(BROWSER_ERROR_KINDS);
    expect(browserKinds.length).toBeGreaterThan(0);
    // Every kind /errors writes is of the browser's share.
    for (const kind of browserKinds) {
      expect(browser.test(kind), kind).toBe(true);
    }
    // instrumentation.ts writes `serverErrorKind` of Next's routeType (through
    // `@db/app-errors`' `serverErrorReport`): never the browser's, whatever
    // Next says, a browser kind's name included.
    for (const routeType of [
      ...SERVER_ERROR_KINDS,
      ...browserKinds,
      "client",
      undefined,
    ]) {
      const kind = serverErrorKind(routeType);
      expect([...SERVER_ERROR_KINDS, OTHER_SERVER_ERROR], kind).toContain(kind);
      expect(browser.test(kind), kind).toBe(false);
    }
    // The card's kinds that meet the rule are the phone's, and only they.
    expect(HEALTH_ERROR_KINDS.filter((kind) => browser.test(kind))).toEqual(
      browserKinds,
    );
    for (const kind of HEALTH_ERROR_KINDS.filter(
      (kind) => !browserKinds.includes(kind),
    )) {
      expect(browser.test(kind), kind).toBe(false);
    }
  });

  it("are told apart on the card by the write's rule, each listed apart", () => {
    const card = latestBody(CARD);
    expect(rulesOf(card)).toEqual(["^browser(-|$)"]);
    expect(card).toContain("partition by p.share");
  });
});

describe("the error log's kinds on the console's card", () => {
  it("are every kind /errors writes, beside the server's", () => {
    for (const kind of Object.values(BROWSER_ERROR_KINDS)) {
      expect(HEALTH_ERROR_KINDS, kind).toContain(kind);
    }
    for (const kind of [...SERVER_ERROR_KINDS, OTHER_SERVER_ERROR]) {
      expect(HEALTH_ERROR_KINDS, kind).toContain(kind);
    }
  });

  it("each have words, in both languages", () => {
    // Without them the card says "סוג אחר (browser)".
    for (const kind of HEALTH_ERROR_KINDS) {
      expect(he.admin.health.errors.kinds[kind], kind).toBeTruthy();
      expect(en.admin.health.errors.kinds[kind], kind).toBeTruthy();
    }
  });
});
