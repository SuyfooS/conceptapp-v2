import { addDays, weekStartOf } from "@domain/availability";
import {
  busyGrid,
  type ClockBusy,
  type CoverageRow,
  coveragePerDay,
  type HoursRow,
  type InsightsPeriod,
  insightsWindow,
  type ListItemRow,
  type ListOrderRow,
  type ListStatusRow,
  listStatus,
  minutesPerDay,
  type OrdersInsight,
  ordersSeries,
  roundCells,
  staffedCells,
} from "@domain/insights";
import type { InsightsData } from "../../../(app)/insights/insights-types";

/**
 * The analytics screen's twin data (A1b to A4b): a made-up restaurant's
 * lists, hours, schedule and orders taken at the tables, and two shifts next
 * week still missing someone,
 * the same every day, so the screen is drawn on a fixed Thursday,
 * 11 February 2027, whatever today is. Mock rows, standing in for what
 * `public.insights_*` return.
 */
export const DEMO_TODAY = "2027-02-11";

const ORDER_LISTS = [
  { list: "t-kitchen", name: "הזמנת מטבח", base: 14 },
  { list: "t-bar", name: "הזמנת בר", base: 8 },
  { list: "t-stand", name: "הזמנת דוכן", base: 5 },
  { list: "t-floor", name: "הזמנת אולם", base: 3 },
  { list: "t-office", name: "הזמנה למשרד", base: 1 },
];

/**
 * Rounds sent from the phones in a week, by weekday (0 Sunday) and the
 * hours 11 to 23 and on past midnight: lunch and dinner, Thursday's and
 * Friday's evenings the busiest, Friday's 20:00 most of all; closed on
 * Saturday until the evening.
 */
const LUNCH_DINNER = [1, 4, 5, 2, 0, 0, 0, 1, 3, 4, 3, 1, 0, 0];
const ROUNDS_BY_WEEKDAY = [
  LUNCH_DINNER,
  LUNCH_DINNER,
  [1, 3, 4, 2, 0, 0, 1, 1, 3, 5, 3, 1, 0, 0],
  [1, 4, 5, 2, 1, 0, 1, 2, 4, 5, 4, 2, 1, 0],
  [2, 5, 6, 3, 1, 1, 2, 3, 6, 8, 7, 4, 2, 1],
  [2, 5, 6, 3, 1, 1, 2, 4, 7, 10, 8, 5, 3, 1],
  [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 1, 0, 0],
];

/** The dishes, as the menu names them, with what a week orders of each. */
const DISHES = [
  ["m-hummus", "חומוס עם פול", 64],
  ["m-beer", "בירה מהחבית", 58],
  ["m-shakshuka", "שקשוקה", 41],
  ["m-salad", "סלט ירקות", 37],
  ["m-lemonade", "לימונדה", 33],
  ["m-fries", "צ׳יפס", 29],
  ["m-schnitzel", "שניצל", 22],
  ["m-espresso", "אספרסו", 18],
] as const;

/**
 * The same restaurant's people at work (A4c's `?state=clock`, as if it took
 * no orders at the tables), by weekday and the hours 10 to 01: a lunch and a
 * dinner shift, Friday at 19:00 the fullest, the night past midnight its
 * own, closed on Saturday until the evening.
 */
const SERVICE = [2, 4, 5, 5, 3, 2, 3, 5, 6, 6, 5, 3, 2, 1, 0, 0];
const PEOPLE_BY_WEEKDAY = [
  SERVICE,
  SERVICE,
  SERVICE,
  [2, 4, 5, 5, 3, 3, 4, 6, 7, 7, 6, 4, 3, 2, 0, 0],
  [3, 5, 6, 6, 4, 4, 5, 7, 8, 8, 7, 5, 4, 3, 1, 0],
  [3, 5, 6, 6, 4, 4, 5, 8, 9, 10, 8, 6, 5, 4, 2, 1],
  [0, 0, 0, 0, 0, 0, 0, 3, 4, 4, 4, 3, 2, 1, 0, 0],
];

/**
 * A business of fixed shifts (`?state=clockEven`): three people from 08:00
 * to 16:00, Sunday to Thursday, so no hour is the fullest on its own.
 */
const SHIFT = [3, 3, 3, 3, 3, 3, 3, 3];
const EVEN_BY_WEEKDAY = [SHIFT, SHIFT, SHIFT, SHIFT, SHIFT, [], []];

/** What `insights_clock_busy` would return: a week's people, as many weeks as the window has. */
function clockRead(
  weeks: number,
  byWeekday: number[][] = PEOPLE_BY_WEEKDAY,
  first = 10,
): ClockBusy {
  return {
    busy: byWeekday.flatMap((hours, weekday) =>
      hours.flatMap((people, i) => {
        if (people === 0) return [];
        const hour = (first + i) % 24;
        // The hours after midnight are the next calendar day's, as the
        // database counts them.
        const day = hour < first ? (weekday + 1) % 7 : weekday;
        return [
          { weekday: day, hour, minutes: people * 60 * weeks, hours: weeks },
        ];
      }),
    ),
  };
}

/** What `insights_orders` would return: a week's pattern, as many times as the window has weeks. */
function ordersRead(weeks: number): OrdersInsight {
  return {
    dayEnds: "05:00",
    days: [],
    busy: ROUNDS_BY_WEEKDAY.flatMap((hours, weekday) =>
      hours.flatMap((rounds, i) =>
        rounds > 0
          ? [
              {
                weekday,
                hour: (11 + i) % 24,
                rounds: rounds * weeks,
                quantity: rounds * weeks * 3,
              },
            ]
          : [],
      ),
    ),
    dishes: DISHES.map(([item, name, quantity]) => ({
      item,
      name,
      lines: Math.ceil((quantity * weeks) / 2),
      quantity: quantity * weeks,
    })),
  };
}

/** The twin's own list templates (`demoTemplates`), so their rows open. */
const STATUS_LISTS = [
  { list: "t-kitchen-opening", name: "פתיחת מטבח" },
  { list: "t-kitchen-closing", name: "סגירת מטבח" },
  { list: "t-weekly-cleaning", name: "ניקיון שבועי" },
];

/** A day's swing, by its place in the week: Thursday and Friday ask most. */
const WEEKDAY = [1, 0.8, 0.9, 1, 1.5, 1.8, 0.4];

function weekdayOf(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay();
}

function daysUntil(start: string, end: string): string[] {
  const out: string[] = [];
  for (
    let d = new Date(`${start}T12:00:00Z`);
    d.toISOString().slice(0, 10) <= end;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function orderRows(days: readonly string[]): ListOrderRow[] {
  return days.flatMap((day, i) =>
    ORDER_LISTS.map(({ list, name, base }) => {
      const lines = Math.round(
        base * (WEEKDAY[weekdayOf(day)] ?? 1) + ((i * 7 + base) % 3),
      );
      return { day, list, name, lists: 1, lines, quantity: lines * 3 };
    }),
  );
}

function statusRows(days: readonly string[]): ListStatusRow[] {
  return days.flatMap((day, i) =>
    STATUS_LISTS.filter(
      (l) => l.list !== "t-weekly-cleaning" || weekdayOf(day) === 4,
    ).map(({ list, name }, k) => {
      // The kitchen's closing runs late early in the week, for "מה כדאי
      // לבדוק" (A3).
      const late =
        (i + k) % 5 === 0 ||
        (list === "t-kitchen-closing" &&
          weekdayOf(day) >= 1 &&
          weekdayOf(day) <= 3)
          ? 1
          : 0;
      const missed = (i + k) % 11 === 3 ? 1 : 0;
      const open = day === DEMO_TODAY && list === "t-kitchen-closing" ? 1 : 0;
      return {
        day,
        list,
        name,
        onTime: open || late || missed ? 0 : 1,
        late: open ? 0 : late,
        missed: open || late ? 0 : missed,
        open,
      };
    }),
  );
}

function hoursRows(days: readonly string[]): HoursRow[] {
  return days.map((day, i) => {
    const people = Math.round(6 * (WEEKDAY[weekdayOf(day)] ?? 1)) + (i % 2);
    return { day, minutes: people * 7 * 60 + ((i * 37) % 60), people };
  });
}

/**
 * The published schedule (A2): more places on the weekend, one short now and
 * then, someone away every third day, a swap every fifth.
 */
function coverageRows(days: readonly string[]): CoverageRow[] {
  return days.map((day, i) => {
    const needed = Math.round(8 * (WEEKDAY[weekdayOf(day)] ?? 1));
    const open = i % 4 === 2 ? 1 + (i % 3) : 0;
    const swaps = i % 5 === 1 ? 1 : 0;
    const waiting = swaps > 0 && i > 5 ? 1 : 0;
    return {
      day,
      shifts: 3,
      needed,
      filled: needed - open,
      short: open > 0 ? 1 : 0,
      away: i % 3 === 0 ? 1 : 0,
      swaps_asked: swaps,
      swaps_approved: swaps - waiting,
      swaps_waiting: waiting,
      swaps_lapsed: 0,
    };
  });
}

const ITEMS: ListItemRow[] = [
  ["tomatoes", "עגבניות", "ק״ג", "הזמנת מטבח", 9],
  ["lemons", "לימונים", null, "הזמנת בר", 8],
  ["onions", "בצל", "ק״ג", "הזמנת מטבח", 7],
  ["ice", "קרח", "שקיות", "הזמנת בר", 6],
  ["milk", "חלב", "קרטונים", "הזמנת דוכן", 6],
  ["napkins", "מפיות", "חבילות", "הזמנת אולם", 4],
  ["oil", "שמן זית", "ליטר", "הזמנת מטבח", 3],
  ["cups", "כוסות חד־פעמיות", null, "הזמנת דוכן", 2],
].map(([item_key, label, unit, list_name, times]) => ({
  item_key: item_key as string,
  label: label as string,
  hint: null,
  list_name: list_name as string,
  times: times as number,
  requested: (times as number) * 4,
  given: (times as number) * 4,
  // What each is counted in (A3b), the same every time it was asked.
  unit: unit as string | null,
}));

/** The restaurant's departments, each with its share of the numbers. */
const DEMO_DEPARTMENTS = [
  {
    key: "kitchen",
    name: "מטבח",
    share: 0.45,
    lists: ["t-kitchen", "t-kitchen-opening", "t-kitchen-closing"],
    names: ["הזמנת מטבח"],
  },
  {
    key: "floor",
    name: "אולם",
    share: 0.35,
    lists: ["t-floor", "t-stand", "t-weekly-cleaning"],
    names: ["הזמנת אולם", "הזמנת דוכן"],
  },
  {
    key: "bar",
    name: "בר",
    share: 0.2,
    lists: ["t-bar"],
    names: ["הזמנת בר"],
  },
];

/**
 * What the twin draws for each `?state=`: the owner's week (the default),
 * the month, a new business with nothing yet, someone who sees only the
 * hours, only the lists or only the schedule (and order taking, A4b), someone who sees none of them
 * (`nothing`), the business without order taking (`clock`, A4c: its people
 * at work in its place) and one of fixed shifts (`clockEven`), a business with the lists, the clock and the schedule off
 * (`off`), numbers still on their way (`updating`), and a week where every
 * kind of "מה כדאי לבדוק" stands out (`check`, A3): next week's open shifts,
 * a list late, and today's lists asking twice as much.
 */
export function demoInsights(
  state: string | undefined,
  period: InsightsPeriod,
  at: string | undefined,
  department?: string,
): InsightsData {
  const window = insightsWindow(period, at, DEMO_TODAY, 0);
  // The department filter (A5b): the restaurant's three, each a share of
  // the hours and the orders, where the lists or the hours are seen.
  const filterable =
    state !== "scheduleOnly" && state !== "nothing" && state !== "off";
  const chosen = filterable
    ? (DEMO_DEPARTMENTS.find((d) => d.key === department) ?? null)
    : null;
  const share = chosen?.share ?? 1;
  const part = (n: number) =>
    share === 1 ? n : Math.max(1, Math.round(n * share));
  // No order taking (A4c): the clock's busy hours in its place.
  const clockOnly = state === "clock" || state === "clockEven";
  const empty = state === "empty";
  const allDays = daysUntil(window.previous.start, window.end);
  const shown = (day: string) => day >= window.start && day <= window.end;
  const check = state === "check";
  const hours = (empty ? [] : hoursRows(allDays)).map((row) =>
    share === 1
      ? row
      : {
          ...row,
          minutes: Math.round(row.minutes * share),
          people: part(row.people),
        },
  );
  const orders = (empty ? [] : orderRows(window.days))
    .map((row) =>
      check && row.day === DEMO_TODAY ? { ...row, lines: row.lines * 2 } : row,
    )
    // A department's orders: those it asked, as the database reads them.
    .filter((row) => !chosen || chosen.lists.includes(row.list));
  const lists =
    state === "hoursOnly" ||
    state === "scheduleOnly" ||
    state === "nothing" ||
    state === "off"
      ? null
      : {
          orders: ordersSeries(orders, window.days),
          // A department's items: those of the orders it asked.
          items: empty
            ? []
            : ITEMS.filter(
                (row) => !chosen || chosen.names.includes(row.list_name),
              ),
          status: listStatus(
            empty
              ? []
              : statusRows(window.days).filter(
                  (row) => !chosen || chosen.lists.includes(row.list),
                ),
          ),
        };
  const hoursCard =
    state === "listsOnly" ||
    state === "scheduleOnly" ||
    state === "nothing" ||
    state === "off"
      ? null
      : {
          ...minutesPerDay(
            hours.filter((r) => shown(r.day)),
            window.days,
          ),
          previousTotal: hours
            .filter(
              (r) =>
                r.day >= window.previous.start && r.day <= window.previous.end,
            )
            .reduce((sum, r) => sum + r.minutes, 0),
          previous: minutesPerDay(
            hours,
            daysUntil(window.previous.start, window.previous.end),
          ).minutes,
        };
  const scheduleSeen =
    state !== "hoursOnly" &&
    state !== "listsOnly" &&
    state !== "nothing" &&
    state !== "off";
  // Order taking's cards, beside the schedule's (A4b): none sent yet in a
  // new business.
  const sent = empty
    ? { dayEnds: "05:00", days: [], busy: [], dishes: [] }
    : ordersRead(Math.max(1, Math.round(window.days.length / 7)));
  return {
    window,
    notYet: state === "updating",
    missing: state === "off" ? "modules" : "keys",
    lists,
    hours: hoursCard,
    schedule: scheduleSeen
      ? coveragePerDay(empty ? [] : coverageRows(window.days), window.days)
      : null,
    orders:
      scheduleSeen && !clockOnly
        ? {
            grid: busyGrid({
              cells: roundCells(sent.busy),
              dayEnds: sent.dayEnds,
              weekStartsOn: 0,
            }),
            dishes: sent.dishes,
          }
        : null,
    // A business that takes no orders at the tables (A4c): the clock's busy
    // hours in their place.
    staffed: clockOnly
      ? (() => {
          const weeks = Math.max(1, Math.round(window.days.length / 7));
          const { cells, dayStarts } = staffedCells(
            (state === "clockEven"
              ? clockRead(weeks, EVEN_BY_WEEKDAY, 8)
              : clockRead(weeks)
            ).busy,
          );
          return {
            grid: busyGrid({ cells, dayEnds: dayStarts, weekStartsOn: 0 }),
          };
        })()
      : null,
    departments: filterable
      ? {
          options: DEMO_DEPARTMENTS.map(({ key, name }) => ({ key, name })),
          chosen: chosen ? { key: chosen.key, name: chosen.name } : null,
        }
      : null,
    nextWeek:
      scheduleSeen && window.current && chosen === null
        ? {
            start: addDays(weekStartOf(DEMO_TODAY, 0), 7),
            short: empty ? 0 : 2,
          }
        : null,
  };
}
