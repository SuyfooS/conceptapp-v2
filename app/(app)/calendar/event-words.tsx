"use client";

import type { EventAudience, EventRepeat } from "@domain/calendar";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

/*
 * How the calendar's screens say a day, an hour and what an event is, the
 * same on the month, the event and the form.
 */

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

const noon = (day: string) => new Date(`${day}T12:00:00Z`);

export function useCalendarWords() {
  const t = useTranslations("app.calendar");
  const format = useFormatter();
  /** "27.12.2026", or without the year. */
  const date = (day: string, year = true) =>
    format.dateTime(noon(day), {
      day: "numeric",
      month: "numeric",
      year: year ? "numeric" : undefined,
      timeZone: "UTC",
    });
  return {
    date,
    /** "יום ראשון, 27 בדצמבר", with the year when it isn't `today`'s. */
    longDay: (day: string, today = day) =>
      format.dateTime(noon(day), {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
        timeZone: "UTC",
      }),
    /** "דצמבר 2026". */
    monthName: (month: string) =>
      format.dateTime(noon(`${month}-15`), {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
    weekday: (day: string, width: "long" | "narrow") =>
      format.dateTime(noon(day), { weekday: width, timeZone: "UTC" }),
    /** When on its day: whole days with their dates, or its hours. */
    time: (event: {
      on: string;
      last: string;
      startsAt: string | null;
      endsAt: string | null;
    }): ReactNode => {
      const { startsAt: start, endsAt: end } = event;
      if (start === null) {
        return event.on === event.last
          ? t("time.allDay")
          : t.rich("time.days", {
              ltr,
              from: date(event.on, false),
              to: date(event.last, false),
            });
      }
      if (end === null) return t.rich("time.from", { ltr, start });
      return t.rich(end < start ? "time.rangeNight" : "time.range", {
        ltr,
        start,
        end,
      });
    },
    repeats: (repeats: EventRepeat, until: string | null): ReactNode =>
      until === null
        ? t(`repeats.${repeats}`)
        : t.rich("repeatsUntil", {
            ltr,
            repeats: t(`repeats.${repeats}`),
            date: date(until),
          }),
    /** Who sees it, when that isn't the whole team. */
    audienceTag: (audience: EventAudience): string | null =>
      audience === "team" ? null : t(`audienceTag.${audience}`),
    reminder: (minutes: number, allDay: boolean): string =>
      allDay && minutes === 0
        ? t("reminders.day0")
        : t(`reminders.${String(minutes) as "0"}`),
  };
}
