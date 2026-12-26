import { getCalendarEvent, getCalendarRange } from "@db/calendar";
import { isUuid } from "@domain/activity";
import { dateIn } from "@domain/availability";
import {
  calendarMonth,
  eventDay,
  eventsOn,
  monthWeeks,
  nextOnDay,
  startsOnDay,
} from "@domain/calendar";
import { holdsPermission, isStaff } from "@domain/modules";
import { isDemoBusiness } from "@domain/passive-sign-in";
import { paidHolidayDates } from "@domain/payroll-calendar";
import { seesArea } from "@domain/permissions";
import { timeIn } from "@domain/shabbat";
import { canWrite } from "@domain/view-as";
import { cache } from "react";
import { currentHiddenFrom } from "../hidden";
import { currentMember } from "../member";
import { currentModuleSettings, currentModules } from "../modules";
import { currentColleagues } from "../team";
import { type AppWording, translator } from "../wording";
import type {
  CalendarEventData,
  CalendarFormData,
  CalendarMonthData,
} from "./calendar-types";

/**
 * Who the events calendar is for, once per request: the staff of a business
 * with it on who hold calendar.view. `runs` is calendar.edit: they add and
 * change the business's events, where the rest keep only their own. Null for
 * anyone else, who gets the not-found screen. The database checks both again.
 */
export const calendarAccess = cache(async () => {
  const [member, enabled] = await Promise.all([
    currentMember(),
    currentModules(),
  ]);
  const membership = member?.membership;
  if (!member || !membership || !enabled.includes("calendar")) return null;
  if (!isStaff(membership.role)) return null;
  const viewer = { role: membership.role, perms: membership.perms };
  if (!holdsPermission(viewer, "calendar.view")) return null;
  return {
    userId: member.userId,
    businessId: membership.business.id,
    timeZone: membership.business.place.timeZone,
    today: dateIn(new Date(), membership.business.place.timeZone),
    runs: holdsPermission(viewer, "calendar.edit"),
    /** Never while viewing as someone. */
    writes: canWrite(member.viewing),
  };
});

export type CalendarAccess = NonNullable<
  Awaited<ReturnType<typeof calendarAccess>>
>;

/**
 * The month asked for (`?month=`, or the month of `?day=`), else this one. A
 * day of the months beside it stays in the month it was chosen in.
 */
export async function calendarMonthData(
  access: CalendarAccess,
  query: { month?: unknown; day?: unknown },
  wording: AppWording,
): Promise<CalendarMonthData> {
  const asked = eventDay(query.day);
  const month =
    calendarMonth(query.month) ??
    asked?.slice(0, 7) ??
    access.today.slice(0, 7);
  const { weekStartsOn } = await currentModuleSettings("scheduling");
  const weeks = monthWeeks(month, weekStartsOn);
  const from = weeks[0]?.[0] ?? `${month}-01`;
  const to = weeks.at(-1)?.at(-1) ?? from;
  const t = translator(wording, "modules.time_clock.holidays");
  return {
    month,
    today: access.today,
    day:
      asked && asked >= from && asked <= to
        ? asked
        : access.today.startsWith(month)
          ? access.today
          : `${month}-01`,
    weeks,
    events: await getCalendarRange(access.businessId, from, to),
    holidays: paidHolidayDates(from, to).map(({ key, date }) => ({
      date,
      name: t(key),
    })),
    adds: access.writes,
  };
}

/** One event as the person sees it, or null where they don't. */
export async function calendarEventData(
  access: CalendarAccess,
  id: string,
  on: unknown,
): Promise<CalendarEventData | null> {
  if (!isUuid(id)) return null;
  const [event, colleagues] = await Promise.all([
    getCalendarEvent(access.businessId, id),
    currentColleagues(access.businessId),
  ]);
  if (!event) return null;
  const day = eventDay(on);
  const names = new Map(colleagues.map((one) => [one.userId, one.name]));
  return {
    event,
    on: day && startsOnDay(event, day) ? day : event.startsOn,
    people: event.people
      .map((person) => names.get(person) ?? null)
      .sort((a, b) =>
        a === null ? 1 : b === null ? -1 : a.localeCompare(b, "he"),
      ),
    addedBy: event.createdBy ? (names.get(event.createdBy) ?? null) : null,
    today: access.today,
    changes:
      access.writes &&
      (event.audience === "me"
        ? event.createdBy === access.userId
        : access.runs),
  };
}

/** The form for a new event on `day`, or for one the person may change. */
export async function calendarFormData(
  access: CalendarAccess,
  asked: { day?: unknown; id?: string; on?: unknown },
): Promise<CalendarFormData | null> {
  if (!access.writes) return null;
  const opened = asked.id
    ? await calendarEventData(access, asked.id, asked.on)
    : null;
  if (asked.id && !opened?.changes) return null;
  const event = opened?.event ?? null;
  const member = await currentMember();
  const [colleagues, hidden] = access.runs
    ? await Promise.all([
        currentColleagues(access.businessId),
        currentHiddenFrom(),
      ])
    : [[], new Map()];
  return {
    event,
    day: opened?.on ?? eventDay(asked.day) ?? access.today,
    now: `${access.today}T${timeIn(new Date(), access.timeZone)}`,
    runs: access.runs,
    keepsOwn: event === null || event.createdBy === access.userId,
    people: colleagues
      .filter(
        (one) =>
          isStaff(one.role) && seesArea(hidden, one.userId, "calendar.view"),
      )
      .map((one) => ({ id: one.userId, name: one.name }))
      .sort((a, b) =>
        a.name === null
          ? 1
          : b.name === null
            ? -1
            : a.name.localeCompare(b.name, "he"),
      ),
    demo: isDemoBusiness(member?.membership?.business.slug),
  };
}

/** What Today says of the calendar, for those who open it. */
export type CalendarToday = {
  /** What comes next today, else the day's last (`nextOnDay`). */
  next: { title: string; startsAt: string | null } | null;
  /** How many are left today, the next among them. */
  count: number;
};

/**
 * Today's events, for the calendar's row on Today; null for whoever doesn't
 * open the calendar. A read that fails leaves the row as the module's own
 * (only its code is logged), never Today without its screen.
 */
export const currentCalendarToday = cache(
  async (): Promise<CalendarToday | null> => {
    const access = await calendarAccess();
    if (!access) return null;
    try {
      const { today } = access;
      const events = eventsOn(
        await getCalendarRange(access.businessId, today, today),
        today,
      );
      const { next, count } = nextOnDay(
        events,
        timeIn(new Date(), access.timeZone),
      );
      return {
        next: next && { title: next.title, startsAt: next.startsAt },
        count,
      };
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "without a code";
      console.error("reading today's events failed", code);
      return null;
    }
  },
);
