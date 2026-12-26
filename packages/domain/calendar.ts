import { z } from "zod";
import { addDays, weekdayOf } from "./availability";
import { timeOfDay } from "./hours";

/*
 * The events calendar (docs/agent/plans/calendar-plan.md;
 * 20261226000200_calendar.sql). An event is a day and maybe a time, or whole
 * days, once or repeating, on the business's own clock. The database decides
 * who sees and changes each, expands the repeats and writes the reminders;
 * these say its rules first, so the form can answer before it sends, and draw
 * the month. Free of React and the database.
 */

/**
 * Who an event is for: everyone who sees the calendar, whoever runs it, the
 * people named (and whoever runs it), or its maker alone.
 */
export const EVENT_AUDIENCES = ["team", "people", "managers", "me"] as const;
export type EventAudience = (typeof EVENT_AUDIENCES)[number];

export const EVENT_REPEATS = ["none", "weekly", "monthly", "yearly"] as const;
export type EventRepeat = (typeof EVENT_REPEATS)[number];

/**
 * How long before an event a reminder may come, in minutes: at the time, half
 * an hour, an hour, a day, a week, 30 days (`private.calendar_reminder_choices`).
 */
export const REMINDER_CHOICES = [0, 30, 60, 1440, 10080, 43200] as const;
export type ReminderChoice = (typeof REMINDER_CHOICES)[number];
/** Of those, what whole days take: counted from `ALL_DAY_REMINDER_AT`. */
export const ALL_DAY_REMINDERS = [0, 1440, 10080, 43200] as const;
export const ALL_DAY_REMINDER_AT = "09:00";
/** Reminders an event has at most. */
export const EVENT_REMINDERS_MAX = 3;

/** Lengths, in characters, as Postgres counts them. */
export const EVENT_TITLE_MAX = 120;
export const EVENT_PLACE_MAX = 120;
export const EVENT_NOTE_MAX = 1000;
/** Whole days in one event at most. */
export const EVENT_MAX_DAYS = 61;
/** People one event names at most. */
export const EVENT_PEOPLE_MAX = 100;
/** The days an event may be on. */
export const EVENT_FIRST_DAY = "2020-01-01";
export const EVENT_LAST_DAY = "2100-12-31";

const isoDay = z.iso.date();
/** A time as Postgres gives it ("10:00:00"), as HH:MM. */
const clock = z
  .string()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/)
  .transform((time) => time.slice(0, 5));

/** One time an event happens, as the month draws it (`public.calendar_range`). */
export const eventOccurrence = z
  .object({
    event_id: z.string(),
    on_day: isoDay,
    last_day: isoDay,
    title: z.string(),
    place: z.string().nullable(),
    starts_at: clock.nullable(),
    ends_at: clock.nullable(),
    repeats: z.enum(EVENT_REPEATS),
    audience: z.enum(EVENT_AUDIENCES),
    reminds: z.boolean(),
  })
  .transform((row) => ({
    id: row.event_id,
    /** Its first day and its last, the same for one that has a time. */
    on: row.on_day,
    last: row.last_day,
    title: row.title,
    place: row.place,
    startsAt: row.starts_at,
    /** At or before `startsAt`: the next day. */
    endsAt: row.ends_at,
    repeats: row.repeats,
    audience: row.audience,
    reminds: row.reminds,
  }));
export type EventOccurrence = z.infer<typeof eventOccurrence>;

/** An event whole, as its own screen and its form read it. */
export const calendarEvent = z
  .object({
    id: z.string(),
    title: z.string(),
    note: z.string().nullable(),
    place: z.string().nullable(),
    starts_on: isoDay,
    ends_on: isoDay,
    starts_at: clock.nullable(),
    ends_at: clock.nullable(),
    repeats: z.enum(EVENT_REPEATS),
    repeats_until: isoDay.nullable(),
    audience: z.enum(EVENT_AUDIENCES),
    people: z.array(z.string()),
    remind_before: z.array(z.int()),
    created_by: z.string().nullable(),
    updated_at: z.string(),
  })
  .transform((row) => ({
    id: row.id,
    title: row.title,
    note: row.note,
    place: row.place,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    repeats: row.repeats,
    until: row.repeats_until,
    audience: row.audience,
    people: row.people,
    remindBefore: row.remind_before.flatMap((minutes) =>
      REMINDER_CHOICES.filter((choice) => choice === minutes),
    ),
    createdBy: row.created_by,
    /** Sent back with a save, so an old screen never writes over a newer change. */
    updatedAt: row.updated_at,
  }));
export type CalendarEvent = z.infer<typeof calendarEvent>;

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const daysBetween = (from: string, to: string) =>
  Math.round((dayMs(to) - dayMs(from)) / 86_400_000);
const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

/** A real day as `YYYY-MM-DD`, or null. */
export function eventDay(value: unknown): string | null {
  const day = isoDay.safeParse(value);
  return day.success &&
    day.data >= EVENT_FIRST_DAY &&
    day.data <= EVENT_LAST_DAY
    ? day.data
    : null;
}

/* The month ------------------------------------------------------------ */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The month asked for (`YYYY-MM`), within the days events are on, or null. */
export function calendarMonth(value: unknown): string | null {
  return typeof value === "string" &&
    MONTH.test(value) &&
    eventDay(`${value}-01`)
    ? value
    : null;
}

/** A month `count` months on, `YYYY-MM`. */
export function addMonths(month: string, count: number): string {
  const at =
    Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${String(Math.floor(at / 12)).padStart(4, "0")}-${String((at % 12) + 1).padStart(2, "0")}`;
}

/** A month's last day. */
export function monthEnd(month: string): string {
  return addDays(`${addMonths(month, 1)}-01`, -1);
}

/**
 * The month as whole weeks, each of seven days from the week's first day:
 * the days of the months beside it fill the first week and the last.
 */
export function monthWeeks(month: string, weekStart = 0): string[][] {
  const first = `${month}-01`;
  const last = monthEnd(month);
  let day = addDays(first, -((weekdayOf(first) - weekStart + 7) % 7));
  const weeks: string[][] = [];
  while (day <= last) {
    const from = day;
    weeks.push(Array.from({ length: 7 }, (_, at) => addDays(from, at)));
    day = addDays(day, 7);
  }
  return weeks;
}

/** What happens on a day: whole days first, then by when it starts. */
export function eventsOn(
  occurrences: readonly EventOccurrence[],
  day: string,
): EventOccurrence[] {
  return occurrences
    .filter((one) => one.on <= day && one.last >= day)
    .sort(
      (a, b) =>
        (a.startsAt ?? "").localeCompare(b.startsAt ?? "") ||
        a.on.localeCompare(b.on) ||
        a.title.localeCompare(b.title, "he") ||
        a.id.localeCompare(b.id),
    );
}

/** Whether an event begins on a day, as `private.calendar_days` counts it. */
export function startsOnDay(
  event: Pick<CalendarEvent, "startsOn" | "repeats" | "until">,
  day: string,
): boolean {
  const { startsOn, repeats, until } = event;
  if (day < startsOn || (until !== null && day > until)) return false;
  if (repeats === "none") return day === startsOn;
  if (repeats === "weekly") return daysBetween(startsOn, day) % 7 === 0;
  if (repeats === "yearly" && monthsBetween(startsOn, day) % 12 !== 0) {
    return false;
  }
  // The same day of the month, or the last of a shorter one.
  const last = Number(monthEnd(day.slice(0, 7)).slice(8));
  return Number(day.slice(8)) === Math.min(Number(startsOn.slice(8)), last);
}

/**
 * What Today says of a day's events: the next with a time that isn't over by
 * `now` (HH:MM), else one of whole days, else the day's last; and how many
 * are left, it among them.
 */
export function nextOnDay(
  events: readonly EventOccurrence[],
  now: string,
): { next: EventOccurrence | null; count: number } {
  const left = events.filter(({ startsAt, endsAt }) => {
    if (startsAt === null) return true;
    // Past midnight, it lasts the day out.
    if (endsAt !== null && endsAt <= startsAt) return true;
    return (endsAt ?? startsAt) >= now;
  });
  const next =
    left.find((one) => one.startsAt !== null) ?? left[0] ?? events.at(-1);
  return { next: next ?? null, count: Math.max(left.length, next ? 1 : 0) };
}

/* The form ------------------------------------------------------------- */

/** An event as the form holds it, before it is read. */
export type EventValues = {
  title: string;
  place: string;
  note: string;
  allDay: boolean;
  startsOn: string;
  /** Read for whole days alone: an event with a time is on one day. */
  endsOn: string;
  startsAt: string;
  /** Empty: no end. */
  endsAt: string;
  repeats: string;
  /** Empty: for good. */
  until: string;
  audience: string;
  people: readonly string[];
  remindBefore: readonly number[];
};

/** What an event must be, each refused with its own words. */
export type EventProblem =
  | "title"
  | "titleLong"
  | "place"
  | "note"
  | "date"
  | "order"
  | "tooLong"
  | "time"
  | "sameTime"
  | "repeatLong"
  | "until"
  | "audience"
  | "people"
  | "peopleMany"
  | "reminders";

export type ParsedEvent = {
  title: string;
  place: string | null;
  note: string | null;
  startsOn: string;
  endsOn: string;
  startsAt: string | null;
  endsAt: string | null;
  repeats: EventRepeat;
  until: string | null;
  audience: EventAudience;
  people: string[];
  remindBefore: ReminderChoice[];
};

/** Characters as Postgres counts them: an emoji is one. */
const lengthOf = (text: string) => [...text].length;

/** The reminders an event takes: fewer for one of whole days. */
export function reminderChoices(allDay: boolean): readonly ReminderChoice[] {
  return allDay ? ALL_DAY_REMINDERS : REMINDER_CHOICES;
}

/**
 * The chosen reminders that will never come: their moment was over an hour
 * before `now` (the business's clock, `YYYY-MM-DDTHH:MM`), the latest the
 * minute job still tells. None for an event that repeats, which has a next time.
 */
export function passedReminders(
  values: EventValues,
  now: string,
): ReminderChoice[] {
  const at = values.allDay ? ALL_DAY_REMINDER_AT : values.startsAt;
  const begins = Date.parse(`${values.startsOn}T${at}:00Z`);
  if (values.repeats !== "none" || Number.isNaN(begins)) return [];
  const latest = Date.parse(`${now}:00Z`) - 60 * 60_000;
  return reminderChoices(values.allDay).filter(
    (minutes) =>
      values.remindBefore.includes(minutes) &&
      begins - minutes * 60_000 <= latest,
  );
}

/**
 * An event from the form's values, with the database's rules
 * (`public.calendar_events`): the first thing wrong, or what to save. What the
 * form no longer shows (an end for whole days, people for the team) is left
 * out, not refused.
 */
export function parseEvent(
  values: EventValues,
): { ok: true; value: ParsedEvent } | { ok: false; problem: EventProblem } {
  const no = (problem: EventProblem) => ({ ok: false, problem }) as const;
  const title = values.title.trim();
  if (title === "") return no("title");
  if (lengthOf(title) > EVENT_TITLE_MAX) return no("titleLong");

  const startsOn = eventDay(values.startsOn);
  if (!startsOn) return no("date");
  let endsOn = startsOn;
  let startsAt: string | null = null;
  let endsAt: string | null = null;
  if (values.allDay) {
    const last = eventDay(values.endsOn);
    if (!last) return no("date");
    if (last < startsOn) return no("order");
    if (daysBetween(startsOn, last) >= EVENT_MAX_DAYS) return no("tooLong");
    endsOn = last;
  } else {
    const start = timeOfDay.safeParse(values.startsAt);
    if (!start.success) return no("time");
    startsAt = start.data;
    if (values.endsAt !== "") {
      const end = timeOfDay.safeParse(values.endsAt);
      if (!end.success) return no("time");
      if (end.data === start.data) return no("sameTime");
      endsAt = end.data;
    }
  }

  const repeats = z.enum(EVENT_REPEATS).safeParse(values.repeats);
  if (!repeats.success) return no("repeatLong");
  const length = daysBetween(startsOn, endsOn);
  if (
    (repeats.data === "weekly" && length >= 7) ||
    (repeats.data === "monthly" && length >= 28)
  ) {
    return no("repeatLong");
  }
  let until: string | null = null;
  if (repeats.data !== "none" && values.until !== "") {
    until = eventDay(values.until);
    if (!until || until < startsOn) return no("until");
  }

  const audience = z.enum(EVENT_AUDIENCES).safeParse(values.audience);
  if (!audience.success) return no("audience");
  const people =
    audience.data === "people" ? [...new Set(values.people)].sort() : [];
  if (audience.data === "people" && people.length === 0) return no("people");
  if (people.length > EVENT_PEOPLE_MAX) return no("peopleMany");

  const remindBefore = reminderChoices(values.allDay).filter((minutes) =>
    values.remindBefore.includes(minutes),
  );
  if (remindBefore.length > EVENT_REMINDERS_MAX) return no("reminders");

  const place = values.place.trim();
  if (lengthOf(place) > EVENT_PLACE_MAX) return no("place");
  const note = values.note.trim();
  if (lengthOf(note) > EVENT_NOTE_MAX) return no("note");
  return {
    ok: true,
    value: {
      title,
      place: place || null,
      note: note || null,
      startsOn,
      endsOn,
      startsAt,
      endsAt,
      repeats: repeats.data,
      until,
      audience: audience.data,
      people,
      remindBefore,
    },
  };
}

/**
 * The form's values as they start: an event's own, or a new one's on `day`,
 * for the whole team where the person may add one and else for themselves,
 * with a reminder an hour before.
 */
export function eventValuesOf(
  event: CalendarEvent | null,
  day: string,
  runs: boolean,
): EventValues {
  if (!event) {
    return {
      title: "",
      place: "",
      note: "",
      allDay: false,
      startsOn: day,
      endsOn: day,
      startsAt: "10:00",
      endsAt: "",
      repeats: "none",
      until: "",
      audience: runs ? "team" : "me",
      people: [],
      remindBefore: [60],
    };
  }
  return {
    title: event.title,
    place: event.place ?? "",
    note: event.note ?? "",
    allDay: event.startsAt === null,
    startsOn: event.startsOn,
    endsOn: event.endsOn,
    startsAt: event.startsAt ?? "10:00",
    endsAt: event.endsAt ?? "",
    repeats: event.repeats,
    until: event.until ?? "",
    audience: event.audience,
    people: event.people,
    remindBefore: event.remindBefore,
  };
}

/** What a refused write says. */
export type EventFailure =
  | EventProblem
  | "noAccess"
  | "viewOnly"
  | "changed"
  | "gone"
  | "full"
  | "tooLate"
  | "failed";

/** What the database's refusal means (`public.save_calendar_event` and beside it). */
export function eventFailureOf(error: {
  code?: string;
  hint?: string | null;
}): EventFailure {
  switch (error.code) {
    case "42501":
      return "noAccess";
    case "P0002":
      return "gone";
    case "54000":
      return "full";
    case "55000":
      return error.hint === "too_late" ? "tooLate" : "changed";
    case "22023":
      return error.hint === "people" || error.hint === "audience"
        ? error.hint
        : "failed";
    default:
      return "failed";
  }
}
