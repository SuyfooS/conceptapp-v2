"use client";

import { addMonths, eventDay, eventsOn } from "@domain/calendar";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { IconButton } from "@ui/icon-button";
import { ListGroup, ListRow } from "@ui/list-row";
import { MonthGrid } from "@ui/month-grid";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { CalendarClock, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useState } from "react";
import type { CalendarMonthData } from "./calendar-types";
import { useCalendarWords } from "./event-words";

/**
 * The business's month and the chosen day's events. Phone: the grid with a
 * dot an event, and the day's list under it. Tablet: the grid names the
 * events, the list under it. Desktop: the list beside the grid. A press on a
 * day changes the list and the address in place, so "back" from an event
 * returns to that day.
 */
export function CalendarView({
  data,
  base,
}: {
  data: CalendarMonthData;
  /** The calendar's own address. */
  base: string;
}) {
  const t = useTranslations("app.calendar");
  const words = useCalendarWords();
  const [day, setDay] = useState(data.day);
  const { month, today, weeks, events } = data;
  const holidayOn = (date: string) =>
    data.holidays.find((holiday) => holiday.date === date)?.name;
  const monthName = words.monthName(month);

  // The app keeps a screen left behind as it was. Shown again, it opens on
  // the day its address asks for, or as it first did: never on a day chosen
  // before.
  useLayoutEffect(() => {
    const asked = new URL(window.location.href).searchParams.get("day");
    setDay(eventDay(asked) ?? data.day);
  }, [data.day]);

  function choose(next: string) {
    setDay(next);
    const url = new URL(window.location.href);
    url.searchParams.set("day", next);
    // A day of the month beside this one keeps this month open.
    if (next.startsWith(month)) url.searchParams.delete("month");
    else url.searchParams.set("month", month);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  const grid = weeks.map((week) =>
    week.map((date) => {
      const on = eventsOn(events, date);
      const holiday = holidayOn(date);
      return {
        key: date,
        date: String(Number(date.slice(8))),
        label: [
          words.longDay(date),
          holiday ? t("day.holiday", { name: holiday }) : null,
          t("day.count", { count: on.length }),
        ]
          .filter(Boolean)
          .join(", "),
        outside: !date.startsWith(month),
        today: date === today,
        note: holiday,
        events: on.map((event) => ({
          key: `${event.id}:${event.on}`,
          title: event.title,
          // On its first day alone: a later day of it doesn't start then.
          time: event.startsAt ?? undefined,
        })),
      };
    }),
  );
  const list = eventsOn(events, day);
  const holiday = holidayOn(day);

  return (
    <PageBody>
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          data.adds ? (
            <Button asChild size="lg">
              <Link href={`${base}/new?day=${day}`}>
                <Plus aria-hidden="true" />
                {t("add")}
              </Link>
            </Button>
          ) : null
        }
      />
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start xl:gap-8">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-1">
            <h2 className="flex-1 px-1 font-bold text-lg">{monthName}</h2>
            {today.startsWith(month) ? null : (
              <Button asChild variant="ghost">
                <Link href={base}>{t("month.today")}</Link>
              </Button>
            )}
            <IconButton
              variant="secondary"
              href={`${base}?month=${addMonths(month, -1)}`}
              label={t("month.previous")}
              icon={<ChevronLeft />}
              directional
            />
            <IconButton
              variant="secondary"
              href={`${base}?month=${addMonths(month, 1)}`}
              label={t("month.next")}
              icon={<ChevronRight />}
              directional
            />
          </div>
          <MonthGrid
            weeks={grid}
            weekdays={(weeks[0] ?? []).map((date) => ({
              short: words.weekday(date, "narrow"),
              long: words.weekday(date, "long"),
            }))}
            value={day}
            onChange={choose}
            label={t("month.label", { month: monthName })}
            more={(count) => t("day.more", { count })}
          />
        </div>
        <PageSection
          // On desktop beside the month, whose title row holds buttons.
          className="xl:[&>div:first-child]:min-h-11"
          title={<span aria-live="polite">{words.longDay(day)}</span>}
        >
          {holiday ? (
            <p className="px-1 text-ink-2">
              {t("day.holiday", { name: holiday })}
            </p>
          ) : null}
          {list.length === 0 ? (
            <Card className="flex flex-col items-start gap-3">
              <p className="text-ink-2">{t("day.empty")}</p>
              {data.adds ? (
                <Button asChild variant="secondary">
                  <Link href={`${base}/new?day=${day}`}>{t("day.add")}</Link>
                </Button>
              ) : null}
            </Card>
          ) : (
            <ListGroup>
              {list.map((event) => {
                const tag = words.audienceTag(event.audience);
                return (
                  <ListRow
                    key={`${event.id}:${event.on}`}
                    href={`${base}/${event.id}?on=${event.on}`}
                    leading={<CalendarClock />}
                    title={event.title}
                    subtitle={
                      <span className="flex flex-col">
                        <span>
                          {words.time(event)}
                          {event.place ? ` · ${event.place}` : null}
                        </span>
                        {tag ? <span>{tag}</span> : null}
                      </span>
                    }
                  />
                );
              })}
            </ListGroup>
          )}
        </PageSection>
      </div>
    </PageBody>
  );
}
