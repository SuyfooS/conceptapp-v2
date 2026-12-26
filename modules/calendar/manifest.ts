import { defineManifest } from "@domain/modules";
import { z } from "zod";

/**
 * The events calendar ("יומן אירועים", docs/agent/plans/calendar-plan.md;
 * asked for on 26 December 2026): the business's events, once or repeating,
 * each for the whole team, for whoever runs the calendar, for people named or
 * for its maker alone, with reminders in the app and on the phone through
 * notifications. The database decides who sees and changes each
 * (supabase/migrations/20261226000200_calendar.sql) and the minute job writes
 * the reminders. On in every template and business.
 *
 * No tab: the bar holds Today and four modules (MAX_MODULE_NAV), so it opens
 * from Today and the side menu, as analytics does.
 */
export const manifest = defineManifest({
  key: "calendar",
  requires: [],
  nav: null,
  icon: "events",
  homeWidget: { minRole: "worker" },
  page: { href: "/calendar", minRole: "worker" },
  // Hidden from a role whose calendar.view is off.
  view: "calendar.view",
  permissions: [
    // Seeing the calendar, and keeping events of one's own in it. Managers
    // and workers by default.
    {
      key: "calendar.view",
      area: "calendar",
      defaultRole: "worker",
      settable: true,
    },
    // Adding, changing and removing the business's events, and seeing those
    // for its managers and for people named.
    {
      key: "calendar.edit",
      area: "calendar",
      defaultRole: "manager",
      requires: "calendar.view",
      settable: true,
    },
  ],
  settings: z.object({}),
});
