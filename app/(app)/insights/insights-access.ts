import { holdsPermission, isStaff } from "@domain/modules";
import { cache } from "react";
import { currentMember } from "../member";
import { currentModules } from "../modules";

/**
 * Who the analytics screen is for, once per request (A1b): someone on the
 * staff of a business with analytics on who holds insights.view (owners
 * always, managers by default). Null for anyone else, an accountant
 * included, who gets the not-found screen. Each card needs more, as the
 * database does (`private.insights_window`): the lists' cards lists.manage
 * with lists on, the hours clock.edit with the clock on, the schedule's
 * schedule.edit with the schedule on (A2), order taking's order_taking.edit
 * with it on (A4b). A view session as a role sees what that role sees.
 */
export const insightsAccess = cache(async () => {
  const [member, enabled] = await Promise.all([
    currentMember(),
    currentModules(),
  ]);
  const membership = member?.membership;
  if (!member || !membership || !enabled.includes("insights")) return null;
  if (!isStaff(membership.role)) return null;
  const viewer = { role: membership.role, perms: membership.perms };
  if (!holdsPermission(viewer, "insights.view")) return null;
  return {
    businessId: membership.business.id,
    timeZone: membership.business.place.timeZone,
    lists: enabled.includes("lists") && holdsPermission(viewer, "lists.manage"),
    hours:
      enabled.includes("time_clock") && holdsPermission(viewer, "clock.edit"),
    schedule:
      enabled.includes("scheduling") &&
      holdsPermission(viewer, "schedule.edit"),
    orders:
      enabled.includes("order_taking") &&
      holdsPermission(viewer, "order_taking.edit"),
    /** Whether the clock keeps days away, which the schedule's card counts. */
    clockOn: enabled.includes("time_clock"),
    /** Whether a module with a card is on, for why a screen shows nothing. */
    sourcesOn:
      enabled.includes("lists") ||
      enabled.includes("time_clock") ||
      enabled.includes("scheduling") ||
      enabled.includes("order_taking"),
  } as const;
});

export type InsightsAccess = NonNullable<
  Awaited<ReturnType<typeof insightsAccess>>
>;
