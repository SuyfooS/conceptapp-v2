import { addDays } from "@domain/availability";
import {
  type CalendarEvent,
  type EventOccurrence,
  monthWeeks,
  startsOnDay,
} from "@domain/calendar";
import type {
  CalendarEventData,
  CalendarFormData,
  CalendarMonthData,
} from "../../../(app)/calendar/calendar-types";

/**
 * The events calendar's twin: a made-up restaurant's events, drawn on a fixed
 * Thursday, 11 February 2027, as the analytics' twin is. Mock rows, standing
 * in for what the database returns.
 */
export const DEMO_TODAY = "2027-02-11";

const PEOPLE = [
  { id: "noa", name: "נועה כהן" },
  { id: "omer", name: "עומר לוי" },
  { id: "dana", name: "דנה מזרחי" },
  { id: "yoav", name: "יואב פרץ" },
];

const event = (
  id: string,
  title: string,
  startsOn: string,
  over: Partial<CalendarEvent> = {},
): CalendarEvent => ({
  id,
  title,
  note: null,
  place: null,
  startsOn,
  endsOn: startsOn,
  startsAt: null,
  endsAt: null,
  repeats: "none",
  until: null,
  audience: "team",
  people: [],
  remindBefore: [1440],
  createdBy: "shiran",
  updatedAt: "2027-02-01T08:00:00Z",
  ...over,
});

const EVENTS: CalendarEvent[] = [
  event("inventory", "ספירת מלאי", "2027-01-31", {
    startsAt: "08:00",
    endsAt: "10:00",
    repeats: "monthly",
    until: "2027-12-31",
    audience: "managers",
    remindBefore: [60, 1440],
  }),
  event("tasting", "טעימות לתפריט החדש", "2027-02-11", {
    startsAt: "16:00",
    endsAt: "18:00",
    place: "המטבח",
    note: "כל אחד מביא רעיון למנה אחת.\nמתחילים בזמן.",
    audience: "people",
    people: ["noa", "omer", "dana"],
    remindBefore: [60, 1440],
  }),
  event("cleaning", "ניקיון יסודי", "2027-02-11", {
    startsAt: "22:30",
    endsAt: "00:30",
  }),
  event("staff", "ישיבת צוות", "2027-02-07", {
    startsAt: "09:30",
    repeats: "weekly",
    remindBefore: [30],
  }),
  event("inspection", "ביקורת משרד הבריאות", "2027-02-11", {
    startsAt: "11:00",
    audience: "managers",
  }),
  event("holiday", "שיפוץ החצר", "2027-02-21", { endsOn: "2027-02-24" }),
  event("dentist", "תור לרופא שיניים", "2027-02-17", {
    startsAt: "12:15",
    audience: "me",
  }),
];

export const DEMO_EVENT_IDS = EVENTS.map((one) => one.id);

const spanOf = (one: CalendarEvent) =>
  (Date.parse(one.endsOn) - Date.parse(one.startsOn)) / 86_400_000;

/** `?state=empty` a calendar with nothing in it, `view` someone who only reads. */
export function demoMonth(
  state: string | undefined,
  month: string,
  day: string | null,
): CalendarMonthData {
  const weeks = monthWeeks(month);
  const days = weeks.flat();
  const events: EventOccurrence[] = EVENTS.flatMap((one) =>
    days
      .filter((date) => startsOnDay(one, date))
      .map((date) => ({
        id: one.id,
        on: date,
        last: addDays(date, spanOf(one)),
        title: one.title,
        place: one.place,
        startsAt: one.startsAt,
        endsAt: one.endsAt,
        repeats: one.repeats,
        audience: one.audience,
        reminds: one.remindBefore.length > 0,
      })),
  );
  return {
    month,
    today: DEMO_TODAY,
    day: day ?? (DEMO_TODAY.startsWith(month) ? DEMO_TODAY : `${month}-01`),
    weeks,
    events: state === "empty" ? [] : events,
    holidays: days.includes("2027-04-22")
      ? [{ date: "2027-04-22", name: "פסח" }]
      : [],
    adds: state !== "view",
  };
}

export function demoEvent(
  id: string,
  state: string | undefined,
): CalendarEventData | null {
  const found = EVENTS.find((one) => one.id === id);
  if (!found) return null;
  return {
    event: found,
    on: found.startsOn,
    people: PEOPLE.filter((one) => found.people.includes(one.id)).map(
      (one) => one.name,
    ),
    addedBy: "שירן אוחיון",
    today: DEMO_TODAY,
    changes: state !== "view",
  };
}

/** `?state=worker` someone who keeps only their own events. */
export function demoForm(
  id: string | null,
  state: string | undefined,
  day: string | null,
): CalendarFormData {
  const event = EVENTS.find((one) => one.id === id) ?? null;
  return {
    event,
    day: day ?? event?.startsOn ?? DEMO_TODAY,
    now: `${DEMO_TODAY}T09:41`,
    runs: state !== "worker",
    keepsOwn: id === null,
    people: PEOPLE,
    demo: false,
  };
}
