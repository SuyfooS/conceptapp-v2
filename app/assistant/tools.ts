import "server-only";
import { remember } from "@db/assistant";
import {
  getCoverage,
  getHours,
  getListItems,
  getListOrders,
  getListStatus,
  type InsightsRead,
} from "@db/insights";
import {
  dayWindowSchema,
  rememberSchema,
  type ToolOutcome,
  toolResultText,
} from "@domain/assistant";

const CLOSED =
  "Closed: this person may not read this data, or analytics is off for the business. Tell them so; never guess.";
const NOT_YET = "Not available yet on this server.";

function outcome<T>(read: InsightsRead<T>): ToolOutcome {
  if (read === "closed") return { content: CLOSED, isError: true };
  if (read === "notYet") return { content: NOT_YET, isError: true };
  return { content: toolResultText(read), isError: false };
}

/**
 * Runs one tool the model asked for, for the business the person is in and
 * under their own session: analytics' reads (`public.insights_*`), which the
 * database opens only to who may read them, and remembering, which only a
 * keeper may. The business is the route's, never the model's: no tool takes
 * one. A mistaken input comes back to the model as an error to correct;
 * anything else that fails throws, and the route answers "failed".
 */
export async function runTool(
  businessId: string,
  name: string,
  input: Record<string, unknown>,
): Promise<ToolOutcome> {
  if (name === "remember") {
    const parsed = rememberSchema.safeParse(input);
    if (!parsed.success)
      return { content: "A fact of 1 to 500 characters.", isError: true };
    const kept = await remember(businessId, parsed.data.fact);
    if (kept === "kept") return { content: "Kept.", isError: false };
    if (kept === "full") {
      return {
        content: "Memory is full (200 facts). Nothing was kept.",
        isError: true,
      };
    }
    return { content: CLOSED, isError: true };
  }
  const window = dayWindowSchema.safeParse(input);
  if (!window.success) {
    return {
      content:
        "Give start_day and end_day as YYYY-MM-DD, at most 92 days apart, start first.",
      isError: true,
    };
  }
  const days = { start: window.data.start_day, end: window.data.end_day };
  switch (name) {
    case "hours_worked":
      return outcome(await getHours(businessId, days));
    case "schedule_coverage":
      return outcome(await getCoverage(businessId, days));
    case "list_status":
      return outcome(await getListStatus(businessId, days));
    case "list_orders": {
      const [orders, items] = await Promise.all([
        getListOrders(businessId, days),
        getListItems(businessId, days),
      ]);
      if (orders === "closed" || orders === "notYet") return outcome(orders);
      if (items === "closed" || items === "notYet") return outcome(items);
      return {
        content: toolResultText({ orders, mostAsked: items }),
        isError: false,
      };
    }
    default:
      return { content: "No such tool.", isError: true };
  }
}
