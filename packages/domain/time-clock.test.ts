import { describe, expect, it } from "vitest";
import {
  addMonths,
  attendanceOf,
  atWorkNow,
  breakMinutes,
  type CancelledEntry,
  canConfirm,
  clockFailureOf,
  clockStatus,
  confirmableCount,
  confirmRowOf,
  ENTRY_PROOFS,
  type EntryProof,
  editsClock,
  entryDate,
  entryMinutes,
  entryOverdue,
  entryToConfirm,
  formatElapsed,
  formatHours,
  monthMinutes,
  monthOf,
  monthRange,
  monthRecords,
  openEntryOf,
  parseBreakTimes,
  parseEntryTimes,
  parseReason,
  punchFailureOf,
  REASON_MAX,
  roundMinutes,
  type TimeEntry,
  teamMonth,
  timeEntry,
  undoableEntry,
  type WaitingGroup,
  waitingGroupOf,
  weekSummary,
  weekTotals,
} from "./time-clock";

const TZ = "Asia/Jerusalem";
const GONE = "68000000-0000-4000-a000-000000000020";

const entry = (userId: string, clockIn: string, clockOut: string | null) => ({
  userId,
  clockIn,
  clockOut,
});

describe("timeEntry", () => {
  const row = {
    id: "68000000-0000-4000-a000-000000000001",
    userId: "u1",
    clockIn: "2026-11-10T06:00:00+00:00",
    clockOut: "2026-11-10T14:00:00+00:00",
    source: "punch",
  };

  it("accepts an entry as the database returns it", () => {
    expect(timeEntry.safeParse(row).success).toBe(true);
    expect(timeEntry.safeParse({ ...row, clockOut: null }).success).toBe(true);
  });

  it("refuses an end before the start", () => {
    expect(
      timeEntry.safeParse({ ...row, clockOut: "2026-11-10T05:00:00+00:00" })
        .success,
    ).toBe(false);
  });

  it("reads how each time was made, and rows from before", () => {
    expect(
      timeEntry.parse({
        ...row,
        inProof: "typed",
        outProof: "none",
        confirmedAt: "2026-11-10T15:00:00+00:00",
      }),
    ).toMatchObject({
      inProof: "typed",
      outProof: "none",
      confirmedAt: "2026-11-10T15:00:00+00:00",
    });
    expect(timeEntry.parse(row)).toMatchObject({
      inProof: null,
      outProof: null,
      confirmedAt: null,
    });
    expect(timeEntry.safeParse({ ...row, inProof: "guessed" }).success).toBe(
      false,
    );
  });
});

describe("confirming what was made without a code", () => {
  const IN = "2026-11-10T06:00:00Z";
  const OUT = "2026-11-10T14:00:00Z";
  const made = (
    inProof: EntryProof | null,
    outProof: EntryProof | null,
    confirmedAt: string | null = null,
    clockOut: string | null = OUT,
  ) => ({ inProof, outProof, confirmedAt, clockOut });

  it("knows what still needs confirming", () => {
    const table: [ReturnType<typeof made>, unknown][] = [
      // An arrival without a code, until it is confirmed.
      [
        made("none", "typed"),
        { arrival: true, departure: false, ownerOnly: false },
      ],
      [made("none", "typed", "2026-11-10T07:00:00Z"), null],
      // A departure made after the confirmation needs its own.
      [
        made("none", "none", "2026-11-10T07:00:00Z"),
        { arrival: false, departure: true, ownerOnly: false },
      ],
      [made("none", "none", "2026-11-10T15:00:00Z"), null],
      [
        made("scan", "none"),
        { arrival: false, departure: true, ownerOnly: false },
      ],
      [
        made("none", null, null, null),
        { arrival: true, departure: false, ownerOnly: false },
      ],
      // A time someone set for themselves is an owner's to confirm.
      [
        made("self", "self"),
        { arrival: true, departure: true, ownerOnly: true },
      ],
      [
        made("none", "self", "2026-11-10T07:00:00Z"),
        { arrival: false, departure: true, ownerOnly: true },
      ],
      // Nothing waits otherwise.
      [made("owner", "owner"), null],
      [made("off", "off"), null],
      [made("scan", "typed"), null],
      [made("manager", "manager"), null],
      [made(null, null), null],
    ];
    for (const [entry, expected] of table) {
      expect(entryToConfirm(entry), JSON.stringify(entry)).toEqual(expected);
    }
  });

  it("lets whoever edits the clock approve others' entries, and only an owner one set for oneself", () => {
    const plain = { arrival: true, departure: false, ownerOnly: false };
    const self = { arrival: true, departure: false, ownerOnly: true };
    // As the database answers: managers hold clock.edit by default, owners
    // hold everything, workers don't (the roles plan's R4).
    const manager = {
      userId: "m",
      role: "manager" as const,
      perms: ["clock.edit"],
    };
    const owner = { userId: "o", role: "owner" as const, perms: [] };
    const worker = { userId: "w", role: "worker" as const, perms: [] };
    expect(canConfirm(plain, "noa", manager)).toBe(true);
    expect(canConfirm(plain, "m", manager)).toBe(false);
    expect(canConfirm(self, "m", manager)).toBe(false);
    expect(canConfirm(self, "other-manager", manager)).toBe(false);
    expect(canConfirm(self, "m", owner)).toBe(true);
    expect(canConfirm(plain, "o", owner)).toBe(true);
    expect(canConfirm(plain, "noa", worker)).toBe(false);
    // A worker raised to edit the clock approves a colleague's, never their
    // own or one set for oneself; a manager lowered approves none.
    const raised = { ...worker, perms: ["clock.edit"] };
    const lowered = { ...manager, perms: [] };
    expect(canConfirm(plain, "noa", raised)).toBe(true);
    expect(canConfirm(plain, "w", raised)).toBe(false);
    expect(canConfirm(self, "noa", raised)).toBe(false);
    expect(canConfirm(plain, "noa", lowered)).toBe(false);
  });

  it("edits the clock by clock.edit as the database answers it, owners always", () => {
    expect(editsClock({ role: "owner", perms: [] })).toBe(true);
    expect(editsClock({ role: "manager", perms: ["clock.edit"] })).toBe(true);
    expect(editsClock({ role: "manager", perms: ["clock.payroll"] })).toBe(
      false,
    );
    expect(editsClock({ role: "worker", perms: ["clock.edit"] })).toBe(true);
    expect(editsClock({ role: "worker", perms: [] })).toBe(false);
    // Pay is a switch of its own: it reads hours, it doesn't edit them.
    expect(editsClock({ role: "accountant", perms: ["clock.payroll"] })).toBe(
      false,
    );
  });

  it("says what an approval row waits for, and which time it names", () => {
    const waits = (
      arrival: boolean,
      departure: boolean,
      ownerOnly = false,
    ) => ({
      arrival,
      departure,
      ownerOnly,
    });
    const closed = { in: "09:14", out: "17:02" };
    const open = { in: "09:14", out: null };
    const table: [
      { in: string; out: string | null },
      ReturnType<typeof waits>,
      ReturnType<typeof confirmRowOf>,
    ][] = [
      [closed, waits(true, false), { what: "in", time: "09:14" }],
      [open, waits(true, false), { what: "in", time: "09:14" }],
      [closed, waits(false, true), { what: "out", time: "17:02" }],
      // No departure to name: the row keeps the arrival.
      [open, waits(false, true), { what: "out", time: "09:14" }],
      [closed, waits(true, true), { what: "both", time: "09:14–17:02" }],
      [open, waits(true, true), { what: "both", time: "09:14" }],
      // A time set for oneself is named by its arrival, whatever waits.
      [closed, waits(true, true, true), { what: "self", time: "09:14" }],
      [closed, waits(false, true, true), { what: "self", time: "09:14" }],
    ];
    for (const [times, toConfirm, expected] of table) {
      expect(
        confirmRowOf(times, toConfirm),
        JSON.stringify({ times, toConfirm }),
      ).toEqual(expected);
    }
  });

  it("names the weakest way an entry was made", () => {
    expect(attendanceOf(made("scan", "scan"))).toEqual({
      how: "scan",
      pending: false,
    });
    expect(attendanceOf(made("scan", "typed"))).toEqual({
      how: "typed",
      pending: false,
    });
    expect(attendanceOf(made("typed", "none"))).toEqual({
      how: "none",
      pending: true,
    });
    expect(attendanceOf(made("none", "scan", "2026-11-10T07:00:00Z"))).toEqual({
      how: "none",
      pending: false,
    });
    expect(attendanceOf(made("none", "self"))).toEqual({
      how: "self",
      pending: true,
    });
    expect(attendanceOf(made("owner", "manager"))).toEqual(
      attendanceOf(made(null, null)),
    );
    expect(attendanceOf(made("off", null, null, null))).toBeNull();
  });

  it("monthRecords carries the attendance", () => {
    const [record] = monthRecords(
      [
        {
          id: "68000000-0000-4000-a000-000000000001",
          userId: "u1",
          clockIn: IN,
          source: "punch",
          breaks: [],
          note: null,
          editedBy: null,
          editedAt: null,
          createdAt: null,
          restoredAt: null,
          ...made("none", "typed"),
        },
      ],
      "2026-11",
      TZ,
      new Date("2026-11-20T12:00:00Z"),
    );
    expect(record?.attendance).toEqual({ how: "none", pending: true });
  });
});

describe("what a punch can answer", () => {
  it("says what a punch can answer", () => {
    expect(punchFailureOf("code", "plain")).toBe("codeNeeded");
    expect(punchFailureOf("code", "typed")).toBe("code");
    expect(punchFailureOf("code", "scan")).toBe("code");
    expect(punchFailureOf("codeLocked", "typed")).toBe("codeLocked");
    expect(punchFailureOf("ownCode", "typed")).toBe("ownCode");
    expect(punchFailureOf("alreadyOnBreak", null)).toBe("alreadyOnBreak");
    for (const refusal of [
      "ownHours",
      "ownerOnly",
      "nothingToConfirm",
      "reasonNeeded",
      "notCancelled",
      "breaksAfterDay",
      "notOnStaff",
      "breakOutside",
      "breakTimes",
      "breakOverlap",
      "breakOpen",
      "breakGone",
      "notRemoved",
    ] as const) {
      expect(punchFailureOf(refusal, "typed")).toBe("failed");
    }
  });

  it("reads taking back a clock-out of a shift cancelled meanwhile as not clocked in", () => {
    // undo_clock_out refuses it (20261117000200_cancelled_shifts.sql), as it
    // read before a cancel had words; the screen, read again, shows why.
    expect(punchFailureOf("cancelled", null)).toBe("notIn");
  });
});

describe("entryMinutes", () => {
  it("counts a closed entry", () => {
    const e = entry("u1", "2026-11-10T06:00:00Z", "2026-11-10T14:30:00Z");
    expect(entryMinutes(e, new Date("2026-12-01T00:00:00Z"))).toBe(510);
  });

  it("counts an open entry until now, in whole minutes", () => {
    const e = entry("u1", "2026-11-10T06:00:00Z", null);
    expect(entryMinutes(e, new Date("2026-11-10T07:15:59Z"))).toBe(75);
  });

  it("never goes below zero", () => {
    const e = entry("u1", "2026-11-10T06:00:00Z", null);
    expect(entryMinutes(e, new Date("2026-11-10T05:00:00Z"))).toBe(0);
  });
});

describe("entryDate", () => {
  it("is the clock-in's date in the business's time zone", () => {
    // 23:30 UTC on 10.11 is 01:30 on 11.11 in Israel (winter, +2).
    expect(entryDate({ clockIn: "2026-11-10T23:30:00Z" }, TZ)).toBe(
      "2026-11-11",
    );
    expect(entryDate({ clockIn: "2026-11-10T21:59:00Z" }, TZ)).toBe(
      "2026-11-10",
    );
  });
});

describe("weekSummary", () => {
  const now = new Date("2026-11-20T00:00:00Z");

  it("adds up a week, with a day per date", () => {
    const week = weekSummary(
      [
        entry("u1", "2026-11-08T05:00:00Z", "2026-11-08T13:00:00Z"),
        entry("u1", "2026-11-10T05:00:00Z", "2026-11-10T09:30:00Z"),
      ],
      "2026-11-08",
      TZ,
      now,
    );
    expect(week.total).toBe(480 + 270);
    expect(week.days.map((d) => d.date)).toEqual([
      "2026-11-08",
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
    ]);
    expect(week.days[0]?.minutes).toBe(480);
    expect(week.days[2]?.minutes).toBe(270);
  });

  it("counts an evening past midnight on the evening's day", () => {
    // Saturday 14.11, 20:00 to 02:00 on Sunday (Israel time).
    const evening = entry("u1", "2026-11-14T18:00:00Z", "2026-11-15T00:00:00Z");
    const week = weekSummary([evening], "2026-11-08", TZ, now);
    expect(week.days[6]?.minutes).toBe(360);
    expect(week.total).toBe(360);
    expect(weekSummary([evening], "2026-11-15", TZ, now).total).toBe(0);
  });

  it("leaves out entries of other weeks, in the business's time zone", () => {
    // 21:30 UTC on Saturday 7.11 is 23:30 in Israel: the week before.
    const before = entry("u1", "2026-11-07T21:30:00Z", "2026-11-07T21:50:00Z");
    // 22:30 UTC on Saturday 7.11 is 00:30 on Sunday 8.11 in Israel.
    const inWeek = entry("u1", "2026-11-07T22:30:00Z", "2026-11-07T23:00:00Z");
    expect(weekSummary([before, inWeek], "2026-11-08", TZ, now).total).toBe(30);
  });

  it("counts an open entry until now", () => {
    const open = entry("u1", "2026-11-10T06:00:00Z", null);
    expect(
      weekSummary([open], "2026-11-08", TZ, new Date("2026-11-10T08:00:00Z"))
        .total,
    ).toBe(120);
  });

  it("keeps the summer clock change: 27.3.2026 is still one day", () => {
    // Clocks go forward in Israel on Friday 27.3.2026 at 02:00.
    const night = entry("u1", "2026-03-26T22:30:00Z", "2026-03-27T03:00:00Z");
    const week = weekSummary([night], "2026-03-22", TZ, now);
    expect(week.days[5]).toEqual({ date: "2026-03-27", minutes: 270 });
  });
});

describe("weekTotals", () => {
  it("gives each person their week", () => {
    const totals = weekTotals(
      [
        entry("u1", "2026-11-08T05:00:00Z", "2026-11-08T13:00:00Z"),
        entry("u2", "2026-11-09T05:00:00Z", "2026-11-09T06:00:00Z"),
        entry("u1", "2026-11-09T05:00:00Z", "2026-11-09T06:00:00Z"),
        entry("u2", "2026-11-01T05:00:00Z", "2026-11-01T06:00:00Z"),
      ],
      "2026-11-08",
      TZ,
      new Date("2026-11-20T00:00:00Z"),
    );
    expect(Object.fromEntries(totals)).toEqual({ u1: 540, u2: 60 });
  });
});

describe("atWorkNow", () => {
  const now = new Date("2026-11-10T10:00:00Z");

  it("lists open entries that started, longest there first", () => {
    expect(
      atWorkNow(
        [
          entry("late", "2026-11-10T09:00:00Z", null),
          entry("left", "2026-11-10T05:00:00Z", "2026-11-10T09:00:00Z"),
          entry("early", "2026-11-10T06:00:00Z", null),
          entry("future", "2026-11-10T11:00:00Z", null),
        ],
        now,
      ),
    ).toEqual([
      {
        userId: "early",
        since: "2026-11-10T06:00:00Z",
        minutes: 240,
        onBreak: false,
      },
      {
        userId: "late",
        since: "2026-11-10T09:00:00Z",
        minutes: 60,
        onBreak: false,
      },
    ]);
  });

  it("includes a night shift that started yesterday", () => {
    const night = entry("night", "2026-11-09T20:00:00Z", null);
    expect(atWorkNow([night], new Date("2026-11-10T01:00:00Z"))).toEqual([
      {
        userId: "night",
        since: "2026-11-09T20:00:00Z",
        minutes: 300,
        onBreak: false,
      },
    ]);
  });

  it("is empty when nobody is clocked in", () => {
    expect(atWorkNow([], now)).toEqual([]);
  });
});

describe("openEntryOf", () => {
  it("finds the person's open entry only", () => {
    const open = entry("u1", "2026-11-10T06:00:00Z", null);
    const entries = [
      entry("u1", "2026-11-09T06:00:00Z", "2026-11-09T07:00:00Z"),
      open,
    ];
    expect(openEntryOf(entries, "u1")).toBe(open);
    expect(openEntryOf(entries, "u2")).toBeNull();
  });
});

describe("roundMinutes", () => {
  it("rounds to the business's step", () => {
    expect(roundMinutes(487, 0)).toBe(487);
    expect(roundMinutes(487, 5)).toBe(485);
    expect(roundMinutes(488, 15)).toBe(495);
  });
});

describe("clockFailureOf", () => {
  it("maps the database's refusals", () => {
    expect(clockFailureOf("28000")).toBe("code");
    expect(clockFailureOf("23P01", "Already clocked in")).toBe("alreadyIn");
    expect(
      clockFailureOf(
        "23P01",
        "conflicting key value violates exclusion constraint",
      ),
    ).toBe("times");
    expect(clockFailureOf("55000", "Not clocked in")).toBe("notIn");
    expect(
      clockFailureOf(
        "55000",
        "Open for more than 24 hours; a manager corrects it",
      ),
    ).toBe("tooLong");
    expect(clockFailureOf("22023")).toBe("times");
    expect(clockFailureOf("42501")).toBe("noAccess");
    expect(clockFailureOf("P0002")).toBe("noAccess");
    expect(clockFailureOf(undefined)).toBe("failed");
  });

  it("tells a locked, own or wrong code apart, and the confirm refusals", () => {
    // The exact words of 20261108000300_sealed.sql and 20261108000200_qr_clock.sql.
    expect(clockFailureOf("28000", "Too many wrong codes; scan instead")).toBe(
      "codeLocked",
    );
    expect(
      clockFailureOf("28000", "A code you showed yourself does not count"),
    ).toBe("ownCode");
    expect(
      clockFailureOf("28000", "The punch code is missing or expired"),
    ).toBe("code");
    expect(
      clockFailureOf("42501", "This business shows codes on its stations only"),
    ).toBe("stationsOnly");
    expect(
      clockFailureOf("42501", "Someone else confirms your own hours"),
    ).toBe("ownHours");
    expect(
      clockFailureOf(
        "42501",
        "Only an owner confirms hours someone set for themselves",
      ),
    ).toBe("ownerOnly");
    expect(
      clockFailureOf(
        "55000",
        "Only an entry made without a code needs confirming",
      ),
    ).toBe("nothingToConfirm");
    expect(clockFailureOf("42501", "Managers and owners only")).toBe(
      "noAccess",
    );
    expect(
      clockFailureOf("42501", "The time clock is off for this business"),
    ).toBe("noAccess");
  });
});

describe("breaks", () => {
  const shift = {
    clockIn: "2026-11-10T06:00:00Z",
    clockOut: "2026-11-10T14:00:00Z",
  };
  const pause = (unpaid: boolean, endedAt: string | null) => ({
    startedAt: "2026-11-10T10:00:00Z",
    endedAt,
    unpaid,
  });
  const after = new Date("2026-11-10T15:00:00Z");

  it("takes an unpaid break off the hours", () => {
    const breaks = [pause(true, "2026-11-10T10:30:00Z")];
    expect(entryMinutes({ ...shift, breaks }, after)).toBe(450);
  });

  it("leaves a paid break in the hours", () => {
    const breaks = [pause(false, "2026-11-10T10:30:00Z")];
    expect(entryMinutes({ ...shift, breaks }, after)).toBe(480);
    expect(breakMinutes({ ...shift, breaks }, after)).toBe(30);
  });

  it("stops the hours during an open unpaid break", () => {
    const open = {
      clockIn: shift.clockIn,
      clockOut: null,
      breaks: [pause(true, null)],
    };
    const at = (time: string) => entryMinutes(open, new Date(time));
    expect(at("2026-11-10T10:05:00Z")).toBe(240);
    expect(at("2026-11-10T10:55:00Z")).toBe(240);
  });

  it("carries through the week's sum", () => {
    const breaks = [pause(true, "2026-11-10T11:00:00Z")];
    const week = weekSummary([{ ...shift, breaks }], "2026-11-08", TZ, after);
    expect(week.total).toBe(420);
  });
});

describe("an entry left open", () => {
  const open = { clockIn: "2026-11-01T06:00:00Z", clockOut: null };
  const days = new Date("2026-11-06T10:00:00Z");

  it("stops counting at the most an entry can be", () => {
    expect(entryMinutes(open, days)).toBe(24 * 60);
    expect(monthMinutes([open], "2026-11", TZ, days)).toBe(24 * 60);
  });

  it("does not lose the hours to a break left open too", () => {
    const breaks = [
      { startedAt: "2026-11-01T14:00:00Z", endedAt: null, unpaid: true },
    ];
    expect(entryMinutes({ ...open, breaks }, days)).toBe(8 * 60);
    expect(breakMinutes({ ...open, breaks }, days)).toBe(16 * 60);
  });

  it("is overdue only past that time, and only while open", () => {
    expect(entryOverdue(open, new Date("2026-11-02T06:00:00Z"))).toBe(false);
    expect(entryOverdue(open, new Date("2026-11-02T06:01:00Z"))).toBe(true);
    expect(
      entryOverdue({ ...open, clockOut: "2026-11-01T14:00:00Z" }, days),
    ).toBe(false);
  });
});

describe("clockStatus", () => {
  const open = { breaks: [] as TimeEntry["breaks"] };

  it("tells away, working and on a break apart", () => {
    expect(clockStatus(null).state).toBe("off");
    expect(clockStatus(open).state).toBe("working");
    const pause = {
      id: "68000000-0000-4000-a000-000000000002",
      startedAt: "2026-11-10T10:00:00Z",
      endedAt: null,
      unpaid: true,
    };
    expect(clockStatus({ breaks: [pause] })).toMatchObject({
      state: "break",
      pause,
    });
    expect(
      clockStatus({
        breaks: [{ ...pause, endedAt: "2026-11-10T10:30:00Z" }],
      }).state,
    ).toBe("working");
  });
});

describe("months", () => {
  it("steps across a year", () => {
    expect(addMonths("2026-11", 1)).toBe("2026-12");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(monthOf("2026-11-06")).toBe("2026-11");
  });

  it("starts and ends in the business's time zone", () => {
    const { from, to } = monthRange("2026-11", TZ);
    expect(from.toISOString()).toBe("2026-10-31T22:00:00.000Z");
    expect(to.toISOString()).toBe("2026-11-30T22:00:00.000Z");
  });

  const now = new Date("2026-11-20T12:00:00Z");

  it("counts an entry in the month its day began in", () => {
    const entries = [
      // Starts 23:00 on 31 October in Israel and ends in November.
      { clockIn: "2026-10-31T21:00:00Z", clockOut: "2026-10-31T23:00:00Z" },
      { clockIn: "2026-11-10T06:00:00Z", clockOut: "2026-11-10T10:00:00Z" },
    ];
    expect(monthMinutes(entries, "2026-10", TZ, now)).toBe(120);
    expect(monthMinutes(entries, "2026-11", TZ, now)).toBe(240);
  });

  it("rounds each entry by the business's step", () => {
    const entries = [
      { clockIn: "2026-11-10T06:00:00Z", clockOut: "2026-11-10T10:07:00Z" },
      { clockIn: "2026-11-11T06:00:00Z", clockOut: "2026-11-11T10:07:00Z" },
    ];
    expect(monthMinutes(entries, "2026-11", TZ, now, 5)).toBe(490);
  });

  it("lists a month for the history, newest first", () => {
    const row = (
      id: string,
      clockIn: string,
      clockOut: string | null,
      source: "punch" | "manager" = "punch",
    ): TimeEntry => ({
      id: `68000000-0000-4000-a000-00000000000${id}`,
      userId: "u1",
      clockIn,
      clockOut,
      source,
      breaks: [],
      inProof: null,
      outProof: null,
      confirmedAt: null,
      note: null,
      editedBy: null,
      editedAt: null,
      createdAt: null,
      restoredAt: null,
    });
    const records = monthRecords(
      [
        row("1", "2026-11-10T06:00:00Z", "2026-11-10T14:00:00Z", "manager"),
        row("2", "2026-11-20T06:00:00Z", null),
        row("3", "2026-10-20T06:00:00Z", "2026-10-20T14:00:00Z"),
      ],
      "2026-11",
      TZ,
      now,
    );
    expect(records.map((r) => r.date)).toEqual(["2026-11-20", "2026-11-10"]);
    expect(records[0]).toMatchObject({ in: "08:00", out: null, minutes: 360 });
    expect(records[1]).toMatchObject({
      out: "16:00",
      minutes: 480,
      byManager: true,
    });
  });

  it("says who corrected a shift and why", () => {
    const corrected = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000001",
      userId: "u1",
      clockIn: "2026-11-10T06:00:00Z",
      clockOut: "2026-11-10T14:00:00Z",
      source: "punch",
      note: "Forgot to clock out",
      editedBy: "m1",
      editedAt: "2026-11-11T08:00:00+00:00",
    });
    const untouched = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000002",
      userId: "u1",
      clockIn: "2026-11-12T06:00:00Z",
      clockOut: "2026-11-12T14:00:00Z",
      source: "punch",
    });
    // A change from before reasons, by someone the reader can't see.
    const older = timeEntry.parse({
      ...untouched,
      id: "68000000-0000-4000-a000-000000000003",
      clockIn: "2026-11-13T06:00:00Z",
      clockOut: "2026-11-13T14:00:00Z",
      editedBy: "gone",
      editedAt: "2026-11-14T08:00:00+00:00",
    });
    const names = new Map([["m1", "Shiran"]]);
    const records = monthRecords(
      [corrected, untouched, older],
      "2026-11",
      TZ,
      now,
      0,
      (userId) => names.get(userId) ?? null,
    );
    expect(records.map((r) => r.correction)).toEqual([
      { kind: "corrected", by: null, note: null },
      null,
      { kind: "corrected", by: "Shiran", note: "Forgot to clock out" },
    ]);
    // Without names, nobody is named.
    expect(
      monthRecords([corrected], "2026-11", TZ, now)[0]?.correction,
    ).toEqual({ kind: "corrected", by: null, note: "Forgot to clock out" });
  });

  it("tells a shift a manager added from one corrected since", () => {
    // add_time_entry writes the edit as it writes the entry.
    const added = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000001",
      userId: "u1",
      clockIn: "2026-11-10T06:00:00Z",
      clockOut: "2026-11-10T14:00:00Z",
      source: "manager",
      note: "Forgot to punch",
      editedBy: "m1",
      editedAt: "2026-11-11T08:00:00.123456+00:00",
      createdAt: "2026-11-11T08:00:00.123456+00:00",
    });
    // Corrected by someone else the day after: the line follows the fix.
    const correctedSince = timeEntry.parse({
      ...added,
      id: "68000000-0000-4000-a000-000000000002",
      clockIn: "2026-11-12T06:00:00Z",
      clockOut: "2026-11-12T13:00:00Z",
      note: "Left at three",
      editedBy: "m2",
      editedAt: "2026-11-12T09:30:00+00:00",
    });
    // A time passed in (as the tests do) may come before the write itself.
    const backdated = timeEntry.parse({
      ...added,
      id: "68000000-0000-4000-a000-000000000003",
      clockIn: "2026-11-13T06:00:00Z",
      clockOut: "2026-11-13T14:00:00Z",
      editedAt: "2026-11-10T08:00:00+00:00",
    });
    // Without the time it was written, it reads as the add.
    const unknown = timeEntry.parse({
      ...added,
      id: "68000000-0000-4000-a000-000000000004",
      clockIn: "2026-11-14T06:00:00Z",
      clockOut: "2026-11-14T14:00:00Z",
      editedAt: "2026-11-15T08:00:00+00:00",
      createdAt: null,
    });
    const names = new Map([
      ["m1", "Shiran"],
      ["m2", "Dana"],
    ]);
    const records = monthRecords(
      [added, correctedSince, backdated, unknown],
      "2026-11",
      TZ,
      now,
      0,
      (userId) => names.get(userId) ?? null,
    );
    expect(records.map((r) => [r.byManager, r.correction])).toEqual([
      [true, { kind: "added", by: "Shiran", note: "Forgot to punch" }],
      [true, { kind: "added", by: "Shiran", note: "Forgot to punch" }],
      [true, { kind: "corrected", by: "Dana", note: "Left at three" }],
      [true, { kind: "added", by: "Shiran", note: "Forgot to punch" }],
    ]);
  });

  it("lists cancelled shifts among the live ones, counting for nothing", () => {
    const live = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000001",
      userId: "u1",
      clockIn: "2026-11-10T06:00:00Z",
      clockOut: "2026-11-10T14:00:00Z",
      source: "punch",
    });
    const cancelled = (
      id: string,
      clockIn: string,
      clockOut: string,
      more: Partial<CancelledEntry> = {},
    ): CancelledEntry => ({
      entry: timeEntry.parse({
        id: `68000000-0000-4000-a000-00000000001${id}`,
        userId: "u1",
        clockIn,
        clockOut,
        source: "punch",
        // An earlier correction stays the entry's own.
        note: "Forgot to clock out",
        editedBy: "m2",
        editedAt: "2026-11-11T08:00:00Z",
        breaks: [
          {
            id: "68000000-0000-4000-a000-000000000099",
            startedAt: clockIn,
            endedAt: new Date(Date.parse(clockIn) + 3_600_000).toISOString(),
            unpaid: true,
          },
        ],
      }),
      cancelledAt: "2026-11-12T16:30:00Z",
      cancelledBy: "m1",
      reason: "Recorded by mistake",
      wasOpen: false,
      ...more,
    });
    const names = new Map([
      ["m1", "Shiran"],
      ["m2", "Dana"],
    ]);
    const records = monthRecords(
      [live],
      "2026-11",
      TZ,
      now,
      0,
      (userId) => names.get(userId) ?? null,
      [
        cancelled("1", "2026-11-12T06:00:00Z", "2026-11-12T14:00:00Z"),
        // Open when it was cancelled, the cancel two days on: no end of its own.
        cancelled("2", "2026-11-08T06:00:00Z", "2026-11-09T06:00:00Z", {
          wasOpen: true,
          cancelledAt: "2026-11-10T07:15:00Z",
          cancelledBy: null,
        }),
        // Another month's, by its day there.
        cancelled("3", "2026-10-31T20:30:00Z", "2026-10-31T21:30:00Z"),
      ],
    );
    expect(records.map((r) => r.date)).toEqual([
      "2026-11-12",
      "2026-11-10",
      "2026-11-08",
    ]);
    expect(records[0]).toEqual({
      id: "68000000-0000-4000-a000-000000000011",
      date: "2026-11-12",
      in: "08:00",
      out: "16:00",
      minutes: 0,
      breakMinutes: 0,
      byManager: false,
      overdue: false,
      attendance: null,
      correction: null,
      cancelled: {
        by: "Shiran",
        date: "2026-11-12",
        time: "18:30",
        note: "Recorded by mistake",
      },
      // Its break counts for nothing either, and isn't offered to fix.
      breaks: [],
    });
    expect(records[1]).toMatchObject({ minutes: 480, cancelled: null });
    expect(records[2]).toMatchObject({
      in: "08:00",
      out: null,
      overdue: false,
      cancelled: { by: null, date: "2026-11-10", time: "09:15" },
    });
    // The month's total stays the live shifts'.
    expect(monthMinutes([live], "2026-11", TZ, now)).toBe(480);
  });

  it("puts a live shift first beside the cancelled one it replaced", () => {
    const live = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000002",
      userId: "u1",
      clockIn: "2026-11-12T06:00:00Z",
      clockOut: "2026-11-12T12:00:00Z",
      source: "manager",
    });
    const records = monthRecords([live], "2026-11", TZ, now, 0, () => null, [
      {
        entry: timeEntry.parse({ ...live, id: GONE, source: "punch" }),
        cancelledAt: "2026-11-12T15:00:00Z",
        cancelledBy: null,
        reason: "Wrong day",
        wasOpen: false,
      },
    ]);
    expect(records.map((r) => r.id)).toEqual([live.id, GONE]);
  });

  it("lists a shift's breaks, earliest first, with their times and minutes", () => {
    const pause = (
      id: string,
      startedAt: string,
      endedAt: string | null,
      unpaid: boolean,
    ) => ({
      id: `68000000-0000-4000-a000-00000000009${id}`,
      startedAt,
      endedAt,
      unpaid,
    });
    const shift = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000001",
      userId: "u1",
      clockIn: "2026-11-10T14:00:00Z",
      clockOut: "2026-11-10T23:30:00Z",
      source: "punch",
      breaks: [
        // Past midnight by the business's clock.
        pause("2", "2026-11-10T22:10:00Z", "2026-11-10T22:25:00Z", false),
        pause("1", "2026-11-10T17:00:00Z", "2026-11-10T17:30:00Z", true),
      ],
    });
    // Still running: up to now.
    const open = timeEntry.parse({
      id: "68000000-0000-4000-a000-000000000002",
      userId: "u1",
      clockIn: "2026-11-20T06:00:00Z",
      clockOut: null,
      source: "punch",
      breaks: [pause("3", "2026-11-20T11:48:30Z", null, true)],
    });
    const [today, evening] = monthRecords([shift, open], "2026-11", TZ, now);
    expect(evening?.breaks).toEqual([
      {
        id: "68000000-0000-4000-a000-000000000091",
        start: "19:00",
        end: "19:30",
        minutes: 30,
        unpaid: true,
      },
      {
        id: "68000000-0000-4000-a000-000000000092",
        start: "00:10",
        end: "00:25",
        minutes: 15,
        unpaid: false,
      },
    ]);
    expect(evening?.breakMinutes).toBe(45);
    expect(today?.breaks).toEqual([
      {
        id: "68000000-0000-4000-a000-000000000093",
        start: "13:48",
        end: null,
        minutes: 11,
        unpaid: true,
      },
    ]);
  });
});

describe("the manager's view", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  const row = (
    id: string,
    userId: string,
    clockIn: string,
    clockOut: string | null,
    breaks: TimeEntry["breaks"] = [],
  ): TimeEntry => ({
    id: `68000000-0000-4000-a000-00000000000${id}`,
    userId,
    clockIn,
    clockOut,
    source: "punch",
    breaks,
    inProof: null,
    outProof: null,
    confirmedAt: null,
    note: null,
    editedBy: null,
    editedAt: null,
    createdAt: null,
    restoredAt: null,
  });
  const pause = {
    id: "68000000-0000-4000-a000-000000000009",
    startedAt: "2026-11-20T11:00:00Z",
    endedAt: null,
    unpaid: true,
  };

  it("tells who is on a break", () => {
    expect(
      atWorkNow([row("1", "u1", "2026-11-20T08:00:00Z", null, [pause])], now),
    ).toMatchObject([{ userId: "u1", onBreak: true }]);
  });

  it("adds up each person's month, leaving out other months", () => {
    const month = teamMonth(
      [
        row("1", "u1", "2026-11-10T06:00:00Z", "2026-11-10T08:00:00Z"),
        row("2", "u1", "2026-11-11T06:00:00Z", "2026-11-11T07:00:00Z"),
        row("3", "u2", "2026-11-12T06:00:00Z", "2026-11-12T06:30:00Z"),
        row("4", "u3", "2026-10-12T06:00:00Z", "2026-10-12T06:30:00Z"),
      ],
      "2026-11",
      TZ,
      now,
    );
    expect(Object.fromEntries(month)).toEqual({
      u1: { minutes: 180, shifts: 2, breakMinutes: 0 },
      u2: { minutes: 30, shifts: 1, breakMinutes: 0 },
    });
  });

  it("flags an entry left open too long in the history", () => {
    const [record] = monthRecords(
      [row("1", "u1", "2026-11-18T06:00:00Z", null)],
      "2026-11",
      TZ,
      now,
    );
    expect(record).toMatchObject({ overdue: true, minutes: 24 * 60 });
  });
});

describe("parseEntryTimes", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  const parse = (
    date: string,
    start: string,
    out: string,
    endRequired = true,
  ) => parseEntryTimes({ date, in: start, out }, TZ, now, { endRequired });

  it("reads the times in the business's time zone", () => {
    expect(parse("2026-11-10", "08:00", "16:00")).toEqual({
      ok: true,
      clockIn: "2026-11-10T06:00:00.000Z",
      clockOut: "2026-11-10T14:00:00.000Z",
    });
  });

  it("puts an end before the start on the next day", () => {
    expect(parse("2026-11-10", "20:00", "02:00")).toMatchObject({
      clockOut: "2026-11-11T00:00:00.000Z",
    });
  });

  it("asks for an end only where one is needed", () => {
    expect(parse("2026-11-10", "08:00", "")).toEqual({
      ok: false,
      problem: "needsEnd",
    });
    expect(parse("2026-11-20", "08:00", "", false)).toMatchObject({
      ok: true,
      clockOut: null,
    });
  });

  it("refuses an end equal to the start, rather than 24 hours", () => {
    expect(parse("2026-11-10", "08:00", "08:00")).toEqual({
      ok: false,
      problem: "sameTime",
    });
  });

  it("refuses times that have not happened yet", () => {
    expect(parse("2026-11-20", "16:00", "18:00")).toEqual({
      ok: false,
      problem: "future",
    });
    expect(parse("2026-11-20", "08:00", "18:00")).toEqual({
      ok: false,
      problem: "future",
    });
  });

  it("refuses what is not a date and times", () => {
    expect(parse("not-a-date", "08:00", "16:00")).toEqual({
      ok: false,
      problem: "invalid",
    });
    expect(parse("2026-11-10", "25:00", "16:00")).toEqual({
      ok: false,
      problem: "invalid",
    });
    expect(parseEntryTimes(null, TZ, now, { endRequired: true })).toEqual({
      ok: false,
      problem: "invalid",
    });
  });
});

describe("parseBreakTimes", () => {
  const now = new Date("2026-11-20T12:00:00Z");
  // 16:00 to 23:30 by the business's clock.
  const evening = {
    clockIn: "2026-11-10T14:00:00Z",
    clockOut: "2026-11-10T21:30:00Z",
  };
  // 22:00 to 06:00 the morning after.
  const night = {
    clockIn: "2026-11-10T20:00:00Z",
    clockOut: "2026-11-11T04:00:00Z",
  };
  const parse = (
    entry: { clockIn: string; clockOut: string | null },
    start: string,
    end: string,
    at = now,
  ) => parseBreakTimes(entry, { start, end }, TZ, at);

  it("reads the times on the shift's day, in the business's time zone", () => {
    expect(parse(evening, "19:00", "19:30")).toEqual({
      ok: true,
      start: "2026-11-10T17:00:00.000Z",
      end: "2026-11-10T17:30:00.000Z",
    });
  });

  it("needs no date for a break past midnight", () => {
    // Across midnight, and wholly after it, in a night shift.
    expect(parse(night, "23:50", "00:20")).toEqual({
      ok: true,
      start: "2026-11-10T21:50:00.000Z",
      end: "2026-11-10T22:20:00.000Z",
    });
    expect(parse(night, "02:00", "02:30")).toEqual({
      ok: true,
      start: "2026-11-11T00:00:00.000Z",
      end: "2026-11-11T00:30:00.000Z",
    });
  });

  it("starts a break from the clock-in's own minute with the clock-in", () => {
    const late = { ...evening, clockIn: "2026-11-10T14:00:27.500Z" };
    expect(parse(late, "16:00", "16:15")).toEqual({
      ok: true,
      start: "2026-11-10T14:00:27.500Z",
      end: "2026-11-10T14:15:00.000Z",
    });
    // And may end at the clock-out's.
    expect(parse(evening, "23:00", "23:30")).toMatchObject({ ok: true });
  });

  it("keeps a punched clock-in to the microsecond, as the database has it", () => {
    // A Date holds milliseconds: a start cut to them is before the clock-in.
    const punched = {
      ...evening,
      clockIn: "2026-11-10T14:00:27.512345+00:00",
    };
    expect(parse(punched, "16:00", "16:15")).toEqual({
      ok: true,
      start: "2026-11-10T14:00:27.512345+00:00",
      end: "2026-11-10T14:15:00.000Z",
    });
  });

  it("takes the first of the hour the clocks repeat when they go back", () => {
    // Saturday 24 October 2026, 22:00, to Sunday 06:00: at 02:00 the clocks
    // go back to 01:00, so 01:00 to 02:00 comes twice.
    const change = {
      clockIn: "2026-10-24T19:00:00Z",
      clockOut: "2026-10-25T04:00:00Z",
    };
    expect(parse(change, "01:30", "01:45")).toEqual({
      ok: true,
      start: "2026-10-24T22:30:00.000Z",
      end: "2026-10-24T22:45:00.000Z",
    });
    // Across the change: 01:50 the first time to 01:10 the second.
    expect(parse(change, "01:50", "01:10")).toEqual({
      ok: true,
      start: "2026-10-24T22:50:00.000Z",
      end: "2026-10-24T23:10:00.000Z",
    });
    // A clock-in in the first of the two hours: a start in it is that hour.
    const inside = { ...change, clockIn: "2026-10-24T22:10:00Z" };
    expect(parse(inside, "01:30", "01:40")).toEqual({
      ok: true,
      start: "2026-10-24T22:30:00.000Z",
      end: "2026-10-24T22:40:00.000Z",
    });
  });

  it("keeps a changed break's time left as it shows, as stored", () => {
    // A break in the second 01:30 to 01:45 of the night the clocks go back.
    const second = {
      id: "b1",
      startedAt: "2026-10-24T23:30:05.111111Z",
      endedAt: "2026-10-24T23:45:10.222222Z",
      unpaid: true,
    };
    const change = {
      clockIn: "2026-10-24T19:00:00.123456Z",
      clockOut: "2026-10-25T04:00:00.654321Z",
      breaks: [second],
    };
    const keep = (start: string, end: string) =>
      parseBreakTimes(change, { start, end }, TZ, now, "b1");
    // Saved as it is: nothing moves.
    expect(keep("01:30", "01:45")).toEqual({
      ok: true,
      start: second.startedAt,
      end: second.endedAt,
    });
    // Only its end changed: the start stays in the second hour, and so does
    // an end in it; 02:10 comes once, 40 minutes after.
    expect(keep("01:30", "01:50")).toEqual({
      ok: true,
      start: second.startedAt,
      end: "2026-10-24T23:50:00.000Z",
    });
    expect(keep("01:30", "02:10")).toEqual({
      ok: true,
      start: second.startedAt,
      end: "2026-10-25T00:10:00.000Z",
    });
  });

  it("starts a break typed in the minute another ended where that one ended", () => {
    // Ended at 13:30:20 and pressed again at 13:30:27: both show 13:30.
    const first = {
      id: "a",
      startedAt: "2026-11-10T11:00:12.3Z",
      endedAt: "2026-11-10T11:30:20.456789Z",
      unpaid: false,
    };
    const next = {
      id: "b",
      startedAt: "2026-11-10T11:30:27.111111Z",
      endedAt: "2026-11-10T11:45:10Z",
      unpaid: false,
    };
    const day = {
      clockIn: "2026-11-10T08:00:00.5Z",
      clockOut: "2026-11-10T16:00:00.5Z",
    };
    // The second one changed at its end only: its start stays where it was.
    expect(
      parseBreakTimes(
        { ...day, breaks: [first, next] },
        { start: "13:30", end: "13:50" },
        TZ,
        now,
        "b",
      ),
    ).toEqual({
      ok: true,
      start: next.startedAt,
      end: "2026-11-10T11:50:00.000Z",
    });
    // A new one from 13:30: from the first one's end.
    expect(
      parseBreakTimes(
        { ...day, breaks: [first] },
        { start: "13:30", end: "13:40" },
        TZ,
        now,
      ),
    ).toEqual({
      ok: true,
      start: first.endedAt,
      end: "2026-11-10T11:40:00.000Z",
    });
    // Two ended in that minute (one pressed by mistake): after the later.
    const quick = {
      id: "q",
      startedAt: "2026-11-10T11:30:27.111111Z",
      endedAt: "2026-11-10T11:30:45Z",
      unpaid: false,
    };
    expect(
      parseBreakTimes(
        { ...day, breaks: [first, quick] },
        { start: "13:30", end: "13:40" },
        TZ,
        now,
      ),
    ).toMatchObject({ ok: true, start: quick.endedAt });
  });

  it("starts after a break that ended in the clock-in's own minute", () => {
    const pressed = {
      id: "a",
      startedAt: "2026-11-16T06:00:15.2Z",
      endedAt: "2026-11-16T06:00:30.3Z",
      unpaid: false,
    };
    expect(
      parseBreakTimes(
        {
          clockIn: "2026-11-16T06:00:10.123456Z",
          clockOut: "2026-11-16T14:00:00Z",
          breaks: [pressed],
        },
        { start: "08:00", end: "08:30" },
        TZ,
        now,
      ),
    ).toEqual({
      ok: true,
      start: pressed.endedAt,
      end: "2026-11-16T06:30:00.000Z",
    });
  });

  it("reads a changed start by the end it keeps, in the hour the clocks repeat", () => {
    // In the second 01:10 to 01:40, its start changed to 01:20: the second
    // 01:20, not an hour earlier.
    const second = {
      id: "b2",
      startedAt: "2026-10-24T23:10:00Z",
      endedAt: "2026-10-24T23:40:00Z",
      unpaid: true,
    };
    expect(
      parseBreakTimes(
        {
          clockIn: "2026-10-24T19:00:00Z",
          clockOut: "2026-10-25T04:00:00Z",
          breaks: [second],
        },
        { start: "01:20", end: "01:40" },
        TZ,
        now,
        "b2",
      ),
    ).toEqual({
      ok: true,
      start: "2026-10-24T23:20:00.000Z",
      end: second.endedAt,
    });
    // And one from the first 01:30 to 02:30, its start changed to 01:20: the
    // first 01:20, ten minutes earlier, not the second.
    const first = {
      id: "s",
      startedAt: "2026-10-24T22:30:00Z",
      endedAt: "2026-10-25T00:30:00Z",
      unpaid: true,
    };
    expect(
      parseBreakTimes(
        {
          clockIn: "2026-10-24T19:00:00Z",
          clockOut: "2026-10-25T04:00:00Z",
          breaks: [first],
        },
        { start: "01:20", end: "02:30" },
        TZ,
        now,
        "s",
      ),
    ).toEqual({
      ok: true,
      start: "2026-10-24T22:20:00.000Z",
      end: first.endedAt,
    });
  });

  it("refuses a break outside its shift", () => {
    // Before the clock-in, it can only be the next day, after the clock-out.
    expect(parse(evening, "15:00", "15:30")).toEqual({
      ok: false,
      problem: "breakOutside",
    });
    expect(parse(evening, "23:00", "23:45")).toEqual({
      ok: false,
      problem: "breakOutside",
    });
    expect(parse(night, "06:00", "06:30")).toEqual({
      ok: false,
      problem: "breakOutside",
    });
  });

  it("refuses a break that hasn't ended yet in a shift still open", () => {
    const open = { clockIn: "2026-11-20T06:00:00Z", clockOut: null };
    expect(parse(open, "13:00", "13:30")).toMatchObject({ ok: true });
    // 14:00 is now.
    expect(parse(open, "13:30", "14:30")).toEqual({
      ok: false,
      problem: "future",
    });
    expect(parse(open, "15:00", "15:30")).toEqual({
      ok: false,
      problem: "future",
    });
    // Before the clock-in: the next day, which is not a break of it.
    expect(parse(open, "07:00", "07:30")).toEqual({
      ok: false,
      problem: "breakOutside",
    });
  });

  it("refuses the same minute twice, and what is not a time", () => {
    expect(parse(evening, "19:00", "19:00")).toEqual({
      ok: false,
      problem: "breakSameTime",
    });
    for (const [start, end] of [
      ["", "19:30"],
      ["19:00", ""],
      ["7pm", "19:30"],
      ["24:00", "00:30"],
    ] as const) {
      expect(parse(evening, start, end), `${start}–${end}`).toEqual({
        ok: false,
        problem: "breakTimes",
      });
    }
    expect(parseBreakTimes(evening, null, TZ, now)).toEqual({
      ok: false,
      problem: "breakTimes",
    });
  });
});

describe("undoableEntry", () => {
  const row = (clockOut: string | null) => ({
    clockOut,
    source: "punch" as const,
  });
  const now = new Date("2026-11-10T14:01:00Z");

  it("is the last entry left within the time allowed", () => {
    const last = row("2026-11-10T14:00:00Z");
    expect(undoableEntry([row("2026-11-09T14:00:00Z"), last], now)).toBe(last);
  });

  it("is nothing once the time has passed", () => {
    expect(undoableEntry([row("2026-11-10T13:58:00Z")], now)).toBeNull();
    expect(undoableEntry([row(null)], now)).toBeNull();
  });

  it("leaves what a manager wrote alone", () => {
    expect(
      undoableEntry(
        [{ clockOut: "2026-11-10T14:00:00Z", source: "manager" as const }],
        now,
      ),
    ).toBeNull();
  });
});

describe("formats", () => {
  it("writes hours and minutes", () => {
    expect(formatHours(5)).toBe("0:05");
    expect(formatHours(86 * 60 + 5)).toBe("86:05");
    expect(formatHours(-3)).toBe("0:00");
  });

  it("writes a running time", () => {
    expect(formatElapsed((3 * 3600 + 42 * 60 + 7) * 1000)).toBe("3:42:07");
    expect(formatElapsed(-1)).toBe("0:00:00");
  });
});

describe("clockFailureOf, for breaks", () => {
  it("names the refusals", () => {
    expect(clockFailureOf("23P01", "Already on a break")).toBe(
      "alreadyOnBreak",
    );
    expect(clockFailureOf("55000", "Not on a break")).toBe("notOnBreak");
    expect(clockFailureOf("55000", "Too late to take it back")).toBe("tooLate");
    expect(clockFailureOf("22023", "An entry that ended needs an end")).toBe(
      "needsEnd",
    );
  });
});

describe("clockFailureOf, for cancelling and bringing back", () => {
  it("names each refusal of 20261117000200_cancelled_shifts.sql", () => {
    expect(clockFailureOf("P0002", "Unknown entry")).toBe("noAccess");
    expect(clockFailureOf("42501", "Managers and owners only")).toBe(
      "noAccess",
    );
    expect(
      clockFailureOf(
        "42501",
        "Only an owner cancels or changes your own hours",
      ),
    ).toBe("ownHours");
    expect(clockFailureOf("55000", "The shift is cancelled")).toBe("cancelled");
    expect(clockFailureOf("55000", "The shift is not cancelled")).toBe(
      "notCancelled",
    );
    expect(clockFailureOf("22023", "A cancel needs its reason")).toBe(
      "reasonNeeded",
    );
    expect(
      clockFailureOf(
        "55000",
        "The shift has breaks after its first day",
        "breaks_after_day",
      ),
    ).toBe("breaksAfterDay");
    expect(
      clockFailureOf(
        "55000",
        "The person is no longer on the staff",
        "not_on_staff",
      ),
    ).toBe("notOnStaff");
    // Bringing one back over a live shift of the same person.
    expect(
      clockFailureOf(
        "23P01",
        'conflicting key value violates exclusion constraint "time_entries_no_overlap"',
      ),
    ).toBe("times");
  });

  it("names each refusal of 20261117000300_break_edits.sql", () => {
    expect(
      clockFailureOf(
        "22023",
        "A break must be inside its shift",
        "break_outside",
      ),
    ).toBe("breakOutside");
    for (const message of [
      "A break needs its start and end",
      "A break must end after it starts",
      "A break cannot be in the future",
    ]) {
      expect(clockFailureOf("22023", message), message).toBe("breakTimes");
    }
    expect(clockFailureOf("22023", "A break edit needs its reason")).toBe(
      "reasonNeeded",
    );
    expect(
      clockFailureOf(
        "23P01",
        'conflicting key value violates exclusion constraint "time_breaks_no_overlap"',
      ),
    ).toBe("breakOverlap");
    expect(
      clockFailureOf("55000", "The break has not ended", "break_open"),
    ).toBe("breakOpen");
    expect(
      clockFailureOf("55000", "Too late to bring it back", "too_late"),
    ).toBe("tooLate");
    expect(clockFailureOf("55000", "The break is removed")).toBe("breakGone");
    expect(clockFailureOf("55000", "The break is not removed")).toBe(
      "notRemoved",
    );
    expect(clockFailureOf("55000", "The shift is cancelled")).toBe("cancelled");
    expect(clockFailureOf("P0002", "Unknown break")).toBe("breakGone");
    expect(clockFailureOf("P0002", "Unknown entry")).toBe("noAccess");
    expect(
      clockFailureOf(
        "42501",
        "Only an owner cancels or changes your own hours",
      ),
    ).toBe("ownHours");
  });

  it("keeps the clock's own refusals as they were", () => {
    expect(clockFailureOf("55000", "Not clocked in")).toBe("notIn");
    expect(clockFailureOf("55000", "Not clocked out")).toBe("notIn");
    expect(clockFailureOf("55000", "Too late to take it back", null)).toBe(
      "tooLate",
    );
  });
});

describe("the reason for a correction", () => {
  it("maps the database's refusal", () => {
    // The words of 20261110000100_hours_kept.sql.
    expect(clockFailureOf("22023", "A correction needs its reason")).toBe(
      "reasonNeeded",
    );
  });

  it("keeps a reason as the database does", () => {
    expect(parseReason("  Forgot to clock out  ")).toBe("Forgot to clock out");
    expect(parseReason("x".repeat(REASON_MAX))).toBe("x".repeat(REASON_MAX));
    for (const missing of ["", "   ", "x".repeat(REASON_MAX + 1), null, 5]) {
      expect(parseReason(missing), String(missing)).toBeNull();
    }
  });
});

describe("the hours waiting for approval, counted by groups (fix F6)", () => {
  const VIEWER = "68000000-0000-4000-a000-0000000000a1";
  const OTHER = "68000000-0000-4000-a000-0000000000a2";
  const IN = "2026-11-10T06:00:00.000Z";
  const OUT = "2026-11-10T14:00:00.000Z";
  const proofs = [null, ...ENTRY_PROOFS] as const;
  // No approval, one before the departure, one at it, one after it.
  const approvals = [
    null,
    "2026-11-10T10:00:00.000Z",
    OUT,
    "2026-11-10T15:00:00.000Z",
  ];

  // Every entry the rule can tell apart: each arrival and departure proof,
  // open or closed, approved never, before, at or after the departure, the
  // viewer's own or someone else's.
  const entries = proofs.flatMap((inProof) =>
    proofs.flatMap((outProof) =>
      [OUT, null].flatMap((clockOut) =>
        approvals.flatMap((confirmedAt) =>
          [VIEWER, OTHER].map((userId) => ({
            userId,
            inProof,
            outProof: clockOut === null ? null : outProof,
            confirmedAt,
            clockOut,
          })),
        ),
      ),
    ),
  );

  /** The groups, as the database folds them. */
  const folded = (viewerId: string): WaitingGroup[] => {
    const groups = new Map<string, WaitingGroup>();
    for (const entry of entries) {
      const group = waitingGroupOf(entry, viewerId);
      if (!group) continue;
      const key = `${group.own}/${group.ownerOnly}`;
      const counted = groups.get(key) ?? { ...group, entries: 0 };
      groups.set(key, { ...counted, entries: counted.entries + 1 });
    }
    return [...groups.values()];
  };

  const viewers = [
    { name: "an owner", role: "owner" as const, perms: [] },
    { name: "a manager", role: "manager" as const, perms: ["clock.edit"] },
    {
      name: "a lead with clock.edit",
      role: "worker" as const,
      perms: ["clock.edit"],
    },
    { name: "a manager without it", role: "manager" as const, perms: [] },
    { name: "a worker", role: "worker" as const, perms: [] },
    {
      name: "an accountant",
      role: "accountant" as const,
      perms: ["clock.payroll"],
    },
  ];

  it("counts for every viewer exactly what the entries one by one gave", () => {
    for (const { name, role, perms } of viewers) {
      const viewer = { userId: VIEWER, role, perms };
      const oneByOne = entries.filter((entry) => {
        const toConfirm = entryToConfirm(entry);
        return (
          toConfirm !== null && canConfirm(toConfirm, entry.userId, viewer)
        );
      }).length;
      expect(confirmableCount(folded(VIEWER), viewer), name).toBe(oneByOne);
    }
  });

  it("folds every entry into at most four groups, and the waiting ones only", () => {
    const groups = folded(VIEWER);
    expect(groups.length).toBeLessThanOrEqual(4);
    expect(groups.reduce((sum, group) => sum + group.entries, 0)).toBe(
      entries.filter((entry) => entryToConfirm(entry) !== null).length,
    );
  });

  it("counts what the rule says for each group", () => {
    const groups: WaitingGroup[] = [
      { own: false, ownerOnly: false, entries: 600 },
      { own: false, ownerOnly: true, entries: 20 },
      { own: true, ownerOnly: false, entries: 3 },
      { own: true, ownerOnly: true, entries: 1 },
    ];
    const as = (role: "owner" | "manager" | "worker", perms: string[]) =>
      confirmableCount(groups, { userId: VIEWER, role, perms });
    // An owner approves everything, their own and what people set for
    // themselves.
    expect(as("owner", [])).toBe(624);
    // A manager or a lead: others' only, and never what someone set for
    // themselves.
    expect(as("manager", ["clock.edit"])).toBe(600);
    expect(as("worker", ["clock.edit"])).toBe(600);
    // Without clock.edit, nothing.
    expect(as("manager", [])).toBe(0);
    expect(as("worker", [])).toBe(0);
    expect(
      confirmableCount([], { userId: VIEWER, role: "owner", perms: [] }),
    ).toBe(0);
  });

  it("puts an entry in no group when nothing of it waits", () => {
    expect(
      waitingGroupOf(
        {
          userId: OTHER,
          inProof: "scan",
          outProof: "scan",
          confirmedAt: null,
          clockOut: OUT,
        },
        VIEWER,
      ),
    ).toBeNull();
    // A departure without a code made after the approval waits again.
    expect(
      waitingGroupOf(
        {
          userId: OTHER,
          inProof: "none",
          outProof: "none",
          confirmedAt: IN,
          clockOut: OUT,
        },
        VIEWER,
      ),
    ).toEqual({ own: false, ownerOnly: false });
    // The arrival set by the viewer for themselves, not approved yet.
    expect(
      waitingGroupOf(
        {
          userId: VIEWER,
          inProof: "self",
          outProof: null,
          confirmedAt: null,
          clockOut: null,
        },
        VIEWER,
      ),
    ).toEqual({ own: true, ownerOnly: true });
  });
});
