import { z } from "zod";
import { addDays, weekStartOf } from "./availability";

/**
 * Analytics for one business (A1, A2): what its lists asked for, how many
 * went out on time, the hours the clock recorded, and how full the published
 * schedule was, per local day of a period.
 * The database counts (`public.insights_*`); this file reads what it returns
 * and shapes it for the cards. Counts only: no names, no money.
 */

/** The periods the screen offers: the week so far, or the month so far. */
export const INSIGHTS_PERIODS = ["week", "month"] as const;
export type InsightsPeriod = (typeof INSIGHTS_PERIODS)[number];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** `public.insights_list_orders`: per local day and list that asks quantities. */
export const listOrderRowSchema = z.object({
  day,
  list: z.string(),
  name: z.string(),
  /** How many such lists went out that day. */
  lists: z.number().int().nonnegative(),
  /** How many times an item was asked for in them. */
  lines: z.number().int().nonnegative(),
  /** The quantities asked, added up (units differ, so only for a total's sake). */
  quantity: z.number().nonnegative(),
});
export type ListOrderRow = z.infer<typeof listOrderRowSchema>;

/** `public.insights_list_items`: the items asked for most in the period. */
export const listItemRowSchema = z.object({
  item_key: z.string(),
  label: z.string(),
  hint: z.string().nullable(),
  list_name: z.string(),
  times: z.number().int().nonnegative(),
  requested: z.number().nonnegative(),
  given: z.number().nonnegative(),
  /**
   * What it is counted in, when every time it was asked said the same
   * (A3b); then `requested` is an amount in it. Null otherwise.
   */
  unit: z.string().nullable().default(null),
});
export type ListItemRow = z.infer<typeof listItemRowSchema>;

/** `public.insights_list_status`: per local day and list, how lists ended. */
export const listStatusRowSchema = z.object({
  day,
  list: z.string(),
  name: z.string(),
  onTime: z.number().int().nonnegative(),
  late: z.number().int().nonnegative(),
  missed: z.number().int().nonnegative(),
  open: z.number().int().nonnegative(),
});
export type ListStatusRow = z.infer<typeof listStatusRowSchema>;

/** `public.insights_hours`: per local day, minutes recorded and how many people. */
export const hoursRowSchema = z.object({
  day,
  minutes: z.number().int().nonnegative(),
  people: z.number().int().nonnegative(),
});
export type HoursRow = z.infer<typeof hoursRowSchema>;

const count = z.number().int().nonnegative();

/**
 * `public.insights_coverage` (A2): per local day, the shifts of published
 * weeks, the places they need and those filled (at most what each needs),
 * the shifts left short, how many people were away, and the shift swaps
 * asked for that day's shifts, approved and still waiting.
 */
export const coverageRowSchema = z.object({
  day,
  shifts: count,
  needed: count,
  filled: count,
  short: count,
  away: count,
  swaps_asked: count,
  swaps_approved: count,
  swaps_waiting: count,
  swaps_lapsed: count,
});
export type CoverageRow = z.infer<typeof coverageRowSchema>;

/**
 * `public.insights_orders` (A4a): what order taking sent and kept (a line
 * not taken back or cancelled, of an order not cancelled), per business
 * day (each round's own, by when it was sent), per weekday of it (0 Sunday)
 * and hour, and per dish, the most first. One object, as the database gives
 * it: `dayEnds` is when the business day ends (order taking's dayEndsAt), so
 * a grid of hours can start there; each hour runs from its minute (with
 * 04:30, hour 12 is 12:30 to 13:30). Counts only: nobody who sent anything,
 * no money.
 */
export const ordersInsightSchema = z.object({
  dayEnds: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  days: z.array(z.object({ day, rounds: count, quantity: count })),
  busy: z.array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      hour: z.number().int().min(0).max(23),
      rounds: count,
      quantity: count,
    }),
  ),
  dishes: z.array(
    z.object({
      item: z.string(),
      name: z.string(),
      lines: count,
      quantity: count,
    }),
  ),
});
export type OrdersInsight = z.infer<typeof ordersInsightSchema>;

/**
 * `public.insights_clock_busy` (A4c): per weekday (0 Sunday) and hour of the
 * business's clock with anyone at work, the minutes worked in it (as
 * `insights_hours` counts them, split by the hour) and how many such hours
 * the window has had by now. Counts only: nobody who worked, no money.
 */
export const clockBusySchema = z.object({
  busy: z.array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      hour: z.number().int().min(0).max(23),
      minutes: count,
      hours: z.number().int().min(1),
    }),
  ),
});
export type ClockBusy = z.infer<typeof clockBusySchema>;

/** One cell of a grid of weekdays by hours: what it holds. */
export type GridCell = { weekday: number; hour: number; value: number };

/** When order taking's floor was busiest (A4b): weekdays by hours. */
export type BusyGrid = {
  /** The rows: weekdays (0 Sunday), from the business's first day of the week. */
  weekdays: number[];
  /**
   * The columns: local hours in the business day's order, from when it ends
   * (05:00 means 5, 6, … 4), the first and last with anything sent and every
   * hour between them. None when nothing was sent.
   */
  hours: number[];
  /**
   * The minute each hour starts at: the day's end's (0 unless dayEndsAt is
   * set off the hour; with 04:30, hour 12 is 12:30 to 13:30).
   */
  minute: number;
  /** What each cell holds (the rounds sent, the people at work), by row and column. */
  values: number[][];
  total: number;
  /** The one weekday and hour that holds more than any other; null on a tie. */
  busiest: GridCell | null;
};

/**
 * Cells of weekdays by hours laid out as a grid: `insights_orders`' rounds
 * (A4b), the clock's people at work (A4c). `dayEnds` is when a day ends and
 * the next begins, the grid's first hour and its minute.
 */
export function busyGrid(input: {
  cells: readonly GridCell[];
  dayEnds: string;
  weekStartsOn: number;
}): BusyGrid {
  const first = Number(input.dayEnds.slice(0, 2));
  const minute = Number(input.dayEnds.slice(3, 5));
  const weekdays = Array.from(
    { length: 7 },
    (_, i) => (input.weekStartsOn + i) % 7,
  );
  const dayHours = Array.from({ length: 24 }, (_, i) => (first + i) % 24);
  const held = new Map(
    input.cells.map((cell) => [`${cell.weekday}:${cell.hour}`, cell.value]),
  );
  const at = (weekday: number, hour: number) =>
    held.get(`${weekday}:${hour}`) ?? 0;
  const used = dayHours.map((hour) => weekdays.some((d) => at(d, hour) > 0));
  const from = used.indexOf(true);
  const hours =
    from === -1 ? [] : dayHours.slice(from, used.lastIndexOf(true) + 1);
  let busiest: BusyGrid["busiest"] = null;
  let tied = false;
  for (const cell of input.cells) {
    if (cell.value <= 0) continue;
    if (!busiest || cell.value > busiest.value) {
      busiest = { weekday: cell.weekday, hour: cell.hour, value: cell.value };
      tied = false;
    } else if (cell.value === busiest.value) {
      tied = true;
    }
  }
  return {
    weekdays,
    hours,
    minute,
    values: weekdays.map((d) => hours.map((hour) => at(d, hour))),
    total: input.cells.reduce((sum, cell) => sum + cell.value, 0),
    busiest: tied ? null : busiest,
  };
}

/** `insights_orders`' grid cells: the rounds sent. */
export const roundCells = (busy: OrdersInsight["busy"]): GridCell[] =>
  busy.map((cell) => ({
    weekday: cell.weekday,
    hour: cell.hour,
    value: cell.rounds,
  }));

/**
 * The clock's busy hours (A4c) as grid cells: how many people were at work
 * on average in each weekday's hour (the minutes worked over the hours the
 * window had, to a tenth). The day starts after the longest stretch of
 * hours with nobody at work, so a night that runs past midnight stays on
 * the row of the evening it began: the hours before that start move to the
 * day before. With no empty hour, the day starts at the quietest.
 */
export function staffedCells(busy: ClockBusy["busy"]): {
  cells: GridCell[];
  dayStarts: string;
} {
  const perHour = Array.from({ length: 24 }, (_, hour) =>
    busy
      .filter((cell) => cell.hour === hour)
      .reduce((sum, cell) => sum + cell.minutes, 0),
  );
  const start = dayStartOf(perHour);
  return {
    dayStarts: `${String(start).padStart(2, "0")}:00`,
    cells: busy.map((cell) => ({
      weekday: cell.hour < start ? (cell.weekday + 6) % 7 : cell.weekday,
      hour: cell.hour,
      value: Math.round((cell.minutes / 60 / cell.hours) * 10) / 10,
    })),
  };
}

/** The hour after the longest run of empty hours, round the clock. */
function dayStartOf(perHour: readonly number[]): number {
  const at = (hour: number) => perHour[(hour + 24) % 24] ?? 0;
  if (perHour.every((minutes) => minutes === 0)) return 0;
  let start = -1;
  let longest = 0;
  for (let hour = 0; hour < 24; hour++) {
    // A run begins after an hour with someone at work.
    if (at(hour) !== 0 || at(hour - 1) === 0) continue;
    let length = 0;
    while (length < 24 && at(hour + length) === 0) length++;
    if (length > longest) {
      longest = length;
      start = (hour + length) % 24;
    }
  }
  if (start !== -1) return start;
  let quietest = 0;
  for (let hour = 1; hour < 24; hour++) {
    if (at(hour) < at(quietest)) quietest = hour;
  }
  return quietest;
}

export type InsightsWindow = {
  period: InsightsPeriod;
  /** The first day of the period. */
  start: string;
  /** Its last day shown: today while the period is under way. */
  end: string;
  /** Every day from start to end. */
  days: string[];
  /** The same stretch one period earlier, for "more or less than". */
  previous: { start: string; end: string };
  /** Whether the period is the current one (a later one can't be opened). */
  current: boolean;
  /** The `at` of the period before, and of the one after (null: none yet). */
  before: string;
  after: string | null;
};

function monthStart(date: string): string {
  return `${date.slice(0, 8)}01`;
}

function monthEnd(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 8)}${String(last).padStart(2, "0")}`;
}

function daysFrom(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * The days a period covers. `at` is any day in it (today when missing or not
 * a date, and never after today); a period under way ends today, and is
 * compared with as many days of the period before.
 */
export function insightsWindow(
  period: InsightsPeriod,
  at: string | undefined,
  today: string,
  weekStartsOn: 0 | 1,
): InsightsWindow {
  const valid =
    at && day.safeParse(at).success && !Number.isNaN(Date.parse(at));
  const pick = valid && at <= today ? at : today;
  if (period === "week") {
    const start = weekStartOf(pick, weekStartsOn);
    const full = addDays(start, 6);
    const end = full < today ? full : today;
    const length = daysFrom(start, end).length;
    const prevStart = addDays(start, -7);
    const next = addDays(start, 7);
    return {
      period,
      start,
      end,
      days: daysFrom(start, end),
      previous: { start: prevStart, end: addDays(prevStart, length - 1) },
      current: end === today,
      before: prevStart,
      after: next <= today ? next : null,
    };
  }
  const start = monthStart(pick);
  const full = monthEnd(pick);
  const end = full < today ? full : today;
  const length = daysFrom(start, end).length;
  const prevStart = monthStart(addDays(start, -1));
  const prevFull = monthEnd(prevStart);
  const prevEnd = addDays(prevStart, length - 1);
  const next = addDays(full, 1);
  return {
    period,
    start,
    end,
    days: daysFrom(start, end),
    previous: {
      start: prevStart,
      end: [prevEnd, prevFull].sort()[0] as string,
    },
    current: end === today,
    before: prevStart,
    after: next <= today ? next : null,
  };
}

/** The colours a chart has; more series than this go into "the rest". */
export const CHART_TONES = 4;

export type ChartSeries = {
  key: string;
  /** The list's name, or null for "the rest" (the screen words it). */
  name: string | null;
  /** One value per day of the window. */
  values: number[];
  total: number;
};

/**
 * How many times an item was asked for, per day and list: one series per
 * list, the most asked first, and past `CHART_TONES - 1` lists the rest added
 * into one, so four colours always do.
 */
export function ordersSeries(
  rows: readonly ListOrderRow[],
  days: readonly string[],
): { series: ChartSeries[]; totals: number[]; total: number } {
  const index = new Map(days.map((d, i) => [d, i]));
  const byList = new Map<string, ChartSeries>();
  for (const row of rows) {
    const at = index.get(row.day);
    if (at === undefined) continue;
    let series = byList.get(row.list);
    if (!series) {
      series = {
        key: row.list,
        name: row.name,
        values: days.map(() => 0),
        total: 0,
      };
      byList.set(row.list, series);
    }
    series.values[at] = (series.values[at] ?? 0) + row.lines;
    series.total += row.lines;
  }
  const ranked = [...byList.values()]
    .filter((s) => s.total > 0)
    .sort(
      (a, b) => b.total - a.total || (a.name ?? "").localeCompare(b.name ?? ""),
    );
  let series = ranked;
  if (ranked.length > CHART_TONES) {
    const rest: ChartSeries = {
      key: "rest",
      name: null,
      values: days.map(() => 0),
      total: 0,
    };
    for (const s of ranked.slice(CHART_TONES - 1)) {
      s.values.forEach((v, i) => {
        rest.values[i] = (rest.values[i] ?? 0) + v;
      });
      rest.total += s.total;
    }
    series = [...ranked.slice(0, CHART_TONES - 1), rest];
  }
  const totals = days.map((_, i) =>
    series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0),
  );
  return { series, totals, total: totals.reduce((a, b) => a + b, 0) };
}

export type StatusCounts = {
  onTime: number;
  late: number;
  missed: number;
  open: number;
};

export type ListStatus = StatusCounts & {
  key: string;
  name: string;
  ended: number;
};

/**
 * How the period's lists ended, all together and per list (the lists that
 * ended most first). Open lists are still under way: they count in neither.
 */
export function listStatus(rows: readonly ListStatusRow[]): {
  all: StatusCounts & { ended: number };
  lists: ListStatus[];
} {
  const byList = new Map<string, ListStatus>();
  const all = { onTime: 0, late: 0, missed: 0, open: 0, ended: 0 };
  for (const row of rows) {
    let list = byList.get(row.list);
    if (!list) {
      list = {
        key: row.list,
        name: row.name,
        onTime: 0,
        late: 0,
        missed: 0,
        open: 0,
        ended: 0,
      };
      byList.set(row.list, list);
    }
    for (const part of ["onTime", "late", "missed", "open"] as const) {
      list[part] += row[part];
      all[part] += row[part];
    }
    const ended = row.onTime + row.late + row.missed;
    list.ended += ended;
    all.ended += ended;
  }
  const lists = [...byList.values()].sort(
    (a, b) => b.ended - a.ended || a.name.localeCompare(b.name),
  );
  return { all, lists };
}

/** Minutes per day of the window (0 where the clock recorded nothing). */
export function minutesPerDay(
  rows: readonly HoursRow[],
  days: readonly string[],
): { minutes: number[]; people: number[]; total: number } {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const minutes = days.map((d) => byDay.get(d)?.minutes ?? 0);
  const people = days.map((d) => byDay.get(d)?.people ?? 0);
  return { minutes, people, total: minutes.reduce((a, b) => a + b, 0) };
}

/** The schedule's card (A2): per day of the window, and the period's sums. */
export type Coverage = {
  /** Places filled, per day. */
  filled: number[];
  /** Places still open, per day: needed less filled. */
  missing: number[];
  /** Shifts left short, per day. */
  short: number[];
  /** People away, per day. */
  away: number[];
  /**
   * Whether days away are counted: only with the clock on, which keeps them.
   * Without it the zeros would read as "nobody was away".
   */
  awayCounted: boolean;
  total: {
    shifts: number;
    needed: number;
    filled: number;
    short: number;
    away: number;
    swapsAsked: number;
    swapsApproved: number;
    /** Still to be decided, before their shift begins. */
    swapsWaiting: number;
    /** Never decided: their shift began first, and nobody can now. */
    swapsLapsed: number;
  };
};

/** Each day's schedule in its place, zero where nothing was published. */
export function coveragePerDay(
  rows: readonly CoverageRow[],
  days: readonly string[],
  awayCounted = true,
): Coverage {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const at = days.map((d) => byDay.get(d));
  const sum = (pick: (row: CoverageRow) => number) =>
    at.reduce((total, row) => total + (row ? pick(row) : 0), 0);
  return {
    filled: at.map((row) => row?.filled ?? 0),
    missing: at.map((row) => (row ? row.needed - row.filled : 0)),
    short: at.map((row) => row?.short ?? 0),
    away: at.map((row) => row?.away ?? 0),
    awayCounted,
    total: {
      shifts: sum((row) => row.shifts),
      needed: sum((row) => row.needed),
      filled: sum((row) => row.filled),
      short: sum((row) => row.short),
      away: sum((row) => row.away),
      swapsAsked: sum((row) => row.swaps_asked),
      swapsApproved: sum((row) => row.swaps_approved),
      swapsWaiting: sum((row) => row.swaps_waiting),
      swapsLapsed: sum((row) => row.swaps_lapsed),
    },
  };
}

/** Whole hours, rounded to the nearest, for a sentence or an axis. */
export function wholeHours(minutes: number): number {
  return Math.round(minutes / 60);
}

/**
 * A change worth saying in words: the difference, and whether it is up or
 * down. Null when there is nothing to compare with.
 */
export function changeOf(
  now: number,
  before: number,
): { by: number; way: "up" | "down" | "same" } | null {
  if (before === 0 && now === 0) return null;
  if (before === 0) return { by: now, way: "up" };
  const by = now - before;
  return { by: Math.abs(by), way: by > 0 ? "up" : by < 0 ? "down" : "same" };
}

/** The day that asked most, or null when nothing was asked. */
export function busiestDay(
  totals: readonly number[],
  days: readonly string[],
): string | null {
  let best = -1;
  let at: string | null = null;
  totals.forEach((value, i) => {
    if (value > best && value > 0) {
      best = value;
      at = days[i] ?? null;
    }
  });
  return at;
}

/**
 * The one day with the most, for "ביום שני חסרו הכי הרבה אנשים": null when
 * nothing is there or two days share the most, where naming one would be
 * wrong. `only` says it was the only day with any.
 */
export function soleTopDay(
  values: readonly number[],
  days: readonly string[],
): { day: string; only: boolean } | null {
  const most = Math.max(0, ...values);
  if (most === 0) return null;
  const top = values.flatMap((value, i) => (value === most ? [i] : []));
  if (top.length !== 1) return null;
  const day = days[top[0] ?? -1];
  if (day === undefined) return null;
  return { day, only: values.filter((value) => value > 0).length === 1 };
}

/**
 * "מה כדאי לבדוק" (A3): what stands out in the period, each something a
 * person can go and fix. Counts only, as the cards: no names of people.
 */
export type Finding =
  /** Shifts of next week's published schedule still missing someone. */
  | { kind: "nextWeek"; week: string; short: number }
  /** A list that didn't end on time (late or not done) `LATE_TIMES` or more. */
  | { kind: "late"; list: string; name: string; late: number; ended: number }
  /** The day that asked most, by `ratio` times a usual day's asking. */
  | { kind: "busy"; day: string; ratio: number };

/** At most this many findings, the most urgent first. */
export const FINDINGS_SHOWN = 3;
/** A list late or not done this many times in the period is worth a look. */
export const LATE_TIMES = 3;
/** Of the late lists, at most this many, so one bad week isn't all it says. */
const LATE_SHOWN = 2;
/** A day that asked this many times the usual day's asking or more. */
export const BUSY_RATIO = 1.5;
/** Days with asking needed before a "usual day" means anything. */
const BUSY_DAYS = 4;
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

/**
 * The period's minutes against the same stretch before, day by day as far as
 * both go. A period under way leaves its last day, today, out of both sides,
 * since it isn't over: compared whole with the same day before, every morning
 * would read as "down". The hero's change line says it.
 */
export function hoursCompared(input: {
  minutes: readonly number[];
  /** The same stretch before, day by day in the same order. */
  previous: readonly number[];
  /** Whether the last day is today, still under way. */
  partialLast: boolean;
}): { now: number; before: number } {
  const { minutes, previous, partialLast } = input;
  const length = Math.max(
    0,
    Math.min(
      partialLast ? minutes.length - 1 : minutes.length,
      previous.length,
    ),
  );
  const sum = (values: readonly number[]) =>
    values.slice(0, length).reduce((a, b) => a + b, 0);
  return { now: sum(minutes), before: sum(previous) };
}

/**
 * What is worth checking, most urgent first, at most `FINDINGS_SHOWN`:
 * next week's shifts still missing someone, lists that keep ending late, and
 * a day that asked half as much again as a usual one. A card the person can't
 * see passes null, and says nothing here either. The hours have no row: the
 * hero above already says how they changed (`hoursCompared`).
 */
export function worthChecking(input: {
  nextWeek: { start: string; short: number } | null;
  lists: readonly ListStatus[] | null;
  orders: { totals: readonly number[]; days: readonly string[] } | null;
}): Finding[] {
  const found: Finding[] = [];
  if (input.nextWeek && input.nextWeek.short > 0) {
    found.push({
      kind: "nextWeek",
      week: input.nextWeek.start,
      short: input.nextWeek.short,
    });
  }
  if (input.lists) {
    const late = input.lists
      .map((list) => ({ list, late: list.late + list.missed }))
      .filter(({ late }) => late >= LATE_TIMES)
      .sort((a, b) => b.late - a.late || a.list.name.localeCompare(b.list.name))
      .slice(0, LATE_SHOWN);
    for (const { list, late: times } of late) {
      found.push({
        kind: "late",
        list: list.key,
        name: list.name,
        late: times,
        ended: list.ended,
      });
    }
  }
  if (input.orders) {
    const asked = input.orders.totals.filter((n) => n > 0);
    const top = soleTopDay(input.orders.totals, input.orders.days);
    if (asked.length >= BUSY_DAYS && top) {
      const usual = median(asked);
      const most = Math.max(...asked);
      const ratio = usual > 0 ? most / usual : 0;
      if (ratio >= BUSY_RATIO) {
        // Down to one decimal, so the sentence never says more than it was.
        found.push({
          kind: "busy",
          day: top.day,
          ratio: Math.floor(ratio * 10) / 10,
        });
      }
    }
  }
  return found.slice(0, FINDINGS_SHOWN);
}

/**
 * Gridline steps for a chart whose highest value is `max`: whole numbers,
 * one, two, five or ten times a power of ten, three or four lines.
 */
export function chartTicks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const whole = Math.max(1, Math.round(step));
  const ticks: number[] = [];
  for (let v = 0; v <= max + whole - 1 && ticks.length < 6; v += whole)
    ticks.push(v);
  return ticks;
}
