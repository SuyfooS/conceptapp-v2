import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  APP_ERROR_MESSAGE_MAX,
  APP_ERROR_READ_MAX,
  APP_ERROR_ROUTE_MAX,
  scrubErrorText,
} from "@domain/app-errors";
import { describe, expect, it } from "vitest";

// The error log's message is scrubbed twice (closing the pilot, PR 12): by
// scrubErrorText in @domain/app-errors before it is sent, and by
// private.scrub_error_text in the database
// (20261128001000_app_errors.sql), as defence in depth. The two are the same
// rules in two regex dialects. The pgTAP test (app_errors.test.sql) checks
// the database's against samples and what each must give; this checks the
// TypeScript one against the very same rows, so a rule changed on one side
// only fails one of the two. And the migration's function keeps each rule,
// in the TypeScript order.

const root = join(__dirname, "..");
const read = (path: string) =>
  readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");

/** A SQL string literal at the start of `text`: '…' or U&'…'. */
function literal(text: string): { value: string; rest: string } {
  const unicode = text.startsWith("U&'");
  let i = unicode ? 3 : 1;
  if (!unicode && text[0] !== "'") throw new Error(`no literal: ${text}`);
  let raw = "";
  for (;;) {
    const char = text[i];
    if (char === undefined) throw new Error(`unclosed literal: ${text}`);
    if (char === "'") {
      if (text[i + 1] === "'") {
        raw += "'";
        i += 2;
        continue;
      }
      break;
    }
    raw += char;
    i += 1;
  }
  const value = unicode
    ? raw.replace(/\\(\\|[0-9A-Fa-f]{4})/g, (_, code: string) =>
        code === "\\" ? "\\" : String.fromCharCode(Number.parseInt(code, 16)),
      )
    : raw;
  return { value, rest: text.slice(i + 1) };
}

/** The (n, raw, scrubbed) rows between the test's two markers. */
function samples(sql: string): { n: number; raw: string; scrubbed: string }[] {
  const start = sql.indexOf("-- samples:start");
  const end = sql.indexOf("-- samples:end");
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return sql
    .slice(start, end)
    .split("\n")
    .slice(1)
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const head = /^\s*\((\d+), /.exec(line);
      if (!head) throw new Error(`not a sample row: ${line}`);
      const raw = literal(line.slice(head[0].length));
      if (!raw.rest.startsWith(", "))
        throw new Error(`no second value: ${line}`);
      const scrubbed = literal(raw.rest.slice(2));
      if (!/^\),?$/.test(scrubbed.rest.trim())) {
        throw new Error(`more than two values: ${line}`);
      }
      return { n: Number(head[1]), raw: raw.value, scrubbed: scrubbed.value };
    });
}

describe("the error log's samples", () => {
  const rows = samples(read("supabase/tests/database/app_errors.test.sql"));

  it("are found, numbered in order", () => {
    expect(rows.length).toBeGreaterThanOrEqual(25);
    expect(rows.map((row) => row.n)).toEqual(rows.map((_, at) => at + 1));
  });

  it("read the SQL literals as the database does", () => {
    expect(literal("'it''s'").value).toBe("it's");
    expect(literal("U&'050\\20131234567'").value).toBe("050\u20131234567");
    expect(literal("U&'050\\05BE123'").value).toBe("050\u05be123");
    expect(literal("U&'a\\\\b'").value).toBe("a\\b");
  });

  it.each(
    samples(read("supabase/tests/database/app_errors.test.sql")).map((row) => [
      row.n,
      row.raw,
      row.scrubbed,
    ]),
  )(
    "%i: the TypeScript rules give what the database must",
    (_, raw, scrubbed) => {
      expect(scrubErrorText(raw)).toBe(scrubbed);
    },
  );
});

describe("the database's scrubbing", () => {
  const migration = read("supabase/migrations/20261128001000_app_errors.sql");
  const body =
    /create function private\.scrub_error_text[\s\S]*?\$\$([\s\S]*?)\$\$;/.exec(
      migration,
    )?.[1] ?? "";

  it("has each rule, in the TypeScript order", () => {
    // Spaces are made one before any rule looks, so no number hides behind
    // many spaces or blank lines.
    const rules = [
      "'[A-Za-z0-9@._%+-]+$'",
      "\\u0001-\\u001f",
      "'[\\u05be\\u2010-\\u2015\\u2027\\u2212]'",
      "\\u200b-\\u200f",
      "'[[:space:]]+'",
      "'\\1?…'",
      "'[email]'",
      "'[id]'",
      "'[token]'",
      "'[ip]'",
      "[ ./(),_-]{0,3}",
      "'#'",
    ];
    let at = -1;
    for (const rule of rules) {
      const found = body.indexOf(rule);
      expect(found, rule).toBeGreaterThan(at);
      at = found;
    }
  });

  it("cuts as the TypeScript does: reads 1000, keeps 200 of a route and 300 of a message", () => {
    expect(APP_ERROR_READ_MAX).toBe(1000);
    expect(APP_ERROR_ROUTE_MAX).toBe(200);
    expect(APP_ERROR_MESSAGE_MAX).toBe(300);
    expect(body).toContain("if char_length(s) > 1000 then");
    expect(body).toContain("left(s, 1000)");
    expect(migration).toContain(
      "rtrim(left(private.scrub_error_text(note_app_error.route_path), 200))",
    );
    expect(migration).toContain(
      "rtrim(left(private.scrub_error_text(note_app_error.message), 300))",
    );
  });
});
