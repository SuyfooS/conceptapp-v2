"use client";

import { useEffect } from "react";
import { listenForUncaughtErrors } from "./error-report";

/**
 * Every page listens for the errors nothing caught on the phone (a press, a
 * timer, a promise nobody waited on) and sends the page's own to the error
 * log (closing the pilot, PR 13; `@/app/error-report`): drawn once, by the
 * root layout, so sign-in, `/join`, the clock station and the console are
 * heard as the app's frame is. At most five a page load with the error
 * screens' own, never what the browser marks as another origin's script. A
 * screen that fails to draw is the error screen's to send. Draws nothing.
 */
export function ErrorListener(): null {
  useEffect(() => listenForUncaughtErrors(window, window.location.origin), []);
  return null;
}
