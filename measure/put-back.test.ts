import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Sql } from "postgres";
import { describe, expect, it } from "vitest";
import { type ChatRead, chatReadNow, putChatReadBack } from "./put-back";

/** A stand-in for postgres.js: each query's text and values kept, its rows from `answers` in turn. */
function fakeSql(answers: unknown[][]) {
  const queries: { text: string; values: unknown[] }[] = [];
  const sql = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries.push({
        text: strings.join("?").replace(/\s+/g, " ").trim(),
        values,
      });
      return Promise.resolve(answers.shift() ?? []);
    },
    {
      begin: async (use: (tx: unknown) => Promise<unknown>) => await use(sql),
      array: (values: unknown[]) => ({ array: values }),
    },
  );
  return { sql: sql as unknown as Sql, queries };
}

const READ: ChatRead = {
  business: "5ca1e300-0000-4000-b000-000000000300",
  conversation: "0b1f4c2e-7a51-4d8e-9a3b-2f6c1d9e8a70",
  user: "5ca1e300-0000-4000-a000-000000000100",
};

describe("the team group's read mark, put back between samples", () => {
  it("reads the mark as the seed left it, the bell's unread lines, and whether the screen will send its read", async () => {
    const { sql, queries } = fakeSql([
      [{ read_at: new Date("2026-11-20T08:00:00Z") }],
      [{ id: "line-1" }, { id: "line-2" }],
      [{ at: new Date("2026-11-21T08:00:00Z") }],
    ]);
    expect(await chatReadNow(sql, READ)).toEqual({
      row: true,
      readAt: "2026-11-20T08:00:00.000Z",
      unread: ["line-1", "line-2"],
      behind: true,
    });
    // Its own mark and line only, and messages by someone else.
    expect(queries[0]?.values).toEqual([READ.conversation, READ.user]);
    expect(queries[1]?.text).toContain("dedupe_key = ?");
    expect(queries[1]?.values).toEqual([
      READ.user,
      READ.business,
      `chat.${READ.conversation}`,
    ]);
    expect(queries[2]?.text).toContain("author_id is distinct from ?");
  });

  it("is not behind once it read the newest, nor in a group with nothing from anyone else", async () => {
    const caughtUp = fakeSql([
      [{ read_at: new Date("2026-11-21T08:00:00Z") }],
      [],
      [{ at: new Date("2026-11-21T08:00:00Z") }],
    ]);
    expect((await chatReadNow(caughtUp.sql, READ)).behind).toBe(false);
    const quiet = fakeSql([[], [], [{ at: null }]]);
    expect(await chatReadNow(quiet.sql, READ)).toEqual({
      row: false,
      readAt: null,
      unread: [],
      behind: false,
    });
    // Never read, with something to read: behind.
    const never = fakeSql([[], [], [{ at: new Date("2026-11-21T08:00:00Z") }]]);
    expect((await chatReadNow(never.sql, READ)).behind).toBe(true);
  });

  it("puts the mark back and the lines unread, in one transaction, or takes away a mark the seed never had", async () => {
    const back = fakeSql([]);
    await putChatReadBack(back.sql, READ, {
      row: true,
      readAt: "2026-11-20T08:00:00.000Z",
      unread: ["line-1"],
      behind: true,
    });
    expect(back.queries).toHaveLength(2);
    expect(back.queries[0]?.text).toMatch(
      /^update public\.chat_reads set read_at = \?::timestamptz/,
    );
    expect(back.queries[1]?.text).toMatch(
      /^update public\.notifications set read_at = null/,
    );
    expect(back.queries[0]?.values).toEqual([
      "2026-11-20T08:00:00.000Z",
      READ.conversation,
      READ.user,
    ]);
    expect(back.queries[1]?.values).toEqual([{ array: ["line-1"] }]);
    const none = fakeSql([]);
    await putChatReadBack(none.sql, READ, {
      row: false,
      readAt: null,
      unread: [],
      behind: false,
    });
    expect(none.queries).toHaveLength(1);
    expect(none.queries[0]?.text).toMatch(/^delete from public\.chat_reads/);
  });

  it("is put back after every sample of a screen that writes it, a failed one too", () => {
    const run = readFileSync(join(__dirname, "screen-run.ts"), "utf8");
    expect(run).toMatch(
      /for \(const \[index, kind\] of kinds\.entries\(\)\) \{\n\s*try \{[\s\S]*?await measureLoad\([\s\S]*?\} finally \{\n\s*if \(sql && before\) await putChatReadBack\(sql, read, before\);\n\s*\}/,
    );
    // Read before the first sample, so it is the seed's, and whether the
    // screen sends its read comes from it.
    expect(run.indexOf("await chatReadNow(sql, read)")).toBeLessThan(
      run.indexOf("for (const [index, kind] of kinds.entries())"),
    );
    expect(run).toContain(
      'spec.actions === "chatRead" ? (before?.behind ? 1 : 0) : spec.actions',
    );
  });
});
