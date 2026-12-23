"use client";

import {
  type BillLine,
  billAgorot,
  billCount,
  vatInside,
} from "@domain/register";
import { BillList, BillTotal } from "@ui/bill";
import { Button } from "@ui/button";
import { Card, CardText } from "@ui/card";
import { ArrowRight, Wallet } from "lucide-react";
import type { Ref } from "react";
import { VAT_PERCENT } from "./data";
import { Money, useBillRows, useRegisterWords } from "./parts";

/**
 * The bill being paid: its lines, what they come to with the VAT inside, and
 * the screen's one main action. An order from the floor only reads; a sale
 * built here changes its lines. On a phone it takes the list's place, with
 * the way back above it.
 */
export function BillPanel({
  title,
  subtitle,
  lines,
  pending = 0,
  closed,
  headingRef,
  onQuantity,
  onRemove,
  onBack,
  onPay,
}: {
  title: string;
  subtitle?: string | null;
  lines: readonly BillLine[];
  /** How many of an order's items are not served yet. */
  pending?: number;
  /** The day is closed: nothing is charged. */
  closed: boolean;
  headingRef: Ref<HTMLHeadingElement>;
  onQuantity?: (id: string, quantity: number) => void;
  onRemove?: (id: string) => void;
  onBack: () => void;
  onPay: () => void;
}) {
  const { t } = useRegisterWords();
  const rows = useBillRows();
  const total = billAgorot(lines);
  return (
    <section
      aria-label={title}
      className="flex min-w-0 flex-col gap-3 md:sticky md:top-6"
    >
      <Button
        variant="ghost"
        className="-ms-3 self-start md:hidden"
        onClick={onBack}
      >
        <ArrowRight aria-hidden="true" className="ltr:-scale-x-100" />
        {t("bill.back")}
      </Button>
      <Card padding="lg" className="flex flex-col gap-3">
        <div className="flex flex-col">
          <h2
            ref={headingRef}
            tabIndex={-1}
            data-focus-landing=""
            className="font-bold text-xl outline-none"
          >
            {title}
          </h2>
          {subtitle ? <CardText>{subtitle}</CardText> : null}
        </div>
        {lines.length === 0 ? (
          <CardText className="py-4">{t("bill.empty")}</CardText>
        ) : (
          <>
            <BillList
              label={t("bill.lines")}
              quantityLabel={t("bill.quantity")}
              rows={rows(lines, Boolean(onQuantity))}
              onQuantity={onQuantity}
              onRemove={onRemove}
            />
            <BillTotal
              label={t("bill.total", { count: billCount(lines) })}
              total={<Money agorot={total} />}
              rows={[
                {
                  key: "vat",
                  label: t("bill.vat", { percent: VAT_PERCENT }),
                  value: <Money agorot={vatInside(total, VAT_PERCENT)} />,
                },
              ]}
            />
            {pending > 0 ? (
              <p className="rounded-control bg-warning-soft px-3 py-2 text-base">
                {t("bill.pending", { count: pending })}
              </p>
            ) : null}
            {closed ? <CardText>{t("bill.closed")}</CardText> : null}
            <Button size="lg" disabled={closed} onClick={onPay}>
              <Wallet aria-hidden="true" />
              {t("bill.pay")}
            </Button>
          </>
        )}
      </Card>
    </section>
  );
}
