import { isolate, isolateName, isolateWord } from "@domain/bidi";
import {
  type BusyGrid,
  busiestDay,
  type Coverage,
  changeOf,
  type Finding,
  hoursCompared,
  type InsightsWindow,
  soleTopDay,
  wholeHours,
  worthChecking,
} from "@domain/insights";
import { formatHours } from "@domain/time-clock-format";
import { Card, CardText, CardTitle } from "@ui/card";
import {
  ChartLegend,
  ChartTable,
  ColumnChart,
  Donut,
  HeatGrid,
  RankBars,
  Sparkline,
  toneAt,
} from "@ui/charts";
import { cn } from "@ui/cn";
import { EmptyState } from "@ui/empty-state";
import { IconButton } from "@ui/icon-button";
import { ListRow } from "@ui/list-row";
import { PageBody, PageHeader } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  CalendarX2,
  ChartColumn,
  ChartColumnIncreasing,
  CircleCheck,
  CircleX,
  Clock3,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useLocale } from "next-intl";
import type { ReactNode } from "react";
import { DepartmentFilter } from "../department-filter";
import { type AppWording, type Translator, translator } from "../wording";
import {
  ChartOrTable,
  JumpRow,
  PeriodSwitch,
  SayRange,
} from "./insights-controls";
import type { InsightsData, InsightsPaths } from "./insights-types";

type T = Translator<"app.insights">;

const ltr = (chunks: ReactNode) => (
  <span dir="ltr" className="tabular-nums">
    {chunks}
  </span>
);

/** Dates as the screen writes them, at noon UTC so no zone moves the day. */
function useDays(window: InsightsWindow) {
  const format = useFormatter();
  const at = (day: string) => new Date(`${day}T12:00:00Z`);
  return {
    /** Under a column: the weekday's letter, or the month's day. */
    column: (day: string) =>
      window.period === "week"
        ? format.dateTime(at(day), { weekday: "narrow", timeZone: "UTC" })
        : format.dateTime(at(day), { day: "numeric", timeZone: "UTC" }),
    /** In a sentence or a table's row: "יום שישי" or "יום שישי, 12.3". */
    long: (day: string) =>
      window.period === "week"
        ? format.dateTime(at(day), { weekday: "long", timeZone: "UTC" })
        : format.dateTime(at(day), {
            weekday: "long",
            day: "numeric",
            month: "numeric",
            timeZone: "UTC",
          }),
    short: (day: string) =>
      format.dateTime(at(day), {
        day: "numeric",
        month: "numeric",
        timeZone: "UTC",
      }),
    weekday: (day: string) =>
      format.dateTime(at(day), { weekday: "long", timeZone: "UTC" }),
    month: (day: string) =>
      format.dateTime(at(day), {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }),
  };
}

/**
 * The business's analytics (A1b): what the lists asked for, how many ended
 * on time, and the hours the clock recorded, for the week or the month so
 * far. Counts only, no names and no money. The hero says the period's one
 * number (the hours, or the lists for someone who sees no hours) with its
 * line per day. Phone: the cards one under another, each chart with its
 * table behind "הצגה כטבלה". Tablet: two columns. Desktop: the orders chart
 * with its table beside it, and the other cards in a grid. Every chart is
 * one image named by its sentence, with its numbers printed on it.
 */
export function InsightsView({
  data,
  paths,
  wording,
}: {
  data: InsightsData;
  paths: InsightsPaths;
  wording: AppWording;
}) {
  const t = translator(wording, "app.insights");
  const days = useDays(data.window);
  const w = data.window;
  const range =
    w.period === "week"
      ? t.rich("range.week", {
          from: days.short(w.start),
          to: days.short(w.end),
          ltr,
        })
      : t("range.month", { month: days.month(w.start) });
  const chosen = data.departments?.chosen ?? null;
  // The schedule's and order taking's cards stay the business's, and say so.
  const whole = chosen ? t("department.whole") : undefined;
  const departmentOptions = data.departments
    ? [
        { key: "", label: t("department.all") },
        ...data.departments.options.map((option) => ({
          key: option.key,
          label: option.name,
        })),
      ]
    : [];
  const nothing =
    !data.lists &&
    !data.hours &&
    !data.schedule &&
    !data.orders &&
    !data.staffed;
  return (
    <PageBody className={pageGlowClass}>
      <PageHeader
        title={t("title")}
        eyebrow={range}
        subtitle={
          chosen
            ? t("department.subtitle", {
                shown: !data.lists ? "hours" : !data.hours ? "lists" : "both",
              })
            : t("subtitle")
        }
        back={{
          href: paths.manage,
          label: translator(wording, "app.manage")("title"),
        }}
      />
      {/* A department chosen is said with the period: the focus stays on
          the menu, so nothing else would say the cards changed. */}
      <SayRange
        words={[
          w.period === "week"
            ? t.markup("range.week", {
                from: days.short(w.start),
                to: days.short(w.end),
                ltr: isolate,
              })
            : t("range.month", { month: days.month(w.start) }),
          data.departments ? (chosen?.name ?? t("department.all")) : null,
        ]
          .filter(Boolean)
          .join(", ")}
      />
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
        <div className="flex items-center gap-2">
          <IconButton
            href={paths.href(w.period, w.before)}
            label={t(`earlier.${w.period}`)}
            icon={<ArrowLeft />}
            variant="secondary"
            directional
          />
          <PeriodSwitch
            period={w.period}
            label={t("period.label")}
            words={{ week: t("period.week"), month: t("period.month") }}
            hrefs={{ week: paths.href("week"), month: paths.href("month") }}
          />
          {/* The current period has no later one: the arrow stays a link, to
            the same period, so a focus that just pressed it is not lost, and
            says it leads nowhere. */}
          <IconButton
            href={paths.href(w.period, w.after ?? w.start)}
            label={t(`later.${w.period}`)}
            icon={<ArrowRight />}
            variant="secondary"
            directional
            aria-disabled={w.after ? undefined : true}
          />
        </div>
        {data.departments ? (
          <DepartmentFilter
            label={t("department.label")}
            value={chosen?.key ?? ""}
            options={departmentOptions}
            hrefs={Object.fromEntries(
              departmentOptions.map((option) => [
                option.key,
                paths.department(option.key || null),
              ]),
            )}
            names={Object.fromEntries(
              departmentOptions.map((option) => [
                option.key,
                t("department.menu", {
                  label: t("department.label"),
                  name: option.label,
                }),
              ]),
            )}
            buttonClassName="gap-1.5 rounded-full bg-surface-2 px-4"
          />
        ) : null}
      </div>
      {data.notYet ? (
        // Numbers still on their way: zeros under it would read as nothing
        // recorded, so the cards wait.
        <Card tone="accent">
          <CardText className="text-ink">{t("notYet")}</CardText>
        </Card>
      ) : nothing ? (
        <EmptyState
          icon={<ChartColumn />}
          title={t("nothing.title")}
          body={t(data.missing === "modules" ? "nothing.off" : "nothing.body")}
          headingLevel="h2"
        />
      ) : (
        <>
          <Top data={data} t={t} paths={paths} />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
            {data.lists ? (
              <>
                <OrdersCard data={data} t={t} paths={paths} />
                <ItemsCard lists={data.lists} t={t} paths={paths} />
                <StatusCard
                  lists={data.lists}
                  period={w.period}
                  t={t}
                  paths={paths}
                />
              </>
            ) : null}
            {data.hours ? (
              <HoursCard
                data={data}
                t={t}
                paths={paths}
                paired={data.schedule !== null}
              />
            ) : null}
            {data.schedule ? (
              <ScheduleCard
                data={data}
                t={t}
                paths={paths}
                paired={data.hours !== null}
                note={whole}
              />
            ) : null}
            <OrdersTakenCards data={data} paths={paths} t={t} note={whole} />
            <StaffedCard data={data} t={t} />
          </div>
        </>
      )}
    </PageBody>
  );
}

/**
 * Which stretch the hero speaks of: this week or month so far ("השבוע",
 * "מאותם ימים בשבוע שעבר"), or one in the past ("באותו שבוע", "מהשבוע
 * שלפניו").
 */
function spanOf(window: InsightsWindow) {
  if (window.current) return window.period;
  return window.period === "week" ? "pastWeek" : "pastMonth";
}

/**
 * The top of the screen: the hero, and "מה כדאי לבדוק" (A3) when something
 * stands out, floating over the hero's foot on a phone and beside its words
 * from the tablet up, as Today's first steps do. Nothing stands out: the
 * hero alone. No hero (nothing has numbers yet): the findings alone.
 */
function Top({
  data,
  t,
  paths,
}: {
  data: InsightsData;
  t: T;
  paths: InsightsPaths;
}) {
  const w = data.window;
  const findings = worthChecking({
    nextWeek: data.nextWeek,
    lists: data.lists?.status.lists ?? null,
    orders: data.lists
      ? { totals: data.lists.orders.totals, days: w.days }
      : null,
  });
  const numbers = heroBody(data, t);
  // A department's numbers say whose they are, first (A5b).
  const department = data.departments?.chosen;
  const body =
    numbers && department ? (
      <>
        <p className="font-medium text-base">
          {t("department.hero", { department: department.name })}
        </p>
        {numbers}
      </>
    ) : (
      numbers
    );
  if (findings.length === 0) {
    return body ? <HeroCard beside={false}>{body}</HeroCard> : null;
  }
  const list = (
    <Findings
      findings={findings}
      data={data}
      t={t}
      paths={paths}
      floating={body !== null}
      className={
        body
          ? "relative z-10 mx-3 -mt-[60px] md:col-start-2 md:row-start-1 md:m-3 md:self-start"
          : undefined
      }
    />
  );
  if (!body) return list;
  return (
    <div className="flex flex-col md:grid md:grid-cols-2 md:gap-x-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:gap-x-8">
      <HeroCard beside>{body}</HeroCard>
      {list}
    </div>
  );
}

/**
 * The hero's card, in the business's colour. Beside the findings it leaves
 * room at its foot for them on a phone, and from the tablet up spans both
 * columns with its words in the first, the findings over the second.
 */
function HeroCard({
  beside,
  children,
}: {
  beside: boolean;
  children: ReactNode;
}) {
  return (
    <Card
      tone="hero"
      padding="lg"
      className={cn(
        "text-accent-ink",
        beside &&
          "pb-[76px] md:col-span-2 md:col-start-1 md:row-start-1 md:grid md:grid-cols-subgrid md:pb-5",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1 md:col-start-1">
        {children}
      </div>
    </Card>
  );
}

/** What the hero says, or null when nothing has numbers yet. */
function heroBody(data: InsightsData, t: T): ReactNode | null {
  const span = spanOf(data.window);
  // The schedule's places are the business's: not under a department's
  // numbers (A5b).
  const places = data.departments?.chosen ? undefined : data.schedule?.total;
  const filledLine =
    places && places.needed > 0 ? (
      <p className="text-base">
        {t("hero.filled", { filled: places.filled, needed: places.needed })}
      </p>
    ) : null;
  // Each source in turn while it has numbers: the hours, the lists, the
  // schedule. A first week often has a published schedule before anyone has
  // clocked in, and the hero then says so rather than "no numbers yet" over
  // a card that has them.
  const hoursShown =
    data.hours !== null &&
    (data.hours.total > 0 || data.hours.previousTotal > 0);
  const listsShown =
    data.lists !== null &&
    (data.lists.status.all.ended > 0 ||
      data.lists.orders.totals.some((n) => n > 0));
  const big = (chunks: ReactNode) => (
    <span dir="ltr" className="font-bold text-2xl tabular-nums">
      {chunks}
    </span>
  );
  if (data.hours && hoursShown) {
    const hours = wholeHours(data.hours.total);
    // Today, still under way, is left out of the change, on both sides.
    const compared = hoursCompared({
      minutes: data.hours.minutes,
      previous: data.hours.previous,
      partialLast: data.window.current,
    });
    const change = changeOf(
      wholeHours(compared.now),
      wholeHours(compared.before),
    );
    const worked = data.hours.people.filter((p) => p > 0);
    const people =
      worked.length > 0
        ? Math.round(worked.reduce((a, b) => a + b, 0) / worked.length)
        : 0;
    return (
      <>
        <p className="text-md">{t.rich("hero.hours", { hours, ltr: big })}</p>
        <p className="text-base">{t("hero.hoursCaption", { span })}</p>
        {change ? (
          <p className="text-base">
            {change.way === "same"
              ? t("hero.same", { span })
              : t(change.way === "up" ? "hero.more" : "hero.less", {
                  count: change.by,
                  span,
                })}
          </p>
        ) : null}
        {people > 0 ? (
          <p className="text-base">{t("hero.people", { count: people })}</p>
        ) : null}
        {filledLine}
        <Sparkline values={data.hours.minutes} tone="hero" className="mt-2" />
      </>
    );
  }
  if (data.lists && listsShown) {
    const { all } = data.lists.status;
    return (
      <>
        <p className="text-md">
          {t.rich("hero.lists", { count: all.ended, ltr: big })}
        </p>
        <p className="text-base">{t("hero.listsCaption", { span })}</p>
        {all.ended > 0 ? (
          <p className="text-base">{t("hero.onTime", { count: all.onTime })}</p>
        ) : null}
        {filledLine}
        <Sparkline
          values={data.lists.orders.totals}
          tone="hero"
          className="mt-2"
        />
      </>
    );
  }
  // The schedule alone: its places filled are the headline, while there are
  // any to fill; else the card below says what to do.
  if (places && places.needed > 0) {
    return (
      <>
        <p className="text-md">
          {t.rich("hero.schedule", {
            filled: places.filled,
            needed: places.needed,
            ltr: big,
          })}
        </p>
        <p className="text-base">{t("hero.scheduleCaption", { span })}</p>
        {data.hours ? <p className="text-base">{t("hero.emptyHint")}</p> : null}
        <Sparkline
          values={data.schedule?.filled ?? []}
          tone="hero"
          className="mt-2"
        />
      </>
    );
  }
  if (data.hours || data.lists) {
    return (
      <>
        <p className="font-semibold text-lg">{t("hero.empty")}</p>
        {data.hours ? <p className="text-base">{t("hero.emptyHint")}</p> : null}
      </>
    );
  }
  return null;
}

/**
 * A finding's mark: the warning's tint for what to fix, the accent's else.
 * Its row drops the grey circle it would sit on (`markedRow`), so the
 * warning's light tint reads as amber, not grey.
 */
function FindingMark({
  tone,
  children,
}: {
  tone: "warning" | "info";
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-10 items-center justify-center rounded-full",
        tone === "warning"
          ? "bg-warning-soft text-warning"
          : "bg-accent-soft text-ink",
      )}
    >
      {children}
    </span>
  );
}

const markedRow = "[&_.row-leading]:bg-transparent";

/**
 * "מה כדאי לבדוק": a row per finding, the sentence and where it is fixed,
 * each leading there. The busy day leads to the orders' chart on this page,
 * and the focus with it. Lifted over the hero when there is one, flat alone.
 */
function Findings({
  findings,
  data,
  t,
  paths,
  floating,
  className,
}: {
  findings: readonly Finding[];
  data: InsightsData;
  t: T;
  paths: InsightsPaths;
  floating: boolean;
  className?: string;
}) {
  const days = useDays(data.window);
  const format = useFormatter();
  const row = (finding: Finding) => {
    switch (finding.kind) {
      case "nextWeek":
        return (
          <ListRow
            key="nextWeek"
            className={markedRow}
            href={`${paths.schedule}?week=${finding.week}`}
            leading={
              <FindingMark tone="warning">
                <CalendarX2 />
              </FindingMark>
            }
            title={t("check.nextWeek", { count: finding.short })}
            subtitle={t("check.nextWeekGo")}
          />
        );
      case "late": {
        // A list sent without a template has no page of its own.
        const own = !finding.list.startsWith("name:");
        return (
          <ListRow
            key={`late-${finding.list}`}
            className={markedRow}
            href={
              own
                ? `${paths.templates}/${encodeURIComponent(finding.list)}`
                : paths.templates
            }
            leading={
              <FindingMark tone="warning">
                <AlarmClock />
              </FindingMark>
            }
            title={t.rich("check.late", {
              name: finding.name,
              late: finding.late,
              ended: finding.ended,
              ltr,
            })}
            subtitle={t(own ? "check.lateGo" : "check.lateGoAll")}
          />
        );
      }
      case "busy":
        return (
          <JumpRow
            key="busy"
            target="insights-orders"
            className={markedRow}
            leading={
              <FindingMark tone="info">
                <ChartColumnIncreasing />
              </FindingMark>
            }
            title={t.rich("check.busy", {
              day: dayWords(t, days, data.window.period, finding.day),
              ratio: format.number(finding.ratio, {
                maximumFractionDigits: 1,
              }),
              ltr,
            })}
            subtitle={t("check.busyGo")}
          />
        );
    }
  };
  return (
    <Card
      tone={floating ? "float" : "flat"}
      padding="none"
      role="region"
      aria-labelledby="insights-check"
      className={cn("overflow-hidden", className)}
    >
      <h2
        id="insights-check"
        className="px-4 pt-3 pb-1 font-semibold text-ink-2 text-sm"
      >
        {t("check.title")}
      </h2>
      <div>{findings.map(row)}</div>
    </Card>
  );
}

/**
 * The swaps asked for the period's shifts, by how each ended: one sentence
 * for one request, the parts that aren't zero for more. One whose shift
 * began before anyone decided was never decided.
 */
function swapsWords(t: T, total: Coverage["total"]) {
  const asked = total.swapsAsked;
  const parts = [
    { state: "approved" as const, count: total.swapsApproved },
    {
      state: "declined" as const,
      count:
        asked - total.swapsApproved - total.swapsWaiting - total.swapsLapsed,
    },
    { state: "waiting" as const, count: total.swapsWaiting },
    { state: "undecided" as const, count: total.swapsLapsed },
  ].filter((part) => part.count > 0);
  const [first] = parts;
  if (!first) return null;
  if (asked === 1) return t("schedule.swapsOne", { state: first.state });
  if (parts.length === 1) {
    return t("schedule.swapsAll", { count: asked, state: first.state });
  }
  return [
    t("schedule.swapsMany", { count: asked }),
    ...parts.map((part) =>
      t(`schedule.swapsPart.${part.state}`, { count: part.count }),
    ),
  ].join(" ");
}

/**
 * A day inside a sentence: "ביום שישי" in a week, "ביום שישי 12.2" in a
 * month, where the weekday alone would not say which.
 */
function dayWords(
  t: T,
  days: ReturnType<typeof useDays>,
  period: InsightsWindow["period"],
  day: string,
) {
  return period === "week"
    ? t("dayName", { day: days.weekday(day) })
    : t("dayDate", { day: days.weekday(day), date: days.short(day) });
}

/** A card's way on when it is empty: a link with a verb. */
function NextStep({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center self-start font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
    >
      {children}
    </Link>
  );
}

/**
 * A chart and its table: side by side on a desktop for a week; behind
 * "הצגה כטבלה" on phones and tablets, and for a month everywhere, whose 31
 * rows would stand far below a chart beside them.
 */
function ChartWithTable({
  period,
  chart,
  table,
  label,
}: {
  period: InsightsWindow["period"];
  chart: ReactNode;
  table: ReactNode;
  label: string;
}) {
  if (period === "month") {
    return <ChartOrTable chart={chart} table={table} label={label} />;
  }
  return (
    <>
      <div className="xl:hidden">
        <ChartOrTable chart={chart} table={table} label={label} />
      </div>
      <div className="hidden gap-6 xl:grid xl:grid-cols-2">
        {chart}
        {table}
      </div>
    </>
  );
}

function CardHead({
  id,
  title,
  subtitle,
  note,
  jumpTarget = false,
}: {
  id: string;
  title: string;
  subtitle?: string;
  /** What the card is for when it isn't what the screen shows (A5b). */
  note?: string;
  /** A row of "מה כדאי לבדוק" leads here, and moves the focus here. */
  jumpTarget?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      {/* Clear of the floating title when a link leads here ("הצגה בגרף"). */}
      <CardTitle
        as="h2"
        id={id}
        tabIndex={jumpTarget ? -1 : undefined}
        className={cn(
          "scroll-mt-[calc(env(safe-area-inset-top)+5rem)] xl:scroll-mt-8",
          jumpTarget &&
            "rounded-control outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-4",
        )}
      >
        {title}
      </CardTitle>
      {note ? <CardText className="text-base text-ink">{note}</CardText> : null}
      {subtitle ? <CardText className="text-base">{subtitle}</CardText> : null}
    </div>
  );
}

function OrdersCard({
  data,
  t,
  paths,
}: {
  data: InsightsData;
  t: T;
  paths: InsightsPaths;
}) {
  const days = useDays(data.window);
  const w = data.window;
  const orders = data.lists?.orders;
  if (!orders) return null;
  const series = orders.series.map((s, i) => ({
    key: s.key,
    name: s.name ?? t("orders.rest"),
    // What is folded into "the rest" is grey: no one list, and never the
    // amber that means late on the card beside it.
    tone: s.name === null ? ("rest" as const) : toneAt(i),
    values: s.values,
  }));
  const busiest = busiestDay(orders.totals, w.days);
  const sentence = busiest
    ? t("orders.summary", {
        count: orders.total,
        busiest: t("orders.busiest", {
          day: dayWords(t, days, w.period, busiest),
        }),
      })
    : "";
  const columns = w.days.map((day) => ({ key: day, label: days.column(day) }));
  const labelEvery = w.period === "month" ? 7 : 1;
  // The sentence is printed over the chart: the picture is named for what it
  // is, so a screen reader doesn't hear the sentence twice.
  const chart = (
    <ColumnChart
      columns={columns}
      series={series}
      summary={t("orders.chartName")}
      labelEvery={labelEvery}
      totals={w.period === "month" ? "most" : true}
    />
  );
  const table = (
    <ChartTable
      caption={t("orders.tableCaption")}
      rowLabel={t("orders.day")}
      totalLabel={t("orders.total")}
      rows={w.days.map((day) => ({ key: day, label: days.long(day) }))}
      series={series}
    />
  );
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-orders"
      role="region"
      className="flex flex-col gap-4 md:col-span-2 xl:col-span-6"
    >
      <CardHead
        id="insights-orders"
        title={t("orders.title")}
        subtitle={t("orders.subtitle")}
        jumpTarget
      />
      {orders.total === 0 ? (
        <div className="flex flex-col gap-1">
          <CardText>{t("orders.empty")}</CardText>
          <NextStep href={paths.send}>{t("send")}</NextStep>
        </div>
      ) : (
        <>
          <p className="text-ink text-md">{sentence}</p>
          {series.length > 1 ? (
            <ChartLegend
              items={series.map((s, i) => ({
                key: s.key,
                name: s.name,
                tone: s.tone,
                total: String(orders.series[i]?.total ?? 0),
              }))}
            />
          ) : null}
          <ChartWithTable
            period={w.period}
            chart={chart}
            table={table}
            label={t("orders.table")}
          />
        </>
      )}
    </Card>
  );
}

function ItemsCard({
  lists,
  t,
  paths,
}: {
  lists: NonNullable<InsightsData["lists"]>;
  t: T;
  paths: InsightsPaths;
}) {
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-items"
      role="region"
      className="flex flex-col gap-4 xl:col-span-3"
    >
      <CardHead id="insights-items" title={t("items.title")} />
      {lists.items.length === 0 ? (
        <div className="flex flex-col gap-1">
          <CardText>{t("items.empty")}</CardText>
          <NextStep href={paths.send}>{t("send")}</NextStep>
        </div>
      ) : (
        <RankBars
          items={lists.items.map((item) => ({
            key: `${item.list_name}:${item.item_key}`,
            label: item.label,
            detail: item.unit
              ? t("items.fromAmount", {
                  // Held, so a Hebrew name and unit keep their order in
                  // an English line too.
                  list: isolateName(item.list_name),
                  requested: item.requested,
                  unit: isolateWord(item.unit),
                })
              : t("items.from", { list: item.list_name }),
            value: item.times,
            valueLabel: t("items.times", { count: item.times }),
          }))}
        />
      )}
    </Card>
  );
}

function StatusCard({
  lists,
  period,
  t,
  paths,
}: {
  lists: NonNullable<InsightsData["lists"]>;
  period: InsightsWindow["period"];
  t: T;
  paths: InsightsPaths;
}) {
  const { all } = lists.status;
  const share = all.ended > 0 ? Math.round((all.onTime / all.ended) * 100) : 0;
  const parts = [
    {
      key: "onTime",
      tone: "success",
      icon: <CircleCheck />,
      value: all.onTime,
    },
    { key: "late", tone: "warning", icon: <Clock3 />, value: all.late },
    { key: "missed", tone: "danger", icon: <CircleX />, value: all.missed },
  ] as const;
  const ink = {
    success: "text-success",
    warning: "text-warning",
    danger: "text-danger",
  };
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-status"
      role="region"
      className="flex flex-col gap-4 xl:col-span-3"
      data-period={period}
    >
      <CardHead id="insights-status" title={t("lists.title")} />
      {all.ended === 0 ? (
        <div className="flex flex-col gap-1">
          <CardText>{t("lists.empty")}</CardText>
          <NextStep href={paths.send}>{t("send")}</NextStep>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-5">
            <Donut
              parts={parts.map(({ key, tone, value }) => ({
                key,
                tone,
                value,
              }))}
            >
              <span className="block font-bold text-ink text-xl">
                {t.rich("lists.share", { share, ltr })}
              </span>
              <span className="block text-ink-2 text-sm">
                {t("lists.shareCaption")}
              </span>
            </Donut>
            <ul className="flex flex-col gap-2">
              {parts.map((part) => (
                <li
                  key={part.key}
                  className="flex items-center gap-2 text-base"
                >
                  <span
                    aria-hidden="true"
                    className={`[&_svg]:size-5 ${ink[part.tone]}`}
                  >
                    {part.icon}
                  </span>
                  <span className="text-ink">{t(`lists.${part.key}`)}</span>
                  <span className="text-ink-2 tabular-nums">{part.value}</span>
                </li>
              ))}
            </ul>
          </div>
          {all.open > 0 ? (
            <CardText className="text-base">
              {t("lists.open", { count: all.open })}
            </CardText>
          ) : null}
          <ul className="flex flex-col divide-y divide-line">
            {lists.status.lists
              .filter((list) => list.ended > 0)
              .map((list) => (
                <li
                  key={list.key}
                  className="flex min-h-11 items-center justify-between gap-3 py-2"
                >
                  <span className="text-ink text-md">{list.name}</span>
                  <span className="shrink-0 text-base text-ink-2 tabular-nums">
                    {t("lists.row", { onTime: list.onTime, ended: list.ended })}
                  </span>
                </li>
              ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function HoursCard({
  data,
  t,
  paths,
  paired,
}: {
  data: InsightsData;
  t: T;
  paths: InsightsPaths;
  /** The schedule's card is beside it on a tablet. */
  paired: boolean;
}) {
  const days = useDays(data.window);
  const w = data.window;
  const hours = data.hours;
  if (!hours) return null;
  const busiest = busiestDay(hours.minutes as number[], w.days);
  const sentence = busiest
    ? t("hours.summary", {
        count: wholeHours(hours.total),
        busiest: t("hours.busiest", {
          day: dayWords(t, days, w.period, busiest),
        }),
      })
    : "";
  // One form for a day's hours, as the clock's own screens write them
  // ("7:30"): over the columns and in the table. The gridlines are whole
  // hours.
  const asHours = (minutes: number) => formatHours(Math.round(minutes));
  const chart = (
    <ColumnChart
      columns={w.days.map((day) => ({ key: day, label: days.column(day) }))}
      series={[
        {
          key: "hours",
          name: t("hours.hoursColumn"),
          tone: 1,
          values: hours.minutes.map((m) => m / 60),
        },
      ]}
      summary={t("hours.chartName")}
      labelEvery={w.period === "month" ? 7 : 1}
      // A month prints its highest day only: thirty totals don't fit.
      totals={w.period === "month" ? "most" : true}
      format={(value) => asHours(value * 60)}
      tickFormat={String}
    />
  );
  const table = (
    <ChartTable
      caption={t("hours.tableCaption")}
      rowLabel={t("orders.day")}
      totalLabel={t("orders.total")}
      rows={w.days.map((day) => ({ key: day, label: days.long(day) }))}
      total={false}
      series={[
        {
          key: "hours",
          name: t("hours.hoursColumn"),
          values: hours.minutes,
          format: asHours,
        },
        { key: "people", name: t("hours.peopleColumn"), values: hours.people },
      ]}
    />
  );
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-hours"
      role="region"
      className={cn(
        "flex flex-col gap-4 xl:col-span-6",
        paired ? "md:col-span-1" : "md:col-span-2",
      )}
    >
      <CardHead
        id="insights-hours"
        title={t("hours.title")}
        subtitle={t("hours.subtitle")}
      />
      {hours.total === 0 ? (
        <div className="flex flex-col gap-1">
          <CardText>{t("hours.empty")}</CardText>
          <NextStep href={paths.clock}>{t("openClock")}</NextStep>
        </div>
      ) : (
        <>
          <p className="text-ink text-md">{sentence}</p>
          <ChartWithTable
            period={w.period}
            chart={chart}
            table={table}
            label={t("orders.table")}
          />
        </>
      )}
    </Card>
  );
}

function ScheduleCard({
  data,
  t,
  paths,
  paired,
  note,
}: {
  data: InsightsData;
  t: T;
  paths: InsightsPaths;
  /** The hours card is beside it on a tablet. */
  paired: boolean;
  /** The business's, said while a department is shown (A5b). */
  note?: string;
}) {
  const days = useDays(data.window);
  const format = useFormatter();
  const number = (n: number) => format.number(n);
  const w = data.window;
  const schedule = data.schedule;
  if (!schedule) return null;
  const { total } = schedule;
  // A day is named only when no other had as many places open.
  const top = soleTopDay(schedule.missing, w.days);
  const sentence = [
    t("schedule.summary", { filled: total.filled, needed: total.needed }),
    t("schedule.short", { count: total.short }),
    top
      ? t(top.only ? "schedule.onlyOpen" : "schedule.mostOpen", {
          day: dayWords(t, days, w.period, top.day),
        })
      : null,
  ]
    .filter((part) => part !== null)
    .join(" ");
  const swaps = swapsWords(t, total);
  // Filled in the chart's first colour; what is still open in the warning's,
  // as the schedule's own screens mark a shift missing someone, with its
  // word in the legend.
  const series = [
    {
      key: "filled",
      name: t("schedule.filledColumn"),
      tone: 1 as const,
      values: schedule.filled,
    },
    {
      key: "open",
      name: t("schedule.openColumn"),
      tone: "warning" as const,
      values: schedule.missing,
    },
  ];
  const chart = (
    <ColumnChart
      columns={w.days.map((day) => ({ key: day, label: days.column(day) }))}
      series={series}
      summary={t("schedule.chartName")}
      labelEvery={w.period === "month" ? 7 : 1}
      // A stack's total is what the day needed. A month prints its highest
      // day only: thirty totals don't fit.
      totals={w.period === "month" ? "most" : true}
      format={number}
    />
  );
  const table = (
    <ChartTable
      caption={t("schedule.tableCaption", {
        away: schedule.awayCounted ? "yes" : "no",
      })}
      rowLabel={t("orders.day")}
      totalLabel={t("orders.total")}
      rows={w.days.map((day) => ({ key: day, label: days.long(day) }))}
      total={false}
      format={number}
      series={[
        {
          key: "needed",
          name: t("schedule.neededColumn"),
          values: schedule.filled.map((n, i) => n + (schedule.missing[i] ?? 0)),
        },
        {
          key: "filled",
          name: t("schedule.filledColumn"),
          values: schedule.filled,
        },
        {
          key: "open",
          name: t("schedule.openColumn"),
          values: schedule.missing,
        },
        {
          key: "short",
          name: t("schedule.shortColumn"),
          values: schedule.short,
        },
        // Days away only where the clock keeps them: zeros would say nobody
        // was away.
        ...(schedule.awayCounted
          ? [
              {
                key: "away",
                name: t("schedule.awayColumn"),
                values: schedule.away,
              },
            ]
          : []),
      ]}
    />
  );
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-schedule"
      role="region"
      className={cn(
        "flex flex-col gap-4 xl:col-span-6",
        paired ? "md:col-span-1" : "md:col-span-2",
      )}
    >
      <CardHead
        id="insights-schedule"
        title={t("schedule.title")}
        subtitle={t("schedule.subtitle")}
        note={note}
      />
      {total.shifts === 0 ? (
        <div className="flex flex-col gap-1">
          <CardText>{t("schedule.empty")}</CardText>
          <NextStep href={paths.schedule}>{t("openSchedule")}</NextStep>
        </div>
      ) : (
        <>
          <p className="text-ink text-md">{sentence}</p>
          <ChartLegend
            items={series.map((s) => ({
              key: s.key,
              name: s.name,
              tone: s.tone,
              total: number(s.values.reduce((a, b) => a + b, 0)),
            }))}
          />
          <ChartWithTable
            period={w.period}
            chart={chart}
            table={table}
            label={t("orders.table")}
          />
          {swaps ? (
            <div className="flex flex-col gap-1">
              <CardText className="text-base">{swaps}</CardText>
              {/* Those who see this card build the schedule and approve its swaps. */}
              {total.swapsWaiting > 0 ? (
                <NextStep href={paths.swaps}>{t("approveSwaps")}</NextStep>
              ) : null}
            </div>
          ) : null}
          {schedule.awayCounted && total.away > 0 ? (
            <CardText className="text-base">
              {t("schedule.away", { count: total.away })}
            </CardText>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** A date on the given weekday (0 Sunday), for its name: 7 February 2027 was a Sunday. */
const onWeekday = (weekday: number) =>
  `2027-02-${String(7 + weekday).padStart(2, "0")}`;

/**
 * An hour of the grid as the clock writes it ("20:00"), from the minute the
 * business day ends ("20:30" when it ends at 04:30).
 */
const hourWords = (hour: number, minute: number) =>
  `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

/**
 * A grid of weekdays by hours (A4b, A4c) with its table, which waits behind
 * "הצגה כטבלה" at every size: a grid of hours reads best whole. Rows by the
 * day's letter in Hebrew (א׳ … ש׳); English's letters repeat (S, T), so its
 * short name. An hour that starts off the hour ("11:30") is twice as wide as
 * one on it ("11"): fewer labels for fewer hours.
 */
function WeekHours({
  grid,
  window,
  summary,
  caption,
  total = false,
  format: write = String,
  t,
}: {
  grid: BusyGrid;
  window: InsightsData["window"];
  summary: string;
  caption: string;
  /** A total per day in the table: a count adds up, an average doesn't. */
  total?: boolean;
  format?: (value: number) => string;
  t: T;
}) {
  const days = useDays(window);
  const format = useFormatter();
  const rowDay = useLocale() === "he" ? "narrow" : "short";
  const chart = (
    <HeatGrid
      rows={grid.weekdays.map((weekday) => ({
        key: String(weekday),
        label: format.dateTime(new Date(`${onWeekday(weekday)}T12:00:00Z`), {
          weekday: rowDay,
          timeZone: "UTC",
        }),
      }))}
      columns={grid.hours.map((hour) => ({
        key: String(hour),
        label:
          grid.minute === 0
            ? String(hour).padStart(2, "0")
            : hourWords(hour, grid.minute),
      }))}
      values={grid.values}
      labelEvery={grid.hours.length > (grid.minute ? 4 : 8) ? 3 : 1}
      summary={summary}
      less={t("busy.less")}
      more={t("busy.more")}
    />
  );
  const table = (
    <ChartTable
      caption={caption}
      rowLabel={t("busy.dayColumn")}
      totalLabel={t("orders.total")}
      rows={grid.weekdays.map((weekday) => ({
        key: String(weekday),
        label: days.weekday(onWeekday(weekday)),
      }))}
      total={total}
      format={write}
      series={grid.hours.map((hour, c) => ({
        key: String(hour),
        name: hourWords(hour, grid.minute),
        values: grid.values.map((row) => row[c] ?? 0),
      }))}
    />
  );
  return <ChartOrTable chart={chart} table={table} label={t("orders.table")} />;
}

/**
 * The clock's busy hours (A4c), for a business that doesn't take orders at
 * the tables, or someone who doesn't run them: how many people were at work
 * on average, by weekday and hour, a night past midnight on the evening it
 * began, the busiest named when it is one, and when the fullest hours tie
 * (fixed shifts), how many were at work then. While nobody clocked in it
 * isn't drawn: the hours card above says so already. On a desktop its
 * words beside the grid, so the grid's cells stay cells.
 */
function StaffedCard({ data, t }: { data: InsightsData; t: T }) {
  const days = useDays(data.window);
  const format = useFormatter();
  const staffed = data.staffed;
  if (!staffed || staffed.grid.total === 0) return null;
  const { grid } = staffed;
  const busiest = grid.busiest;
  return (
    <Card
      padding="lg"
      aria-labelledby="insights-staffed"
      role="region"
      className="flex flex-col gap-4 md:col-span-2 xl:col-span-6 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:items-start xl:gap-x-8"
    >
      <div className="flex flex-col gap-4">
        <CardHead
          id="insights-staffed"
          title={t("staffed.title")}
          subtitle={t("staffed.subtitle")}
        />
        <p className="text-ink text-md">
          {busiest
            ? t.rich("staffed.busiest", {
                day: t("dayName", {
                  day: days.weekday(onWeekday(busiest.weekday)),
                }),
                from: hourWords(busiest.hour, grid.minute),
                to: hourWords((busiest.hour + 1) % 24, grid.minute),
                people: busiest.value,
                ltr,
              })
            : t("staffed.peak", { people: Math.max(...grid.values.flat()) })}
        </p>
      </div>
      <WeekHours
        grid={grid}
        window={data.window}
        summary={t("staffed.chartName")}
        caption={t("staffed.tableCaption")}
        format={(value) => format.number(value, { maximumFractionDigits: 1 })}
        t={t}
      />
    </Card>
  );
}

/**
 * Order taking (A4b): when the floor was busiest, the rounds the phones sent
 * by weekday and hour, and what was ordered most. One card under the others
 * while nothing was sent, saying what will show; else the grid with its
 * sentence and its table, and the dishes beside it from the tablet up.
 */
function OrdersTakenCards({
  data,
  paths,
  t,
  note,
}: {
  data: InsightsData;
  paths: InsightsPaths;
  t: T;
  /** The business's, said while a department is shown (A5b). */
  note?: string;
}) {
  const days = useDays(data.window);
  const orders = data.orders;
  if (!orders) return null;
  const { grid, dishes } = orders;
  if (grid.total === 0) {
    return (
      <Card
        padding="lg"
        aria-labelledby="insights-busy"
        role="region"
        className="flex flex-col gap-4 md:col-span-2 xl:col-span-6"
      >
        <CardHead
          id="insights-busy"
          title={t("busy.title")}
          subtitle={t("busy.subtitle")}
          note={note}
        />
        <div className="flex flex-col gap-1">
          <CardText>{t("busy.empty")}</CardText>
          <NextStep href={paths.orders}>{t("openOrders")}</NextStep>
        </div>
      </Card>
    );
  }
  const busiest = grid.busiest;
  const dayOf = (weekday: number) => days.weekday(onWeekday(weekday));
  return (
    <>
      <Card
        padding="lg"
        aria-labelledby="insights-busy"
        role="region"
        className="flex flex-col gap-4 md:col-span-1 xl:col-span-4"
      >
        <CardHead
          id="insights-busy"
          title={t("busy.title")}
          subtitle={t("busy.subtitle")}
          note={note}
        />
        <p className="text-ink text-md">
          {t("busy.total", { count: grid.total })}
          {busiest ? (
            <>
              {" "}
              {t.rich("busy.busiest", {
                day: t("dayName", { day: dayOf(busiest.weekday) }),
                from: hourWords(busiest.hour, grid.minute),
                to: hourWords((busiest.hour + 1) % 24, grid.minute),
                ltr,
              })}
            </>
          ) : null}
        </p>
        <WeekHours
          grid={grid}
          window={data.window}
          summary={t("busy.chartName")}
          caption={t("busy.tableCaption")}
          total
          t={t}
        />
      </Card>
      <Card
        padding="lg"
        aria-labelledby="insights-dishes"
        role="region"
        className="flex flex-col gap-4 md:col-span-1 xl:col-span-2"
      >
        <CardHead id="insights-dishes" title={t("dishes.title")} note={note} />
        <RankBars
          items={dishes.map((dish) => ({
            key: dish.item,
            label: dish.name,
            value: dish.quantity,
            valueLabel: t("dishes.quantity", { count: dish.quantity }),
          }))}
        />
      </Card>
    </>
  );
}
