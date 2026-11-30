import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  askedOf,
  counterErrorsOf,
  countsOf,
  errorsLogged,
  hebrewOf,
  kindOf,
  logLevelOf,
  maskMessage,
  reportOf,
  saidIn,
  writtenAt,
} from "./database-log";

/**
 * A value that must never reach what is printed. No digit in it: the
 * masking turns digits to N, so one would hide a value only the quotes'
 * masking should have hidden.
 */
const SECRET = "נועה בדיקה";

/** A csvlog ERROR whose message quotes the value, its quotes doubled as Postgres writes them. */
const QUOTED_CSV = `2026-11-29 10:00:04.000 UTC,"authenticator","postgres",4,"172.18.0.5:41234",6749a1b2.4,1,"SELECT",2026-11-29 10:00:00 UTC,5/13,0,ERROR,22P02,"invalid input syntax for type uuid: ""${SECRET}""",,,,,,"select 1",,,"PostgREST 12.2.3","client backend",,0`;

describe("the database's own log, its values masked", () => {
  it("masks every quoted part, id and number of a message", () => {
    expect(
      maskMessage(
        'invalid input syntax for type uuid: "5ca1e300-0000"  at  12',
      ),
    ).toBe('invalid input syntax for type uuid: "…" at N');
    expect(
      maskMessage("duplicate key 5ca1e300-0000-4000-a000-000000000001 in 'x'"),
    ).toBe("duplicate key … in '…'");
    expect(maskMessage("x".repeat(300))).toHaveLength(160);
  });

  it("tells a timeout, a cancel, a lock, memory and the rest apart", () => {
    expect(kindOf("canceling statement due to statement timeout")).toBe(
      "timeout",
    );
    expect(kindOf("canceling statement due to user request")).toBe("cancelled");
    expect(kindOf("deadlock detected")).toBe("lock");
    expect(kindOf("canceling statement due to lock timeout")).toBe("lock");
    expect(
      kindOf(
        'could not resize shared memory segment "/PostgreSQL.1" to 8 bytes: No space left on device',
      ),
    ).toBe("memory");
    expect(kindOf("permission denied for table x")).toBe("other");
  });

  it("reads an error from either log format, and never a statement, its detail or its context", () => {
    expect(
      saidIn(
        "2026-11-29 10:00:01.123 UTC [812] ERROR:  canceling statement due to statement timeout",
      ),
    ).toEqual({
      level: "ERROR",
      kind: "timeout",
      message: "canceling statement due to statement timeout",
    });
    // A csvlog line as Postgres writes it (csvlog.c): the level and the
    // SQLSTATE unquoted, the message quoted, the statement after it.
    expect(
      saidIn(
        `2026-11-29 13:20:01.123 UTC,"authenticator","postgres",812,"172.18.0.5:41234",6749a1b2.32c,3,"SELECT",2026-11-29 13:19:00 UTC,5/12,0,ERROR,57014,"canceling statement due to statement timeout",,,,,,"select * from t where name = '${SECRET}'",,,"PostgREST 12.2.3","client backend",,0`,
      ),
    ).toEqual({
      level: "ERROR",
      kind: "timeout",
      message: "canceling statement due to statement timeout",
    });
    expect(
      saidIn(
        `2026-11-29 13:20:02.000 UTC,"postgres","postgres",9,"[local]",6749a1b2.9,1,"idle",2026-11-29 13:19:00 UTC,,0,FATAL,57P01,"terminating connection due to administrator command",,,,,,,,,"psql","client backend",,0`,
      ),
    ).toMatchObject({ level: "FATAL", kind: "other" });
    // A value quoted in the message: its doubled quotes read as one, so
    // the value is masked as any quoted part is.
    expect(saidIn(QUOTED_CSV)).toEqual({
      level: "ERROR",
      kind: "other",
      message: 'invalid input syntax for type uuid: "…"',
    });
    const quoted = countsOf(QUOTED_CSV);
    expect(JSON.stringify(quoted)).not.toContain(SECRET);
    expect(reportOf(quoted, [])).not.toContain(SECRET);
    expect(hebrewOf(quoted, [])).not.toContain(SECRET);
    // csvlog's own LOG lines are no failure.
    expect(
      saidIn(
        `2026-11-29 13:20:03.000 UTC,,,1,,6749a1b2.1,2,,2026-11-29 13:19:00 UTC,,0,LOG,00000,"checkpoint starting: time",,,,,,,,,"","checkpointer",,0`,
      ),
    ).toBeNull();
    expect(
      saidIn("2026-11-29 10:00:01 UTC [9] FATAL:  terminating connection"),
    ).toMatchObject({ level: "FATAL" });
    for (const line of [
      `2026-11-29 10:00:01 UTC [812] STATEMENT:  select 'ERROR: ${SECRET}'`,
      `2026-11-29 10:00:01 UTC [812] DETAIL:  Key (name)=(${SECRET}) ERROR: x`,
      "2026-11-29 10:00:01 UTC [1] LOG:  database system is ready",
      "",
    ]) {
      expect(saidIn(line), line).toBeNull();
    }
  });

  it("counts by kind and message, only from when the measuring began", () => {
    const log = [
      "2026-11-29 09:59:59 UTC [1] ERROR:  canceling statement due to statement timeout",
      "2026-11-29 10:00:01 UTC [2] ERROR:  canceling statement due to statement timeout",
      `2026-11-29 10:00:01 UTC [2] STATEMENT:  select '${SECRET}'`,
      "2026-11-29 10:00:02 UTC [3] ERROR:  canceling statement due to statement timeout",
      '2026-11-29 10:00:03 UTC [4] ERROR:  could not resize shared memory segment "/x" to 9 bytes: No space left on device',
      "2026-11-29 10:00:04 UTC [5] FATAL:  terminating connection due to administrator command",
      "no time ERROR:  relation 42 does not exist",
    ].join("\n");
    expect(writtenAt(log.split("\n")[0] ?? "")).toBe(
      Date.parse("2026-11-29T09:59:59Z"),
    );
    expect(writtenAt("no time")).toBeNull();
    const counts = countsOf(log, Date.parse("2026-11-29T10:00:00Z"));
    expect(counts.byKind).toEqual({
      timeout: 2,
      cancelled: 0,
      lock: 0,
      memory: 1,
      other: 1,
    });
    expect(counts.fatal).toBe(1);
    expect(counts.messages[0]).toEqual({
      level: "ERROR",
      message: "canceling statement due to statement timeout",
      count: 2,
    });
    expect(JSON.stringify(counts)).not.toContain(SECRET);
    expect(countsOf(null).read).toBe(false);
  });

  it("counts the counter's answers of 500 or more by what was asked, never its query", () => {
    const lines = [
      {
        path: "/rest/v1/time_entries",
        query: `?name=eq.${SECRET}`,
        status: 500,
      },
      { path: "/rest/v1/time_entries", query: "", status: 500 },
      { path: "/rest/v1/rpc/payroll_rows", query: "", status: 503 },
      { path: "/auth/v1/user", query: "", status: 200 },
    ]
      .map((line) => JSON.stringify(line))
      .concat(["not json", ""])
      .join("\n");
    const answers = counterErrorsOf(lines);
    expect(answers).toEqual([
      { asked: "table:time_entries", status: 500, answered: true, count: 2 },
      { asked: "rpc:payroll_rows", status: 503, answered: true, count: 1 },
    ]);
    expect(askedOf("/storage/v1/object/x")).toBe("storage");
    expect(askedOf("/auth/v1/token")).toBe("auth:token");
    const log = countsOf(
      `x ERROR:  canceling statement due to statement timeout`,
    );
    const report = reportOf(log, answers);
    expect(report).toContain("statements past their timeout: 1");
    // Either job's: no screen is measured in part 3b's, whose own errors
    // on purpose are among the counts.
    expect(report).toContain("The database's own log while measuring (");
    expect(report).not.toContain("screens were measured");
    expect(report).toContain("a refused `set local track_functions`");
    expect(hebrewOf(log, answers)).toContain(
      "גם שגיאות שההרצה גורמת בכוונה: SET של track_functions שנדחה",
    );
    expect(report).toContain(
      "Supabase answers of 500 or more on the counter: 3",
    );
    expect(report).toContain("2 × table:time_entries (500)");
    expect(report).not.toContain("no answer of Supabase");
    expect(report).not.toContain(SECRET);
    const he = hebrewOf(log, answers);
    expect(he).toMatch(/[א-ת]/);
    expect(he).toContain("שנעצרו כי עברו את הזמן המרבי שלהן");
    expect(he).toContain("Supabase ענה 500 ומעלה 3 פעמים");
    expect(hebrewOf(countsOf(null), [])).toContain("לא נקרא");
    expect(hebrewOf(countsOf(null), [])).toContain("Supabase ענה 500 ומעלה 0");
  });

  it("keeps the counter's own 502, when no answer of Supabase reached it, apart from Supabase's answers", () => {
    const lines = [
      { path: "/rest/v1/time_entries", status: 500, answered: true },
      { path: "/rest/v1/time_entries", status: 502, answered: false },
      { path: "/rest/v1/time_entries", status: 502, answered: false },
      { path: "/rest/v1/rpc/payroll_rows", status: 502, answered: false },
      // A line from before the counter said so is Supabase's.
      { path: "/rest/v1/shifts", status: 502 },
    ]
      .map((line) => JSON.stringify(line))
      .join("\n");
    const errors = counterErrorsOf(lines);
    expect(errors).toEqual([
      { asked: "table:time_entries", status: 502, answered: false, count: 2 },
      { asked: "table:time_entries", status: 500, answered: true, count: 1 },
      { asked: "rpc:payroll_rows", status: 502, answered: false, count: 1 },
      { asked: "table:shifts", status: 502, answered: true, count: 1 },
    ]);
    const log = countsOf("x ERROR:  permission denied for table x");
    const report = reportOf(log, errors);
    expect(report).toContain(
      "Supabase answers of 500 or more on the counter: 2",
    );
    expect(report).toContain(
      "the counter's own 502 and not Supabase's: 3\n    2 × table:time_entries\n    1 × rpc:payroll_rows\n",
    );
    const he = hebrewOf(log, errors);
    expect(he).toContain("Supabase ענה 500 ומעלה 2 פעמים.");
    expect(he).toContain("ל-3 בקשות נוספות לא הגיעה תשובה מ-Supabase");
    expect(he).toContain("ה-502 שהמונה רשם במקומה הוא שלו");
    expect(
      hebrewOf(log, [
        { asked: "x", status: 500, answered: true, count: 1 },
        { asked: "x", status: 502, answered: false, count: 1 },
      ]),
    ).toContain(
      "Supabase ענה 500 ומעלה פעם אחת. לבקשה אחת נוספת לא הגיעה תשובה",
    );
  });

  it("never reports an empty log, or one that can't hold an ERROR, as zero errors", () => {
    const answers = [
      { asked: "table:time_entries", status: 500, answered: true, count: 4 },
    ];
    // Read, and nothing in it: no count, and the zeros say nothing.
    for (const empty of ["", "\n  \n", "\r\n"]) {
      const log = countsOf(empty);
      expect(log).toMatchObject({ read: true, lines: 0 });
      const he = hebrewOf(log, answers);
      expect(he).toContain("ביומן של המסד המקומי לא היו שורות");
      expect(he).toContain("זה לא אומר שלא היו שגיאות");
      expect(he).not.toContain("0 פקודות");
      expect(he).toContain("Supabase ענה 500 ומעלה 4 פעמים");
      const report = reportOf(log, answers);
      expect(report).toContain("had no lines since the measuring began");
      expect(report).not.toContain("statements past their timeout");
    }
    // Lines only from before the measuring began: none of them its.
    expect(
      countsOf(
        "2026-11-29 09:00:00 UTC [1] LOG:  checkpoint starting",
        Date.parse("2026-11-29T10:00:00Z"),
      ).lines,
    ).toBe(0);
    // Lines, at a level above `error`: no ERROR can be among them.
    const quiet = countsOf("2026-11-29 10:00:01 UTC [1] FATAL:  x");
    for (const level of ["fatal", "log", "PANIC"]) {
      const he = hebrewOf(quiet, answers, level);
      expect(he).toContain(`רק מרמה ${level} ומעלה (log_min_messages)`);
      expect(he).toContain("לא נכתבת בו");
      expect(he).not.toContain("0 פקודות");
      expect(reportOf(quiet, answers, level)).toContain(
        `from ${level} up (log_min_messages): no ERROR is written there`,
      );
    }
    // From `error` down, or not known: the counts, as they are.
    for (const level of ["error", "warning", "debug1", null, "something"]) {
      expect(hebrewOf(quiet, answers, level)).toContain(
        "0 פקודות שנעצרו כי עברו את הזמן המרבי שלהן",
      );
      expect(reportOf(quiet, answers, level)).not.toContain("no ERROR");
    }
    expect(errorsLogged("warning")).toBe(true);
    expect(errorsLogged("error")).toBe(true);
    expect(errorsLogged("log")).toBe(false);
    expect(errorsLogged("fatal")).toBe(false);
    expect(errorsLogged(null)).toBeNull();
    expect(errorsLogged("loud")).toBeNull();
  });

  it("takes the database's `log_min_messages` from the run's result.json, and nothing else from it", () => {
    expect(
      logLevelOf(
        JSON.stringify({
          meta: { database: { logMinMessages: "fatal", timeouts: {} } },
        }),
      ),
    ).toBe("fatal");
    for (const bad of [
      null,
      "",
      "not json",
      "null",
      JSON.stringify({ meta: null }),
      JSON.stringify({ meta: { database: { logMinMessages: null } } }),
      JSON.stringify({ meta: { database: { logMinMessages: 3 } } }),
    ]) {
      expect(logLevelOf(bad), String(bad)).toBeNull();
    }
  });
});

describe("run as the workflow's step runs it", () => {
  it("counts the log from when the measuring began, takes the level from result.json, and says when there was no log", () => {
    const dir = mkdtempSync(join(tmpdir(), "database-log-"));
    try {
      const log = join(dir, "database.log");
      writeFileSync(
        log,
        [
          // Before the measuring: the seed's, never counted.
          "2026-11-29 09:59:00.000 UTC [1] ERROR:  canceling statement due to statement timeout",
          "2026-11-29 10:00:01.000 UTC [2] ERROR:  canceling statement due to statement timeout",
          `2026-11-29 10:00:02.000 UTC [2] STATEMENT:  select '${SECRET}'`,
          // The csvlog files, as Postgres writes them.
          `2026-11-29 10:00:03.000 UTC,"authenticator","postgres",3,"172.18.0.5:41234",6749a1b2.3,1,"SELECT",2026-11-29 10:00:00 UTC,5/12,0,ERROR,57014,"canceling statement due to statement timeout",,,,,,"select '${SECRET}'",,,"PostgREST 12.2.3","client backend",,0`,
          // A value quoted in a csvlog message: masked, never printed.
          QUOTED_CSV,
        ].join("\n"),
      );
      const counter = join(dir, "counter.jsonl");
      writeFileSync(
        counter,
        `${JSON.stringify({ path: "/rest/v1/time_entries", status: 500, answered: true })}\n`,
      );
      const level = (logMinMessages: string) =>
        writeFileSync(
          join(dir, "result.json"),
          JSON.stringify({ meta: { database: { logMinMessages } } }),
        );
      // As measure.yml calls it, from the repository's root.
      const step = (read: string, since: string) =>
        execFileSync(
          process.execPath,
          [
            "--experimental-strip-types",
            "measure/database-log.ts",
            read,
            counter,
            dir,
            since,
          ],
          { cwd: join(__dirname, ".."), stdio: "pipe" },
        );
      const out = (file: string) => readFileSync(join(dir, file), "utf8");

      level("warning");
      step(log, "2026-11-29T10:00:00Z");
      expect(out("database-log.txt")).toContain(
        "statements past their timeout: 2",
      );
      expect(out("database-log.txt")).toContain(
        "    1 × table:time_entries (500)",
      );
      expect(out("database-log.he.md")).toContain(
        "2 פקודות שנעצרו כי עברו את הזמן המרבי שלהן",
      );
      expect(out("database-log.txt")).toContain(
        '    1 × ERROR invalid input syntax for type uuid: "…"\n',
      );
      for (const file of ["database-log.txt", "database-log.he.md"]) {
        expect(out(file), file).not.toContain(SECRET);
      }
      // Without the moment, the line before the measuring counts too.
      step(log, "");
      expect(out("database-log.txt")).toContain(
        "statements past their timeout: 3",
      );
      // The level the run's result.json says.
      level("fatal");
      step(log, "2026-11-29T10:00:00Z");
      expect(out("database-log.he.md")).toContain(
        "כותב ליומן שלו רק מרמה fatal ומעלה",
      );
      // No log read: never zeros.
      step("", "2026-11-29T10:00:00Z");
      expect(out("database-log.txt")).toContain(
        "The database's log could not be read.",
      );
      expect(out("database-log.he.md")).toContain(
        "היומן של המסד המקומי לא נקרא",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
