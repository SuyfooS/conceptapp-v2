"use client";

import { useEffect } from "react";
import { listenForUncaughtErrors } from "../error-report";

/**
 * The app's frame listens for the errors nothing caught on the phone (a
 * press, a timer, a promise nobody waited on) and sends the page's own to
 * the error log (closing the pilot, PR 13; `@/app/error-report`): at most
 * five a page load with the error screens' own, never another origin's
 * script. A screen that fails to draw is the error screen's to send.
 * Draws nothing.
 */
export function ErrorListener(): null {
  useEffect(() => listenForUncaughtErrors(window, window.location.origin), []);
  return null;
}
