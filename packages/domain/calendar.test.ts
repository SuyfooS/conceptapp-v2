import { describe, expect, it } from "vitest";
import {
  ALL_DAY_REMINDERS,
  addMonths,
  calendarEvent,
  calendarMonth,
  type EventOccurrence,
  type EventValues,
  eventDay,
  eventFailureOf,
  eventsOn,
  eventValuesOf,
  monthEnd,
  monthWeeks,
  nextOnDay,
  parseEvent,
  passedReminders,
  REMINDER_CHOICES,
  reminderChoices,
  startsOnDay,
} from "./calendar";

const values = (over: Partial<EventValues> = {}): EventValues => ({
  ...eventValuesOf(null, "2026-12-27", true),
  title: "Stock take",
  ...over,
});
const problem = (over: Partial<EventValues>) => {
  const parsed = parseEvent(values(over));
  return parsed.ok ? null : parsed.problem;
};
const saved = (over: Partial<EventValues>) => {
  const parsed = parseEvent(values(over));
  if (!parsed.ok) throw new Error(parsed.problem);
  return parsed.value;
};

describe("what Today says", () => {
  const at = (
    title: string,
    startsAt: string | null,
    endsAt: string | null = null,
  ): EventOccurrence => ({
    id: title,
    on: "2026-12-27",
    last: "2026-12-27",
    title,
    place: null,
    startsAt,
    endsAt,
    repeats: "none",
    audience: "team",
    reminds: false,
  });
  const says = (events: EventOccurrence[], now: string) => {
    const { next, count } = nextOnDay(events, now);
    return [next?.title ?? null, count];
  };

  it("names the next with a time over one of whole days, and counts what is left", () => {
    const day = [at("fair", null), at("early", "08:00"), at("late", "16:00")];
    expect(says(day, "07:00")).toEqual(["early", 3]);
    expect(says(day, "12:00")).toEqual(["late", 2]);
    expect(says(day, "18:00")).toEqual(["fair", 1]);
  });

  it("keeps one under way, past midnight too, and the last once all are over", () => {
    expect(says([at("meeting", "10:00", "12:00")], "11:00")).toEqual([
      "meeting",
      1,
    ]);
    expect(says([at("night", "22:00", "02:00")], "23:30")).toEqual([
      "night",
      1,
    ]);
    expect(says([at("a", "08:00"), at("b", "09:00")], "20:00")).toEqual([
      "b",
      1,
    ]);
    expect(says([], "10:00")).toEqual([null, 0]);
  });
});

describe("a reminder whose time has passed", () => {
  const passed = (over: Partial<EventValues>, now = "2026-12-26T17:00") =>
    passedReminders(values(over), now);

  it("is told apart from one still to come", () => {
    // 27 December at 10:00: the day before was seven hours ago.
    expect(passed({ remindBefore: [60, 1440] })).toEqual([1440]);
    expect(passed({ remindBefore: [1440] }, "2026-12-26T10:59")).toEqual([]);
    expect(passed({ allDay: true, remindBefore: [0, 1440] })).toEqual([1440]);
  });

  it("is never said of an event that repeats, or without a time", () => {
    expect(passed({ remindBefore: [1440], repeats: "weekly" })).toEqual([]);
    expect(passed({ remindBefore: [1440], startsAt: "" })).toEqual([]);
  });
});

describe("the month", () => {
  it("is whole weeks from the week's first day", () => {
    const weeks = monthWeeks("2026-12");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]?.[0]).toBe("2026-11-29");
    expect(weeks.at(-1)?.at(-1)).toBe("2027-01-02");
    expect(monthWeeks("2026-12", 1)[0]?.[0]).toBe("2026-11-30");
    // February of a common year that starts on a Sunday: four weeks.
    expect(monthWeeks("2026-02")).toHaveLength(4);
    // The most: six weeks, within the 62 days the database reads at once.
    expect(monthWeeks("2026-08")).toHaveLength(6);
  });

  it("goes on and back over the year's end", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(addMonths("2026-05", -17)).toBe("2024-12");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
  });

  it("is read from the address only when it is one", () => {
    expect(calendarMonth("2026-12")).toBe("2026-12");
    for (const bad of ["2026-13", "2026-1", "1999-12", "2101-01", "", null]) {
      expect(calendarMonth(bad), String(bad)).toBeNull();
    }
    expect(eventDay("2026-02-29")).toBeNull();
    expect(eventDay("2028-02-29")).toBe("2028-02-29");
  });

  it("lists a day's events, whole days first, then by when they start", () => {
    const one = (over: Partial<EventOccurrence>): EventOccurrence => ({
      id: "a",
      on: "2026-12-27",
      last: "2026-12-27",
      title: "a",
      place: null,
      startsAt: "10:00",
      endsAt: null,
      repeats: "none",
      audience: "team",
      reminds: false,
      ...over,
    });
    const all = [
      one({ id: "late", startsAt: "18:00" }),
      one({ id: "early", startsAt: "09:30" }),
      one({ id: "days", startsAt: null, on: "2026-12-26", last: "2026-12-28" }),
      one({ id: "other", on: "2026-12-28", last: "2026-12-28" }),
    ];
    expect(eventsOn(all, "2026-12-27").map((e) => e.id)).toEqual([
      "days",
      "early",
      "late",
    ]);
    expect(eventsOn(all, "2026-12-29")).toEqual([]);
  });
});

describe("when a repeating event begins", () => {
  const on = (
    startsOn: string,
    repeats: "none" | "weekly" | "monthly" | "yearly",
    day: string,
    until: string | null = null,
  ) => startsOnDay({ startsOn, repeats, until }, day);

  it("counts from its first day, to its last", () => {
    expect(on("2026-12-27", "none", "2026-12-27")).toBe(true);
    expect(on("2026-12-27", "none", "2027-01-03")).toBe(false);
    expect(on("2026-12-27", "weekly", "2027-01-03")).toBe(true);
    expect(on("2026-12-27", "weekly", "2027-01-04")).toBe(false);
    expect(on("2026-12-27", "weekly", "2026-12-20")).toBe(false);
    expect(on("2026-12-27", "weekly", "2027-01-10", "2027-01-09")).toBe(false);
  });

  it("falls on a shorter month's last day, and comes back after it", () => {
    expect(on("2026-12-31", "monthly", "2027-02-28")).toBe(true);
    expect(on("2026-12-31", "monthly", "2027-03-31")).toBe(true);
    expect(on("2026-12-31", "monthly", "2027-03-28")).toBe(false);
    expect(on("2028-02-29", "yearly", "2029-02-28")).toBe(true);
    expect(on("2028-02-29", "yearly", "2032-02-29")).toBe(true);
    expect(on("2028-02-29", "yearly", "2029-03-29")).toBe(false);
  });
});

describe("the form", () => {
  it("saves an event with a time on one day, trimmed", () => {
    expect(
      saved({
        title: "  Stock take ",
        place: " ",
        note: " bring lists ",
        endsOn: "2027-02-01",
        endsAt: "01:00",
      }),
    ).toEqual({
      title: "Stock take",
      place: null,
      note: "bring lists",
      startsOn: "2026-12-27",
      endsOn: "2026-12-27",
      startsAt: "10:00",
      endsAt: "01:00",
      repeats: "none",
      until: null,
      audience: "team",
      people: [],
      remindBefore: [60],
    });
  });

  it("leaves out what whole days don't take", () => {
    expect(
      saved({
        allDay: true,
        endsOn: "2026-12-29",
        remindBefore: [30, 60, 1440],
      }),
    ).toMatchObject({
      endsOn: "2026-12-29",
      startsAt: null,
      endsAt: null,
      remindBefore: [1440],
    });
  });

  it("says the first thing wrong", () => {
    expect(problem({ title: " " })).toBe("title");
    expect(problem({ title: "x".repeat(121) })).toBe("titleLong");
    expect(problem({ title: "🎉".repeat(120) })).toBeNull();
    expect(problem({ startsOn: "" })).toBe("date");
    expect(problem({ startsAt: "" })).toBe("time");
    expect(problem({ endsAt: "10:00" })).toBe("sameTime");
    expect(problem({ allDay: true, endsOn: "2026-12-26" })).toBe("order");
    expect(problem({ allDay: true, endsOn: "2027-02-25" })).toBeNull();
    expect(problem({ allDay: true, endsOn: "2027-02-26" })).toBe("tooLong");
    expect(
      problem({ allDay: true, endsOn: "2027-01-03", repeats: "weekly" }),
    ).toBe("repeatLong");
    expect(problem({ repeats: "weekly", until: "2026-12-26" })).toBe("until");
    expect(problem({ repeats: "none", until: "2026-12-26" })).toBeNull();
    expect(problem({ audience: "people" })).toBe("people");
    expect(problem({ audience: "everyone" })).toBe("audience");
    expect(problem({ remindBefore: [0, 30, 60, 1440] })).toBe("reminders");
    expect(problem({ place: "x".repeat(121) })).toBe("place");
    expect(problem({ note: "x".repeat(1001) })).toBe("note");
  });

  it("names people once, and only when it is for them", () => {
    expect(
      saved({ audience: "people", people: ["b", "a", "b"] }).people,
    ).toEqual(["a", "b"]);
    expect(saved({ audience: "team", people: ["a"] }).people).toEqual([]);
  });

  it("starts for the team where the person runs the calendar, else for them", () => {
    expect(eventValuesOf(null, "2026-12-27", true).audience).toBe("team");
    expect(eventValuesOf(null, "2026-12-27", false).audience).toBe("me");
  });

  it("opens an event as it was saved, and saves it the same", () => {
    const event = calendarEvent.parse({
      id: "e",
      title: "Trip",
      note: null,
      place: "Eilat",
      starts_on: "2026-12-27",
      ends_on: "2026-12-27",
      starts_at: "18:30:00",
      ends_at: null,
      repeats: "yearly",
      repeats_until: null,
      audience: "people",
      people: ["a"],
      remind_before: [60, 1440],
      created_by: null,
      updated_at: "2026-12-26T10:00:00+00:00",
    });
    expect(saved(eventValuesOf(event, "2030-01-01", true))).toMatchObject({
      title: "Trip",
      place: "Eilat",
      startsOn: "2026-12-27",
      startsAt: "18:30",
      repeats: "yearly",
      people: ["a"],
      remindBefore: [60, 1440],
    });
  });
});

describe("reminders", () => {
  it("are fewer for whole days", () => {
    expect(reminderChoices(false)).toBe(REMINDER_CHOICES);
    expect(reminderChoices(true)).toBe(ALL_DAY_REMINDERS);
  });
});

describe("a refusal", () => {
  it("reads the database's codes", () => {
    expect(eventFailureOf({ code: "42501" })).toBe("noAccess");
    expect(eventFailureOf({ code: "55000", hint: "changed" })).toBe("changed");
    expect(eventFailureOf({ code: "55000", hint: "too_late" })).toBe("tooLate");
    expect(eventFailureOf({ code: "22023", hint: "people" })).toBe("people");
    expect(eventFailureOf({ code: "P0002" })).toBe("gone");
    expect(eventFailureOf({ code: "54000", hint: "full" })).toBe("full");
    expect(eventFailureOf({ code: "23514" })).toBe("failed");
  });
});
