"use client";

import { parseShekels } from "@domain/money";
import { daySums, MAX_CASH_AGOROT, type Sale } from "@domain/register";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card, CardText } from "@ui/card";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { ltrInputClass, TextField } from "@ui/text-field";
import { Banknote, CreditCard } from "lucide-react";
import { useState } from "react";
import { OPENING_AGOROT } from "./data";
import { ltr, Money, useRegisterWords } from "./parts";

export type DayClose = { at: number; countedAgorot: number };

/**
 * The day at the register: what came in, how, the drawer counted against
 * what it should hold, and every sale. Closing says the gap in words, and
 * can be taken back.
 */
export function DayView({
  sales,
  openBills,
  close,
  onClose,
  onReopen,
  onSale,
}: {
  sales: readonly Sale[];
  /** How many orders are still waiting to be paid. */
  openBills: number;
  close: DayClose | null;
  onClose: (countedAgorot: number) => void;
  onReopen: () => void;
  onSale: (key: string) => void;
}) {
  const { t, shekels, time } = useRegisterWords();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);
  const sums = daySums(sales, OPENING_AGOROT);
  const counted = parseShekels(typed, MAX_CASH_AGOROT);
  const gap = close ? close.countedAgorot - sums.drawer : 0;
  return (
    <div className="grid gap-6 md:grid-cols-2 md:items-start md:gap-8">
      <div className="flex min-w-0 flex-col gap-6">
        <Card tone="hero" padding="lg" className="flex flex-col gap-1">
          <h2 className="font-medium text-base">{t("day.net")}</h2>
          <p className="font-bold text-2xl">
            <Money agorot={sums.net} />
          </p>
          <p className="text-base">{t("day.count", { count: sums.count })}</p>
        </Card>
        <ListGroup>
          <ListRow
            leading={<Banknote aria-hidden="true" />}
            title={t("methods.cash")}
            trailing={<Money agorot={sums.cash} />}
          />
          <ListRow
            leading={<CreditCard aria-hidden="true" />}
            title={t("methods.card")}
            trailing={<Money agorot={sums.card} />}
          />
        </ListGroup>
        <PageSection title={t("day.drawer")}>
          <Card padding="lg" className="flex flex-col gap-4">
            <div className="flex flex-col">
              <p className="font-semibold">
                {t.rich("day.expected", { sum: shekels(sums.drawer), ltr })}
              </p>
              <CardText className="text-base">
                {t.rich("day.expectedHow", {
                  opening: shekels(OPENING_AGOROT),
                  cash: shekels(sums.cash),
                  ltr,
                })}
              </CardText>
            </div>
            {close ? (
              <>
                <p
                  className={
                    gap === 0
                      ? "rounded-control bg-success-soft px-3 py-2 font-semibold"
                      : "rounded-control bg-warning-soft px-3 py-2 font-semibold"
                  }
                >
                  {gap === 0
                    ? t("day.even")
                    : t.rich(gap < 0 ? "day.short" : "day.over", {
                        sum: shekels(Math.abs(gap)),
                        ltr,
                      })}
                </p>
                <CardText className="text-base">
                  {t.rich("day.closedAt", { time: time(close.at), ltr })}
                </CardText>
                <Button variant="secondary" onClick={onReopen}>
                  {t("day.reopen")}
                </Button>
              </>
            ) : (
              <>
                <TextField
                  label={t("day.counted")}
                  dir="ltr"
                  inputMode="decimal"
                  autoComplete="off"
                  className={ltrInputClass}
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  hint={t("day.countedHint")}
                  error={
                    asked && counted === null ? t("day.countFirst") : undefined
                  }
                />
                {openBills > 0 ? (
                  <CardText className="text-base">
                    {t("day.stillOpen", { count: openBills })}
                  </CardText>
                ) : null}
                <Button
                  size="lg"
                  onClick={() => {
                    if (counted === null) setAsked(true);
                    else onClose(counted);
                  }}
                >
                  {t("day.close")}
                </Button>
              </>
            )}
          </Card>
        </PageSection>
      </div>
      <PageSection title={t("day.sales")}>
        <ListGroup>
          {sales.map((sale) => (
            <ListRow
              key={sale.key}
              onClick={() => onSale(sale.key)}
              title={sale.title}
              subtitle={t.rich("day.saleLine", {
                time: time(sale.at),
                method: t(`methods.${sale.method}`),
                ltr,
              })}
              trailing={
                sale.refund ? (
                  <span className="flex flex-col items-end gap-0.5">
                    <span className="text-ink-2 line-through">
                      <Money agorot={sale.totalAgorot} />
                    </span>
                    <Badge tone="danger">{t("receipt.refunded")}</Badge>
                  </span>
                ) : (
                  <span className="font-semibold">
                    <Money agorot={sale.totalAgorot} />
                  </span>
                )
              }
            />
          ))}
        </ListGroup>
      </PageSection>
    </div>
  );
}
