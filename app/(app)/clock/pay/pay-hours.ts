import { AsyncLocalStorage } from "node:async_hooks";
import { getEntriesStartingIn, getOpenEntries } from "@db/time-clock";
import { hoursWindow } from "@domain/hours-window";
import type { TimeEntry } from "@domain/time-clock";
import { cache } from "react";

type HoursWindow = ReturnType<typeof hoursWindow>;

/**
 * The most slices a business's span of hours is read in at once (the
 * measuring's fix F6): at 300 people the pay window's four months, about
 * 21,000 entries, were 22 pages one after another; in eight slices of about
 * a fortnight each, three pages each, side by side.
 */
export const PAY_WINDOW_SLICES = 8;

/**
 * The business's hours for one request (one person's, with `userId`), read
 * once whatever asks for them (the measuring plan's fix F4): the pay
 * screen's month, the hours engine's window of it and of the month before
 * (its closed comparison), Today's pay card and the file for payroll each
 * ask for their span, and only what no earlier ask of the request read is
 * read (`@domain/hours-window`). Under the person's own session, as
 * `getTimeEntries`, so RLS decides what comes back. The business's months
 * are read in slices side by side (PAY_WINDOW_SLICES); one person's, a few
 * hundred rows, in one read.
 */
const windowOf = (businessId: string, userId: string | null): HoursWindow =>
  hoursWindow(
    {
      open: () => getOpenEntries(businessId, userId ?? undefined),
      between: (from, to) =>
        getEntriesStartingIn(businessId, from, to, userId ?? undefined),
    },
    { slices: userId === null ? PAY_WINDOW_SLICES : 1 },
  );

/** In a render (a page and what it draws): one window a request, by React's cache. */
const renderHours = cache(windowOf);

/**
 * Outside a render React's cache keeps nothing: in a route handler or a
 * server action it calls the function every time. So what is built outside
 * one and asks more than once (the file for payroll, in its route) runs in
 * `oneHoursRead`, whose windows last as long as its call.
 */
const scope = new AsyncLocalStorage<Map<string, HoursWindow>>();

function requestHours(businessId: string, userId: string | null): HoursWindow {
  const windows = scope.getStore();
  if (!windows) return renderHours(businessId, userId);
  const key = `${businessId}/${userId ?? ""}`;
  const known = windows.get(key);
  if (known) return known;
  const made = windowOf(businessId, userId);
  windows.set(key, made);
  return made;
}

/**
 * `run` with one read of the hours for all it asks, as a render has by
 * React's cache: for work outside a render (a route handler). Each call is
 * its own request: nothing is kept after it, nor shared with another.
 */
export function oneHoursRead<T>(run: () => Promise<T>): Promise<T> {
  return scope.run(new Map(), run);
}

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
