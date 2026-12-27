import { timeOfDay } from "@domain/hours";
import { defineManifest } from "@domain/modules";
import { NAME_RULES } from "@domain/register";
import { z } from "zod";

/**
 * The register ("קופה", docs/agent/plans/register-plan.md; Orel, 27 December
 * 2026): sales at a counter, how each was paid, refunds and the day's close,
 * on a tablet or a computer. R1 is the database
 * (supabase/migrations/20261227000200_register.sql) with these settings; R2
 * is its screen at /register, outside the app's frame, in the design approved
 * as the sample at /design/register. On in the hosted demo's restaurant
 * alone (20261227000400_register_demo.sql): until a licensed provider makes
 * its receipts (R4) no real business sells through it.
 */
export const manifest = defineManifest({
  key: "register",
  requires: [],
  nav: null,
  icon: "register",
  // Today's row is its way in, for whoever holds it.
  homeWidget: { minRole: "worker", perm: "register.view" },
  page: { href: "/register", minRole: "worker" },
  permissions: [
    /**
     * Working the register: building a sale, taking its payments, and reading
     * today's sales. Managers by default; the owner gives it to whoever
     * stands at the counter.
     */
    {
      key: "register.view",
      area: "register",
      defaultRole: "manager",
      settable: true,
    },
    /**
     * Running it: refunds, cancelling a payment or a saved sale, closing and
     * reopening the day, its sums and past days, and these settings.
     */
    {
      key: "register.edit",
      area: "register",
      defaultRole: "manager",
      requires: "register.view",
      settable: true,
    },
  ],
  // private.register_settings holds the same defaults, and its readers take a
  // stored value not offered here as its default (settings.db.test.ts).
  settings: z.object({
    /**
     * The customer's name as a bill ends: always (no way past it), asked and
     * can be skipped, or never (Orel, 27 December 2026: always by default).
     */
    customerName: z.enum(NAME_RULES).default("always"),
    /** What the drawer opens each day with, in whole shekels. */
    openingCash: z.number().int().min(0).max(5000).default(0),
    /** Sales after midnight and until this time are the day before's. */
    dayEndsAt: timeOfDay.default("05:00").meta({ editor: "time" }),
    /** The business charges no VAT, so its sales say none. */
    vatExempt: z.boolean().default(false).meta({ level: "owner" }),
  }),
});
