"use client";

import type { InsightsPeriod } from "@domain/insights";
import { announce } from "@ui/announcer";
import { cn } from "@ui/cn";
import { Segmented } from "@ui/segmented";
import { Check, Table2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * The week or the month (A1b). Choosing one opens it at its current stretch;
 * the arrows beside it move through the past. The address keeps the choice,
 * so back and a shared link open the same period.
 */
export function PeriodSwitch({
  period,
  hrefs,
  label,
  words,
}: {
  period: InsightsPeriod;
  hrefs: Record<InsightsPeriod, string>;
  label: string;
  words: Record<InsightsPeriod, string>;
}) {
  const router = useRouter();
  return (
    <Segmented
      label={label}
      value={period}
      onChange={(next) => router.push(hrefs[next])}
      options={[
        { value: "week", label: words.week },
        { value: "month", label: words.month },
      ]}
      className="w-full md:w-auto"
    />
  );
}

/**
 * Says the period that is now shown, after the switch or an arrow opened
 * another one: the focus stays where it was, so nothing else would tell a
 * screen reader that the cards under it changed. Silent on the first drawing,
 * where the page's own heading says it.
 */
export function SayRange({ words }: { words: string }) {
  const said = useRef(words);
  useEffect(() => {
    if (said.current === words) return;
    said.current = words;
    announce(words);
  }, [words]);
  return null;
}

/**
 * A chart, or its numbers as a table, on a phone and a tablet (a desktop
 * shows both). The button keeps its words and says whether the table is
 * shown by being pressed, so a screen reader hears one thing.
 */
export function ChartOrTable({
  chart,
  table,
  label,
}: {
  chart: ReactNode;
  table: ReactNode;
  label: string;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {asTable ? table : chart}
      <button
        type="button"
        aria-pressed={asTable}
        onClick={() => setAsTable((on) => !on)}
        className={cn(
          "pressable inline-flex min-h-11 items-center gap-2 self-start rounded-full px-4 font-medium text-base text-ink transition-colors duration-150",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          // Pressed reads at a glance: the accent's tint and a tick, and
          // pressing again brings the chart back.
          asTable ? "bg-accent-soft" : "bg-surface-2",
        )}
      >
        {asTable ? (
          <Check aria-hidden="true" className="size-5" />
        ) : (
          <Table2 aria-hidden="true" className="size-5" />
        )}
        {label}
      </button>
    </div>
  );
}
