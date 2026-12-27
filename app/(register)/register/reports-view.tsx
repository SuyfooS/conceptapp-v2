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
import { ListGroup } from "@ui/list-row";
import { MonthGrid } from "@ui/month-grid";
import { ActionRow, ChoicePill } from "@ui/register";
import { Segmented } from "@ui/segmented";
import {
  Activity,
  Banknote,
  Coins,
  Lock,
  Scale,
  Settings2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DAY_ACTIONS, type DayAction } from "./day-sheets";
import { ltr, useRegisterWords } from "./parts";
import { REPORT_KINDS, type ReportKind } from "./report-sheet";

const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** Reports by kind and days, and beside them what is done every day. */
export function ReportsView({
  today,
  closedAt,
  countedAt,
  opening,
  actions = DAY_ACTIONS,
  busy = false,
  onReport,
  onAction,
  onSettings,
}: {
  today: string;
  closedAt: number | null;
  countedAt: number | null;
  /** What the drawer opened with, while it can still be changed. */
  opening?: { agorot: number; counted: boolean; onClick: () => void };
  /** Those the register does: matching the cards needs a terminal. */
  actions?: readonly DayAction[];
  /** The report is on its way. */
  busy?: boolean;
  onReport: (kind: ReportKind, range: DayRange) => void;
  onAction: (action: DayAction) => void;
  /** Left out for whoever may not set the register. */
  onSettings?: () => void;
}) {
  const { t, time, shekels, month: monthText, dayLong } = useRegisterWords();
  const names = useTranslations("days");
  const [kind, setKind] = useState<ReportKind>("sales");
  const [range, setRange] = useState(() => presetRange("today", today));
  const [month, setMonth] = useState(today);
  const latest = month.slice(0, 7) >= today.slice(0, 7);
  return (
    <div className="grid gap-6 grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start xl:gap-12">
      <div className="flex min-w-0 flex-col gap-4">
        <h2 className="font-bold text-lg">{t("reports.kind")}</h2>
        <Segmented
          label={t("reports.kind")}
          options={REPORT_KINDS.map((one) => ({
            value: one,
            label: t(`reports.kinds.${one}`),
          }))}
          value={kind}
          onChange={setKind}
          className="liquid-pane"
        />
        <div className="flex flex-col gap-4 lg:flex-row">
          <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0 lg:w-32 lg:shrink-0 lg:flex-col lg:items-start lg:justify-between">
            <legend className="sr-only">{t("reports.quick")}</legend>
            {RANGE_PRESETS.map((preset) => {
              const covers = presetRange(preset, today);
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
          <Card className="liquid-pane min-w-0 flex-1 rounded-sheet">
            <MonthGrid
              title={monthText(month)}
              weekdays={WEEK.map((day) => ({
                short: names(`${day}.short`),
                long: names(`${day}.long`),
              }))}
              weeks={monthWeeks(month)}
              from={range.from}
              to={range.to}
              today={today}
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
          loading={busy}
          onClick={() => onReport(kind, range)}
        >
          {t("reports.make")}
        </Button>
      </div>
      <section className="flex min-w-0 flex-col gap-4">
        <h2 className="font-bold text-lg">{t("actions.title")}</h2>
        <ListGroup className="liquid-pane rounded-sheet">
          {opening ? (
            <ActionRow
              icon={<Banknote />}
              title={t("dayOpening.title")}
              text={t.rich(
                opening.counted ? "dayOpening.was" : "dayOpening.notYet",
                {
                  sum: shekels(opening.agorot),
                  ltr,
                },
              )}
              onClick={opening.onClick}
            />
          ) : null}
          <ActionRow
            icon={<Coins />}
            title={t("actions.count")}
            text={
              countedAt
                ? t.rich("actions.countedAt", { time: time(countedAt), ltr })
                : t("actions.countText")
            }
            onClick={() => onAction("count")}
          />
          {actions.includes("match") ? (
            <ActionRow
              icon={<Scale />}
              title={t("actions.match")}
              text={t("actions.matchText")}
              onClick={() => onAction("match")}
            />
          ) : null}
          <ActionRow
            icon={<Activity />}
            title={t("actions.now")}
            text={t("actions.nowText")}
            onClick={() => onAction("now")}
          />
          <ActionRow
            icon={<Lock />}
            title={t("actions.close")}
            text={
              closedAt
                ? t.rich("day.closedAt", { time: time(closedAt), ltr })
                : t("actions.closeText")
            }
            onClick={() => onAction("close")}
          />
        </ListGroup>
        {onSettings ? (
          <ListGroup className="liquid-pane rounded-sheet">
            <ActionRow
              icon={<Settings2 />}
              title={t("settings.title")}
              text={t("settings.name")}
              onClick={onSettings}
            />
          </ListGroup>
        ) : null}
      </section>
    </div>
  );
}
