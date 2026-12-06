"use client";

import { weekdayOf } from "@domain/availability";
import { dayMonth, WEEKDAY_KEYS } from "@domain/availability-form";
import { firstShown, firstShownOfBoth } from "@domain/first-shown";
import { displayIsraeliMobile } from "@domain/phone";
import { Avatar, AvatarStack } from "@ui/avatar";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card, CardText } from "@ui/card";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { Spinner } from "@ui/spinner";
import { useFocusWhenGone } from "@ui/use-focus-after";
import { Check, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { HeroChip } from "../hero-chip";
import {
  type TeamAnswers as Answers,
  type MissingPerson,
  type Moment,
  type SentPerson,
  type TeamAnswersPack,
  unpackTeamAnswers,
} from "./team-answers-pack";

type T = ReturnType<typeof useTranslations<"app">>;
type Sent = SentPerson;
type Missing = MissingPerson;
type ViewProps = { t: T; team: Answers };

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;
const weekday = (t: T, date: string) =>
  t(`availability.weekdays.${WEEKDAY_KEYS[weekdayOf(date)] ?? "sun"}`);

/** A hairline between rows, starting at the text beside the avatar. */
const rowLine =
  "relative not-first:before:absolute not-first:before:end-0 not-first:before:start-[68px] not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-['']";

/**
 * Drawn at first in each list and in the table; the rest one press away,
 * from the copy the page already holds. Past the pilot's 20 to 40 people: a
 * list of up to 41 is drawn whole (`firstShown`).
 */
export const FIRST_SHOWN = 40;

/** Where the focus goes once a press drew a row: its copy on screen. */
export const rowTarget = (id: string) =>
  `[data-team-row="${id.replace(/["\\]/g, "\\$&")}"]`;

/**
 * A list's window: closed until pressed, then open for as long as the screen
 * is kept; busy while the rest are drawn. Each shape has its own, so a press
 * on a phone never draws the table its width hides.
 */
function useShowRest() {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return { open, showing, show: () => start(() => setOpen(true)) };
}

/** Day, date and time of a moment the server read in the business's zone. */
const momentWords = (t: T, m: Moment) => ({
  day: weekday(t, m.date),
  date: dayMonth(m.date),
  time: m.time,
});

/**
 * Who has not sent next week's availability, with a way to call them, and
 * what everyone else sent, drawn in the browser from one compact copy of
 * the week (`TeamAnswersPack`, the heavy pages, step 3): the hero, the
 * phone's and the tablet's two lists, and the desktop's table with a column
 * per day, every shape from the same people read back once. Phone: the hero
 * with the missing people lifted over it, and the answers under that;
 * tablet: the same two in two columns; desktop: one table. A list of more
 * than 41 draws its first 40 and a press under them for the rest, and the
 * table as many as the two lists together, everyone who hasn't sent first
 * (`ShowRest`). The words are the business's, from the app's provider.
 * Nothing here depends on the copy's identity (nothing is approved or
 * refused), so reading it back once a copy is enough.
 */
export function TeamAnswers({ pack }: { pack: TeamAnswersPack }) {
  const team = useMemo(() => unpackTeamAnswers(pack), [pack]);
  const t = useTranslations("app");
  const view = { t, team };
  const hasTeam = team.counts.sent + team.counts.missing > 0;
  return (
    <div className="grid gap-7 md:grid-cols-2 md:items-start md:gap-6 xl:grid-cols-1">
      <div className="flex min-w-0 flex-col">
        <Hero {...view} />
        {hasTeam ? <MissingList {...view} /> : null}
      </div>
      {hasTeam ? (
        <>
          <SentList {...view} />
          <Everyone {...view} />
        </>
      ) : null}
    </div>
  );
}

const personName = (t: T, name: string | null) => name ?? t("team.noName");

function Hero({ t, team }: ViewProps) {
  const { sent, missing } = team.counts;
  const total = sent + missing;
  const due = t.rich("availability.team.due", {
    ...momentWords(t, team.due),
    ltr,
  });
  const lifted = total > 0;
  return (
    <Card
      tone="hero"
      padding="lg"
      className={cn(
        "flex flex-col",
        lifted ? "pb-[4.25rem] xl:pb-5" : undefined,
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-base">
          {t("availability.team.heroLabel")}
        </span>
        {total === 0 ? null : missing > 0 ? (
          <HeroChip>
            {t("availability.team.missing.count", { count: missing })}
          </HeroChip>
        ) : (
          <HeroChip icon={<Check aria-hidden="true" />}>
            {t("availability.team.entry.allSent")}
          </HeroChip>
        )}
      </div>
      <div className="mt-3 flex items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="font-bold text-2xl">
            {total === 0
              ? t("availability.team.noTeam")
              : t("availability.team.progress", { sent, total })}
          </p>
          <p className="text-base">
            {total === 0 ? t("availability.team.noTeamHint") : due}
          </p>
        </div>
        {missing > 0 ? (
          <AvatarStack
            size="md"
            max={6}
            people={team.missing.map((m) => ({
              name: personName(t, m.name),
              photo: m.photo,
            }))}
            className="hidden shrink-0 xl:flex"
          />
        ) : null}
      </div>
      {total > 0 ? (
        <div aria-hidden="true" className="mt-4 flex gap-1">
          {team.sent.map((s) => (
            <span
              key={s.userId}
              className="h-1.5 min-w-0 flex-1 rounded-full bg-accent-ink"
            />
          ))}
          {team.missing.map((m) => (
            <span
              key={m.userId}
              className="h-1.5 min-w-0 flex-1 rounded-full bg-accent-ink/30"
            />
          ))}
        </div>
      ) : null}
    </Card>
  );
}

/**
 * A way to call someone: the icon alone in a list, whose row shows the number
 * already, or the number beside it in the table.
 */
function CallLink({
  t,
  person,
  showNumber = false,
}: {
  t: T;
  person: Missing;
  showNumber?: boolean;
}) {
  if (!person.phone) return null;
  const name = personName(t, person.name);
  const number = displayIsraeliMobile(person.phone);
  const call = t("availability.team.call", { name });
  return (
    <a
      href={`tel:${person.phone}`}
      // With the number showing, the name starts with it, as it reads, and
      // the words need no tooltip; the phone alone has one.
      aria-label={
        showNumber ? t("availability.team.callNumber", { number, name }) : call
      }
      title={showNumber ? undefined : call}
      className={cn(
        "pressable inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-full bg-accent-soft text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&_svg]:size-5",
        showNumber && "w-auto ps-3.5 pe-4 font-medium text-base",
      )}
    >
      <Phone aria-hidden="true" />
      {showNumber ? <span dir="ltr">{number}</span> : null}
    </a>
  );
}

function roleAndPhone(t: T, person: Missing) {
  return (
    <>
      {t(`team.roles.${person.role}`)}
      {person.phone ? (
        <>
          {" · "}
          <span dir="ltr" className="whitespace-nowrap">
            {displayIsraeliMobile(person.phone)}
          </span>
        </>
      ) : null}
    </>
  );
}

function MissingList({ t, team }: ViewProps) {
  const { missing } = team;
  const { open, showing, show } = useShowRest();
  const w = firstShown(missing, open, FIRST_SHOWN);
  const title = t("availability.team.missing.title");
  const lift = "relative z-10 mx-3 -mt-11 xl:hidden";
  if (missing.length === 0) {
    return (
      <Card tone="float" className={cn(lift, "flex items-center gap-3")}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success-soft text-success [&_svg]:size-5">
          <Check aria-hidden="true" />
        </span>
        <span className="min-w-0 font-medium">
          {t("availability.team.missing.empty")}
        </span>
      </Card>
    );
  }
  return (
    <ListGroup className={cn(lift, "shadow-float")}>
      <h2 className="px-4 pt-3.5 pb-1 font-bold text-md">{title}</h2>
      <ul aria-label={title}>
        {w.shown.map((m) => (
          <li key={m.userId} className={rowLine} data-team-row={m.userId}>
            <ListRow
              leading={<Avatar name={personName(t, m.name)} photo={m.photo} />}
              title={personName(t, m.name)}
              subtitle={roleAndPhone(t, m)}
              trailing={<CallLink t={t} person={m} />}
            />
          </li>
        ))}
      </ul>
      {w.firstHidden ? (
        <ShowRest
          which="missing"
          label={t("availability.team.missing.showRest", { count: w.hidden })}
          firstHidden={w.firstHidden.userId}
          showing={showing}
          onShow={show}
        />
      ) : null}
    </ListGroup>
  );
}

/**
 * A day's ranges, each reading left to right: "09:00–17:00, 19:00–23:00"
 * in a line, or one under another when `stacked`.
 */
function Ranges({
  person,
  day,
  stacked = false,
}: {
  person: Sent;
  day: string;
  stacked?: boolean;
}) {
  const ranges = person.answer.ranges.filter((r) => r.day === day);
  return ranges.map((r, i) => (
    <span key={r.start} className={stacked ? "block" : undefined}>
      {i > 0 && !stacked ? ", " : null}
      <span dir="ltr" className="whitespace-nowrap">
        {r.start}–{r.end}
      </span>
    </span>
  ));
}

function SentAt({ t, person }: ViewProps & { person: Sent }) {
  return t.rich("availability.team.sentAt", {
    ...momentWords(t, person.sent),
    ltr,
  });
}

function LateBadge({ t, late }: { t: T; late: boolean }) {
  return late ? (
    <Badge tone="warning" className="whitespace-nowrap">
      {t("availability.team.late")}
    </Badge>
  ) : null;
}

function Note({
  t,
  note,
  className,
}: {
  t: T;
  note: string | null;
  className?: string;
}) {
  return note ? (
    <span
      className={cn(
        "block rounded-control bg-surface-2 px-3 py-2 text-sm [overflow-wrap:anywhere]",
        className,
      )}
    >
      {t("availability.team.note", { note })}
    </span>
  ) : null;
}

function SentList(view: ViewProps) {
  const { t, team } = view;
  const { sent, counts } = team;
  const { open, showing, show } = useShowRest();
  const w = firstShown(sent, open, FIRST_SHOWN);
  const title = t("availability.team.sent.title");
  return (
    <PageSection
      title={title}
      className="xl:hidden"
      action={
        <span className="text-base text-ink-2">
          {t("availability.team.sent.count", { count: counts.sent })}
        </span>
      }
    >
      {sent.length === 0 ? (
        <Card padding="lg">
          <CardText>
            {t.rich("availability.team.sent.empty", {
              ...momentWords(t, team.due),
              ltr,
            })}
          </CardText>
        </Card>
      ) : (
        <ListGroup>
          <ul aria-label={title}>
            {w.shown.map((s) => (
              <li
                key={s.userId}
                className={cn(rowLine, "flex flex-col gap-2 px-4 py-3")}
                data-team-row={s.userId}
              >
                <div className="flex items-center gap-3">
                  <Avatar name={personName(t, s.name)} photo={s.photo} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{personName(t, s.name)}</span>
                    <span className="text-ink-2 text-sm">
                      <SentAt {...view} person={s} />
                    </span>
                  </span>
                  <LateBadge t={t} late={s.late} />
                </div>
                <div className="flex flex-col gap-2 ps-[3.25rem]">
                  {s.days.length === 0 ? (
                    <p className="text-base text-ink-2">
                      {t("availability.team.noHours")}
                    </p>
                  ) : (
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-0.5 text-base">
                      {s.days.map((day) => (
                        <div key={day} className="contents">
                          <dt className="text-ink-2">
                            {weekday(t, day)} {dayMonth(day)}
                          </dt>
                          <dd className="font-medium">
                            <Ranges person={s} day={day} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <Note t={t} note={s.answer.note} />
                </div>
              </li>
            ))}
          </ul>
          {w.firstHidden ? (
            <ShowRest
              which="sent"
              label={t("availability.team.sent.showRest", { count: w.hidden })}
              firstHidden={w.firstHidden.userId}
              showing={showing}
              onShow={show}
            />
          ) : null}
        </ListGroup>
      )}
    </PageSection>
  );
}

const th = "px-1 py-3 text-start align-bottom font-medium text-ink-2 text-sm";
const td = "border-line border-t px-1 py-3 align-middle";
const rowHead = cn(
  "relative py-3 ps-4 pe-3 text-start align-middle font-normal",
  "before:absolute before:end-0 before:start-[68px] before:top-0 before:h-px before:bg-line before:content-['']",
);

function Person({ name, subtitle }: { name: string; subtitle: ReactNode }) {
  return (
    <span className="flex min-w-48 items-center gap-3">
      <Avatar name={name} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium text-md">{name}</span>
        <span className="text-ink-2 text-sm">{subtitle}</span>
      </span>
    </span>
  );
}

function Everyone(view: ViewProps) {
  const { t, team } = view;
  const { open, showing, show } = useShowRest();
  // As many as the two lists draw together, everyone who hasn't sent first:
  // the rows a press adds start right under the last one drawn.
  const w = firstShownOfBoth(team.missing, team.sent, open, FIRST_SHOWN);
  const title = t("availability.team.everyone");
  return (
    <PageSection title={title} className="hidden xl:flex">
      <div className="overflow-x-auto rounded-card bg-surface shadow-card">
        <table className="w-full border-separate border-spacing-0">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col" className={cn(th, "ps-[68px]")}>
                {t("availability.team.columns.name")}
              </th>
              <th scope="col" className={th}>
                {t("availability.team.columns.status")}
              </th>
              {team.dates.map((day) => (
                <th key={day} scope="col" className={cn(th, "text-center")}>
                  <span className="text-ink">{weekday(t, day)}</span>
                  <span className="block font-normal">{dayMonth(day)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {w.a.map((m) => (
              <tr key={m.userId}>
                <th scope="row" className={rowHead} data-team-row={m.userId}>
                  <Person
                    name={personName(t, m.name)}
                    subtitle={t(`team.roles.${m.role}`)}
                  />
                </th>
                <td className={td}>
                  <Badge tone="warning" className="whitespace-nowrap">
                    {t("availability.team.notSent")}
                  </Badge>
                </td>
                <td colSpan={team.dates.length} className={cn(td, "ps-3")}>
                  <CallLink t={t} person={m} showNumber />
                </td>
              </tr>
            ))}
            {w.b.map((s) => (
              <tr key={s.userId}>
                <th scope="row" className={rowHead} data-team-row={s.userId}>
                  <Person
                    name={personName(t, s.name)}
                    subtitle={t(`team.roles.${s.role}`)}
                  />
                  <Note t={t} note={s.answer.note} className="ms-[52px] mt-2" />
                </th>
                <td className={cn(td, "text-ink-2 text-sm")}>
                  <span className="flex flex-col items-start gap-1">
                    <span className="text-balance">
                      <SentAt {...view} person={s} />
                    </span>
                    <LateBadge t={t} late={s.late} />
                  </span>
                </td>
                {team.dates.map((day) =>
                  s.days.includes(day) ? (
                    <td key={day} className={cn(td, "text-center text-sm")}>
                      <span className="block rounded-[10px] bg-accent-soft px-0.5 py-1.5 font-medium">
                        <Ranges person={s} day={day} stacked />
                      </span>
                    </td>
                  ) : (
                    <td key={day} className={cn(td, "text-center text-ink-2")}>
                      <span aria-hidden="true">–</span>
                      <span className="sr-only">
                        {t("availability.team.noHoursDay")}
                      </span>
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {w.firstHidden ? (
          <ShowRest
            which="everyone"
            label={
              // What the press adds: answers, people who haven't sent, or both.
              w.hiddenA === 0
                ? t("availability.team.sent.showRest", { count: w.hidden })
                : w.hiddenA === w.hidden
                  ? t("availability.team.missing.showRest", { count: w.hidden })
                  : t("availability.team.showEveryone", {
                      count: w.hidden,
                      missing: w.hiddenA,
                    })
            }
            firstHidden={w.firstHidden.userId}
            showing={showing}
            onShow={show}
          />
        ) : null}
      </div>
      {team.sent.length === 0 ? (
        <p className="px-1 text-ink-2 text-sm">
          {t.rich("availability.team.sent.empty", {
            ...momentWords(t, team.due),
            ltr,
          })}
        </p>
      ) : null}
    </PageSection>
  );
}

/**
 * The press under a list's first rows that draws the rest, with how many,
 * in the list's own card. Pressed, it is busy at once, and the rest are
 * drawn in a transition, from the copy the page holds, with no request.
 * Gone with the focus in it (a keyboard's or a screen reader's press), the
 * focus goes on to the first row it drew, where it was (the copy of that row
 * in the shape on screen), else the page's title. Busy while it draws, it
 * keeps the focus, as step 2's press does: `aria-disabled`, not `disabled`
 * (Button's `loading`), which would drop the focus to the page until the
 * rest are drawn; a press meanwhile does nothing. A part of its own, so it
 * watches the focus from whenever it appears. Nothing folds again, so no
 * `aria-expanded`. Exported for its test.
 */
export function ShowRest({
  which,
  label,
  firstHidden,
  showing,
  onShow,
}: {
  which: "missing" | "sent" | "everyone";
  label: string;
  /** The first person behind the press, whose row takes the focus. */
  firstHidden: string;
  showing: boolean;
  onShow: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [rowTarget(firstHidden)]);
  return (
    <div className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
      <Button
        ref={button}
        variant="ghost"
        className="w-full"
        data-team-more={which}
        aria-disabled={showing || undefined}
        aria-busy={showing || undefined}
        onClick={() => {
          if (!showing) onShow();
        }}
      >
        {showing ? <Spinner /> : null}
        {label}
      </Button>
    </div>
  );
}
