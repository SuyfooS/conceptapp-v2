import "server-only";
import { readAllPages } from "./pages";
import { createClient } from "./supabase/server";

/*
 * A day of the business's departments, for the department screen and the
 * board (the departments plan's D2): the day's published placements with
 * their department (D1a), and the day's lists that go to a department or
 * between two, with how far each got. Everything under RLS, as the signed-in
 * person reads it: a placement in a published week for every member, a list
 * only where it reaches them (`private.holds_list`) or they run the lists.
 */

export type DayPlacement = {
  /** The assignment's own key: one person may have two shifts in a day. */
  id: string;
  userId: string;
  departmentId: string | null;
  /** The shift's day, and its times of day as stored ("HH:MM:SS"). */
  day: string;
  start: string;
  end: string;
};

/**
 * The days' published placements, earliest first: the screen asks for
 * yesterday too, for a shift that runs past midnight into today.
 */
export async function getDayPlacements(
  businessId: string,
  days: readonly string[],
): Promise<DayPlacement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    // bounded: two days' published shifts, at most a few dozen.
    .from("schedule_shifts")
    .select(
      "id, day, starts_at, ends_at, shift_assignments (user_id, department_id), schedule_weeks!inner (schedule_published_at)",
    )
    .eq("business_id", businessId)
    .in("day", [...days])
    .not("schedule_weeks.schedule_published_at", "is", null)
    .order("day")
    .order("starts_at");
  if (error) throw error;
  return data.flatMap((shift) =>
    shift.shift_assignments.map((a) => ({
      id: `${shift.id}:${a.user_id}`,
      userId: a.user_id,
      departmentId: a.department_id ?? null,
      day: shift.day,
      start: shift.starts_at,
      end: shift.ends_at,
    })),
  );
}

export type DayList = {
  id: string;
  name: string;
  status: "open" | "finished" | "missed" | "cancelled";
  /** The department that asked, for an order between two; else null. */
  from: string | null;
  /** The department it goes to; null for one to a role, a shift or a person. */
  to: string | null;
  confirmsReceipt: boolean;
  receivedAt: string | null;
  dueAt: string | null;
  finishedAt: string | null;
  finishedBy: string | null;
  createdAt: string;
  done: number;
  total: number;
  /** Items whose count came other than given, once received. */
  differs: number;
};

const STATUSES = ["open", "finished", "missed", "cancelled"] as const;

/**
 * The lists of a day that touch a department: those it holds or asked for,
 * opened for the day (`occurs_on`) or sent in it (`from`, `to`).
 */
export async function getDayLists(
  businessId: string,
  day: string,
  from: Date,
  to: Date,
): Promise<DayList[]> {
  const supabase = await createClient();
  const { data: rows, error } = await readAllPages((first, last) =>
    supabase
      .from("lists")
      .select(
        "id, name, status, from_department, recipient_department, confirms_receipt, received_at, due_at, finished_at, finished_by, created_at, list_items (done, given, received)",
      )
      .eq("business_id", businessId)
      .or("recipient_department.not.is.null,from_department.not.is.null")
      .or(
        `occurs_on.eq.${day},and(occurs_on.is.null,created_at.gte.${from.toISOString()},created_at.lt.${to.toISOString()})`,
      )
      .neq("status", "cancelled")
      .order("created_at")
      .order("id")
      .range(first, last),
  );
  if (error) throw error;
  return rows.map((row) => {
    const items = row.list_items ?? [];
    return {
      id: row.id,
      name: row.name,
      status: STATUSES.find((s) => s === row.status) ?? "open",
      from: row.from_department,
      to: row.recipient_department,
      confirmsReceipt: row.confirms_receipt ?? false,
      receivedAt: row.received_at,
      dueAt: row.due_at,
      finishedAt: row.finished_at,
      finishedBy: row.finished_by,
      createdAt: row.created_at,
      done: items.filter((item) => item.done).length,
      total: items.length,
      differs:
        row.received_at === null
          ? 0
          : items.filter(
              (item) =>
                item.received !== null && item.received !== (item.given ?? 0),
            ).length,
    };
  });
}
