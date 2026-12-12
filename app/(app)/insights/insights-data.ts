import { getDepartments } from "@db/departments";
import {
  getClockBusy,
  getCoverage,
  getHours,
  getListItems,
  getListOrders,
  getListStatus,
  getOrders,
  type InsightsRead,
} from "@db/insights";
import { addDays, dateIn, weekStartOf } from "@domain/availability";
import {
  busyGrid,
  coveragePerDay,
  INSIGHTS_PERIODS,
  type InsightsPeriod,
  insightsWindow,
  listStatus,
  minutesPerDay,
  ordersSeries,
  roundCells,
  staffedCells,
} from "@domain/insights";
import { currentModuleSettings } from "../modules";
import type { InsightsAccess } from "./insights-access";
import type { InsightsData } from "./insights-types";

/** The dishes card's rows: the eight ordered most. */
const DISHES_SHOWN = 8;

function rowsOf<T>(read: InsightsRead<T>): T[] {
  return Array.isArray(read) ? read : [];
}

/**
 * The period the address asks for (`?period=week|month&at=YYYY-MM-DD`), the
 * week so far by default, and what the person may see of it: the lists'
 * cards, the hours, the schedule and order taking read at once, the hours
 * with the same stretch before for "more or less than".
 */
export async function insightsData(
  access: InsightsAccess,
  query: { period?: string; at?: string; department?: string },
): Promise<InsightsData> {
  const period: InsightsPeriod = INSIGHTS_PERIODS.includes(
    query.period as InsightsPeriod,
  )
    ? (query.period as InsightsPeriod)
    : "week";
  // The department filter (A5b) only where it changes a card: the lists'
  // and the hours' (the schedule's and order taking's are the
  // business's), and the business has two live departments or more.
  const [scheduling, departments] = await Promise.all([
    currentModuleSettings("scheduling"),
    access.lists || access.hours ? getDepartments(access.businessId) : null,
  ]);
  const live = Array.isArray(departments)
    ? departments.filter((d) => d.archivedAt === null)
    : [];
  const chosen =
    live.length >= 2
      ? (live.find((d) => d.key === query.department) ?? null)
      : null;
  const today = dateIn(new Date(), access.timeZone);
  const window = insightsWindow(
    period,
    query.at,
    today,
    scheduling.weekStartsOn,
  );
  const shown = { start: window.start, end: window.end };
  // The lists' and the hours' reads, for the department chosen.
  const mine = { ...shown, department: chosen?.id ?? null };
  // Next week's shifts still missing someone, for "מה כדאי לבדוק" (A3): only
  // while the period is the current one, where "next week" means something.
  const nextWeekStart = addDays(weekStartOf(today, scheduling.weekStartsOn), 7);
  // Not for a department: the schedule's shifts are the business's.
  const nextWeekRead = access.schedule && window.current && chosen === null;
  // The clock's busy hours (A4c) stand in for order taking's grid where
  // that isn't there: a business that doesn't take orders at the tables, or
  // someone who doesn't run them.
  const clockBusyRead = access.hours && !access.orders;
  const [orders, items, status, hours, coverage, ahead, sent, clocked] =
    await Promise.all([
      access.lists ? getListOrders(access.businessId, mine) : null,
      access.lists ? getListItems(access.businessId, mine) : null,
      access.lists ? getListStatus(access.businessId, mine) : null,
      access.hours
        ? getHours(access.businessId, {
            start: window.previous.start,
            end: window.end,
            department: mine.department,
          })
        : null,
      access.schedule ? getCoverage(access.businessId, shown) : null,
      nextWeekRead
        ? getCoverage(access.businessId, {
            start: nextWeekStart,
            end: addDays(nextWeekStart, 6),
          })
        : null,
      access.orders ? getOrders(access.businessId, shown) : null,
      clockBusyRead ? getClockBusy(access.businessId, mine) : null,
    ]);
  // A read the database doesn't have yet (the app deployed before Migrate
  // ran) hides its own card only when the others are there: the schedule's
  // came after them (A2).
  const notYet =
    [orders, items, status, hours].includes("notYet") ||
    (coverage === "notYet" && !access.lists && !access.hours) ||
    // Order taking's came after them all (A4).
    (sent === "notYet" && !access.lists && !access.hours && !access.schedule);
  const closed = (read: unknown) => read === "closed";
  const lists =
    access.lists && ![orders, items, status].some(closed)
      ? {
          orders: ordersSeries(rowsOf(orders ?? []), window.days),
          items: rowsOf(items ?? []),
          status: listStatus(rowsOf(status ?? [])),
        }
      : null;
  let hoursCard: InsightsData["hours"] = null;
  if (access.hours && hours !== null && !closed(hours)) {
    const rows = rowsOf(hours);
    const now = minutesPerDay(rows, window.days);
    const before = rows
      .filter(
        (row) =>
          row.day >= window.previous.start && row.day <= window.previous.end,
      )
      .reduce((sum, row) => sum + row.minutes, 0);
    const previousDays: string[] = [];
    for (
      let d = window.previous.start;
      d <= window.previous.end;
      d = addDays(d, 1)
    ) {
      previousDays.push(d);
    }
    hoursCard = {
      ...now,
      previousTotal: before,
      previous: minutesPerDay(rows, previousDays).minutes,
    };
  }
  return {
    window,
    notYet,
    missing: access.sourcesOn ? "keys" : "modules",
    lists,
    hours: hoursCard,
    schedule:
      access.schedule &&
      coverage !== null &&
      coverage !== "notYet" &&
      !closed(coverage)
        ? coveragePerDay(rowsOf(coverage), window.days, access.clockOn)
        : null,
    orders:
      sent !== null && typeof sent === "object"
        ? {
            grid: busyGrid({
              cells: roundCells(sent.busy),
              dayEnds: sent.dayEnds,
              weekStartsOn: scheduling.weekStartsOn,
            }),
            dishes: sent.dishes.slice(0, DISHES_SHOWN),
          }
        : null,
    // Its migration after the hours': "notYet" hides this card alone.
    staffed:
      clocked !== null && typeof clocked === "object"
        ? (() => {
            const { cells, dayStarts } = staffedCells(clocked.busy);
            return {
              grid: busyGrid({
                cells,
                dayEnds: dayStarts,
                weekStartsOn: scheduling.weekStartsOn,
              }),
            };
          })()
        : null,
    nextWeek:
      ahead !== null && Array.isArray(ahead)
        ? {
            start: nextWeekStart,
            short: ahead.reduce((sum, row) => sum + row.short, 0),
          }
        : null,
    departments:
      live.length >= 2
        ? {
            options: live.map(({ key, name }) => ({ key, name })),
            chosen: chosen ? { key: chosen.key, name: chosen.name } : null,
          }
        : null,
  };
}
