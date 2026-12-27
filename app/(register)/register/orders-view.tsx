"use client";

import { addDays } from "@domain/availability";
import type { paidBy, SaleKind } from "@domain/register";
import { Badge } from "@ui/badge";
import { Card } from "@ui/card";
import { DataTable } from "@ui/data-table";
import { EmptyState } from "@ui/empty-state";
import { IconButton } from "@ui/icon-button";
import { SearchPill } from "@ui/register";
import { Segmented } from "@ui/segmented";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ReceiptText,
} from "lucide-react";
import { useState } from "react";
import { Loading, ltr, Money, useRegisterWords } from "./parts";

export const ORDER_FILTERS = [
  "all",
  "unpaid",
  "preparing",
  "delivery",
] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

/** An order in the table: one waiting to be paid, or one that was. */
export type OrderRow = {
  key: string;
  title: string;
  kind: SaleKind;
  customer: string | null;
  at: number;
  totalAgorot: number;
  method: ReturnType<typeof paidBy> | null;
  state: "preparing" | "ready" | "paid" | "refunded";
};

const TONES = {
  preparing: "warning",
  ready: "accent",
  paid: "success",
  refunded: "danger",
} as const;

const passes = (row: OrderRow, filter: OrderFilter) => {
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
  orders,
  day,
  today: todayIs,
  filter,
  filters = ORDER_FILTERS,
  onFilter,
  onDay,
  onOpen,
}: {
  /** The day's, newest first; null while they load. */
  orders: readonly OrderRow[] | null;
  day: string;
  today: string;
  filter: OrderFilter;
  /** Those that mean something here. */
  filters?: readonly OrderFilter[];
  onFilter: (filter: OrderFilter) => void;
  /** Goes to another day; left out for whoever reads today alone. */
  onDay?: (day: string) => void;
  onOpen: (key: string) => void;
}) {
  const { t, day: dayText, time } = useRegisterWords();
  const [query, setQuery] = useState("");
  const today = day === todayIs;
  const looked = query.trim();
  const rows = (orders ?? []).filter(
    (row) =>
      passes(row, filter) &&
      (looked === "" || `${row.title} ${row.customer ?? ""}`.includes(looked)),
  );
  const state = (row: OrderRow) => (
    <Badge tone={TONES[row.state]}>{t(`orders.states.${row.state}`)}</Badge>
  );
  const dayName = today
    ? t("days.today")
    : day === addDays(todayIs, -1)
      ? t("days.yesterday")
      : dayText(day);

  return (
    <>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Segmented
          label={t("orders.filter")}
          options={filters.map((one) => ({
            value: one,
            label: t(`orders.filters.${one}`),
          }))}
          value={filter}
          onChange={onFilter}
          className="liquid-pane"
        />
        <div className="flex items-center justify-between gap-3 xl:gap-6">
          <div className="liquid-pane flex items-center rounded-full p-0.5">
            {onDay ? (
              <IconButton
                label={t("days.previous")}
                directional
                icon={<ChevronLeft />}
                onClick={() => onDay(addDays(day, -1))}
              />
            ) : null}
            <p
              aria-live="polite"
              className="flex min-h-11 items-center gap-2 px-2 font-semibold"
            >
              <CalendarDays aria-hidden="true" className="size-5 text-accent" />
              {dayName}
            </p>
            {onDay ? (
              <IconButton
                label={t("days.next")}
                directional
                icon={<ChevronRight />}
                disabled={today}
                onClick={() => onDay(addDays(day, 1))}
              />
            ) : null}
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
      {orders === null ? (
        <Loading label={t("orders.loading")} />
      ) : rows.length === 0 ? (
        <EmptyState
          headingLevel="h2"
          icon={<ReceiptText />}
          title={t("orders.emptyTitle")}
          body={t(
            looked
              ? "orders.noMatch"
              : onDay
                ? "orders.empty"
                : "orders.emptyToday",
          )}
        />
      ) : (
        <Card
          padding="none"
          className="liquid-pane min-h-80 flex-1 overflow-hidden rounded-sheet"
        >
          <DataTable
            caption={t("orders.table", { day: dayName })}
            rowHint={t("orders.open")}
            onSelect={onOpen}
            className="[&_td]:bg-transparent [&_th]:bg-transparent"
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
