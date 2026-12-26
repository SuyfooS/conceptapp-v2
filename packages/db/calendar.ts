import "server-only";
import {
  type CalendarEvent,
  calendarEvent,
  type EventFailure,
  type EventOccurrence,
  eventFailureOf,
  eventOccurrence,
  type ParsedEvent,
} from "@domain/calendar";
import { isMissingFunction } from "./missing";
import { isMissingTable } from "./notifications";
import { readAllPages } from "./pages";
import { createClient } from "./supabase/server";

/*
 * The events calendar (20261226000200_calendar.sql). Reads and writes both
 * run as the signed-in person: RLS gives them the events they may see, and
 * the database checks every write against who they are (never a view
 * session), so nothing here takes the secret key. Until Migrate brings the
 * table to a project, the reads answer none.
 */

const COLUMNS =
  "id, title, note, place, starts_on, ends_on, starts_at, ends_at, repeats, repeats_until, audience, people, remind_before, created_by, updated_at";

/**
 * Every time the business's events happen from `from` to `to` (both
 * included, at most 62 days), as the signed-in person may see them, by day.
 */
export async function getCalendarRange(
  businessId: string,
  from: string,
  to: string,
): Promise<EventOccurrence[]> {
  const supabase = await createClient();
  const read = await readAllPages((first, last) =>
    supabase
      .rpc("calendar_range", {
        business: businessId,
        from_day: from,
        to_day: to,
      })
      .range(first, last),
  );
  if (read.error) {
    if (isMissingFunction(read.error)) return [];
    throw read.error;
  }
  return read.data.map((row) => eventOccurrence.parse(row));
}

/** One event of the business, or null for one the person doesn't see. */
export async function getCalendarEvent(
  businessId: string,
  eventId: string,
): Promise<CalendarEvent | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("calendar_events")
    .select(COLUMNS)
    .eq("business_id", businessId)
    .eq("id", eventId)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw error;
  }
  return data ? calendarEvent.parse(data) : null;
}

export type EventWrite<T> =
  | { ok: true; value: T }
  | { ok: false; failure: EventFailure };

function refused(error: { code?: string; hint?: string | null }) {
  const failure = eventFailureOf(error);
  // Only its code: an event's words never reach a log.
  if (failure === "failed") {
    console.error("a calendar write failed", error.code ?? "without a code");
  }
  return { ok: false, failure } as const;
}

/**
 * Adds an event (`existing` null) or saves one whole, if it hasn't changed
 * since the form read it (`seen`). Answers with its id.
 */
export async function saveCalendarEvent(
  businessId: string,
  event: ParsedEvent,
  existing: { id: string; seen: string } | null,
): Promise<EventWrite<string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_calendar_event", {
    business: businessId,
    // The generated types don't say that these take null.
    event: (existing?.id ?? null) as string,
    title: event.title,
    starts_on: event.startsOn,
    ends_on: event.endsOn,
    starts_at: event.startsAt as string,
    ends_at: event.endsAt as string,
    audience: event.audience,
    note: event.note ?? undefined,
    place: event.place ?? undefined,
    repeats: event.repeats,
    repeats_until: event.until ?? undefined,
    people: event.people,
    remind_before: event.remindBefore,
    seen: existing?.seen,
  });
  return error ? refused(error) : { ok: true, value: data };
}

/**
 * Tells those an event is for that it was added, for whoever just added it.
 * The event is saved either way, so a refusal is only logged.
 */
export async function tellCalendarEvent(eventId: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("tell_calendar_event", {
    event: eventId,
  });
  if (error) {
    console.error("telling of an event failed", error.code ?? "without a code");
  }
}

/** Removes an event, every time it repeats; its remover has 10 minutes to bring it back. */
export async function removeCalendarEvent(
  eventId: string,
): Promise<EventWrite<null>> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_calendar_event", {
    event: eventId,
  });
  return error ? refused(error) : { ok: true, value: null };
}

export async function restoreCalendarEvent(
  eventId: string,
): Promise<EventWrite<null>> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_calendar_event", {
    event: eventId,
  });
  return error ? refused(error) : { ok: true, value: null };
}
