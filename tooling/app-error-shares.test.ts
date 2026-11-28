import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OTHER_SERVER_ERROR, SERVER_ERROR_KINDS } from "@domain/app-errors";
import { HOURLY_ROWS } from "@domain/console-health";
import { describe, expect, it } from "vitest";

// Each source's share of an hour's new rows in the error log (closing the
// pilot, PR 14, from PR 13's review): public.note_app_error gives the
// browser's kinds 80 different errors an hour and every other kind 200,
// each with its overflow row, so a flood from POST /errors can't push the
// server's own errors out of their place. The console's card says both
// numbers (`HOURLY_ROWS`, in its words for the overflow rows): these hold
// them to the latest definition of the write, hold its two tests of a
// browser kind to one rule, and keep every server kind out of the
// browser's share. public.admin_health tells the shares apart by the same
// rule, so the card counts and lists each as the write keeps it.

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
    for (const kind of ["browser", "browser-uncaught"]) {
      expect(browser.test(kind), kind).toBe(true);
    }
    for (const kind of [...SERVER_ERROR_KINDS, OTHER_SERVER_ERROR]) {
      expect(browser.test(kind), kind).toBe(false);
    }
  });

  it("are told apart on the card by the write's rule, each listed apart", () => {
    const card = latestBody(CARD);
    expect(rulesOf(card)).toEqual(["^browser(-|$)"]);
    expect(card).toContain("partition by p.share");
  });
});
