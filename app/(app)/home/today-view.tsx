import { instantIn, weekdayOf } from "@domain/availability";
import { dayMonth, WEEKDAY_KEYS } from "@domain/availability-form";
import type { FileReview } from "@domain/file-holders";
import type { FirstStepsData } from "@domain/first-steps";
import type { ModuleNavEntry, Role } from "@domain/modules";
import { firstNameOf } from "@domain/people";
import { formArg } from "@domain/profile";
import {
  BUILDER_PATH,
  builderHref,
  runningFirst,
  runningGaps,
  shiftEnded,
} from "@domain/running-week";
import {
  changesWeek,
  type ScheduledShift,
  scheduleGaps,
  shiftsByDay,
  stillNeeded,
} from "@domain/schedule";
import { timeIn } from "@domain/shabbat";
import {
  approvalsFor,
  decidesSwap,
  myRequestFor,
  offersFor,
  outcomeOnShift,
  toApprove,
} from "@domain/swaps";
import type { Team } from "@domain/team";
import {
  availabilityStatus,
  type BusinessClock,
  clockAt,
  dayPart,
  nextShift,
  shiftPhase,
  shiftWhen,
  type TodayTile,
  tileNeedsAction,
  todayTiles,
} from "@domain/today";
import { Ambient } from "@ui/ambient";
import { Avatar, type AvatarPerson, AvatarStack } from "@ui/avatar";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card, CardText, CardTitle } from "@ui/card";
import { cn } from "@ui/cn";
import { BADGE_MOST, IconButton } from "@ui/icon-button";
import { ListGroup, ListRow } from "@ui/list-row";
import { NavDrawerButton } from "@ui/nav-drawer-button";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { PersonAvatar } from "@ui/person-row";
import { Tile, type TileProps } from "@ui/tile";
import {
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  Repeat,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import Link from "next/link";
import { getFormatter } from "next-intl/server";
import type { ReactNode } from "react";
import type { SignOutAction } from "@/app/sign-out-form";
import type { Businesses } from "../businesses";
import type { CalendarToday } from "../calendar/calendar";
import type { ChatHomeData } from "../chat/chat";
import { confirmDocumentAction } from "../chat/documents/actions";
import type { DocumentsTodayData } from "../chat/documents/document-screen-types";
import { TodayDocuments } from "../chat/documents/today-documents";
import { TodayChat } from "../chat/today-chat";
import type { LockAction, StationHome } from "../clock/station/station-types";
import type { ListsHomeData } from "../lists/list-types";
import { TodayLists } from "../lists/today-lists";
import { disputeBankChangeAction } from "../me/file/actions";
import { completeHref } from "../me/file/file-parts";
import type { FileToday, FileTodayActions } from "../me/file/file-types";
import type { ModeRow } from "../mode-rows";
import { moduleIcons } from "../module-icons";
import {
  PushAskToday,
  type TodayPushAsk,
} from "../notifications/push-ask-today";
import type {
  AvailabilityWeek,
  PublishedSchedule,
  ScheduleBuildWeek,
  TeamAvailabilityWeek,
} from "../schedule/week";
import { type AppWording, type Translator, translator } from "../wording";
import { BankChangeCard } from "./bank-change-card";
import { FileReviewsSection } from "./file-reviews";
import { FirstStepsCard } from "./first-steps-card";
import { MyBusinesses } from "./my-businesses";
import { RefreshOnReturn } from "./refresh-on-return";
import { StationCard } from "./station-card";
import { todayFilePart } from "./today-file";
import { FileTodayCard } from "./today-file-card";

/** What the schedule module brings to Today; null when it is off. */
export type TodaySchedule = {
  published: PublishedSchedule;
  availability: AvailabilityWeek;
  /**
   * The person builds the schedule (`buildsSchedule`: owners and managers by
   * default, whoever an owner raised; the roles plan's R3): the business's
   * next shift, the requests to decide and the team's tiles are theirs.
   */
  builds: boolean;
  /**
   * They publish it too (`publishesSchedule`). Without it a published week
   * is only read on the builder, so nothing here sends them to fill it, and
   * they decide only colleagues' requests (`decidesSwap`).
   */
  publishes: boolean;
  /** Whoever builds the schedule only, like `build` and `running`. */
  teamAvailability: TeamAvailabilityWeek | null;
  /** Next week as its builder builds it. */
  build: ScheduleBuildWeek | null;
  /**
   * The week running now as the manager builds it, once someone built it
   * (`currentRunningBuild`): what it still lacks comes first (Orel's answer
   * 6 of 15 November 2026).
   */
  running: ScheduleBuildWeek | null;
};

export type TodayData = {
  /** ISO timestamp of the moment the screen is read. */
  now: string;
  timeZone: string;
  /** The person's full name, if they have one yet. */
  name: string | null;
  /** Their photo (`profilePhotoSrc`), or null for initials. */
  photo: string | null;
  role: Role;
  businessName: string;
  /** From `moduleWidgets`: what the enabled modules bring for this role. */
  widgets: ModuleNavEntry[];
  /**
   * Where the person stands on the clock, when they are at work: their own
   * shift open over 24 hours as one that needs fixing (`ownOverdue`).
   */
  clockLine?:
    | { kind: "working" | "break"; at: string }
    | { kind: "ownOverdue" }
    | { kind: "overdue"; count: number }
    | { kind: "confirm"; count: number }
    | null;
  schedule: TodaySchedule | null;
  /** Today's events, for the calendar's row; null leaves its own words. */
  calendar?: CalendarToday | null;
  /**
   * The team, for whoever sees it (`canSeeTeam`: team.view, the roles plan's
   * R6; owners and managers by default); null for anyone else.
   */
  team: Team | null;
  /**
   * Whether the person opens the management page: they hold manage.view
   * (`manageReach`; owners and managers by default, the roles plan's R7).
   */
  manage: boolean;
  /** The bell and how many lines are unread; null when there is none. */
  bell?: { unread: number } | null;
  /** What lists bring to Today; null when they are off or out of reach. */
  lists?: ListsHomeData | null;
  /** What chat brings to Today (C3); null when it is off or out of reach. */
  chat?: ChatHomeData | null;
  /**
   * What documents bring (chat C7): those waiting for the person's "קראתי",
   * and for the office what came that nobody there opened.
   */
  documents?: DocumentsTodayData | null;
  /**
   * This device is one of the business's running clock stations, and someone
   * is signed in on it (`currentStationHome`): whoever edits the clock locks
   * it again, anyone else signs out when done. Null anywhere else.
   */
  station?: StationHome | null;
  /**
   * The owner's first steps (`currentFirstSteps`): only an owner of a real
   * business has them, until every step counted is done or they hid them on
   * this device; the team viewing as the owner reads them. Null for anyone
   * else.
   */
  firstSteps?: FirstStepsData | null;
  /**
   * The modes the person is in (waiter mode, P4: `currentModeRows`): a card
   * near the top while it is open to them (on a shift, taking orders), a
   * quiet row otherwise. A module with a mode shows nothing on Home for
   * anyone it has none for.
   */
  modes?: ModeRow[];
  /**
   * The person's own hiring file (H5b: `currentFileToday`): how much is
   * missing, for its card while anything is (never an owner's), and the
   * account's change while Today tells it. Null with the module off, off
   * the staff, viewing as a role, or when it couldn't be read.
   */
  file?: FileToday | null;
  /**
   * The staff's accounts to look at, for an owner who holds the files
   * (H6b-1: `currentFileReviews`), drawn with the team's names: none for
   * anyone else, in a view, or when the read failed.
   */
  reviews?: FileReview[] | null;
  /**
   * Who on the staff is away today, and until when (known issue 19), for
   * whoever builds the schedule or edits the clock: never why. `links`: the
   * rows lead to their hours, for whoever edits the clock. Null for anyone
   * else, or with the clock off.
   */
  away?: TodayAway | null;
  /**
   * The offer of notifications on the phone (closing the pilot, PR 6:
   * `currentPushAsk`), for everyone, until this device has them or they
   * said "לא עכשיו"; the twin's state on /design/shell. Null in a demo
   * business, viewing as someone, with the module off or push not set up.
   * Never drawn on the business's clock station, which isn't the person's
   * device.
   */
  pushAsk?: TodayPushAsk | null;
};

/** Who is away today, as Today lists them. */
export type TodayAway = {
  rows: { userId: string; name: string | null; until: string }[];
  links: boolean;
};

type T = Translator<"app">;
type Format = Awaited<ReturnType<typeof getFormatter>>;
/** A route in the app, or in the demo when it runs under /design/shell. */
type Path = (to: string) => string;
type ViewProps = {
  t: T;
  path: Path;
  clock: BusinessClock;
  role: Role;
  schedule: TodaySchedule;
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;
/** What the calendar's row says: today's next event and how many more. */
const calendarLine = (t: T, { next, count }: CalendarToday): ReactNode => {
  if (!next) return t("calendar.today.none");
  const first = next.startsAt
    ? t.rich("calendar.today.one", {
        ltr,
        title: next.title,
        time: next.startsAt,
      })
    : t("calendar.today.oneAllDay", { title: next.title });
  return count > 1
    ? t.rich("calendar.today.more", { first: () => first, count: count - 1 })
    : first;
};
const weekday = (t: T, date: string) =>
  t(`availability.weekdays.${WEEKDAY_KEYS[weekdayOf(date)] ?? "sun"}`);
const allShifts = ({ thisWeek, nextWeek }: PublishedSchedule) => [
  ...thisWeek.shifts,
  ...nextWeek.shifts,
];
/**
 * The requests the person still approves, by shift time: every one for
 * whoever publishes the schedule, colleagues' only for someone who builds it
 * without publishing (`decidesSwap`). One whose shift has begun can't be
 * approved any more.
 */
const approvalsHere = (schedule: TodaySchedule, now: string) => {
  const { published } = schedule;
  const decider = { userId: published.userId, publishes: schedule.publishes };
  return toApprove(
    approvalsFor(
      published.swaps,
      allShifts(published),
      new Date(now),
      published.timeZone,
    ),
  ).filter((approval) => decidesSwap(approval.swap, decider));
};
/** As `nameOf` on the shift screens: someone who left reads as such. */
const nameIn = (t: T, published: PublishedSchedule, userId: string) => {
  const person = published.people.find((p) => p.userId === userId);
  return person ? (person.name ?? t("shifts.noName")) : t("shifts.former");
};
const photoIn = (published: PublishedSchedule, userId: string | null) =>
  published.people.find((p) => p.userId === userId)?.photo ?? null;
/** How the app writes about them, for an ICU `select`. */
const formIn = (published: PublishedSchedule, userId: string | null) =>
  formArg(published.people.find((p) => p.userId === userId)?.addressForm);
/** Someone as an avatar shows them: their name and their photo. */
const personIn = (t: T, published: PublishedSchedule, userId: string) => ({
  name: nameIn(t, published, userId),
  photo: photoIn(published, userId),
});

/**
 * What the week running now still lacks, in places, and where its builder
 * builds the schedule: this week's builder while a shift still to start in
 * it lacks someone, or while it waits to be published (Orel's answer 6 of 15
 * November 2026: what is nearer first; `runningFirst`), next week's
 * otherwise. Someone who builds without publishing only reads the week once
 * it is published (`changesWeek`): nothing of it is theirs to fill, so it
 * lacks nothing for them and they build next week's.
 */
function runningOf(schedule: TodaySchedule, now: string) {
  const { running, published } = schedule;
  const at = new Date(now);
  const fills = changesWeek(schedule.publishes, {
    published: Boolean(running?.publishedAt),
  });
  return {
    places: fills ? runningGaps(running, at, published.timeZone).people : 0,
    href:
      fills && running && runningFirst(running, at, published.timeZone)
        ? builderHref(running.week.start)
        : BUILDER_PATH,
  };
}

/**
 * Today: what is next for the person and what needs them. Each enabled module
 * brings its part (`moduleWidgets`), so a module that is off disappears.
 * Scheduling brings the hero, the requests, the tiles and who works today; a
 * module with nothing to say yet keeps one quiet row, and its own part takes
 * the row's place when the module is built.
 *
 * One layout that changes shape. Phone: one thing under the other, tiles in a
 * row that scrolls. Tablet: the hero beside the tiles, each list across the
 * width in two columns. Desktop: the same with the lists under the tiles, and
 * today's shifts side by side. The avatar by the greeting leads to the
 * person's profile, where signing out is; on the business's clock station a
 * small card under the greeting says the device is the business's, with its
 * lock or a sign-out (`StationCard`). Someone in more than one business
 * (payroll P3b) has them listed last, on phones and tablets, to switch
 * between. An owner of a business still being set up has its first steps
 * under the greeting, the screen's one accent card, on the same columns as
 * what is under it. The hiring file (H5b) has two cards there: its account's
 * change for 14 days, and, while anything is missing, the way to complete it
 * (the accent, unless the first steps or an open mode hold it), which then
 * leaves a quiet row saying the file is complete. Under the hero (with none,
 * after the rest), for everyone, a quiet card offers notifications on the
 * phone until this device has them or the person says "לא עכשיו"
 * (`PushAskToday`, closing the pilot, PR 6): only the browser can say it
 * comes, after Today is drawn, so nothing above it moves. Never on the
 * business's clock station. `base` prefixes links for the demo,
 * which also renders this with mock data on /design/shell.
 */
export async function TodayView({
  data,
  wording,
  businesses,
  base = "",
  hideFirstStepsUrl,
  lockStation,
  lockClearsDevice,
  signOut,
  fileActions,
  fileQuery,
}: {
  data: TodayData;
  /** The business's words; the app's own on the demo. */
  wording: AppWording;
  /** The businesses to switch between, for someone in more than one. */
  businesses?: Businesses | null;
  base?: string;
  /**
   * Where hiding the first steps is sent: /home/first-steps, or the demo's
   * stand-in, which keeps nothing.
   */
  hideFirstStepsUrl: string;
  /**
   * Locking the station again from its card (`data.station`):
   * `lockDeviceAction`, or the demo's stand-in, which signs nobody out.
   */
  lockStation: LockAction;
  /**
   * Whether that lock clears waiter mode's records on the device (P7):
   * false on the demo, whose lock locks nothing.
   */
  lockClearsDevice?: boolean;
  /**
   * Signing out from the station's card (`data.station`): `signOut`, or the
   * demo's stand-in, which goes to the station's twin.
   */
  signOut: SignOutAction;
  /**
   * The bank change's "לא שיניתי" and "אני שיניתי": the file's own action,
   * bound to its business, and /home/bank-seen, by default; the demo's
   * stand-ins, which keep nothing.
   */
  fileActions?: FileTodayActions;
  /**
   * The demo's: the state of the file its card and row tell
   * (`state=later`), carried to the file's twin, which keeps nothing. None
   * in the app.
   */
  fileQuery?: string;
}) {
  const t = translator(wording, "app");
  const tm = translator(wording, "modules");
  const format = await getFormatter();
  const clock = clockAt(new Date(data.now), data.timeZone);
  const path: Path = (to) => `${base}${to}`;
  const part = dayPart(clock.time);
  const schedule = data.widgets.some((w) => w.key === "scheduling")
    ? data.schedule
    : null;
  const lists =
    data.widgets.some((w) => w.key === "lists") && data.lists
      ? data.lists
      : null;
  const chat =
    data.widgets.some((w) => w.key === "chat") && data.chat ? data.chat : null;
  // Documents are chat's (private.documents_on). Their part is drawn with
  // something waiting only, but stays mounted with chat's: once the last
  // "קראתי ואישרתי" is given there, it says so and keeps the focus.
  const documents =
    data.widgets.some((w) => w.key === "chat") && data.documents
      ? data.documents
      : null;
  const documentsWaiting =
    documents !== null &&
    (documents.toConfirm.length > 0 || documents.waiting.length > 0);
  // A mode open to the person is a card; one waiting for their shift, or
  // only preparing, a quiet row in its place.
  const modes = data.modes ?? [];
  const modeCards = modes.filter((mode) => mode.open);
  const modeRow = (key: string) =>
    modes.find((mode) => mode.key === key && !mode.open);
  // The hiring file's part: its card while anything is missing, for anyone
  // counted (an owner isn't), else its quiet row. One accent a screen: the
  // first steps or an open mode keep it.
  const filePart = todayFilePart({
    widgets: data.widgets,
    file: data.file,
    accentTaken: Boolean(data.firstSteps) || modeCards.length > 0,
  });
  const file = filePart.file;
  const fileCard = filePart.card !== null;
  const bankActions: FileTodayActions | null = file?.bank
    ? (fileActions ?? {
        dispute: disputeBankChangeAction.bind(null, file.businessId),
        seenUrl: "/home/bank-seen",
      })
    : null;
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    });
  // Modules with a part of their own aren't quiet rows, and a mode's row
  // stands for its module, or nothing does.
  const quiet = data.widgets.filter(
    (w) =>
      w.key !== "scheduling" &&
      !(w.key === "lists" && lists) &&
      !(w.key === "chat" && chat) &&
      !(w.key === "employee_files" && fileCard) &&
      (!w.mode || modeRow(w.key) !== undefined),
  );
  const view = schedule ? { t, path, clock, role: data.role, schedule } : null;
  // Notifications on the phone offered: only the browser can say whether
  // the card comes, a moment after Today is drawn, so it comes under the
  // hero, or with none after the rest: nothing above it moves, and what
  // comes after it moves down as it comes.
  const pushAsk =
    data.pushAsk && !data.station ? (
      <PushAskToday
        ask={data.pushAsk}
        settingsHref={path("/notifications/settings")}
        className={view ? "mt-6" : undefined}
      />
    ) : null;
  // Chat's part, then lists', one under the other where lists' part was:
  // what waits for the person's "קראתי" first.
  const listsPart = (className?: string) =>
    lists || chat || documentsWaiting ? (
      <div className={cn("flex min-w-0 flex-col gap-6", className)}>
        {chat ? <TodayChat data={chat} wording={wording} path={path} /> : null}
        {documents ? (
          <TodayDocuments
            data={documents}
            base={path("/chat/documents")}
            confirm={confirmDocumentAction.bind(null, documents.business)}
          />
        ) : null}
        {lists ? (
          <TodayLists data={lists} wording={wording} path={path} />
        ) : null}
      </div>
    ) : null;

  /** The quiet lists at the end: modules with no part of their own yet, the team, the management page. */
  const rest = (className?: string) =>
    quiet.length > 0 || data.team || data.manage ? (
      <div className={cn("grid min-w-0 gap-6 md:grid-cols-2", className)}>
        {quiet.length > 0 ? (
          <PageSection title={t("home.modulesTitle")}>
            <ListGroup>
              {quiet.map((widget) => {
                const row = modeRow(widget.key);
                return row ? (
                  <ListRow
                    key={widget.key}
                    href={row.href}
                    leading={moduleIcons[row.icon]}
                    title={row.title}
                    subtitle={row.subtitle}
                  />
                ) : (
                  <ListRow
                    key={widget.key}
                    href={
                      // Hours waiting for approval are approved on the team's
                      // hours; the demo's file, in the state its row tells.
                      widget.key === "time_clock" &&
                      data.clockLine?.kind === "confirm"
                        ? path("/clock/team")
                        : widget.key === "employee_files" && fileQuery
                          ? `${path(widget.href)}?${fileQuery}`
                          : path(widget.href)
                    }
                    leading={moduleIcons[widget.icon]}
                    title={tm(`${widget.key}.name`)}
                    subtitle={
                      widget.key === "time_clock" && data.clockLine
                        ? data.clockLine.kind === "overdue"
                          ? t("clock.team.overdue.title", {
                              count: data.clockLine.count,
                            })
                          : data.clockLine.kind === "confirm"
                            ? t("clock.team.confirm.title", {
                                count: data.clockLine.count,
                              })
                            : data.clockLine.kind === "ownOverdue"
                              ? t("clock.todayLine.ownOverdue")
                              : t.rich(
                                  `clock.todayLine.${data.clockLine.kind}`,
                                  { time: data.clockLine.at, ltr },
                                )
                        : widget.key === "employee_files" && filePart.complete
                          ? t("home.file.complete")
                          : widget.key === "calendar" && data.calendar
                            ? calendarLine(t, data.calendar)
                            : tm(`${widget.key}.description`)
                    }
                  />
                );
              })}
            </ListGroup>
          </PageSection>
        ) : null}
        {data.team || data.manage ? (
          <PageSection title={t("home.manageTitle")}>
            <ListGroup>
              {data.team ? (
                <ListRow
                  href={path("/team")}
                  leading={<Users />}
                  title={t("team.title")}
                  // What waits on the viewer first: links to make, then
                  // invites sent and not yet taken.
                  subtitle={
                    data.team.counts.pending > 0
                      ? t("team.pending.count", {
                          count: data.team.counts.pending,
                        })
                      : data.team.counts.open > 0
                        ? t("team.invites.open", {
                            count: data.team.counts.open,
                          })
                        : t("team.members.count", {
                            count: data.team.counts.members,
                          })
                  }
                />
              ) : null}
              {data.manage ? (
                <ListRow
                  href={path("/manage")}
                  leading={<SlidersHorizontal />}
                  title={t("manage.row")}
                  subtitle={t("manage.rowSubtitle")}
                />
              ) : null}
            </ListGroup>
          </PageSection>
        ) : null}
      </div>
    ) : null;

  return (
    <div className="relative isolate">
      {/* On desktop the glow runs on under the sidebar, so it has no hard edge. */}
      <Ambient className="xl:-start-[17.5rem]" />
      <RefreshOnReturn />
      <PageBody>
        <div className="flex items-center gap-3">
          {/* Named by its picture: the initials are a monogram, not words. */}
          <Link
            href={path("/me")}
            title={t("me.open")}
            className="pressable shrink-0 rounded-full p-0.5 focus-visible:outline-2 focus-visible:outline-accent"
          >
            <PersonAvatar
              name={data.name}
              photo={data.photo}
              label={t("me.open")}
            />
          </Link>
          <div className="min-w-0 flex-1">
            <PageHeader
              menu={false}
              eyebrow={t("home.eyebrow", {
                date: format.dateTime(
                  instantIn(clock.date, "12:00", data.timeZone),
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: data.timeZone,
                  },
                ),
                business: data.businessName,
              })}
              title={
                data.name
                  ? t("home.greeting", { part, name: firstNameOf(data.name) })
                  : t("home.title")
              }
            />
          </div>
          {data.bell ? (
            <IconButton
              href={path("/notifications")}
              label={t("notifications.bell")}
              badge={{
                count: data.bell.unread,
                // The badge stops at "99+", and the name says the number shown.
                label:
                  data.bell.unread > BADGE_MOST
                    ? t("notifications.bellCountMore", { count: BADGE_MOST })
                    : t("notifications.bellCount", {
                        count: data.bell.unread,
                      }),
              }}
              icon={<Bell />}
              variant="ghost"
            />
          ) : null}
          <NavDrawerButton />
        </div>

        {data.station ? (
          <StationCard
            station={data.station}
            lock={lockStation}
            clearsDevice={lockClearsDevice}
            signOut={signOut}
            t={t}
          />
        ) : null}

        {data.firstSteps ? (
          <FirstStepsCard
            data={data.firstSteps}
            t={t}
            path={path}
            hideUrl={hideFirstStepsUrl}
          />
        ) : null}

        {file?.bank && bankActions ? (
          // A newer change is a card of its own: hidden for the last one
          // never hides it.
          <BankChangeCard
            key={file.bank.changedAt}
            bank={file.bank}
            business={file.businessName}
            businessId={file.businessId}
            actions={bankActions}
          />
        ) : null}

        {modeCards.map((mode) => (
          <ModeCard
            key={mode.key}
            mode={mode}
            // One accent a screen: the owner's first steps keep it (default 8).
            tone={data.firstSteps ? "flat" : "accent"}
          />
        ))}

        {data.reviews?.length && data.team ? (
          <FileReviewsSection
            t={t}
            reviews={data.reviews}
            members={data.team.members}
            path={path}
          />
        ) : null}

        {file && filePart.card ? (
          <FileTodayCard
            file={file}
            tone={filePart.card}
            t={t}
            day={day}
            href={completeHref(base, file.pension, fileQuery)}
          />
        ) : null}

        {view ? (
          <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:gap-x-8">
            <div className="min-w-0 xl:row-span-2">
              <NextShift {...view} format={format} now={data.now} />
              {pushAsk}
            </div>
            <Needs {...view} now={data.now} />
            {listsPart(
              "md:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-start-2",
            )}
            <WhoWorksToday {...view} now={data.now} away={data.away ?? null} />
            <AwayToday
              t={t}
              path={path}
              format={format}
              today={clock.date}
              away={data.away ?? null}
            />
            {rest(
              lists || chat || documentsWaiting
                ? "md:col-span-2"
                : "md:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-start-2",
            )}
          </div>
        ) : data.widgets.length > 0 ? (
          <div className="flex flex-col gap-6 md:gap-8">
            {/* With scheduling off, in the place of who works today. */}
            <AwayToday
              t={t}
              path={path}
              format={format}
              today={clock.date}
              away={data.away ?? null}
            />
            {listsPart("md:max-w-2xl")}
            {rest()}
          </div>
        ) : (
          <>
            <Card
              tone="flat"
              padding="lg"
              className="flex flex-col gap-2 md:max-w-xl"
            >
              <CardTitle as="h2">{t("home.empty.title")}</CardTitle>
              <CardText>{t("home.empty.body")}</CardText>
            </Card>
            {rest()}
          </>
        )}
        {view ? null : pushAsk}
        <MyBusinesses
          businesses={businesses}
          wording={wording}
          className="md:max-w-xl"
        />
      </PageBody>
    </div>
  );
}

/**
 * The hero and, for whoever builds the schedule, the first request floating
 * over it.
 */
function NextShift({
  t,
  path,
  clock,
  schedule,
  format,
  now,
}: ViewProps & { format: Format; now: string }) {
  const { published, availability } = schedule;
  const shifts = allShifts(published);
  const manager = schedule.builds;
  // Last night's shift can still be on in the first hours of the week.
  const ahead = [...published.overnight, ...shifts];
  const own = nextShift(ahead, clock, published.userId);
  // Someone who runs the place and is on no shift still has a next shift to
  // look out for: the business's.
  const shift = own ?? (manager ? nextShift(ahead, clock) : null);
  // One whose shift has begun can't be approved any more: not offered here.
  const request = manager ? approvalsHere(schedule, now)[0] : null;
  const overlap = Boolean(request);

  if (!shift) {
    const anyPublished =
      published.thisWeek.publishedAt !== null ||
      published.nextWeek.publishedAt !== null;
    const copy = !anyPublished
      ? {
          title: t("home.hero.notPublished.title"),
          body: manager
            ? t("home.hero.notPublished.manager")
            : t("home.hero.notPublished.worker"),
        }
      : manager
        ? {
            title: t("home.hero.allDone.title"),
            body: t("home.hero.allDone.body"),
          }
        : {
            title: t("home.hero.noShifts.title"),
            body: t("home.hero.noShifts.body"),
          };
    const action = manager
      ? { href: runningOf(schedule, now).href, label: t("home.hero.build") }
      : anyPublished
        ? { href: "/schedule/shifts", label: t("home.hero.myShifts") }
        : {
            href: "/schedule/availability",
            label: availability.mine
              ? t("home.hero.updateAvailability")
              : t("home.hero.sendAvailability"),
          };
    return (
      <HeroCard
        label={manager ? t("home.hero.businessNext") : t("home.hero.next")}
      >
        <h2 className="mt-3.5 text-balance font-bold text-xl">{copy.title}</h2>
        <p className="mt-1 text-base">{copy.body}</p>
        <div className="mt-4 flex">
          <HeroLink href={path(action.href)}>{action.label}</HeroLink>
        </div>
      </HeroCard>
    );
  }

  const mine = own !== null;
  const running = shiftPhase(shift, clock) === "now";
  const others = shift.assignees
    .filter((a) => a.user !== published.userId)
    .map((a) => personIn(t, published, a.user));
  const position = shift.assignees.find(
    (a) => a.user === published.userId,
  )?.position;
  const positionName = published.positions.find(
    (p) => p.key === position,
  )?.name;
  const label = mine
    ? running
      ? t("home.hero.now")
      : t("home.hero.next")
    : running
      ? t("home.hero.businessNow")
      : t("home.hero.businessNext");
  const details: ReactNode[] = [
    t.rich("home.hero.until", { end: shift.end, ltr }),
    mine
      ? positionName
      : t("home.hero.filled", {
          count: shift.assignees.length,
          needed: shift.needed,
        }),
    others.length > 0
      ? withPeople(
          t,
          format,
          others.map((o) => o.name),
        )
      : null,
  ].filter(Boolean);
  const swap = mine
    ? myRequestFor(published.swaps, shift.id, published.userId)
    : null;
  // Their last request wasn't approved, or the schedule cancelled it: said
  // in its place until they ask again or the shift begins, as on the shift.
  const outcome =
    mine && !swap && !running
      ? outcomeOnShift(
          published.endedSwaps,
          published.swaps,
          shift.id,
          published.userId,
        )
      : null;

  return (
    <>
      <HeroCard
        label={label}
        overlap={overlap}
        chip={whenChip(t, shift, clock)}
      >
        <h2 className="mt-3.5 font-bold text-2xl">
          {t.rich("home.hero.title", {
            name: shift.name,
            start: shift.start,
            ltr,
          })}
        </h2>
        <p className="text-base">
          {details.map((detail, i) => (
            // The details never change order within a render.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <span key={i}>
              {i > 0 ? ", " : null}
              {detail}
            </span>
          ))}
        </p>
        {swap || outcome ? (
          <p className="mt-2 flex items-start gap-1.5 font-medium text-sm">
            <Repeat aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {swap
              ? swap.status === "taken"
                ? t("shifts.swap.taken", {
                    name: nameIn(t, published, swap.takenBy ?? ""),
                    form: formIn(published, swap.takenBy),
                  })
                : t("shifts.swap.open")
              : outcome === "declined"
                ? t("shifts.swap.declined")
                : t("shifts.swap.removed")}
          </p>
        ) : null}
        <div className="mt-4 flex items-center gap-3">
          <HeroLink href={path("/schedule/shifts")}>
            {mine ? t("home.hero.myShifts") : t("home.hero.weekSchedule")}
          </HeroLink>
          {others.length > 0 ? (
            // The ring around each avatar takes the hero's colour, not the page's.
            <span className="shrink-0 [--surface:var(--accent)]">
              <AvatarStack people={others} />
            </span>
          ) : null}
        </div>
      </HeroCard>
      {request ? (
        <RequestCard
          t={t}
          href={path("/schedule/swaps")}
          from={personIn(t, published, request.swap.requestedBy)}
          to={personIn(t, published, request.swap.takenBy)}
          shift={request.shift}
        />
      ) : null}
    </>
  );
}

function HeroCard({
  label,
  chip,
  overlap = false,
  children,
}: {
  label: string;
  chip?: ReactNode;
  /** Room at the bottom for a card that floats over the hero. */
  overlap?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-label={label}>
      <Card tone="hero" padding="lg" className={cn(overlap && "pb-[62px]")}>
        <div className="flex items-center justify-between gap-2.5">
          <span className="font-medium text-base">{label}</span>
          {chip ? (
            <span className="inline-flex min-h-[30px] shrink-0 items-center rounded-full bg-accent-press px-3 font-semibold text-sm shadow-[inset_0_0.5px_0_var(--glass-sheen)]">
              {chip}
            </span>
          ) : null}
        </div>
        {children}
      </Card>
    </section>
  );
}

/** The hero's one action: a pill in the reverse of the hero's colours. */
function HeroLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      asChild
      size="lg"
      variant="secondary"
      className="min-w-0 flex-1 bg-accent-ink text-accent hover:bg-accent-ink hover:opacity-90 active:bg-accent-ink focus-visible:outline-accent-ink"
    >
      <Link href={href}>
        <CalendarClock aria-hidden="true" />
        {children}
      </Link>
    </Button>
  );
}

/** "In 48 minutes", "tomorrow", or the day; nothing while the shift is on. */
function whenChip(
  t: T,
  shift: Pick<ScheduledShift, "day" | "start" | "end">,
  clock: BusinessClock,
): string | null {
  const when = shiftWhen(shift, clock);
  switch (when.kind) {
    case "now":
      return null;
    case "minutes":
      return t("home.hero.when.minutes", { count: when.count });
    case "hours":
      return t("home.hero.when.hours", { count: when.count });
    case "tomorrow":
      return t("home.hero.when.tomorrow");
    case "later":
      return t("shifts.day", {
        day: weekday(t, shift.day),
        date: dayMonth(shift.day),
      });
  }
}

/** "With Noa, Itay, Shira and 2 more": first names, as people call each other. */
function withPeople(t: T, format: Format, names: string[]) {
  const shown = names.slice(0, 3).map(firstNameOf);
  const left = names.length - shown.length;
  return t("home.hero.with", {
    names: format.list(
      left > 0 ? [...shown, t("home.hero.others", { count: left })] : shown,
      { type: "conjunction" },
    ),
  });
}

/** The first swap waiting for a decision, floating over the hero. */
function RequestCard({
  t,
  href,
  from,
  to,
  shift,
}: {
  t: T;
  href: string;
  from: AvatarPerson;
  to: AvatarPerson;
  shift: Pick<ScheduledShift, "name" | "day">;
}) {
  return (
    <Card tone="float" padding="none" className="relative z-10 mx-3 -mt-11">
      <Link
        href={href}
        className="pressable flex min-h-[72px] items-center gap-3 rounded-card p-3.5 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
      >
        <AvatarStack people={[to, from]} size="md" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold text-base">
            {t("home.swap.title", {
              to: firstNameOf(to.name),
              from: firstNameOf(from.name),
            })}
          </span>
          <span className="text-ink-2 text-sm">
            {t("home.swap.subtitle", {
              shift: shift.name,
              day: weekday(t, shift.day),
              date: dayMonth(shift.day),
            })}
          </span>
        </span>
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-ink-2 rtl:-scale-x-100"
        />
      </Link>
    </Card>
  );
}

/** A tile on screen: what it counts, where it leads and how loudly it says so. */
function tileContent(
  t: T,
  tile: TodayTile,
  due: { day: string; time: string },
  /** This week's builder, where its open places are filled. */
  running: string,
): Omit<TileProps, "className"> {
  switch (tile.key) {
    case "gapsThisWeek":
      return {
        href: running,
        icon: <CalendarClock />,
        tone: "warning",
        value: tile.count,
        label: t("home.needs.gapsThisWeek", { count: tile.count }),
      };
    case "gaps":
      return {
        href: "/schedule/build",
        icon: <CalendarDays />,
        tone: tile.count > 0 ? "warning" : "neutral",
        value: tile.count,
        label: t("home.needs.gaps", { count: tile.count }),
      };
    case "missing":
      return {
        href: "/schedule/availability/team",
        icon: <Users />,
        tone: tile.count === 0 ? "neutral" : tile.late ? "danger" : "warning",
        value: tile.count,
        label: t("home.needs.missing", { count: tile.count }),
      };
    case "swaps":
      return {
        href: "/schedule/swaps",
        icon: <Repeat />,
        tone: tile.count > 0 ? "accent" : "neutral",
        value: tile.count,
        label: t("home.needs.swaps", { count: tile.count }),
      };
    case "offers":
      return {
        href: "/schedule/shifts",
        icon: <CalendarPlus />,
        tone: tile.count > 0 ? "accent" : "neutral",
        value: tile.count,
        label: t("home.needs.offers", { count: tile.count }),
      };
    case "availability": {
      const href = "/schedule/availability";
      switch (tile.status) {
        case "sent":
          return {
            href,
            icon: <CalendarCheck />,
            tone: "accent",
            value: t("home.needs.availability.sent.value"),
            label: t("home.needs.availability.sent.label"),
          };
        case "due":
          return {
            href,
            icon: <CalendarClock />,
            tone: "warning",
            value: t("home.needs.availability.due.value"),
            label: t.rich("home.needs.availability.due.label", { ...due, ltr }),
          };
        case "late":
          return {
            href,
            icon: <CalendarClock />,
            tone: "danger",
            value: t("home.needs.availability.late.value"),
            label: t("home.needs.availability.late.label"),
          };
        case "closed":
          return {
            href,
            icon: <CalendarClock />,
            tone: "neutral",
            value: t("home.needs.availability.closed.value"),
            label: t("home.needs.availability.closed.label"),
          };
      }
    }
  }
}

function Needs({ t, path, role, schedule, now }: ViewProps & { now: string }) {
  const { published, availability, build } = schedule;
  const shifts = allShifts(published);
  const teamView = schedule.builds && schedule.teamAvailability;
  const running = runningOf(schedule, now);
  const nextWeekPublished = published.nextWeek.publishedAt !== null;
  const dueAt = new Date(availability.dueAt);
  const tiles = todayTiles({
    role,
    availability: availabilityStatus({
      sent: availability.mine !== null,
      published: nextWeekPublished,
      dueAt: availability.dueAt,
      now: new Date(now),
    }),
    offers: offersFor(
      published.swaps,
      shifts,
      published.userId,
      new Date(now),
      published.timeZone,
    ).filter((offer) => offer.state === "available").length,
    team: teamView
      ? {
          gapsThisWeek: running.places,
          // Next week's open places, while the person can fill them
          // (`changesWeek`): once it is published, only if they publish.
          gaps:
            build &&
            build.shifts.length > 0 &&
            changesWeek(schedule.publishes, {
              published: build.publishedAt !== null,
            })
              ? scheduleGaps(build.shifts).people
              : null,
          missing: nextWeekPublished ? null : teamView.team.counts.missing,
          pastDue: dueAt.getTime() < new Date(now).getTime(),
          swaps: approvalsHere(schedule, now).length,
        }
      : null,
  });
  const due = {
    day: weekday(t, clockAt(dueAt, availability.timeZone).date),
    time: timeIn(dueAt, availability.timeZone),
  };
  const title = tiles.some(tileNeedsAction)
    ? teamView
      ? t("home.needs.title")
      : t("home.needs.waiting")
    : t("home.needs.calm");
  const scrolls = tiles.length > 2;

  return (
    <PageSection title={title}>
      {/* Room above and below, so the row that scrolls does not clip the shadows. */}
      <div
        className={cn(
          "-my-3 gap-2.5 py-3",
          "md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0",
          "md:[&>:last-child:nth-child(odd)]:col-span-2",
          // Desktop: as many across as fit at a readable width, wrapping
          // rather than squeezing (up to six tiles).
          "xl:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] xl:[&>:last-child:nth-child(odd)]:col-span-1",
          scrolls
            ? "-mx-4 flex snap-x snap-proximity scroll-px-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            : "grid grid-cols-2",
        )}
      >
        {tiles.map((tile) => {
          const { href, ...content } = tileContent(t, tile, due, running.href);
          return (
            <Tile
              key={tile.key}
              href={path(href)}
              className={
                scrolls ? "w-[138px] shrink-0 snap-start md:w-auto" : undefined
              }
              {...content}
            />
          );
        })}
      </div>
    </PageSection>
  );
}

/**
 * Today's published shifts, each a grouped list of who works it. For
 * whoever publishes the schedule, a shift short of someone that has not
 * ended leads to this week's builder, which opens on today (the running-week
 * plan's R4); someone who builds without publishing sees it short, with no
 * link, as the week is theirs only to read.
 */
function WhoWorksToday({
  t,
  path,
  clock,
  schedule,
  now,
  away,
}: ViewProps & { now: string; away: TodayAway | null }) {
  const awayNow = new Set(away?.rows.map((row) => row.userId) ?? []);
  const { published } = schedule;
  const manager = schedule.builds;
  const { thisWeek, nextWeek } = published;
  // With nothing published at all the hero says so, and says what to do next.
  if (thisWeek.publishedAt === null && nextWeek.publishedAt === null) {
    return null;
  }
  const today = shiftsByDay([clock.date], thisWeek.shifts)[0]?.shifts ?? [];
  const message =
    thisWeek.publishedAt === null
      ? t("home.who.notPublished")
      : today.length === 0
        ? t("home.who.noShifts")
        : null;
  return (
    <PageSection
      title={t("home.who.title")}
      className="md:col-span-2"
      action={
        <Link
          href={path("/schedule/shifts")}
          className="-my-2.5 flex min-h-11 items-center rounded-full text-base text-ink-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t("home.who.week")}
        </Link>
      }
    >
      {message ? (
        <Card tone="flat" padding="lg" className="md:max-w-xl">
          <CardText>{message}</CardText>
        </Card>
      ) : (
        <div
          className={cn(
            "grid gap-x-6 gap-y-5 md:grid-cols-2 xl:gap-x-8",
            today.length > 2 && "xl:grid-cols-3",
          )}
        >
          {today.map((shift) => {
            const short = stillNeeded(shift);
            const shortWords = t("home.who.short", { count: short });
            // Someone can still join a shift under way, never one over. This
            // week is published, so only someone who publishes fills it.
            const fill =
              manager &&
              schedule.publishes &&
              short > 0 &&
              !shiftEnded(shift, new Date(now), published.timeZone);
            return (
              <section
                key={shift.id}
                aria-label={t("shifts.shift", {
                  name: shift.name,
                  day: weekday(t, shift.day),
                  date: dayMonth(shift.day),
                })}
                className="flex min-w-0 flex-col gap-2"
              >
                <div className="flex min-h-[26px] flex-wrap items-center gap-x-2 gap-y-1 px-1">
                  <h3 className="font-semibold text-md">{shift.name}</h3>
                  <span className="text-base text-ink-2">
                    {t.rich("shifts.time", {
                      start: shift.start,
                      end: shift.end,
                      ltr,
                    })}
                  </span>
                  <span className="ms-auto flex flex-wrap gap-1.5">
                    {shiftPhase(shift, clock) === "now" ? (
                      <Badge tone="success">{t("home.who.now")}</Badge>
                    ) : null}
                    {fill ? (
                      <Link
                        href={path(builderHref(thisWeek.start))}
                        aria-label={t("home.who.fill", { short: shortWords })}
                        className="pressable -my-2.5 flex min-h-11 items-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <Badge tone="warning">
                          {shortWords}
                          <ChevronRight
                            aria-hidden="true"
                            className="-me-1 size-4 shrink-0 rtl:-scale-x-100"
                          />
                        </Badge>
                      </Link>
                    ) : short > 0 ? (
                      <Badge tone="warning">{shortWords}</Badge>
                    ) : null}
                  </span>
                </div>
                <ListGroup>
                  {shift.assignees.length === 0 ? (
                    <ListRow title={t("shifts.nobody")} />
                  ) : (
                    shift.assignees.map((a) => {
                      const name = nameIn(t, published, a.user);
                      return (
                        <ListRow
                          key={a.user}
                          leading={
                            <Avatar
                              name={name}
                              photo={photoIn(published, a.user)}
                            />
                          }
                          title={name}
                          subtitle={
                            <>
                              {
                                published.positions.find(
                                  (p) => p.key === a.position,
                                )?.name
                              }
                              {awayNow.has(a.user) ? (
                                <span className="block font-medium text-warning">
                                  {t("home.who.away")}
                                </span>
                              ) : null}
                            </>
                          }
                        />
                      );
                    })
                  )}
                </ListGroup>
              </section>
            );
          })}
        </div>
      )}
    </PageSection>
  );
}

/**
 * Who on the staff is away today (known issue 19), and until when, for
 * whoever builds the schedule or edits the clock: never why. Each leads to
 * their hours for whoever edits the clock. Nothing with nobody away. Phone:
 * one column; from a tablet up it spans the grid's columns.
 */
function AwayToday({
  t,
  path,
  format,
  today,
  away,
}: {
  t: T;
  path: Path;
  format: Format;
  today: string;
  away: TodayAway | null;
}) {
  if (!away || away.rows.length === 0) return null;
  const dayOf = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "long",
      timeZone: "UTC",
    });
  return (
    <PageSection title={t("home.away.title")} className="md:col-span-2">
      <ListGroup className="md:max-w-2xl">
        {away.rows.map((row) => {
          const name = row.name ?? t("team.noName");
          const subtitle =
            row.until === today
              ? t("clock.absences.todayOnly")
              : t.rich("clock.absences.until", {
                  ltr,
                  weekday: dayOf(row.until),
                  date: dayMonth(row.until),
                });
          return away.links ? (
            <ListRow
              key={row.userId}
              href={path(
                `/clock/team/${row.userId}?month=${today.slice(0, 7)}`,
              )}
              leading={<Avatar name={name} />}
              title={name}
              subtitle={subtitle}
            />
          ) : (
            <ListRow
              key={row.userId}
              leading={<Avatar name={name} />}
              title={name}
              subtitle={subtitle}
            />
          );
        })}
      </ListGroup>
    </PageSection>
  );
}

/**
 * A mode open to the person (waiter mode, P4): on a shift and taking orders,
 * near the top of Today, before the schedule, with what is ready and being
 * made and its one action. The screen's one accent card, unless the owner's
 * first steps have it.
 */
function ModeCard({ mode, tone }: { mode: ModeRow; tone: "accent" | "flat" }) {
  return (
    <Card
      tone={tone}
      padding="lg"
      className="flex flex-col gap-4 md:max-w-2xl md:flex-row md:items-center"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink [&_svg]:size-5"
        >
          {moduleIcons[mode.icon]}
        </span>
        <span className="flex min-w-0 flex-col">
          <CardTitle as="h2">{mode.title}</CardTitle>
          <CardText>{mode.subtitle}</CardText>
        </span>
      </div>
      <Button asChild size="lg" className="md:shrink-0">
        {/* Its own path: the demo's leads to the twin, outside its base. */}
        <Link href={mode.href}>{mode.action}</Link>
      </Button>
    </Card>
  );
}
