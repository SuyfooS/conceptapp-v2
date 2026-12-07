"use client";

import { Card } from "@ui/card";
import {
  ChartLegend,
  ChartTable,
  ColumnChart,
  Donut,
  RankBars,
  Sparkline,
  toneAt,
} from "@ui/charts";
import Link from "next/link";
import { useTranslations } from "next-intl";

const DAYS = ["d1", "d2", "d3", "d4", "d5", "d6", "d7"] as const;
const KITCHEN = [12, 10, 11, 13, 19, 24, 5];
const BAR = [6, 5, 6, 7, 11, 14, 3];

/**
 * The analytics screen's charts (A1b) on their own: stacked columns with
 * their totals and legend, the same numbers as a table, a line on the hero,
 * the items asked most, and how lists ended. The whole screen is at
 * /design/shell/insights.
 */
export function GalleryCharts() {
  const t = useTranslations("design.charts");
  const columns = DAYS.map((key) => ({ key, label: t(`days.${key}`) }));
  const series = [
    { key: "kitchen", name: t("kitchen"), tone: toneAt(0), values: KITCHEN },
    { key: "bar", name: t("bar"), tone: toneAt(1), values: BAR },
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
      <Card padding="lg" className="flex items-center gap-5">
        <Donut
          parts={[
            { key: "onTime", tone: "success", value: 17 },
            { key: "late", tone: "warning", value: 2 },
            { key: "missed", tone: "danger", value: 1 },
          ]}
        >
          <span className="block font-bold text-ink text-xl">{t("share")}</span>
        </Donut>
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
