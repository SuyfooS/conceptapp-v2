"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import type { ShiftWords } from "./shift-text";

/**
 * The shift helpers' words, in the browser: a file of its own, since the
 * server views read ./shift-text.tsx too, and a server file never asks
 * next-intl for words itself (tooling/wording-guard.test.ts).
 */
export function useShiftWords(): ShiftWords {
  const shifts = useTranslations("app.shifts");
  const swaps = useTranslations("app.swaps");
  const weekdays = useTranslations("app.availability.weekdays");
  return useMemo(
    () => ({ shifts, swaps, weekdays }),
    [shifts, swaps, weekdays],
  );
}
