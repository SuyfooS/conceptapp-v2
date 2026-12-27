"use client";

import type { WeekScheduleShift } from "@db/schedule";
import { addDays, weekdayOf } from "@domain/availability";
import {
  dayMonth,
  type ShabbatLimits,
  WEEKDAY_KEYS,
} from "@domain/availability-form";
import { firstNameOf } from "@domain/people";
import { gapsAhead } from "@domain/running-week";
import { coverageOf, shiftsByDay, stillNeeded } from "@domain/schedule";
import { myRequestFor, offersFor } from "@domain/swaps";
import { AvatarStack } from "@ui/avatar";
import { Badge } from "@ui/badge";
import { Card, CardText } from "@ui/card";
import { cn } from "@ui/cn";
import { PageHeader } from "@ui/page";
import { Segmented } from "@ui/segmented";
import { WeekStrip } from "@ui/week-strip";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { useLeaves } from "@/app/leaves";
import {
  PushAsk,
  type PushAskOffer,
  usePushAskOnce,
} from "../notifications/push-ask";
import { type ShareWeek, ShareWeekButton } from "./share-week";
import type { SwapIntent } from "./shifts/actions";
import {
  type BoardShift,
  CardTarget,
  CoverageBadge,
  MyShiftHero,
  ShiftCard,
} from "./shifts/shift-card";
import {
  ShiftSheet,
  type SwapAction,
  useShiftSheet,
} from "./shifts/shift-sheet";
import {
  assigneePeople,
  awayOnShift,
  dayLabel,
  firstNames,
  formOf,
  hasEnded,
  hasStarted,
  ltr,
  nameOf,
  positionName,
  type ShiftData,
  type ShiftWords,
  shiftLabel,
  shiftOutcome,
  timeRange,
} from "./shifts/shift-text";
import { useShiftWords } from "./shifts/shift-words";
import { SwapToast, useSwapNotice } from "./shifts/swap-notice";

export type WeekKey = "this" | "next";

export type BoardWeek = {
  key: WeekKey;
  /** The week's dates in words, formatted on the server: "1–7 בנובמבר". */
  range: string;
  dates: string[];
  /**
   * `published`: the team reads it. `draft`: only the manager, while building
   * it. `none`: nothing to show yet.
   */
  state: "published" | "draft" | "none";
  shifts: BoardShift[];
  shabbat: ShabbatLimits | null;
  /** When it went out, in the business's zone, formatted on the server. */
  published: { date: string; time: string } | null;
};

const dayShort = (
  tDays: ReturnType<typeof useTranslations<"days">>,
  date: string,
) => tDays(`${WEEKDAY_KEYS[weekdayOf(date)] ?? "sun"}.short`);

const dayNumber = (date: string) => String(Number(date.slice(8)));

/** Candle lighting on Friday, havdalah on Saturday; nothing on other days. */
function shabbatNote(week: BoardWeek, date: string) {
  if (date === week.shabbat?.friday) {
    return {
      kind: "candleLighting",
      time: week.shabbat.candleLighting,
    } as const;
  }
  if (date === week.shabbat?.saturday) {
    return { kind: "havdalah", time: week.shabbat.havdalah } as const;
  }
  return null;
}

/**
 * The schedule tab: the week in a strip and one day at a time, so a person's
 * shifts are the first thing they see. Phone: one column. Tablet: the strip
 * across, the day beside the rows that lead elsewhere. Desktop: the whole
 * week at once. `opening` is where it starts (`scheduleOpening`); the slots
 * are the server's rows: `prompt` the one thing waiting for this person,
 * `manage` and `own` the screens around the schedule. `ask`: after giving a
 * shift away here, once, the offer of notifications on the phone
 * (`currentPushAsk`), under the week's title, as on the person's own shifts.
 * A manager's draft of either week opens that week's builder: `draftHref`,
 * with `?week=` its first day. Under a published week's "פורסם ב-…" line,
 * whoever builds the schedule may share it with the team (`share`): quiet,
 * beside the line on a phone and a tablet, on its row on a desktop.
 */
export function WeekBoard({
  title,
  weeks,
  opening,
  data,
  manager,
  swap,
  draftHref,
  prompt,
  manage,
  own,
  ask = null,
  share = null,
}: {
  title: string;
  weeks: [BoardWeek, BoardWeek];
  opening: { week: WeekKey; day: string };
  data: ShiftData;
  manager: boolean;
  swap: SwapAction;
  /** The builder's path: a draft opens it on its own week. */
  draftHref: string;
  prompt?: ReactNode;
  manage?: ReactNode;
  own: ReactNode;
  ask?: PushAskOffer | null;
  /** Sharing a published week; null for anyone who doesn't build it. */
  share?: ShareWeek | null;
}) {
  const t = useTranslations("app.shifts");
  const words = useShiftWords();
  const tb = useTranslations("app.shifts.board");
  const tDays = useTranslations("days");
  const [weekKey, setWeekKey] = useState(opening.week);
  const [days, setDays] = useState<Partial<Record<WeekKey, string>>>({
    [opening.week]: opening.day,
  });
  const sheet = useShiftSheet();
  const pushAsk = usePushAskOnce(ask);
  const swapped = useSwapNotice();

  const week = weeks.find((w) => w.key === weekKey) ?? weeks[0];
  const published = weeks.flatMap((w) =>
    w.state === "published"
      ? w.shifts.flatMap((s) => (s.id ? [{ ...s, id: s.id }] : []))
      : [],
  ) satisfies WeekScheduleShift[];
  const offers = offersFor(
    data.swaps,
    published,
    data.userId,
    new Date(data.now),
    data.timeZone,
  );

  const firstDay =
    week.dates.find((d) => d === data.today) ??
    week.shifts.find((s) => s.assignees.some((a) => a.user === data.userId))
      ?.day ??
    week.shifts[0]?.day ??
    week.dates[0] ??
    data.today;
  const day = days[week.key] ?? firstDay;
  const byDay = shiftsByDay(week.dates, week.shifts);
  const shifts = byDay.find((d) => d.day === day)?.shifts ?? [];
  // Places open in the shifts still to start: every count of a running week
  // leaves out what has begun (the running-week plan).
  const gaps = gapsAhead(week.shifts, new Date(data.now), data.timeZone).people;
  // Once the week is under way, the words say they count what is still to
  // come; and it is only called filled while nothing not yet over lacks
  // someone, since a shift under way still takes people (Q1), its card says
  // so, and one that is over says nothing.
  const underWay = week.key === "this" && (week.dates[0] ?? "") <= data.today;
  const shortNow = week.shifts.some(
    (shift) => stillNeeded(shift) > 0 && !hasEnded(data, shift),
  );
  const coverage =
    gaps > 0 ? (
      <Badge tone="warning">
        {tb(underWay ? "placesAhead" : "places", { count: gaps })}
      </Badge>
    ) : shortNow ? null : (
      <Badge tone="success">
        {tb(underWay ? "allFilledAhead" : "allFilled")}
      </Badge>
    );
  // The builder of this week: where its draft leads, and what an empty
  // "השבוע" offers a manager. A published week's shifts open their sheet.
  const weekLink = `${draftHref}?week=${week.dates[0] ?? data.today}`;
  const draftLink = week.state === "draft" ? weekLink : undefined;
  const hasShifts = week.state !== "none";
  const publishedLine = week.published ? (
    <p className="px-1 text-ink-2 text-sm">
      {t.rich("board.publishedAt", { ...week.published, ltr })}
    </p>
  ) : null;
  const shareButton =
    share && week.state === "published" ? (
      <ShareWeekButton
        shape="inline"
        {...share}
        start={week.dates[0] ?? data.today}
        dates={week.dates}
        range={week.range}
        kind="other"
      />
    ) : null;

  return (
    <>
      <div
        // On a phone the title and the choice of week take a line each.
        className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between"
      >
        <div className="min-w-0">
          <PageHeader
            eyebrow={week.range}
            title={title}
            subtitle={
              manager && week.shifts.length > 0 && coverage ? (
                <span className="mt-2 flex">{coverage}</span>
              ) : undefined
            }
          />
        </div>
        <Segmented
          label={tb("pickWeek")}
          value={week.key}
          onChange={setWeekKey}
          options={weeks.map((w) => ({
            value: w.key,
            label: t(`week.${w.key}`),
          }))}
          className="shrink-0"
        />
      </div>
      {prompt}
      <PushAsk
        offer={pushAsk.asking}
        moment="swap"
        onClose={pushAsk.close}
        className="md:max-w-2xl"
      />
      {week.state === "draft" ? (
        <p className="-my-2 px-1 text-base text-ink-2">{tb("draft")}</p>
      ) : null}
      <div className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] md:grid-rows-[auto_auto_1fr] md:gap-x-6 xl:block xl:space-y-8">
        {hasShifts ? (
          <div className="-mb-2 md:col-span-2 xl:hidden">
            <WeekStrip
              label={tb("pickDay")}
              value={day}
              onChange={(next) => setDays((d) => ({ ...d, [week.key]: next }))}
              days={byDay.map(({ day: date, shifts: onDay }) => {
                const note = shabbatNote(week, date);
                const { have, need } = coverageOf(onDay);
                const ownDay = onDay.some((s) =>
                  s.assignees.some((a) => a.user === data.userId),
                );
                return {
                  key: date,
                  label: dayShort(tDays, date),
                  date: dayNumber(date),
                  muted: date < data.today,
                  note: note?.time,
                  // The time alone says nothing: "כניסת שבת 16:23".
                  noteLabel: note
                    ? t.markup(`board.${note.kind}`, {
                        time: note.time,
                        ltr: (chunks) => chunks,
                      })
                    : undefined,
                  coverage: manager && need > 0 ? have / need : undefined,
                  marked: manager ? need > 0 : ownDay,
                  markTone: "accent" as const,
                  markLabel: manager
                    ? tb("filledLabel", { have, need })
                    : tb("yourDay"),
                };
              })}
            />
          </div>
        ) : null}

        {hasShifts ? (
          <div className="flex min-w-0 flex-col gap-3 md:col-start-1 md:row-span-2 md:row-start-2 xl:hidden">
            <DayHeading
              words={words}
              week={week}
              date={day}
              count={
                manager
                  ? tb("filled", coverageOf(shifts))
                  : tb("count", { count: shifts.length })
              }
            />
            {shifts.length === 0 ? (
              <Card padding="lg">
                <CardText>{tb("noShifts")}</CardText>
              </Card>
            ) : (
              <DayShifts
                shifts={shifts}
                data={data}
                offers={offers}
                manager={manager}
                swap={swap}
                onOpen={sheet.show}
                onSwapped={swapped.onSwapped}
                draftHref={draftLink}
              />
            )}
            {shareButton ? (
              <div className="flex flex-col items-start gap-2">
                {publishedLine}
                {shareButton}
              </div>
            ) : (
              publishedLine
            )}
          </div>
        ) : (
          <Card
            padding="lg"
            className="self-start md:col-start-1 md:row-span-2 md:row-start-1 xl:max-w-xl"
          >
            <CardText>
              {manager
                ? t.rich("week.notPublished", {
                    from: dayMonth(week.dates[0] ?? data.today),
                    to: dayMonth(week.dates.at(-1) ?? data.today),
                    ltr,
                  })
                : t("mine.notPublished")}
            </CardText>
            {/* The week under way can be built too (R3a): what to do next,
                as a plain link, so the screen keeps one main action. */}
            {manager && week.key === "this" ? (
              <Link
                href={weekLink}
                className="mt-1 inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("week.buildThis")}
              </Link>
            ) : null}
          </Card>
        )}

        {hasShifts ? (
          <div className="hidden flex-col gap-3 xl:flex">
            <FullWeek
              week={week}
              byDay={byDay}
              data={data}
              offers={offers}
              manager={manager}
              onOpen={sheet.show}
              draftHref={draftLink}
            />
            {shareButton ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {publishedLine}
                {shareButton}
              </div>
            ) : (
              publishedLine
            )}
          </div>
        ) : null}

        {manage ? (
          <div
            className={cn(
              "min-w-0 md:col-start-2",
              hasShifts ? "md:row-start-2" : "md:row-start-1",
            )}
          >
            {manage}
          </div>
        ) : null}
        <div
          className={cn(
            "min-w-0 md:col-start-2",
            hasShifts === Boolean(manage)
              ? hasShifts
                ? "md:row-start-3"
                : "md:row-start-1"
              : "md:row-start-2",
          )}
        >
          {own}
        </div>
      </div>
      <ShiftSheet
        id={sheet.id}
        open={sheet.open}
        onOpenChange={sheet.onOpenChange}
        shifts={published}
        offers={offers}
        data={data}
        swap={swap}
        onSwapped={swapped.onSwapped}
        onGiven={pushAsk.offer}
      />
      <SwapToast notice={swapped.notice} />
    </>
  );
}

function DayHeading({
  words,
  week,
  date,
  count,
}: {
  words: ShiftWords;
  week: BoardWeek;
  date: string;
  count: ReactNode;
}) {
  const note = shabbatNote(week, date);
  return (
    <div className="px-1 pt-1">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-bold text-xl">{dayLabel(words, date)}</h2>
        <span className="shrink-0 text-base text-ink-2">{count}</span>
      </div>
      {note ? (
        <p className="text-base text-ink-2">
          {words.shifts.rich(`board.${note.kind}`, { time: note.time, ltr })}
        </p>
      ) : null}
    </div>
  );
}

function DayShifts({
  shifts,
  data,
  offers,
  manager,
  swap,
  onOpen,
  onSwapped,
  draftHref,
}: {
  shifts: BoardShift[];
  data: ShiftData;
  offers: ReturnType<typeof offersFor<WeekScheduleShift>>;
  manager: boolean;
  swap: SwapAction;
  onOpen: (id: string) => void;
  onSwapped: (intent: SwapIntent) => void;
  /** Where a draft's shifts lead: its week's builder. None once published. */
  draftHref?: string;
}) {
  const t = useTranslations("app.shifts");
  // A worker's first shift of the day leads, as the screen's one strong
  // moment. Managers came for the coverage, so theirs stays a card with bars.
  const hero = manager
    ? undefined
    : shifts.find(
        (s) =>
          s.id &&
          s.day >= data.today &&
          s.assignees.some((a) => a.user === data.userId),
      );
  return (
    <div className="flex flex-col gap-3">
      {hero?.id ? (
        <div className="mb-2">
          <MyShiftHero
            shift={{ ...hero, id: hero.id }}
            label={t("yours")}
            chip={
              hero.day === data.today
                ? t("hero.today")
                : hero.day === addDays(data.today, 1)
                  ? t("hero.tomorrow")
                  : undefined
            }
            data={data}
            swap={swap}
            onOpen={onOpen}
            onSwapped={onSwapped}
          />
        </div>
      ) : null}
      {shifts
        .filter((shift) => shift !== hero)
        .map((shift) => (
          <ShiftCard
            key={shift.id ?? `${shift.pattern}/${shift.start}/${shift.name}`}
            shift={shift}
            data={data}
            offers={offers.filter((o) => o.shift.id === shift.id)}
            manager={manager}
            swap={swap}
            onOpen={onOpen}
            onSwapped={onSwapped}
            draftHref={draftHref}
          />
        ))}
    </div>
  );
}

/** Desktop: the whole week at once, a column a day. */
function FullWeek({
  week,
  byDay,
  data,
  offers,
  manager,
  onOpen,
  draftHref,
}: {
  week: BoardWeek;
  byDay: { day: string; shifts: BoardShift[] }[];
  data: ShiftData;
  offers: ReturnType<typeof offersFor<WeekScheduleShift>>;
  manager: boolean;
  onOpen: (id: string) => void;
  /** Where a draft's shifts lead: its week's builder. None once published. */
  draftHref?: string;
}) {
  const words = useShiftWords();
  const build = useLeaves("app.build", ["today"]);
  const tb = useTranslations("app.shifts.board");
  const tDays = useTranslations("days");
  return (
    <div className="grid grid-cols-7 overflow-hidden rounded-card bg-surface shadow-card">
      {byDay.map(({ day, shifts }) => {
        const today = day === data.today;
        const note = shabbatNote(week, day);
        const { have, need } = coverageOf(shifts);
        const heading = dayLabel(words, day);
        // Today is more than its filled circle: its words, in the day's name too.
        const todayWord = build("today");
        return (
          <section
            key={day}
            aria-label={today ? `${heading}, ${todayWord}` : heading}
            className="flex min-w-0 flex-col gap-2 border-line p-2 not-first:border-s"
          >
            <div className="flex flex-col items-center gap-0.5 pt-1.5 pb-1">
              <span className="text-ink-2 text-sm">{dayShort(tDays, day)}</span>
              <span
                className={cn(
                  "grid size-9 place-items-center rounded-full font-bold text-lg",
                  today && "bg-ink text-bg",
                  !today && day < data.today && "text-ink-2",
                )}
              >
                {dayNumber(day)}
              </span>
              {today ? <span className="sr-only">{todayWord}</span> : null}
              <span className="min-h-[18px] text-center text-ink-2 text-sm">
                {note
                  ? tb.rich(note.kind, {
                      time: note.time,
                      ltr,
                    })
                  : null}
              </span>
              {manager && need > 0 ? (
                <>
                  <span className="sr-only">
                    {tb("filledLabel", { have, need })}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-[3px] w-[22px] overflow-hidden rounded-full bg-surface-2"
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full",
                        have >= need ? "bg-success" : "bg-warning",
                      )}
                      style={{
                        width: `${Math.round((have / need) * 100)}%`,
                      }}
                    />
                  </span>
                </>
              ) : null}
            </div>
            {shifts.length === 0 ? (
              <p className="px-1 py-2 text-center text-ink-2 text-sm">
                {tb("noShiftsShort")}
              </p>
            ) : (
              shifts.map((shift) => (
                <WeekShift
                  key={
                    shift.id ?? `${shift.pattern}/${shift.start}/${shift.name}`
                  }
                  shift={shift}
                  data={data}
                  offers={offers.filter((o) => o.shift.id === shift.id)}
                  manager={manager}
                  onOpen={onOpen}
                  draftHref={draftHref}
                />
              ))
            )}
          </section>
        );
      })}
    </div>
  );
}

function WeekShift({
  shift,
  data,
  offers,
  manager,
  onOpen,
  draftHref,
}: {
  shift: BoardShift;
  data: ShiftData;
  offers: ReturnType<typeof offersFor<WeekScheduleShift>>;
  manager: boolean;
  onOpen: (id: string) => void;
  /** Where a draft's shifts lead: its week's builder. None once published. */
  draftHref?: string;
}) {
  const t = useTranslations("app.shifts");
  const words = useShiftWords();
  const build = useLeaves("app.build", ["awayOnShift"]);
  const tb = useTranslations("app.shifts.board");
  const label = shiftLabel(words, shift);
  const people = assigneePeople(words, data, shift);
  const names = people.map((p) => p.name);
  const own = shift.assignees.find((a) => a.user === data.userId);
  const mine = own !== undefined;
  const role = positionName(data, own?.position);
  // A draft's shift opens its week's builder, saved with an id or not: only
  // a published shift has a sheet, and can be given away or taken.
  const id = draftHref ? undefined : shift.id;
  const canTake = offers.some((o) => o.state === "available");
  const tookIt = offers.some((o) => o.state === "takenByYou");
  const request = id ? myRequestFor(data.swaps, id, data.userId) : null;
  // Their last request wasn't approved, or the schedule cancelled it, while
  // the shift has not begun: in short, as the live request is.
  const outcome =
    id && mine && !request && !hasStarted(data, shift)
      ? shiftOutcome(data, id)
      : null;
  return (
    <section
      aria-label={label}
      className={cn(
        "pressable relative flex min-w-0 flex-col gap-1.5 rounded-2xl p-2.5 transition-colors duration-150",
        mine
          ? "bg-accent-soft"
          : canTake
            ? "bg-surface-2"
            : "bg-surface-2/50 hover:bg-surface-2",
      )}
    >
      {id ? (
        <CardTarget
          label={t("board.open", { shift: label })}
          onOpen={() => onOpen(id)}
          shift={id}
        />
      ) : (
        <CardTarget label={label} href={draftHref} />
      )}
      <span className="font-semibold text-base">{shift.name}</span>
      <span className="text-ink-2 text-sm">{timeRange(words, shift)}</span>
      {names.length > 0 ? (
        <>
          <AvatarStack people={people} className="mt-0.5" />
          <span className="text-ink-2 text-sm">{firstNames(names)}</span>
        </>
      ) : (
        <span className="text-ink-2 text-sm">{t("nobody")}</span>
      )}
      {mine ? (
        <span className="font-semibold text-sm">{t("yours")}</span>
      ) : null}
      {role ? <span className="text-ink-2 text-sm">{role}</span> : null}
      {request ? (
        <span className="text-sm">
          {request.status === "taken"
            ? tb("givingTaken", {
                name: firstNameOf(nameOf(words, data, request.takenBy)),
                form: formOf(data, request.takenBy),
              })
            : tb("givingOpen")}
        </span>
      ) : outcome ? (
        <span className="text-sm">
          {tb(outcome === "declined" ? "givingDeclined" : "givingRemoved")}
        </span>
      ) : null}
      {canTake ? (
        <span className="font-semibold text-sm">{tb("canTake")}</span>
      ) : null}
      {tookIt ? <span className="text-sm">{tb("tookIt")}</span> : null}
      {manager && awayOnShift(words, data, shift).length > 0 ? (
        <span className="font-medium text-sm text-warning">
          {build("awayOnShift", {
            names: awayOnShift(words, data, shift).join(", "),
          })}
        </span>
      ) : null}
      {/* A shift that is over takes nobody: nothing to say it lacks. */}
      {manager && !hasEnded(data, shift) ? (
        <div>
          <CoverageBadge shift={shift} />
        </div>
      ) : null}
    </section>
  );
}
