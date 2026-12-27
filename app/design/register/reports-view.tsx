"use client";

import {
  type DayRange,
  monthWeeks,
  moveMonth,
  pickDay,
  presetRange,
  RANGE_PRESETS,
} from "@domain/register-report";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { MonthGrid } from "@ui/month-grid";
import { ActionCard, CategoryTile, ChoicePill } from "@ui/register";
import { Activity, Coins, Lock, Scale } from "lucide-react";
import { useTranslations } from "next-intl";
import { type Ref, useState } from "react";
import { DEMO_DAY } from "./data";
import type { DayAction } from "./day-sheets";
import { ltr, useRegisterWords } from "./parts";
import { REPORT_KINDS, type ReportKind } from "./report-sheet";

const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Reports by kind and days, and beside them what is done every day. */
export function ReportsView({
  headingRef,
  closedAt,
  countedAt,
  onReport,
  onAction,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  closedAt: number | null;
  countedAt: number | null;
  onReport: (kind: ReportKind, range: DayRange) => void;
  onAction: (action: DayAction) => void;
}) {
  const { t, time, month: monthText, dayLong } = useRegisterWords();
  const names = useTranslations("days");
  const [kind, setKind] = useState<ReportKind>("sales");
  const [range, setRange] = useState(() => presetRange("today", DEMO_DAY));
  const [month, setMonth] = useState(DEMO_DAY);
  const latest = month.slice(0, 7) >= DEMO_DAY.slice(0, 7);
  return (
    <div className="grid gap-6 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start xl:gap-12">
      <div className="flex min-w-0 flex-col gap-4">
        <h1
          ref={headingRef}
          tabIndex={-1}
          data-focus-landing=""
          className="font-bold text-2xl outline-none"
        >
          {t("reports.title")}
        </h1>
        <fieldset className="m-0 grid grid-cols-3 gap-3 border-0 p-0">
          <legend className="sr-only">{t("reports.kind")}</legend>
          {REPORT_KINDS.map((one) => (
            <CategoryTile
              key={one}
              className="min-h-18"
              label={t(`reports.kinds.${one}`)}
              pressed={kind === one}
              onClick={() => setKind(one)}
            />
          ))}
        </fieldset>
        <div className="flex flex-col gap-4 lg:flex-row">
          <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0 lg:w-32 lg:shrink-0 lg:flex-col lg:items-start lg:justify-between">
            <legend className="sr-only">{t("reports.quick")}</legend>
            {RANGE_PRESETS.map((preset) => {
              const covers = presetRange(preset, DEMO_DAY);
              return (
                <ChoicePill
                  key={preset}
                  label={t(`reports.presets.${preset}`)}
                  pressed={covers.from === range.from && covers.to === range.to}
                  onClick={() => {
                    setRange(covers);
                    setMonth(covers.to);
                  }}
                />
              );
            })}
          </fieldset>
          <Card className="min-w-0 flex-1">
            <MonthGrid
              title={monthText(month)}
              weekdays={WEEK.map((day) => ({
                short: names(`${day}.short`),
                long: names(`${day}.long`),
              }))}
              weeks={monthWeeks(month)}
              from={range.from}
              to={range.to}
              today={DEMO_DAY}
              dayLabel={dayLong}
              onPick={(day) => setRange(pickDay(range, day))}
              previous={{
                label: t("reports.previousMonth"),
                onClick: () => setMonth(moveMonth(month, -1)),
              }}
              next={{
                label: t("reports.nextMonth"),
                onClick: latest ? null : () => setMonth(moveMonth(month, 1)),
              }}
            />
          </Card>
        </div>
        <Button
          size="lg"
          className="lg:min-w-56 lg:self-start"
          onClick={() => onReport(kind, range)}
        >
          {t("reports.make")}
        </Button>
      </div>
      <section className="flex min-w-0 flex-col gap-4">
        <h2 className="font-semibold text-lg">{t("actions.title")}</h2>
        <ActionCard
          icon={<Coins />}
          title={t("actions.count")}
          text={
            countedAt
              ? t.rich("actions.countedAt", { time: time(countedAt), ltr })
              : t("actions.countText")
          }
          onClick={() => onAction("count")}
        />
        <ActionCard
          icon={<Scale />}
          title={t("actions.match")}
          text={t("actions.matchText")}
          onClick={() => onAction("match")}
        />
        <ActionCard
          icon={<Activity />}
          title={t("actions.now")}
          text={t("actions.nowText")}
          onClick={() => onAction("now")}
        />
        <ActionCard
          icon={<Lock />}
          title={t("actions.close")}
          text={
            closedAt
              ? t.rich("day.closedAt", { time: time(closedAt), ltr })
              : t("actions.closeText")
          }
          onClick={() => onAction("close")}
        />
      </section>
    </div>
  );
}
