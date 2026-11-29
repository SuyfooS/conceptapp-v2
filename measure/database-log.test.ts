import { describe, expect, it } from "vitest";
import {
  askedOf,
  counterErrorsOf,
  countsOf,
  hebrewOf,
  kindOf,
  maskMessage,
  reportOf,
  saidIn,
  writtenAt,
} from "./database-log";

/** A value that must never reach what is printed. */
const SECRET = "נועה בדיקה 017";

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
    expect(
      saidIn(
        `2026-11-29 10:00:01.123 UTC,"authenticated","postgres",812,"x",1,"SELECT","2026",3/4,0,"ERROR","57014","canceling statement due to statement timeout",,,,,,"select * from t where name = '${SECRET}'"`,
      ),
    ).toEqual({
      level: "ERROR",
      kind: "timeout",
      message: "canceling statement due to statement timeout",
    });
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
      { asked: "table:time_entries", status: 500, count: 2 },
      { asked: "rpc:payroll_rows", status: 503, count: 1 },
    ]);
    expect(askedOf("/storage/v1/object/x")).toBe("storage");
    expect(askedOf("/auth/v1/token")).toBe("auth:token");
    const report = reportOf(
      countsOf(`x ERROR:  canceling statement due to statement timeout`),
      answers,
    );
    expect(report).toContain("statements past their timeout: 1");
    expect(report).toContain(
      "Supabase answers of 500 or more on the counter: 3",
    );
    expect(report).toContain("2 × table:time_entries (500)");
    expect(report).not.toContain(SECRET);
    const he = hebrewOf(countsOf(""), answers);
    expect(he).toMatch(/[א-ת]/);
    expect(he).toContain("Supabase ענה 500 ומעלה 3 פעמים");
    expect(hebrewOf(countsOf(null), [])).toContain("לא נקרא");
  });
});
