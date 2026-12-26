import type {
  CalendarEvent,
  EventFailure,
  EventOccurrence,
  EventValues,
} from "@domain/calendar";

/** The month's screen, as it is read for one person. */
export type CalendarMonthData = {
  /** `YYYY-MM`. */
  month: string;
  /** The business's day now. */
  today: string;
  /** The day open first: the one asked for, today, or the month's first. */
  day: string;
  /** The month's whole weeks. */
  weeks: string[][];
  events: EventOccurrence[];
  /** The holidays among these days, named. */
  holidays: { date: string; name: string }[];
  /** The person may add an event here: not while viewing as someone. */
  adds: boolean;
};

/** One event's screen. */
export type CalendarEventData = {
  event: CalendarEvent;
  /** The day it was opened on: one it begins on, else its first. */
  on: string;
  /** Who it names, in the order of their names; for someone off the team, null. */
  people: (string | null)[];
  addedBy: string | null;
  /** The business's day now. */
  today: string;
  /** The person may change and delete it. */
  changes: boolean;
};

/** Adding an event, or changing one. */
export type CalendarFormData = {
  event: CalendarEvent | null;
  /** A new event's day, or the one an event was opened on. */
  day: string;
  /** The business's clock when this was read, `YYYY-MM-DDTHH:MM`. */
  now: string;
  /** They add the business's events (calendar.edit), not only their own. */
  runs: boolean;
  /** An event of the business can become only its maker's own. */
  keepsOwn: boolean;
  /** The staff who see the calendar, by name. */
  people: { id: string; name: string | null }[];
  /** A demo business sends no reminders. */
  demo: boolean;
};

export type EventActionFailure = EventFailure | "businessChanged";

export type EventActionResult<T = null> =
  | { ok: true; value: T }
  | { ok: false; failure: EventActionFailure };

export type SaveEventAction = (
  values: EventValues,
  existing: { id: string; seen: string } | null,
  /** A new event: tell those it is for that it was added. */
  tell: boolean,
) => Promise<EventActionResult<string>>;

export type EventIdAction = (eventId: string) => Promise<EventActionResult>;
