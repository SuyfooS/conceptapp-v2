import { getEntriesStartingIn, getOpenEntries } from "@db/time-clock";
import { hoursWindow } from "@domain/hours-window";
import type { TimeEntry } from "@domain/time-clock";
import { cache } from "react";

/**
 * The business's hours for one request (one person's, with `userId`), read
 * once whatever asks for them (the measuring plan's fix F4): the pay
 * screen's month, the hours engine's window of it and of the month before
 * (its closed comparison), Today's pay card and the file for payroll each
 * ask for their span, and only what no earlier ask of the request read is
 * read (`@domain/hours-window`). Under the person's own session, as
 * `getTimeEntries`, so RLS decides what comes back.
 */
const requestHours = cache((businessId: string, userId: string | null) =>
  hoursWindow({
    open: () => getOpenEntries(businessId, userId ?? undefined),
    between: (from, to) =>
      getEntriesStartingIn(businessId, from, to, userId ?? undefined),
  }),
);

/**
 * A business's entries that start in [from, to), after those still open
 * that started before it, oldest first: what `getTimeEntries` answers, from
 * the request's one read. With `userId`, that person's only.
 */
export function payEntries(
  businessId: string,
  from: Date,
  to: Date,
  userId?: string,
): Promise<TimeEntry[]> {
  return requestHours(businessId, userId ?? null).entries(from, to);
}
