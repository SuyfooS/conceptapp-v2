import { addDays, weekStartOf } from "@domain/availability";
import {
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
  ordersSeries,
} from "@domain/insights";
import type { InsightsData } from "../../../(app)/insights/insights-types";

/**
 * The analytics screen's twin data (A1b, A2, A3): a made-up restaurant's
 * lists, hours and schedule, and two shifts next week still missing someone,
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

const STATUS_LISTS = [
  { list: "t-open", name: "פתיחת בוקר" },
  { list: "t-close", name: "סגירת ערב" },
  { list: "t-clean", name: "ניקיון שבועי" },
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
      (l) => l.list !== "t-clean" || weekdayOf(day) === 4,
    ).map(({ list, name }, k) => {
      // The evening's closing runs late early in the week, for "מה כדאי
      // לבדוק" (A3).
      const late =
        (i + k) % 5 === 0 ||
        (list === "t-close" && weekdayOf(day) >= 1 && weekdayOf(day) <= 3)
          ? 1
          : 0;
      const missed = (i + k) % 11 === 3 ? 1 : 0;
      const open = day === DEMO_TODAY && list === "t-close" ? 1 : 0;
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
].map(([item_key, label, hint, list_name, times]) => ({
  item_key: item_key as string,
  label: label as string,
  hint: hint as string | null,
  list_name: list_name as string,
  times: times as number,
  requested: (times as number) * 4,
  given: (times as number) * 4,
}));

/**
 * What the twin draws for each `?state=`: the owner's week (the default),
 * the month, a new business with nothing yet, someone who sees only the
 * hours, only the lists or only the schedule, someone who sees none of them
 * (`nothing`), a business with the lists, the clock and the schedule off
 * (`off`), numbers still on their way (`updating`), and a week where every
 * other kind of "מה כדאי לבדוק" stands out (`check`, A3): a list late, a
 * third more hours, and today's lists asking twice as much.
 */
export function demoInsights(
  state: string | undefined,
  period: InsightsPeriod,
  at: string | undefined,
): InsightsData {
  const window = insightsWindow(period, at, DEMO_TODAY, 0);
  const empty = state === "empty";
  const allDays = daysUntil(window.previous.start, window.end);
  const shown = (day: string) => day >= window.start && day <= window.end;
  const check = state === "check";
  const hours = (empty ? [] : hoursRows(allDays)).map((row) =>
    check && shown(row.day)
      ? { ...row, minutes: Math.round(row.minutes * 1.35) }
      : row,
  );
  const orders = (empty ? [] : orderRows(window.days)).map((row) =>
    check && row.day === DEMO_TODAY ? { ...row, lines: row.lines * 2 } : row,
  );
  const lists =
    state === "hoursOnly" ||
    state === "scheduleOnly" ||
    state === "nothing" ||
    state === "off"
      ? null
      : {
          orders: ordersSeries(orders, window.days),
          items: empty ? [] : ITEMS,
          status: listStatus(empty ? [] : statusRows(window.days)),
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
  return {
    window,
    notYet: state === "updating",
    missing: state === "off" ? "modules" : "keys",
    lists,
    hours: hoursCard,
    schedule: scheduleSeen
      ? coveragePerDay(empty ? [] : coverageRows(window.days), window.days)
      : null,
    nextWeek:
      scheduleSeen && window.current
        ? {
            start: addDays(weekStartOf(DEMO_TODAY, 0), 7),
            // `check` leaves them out, so the three rows have room for the
            // hours and the busy day; the default week shows them.
            short: empty || check ? 0 : 2,
          }
        : null,
  };
}
