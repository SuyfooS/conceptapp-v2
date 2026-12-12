import { describe, expect, it } from "vitest";
import {
  absenceDates,
  absenceDays,
  absenceDaysByKind,
  absenceFailureOf,
  absenceStartFor,
  assigneesAway,
  awayByDay,
  awayDuring,
  awayOn,
  awayToday,
  awayWindow,
  awayWithin,
  canRecordAbsence,
  daysApart,
  liveAbsences,
  parseAbsence,
  shiftsOnAbsence,
} from "./absences";

const TODAY = "2026-11-24";
const values = (over: Partial<Parameters<typeof parseAbsence>[0]> = {}) => ({
  kind: "vacation",
  from: "2026-12-03",
  to: "2026-12-05",
  note: "",
  ...over,
});

describe("a record from the form", () => {
  it("keeps the kind, the days and the note trimmed, an empty note as none", () => {
    expect(parseAbsence(values({ note: "  certificate  " }), TODAY)).toEqual({
      ok: true,
      value: {
        kind: "vacation",
        from: "2026-12-03",
        to: "2026-12-05",
        note: "certificate",
      },
    });
    expect(parseAbsence(values({ note: "   " }), TODAY)).toMatchObject({
      ok: true,
      value: { note: null },
    });
  });

  it("takes only the four kinds", () => {
    for (const kind of ["vacation", "sick", "reserve", "other"]) {
      expect(parseAbsence(values({ kind }), TODAY).ok).toBe(true);
    }
    expect(parseAbsence(values({ kind: "holiday" }), TODAY)).toEqual({
      ok: false,
      problem: "kind",
    });
  });

  it("needs both days, real ones, the last on or after the first", () => {
    expect(parseAbsence(values({ to: "" }), TODAY)).toEqual({
      ok: false,
      problem: "dates",
    });
    expect(parseAbsence(values({ from: "2026-02-30" }), TODAY)).toEqual({
      ok: false,
      problem: "dates",
    });
    expect(
      parseAbsence(values({ from: "2026-12-05", to: "2026-12-04" }), TODAY),
    ).toEqual({ ok: false, problem: "order" });
    expect(
      parseAbsence(values({ from: "2026-12-05", to: "2026-12-05" }), TODAY).ok,
    ).toBe(true);
  });

  it("takes at most 366 days at a time, as the database does", () => {
    // 25.11.2026 to 25.11.2027 is 365 days apart, 366 days in all.
    expect(
      parseAbsence(values({ from: "2026-11-25", to: "2027-11-25" }), TODAY).ok,
    ).toBe(true);
    expect(
      parseAbsence(values({ from: "2026-11-24", to: "2027-11-25" }), TODAY),
    ).toEqual({ ok: false, problem: "tooLong" });
  });

  it("reaches a year back and a year ahead of today, to the day", () => {
    expect(
      parseAbsence(values({ from: "2025-11-23", to: "2025-11-23" }), TODAY).ok,
    ).toBe(true);
    expect(
      parseAbsence(values({ from: "2025-11-22", to: "2025-11-23" }), TODAY),
    ).toEqual({ ok: false, problem: "tooFar" });
    expect(
      parseAbsence(values({ from: "2027-11-25", to: "2027-11-25" }), TODAY).ok,
    ).toBe(true);
    expect(
      parseAbsence(values({ from: "2027-11-25", to: "2027-11-26" }), TODAY),
    ).toEqual({ ok: false, problem: "tooFar" });
  });

  it("takes a note of 200 characters, counted as Postgres counts them", () => {
    expect(parseAbsence(values({ note: "x".repeat(200) }), TODAY).ok).toBe(
      true,
    );
    expect(parseAbsence(values({ note: "x".repeat(201) }), TODAY)).toEqual({
      ok: false,
      problem: "note",
    });
    // 200 emoji are 400 UTF-16 units and 200 characters.
    expect(parseAbsence(values({ note: "🙂".repeat(200) }), TODAY).ok).toBe(
      true,
    );
  });
});

describe("days away", () => {
  const vacation = {
    kind: "vacation" as const,
    from: "2026-11-29",
    to: "2026-12-02",
  };
  const sick = { kind: "sick" as const, from: "2026-12-10", to: "2026-12-10" };

  it("are counted by the calendar, clipped to a month", () => {
    expect(daysApart("2026-11-29", "2026-12-02")).toBe(3);
    expect(absenceDays(vacation)).toBe(4);
    expect(
      absenceDays(vacation, { from: "2026-12-01", to: "2026-12-31" }),
    ).toBe(2);
    expect(
      absenceDays(vacation, { from: "2027-01-01", to: "2027-01-31" }),
    ).toBe(0);
    // A leap year's February holds 29.
    expect(
      absenceDays(
        { from: "2028-02-01", to: "2028-03-01" },
        { from: "2028-02-01", to: "2028-02-29" },
      ),
    ).toBe(29);
  });

  it("are summed by kind in a month, every kind there", () => {
    expect(absenceDaysByKind([vacation, sick], "2026-12")).toEqual({
      vacation: 2,
      sick: 1,
      reserve: 0,
      other: 0,
    });
    expect(absenceDaysByKind([vacation, sick], "2026-11")).toEqual({
      vacation: 2,
      sick: 0,
      reserve: 0,
      other: 0,
    });
  });

  it("are listed date by date, with their kind, inside the days asked", () => {
    expect(absenceDates([sick, vacation], "2026-12-01", "2026-12-31")).toEqual([
      { date: "2026-12-01", kind: "vacation" },
      { date: "2026-12-02", kind: "vacation" },
      { date: "2026-12-10", kind: "sick" },
    ]);
  });

  it("leave out removed records", () => {
    expect(
      liveAbsences([
        { id: "a", removedAt: null },
        { id: "b", removedAt: "2026-11-24T10:00:00Z" },
      ]).map((row) => row.id),
    ).toEqual(["a"]);
  });
});

describe("who is away", () => {
  const spans = [
    { userId: "noa", from: "2026-11-23", to: "2026-11-25" },
    { userId: "noa", from: "2026-11-26", to: "2026-11-27" },
    { userId: "yoav", from: "2026-11-24", to: "2026-11-24" },
    { userId: "dana", from: "2026-11-28", to: "2026-11-30" },
  ];

  it("on a day, and day by day", () => {
    expect(awayOn(spans, "noa", "2026-11-26")).toBe(true);
    expect(awayOn(spans, "yoav", "2026-11-25")).toBe(false);
    const byDay = awayByDay(spans, ["2026-11-24", "2026-11-28", "2026-12-01"]);
    expect(byDay.get("2026-11-24")).toEqual(["noa", "yoav"]);
    expect(byDay.get("2026-11-28")).toEqual(["dana"]);
    expect(byDay.get("2026-12-01")).toEqual([]);
  });

  it("today, each until the last day of records that run on", () => {
    expect(awayToday(spans, "2026-11-24")).toEqual([
      { userId: "noa", until: "2026-11-27" },
      { userId: "yoav", until: "2026-11-24" },
    ]);
    expect(awayToday(spans, "2026-12-01")).toEqual([]);
  });

  it("during a shift: its day, and the day after for a night past midnight", () => {
    // Dana is away from Saturday 28 November.
    const night = { day: "2026-11-27", start: "19:00", end: "01:00" };
    expect(awayOn(spans, "dana", night.day)).toBe(false);
    expect(awayDuring(spans, "dana", night)).toBe(true);
    // One that ends at 00:00 exactly is its own day's only, and a day
    // shift too.
    for (const [start, end] of [
      ["19:30", "00:00"],
      ["09:00", "17:00"],
    ] as const) {
      expect(awayDuring(spans, "dana", { day: "2026-11-27", start, end })).toBe(
        false,
      );
    }
    // Away on its own day: a night into a working day still is.
    const late = (day: string) => ({ day, start: "22:00", end: "06:00" });
    expect(awayDuring(spans, "yoav", late("2026-11-24"))).toBe(true);
    expect(awayDuring(spans, "yoav", late("2026-11-25"))).toBe(false);
    expect(awayDuring(spans, "yoav", late("2026-11-23"))).toBe(true);
    expect(awayDuring(spans, "noa", late("2026-11-27"))).toBe(true);
  });

  it("is read for the builder over the week and the day after it", () => {
    // Sunday 22 to Saturday 28 November, then Sunday 29.
    expect(awayWindow("2026-11-22")).toEqual({
      from: "2026-11-22",
      to: "2026-11-29",
    });
    // A week from Monday 16 to Sunday 22: Noa's days away from Monday 23,
    // the day after it, are read, and count for Sunday's night alone.
    const window = awayWindow("2026-11-16");
    expect(window).toEqual({ from: "2026-11-16", to: "2026-11-23" });
    const touching = (to: string) =>
      spans.filter((span) => span.from <= to && span.to >= window.from);
    // Read to the week's last day only, they weren't.
    expect(touching("2026-11-22")).toEqual([]);
    const read = touching(window.to);
    expect(read.map((span) => span.userId)).toEqual(["noa"]);
    const sunday = (start: string, end: string) => ({
      day: "2026-11-22",
      start,
      end,
    });
    expect(awayDuring(read, "noa", sunday("22:00", "06:00"))).toBe(true);
    expect(awayDuring(read, "noa", sunday("16:00", "23:30"))).toBe(false);
    expect(awayDuring(read, "noa", sunday("19:30", "00:00"))).toBe(false);
    // A month's end in the middle.
    expect(awayWindow("2026-11-30")).toEqual({
      from: "2026-11-30",
      to: "2026-12-07",
    });
  });

  it("is read for the schedule tab over this week, next week and the day after them", () => {
    // Sunday 22 November to Saturday 5 December, then Sunday 6.
    const window = awayWindow("2026-11-22", 2);
    expect(window).toEqual({ from: "2026-11-22", to: "2026-12-06" });
    // As the tab read them before (known issue 107): next Saturday's night
    // into Sunday 6 December saw nothing of a day away on that Sunday.
    const after = [{ userId: "noa", from: "2026-12-06", to: "2026-12-08" }];
    const touching = (to: string) =>
      after.filter((span) => span.from <= to && span.to >= window.from);
    expect(touching("2026-12-05")).toEqual([]);
    const read = touching(window.to);
    const saturday = (start: string, end: string) => ({
      day: "2026-12-05",
      start,
      end,
    });
    expect(awayDuring(read, "noa", saturday("20:00", "02:00"))).toBe(true);
    expect(awayDuring(read, "noa", saturday("19:30", "00:00"))).toBe(false);
    // One week is the builder's, as with no count; a year's end inside two.
    expect(awayWindow("2026-11-22", 1)).toEqual(awayWindow("2026-11-22"));
    expect(awayWindow("2026-12-27", 2)).toEqual({
      from: "2026-12-27",
      to: "2027-01-10",
    });
  });
});

// What a shift's card says, in the builder and on the schedule tab (known
// issue 107): the same people its sheet lists as away during it.
describe("who on a shift is away during it", () => {
  const spans = [
    { userId: "noa", from: "2026-12-06", to: "2026-12-06" },
    { userId: "yoav", from: "2026-12-05", to: "2026-12-05" },
    { userId: "dana", from: "2026-12-07", to: "2026-12-09" },
  ];
  const shift = (
    day: string,
    start: string,
    end: string,
    users: string[] = ["noa", "omer", "yoav", "dana"],
  ) => ({
    day,
    start,
    end,
    assignees: users.map((user) => ({ user, position: null })),
  });
  const away = (on: ReturnType<typeof shift>) => assigneesAway(spans, on);

  it("names whoever is away on a day shift's own day", () => {
    expect(away(shift("2026-12-05", "09:00", "16:00"))).toEqual(["yoav"]);
    expect(away(shift("2026-12-06", "09:00", "16:00"))).toEqual(["noa"]);
  });

  it("names whoever is away the day after a night past midnight, beside its own day's", () => {
    // Saturday's night into Sunday: Yoav away on Saturday, Noa on Sunday.
    expect(away(shift("2026-12-05", "20:00", "02:00"))).toEqual([
      "noa",
      "yoav",
    ]);
    // Sunday's night into Monday: Noa on Sunday, Dana from Monday.
    expect(away(shift("2026-12-06", "22:00", "06:00"))).toEqual([
      "noa",
      "dana",
    ]);
  });

  it("leaves the day after alone for a shift that ends at 00:00 exactly, or by day", () => {
    // The restaurant's מוצ״ש is its own day's only.
    expect(away(shift("2026-12-05", "19:30", "00:00"))).toEqual(["yoav"]);
    expect(away(shift("2026-12-04", "16:00", "23:30"))).toEqual([]);
    // The last day away still counts for its own night, the day after not.
    expect(away(shift("2026-12-09", "22:00", "06:00"))).toEqual(["dana"]);
    expect(away(shift("2026-12-10", "22:00", "06:00"))).toEqual([]);
  });

  it("keeps the shift's order, and names only those on it", () => {
    const night = shift("2026-12-06", "22:00", "06:00", [
      "dana",
      "omer",
      "noa",
    ]);
    expect(away(night)).toEqual(["dana", "noa"]);
    expect(away(shift("2026-12-06", "22:00", "06:00", []))).toEqual([]);
    expect(assigneesAway([], night)).toEqual([]);
  });
});

describe("who records days away", () => {
  const manager = { role: "manager" as const, perms: ["clock.edit"] };
  const owner = { role: "owner" as const, perms: [] };
  const worker = { role: "worker" as const, perms: [] };

  it("is whoever edits the clock, for someone else, or an owner for themselves too", () => {
    expect(canRecordAbsence(manager, "shiran", "noa")).toBe(true);
    expect(canRecordAbsence(manager, "shiran", "shiran")).toBe(false);
    expect(canRecordAbsence(owner, "orel", "orel")).toBe(true);
    expect(canRecordAbsence(worker, "noa", "yoav")).toBe(false);
  });
});

describe("the shifts still on a record's days", () => {
  it("are counted from today on, with the first one's day for the builder's week", () => {
    const days = ["2026-11-29", "2026-11-23", "2026-11-24", "2026-12-02"];
    // Today's shift tonight leads: the builder opens this week, not the next.
    expect(
      shiftsOnAbsence(days, { from: "2026-11-23", to: "2026-11-30" }, TODAY),
    ).toEqual({ count: 2, first: "2026-11-24" });
    expect(
      shiftsOnAbsence(days, { from: "2026-11-25", to: "2026-11-28" }, TODAY),
    ).toEqual({ count: 0, first: null });
  });
});

describe("the form's first day", () => {
  it("is today in today's month, else the month's first", () => {
    expect(absenceStartFor("2026-11", TODAY)).toBe(TODAY);
    expect(absenceStartFor("2026-12", TODAY)).toBe("2026-12-01");
  });
});

describe("a refusal", () => {
  it("is said by its code and hint", () => {
    expect(absenceFailureOf("23P01")).toBe("overlap");
    expect(absenceFailureOf("42501", "own")).toBe("ownAbsence");
    expect(absenceFailureOf("42501")).toBe("noAccess");
    expect(absenceFailureOf("55000", "month_closed")).toBe("monthClosed");
    expect(absenceFailureOf("55000", "not_on_staff")).toBe("notOnStaff");
    expect(absenceFailureOf("55000", "removed")).toBe("removed");
    expect(absenceFailureOf("55000", "not_removed")).toBe("notRemoved");
    expect(absenceFailureOf("55000", "too_late")).toBe("tooLate");
    expect(absenceFailureOf("22023", "kind")).toBe("kind");
    expect(absenceFailureOf("22023", "dates")).toBe("dates");
    expect(absenceFailureOf("22023", "order")).toBe("order");
    expect(absenceFailureOf("22023", "too_long")).toBe("tooLong");
    expect(absenceFailureOf("22023", "too_far")).toBe("tooFar");
    expect(absenceFailureOf("22023", "note")).toBe("note");
    expect(absenceFailureOf("22023", "toString")).toBe("failed");
    expect(absenceFailureOf("55000")).toBe("failed");
    // A business a demo reset replaced while the record waited: sent again.
    expect(absenceFailureOf("P0002")).toBe("failed");
    expect(absenceFailureOf(undefined)).toBe("failed");
  });
});

describe("awayWithin", () => {
  // Over the two weeks from Sunday 22 November, as the schedule reads them
  // once, ordered as `public.team_away` orders them (from_day, user_id).
  const twoWeeks = [
    { userId: "dan", from: "2026-11-10", to: "2026-11-22" },
    { userId: "noa", from: "2026-11-25", to: "2026-11-26" },
    { userId: "ori", from: "2026-11-29", to: "2026-11-29" },
    { userId: "eli", from: "2026-11-30", to: "2026-12-20" },
    { userId: "noa", from: "2026-12-06", to: "2026-12-08" },
  ];
  const ids = (spans: readonly { userId: string }[]) =>
    spans.map((span) => span.userId);

  it("gives each week what the database gives for its own days", () => {
    // This week and the day after it: Sunday 29 is that day.
    expect(ids(awayWithin(twoWeeks, awayWindow("2026-11-22")))).toEqual([
      "dan",
      "noa",
      "ori",
    ]);
    // Next week, from Sunday 29, and Sunday 6 December after it.
    expect(ids(awayWithin(twoWeeks, awayWindow("2026-11-29")))).toEqual([
      "ori",
      "eli",
      "noa",
    ]);
    // The whole window gives every span, as read.
    expect(awayWithin(twoWeeks, awayWindow("2026-11-22", 2))).toEqual(twoWeeks);
  });

  it("counts a span ending on the first day or starting on the last", () => {
    const days = { from: "2026-11-22", to: "2026-11-29" };
    const one = (from: string, to: string) =>
      awayWithin([{ userId: "noa", from, to }], days).length;
    expect(one("2026-11-20", "2026-11-22")).toBe(1);
    expect(one("2026-11-29", "2026-12-02")).toBe(1);
    expect(one("2026-11-20", "2026-11-21")).toBe(0);
    expect(one("2026-11-30", "2026-12-02")).toBe(0);
    expect(one("2026-11-01", "2026-12-31")).toBe(1);
  });
});
