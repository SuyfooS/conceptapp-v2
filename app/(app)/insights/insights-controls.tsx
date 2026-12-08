"use client";

import type { InsightsPeriod } from "@domain/insights";
import { announce } from "@ui/announcer";
import { cn } from "@ui/cn";
import { ListRow } from "@ui/list-row";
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

/**
 * A row of "מה כדאי לבדוק" that leads to a card on this page (A3: the busy
 * day to the orders' chart). The app would scroll there but leave the focus
 * on the row, so a keyboard's next Tab and a screen reader would stay behind:
 * the row scrolls to the card's title itself and moves the focus there. A
 * press that opens a new tab goes to the address as any link does.
 */
export function JumpRow({
  target,
  leading,
  title,
  subtitle,
  className,
}: {
  /** The id of the title it leads to, which takes the focus (tabIndex -1). */
  target: string;
  leading: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  className?: string;
}) {
  return (
    <ListRow
      href={`#${target}`}
      onNavigate={(event) => {
        const to = document.getElementById(target);
        if (!to) return;
        event.preventDefault();
        to.scrollIntoView({ block: "start" });
        to.focus({ preventScroll: true });
      }}
      leading={leading}
      title={title}
      subtitle={subtitle}
      className={className}
    />
  );
}
