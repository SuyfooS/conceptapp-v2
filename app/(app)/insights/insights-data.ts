import {
  getCoverage,
  getHours,
  getListItems,
  getListOrders,
  getListStatus,
  type InsightsRead,
} from "@db/insights";
import { dateIn } from "@domain/availability";
import {
  coveragePerDay,
  INSIGHTS_PERIODS,
  type InsightsPeriod,
  insightsWindow,
  listStatus,
  minutesPerDay,
  ordersSeries,
} from "@domain/insights";
import { currentModuleSettings } from "../modules";
import type { InsightsAccess } from "./insights-access";
import type { InsightsData } from "./insights-types";

function rowsOf<T>(read: InsightsRead<T>): T[] {
  return Array.isArray(read) ? read : [];
}

/**
 * The period the address asks for (`?period=week|month&at=YYYY-MM-DD`), the
 * week so far by default, and what the person may see of it: the lists'
 * cards, the hours and the schedule read at once, the hours with the same
 * stretch before for "more or less than".
 */
export async function insightsData(
  access: InsightsAccess,
  query: { period?: string; at?: string },
): Promise<InsightsData> {
  const period: InsightsPeriod = INSIGHTS_PERIODS.includes(
    query.period as InsightsPeriod,
  )
    ? (query.period as InsightsPeriod)
    : "week";
  const scheduling = await currentModuleSettings("scheduling");
  const today = dateIn(new Date(), access.timeZone);
  const window = insightsWindow(
    period,
    query.at,
    today,
    scheduling.weekStartsOn,
  );
  const shown = { start: window.start, end: window.end };
  const [orders, items, status, hours, coverage] = await Promise.all([
    access.lists ? getListOrders(access.businessId, shown) : null,
    access.lists ? getListItems(access.businessId, shown) : null,
    access.lists ? getListStatus(access.businessId, shown) : null,
    access.hours
      ? getHours(access.businessId, {
          start: window.previous.start,
          end: window.end,
        })
      : null,
    access.schedule ? getCoverage(access.businessId, shown) : null,
  ]);
  // A read the database doesn't have yet (the app deployed before Migrate
  // ran) hides its own card only when the others are there: the schedule's
  // came after them (A2).
  const notYet =
    [orders, items, status, hours].includes("notYet") ||
    (coverage === "notYet" && !access.lists && !access.hours);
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
    hoursCard = { ...now, previousTotal: before };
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
  };
}
