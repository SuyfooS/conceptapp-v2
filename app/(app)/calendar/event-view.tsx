"use client";

import { addDays } from "@domain/availability";
import { ALL_DAY_REMINDER_AT } from "@domain/calendar";
import { announce } from "@ui/announcer";
import { Button } from "@ui/button";
import { FieldRow } from "@ui/field-row";
import { ListGroup } from "@ui/list-row";
import { PageBody, PageHeader } from "@ui/page";
import { UndoRow } from "@ui/undo-row";
import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef, useState, useTransition } from "react";
import type {
  CalendarEventData,
  EventActionFailure,
  EventActionResult,
  EventIdAction,
} from "./calendar-types";
import { useCalendarWords } from "./event-words";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * One event: when, where, for whom and its reminders. Whoever may change it
 * edits it from here, or deletes it with one press; the screen then stays,
 * with the way back on it.
 */
export function EventView({
  data,
  base,
  remove,
  restore,
}: {
  data: CalendarEventData;
  base: string;
  remove: EventIdAction;
  restore: EventIdAction;
}) {
  const t = useTranslations("app.calendar");
  const words = useCalendarWords();
  const { event, on, changes } = data;
  const [removed, setRemoved] = useState(false);
  const [failure, setFailure] = useState<EventActionFailure | null>(null);
  const [pending, start] = useTransition();
  // The way back spins only for itself: disabled while the deletion that
  // brought it still settles, it couldn't take the focus.
  const [restoring, setRestoring] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  function send(action: EventIdAction, gone: boolean) {
    setFailure(null);
    setRestoring(!gone);
    start(async () => {
      let result: EventActionResult;
      try {
        result = await action(event.id);
      } catch {
        result = { ok: false, failure: "failed" };
      }
      if (!result.ok) {
        setFailure(result.failure);
        return;
      }
      setRemoved(gone);
      if (!gone) announce(t("event.restored"));
    });
  }

  const ahead =
    event.repeats === "none"
      ? event.startsOn >= data.today
      : event.until === null || event.until >= data.today;
  const allDay = event.startsAt === null;
  const last = addDays(
    on,
    Math.round(
      (Date.parse(event.endsOn) - Date.parse(event.startsOn)) / 86_400_000,
    ),
  );
  const rows: { label: string; value: ReactNode }[] = [
    {
      label: t("event.when"),
      value: (
        <span className="flex flex-col">
          <span>{words.longDay(on, data.today)}</span>
          <span>
            {words.time({
              on,
              last,
              startsAt: event.startsAt,
              endsAt: event.endsAt,
            })}
          </span>
        </span>
      ),
    },
    ...(event.repeats === "none"
      ? []
      : [
          {
            label: t("event.repeats"),
            value: words.repeats(event.repeats, event.until),
          },
        ]),
    ...(event.place ? [{ label: t("event.place"), value: event.place }] : []),
    { label: t("event.audience"), value: t(`audience.${event.audience}`) },
    ...(event.audience === "people"
      ? [
          {
            label: t("event.people"),
            value: data.people
              .map((name) => name ?? t("event.someone"))
              .join(", "),
          },
        ]
      : []),
    {
      label: t("event.reminders"),
      value:
        event.remindBefore.length === 0 ? (
          t("reminders.none")
        ) : (
          <span className="flex flex-col">
            {event.remindBefore.map((minutes) => (
              <span key={minutes}>
                {allDay && minutes === 0
                  ? t.rich(
                      on === last ? "event.allDayAt" : "event.allDayFrom",
                      {
                        ltr,
                        time: ALL_DAY_REMINDER_AT,
                      },
                    )
                  : words.reminder(minutes, allDay)}
              </span>
            ))}
          </span>
        ),
    },
    ...(event.audience === "me"
      ? []
      : [
          {
            label: t("event.addedBy"),
            value: data.addedBy ?? t("event.someone"),
          },
        ]),
  ];

  return (
    <PageBody className="md:max-w-2xl">
      <PageHeader
        title={event.title}
        headingRef={heading}
        back={{ href: `${base}?day=${on}`, label: t("title") }}
        actions={
          changes && !removed ? (
            <Button asChild size="lg">
              <Link href={`${base}/${event.id}/edit?on=${on}`}>
                <Pencil aria-hidden="true" />
                {t("event.edit")}
              </Link>
            </Button>
          ) : null
        }
      />
      {removed ? (
        <div className="flex flex-col gap-3">
          <UndoRow
            message={t("event.removed", { title: event.title })}
            onUndo={() => send(restore, false)}
            pending={pending && restoring}
            autoFocus
            focusAfter={() => [heading.current]}
          />
          <Button asChild variant="secondary" size="lg">
            <Link href={`${base}?day=${on}`}>{t("event.back")}</Link>
          </Button>
        </div>
      ) : (
        <>
          <ListGroup>
            {rows.map((row) => (
              <FieldRow key={row.label} label={row.label}>
                <span className="py-2 text-end text-ink-2">{row.value}</span>
              </FieldRow>
            ))}
            {event.note ? (
              <div className="border-line border-t px-4 py-3">
                <p className="font-medium text-ink">{t("event.note")}</p>
                <p className="whitespace-pre-line text-ink-2 [overflow-wrap:anywhere]">
                  {event.note}
                </p>
              </div>
            ) : null}
          </ListGroup>
          {changes && ahead && event.audience !== "me" ? (
            <p className="px-1 text-ink-2 text-sm">{t("event.removeTells")}</p>
          ) : null}
          {changes ? (
            <Button
              variant="ghost"
              className="self-start text-danger"
              loading={pending}
              onClick={() => send(remove, true)}
            >
              <Trash2 aria-hidden="true" />
              {t(event.repeats === "none" ? "event.remove" : "event.removeAll")}
            </Button>
          ) : null}
        </>
      )}
      {failure ? (
        <p role="alert" className="px-1 text-danger">
          {t(`failure.${failure}`)}
        </p>
      ) : null}
    </PageBody>
  );
}
