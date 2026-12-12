"use client";

import { Card } from "@ui/card";
import {
  ChartLegend,
  ChartTable,
  ColumnChart,
  Donut,
  HeatGrid,
  RankBars,
  Sparkline,
  toneAt,
} from "@ui/charts";
import { CircleCheck, CircleX, Clock3 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

const DAYS = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"] as const;
const KITCHEN = [12, 10, 11, 13, 19, 24, 5];
const BAR = [6, 5, 6, 7, 11, 14, 3];
const REST = [3, 2, 4, 3, 5, 6, 1];
// The schedule's places (A2): filled, and still open in the warning's colour.
const FILLED = [8, 7, 8, 8, 9, 11, 4];
const OPEN = [0, 1, 0, 2, 0, 1, 0];
// Order taking's rounds (A4b), by weekday and the hours 11 to 23: lunch
// and dinner, Thursday and Friday evenings the busiest, Saturday quiet.
const HOURS = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];
const LUNCH = [1, 4, 5, 2, 0, 0, 0, 1, 3, 4, 3, 1, 0];
const BUSY = [
  LUNCH,
  LUNCH,
  [1, 3, 4, 2, 0, 0, 1, 1, 3, 5, 3, 1, 0],
  [1, 4, 5, 2, 1, 0, 1, 2, 4, 5, 4, 2, 1],
  [2, 5, 6, 3, 1, 1, 2, 3, 6, 8, 7, 4, 2],
  [2, 5, 6, 3, 1, 1, 2, 4, 7, 9, 8, 5, 3],
  [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 2, 1, 0],
];

const STATUS = [
  {
    key: "onTime",
    tone: "success",
    ink: "text-success",
    icon: <CircleCheck />,
    value: 17,
  },
  {
    key: "late",
    tone: "warning",
    ink: "text-warning",
    icon: <Clock3 />,
    value: 2,
  },
  {
    key: "missed",
    tone: "danger",
    ink: "text-danger",
    icon: <CircleX />,
    value: 1,
  },
] as const;

/**
 * The analytics screen's charts (A1b) on their own: stacked columns with
 * their totals and legend, the same numbers as a table, a line on the hero,
 * the items asked most, how lists ended, and when the floor is busiest
 * (A4b). The whole screen is at
 * /design/shell/insights.
 */
export function GalleryCharts() {
  const t = useTranslations("design.charts");
  const columns = DAYS.map((key) => ({ key, label: t(`days.${key}`) }));
  const series = [
    { key: "kitchen", name: t("kitchen"), tone: toneAt(0), values: KITCHEN },
    { key: "bar", name: t("bar"), tone: toneAt(1), values: BAR },
    { key: "rest", name: t("rest"), tone: "rest" as const, values: REST },
  ];
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  return (
    <div className="flex flex-col gap-4">
      <Card padding="lg" className="flex flex-col gap-4">
        <ChartLegend
          items={series.map((s) => ({
            key: s.key,
            name: s.name,
            tone: s.tone,
            total: String(sum(s.values)),
          }))}
        />
        <ColumnChart columns={columns} series={series} summary={t("summary")} />
        <ChartTable
          caption={t("table")}
          rowLabel={t("day")}
          totalLabel={t("total")}
          rows={DAYS.map((key) => ({ key, label: t(`days.${key}`) }))}
          series={series}
        />
      </Card>
      <Card padding="lg" className="flex flex-col gap-4">
        <ChartLegend
          items={[
            {
              key: "filled",
              name: t("filled"),
              tone: toneAt(0),
              total: String(sum(FILLED)),
            },
            {
              key: "open",
              name: t("open"),
              tone: "warning",
              total: String(sum(OPEN)),
            },
          ]}
        />
        <ColumnChart
          columns={columns}
          series={[
            {
              key: "filled",
              name: t("filled"),
              tone: toneAt(0),
              values: FILLED,
            },
            { key: "open", name: t("open"), tone: "warning", values: OPEN },
          ]}
          summary={t("placesSummary")}
        />
      </Card>
      <Card padding="lg">
        <HeatGrid
          rows={DAYS.map((key) => ({ key, label: t(`days.${key}`) }))}
          columns={HOURS.map((hour) => ({
            key: `h${hour}`,
            label: String(hour),
          }))}
          values={BUSY}
          labelEvery={3}
          summary={t("busySummary")}
          less={t("less")}
          more={t("more")}
        />
      </Card>
      <Card tone="hero" padding="lg" className="text-accent-ink">
        <p className="font-bold text-2xl">{t("heroNumber")}</p>
        <Sparkline values={KITCHEN} tone="hero" className="mt-2" />
      </Card>
      <Card padding="lg">
        <RankBars
          items={[
            {
              key: "a",
              label: t("itemA"),
              detail: t("kitchen"),
              value: 9,
              valueLabel: t("times", { count: 9 }),
            },
            {
              key: "b",
              label: t("itemB"),
              detail: t("bar"),
              value: 6,
              valueLabel: t("times", { count: 6 }),
            },
            {
              key: "c",
              label: t("itemC"),
              detail: t("kitchen"),
              value: 2,
              valueLabel: t("times", { count: 2 }),
            },
          ]}
        />
      </Card>
      <Card padding="lg" className="flex flex-wrap items-center gap-5">
        <Donut
          parts={STATUS.map(({ key, tone, value }) => ({ key, tone, value }))}
        >
          <span className="block font-bold text-ink text-xl">{t("share")}</span>
        </Donut>
        {/* A donut is never alone: each part with its icon and its word. */}
        <ul className="flex flex-col gap-2">
          {STATUS.map((part) => (
            <li key={part.key} className="flex items-center gap-2 text-base">
              <span aria-hidden="true" className={`[&_svg]:size-5 ${part.ink}`}>
                {part.icon}
              </span>
              <span className="text-ink">{t(part.key)}</span>
              <span className="text-ink-2 tabular-nums">{part.value}</span>
            </li>
          ))}
        </ul>
        <Link
          href="/design/shell/insights"
          className="inline-flex min-h-11 items-center font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t("screen")}
        </Link>
      </Card>
    </div>
  );
}
