"use client";

import {
  billAgorot,
  changeAgorot,
  type Sale,
  vatInside,
} from "@domain/register";
import { Badge } from "@ui/badge";
import { BillList, BillTotal } from "@ui/bill";
import { Card } from "@ui/card";
import { VAT_PERCENT } from "./data";
import { ltr, Money, useBillRows, useRegisterWords } from "./parts";

/**
 * A sample of the receipt, marked as one: the real document, with its number
 * from the tax authority's rules, comes from a licensed provider.
 */
export function SampleReceipt({ sale }: { sale: Sale }) {
  const { t, time } = useRegisterWords();
  const rows = useBillRows();
  const change = changeAgorot(sale.totalAgorot, sale.receivedAgorot) ?? 0;
  return (
    <Card padding="lg" className="flex flex-col gap-3 bg-elevated shadow-none">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col">
          <h3 className="font-semibold">
            {t("receipt.title", { number: sale.number })}
          </h3>
          <p className="text-ink-2 text-sm">
            {t.rich("receipt.when", {
              title: sale.title,
              time: time(sale.at),
              ltr,
            })}
          </p>
        </div>
        {sale.refund ? (
          <Badge tone="danger">{t("receipt.refunded")}</Badge>
        ) : (
          <Badge>{t("receipt.sample")}</Badge>
        )}
      </div>
      <BillList
        label={t("bill.lines")}
        quantityLabel={t("bill.quantity")}
        rows={rows(sale.lines)}
      />
      <BillTotal
        label={t(`receipt.paid.${sale.method}`)}
        total={<Money agorot={sale.totalAgorot} />}
        rows={[
          ...(sale.discountPercent > 0
            ? [
                {
                  key: "discount",
                  label: t("bill.discount", { percent: sale.discountPercent }),
                  value: (
                    <Money agorot={sale.totalAgorot - billAgorot(sale.lines)} />
                  ),
                },
              ]
            : []),
          {
            key: "vat",
            label: t("bill.vat", { percent: VAT_PERCENT }),
            value: <Money agorot={vatInside(sale.totalAgorot, VAT_PERCENT)} />,
          },
          ...(change > 0
            ? [
                {
                  key: "received",
                  label: t("receipt.received"),
                  value: <Money agorot={sale.receivedAgorot} />,
                },
                {
                  key: "change",
                  label: t("receipt.change"),
                  value: <Money agorot={change} />,
                },
              ]
            : []),
        ]}
      />
      <p className="text-ink-2 text-sm">{t("receipt.notTax")}</p>
    </Card>
  );
}
