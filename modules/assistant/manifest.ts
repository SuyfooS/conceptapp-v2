import { defineManifest } from "@domain/modules";
import { z } from "zod";

/**
 * The AI assistant ("העוזר", docs/agent/plans/assistant-plan.md; decided on
 * 20 December 2026): one per business, with that business's memory, analytics
 * and details and nothing of any other's. It answers, analyses and, with the
 * person's explicit yes each time, acts. A small floating button with an AI
 * icon at the bottom end of every screen opens it (AI1b).
 *
 * A paid add-on: off in every business until the ConceptApp team switches it
 * on for one that pays (AI1a, 20261220000200_assistant.sql). Owners and
 * managers use it by default; a worker or a named role only once the owner
 * switches it on in the roles screen (none or use, `VIEW_AREAS` in
 * @domain/role-access). Accountants never.
 *
 * What it reads and does, it reads and does as the person using it: every
 * read goes through that person's own session and RLS, and every action
 * through the app's own server action for it, so it can never see or change
 * more than they can. Their conversations are theirs alone, as a private chat
 * is.
 */
export const manifest = defineManifest({
  key: "assistant",
  requires: [],
  nav: null,
  icon: "sparkles",
  // No row on Today: the floating button is its way in (AI1b).
  homeWidget: null,
  permissions: [
    /**
     * Talking to the business's assistant: owners always, managers by
     * default, workers and named roles when the owner switches it on,
     * accountants never. Held only as a member, never in a view session
     * (private.assistant_user).
     */
    {
      key: "assistant.use",
      area: "assistant",
      defaultRole: "manager",
      settable: true,
    },
  ],
  settings: z.object({
    /**
     * The most the business's assistant may cost in a month, in US dollars
     * at the model's published rates (assistant_usage.cost_micros). Past it,
     * the assistant says so and waits for the next month. The ConceptApp
     * team's, since it decides what the add-on's price covers.
     */
    monthlyBudgetUsd: z
      .union([z.literal(5), z.literal(10), z.literal(25), z.literal(50)])
      .default(10)
      .meta({ level: "team" }),
  }),
});
