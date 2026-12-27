"use client";

import { addDays } from "@domain/availability";
import { type Sale, toPayAgorot } from "@domain/register";
import { Badge } from "@ui/badge";
import { Card } from "@ui/card";
import { DataTable } from "@ui/data-table";
import { EmptyState } from "@ui/empty-state";
import { IconButton } from "@ui/icon-button";
import { ChoicePill, SearchPill } from "@ui/register";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ReceiptText,
} from "lucide-react";
import { type Ref, useState } from "react";
import { DEMO_DAY, demoSalesOf, type OpenBill } from "./data";
import { ltr, Money, useRegisterWords } from "./parts";

export const ORDER_FILTERS = [
  "all",
  "unpaid",
  "preparing",
  "delivery",
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

type Row = {
  key: string;
  title: string;
  kind: Sale["kind"];
  customer: string | null;
  at: number;
  totalAgorot: number;
  method: Sale["method"] | null;
  state: "preparing" | "ready" | "paid" | "refunded";
};

const TONES = {
  preparing: "warning",
  ready: "accent",
  paid: "success",
  refunded: "danger",
} as const;

const passes = (row: Row, filter: OrderFilter) => {
  switch (filter) {
    case "all":
      return true;
    case "unpaid":
      return row.method === null;
    case "preparing":
      return row.state === "preparing";
    case "delivery":
      return row.kind === "delivery";
  }
};

/** Every order of a day, paid or waiting, by filter, day and search. */
export function OrdersView({
  bills,
  sales,
  filter,
  onFilter,
  headingRef,
  onBill,
  onSale,
}: {
  bills: readonly OpenBill[];
  /** Today's; earlier days are the demo's own. */
  sales: readonly Sale[];
  filter: OrderFilter;
  onFilter: (filter: OrderFilter) => void;
  headingRef: Ref<HTMLHeadingElement>;
  onBill: (id: string) => void;
  onSale: (sale: Sale, day: string) => void;
}) {
  const { t, day: dayText, time } = useRegisterWords();
  const [day, setDay] = useState(DEMO_DAY);
  const [query, setQuery] = useState("");
  const today = day === DEMO_DAY;
  const daySales = today ? sales : demoSalesOf(day);
  const looked = query.trim();
  const rows = [
    ...(today ? bills : []).map(
      (bill): Row => ({
        ...bill,
        key: bill.id,
        totalAgorot: toPayAgorot(bill.lines, bill.discountPercent),
        method: null,
        state: bill.pending > 0 ? "preparing" : "ready",
      }),
    ),
    ...daySales.map(
      (sale): Row => ({ ...sale, state: sale.refund ? "refunded" : "paid" }),
    ),
  ].filter(
    (row) =>
      passes(row, filter) &&
      (looked === "" || `${row.title} ${row.customer ?? ""}`.includes(looked)),
  );
  const open = (key: string) => {
    const sale = daySales.find((one) => one.key === key);
    if (sale) onSale(sale, day);
    else onBill(key);
  };
  const state = (row: Row) => (
    <Badge tone={TONES[row.state]}>{t(`orders.states.${row.state}`)}</Badge>
  );
  const dayName = today
    ? t("days.today")
    : day === addDays(DEMO_DAY, -1)
      ? t("days.yesterday")
      : dayText(day);

  return (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        data-focus-landing=""
        className="font-bold text-2xl outline-none"
      >
        {t("orders.title")}
      </h1>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
          <legend className="sr-only">{t("orders.filter")}</legend>
          {ORDER_FILTERS.map((one) => (
            <ChoicePill
              key={one}
              label={t(`orders.filters.${one}`)}
              pressed={filter === one}
              onClick={() => onFilter(one)}
            />
          ))}
        </fieldset>
        <div className="flex items-center justify-between gap-3 xl:gap-6">
          <div className="flex items-center gap-2">
            <IconButton
              variant="secondary"
              label={t("days.previous")}
              directional
              icon={<ChevronLeft />}
              onClick={() => setDay(addDays(day, -1))}
            />
            <p
              aria-live="polite"
              className="flex min-h-11 items-center gap-2 rounded-full bg-accent-soft px-4 font-semibold"
            >
              <CalendarDays aria-hidden="true" className="size-5 text-accent" />
              {dayName}
            </p>
            <IconButton
              variant="secondary"
              label={t("days.next")}
              directional
              icon={<ChevronRight />}
              disabled={today}
              onClick={() => setDay(addDays(day, 1))}
            />
          </div>
          <div className="w-72">
            <SearchPill
              label={t("orders.search")}
              value={query}
              onChange={setQuery}
            />
          </div>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          headingLevel="h2"
          icon={<ReceiptText />}
          title={t("orders.emptyTitle")}
          body={t(looked ? "orders.noMatch" : "orders.empty")}
        />
      ) : (
        <Card padding="none" className="min-h-80 flex-1 overflow-hidden">
          <DataTable
            caption={t("orders.table", { day: dayName })}
            rowHint={t("orders.open")}
            onSelect={open}
            columns={[
              { key: "title", label: t("orders.columns.order") },
              { key: "customer", label: t("orders.columns.customer") },
              { key: "time", label: t("orders.columns.time") },
              { key: "kind", label: t("orders.columns.kind") },
              { key: "method", label: t("orders.columns.method") },
              { key: "state", label: t("orders.columns.state") },
              {
                key: "total",
                label: t("orders.columns.total"),
                align: "end",
              },
            ]}
            rows={rows.map((row) => ({
              key: row.key,
              cells: {
                title: row.title,
                customer: row.customer ?? t("customer.guest"),
                time: ltr(time(row.at)),
                kind: t(`kinds.${row.kind}`),
                method: row.method
                  ? t(`methods.${row.method}`)
                  : t("orders.notYet"),
                state: state(row),
                total: (
                  <span className="font-semibold">
                    <Money agorot={row.totalAgorot} />
                  </span>
                ),
              },
            }))}
          />
        </Card>
      )}
    </>
  );
}
