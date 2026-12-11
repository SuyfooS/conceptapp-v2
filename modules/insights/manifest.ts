import { defineManifest } from "@domain/modules";
import { z } from "zod";

/**
 * Analytics ("נתונים", docs/agent/plans/analytics-plan.md; Orel, 6 and 8
 * December 2026): what happened in the business this week or month, in charts
 * and words, read from what its other modules already keep. A1a is the
 * database (supabase/migrations/20261208000200_insights.sql): the key and four
 * reads, each also asking the key that shows the same rows one by one in its
 * own module (lists.manage, clock.edit). A1b brings the screen at /insights,
 * Today's row and the management page's row, for whoever holds the key and
 * sees a card; A1c (20261208000300_insights_on.sql) switches the module on in
 * every template and business. A2 (20261208000500_insights_coverage.sql)
 * adds the schedule's card, behind schedule.edit.
 *
 * No tab: the bar holds Today and four modules (MAX_MODULE_NAV), so the page
 * is reached from Today and the management page. Its page opens for anyone on
 * the staff by role; the key decides what it shows, as the database does.
 * Counts only: no names of people, no money (the plan's defaults 5 and 6).
 */
export const manifest = defineManifest({
  key: "insights",
  requires: [],
  nav: null,
  icon: "chart",
  // Today's row, for whoever holds the key (owners always, managers by
  // default) and sees at least one card: the lists' with lists on and
  // lists.manage, the hours' with the clock on and clock.edit, the
  // schedule's with the schedule on and schedule.edit, as the database asks
  // (private.insights_window). Without one the page would show nothing, so
  // there is no row to it.
  homeWidget: {
    minRole: "worker",
    perm: "insights.view",
    anyOf: [
      { module: "lists", perm: "lists.manage" },
      { module: "time_clock", perm: "clock.edit" },
      { module: "scheduling", perm: "schedule.edit" },
    ],
  },
  page: { href: "/insights", minRole: "worker" },
  permissions: [
    /**
     * Seeing the business's analytics: owners always, managers by default,
     * workers and named roles when the owner switches it on, accountants
     * never (Orel, 8 December 2026). Only shows: its area is none or view on
     * the roles screen (`VIEW_AREAS` in @domain/role-access).
     */
    {
      key: "insights.view",
      area: "insights",
      defaultRole: "manager",
      settable: true,
    },
  ],
  settings: z.object({}),
});
