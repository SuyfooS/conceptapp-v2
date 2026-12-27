"use client";

import { parseShekels } from "@domain/money";
import { type DaySums, MAX_CASH_AGOROT } from "@domain/register";
import { BillTotal } from "@ui/bill";
import { Button } from "@ui/button";
import { Sheet } from "@ui/sheet";
import { ltrInputClass, TextField } from "@ui/text-field";
import { type ReactNode, useState } from "react";
import { ltr, Money, useMethodRows, useRegisterWords } from "./parts";

export const DAY_ACTIONS = ["count", "match", "now", "close"] as const;
export type DayAction = (typeof DAY_ACTIONS)[number];

/** The drawer as someone counted it. */
export type Counted = { at: number; agorot: number };

/**
 * The day's four actions, each in its sheet: counting the drawer, the card
 * sales against the terminal's, how the day stands, and closing it. Closing
 * takes the last count, or asks for one, and can be taken back.
 */
export function DaySheet({
  action,
  sums,
  openBills,
  counted,
  closedAt,
  busy = false,
  problem,
  onCount,
  onDayClose,
  onReopen,
  onClose,
}: {
  action: DayAction;
  sums: DaySums;
  /** How many orders still wait to be paid. */
  openBills: number;
  counted: Counted | null;
  closedAt: number | null;
  /** Its closing or opening is on its way. */
  busy?: boolean;
  /** Why the last press wasn't recorded. */
  problem?: ReactNode;
  onCount: (agorot: number) => void;
  onDayClose: (agorot: number) => void;
  onReopen: () => void;
  onClose: () => void;
}) {
  const { t, shekels, time } = useRegisterWords();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);
  const methodRows = useMethodRows();
  const cash = parseShekels(typed, MAX_CASH_AGOROT);
  const line = (key: string, label: ReactNode, agorot: number) => ({
    key,
    label,
    value: <Money agorot={agorot} />,
  });
  const gap = counted ? counted.agorot - sums.drawer : 0;

  const drawer = (
    <div className="flex flex-col">
      <p className="font-semibold">
        {t.rich("day.expected", { sum: shekels(sums.drawer), ltr })}
      </p>
      <p className="text-base text-ink-2">
        {t.rich("day.expectedHow", {
          opening: shekels(sums.opening),
          cash: shekels(sums.byMethod.cash ?? 0),
          ltr,
        })}
      </p>
    </div>
  );
  const result = counted ? (
    <div
      className={
        gap === 0
          ? "rounded-control bg-success-soft px-3 py-2"
          : "rounded-control bg-warning-soft px-3 py-2"
      }
    >
      <p className="font-semibold">
        {gap === 0
          ? t("day.even")
          : t.rich(gap < 0 ? "day.short" : "day.over", {
              sum: shekels(Math.abs(gap)),
              ltr,
            })}
      </p>
      <p className="text-base">
        {t.rich("day.countedWas", {
          sum: shekels(counted.agorot),
          time: time(counted.at),
          ltr,
        })}
      </p>
    </div>
  ) : null;
  const field = (
    <TextField
      label={t("day.counted")}
      dir="ltr"
      inputMode="decimal"
      autoComplete="off"
      className={ltrInputClass}
      value={typed}
      onChange={(event) => setTyped(event.target.value)}
      hint={t("day.countedHint")}
      error={asked && cash === null ? t("day.countFirst") : undefined}
    />
  );
  const sumsOf = (
    <BillTotal
      label={t("day.net")}
      total={<Money agorot={sums.net} />}
      rows={[
        ...methodRows(sums.byMethod),
        line("refunds", t("reports.refunds"), sums.refunded),
      ]}
    />
  );
  const save = (then: (agorot: number) => void) => () => {
    if (cash === null) setAsked(true);
    else then(cash);
  };

  let body: ReactNode;
  let footer: ReactNode = null;
  if (action === "count") {
    body = (
      <>
        {drawer}
        {result}
        {closedAt ? null : field}
      </>
    );
    footer = closedAt ? null : (
      <Button size="lg" onClick={save(onCount)}>
        {t("day.saveCount")}
      </Button>
    );
  } else if (action === "match") {
    body = (
      <>
        <BillTotal
          label={t("match.gap")}
          total={<Money agorot={0} />}
          rows={[
            line("register", t("match.register"), sums.byMethod.card ?? 0),
            line("terminal", t("match.terminal"), sums.byMethod.card ?? 0),
          ]}
        />
        <p className="rounded-control bg-success-soft px-3 py-2 font-semibold">
          {t("match.even")}
        </p>
        <p className="text-base text-ink-2">{t("match.demo")}</p>
      </>
    );
  } else if (action === "now") {
    body = (
      <>
        {sumsOf}
        <p className="text-base text-ink-2">
          {t("day.count", { count: sums.count })}
        </p>
        {drawer}
        {openBills > 0 ? (
          <p className="text-base text-ink-2">
            {t("day.stillOpen", { count: openBills })}
          </p>
        ) : null}
      </>
    );
  } else if (closedAt) {
    body = (
      <>
        {sumsOf}
        {result}
        <p className="text-base text-ink-2">
          {t.rich("day.closedAt", { time: time(closedAt), ltr })}
        </p>
      </>
    );
    footer = (
      <Button variant="secondary" size="lg" loading={busy} onClick={onReopen}>
        {t("day.reopen")}
      </Button>
    );
  } else {
    body = (
      <>
        {sumsOf}
        {drawer}
        {result ?? field}
        {openBills > 0 ? (
          <p className="text-base text-ink-2">
            {t("day.stillOpen", { count: openBills })}
          </p>
        ) : null}
      </>
    );
    footer = (
      <Button
        size="lg"
        loading={busy}
        onClick={counted ? () => onDayClose(counted.agorot) : save(onDayClose)}
      >
        {t("day.close")}
      </Button>
    );
  }
  const reads = action === "match" || action === "now" || closedAt !== null;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(`actions.${action}`)}
      closeLabel={t("close")}
      readingLabel={reads ? t(`actions.${action}`) : undefined}
      footer={footer}
    >
      <div className="flex flex-col gap-4 px-2 pb-4">
        {problem}
        {body}
      </div>
    </Sheet>
  );
}
