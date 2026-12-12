import "server-only";
import {
  type ClockBusy,
  type CoverageRow,
  clockBusySchema,
  coverageRowSchema,
  type HoursRow,
  hoursRowSchema,
  type ListItemRow,
  type ListOrderRow,
  type ListStatusRow,
  listItemRowSchema,
  listOrderRowSchema,
  listStatusRowSchema,
  type OrdersInsight,
  ordersInsightSchema,
} from "@domain/insights";
import { z } from "zod";
import { isMissingFunction } from "./missing";
import { createClient } from "./supabase/server";

/**
 * Analytics' reads (A1, A2, A4), each a count over one business and a run of local
 * days (`public.insights_*`, at most 93). Each comes back as its rows,
 * "closed" when the caller may not read it (no `insights.view`, not the key
 * that shows the same rows one by one, or the module off: 42501), or
 * "notYet" before the migration reaches the project.
 */
export type InsightsRead<T> = T[] | "closed" | "notYet";

/**
 * The local days read, and for the reads that can say one (A5a), a
 * department: only its hours, its orders and the lists it holds. The
 * schedule's and order taking's are the business's alone.
 */
type Window = { start: string; end: string; department?: string | null };

function failed(error: {
  code?: string;
  message?: string;
}): "closed" | "notYet" {
  if (isMissingFunction(error)) return "notYet";
  if (error.code === "42501") return "closed";
  throw error;
}

function parsed<T>(schema: z.ZodType<T>, data: unknown, what: string): T[] {
  const rows = z.array(schema).safeParse(data ?? []);
  if (!rows.success) {
    console.error(`reading ${what} failed`, rows.error.message);
    throw new Error(`${what} came back in a shape the app doesn't read`);
  }
  return rows.data;
}

const args = (businessId: string, window: Window) => ({
  business: businessId,
  start_day: window.start,
  end_day: window.end,
});

// The department only when one is chosen: a read without it is the same
// call as before A5a, which the database answers before its migration too.
const byDepartment = (businessId: string, window: Window) => ({
  ...args(businessId, window),
  ...(window.department ? { of_department: window.department } : {}),
});

/** How many times items were asked for, per local day and list. */
export async function getListOrders(
  businessId: string,
  window: Window,
): Promise<InsightsRead<ListOrderRow>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "insights_list_orders",
    byDepartment(businessId, window),
  );
  if (error) return failed(error);
  return parsed(listOrderRowSchema, data, "the lists' orders");
}

/** The eight items asked for most. */
export async function getListItems(
  businessId: string,
  window: Window,
): Promise<InsightsRead<ListItemRow>> {
  const supabase = await createClient();
  // bounded: the function returns the eight items asked most, never more
  const { data, error } = await supabase.rpc(
    "insights_list_items",
    byDepartment(businessId, window),
  );
  if (error) return failed(error);
  return parsed(listItemRowSchema, data, "the items asked most");
}

/** How lists ended, per local day and list. */
export async function getListStatus(
  businessId: string,
  window: Window,
): Promise<InsightsRead<ListStatusRow>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(
    "insights_list_status",
    byDepartment(businessId, window),
  );
  if (error) return failed(error);
  return parsed(listStatusRowSchema, data, "the lists' times");
}

/** Minutes the clock recorded and how many people, per local day. */
export async function getHours(
  businessId: string,
  window: Window,
): Promise<InsightsRead<HoursRow>> {
  const supabase = await createClient();
  // bounded: one row per local day of the window, which is at most 93 days
  const { data, error } = await supabase.rpc(
    "insights_hours",
    byDepartment(businessId, window),
  );
  if (error) return failed(error);
  return parsed(hoursRowSchema, data, "the hours");
}

/**
 * The published schedule against what it needs, the people away and the
 * swaps, per local day (A2).
 */
export async function getCoverage(
  businessId: string,
  window: Window,
): Promise<InsightsRead<CoverageRow>> {
  const supabase = await createClient();
  // bounded: one row per local day of the window, which is at most 93 days
  const { data, error } = await supabase.rpc(
    "insights_coverage",
    args(businessId, window),
  );
  if (error) return failed(error);
  return parsed(coverageRowSchema, data, "the schedule");
}

/**
 * Order taking's rounds and dishes (A4a): one object for the window, its
 * days, its grid of weekdays and hours, and its dishes; "closed" or
 * "notYet" as the others.
 */
export async function getOrders(
  businessId: string,
  window: Window,
): Promise<OrdersInsight | "closed" | "notYet"> {
  const supabase = await createClient();
  // bounded: one object: a day per business day of the window (at most 93),
  // at most 7 × 24 cells, and a dish per item the business sells
  const { data, error } = await supabase.rpc(
    "insights_orders",
    args(businessId, window),
  );
  if (error) return failed(error);
  const result = ordersInsightSchema.safeParse(data);
  if (!result.success) {
    console.error("reading the orders failed", result.error.message);
    throw new Error("the orders came back in a shape the app doesn't read");
  }
  return result.data;
}

/**
 * The clock's busy hours (A4c): per weekday and hour, the minutes worked and
 * the hours the window had; "closed" or "notYet" as the others.
 */
export async function getClockBusy(
  businessId: string,
  window: Window,
): Promise<ClockBusy | "closed" | "notYet"> {
  const supabase = await createClient();
  // bounded: one object of at most 7 × 24 cells
  const { data, error } = await supabase.rpc(
    "insights_clock_busy",
    byDepartment(businessId, window),
  );
  if (error) return failed(error);
  const result = clockBusySchema.safeParse(data);
  if (!result.success) {
    console.error("reading the clock's hours failed", result.error.message);
    throw new Error(
      "the clock's hours came back in a shape the app doesn't read",
    );
  }
  return result.data;
}
