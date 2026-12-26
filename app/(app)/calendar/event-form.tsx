"use client";

import {
  ALL_DAY_REMINDER_AT,
  EVENT_AUDIENCES,
  EVENT_FIRST_DAY,
  EVENT_LAST_DAY,
  EVENT_REMINDERS_MAX,
  EVENT_REPEATS,
  type EventValues,
  eventValuesOf,
  parseEvent,
  passedReminders,
  reminderChoices,
} from "@domain/calendar";
import { Button } from "@ui/button";
import { ChoiceMenu } from "@ui/choice-menu";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { FieldGroup, GroupedField, GroupedTextArea } from "@ui/field-group";
import { FieldRow, rowPillInputClass } from "@ui/field-row";
import { FloatingAction, floatingButtonClass } from "@ui/floating-action";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { Switch } from "@ui/switch";
import { VisibilityNote } from "@ui/visibility-note";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import type {
  CalendarFormData,
  EventActionFailure,
  EventActionResult,
  SaveEventAction,
} from "./calendar-types";
import { useCalendarWords } from "./event-words";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** The part of the form a failure is said under; the rest at its end. */
const PART_OF = {
  title: "name",
  titleLong: "name",
  place: "place",
  note: "note",
  date: "when",
  order: "when",
  tooLong: "when",
  time: "when",
  sameTime: "when",
  repeatLong: "when",
  until: "when",
  audience: "who",
  people: "who",
  peopleMany: "who",
  reminders: "reminders",
} as const satisfies Partial<Record<EventActionFailure, string>>;
type Part = (typeof PART_OF)[keyof typeof PART_OF];
const partOf = (failure: EventActionFailure | null): Part | null =>
  failure && failure in PART_OF
    ? PART_OF[failure as keyof typeof PART_OF]
    : null;

/**
 * The control that a failure is about, by its `data-field`; none for one
 * said under a part whose first control it is.
 */
function fieldOf(
  failure: EventActionFailure | null,
  values: EventValues,
): string | null {
  switch (failure) {
    case "date":
      return values.startsOn && values.allDay ? "endsOn" : "startsOn";
    case "order":
    case "tooLong":
      return "endsOn";
    case "time":
      return values.startsAt ? "endsAt" : "startsAt";
    case "sameTime":
      return "endsAt";
    case "repeatLong":
      return "repeats";
    case "until":
      return "until";
    case "people":
    case "peopleMany":
      return "people";
    default:
      return null;
  }
}

/**
 * Adding an event, or changing one whole: its name, when, how it repeats,
 * who sees it and its reminders, then the rest. Someone who keeps only their
 * own events isn't asked who sees it. One column on every device, as it is
 * read from top to bottom.
 */
export function EventForm({
  data,
  base,
  save,
  start: startValues,
}: {
  data: CalendarFormData;
  base: string;
  save: SaveEventAction;
  /** What the form starts with, for a design twin that shows a choice made. */
  start?: EventValues;
}) {
  const t = useTranslations("app.calendar");
  const words = useCalendarWords();
  const router = useRouter();
  const id = useId();
  const { event } = data;
  const [values, setValues] = useState<EventValues>(
    () => startValues ?? eventValuesOf(event, data.day, data.runs),
  );
  // The last day follows the first until it is set.
  const [endSet, setEndSet] = useState(event !== null);
  const [failure, setFailure] = useState<{
    what: EventActionFailure;
    field: string | null;
  } | null>(null);
  const refuse = (what: EventActionFailure) =>
    setFailure({ what, field: fieldOf(what, values) });
  // Whether those a new event is for are told of it now.
  const [tell, setTell] = useState(false);
  const [pending, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const part = partOf(failure?.what ?? null);

  // The app keeps this screen when it is left. Once its event is added, the
  // next visit starts another one.
  const added = useRef(false);
  const fresh = () => startValues ?? eventValuesOf(null, data.day, data.runs);
  const startOver = useRef(fresh);
  startOver.current = fresh;
  useLayoutEffect(
    () => () => {
      if (!added.current) return;
      added.current = false;
      setValues(startOver.current());
      setEndSet(false);
      setTell(false);
    },
    [],
  );

  // Refused: the focus goes to the field it is about, else to the first of
  // the part that says why.
  useEffect(() => {
    const where = partOf(failure?.what ?? null);
    if (!where) return;
    const within = (at: string) =>
      form.current?.querySelector<HTMLElement>(
        `${at} :is(input, textarea, button)`,
      );
    const field = failure?.field && within(`[data-field="${failure.field}"]`);
    (field || within(`[data-part="${where}"]`))?.focus();
  }, [failure]);

  function change(next: Partial<EventValues>) {
    setValues((now) => ({ ...now, ...next }));
    setFailure(null);
  }

  function submit(at: FormEvent) {
    at.preventDefault();
    if (pending) return;
    const parsed = parseEvent(values);
    if (!parsed.ok) {
      refuse(parsed.problem);
      return;
    }
    setFailure(null);
    start(async () => {
      let result: EventActionResult<string>;
      try {
        result = await save(
          values,
          event ? { id: event.id, seen: event.updatedAt } : null,
          tell && !event && values.audience !== "me",
        );
      } catch {
        result = { ok: false, failure: "failed" };
      }
      if (!result.ok) {
        refuse(result.failure);
        return;
      }
      added.current = event === null;
      // An event opens on its day, or on the time of it that was changed; the
      // way back is the calendar, not the form.
      const on =
        event && values.startsOn === event.startsOn
          ? data.day
          : values.startsOn;
      router.replace(`${base}/${result.value}?on=${on}`);
    });
  }

  const says = (where: Part) =>
    failure && part === where ? t(`failure.${failure.what}`) : undefined;
  const alert = (where: Part) => {
    const words = says(where);
    return words ? (
      <p
        id={`${id}-${where}-error`}
        role="alert"
        className="px-1 text-danger text-sm"
      >
        {words}
      </p>
    ) : null;
  };
  const describedBy = (where: Part) =>
    part === where ? `${id}-${where}-error` : undefined;

  const dateRow = (
    key: "startsOn" | "endsOn" | "until",
    label: string,
    hint?: string,
  ) => (
    <FieldRow
      label={label}
      hint={hint}
      hintId={hint ? `${id}-${key}-hint` : undefined}
      htmlFor={`${id}-${key}`}
    >
      <span data-field={key} className="contents">
        <input
          id={`${id}-${key}`}
          type="date"
          dir="ltr"
          min={
            key === "startsOn" ? EVENT_FIRST_DAY : values.startsOn || undefined
          }
          max={EVENT_LAST_DAY}
          value={values[key]}
          aria-invalid={failure?.field === key || undefined}
          aria-describedby={
            [hint ? `${id}-${key}-hint` : null, describedBy("when")]
              .filter(Boolean)
              .join(" ") || undefined
          }
          onChange={(at) => {
            const value = at.target.value;
            if (key === "endsOn") setEndSet(true);
            change(
              key === "startsOn" && (!endSet || value > values.endsOn)
                ? { startsOn: value, endsOn: value }
                : { [key]: value },
            );
          }}
          className={rowPillInputClass}
        />
      </span>
    </FieldRow>
  );
  const timeRow = (
    key: "startsAt" | "endsAt",
    label: string,
    hint?: string,
  ) => (
    <FieldRow
      label={label}
      hint={hint}
      hintId={hint ? `${id}-${key}-hint` : undefined}
      htmlFor={`${id}-${key}`}
    >
      <span data-field={key} className="contents">
        <input
          id={`${id}-${key}`}
          type="time"
          dir="ltr"
          value={values[key]}
          aria-invalid={failure?.field === key || undefined}
          aria-describedby={
            [hint ? `${id}-${key}-hint` : null, describedBy("when")]
              .filter(Boolean)
              .join(" ") || undefined
          }
          onChange={(at) => change({ [key]: at.target.value })}
          className={rowPillInputClass}
        />
      </span>
    </FieldRow>
  );

  const repeatOptions = EVENT_REPEATS.map((key) => ({
    key,
    label: t(`repeats.${key}`),
  }));
  const repeatShown =
    repeatOptions.find((one) => one.key === values.repeats)?.label ?? "";
  const reminders = reminderChoices(values.allDay);
  const chosen = values.remindBefore.filter((minutes) =>
    reminders.some((one) => one === minutes),
  );
  const full = chosen.length >= EVENT_REMINDERS_MAX;
  const passed = data.demo ? [] : passedReminders(values, data.now);

  return (
    <PageBody className="md:max-w-2xl">
      <PageHeader
        title={t(event ? "form.editTitle" : "form.newTitle")}
        back={
          event
            ? { href: `${base}/${event.id}?on=${data.day}`, label: event.title }
            : { href: `${base}?day=${data.day}`, label: t("title") }
        }
      />
      <form
        ref={form}
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-6"
      >
        <FieldGroup>
          <div data-part="name">
            <GroupedField
              label={t("form.name")}
              placeholder={t("form.namePlaceholder")}
              value={values.title}
              error={says("name")}
              autoComplete="off"
              required
              onChange={(at) => change({ title: at.target.value })}
            />
          </div>
          <div
            data-part="place"
            className="relative before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line before:content-['']"
          >
            <GroupedField
              label={t("form.place")}
              value={values.place}
              error={says("place")}
              autoComplete="off"
              onChange={(at) => change({ place: at.target.value })}
            />
          </div>
        </FieldGroup>

        <PageSection title={t("form.when")}>
          <FieldGroup data-part="when">
            <FieldRow
              label={<span id={`${id}-allday`}>{t("form.allDay")}</span>}
            >
              <Switch
                checked={values.allDay}
                onChange={(allDay) =>
                  change({
                    allDay,
                    // A reminder half an hour before becomes the day before.
                    remindBefore:
                      allDay && chosen.every((m) => m === 30 || m === 60)
                        ? chosen.length > 0
                          ? [1440]
                          : []
                        : values.remindBefore,
                  })
                }
                aria-labelledby={`${id}-allday`}
              />
            </FieldRow>
            {values.allDay ? (
              <>
                {dateRow("startsOn", t("form.from"))}
                {dateRow("endsOn", t("form.to"))}
              </>
            ) : (
              <>
                {dateRow("startsOn", t("form.date"))}
                {timeRow("startsAt", t("form.start"))}
                {timeRow("endsAt", t("form.end"), t("form.endHint"))}
              </>
            )}
            <FieldRow label={t("form.repeats")}>
              <span data-field="repeats" className="contents">
                <ChoiceMenu
                  label={t("form.repeatsLabel", { value: repeatShown })}
                  value={values.repeats}
                  options={repeatOptions}
                  onChange={(repeats) => change({ repeats })}
                />
              </span>
            </FieldRow>
            {values.repeats === "none"
              ? null
              : dateRow("until", t("form.until"), t("form.untilHint"))}
          </FieldGroup>
          {alert("when")}
          {event && event.repeats !== "none" ? (
            <p className="px-1 text-ink-2 text-sm">{t("form.series")}</p>
          ) : null}
          {event && event.audience !== "me" && values.audience !== "me" ? (
            <p className="px-1 text-ink-2 text-sm">{t("form.movedTells")}</p>
          ) : null}
        </PageSection>

        {data.runs ? (
          <div data-part="who" className="flex flex-col gap-6">
            <ChoiceList legend={t("form.audience")}>
              {EVENT_AUDIENCES.filter(
                (audience) => audience !== "me" || data.keepsOwn,
              ).map((audience) => (
                <ChoiceRow
                  key={audience}
                  name={`${id}-audience`}
                  value={audience}
                  title={t(`audience.${audience}`)}
                  hint={t(`audienceHint.${audience}`)}
                  checked={values.audience === audience}
                  onChange={() => change({ audience })}
                />
              ))}
            </ChoiceList>
            {values.audience === "people" ? (
              <PageSection level={3} title={t("form.people")}>
                {alert("who")}
                <FieldGroup data-field="people">
                  {data.people.length === 0 ? (
                    <p className="px-4 py-4 text-ink-2">
                      {t("form.peopleNone")}
                    </p>
                  ) : null}
                  {data.people.map((person) => (
                    <FieldRow
                      key={person.id}
                      label={
                        <span id={`${id}-${person.id}`}>
                          {person.name ?? t("form.noName")}
                        </span>
                      }
                    >
                      <Switch
                        checked={values.people.includes(person.id)}
                        onChange={(on) =>
                          change({
                            people: on
                              ? [...values.people, person.id]
                              : values.people.filter(
                                  (one) => one !== person.id,
                                ),
                          })
                        }
                        aria-labelledby={`${id}-${person.id}`}
                      />
                    </FieldRow>
                  ))}
                </FieldGroup>
              </PageSection>
            ) : (
              alert("who")
            )}
          </div>
        ) : (
          <VisibilityNote icon="lock" className="px-1">
            {t("form.onlyMe")}
          </VisibilityNote>
        )}

        {data.runs && !event && values.audience !== "me" ? (
          <FieldGroup>
            <FieldRow
              label={<span id={`${id}-tell`}>{t("form.tell")}</span>}
              hint={t("form.tellHint")}
              hintId={`${id}-tell-hint`}
            >
              <Switch
                checked={tell}
                onChange={setTell}
                aria-labelledby={`${id}-tell`}
                aria-describedby={`${id}-tell-hint`}
              />
            </FieldRow>
          </FieldGroup>
        ) : null}

        <PageSection title={t("form.reminders")}>
          <FieldGroup data-part="reminders">
            {reminders.map((minutes) => {
              const on = chosen.includes(minutes);
              return (
                <FieldRow
                  key={minutes}
                  label={
                    <span id={`${id}-remind-${minutes}`}>
                      {words.reminder(minutes, values.allDay)}
                    </span>
                  }
                >
                  <Switch
                    checked={on}
                    disabled={full && !on}
                    onChange={(add) =>
                      change({
                        remindBefore: add
                          ? [...chosen, minutes]
                          : chosen.filter((one) => one !== minutes),
                      })
                    }
                    aria-labelledby={`${id}-remind-${minutes}`}
                  />
                </FieldRow>
              );
            })}
          </FieldGroup>
          {alert("reminders")}
          <p aria-live="polite" className="px-1 text-ink-2 text-sm">
            {data.demo
              ? t("form.demo")
              : full
                ? t("form.remindersFull")
                : values.allDay
                  ? t.rich("form.remindersAllDay", {
                      ltr,
                      time: ALL_DAY_REMINDER_AT,
                    })
                  : t("form.remindersHint")}
          </p>
          <p
            aria-live="polite"
            className="px-1 text-sm text-warning empty:hidden"
          >
            {passed.length > 0
              ? t("form.remindersPassed", {
                  which: passed
                    .map((minutes) => words.reminder(minutes, values.allDay))
                    .join(", "),
                })
              : null}
          </p>
        </PageSection>

        <FieldGroup data-part="note">
          <GroupedTextArea
            label={t("form.note")}
            value={values.note}
            error={says("note")}
            rows={3}
            onChange={(at) => change({ note: at.target.value })}
          />
        </FieldGroup>

        {failure && part === null ? (
          <p role="alert" className="px-1 text-danger">
            {t(`failure.${failure.what}`)}
          </p>
        ) : null}
        <FloatingAction>
          <Button
            type="submit"
            size="lg"
            loading={pending}
            className={`${floatingButtonClass} flex-1 md:flex-none`}
          >
            {t(event ? "form.save" : "form.add")}
          </Button>
        </FloatingAction>
      </form>
    </PageBody>
  );
}
