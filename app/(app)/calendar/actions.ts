"use server";

import {
  removeCalendarEvent,
  restoreCalendarEvent,
  saveCalendarEvent,
  tellCalendarEvent,
} from "@db/calendar";
import { isUuid } from "@domain/activity";
import { type EventValues, parseEvent } from "@domain/calendar";
import { z } from "zod";
import { pushSoon } from "../../push/server";
import { type CalendarAccess, calendarAccess } from "./calendar";
import type { EventActionFailure, EventActionResult } from "./calendar-types";

/** What the form sends, before `parseEvent` reads it. */
const eventValues: z.ZodType<EventValues> = z.object({
  title: z.string().max(1000),
  place: z.string().max(1000),
  note: z.string().max(5000),
  allDay: z.boolean(),
  startsOn: z.string(),
  endsOn: z.string(),
  startsAt: z.string(),
  endsAt: z.string(),
  repeats: z.string(),
  until: z.string(),
  audience: z.string(),
  people: z.array(z.string().refine(isUuid)).max(1000),
  remindBefore: z.array(z.int()).max(20),
});
const existingEvent = z
  .object({ id: z.string().refine(isUuid), seen: z.string().min(1) })
  .nullable();

/**
 * Someone who opens the calendar, writing as themselves, in the business the
 * screen was drawn for (`business`): the open business is one cookie for the
 * whole browser, so a save from a tab left open may arrive after a switch.
 * The database checks who may write what again.
 */
async function writer(
  business: unknown,
): Promise<
  | { ok: true; access: CalendarAccess }
  | { ok: false; failure: EventActionFailure }
> {
  const access = await calendarAccess();
  if (!access) return { ok: false, failure: "noAccess" };
  if (business !== access.businessId) {
    return { ok: false, failure: "businessChanged" };
  }
  if (!access.writes) return { ok: false, failure: "viewOnly" };
  return { ok: true, access };
}

/**
 * Adds an event, or saves one as the form has it. Answers with its id. A new
 * one is told to those it is for when asked (`tell`); one that moved is told
 * by the database.
 */
export async function saveEventAction(
  business: string,
  values: EventValues,
  existing: { id: string; seen: string } | null,
  tell: boolean,
): Promise<EventActionResult<string>> {
  const me = await writer(business);
  if (!me.ok) return me;
  const sent = eventValues.safeParse(values);
  const old = existingEvent.safeParse(existing);
  if (!sent.success || !old.success) return { ok: false, failure: "failed" };
  const parsed = parseEvent(sent.data);
  if (!parsed.ok) return { ok: false, failure: parsed.problem };
  const saved = await saveCalendarEvent(
    me.access.businessId,
    parsed.value,
    old.data,
  );
  if (saved.ok) {
    if (tell === true && !old.data && parsed.value.audience !== "me") {
      await tellCalendarEvent(saved.value);
    }
    pushSoon();
  }
  return saved;
}

/**
 * Deletes an event, every time it repeats. The screen stays, with the way
 * back on it, so it isn't read again here. Those it was for are told by the
 * minute job, a minute on, so an undo comes first.
 */
export async function removeEventAction(
  business: string,
  eventId: string,
): Promise<EventActionResult> {
  const me = await writer(business);
  if (!me.ok) return me;
  if (!isUuid(eventId)) return { ok: false, failure: "gone" };
  return removeCalendarEvent(eventId);
}

/** Brings back an event its person deleted in the last 10 minutes. */
export async function restoreEventAction(
  business: string,
  eventId: string,
): Promise<EventActionResult> {
  const me = await writer(business);
  if (!me.ok) return me;
  if (!isUuid(eventId)) return { ok: false, failure: "gone" };
  return restoreCalendarEvent(eventId);
}
