"use client";

import { useSyncExternalStore } from "react";

/** The look the demo screens are drawn in: the register's, or as they are. */
export type Look = "new" | "now";

const KEY = "design-look";
const listeners = new Set<() => void>();

function read(): Look | null {
  try {
    const kept = sessionStorage.getItem(KEY);
    return kept === "new" || kept === "now" ? kept : null;
  } catch {
    return null;
  }
}

/** Kept for this tab, so it holds from screen to screen and on a reload. */
export function setLook(look: Look) {
  try {
    sessionStorage.setItem(KEY, look);
  } catch {
    // A browser that keeps nothing shows the screens as they are.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The look chosen in this tab; null until `/design/app` was opened in it. */
export function useLook(): Look | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
