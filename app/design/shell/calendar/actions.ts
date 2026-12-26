"use server";

import { type EventValues, parseEvent } from "@domain/calendar";
import type { EventActionResult } from "../../../(app)/calendar/calendar-types";

// Stand-ins for the calendar's actions on the design demo: the form's own
// checks, and nothing stored.

export async function demoSaveEvent(
  values: EventValues,
): Promise<EventActionResult<string>> {
  const parsed = parseEvent(values);
  return parsed.ok
    ? { ok: true, value: "tasting" }
    : { ok: false, failure: parsed.problem };
}

export async function demoEventWrite(): Promise<EventActionResult> {
  return { ok: true, value: null };
}
