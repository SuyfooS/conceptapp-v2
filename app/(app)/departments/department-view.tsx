import { timeIn } from "@domain/shabbat";
import { AvatarStack } from "@ui/avatar";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { ChatGroupMark, ChatRow } from "@ui/chat-row";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { PersonRow } from "@ui/person-row";
import { ProgressRing } from "@ui/progress-ring";
import { Send, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { type AppWording, type Translator, translator } from "../wording";

/**
 * A department's screen (the departments plan's D2c), as the design shows it
 * to Orel before it is built: what waits for the department, who is at work
 * in it now, the orders between it and the others today, its lists, and its
 * chat. Phone: one after the other; tablet and desktop: two columns. The
 * board puts the business's departments together for whoever sees them all:
 * one hero for the whole business, then a row each on a phone, a card each
 * on a tablet, and on the desktop up to four columns with the same parts.
 * What it reads is data the screens already read: the schedule's shifts
 * (with their department, D1), the clock, the lists and the chat.
 *
 * Punch times are only for whoever sees the team's hours (`clock.edit`, as
 * /clock/team): everyone else reads who is on shift now from the schedule,
 * which the whole team sees, and nothing of when anyone punched.
 */

/** A shift in the department today, and its person. */
export type DepartmentShift = {
  /** The assignment: one person may have two shifts in a day. */
  id: string;
  userId: string;
  name: string | null;
  photo: string | null;
  start: string;
  end: string;
  /** When they punched in for it, and out; null while they haven't. */
  inAt: string | null;
  outAt: string | null;
};

/**
 * An order between this department and another, today: `out` it asked,
 * `in` another asked it. `received` once the department that asked
 * confirmed what came ("התקבל", D2a): `differs` items not as given.
 */
export type DepartmentOrder = {
  id: string;
  href: string;
  name: string;
  way: "out" | "in";
  /** The other department's name; null when it was removed. */
  other: string | null;
  state: "asked" | "given" | "received";
  /** Whether it asks the department that asked to confirm what came. */
  confirmsReceipt: boolean;
  differs: number;
  /** When it was sent. */
  at: string;
};

/** One of the department's lists today. */
export type DepartmentList = {
  id: string;
  href: string;
  name: string;
  status: "open" | "finished";
  done: number;
  total: number;
  dueAt: string | null;
  finishedAt: string | null;
  finishedBy: string | null;
};

export type DepartmentChat = {
  href: string;
  name: string;
  /** The last message, cut in code, with who wrote it. */
  preview: string | null;
  time: { label: string; at: string } | null;
  unread: number;
};

export type DepartmentScreenData = {
  now: string;
  timeZone: string;
  department: { key: string; name: string; href: string };
  /** Whoever sees the team's hours (`clock.edit`): punches and lateness. */
  seesPunches: boolean;
  shifts: DepartmentShift[];
  orders: DepartmentOrder[];
  lists: DepartmentList[];
  /** Where all its lists are (the lists' screen, filtered to it). */
  listsHref: string;
  /** Where the day's shifts are, past the first few. */
  scheduleHref: string;
  /** Sending an order to another department, for its members; null else. */
  orderHref: string | null;
  /** Its group; null when it has none, and the part is left out with chat off. */
  chat: DepartmentChat | null | "off";
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;
const ms = (at: string) => Date.parse(at);

/** The people rows the screen shows before "all of today's shifts". */
const PEOPLE_AT_ONCE = 6;

/** The board's columns on the desktop, by how many departments. */
const BOARD_COLUMNS: Record<number, string> = {
  1: "xl:grid-cols-1",
  2: "xl:grid-cols-2",
  3: "xl:grid-cols-3",
  4: "xl:grid-cols-4",
};

type ShiftState = "late" | "in" | "on" | "later" | "out" | "missed";

/**
 * Where a shift stands now. Without punches, "on" from the shift's hours
 * alone; with them, "in" once punched, "late" when it began without them.
 */
function stateOf(
  shift: DepartmentShift,
  now: number,
  punches: boolean,
): ShiftState {
  const start = ms(shift.start);
  const end = ms(shift.end);
  if (!punches) return start > now ? "later" : end <= now ? "out" : "on";
  if (shift.outAt !== null) return "out";
  if (shift.inAt !== null) return "in";
  if (start > now) return "later";
  return end > now ? "late" : "missed";
}

const ORDER: Record<ShiftState, number> = {
  late: 0,
  in: 1,
  on: 1,
  later: 2,
  out: 3,
  missed: 4,
};

/** What the day's shifts come to now. */
function summaryOf(data: DepartmentScreenData) {
  const now = ms(data.now);
  const states = data.shifts.map((shift) => ({
    shift,
    state: stateOf(shift, now, data.seesPunches),
  }));
  const due = states.filter(
    ({ shift }) => ms(shift.start) <= now && ms(shift.end) > now,
  );
  const working = states.filter(
    ({ state }) => state === "in" || state === "on",
  );
  const late = states.filter(({ state }) => state === "late");
  const later = states
    .filter(({ state }) => state === "later")
    .sort((a, b) => ms(a.shift.start) - ms(b.shift.start));
  return { states, due, working, late, later };
}

/** Orders that wait for this department: to give, or what came to confirm. */
const waitsHere = (order: DepartmentOrder) =>
  (order.way === "in" && order.state === "asked") ||
  (order.way === "out" && order.state === "given" && order.confirmsReceipt);

const lateList = (list: DepartmentList, now: number) =>
  list.status === "open" && list.dueAt !== null && ms(list.dueAt) <= now;

/** The hero's words and faces: who is at work now, and who is still to come. */
function NowHero({
  wording,
  data,
  framed = true,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
  /** False inside a board's card or column: no hero there. */
  framed?: boolean;
}) {
  const t = translator(wording, "app.departments.screen");
  const time = (at: string) => timeIn(new Date(at), data.timeZone);
  const { due, working, late, later } = summaryOf(data);
  const first = later[0];
  const count =
    due.length === 0
      ? t("now.nobody")
      : data.seesPunches
        ? t("now.atWork", { at: working.length, due: due.length })
        : t("now.onShift", { count: due.length });
  const faces = working.map(({ shift }) => ({
    name: shift.name ?? "",
    photo: shift.photo,
  }));
  return (
    <>
      <span
        className={cn(
          "font-bold tabular-nums",
          framed ? "text-2xl" : "text-xl text-ink",
        )}
      >
        {count}
      </span>
      {faces.length > 0 || late.length > 0 ? (
        <span className="flex flex-wrap items-center gap-3">
          {faces.length > 0 ? (
            // Its rings are the hero's colour, not the page's.
            <span className={cn(framed && "[--surface:var(--accent)]")}>
              <AvatarStack people={faces} size={framed ? "md" : "sm"} />
            </span>
          ) : null}
          {late.length > 0 ? (
            framed ? (
              <span className="inline-flex min-h-[30px] items-center rounded-full bg-accent-press px-3 font-semibold text-sm">
                {t("now.notIn", { count: late.length })}
              </span>
            ) : (
              <Badge tone="warning">
                {t("now.notIn", { count: late.length })}
              </Badge>
            )
          ) : null}
        </span>
      ) : null}
      {first ? (
        <span className={cn("text-base", !framed && "text-ink-2")}>
          {t.rich("now.later", {
            // People, not shifts: a split shift is one person to come.
            count: new Set(later.map(({ shift }) => shift.userId)).size,
            time: time(first.shift.start),
            ltr,
          })}
        </span>
      ) : null}
    </>
  );
}

/** Who is at work in the department now, with the day's shifts under it. */
function NowCard({
  wording,
  data,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
}) {
  const t = translator(wording, "app.departments.screen");
  const time = (at: string) => timeIn(new Date(at), data.timeZone);
  const { states } = summaryOf(data);
  const sorted = [...states].sort(
    (a, b) =>
      ORDER[a.state] - ORDER[b.state] || ms(a.shift.start) - ms(b.shift.start),
  );
  const shown = sorted.slice(0, PEOPLE_AT_ONCE);
  const rest = sorted.length - shown.length;
  const statusOf = ({ shift, state }: (typeof states)[number]): ReactNode => {
    if (state === "in" && shift.inAt)
      return t.rich("now.in", { time: time(shift.inAt), ltr });
    if (state === "out" && shift.outAt && data.seesPunches)
      return t.rich("now.out", { time: time(shift.outAt), ltr });
    if (state === "missed") return t("now.missed");
    return null;
  };
  return (
    <PageSection title={t("now.title")}>
      {data.shifts.length === 0 ? (
        <Card tone="flat" padding="lg">
          <p className="text-base text-ink-2">{t("now.none")}</p>
        </Card>
      ) : (
        <div>
          <Card
            tone="hero"
            padding="lg"
            className="flex flex-col gap-3 pb-[4.25rem]"
          >
            <NowHero wording={wording} data={data} />
          </Card>
          <Card
            tone="float"
            padding="none"
            className="relative z-10 mx-3 -mt-11 overflow-hidden"
          >
            <ul>
              {shown.map((entry) => {
                const status = statusOf(entry);
                return (
                  <PersonRow
                    key={entry.shift.id}
                    name={entry.shift.name}
                    photo={entry.shift.photo}
                    title={entry.shift.name ?? t("noName")}
                    subtitle={
                      <>
                        {t.rich("now.shift", {
                          start: time(entry.shift.start),
                          end: time(entry.shift.end),
                          ltr,
                        })}
                        {status ? (
                          <>
                            {" · "}
                            {status}
                          </>
                        ) : null}
                      </>
                    }
                    trailing={
                      entry.state === "late" ? (
                        <Badge tone="warning">{t("now.lateBadge")}</Badge>
                      ) : null
                    }
                  />
                );
              })}
            </ul>
            {rest > 0 ? (
              <ListRow
                href={data.scheduleHref}
                title={t("now.rest", { count: rest })}
              />
            ) : null}
          </Card>
        </div>
      )}
    </PageSection>
  );
}

/** What the department asked of others today, and what they asked of it. */
function OrdersCard({
  wording,
  data,
  level = 2,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
  level?: 2 | 3;
}) {
  const t = translator(wording, "app.departments.screen");
  const tc = translator(wording, "app.lists.card");
  const time = (at: string) => timeIn(new Date(at), data.timeZone);
  const Group = level === 2 ? "h3" : "h4";
  const badgeOf = (order: DepartmentOrder) => {
    if (order.state === "received")
      return <Badge tone="success">{t("orders.received")}</Badge>;
    if (order.state === "given" && !order.confirmsReceipt)
      return <Badge>{t("orders.given")}</Badge>;
    return (
      <Badge tone={waitsHere(order) ? "accent" : "neutral"}>
        {t(`orders.${order.way}.${order.state}`)}
      </Badge>
    );
  };
  const whereOf = (order: DepartmentOrder) =>
    order.other === null
      ? t("orders.removed")
      : order.way === "out"
        ? tc("to.department", { name: order.other })
        : tc("from", { name: order.other });
  const group = (way: DepartmentOrder["way"]) => {
    const orders = data.orders.filter((order) => order.way === way);
    if (orders.length === 0) return null;
    return (
      <div className="flex flex-col gap-2">
        <Group className="px-1 font-semibold text-base text-ink-2">
          {t(`orders.${way}.title`)}
        </Group>
        <ListGroup>
          {orders.map((order) => (
            <ListRow
              key={order.id}
              href={order.href}
              title={order.name}
              subtitle={
                <>
                  {t.rich("orders.line", {
                    where: whereOf(order),
                    time: time(order.at),
                    ltr,
                  })}
                  {order.state === "received" && order.differs > 0 ? (
                    <span className="block text-ink">
                      {t("orders.differs", { count: order.differs })}
                    </span>
                  ) : null}
                  {/* Under the words, never beside them: a name keeps its
                      width on a phone. */}
                  <span className="mt-1 flex">{badgeOf(order)}</span>
                </>
              }
            />
          ))}
        </ListGroup>
      </div>
    );
  };
  return (
    <PageSection title={t("orders.title")} level={level}>
      {data.orders.length === 0 ? (
        <Card tone="flat" padding="lg">
          <p className="text-base text-ink-2">{t("orders.none")}</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {group("out")}
          {group("in")}
        </div>
      )}
    </PageSection>
  );
}

/** The department's lists today: late first, then open, then done. */
function ListsCard({
  wording,
  data,
  level = 2,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
  level?: 2 | 3;
}) {
  const t = translator(wording, "app.departments.screen");
  const tc = translator(wording, "app.lists.card");
  const time = (at: string) => timeIn(new Date(at), data.timeZone);
  const now = ms(data.now);
  const rank = (list: DepartmentList) =>
    lateList(list, now) ? 0 : list.status === "open" ? 1 : 2;
  const ordered = [...data.lists].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.dueAt === null ? 1 : 0) - (b.dueAt === null ? 1 : 0),
  );
  return (
    <PageSection title={t("lists.title")} level={level}>
      <ListGroup>
        {ordered.length === 0 ? (
          <ListRow title={t("lists.none")} />
        ) : (
          ordered.map((list) => (
            <ListRow
              key={list.id}
              href={list.href}
              title={list.name}
              subtitle={
                <>
                  {list.status === "finished" && list.finishedAt
                    ? t.rich("lists.finished", {
                        time: time(list.finishedAt),
                        name: list.finishedBy ?? t("noName"),
                        ltr,
                      })
                    : list.dueAt
                      ? t.rich("lists.openDue", {
                          done: list.done,
                          total: list.total,
                          time: time(list.dueAt),
                          ltr,
                        })
                      : t("lists.open", {
                          done: list.done,
                          total: list.total,
                        })}
                  {lateList(list, now) ? (
                    <span className="mt-1 flex">
                      <Badge tone="warning">{tc("late")}</Badge>
                    </span>
                  ) : null}
                </>
              }
              trailing={
                <ProgressRing
                  value={list.done}
                  max={list.total}
                  className="size-9"
                />
              }
            />
          ))
        )}
        <ListRow href={data.listsHref} title={t("lists.all")} />
      </ListGroup>
    </PageSection>
  );
}

/** The department's group in the chat, one press away. */
function ChatCard({
  wording,
  data,
  level = 2,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
  level?: 2 | 3;
}) {
  const t = translator(wording, "app.departments.screen");
  const chat = data.chat;
  if (chat === "off") return null;
  return (
    <PageSection title={t("chat.title")} level={level}>
      <ListGroup>
        {chat === null ? (
          <ListRow title={t("chat.none")} />
        ) : (
          <ChatRow
            href={chat.href}
            title={chat.name}
            leading={<ChatGroupMark icon={<Users aria-hidden="true" />} />}
            preview={chat.preview}
            time={chat.time}
            unread={
              chat.unread > 0
                ? {
                    count: chat.unread,
                    label: t("chat.unread", { count: chat.unread }),
                  }
                : null
            }
          />
        )}
      </ListGroup>
    </PageSection>
  );
}

/** What waits for the department, said before it's asked for. */
function waitingWords(
  t: Translator<"app.departments.screen">,
  data: DepartmentScreenData,
) {
  const now = ms(data.now);
  const orders = data.orders.filter(waitsHere).length;
  const lists = data.lists.filter((list) => lateList(list, now)).length;
  const late = summaryOf(data).late.length;
  const parts = [
    orders > 0 ? t("waiting.orders", { count: orders }) : null,
    lists > 0 ? t("waiting.lists", { count: lists }) : null,
    late > 0 ? t("now.notIn", { count: late }) : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? t("waiting.none") : parts.join(" · ");
}

/** One department's screen. */
export function DepartmentView({
  wording,
  data,
  back,
}: {
  wording: AppWording;
  data: DepartmentScreenData;
  /** To the board, for whoever sees every department. */
  back?: { href: string; label: string };
}) {
  const t = translator(wording, "app.departments.screen");
  return (
    <PageBody>
      <PageHeader
        title={data.department.name}
        subtitle={waitingWords(t, data)}
        back={back}
        actions={
          data.orderHref ? (
            <Button asChild variant="secondary">
              <Link href={data.orderHref}>
                <Send aria-hidden="true" className="rtl:-scale-x-100" />
                {t("order")}
              </Link>
            </Button>
          ) : undefined
        }
      />
      {/* On a phone one after the other; from the tablet up, who is at
          work and the orders beside the lists and the chat. */}
      <div className="grid items-start gap-6 md:grid-cols-2 xl:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <NowCard wording={wording} data={data} />
          <OrdersCard wording={wording} data={data} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <ListsCard wording={wording} data={data} />
          <ChatCard wording={wording} data={data} />
        </div>
      </div>
    </PageBody>
  );
}

/**
 * The business's departments together, for whoever sees them all (an owner,
 * a manager): one hero for the business, then a row each on a phone, a card
 * each on a tablet, and on the desktop a column each, up to four; past four
 * a card each there too.
 */
export function DepartmentBoard({
  wording,
  departments,
}: {
  wording: AppWording;
  departments: DepartmentScreenData[];
}) {
  const t = translator(wording, "app.departments.screen");
  const columns = departments.length <= 4;
  const all = departments.map((data) => ({ data, ...summaryOf(data) }));
  // Someone in two departments now is one person at work.
  const working = new Map(
    all.flatMap(({ working }) =>
      working.map(({ shift }) => [shift.userId, shift] as const),
    ),
  );
  const late = new Set(
    all.flatMap(({ late }) => late.map(({ shift }) => shift.userId)),
  );
  const waiting = (data: DepartmentScreenData) =>
    data.orders.filter(waitsHere).length;
  /** The most urgent thing in a department, as one badge. */
  const badgeOf = (entry: (typeof all)[number]) =>
    entry.late.length > 0 ? (
      <Badge tone="warning">
        {t("now.notIn", { count: entry.late.length })}
      </Badge>
    ) : waiting(entry.data) > 0 ? (
      <Badge tone="accent">
        {t("waiting.orders", { count: waiting(entry.data) })}
      </Badge>
    ) : null;
  const lineOf = (entry: (typeof all)[number]) => {
    const open = entry.data.lists.filter(
      (list) => list.status === "open",
    ).length;
    return t("board.row", {
      at: entry.working.length,
      due: entry.due.length,
      open,
    });
  };
  const faces = (entry: (typeof all)[number]) =>
    entry.working.map(({ shift }) => ({
      name: shift.name ?? "",
      photo: shift.photo,
    }));
  return (
    <PageBody>
      <PageHeader title={t("board.title")} subtitle={t("board.subtitle")} />
      <div>
        <Card
          tone="hero"
          padding="lg"
          className="flex flex-col gap-3 pb-[4.25rem] xl:pb-5"
        >
          <span className="font-bold text-2xl tabular-nums">
            {t("board.atWork", { count: working.size })}
          </span>
          <span className="flex flex-wrap items-center gap-3">
            {working.size > 0 ? (
              <span className="[--surface:var(--accent)]">
                <AvatarStack
                  people={[...working.values()].map((shift) => ({
                    name: shift.name ?? "",
                    photo: shift.photo,
                  }))}
                  size="md"
                  max={6}
                />
              </span>
            ) : null}
            {late.size > 0 ? (
              <span className="inline-flex min-h-[30px] items-center rounded-full bg-accent-press px-3 font-semibold text-sm">
                {t("now.notIn", { count: late.size })}
              </span>
            ) : null}
          </span>
        </Card>
        {/* Phone: a row each, floating over the business's hero. */}
        <ListGroup className="relative z-10 mx-3 -mt-11 md:hidden">
          {all.map((entry) => (
            <ListRow
              key={entry.data.department.key}
              href={entry.data.department.href}
              title={entry.data.department.name}
              subtitle={
                <>
                  {lineOf(entry)}
                  {badgeOf(entry) ? (
                    <span className="mt-1 flex">{badgeOf(entry)}</span>
                  ) : null}
                </>
              }
            />
          ))}
        </ListGroup>
        {/* Tablet, and a desktop with more than four: a card each. */}
        <ul
          className={cn(
            "relative z-10 mx-3 -mt-11 hidden gap-4 md:grid md:grid-cols-2",
            columns && "xl:hidden",
            !columns && "xl:mx-0 xl:mt-6 xl:grid-cols-3",
          )}
        >
          {all.map((entry) => (
            <li key={entry.data.department.key}>
              <Link
                href={entry.data.department.href}
                className="pressable flex h-full flex-col gap-3 rounded-card bg-surface p-5 shadow-float focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="font-bold text-ink text-lg">
                  {entry.data.department.name}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {faces(entry).length > 0 ? (
                    <AvatarStack people={faces(entry)} />
                  ) : null}
                  <span className="text-base text-ink-2">{lineOf(entry)}</span>
                </span>
                {badgeOf(entry) ? (
                  <span className="flex">{badgeOf(entry)}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {/* Desktop, up to four: a column each, with the same parts. */}
      {columns ? (
        <div
          className={cn(
            "hidden items-start gap-6 xl:grid",
            BOARD_COLUMNS[departments.length],
          )}
        >
          {all.map(({ data }) => (
            <section
              key={data.department.key}
              aria-labelledby={`board-${data.department.key}`}
              className="flex min-w-0 flex-col gap-6"
            >
              <h2
                id={`board-${data.department.key}`}
                className="px-1 font-bold text-ink text-xl"
              >
                <Link
                  href={data.department.href}
                  className="inline-flex min-h-11 items-center rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {data.department.name}
                </Link>
              </h2>
              <Card tone="flat" padding="lg" className="flex flex-col gap-3">
                <NowHero wording={wording} data={data} framed={false} />
              </Card>
              <OrdersCard wording={wording} data={data} level={3} />
              <ListsCard wording={wording} data={data} level={3} />
              <ChatCard wording={wording} data={data} level={3} />
            </section>
          ))}
        </div>
      ) : null}
    </PageBody>
  );
}
