"use client";

import type { ReactNode } from "react";
import { cn } from "./cn";

export type MonthGridEvent = {
  key: string;
  title: string;
  /** When it starts ("10:00"); none for whole days. */
  time?: string;
};

export type MonthGridDay = {
  /** The day itself, `YYYY-MM-DD`. */
  key: string;
  /** Day of month, e.g. "13". */
  date: string;
  /** Its whole name for a screen reader, with what is on it ("יום ראשון, 27 בדצמבר, 2 אירועים"). */
  label: string;
  /** Of the month before or after: shown muted, still selectable. */
  outside?: boolean;
  today?: boolean;
  /** A short line under the date, such as a holiday; on phones a bar beside the dots. */
  note?: string;
  events: readonly MonthGridEvent[];
};

export type MonthGridProps = {
  weeks: readonly (readonly MonthGridDay[])[];
  /** The week's days, first to last: the letter shown and the whole name. */
  weekdays: readonly { short: string; long: string }[];
  value: string;
  onChange: (key: string) => void;
  /** Names the month for a screen reader. */
  label: string;
  /** Says how many of a day's events the cell leaves out ("ועוד 2"). */
  more: (count: number) => ReactNode;
};

/** Events a cell names before it counts the rest. */
const NAMED = 2;

/**
 * A month of days, each a button that chooses it. On phones a cell is the
 * date with up to three dots for its events, and the screen lists the chosen
 * day beside the grid; from tablet up a cell names its first events. The same
 * table in both, so a screen reader reads each day by its weekday.
 */
export function MonthGrid({
  weeks,
  weekdays,
  value,
  onChange,
  label,
  more,
}: MonthGridProps) {
  return (
    <table className="w-full table-fixed border-separate border-spacing-0 rounded-card bg-surface p-1.5 shadow-card md:p-2.5">
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          {weekdays.map((day) => (
            <th
              key={day.long}
              scope="col"
              abbr={day.long}
              className="pt-1.5 pb-1 text-center font-medium text-ink-2 text-sm"
            >
              <span aria-hidden="true">{day.short}</span>
              <span className="sr-only">{day.long}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]?.key}>
            {week.map((day) => {
              const selected = day.key === value;
              const rest = day.events.length - NAMED;
              return (
                <td
                  key={day.key}
                  className="h-px px-0 py-0.5 align-top md:px-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-current={day.today ? "date" : undefined}
                    onClick={() => onChange(day.key)}
                    className={cn(
                      "pressable flex h-full min-h-12 w-full flex-col items-center gap-0.5 rounded-control px-0.5 pt-1.5 pb-1 transition-[background-color,color,transform] md:min-h-26 md:items-stretch md:px-1.5",
                      "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      selected
                        ? "bg-ink text-bg"
                        : day.outside
                          ? "text-ink-2 hover:bg-surface-2"
                          : "text-ink hover:bg-surface-2",
                    )}
                  >
                    {/* Read in words; what shows is for the eye. */}
                    <span className="sr-only">{day.label}</span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "grid size-7 place-items-center self-center rounded-full text-base tabular-nums md:self-start",
                        day.outside ? "font-normal" : "font-semibold",
                        day.today && !selected && "bg-accent text-accent-ink",
                        day.today && selected && "ring-2 ring-bg",
                      )}
                    >
                      {day.date}
                    </span>
                    {/* Phones: a bar for a note, then a dot an event, three at most. */}
                    <span
                      aria-hidden="true"
                      className="flex h-1.5 gap-0.5 md:hidden"
                    >
                      {day.note ? (
                        <span
                          className={cn(
                            "h-1.5 w-3 rounded-full",
                            selected ? "bg-bg" : "bg-ink-2",
                          )}
                        />
                      ) : null}
                      {day.events.slice(0, 3).map((event) => (
                        <span
                          key={event.key}
                          className={cn(
                            "size-1.5 rounded-full",
                            selected ? "bg-bg" : "bg-accent",
                          )}
                        />
                      ))}
                    </span>
                    {day.note ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "hidden text-start text-sm leading-tight md:block",
                          !selected && "text-ink-2",
                        )}
                      >
                        {day.note}
                      </span>
                    ) : null}
                    {day.events.slice(0, NAMED).map((event) => (
                      <span
                        key={event.key}
                        aria-hidden="true"
                        className={cn(
                          "rounded-[8px] px-1.5 py-0.5 text-start text-sm leading-tight [overflow-wrap:anywhere] max-md:hidden",
                          selected ? "bg-bg/20" : "bg-accent-soft text-ink",
                        )}
                      >
                        {event.time ? (
                          <span dir="ltr" className="font-semibold">
                            {event.time}
                          </span>
                        ) : null}{" "}
                        {event.title}
                      </span>
                    ))}
                    {rest > 0 ? (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "hidden px-1.5 text-start text-sm md:block",
                          !selected && "text-ink-2",
                        )}
                      >
                        {more(rest)}
                      </span>
                    ) : null}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
