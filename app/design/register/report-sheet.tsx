"use client";

import {
  type DayRange,
  type DayReport,
  dayNet,
  daysIn,
  reportSums,
} from "@domain/register-report";
import { BillTotal } from "@ui/bill";
import { ListGroup, ListRow } from "@ui/list-row";
import { Sheet } from "@ui/sheet";
import type { ReactNode } from "react";
import { ltr, Money, useRegisterWords } from "./parts";

export const REPORT_KINDS = ["sales", "closings", "deliveries"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** A report over some days: what they add up to, and each day under it. */
export function ReportSheet({
  kind,
  range,
  days,
  onClose,
}: {
  kind: ReportKind;
  range: DayRange;
  days: readonly DayReport[];
  onClose: () => void;
}) {
  const { t, shekels, day: dayText } = useRegisterWords();
  const chosen = daysIn(days, range)
    .filter((one) =>
      kind === "closings"
        ? one.gap !== null
        : kind === "deliveries"
          ? one.deliveries > 0
          : one.count > 0,
    )
    .toReversed();
  const sums = reportSums(chosen);
  const line = (key: string, label: ReactNode, agorot: number) => ({
    key,
    label,
    value: <Money agorot={agorot} />,
  });
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`reports.kinds.${kind}`)}
      subtitle={
        range.from === range.to
          ? dayText(range.from)
          : t("reports.range", {
              from: dayText(range.from),
              to: dayText(range.to),
            })
      }
      closeLabel={t("close")}
      readingLabel={t(`reports.kinds.${kind}`)}
    >
      {chosen.length === 0 ? (
        <p className="px-4 py-8 text-center text-ink-2">
          {t(kind === "closings" ? "reports.noClosings" : "reports.none")}
        </p>
      ) : (
        <div className="flex flex-col gap-4 px-2 pb-4">
          {kind === "deliveries" ? (
            <BillTotal
              label={t("reports.deliveriesCount", { count: sums.deliveries })}
              total={<Money agorot={sums.deliveriesAgorot} />}
            />
          ) : (
            <BillTotal
              label={t("day.count", { count: sums.count })}
              total={<Money agorot={sums.net} />}
              rows={[
                line("cash", t("methods.cash"), sums.cash),
                line("card", t("methods.card"), sums.card),
                line("meal", t("methods.meal"), sums.meal),
                line("refunds", t("reports.refunds"), sums.refunded),
              ]}
            />
          )}
          <ListGroup className="bg-elevated shadow-none">
            {chosen.map((one) => (
              <ListRow
                key={one.day}
                title={dayText(one.day)}
                subtitle={
                  kind === "deliveries"
                    ? t("reports.deliveriesCount", { count: one.deliveries })
                    : kind === "closings" && one.gap !== null
                      ? one.gap === 0
                        ? t("day.even")
                        : t.rich(one.gap < 0 ? "day.short" : "day.over", {
                            sum: shekels(Math.abs(one.gap)),
                            ltr,
                          })
                      : t("reports.salesCount", { count: one.count })
                }
                trailing={
                  <span className="font-semibold">
                    <Money
                      agorot={
                        kind === "deliveries"
                          ? one.deliveriesAgorot
                          : dayNet(one)
                      }
                    />
                  </span>
                }
              />
            ))}
          </ListGroup>
        </div>
      )}
    </Sheet>
  );
}
