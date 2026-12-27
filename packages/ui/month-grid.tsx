"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";

export type MonthGridProps = {
  /** The month shown ("דצמבר 2026"). */
  title: string;
  /** Sunday first. `long` is read, `short` shows. */
  weekdays: readonly { short: string; long: string }[];
  /** Its weeks, null where another month's days would be. */
  weeks: readonly (readonly (string | null)[])[];
  /** The days chosen, both ends included. */
  from: string;
  to: string;
  today: string;
  /** A day's whole name, for screen readers ("יום שלישי, 1 בדצמבר"). */
  dayLabel: (day: string) => string;
  onPick: (day: string) => void;
  previous: { label: string; onClick: () => void };
  /** Its press is null on the month that holds today: nothing is ahead. */
  next: { label: string; onClick: (() => void) | null };
};

/**
 * A month to choose a day or a stretch of days in, for a report. Days still
 * ahead can't be chosen. Today is bold and underlined, and the
 * days chosen are filled with it.
 */
export function MonthGrid({
  title,
  weekdays,
  weeks,
  from,
  to,
  today,
  dayLabel,
  onPick,
  previous,
  next,
}: MonthGridProps) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 ps-3">
        <h2 aria-live="polite" className="font-bold text-lg">
          {title}
        </h2>
        <div className="flex">
          <IconButton
            label={previous.label}
            icon={<ChevronLeft className="rtl:-scale-x-100" />}
            onClick={previous.onClick}
          />
          <IconButton
            label={next.label}
            icon={<ChevronRight className="rtl:-scale-x-100" />}
            disabled={next.onClick === null}
            onClick={next.onClick ?? undefined}
          />
        </div>
      </div>
      <table className="w-full table-fixed border-collapse text-center">
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th
                key={day.long}
                scope="col"
                abbr={day.long}
                className="py-1 font-medium text-ink-2 text-sm"
              >
                {day.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.find((day) => day !== null)}>
              {week.map((day, index) => (
                <td key={day ?? weekdays[index]?.long} className="p-0.5">
                  {day ? (
                    <button
                      type="button"
                      disabled={day > today}
                      aria-label={dayLabel(day)}
                      aria-pressed={day >= from && day <= to}
                      aria-current={day === today ? "date" : undefined}
                      onClick={() => onPick(day)}
                      className={cn(
                        "pressable mx-auto grid min-h-11 w-full max-w-14 place-items-center rounded-full tabular-nums",
                        "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-1",
                        day >= from && day <= to
                          ? "bg-accent font-bold text-accent-ink"
                          : day > today
                            ? "text-ink-3"
                            : day === today
                              ? "font-bold underline underline-offset-4"
                              : "hover:bg-surface-2",
                      )}
                    >
                      {Number(day.slice(8))}
                    </button>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
