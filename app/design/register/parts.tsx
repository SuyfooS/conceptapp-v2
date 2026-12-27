"use client";

import { messageTime } from "@domain/chat-days";
import { formatShekels, moneyLocale } from "@domain/money";
import { type BillLine, lineAgorot } from "@domain/register";
import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import type { BillRow } from "@ui/bill";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

export const ltr = (chunks: ReactNode) => (
  <span dir="ltr" className="whitespace-nowrap tabular-nums">
    {chunks}
  </span>
);

const DAY_PARTS = {
  short: { weekday: "short", day: "numeric", month: "long" },
  long: { weekday: "long", day: "numeric", month: "long" },
  month: { month: "long", year: "numeric" },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
type DayPart = keyof typeof DAY_PARTS;

/** Each made once: making one costs more than all a press draws. */
const dayFormats = new Map<string, Intl.DateTimeFormat>();
const dayFormat = (language: string, part: DayPart) => {
  const key = `${language} ${part}`;
  const made =
    dayFormats.get(key) ??
    new Intl.DateTimeFormat(language, { ...DAY_PARTS[part], timeZone: "UTC" });
  dayFormats.set(key, made);
  return made;
};

/** The register's words, with its sums and times as text for them. */
export function useRegisterWords() {
  const t = useTranslations("design.register");
  const language = useLocale();
  const locale = moneyLocale(language);
  const dayText = (day: string, part: DayPart) =>
    dayFormat(language, part).format(new Date(`${day}T12:00:00Z`));
  return {
    t,
    /** Agorot as "62.00 ₪", for an LTR span. */
    shekels: (agorot: number) => formatShekels(agorot, locale),
    /** An instant as "20:36", for an LTR span. */
    time: (at: number) => messageTime(new Date(at), ISRAEL_TIME_ZONE),
    /** A day as "יום ה׳, 19 בנובמבר". */
    day: (day: string) => dayText(day, "short"),
    /** A day whole, for a screen reader. */
    dayLong: (day: string) => dayText(day, "long"),
    /** The month a day is in, "נובמבר 2026". */
    month: (day: string) => dayText(day, "month"),
  };
}

export function Money({ agorot }: { agorot: number }) {
  const { shekels } = useRegisterWords();
  return ltr(shekels(agorot));
}

/** A bill's lines as `BillList` draws them; with controls on one still built. */
export function useBillRows() {
  const { t, shekels } = useRegisterWords();
  return (lines: readonly BillLine[], edits = false): BillRow[] =>
    lines.map((line) => ({
      key: line.id,
      name: line.name,
      choices: line.choices,
      quantity: line.quantity,
      each: t.rich("bill.each", { price: shekels(line.unitAgorot), ltr }),
      total: <Money agorot={lineAgorot(line)} />,
      free: line.free ? t("bill.free") : null,
      labels: edits
        ? {
            quantity: t("bill.quantityOf", { name: line.name }),
            less: t("bill.less", { name: line.name }),
            more: t("bill.more", { name: line.name }),
            remove: t("bill.remove", { name: line.name }),
          }
        : undefined,
    }));
}
