"use client";

import { pastRequestsFor } from "@domain/swaps";
import { cn } from "@ui/cn";
import { PageSection } from "@ui/page";
import { useTranslations } from "next-intl";
import { DayTile } from "./day-tile";
import { personRow } from "./shift-sheet";
import {
  dayLabel,
  ltr,
  pastRequestLine,
  pastRequestNote,
  type ShiftData,
} from "./shift-text";
import { useShiftWords } from "./shift-words";

/**
 * "מה קרה לבקשות שלך": what became of the requests the person asked for or
 * took that no longer wait, on shifts from today on, the newest on each
 * shift (`pastRequestsFor`), with the shift each asked for, which outlives
 * the shift: each says what happened, never who has the shift now, and one
 * whose shift was taken off the schedule since says so. The same rows on
 * every device. Statuses only, so nothing to press: giving a shift away
 * again is on the shift itself. Nothing when there are none.
 */
export function PastRequests({ data }: { data: ShiftData }) {
  const t = useTranslations("app.shifts");
  const words = useShiftWords();
  const past = pastRequestsFor(
    data.endedSwaps,
    data.swaps,
    data.userId,
    data.today,
  );
  if (past.length === 0) return null;
  const title = t("past.title");
  return (
    <PageSection title={title}>
      <ul
        aria-label={title}
        className="m-0 list-none overflow-hidden rounded-card bg-surface p-0 shadow-card"
      >
        {past.map((item) => {
          const { shift } = item.swap;
          const note = pastRequestNote(words, item);
          return (
            <li
              key={item.swap.id}
              className={cn(personRow, "items-start py-3.5")}
            >
              <DayTile date={shift.day} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                {/* Nothing here went wrong, so nothing is in danger's colour. */}
                <span
                  className={cn(
                    "font-medium",
                    item.swap.outcome === "approved" ? "text-success" : null,
                  )}
                >
                  {pastRequestLine(words, data, item)}
                </span>
                <span className="text-ink-2 text-sm">
                  {dayLabel(words, shift.day)}
                </span>
                <span className="text-ink-2 text-sm">
                  {t.rich("mine.line", {
                    name: shift.name,
                    start: shift.start,
                    end: shift.end,
                    ltr,
                  })}
                </span>
                {note ? (
                  <span className="text-ink-2 text-sm">{note}</span>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </PageSection>
  );
}
