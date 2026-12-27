"use client";

import {
  billAgorot,
  givenBack,
  paidBy,
  type Sale,
  vatInside,
} from "@domain/register";
import { Badge } from "@ui/badge";
import { BillList, BillTotal } from "@ui/bill";
import { Card } from "@ui/card";
import { ltr, Money, useBillRows, useRegisterWords } from "./parts";
import { useRegisterFacts } from "./register-facts";

/**
 * A sale's summary, which says it is no receipt: the real document, with its
 * number from the tax authority's rules, comes from a licensed provider.
 */
export function SaleSummary({ sale }: { sale: Sale }) {
  const { t, time } = useRegisterWords();
  const facts = useRegisterFacts();
  const { sample } = facts;
  const vatPercent = sale.vatPercent ?? facts.vatPercent;
  const rows = useBillRows();
  const change = givenBack(sale.payments);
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
        ) : sample ? (
          <Badge>{t("receipt.sample")}</Badge>
        ) : null}
      </div>
      <BillList
        label={t("bill.lines")}
        quantityLabel={t("bill.quantity")}
        rows={rows(sale.lines)}
      />
      <BillTotal
        label={t(`receipt.paid.${paidBy(sale)}`)}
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
          ...(vatPercent > 0
            ? [
                {
                  key: "vat",
                  label: t("bill.vat", { percent: vatPercent }),
                  value: (
                    <Money agorot={vatInside(sale.totalAgorot, vatPercent)} />
                  ),
                },
              ]
            : []),
          ...(paidBy(sale) === "split"
            ? sale.payments.map((one) => ({
                key: one.key,
                label: t(`methods.${one.method}`),
                value: <Money agorot={one.amountAgorot} />,
              }))
            : []),
          ...(change > 0
            ? [
                {
                  key: "change",
                  label: t("receipt.change"),
                  value: <Money agorot={change} />,
                },
              ]
            : []),
        ]}
      />
      <p className="text-ink-2 text-sm">
        {t(sample ? "receipt.notTax" : "receipt.notReceipt")}
      </p>
    </Card>
  );
}
