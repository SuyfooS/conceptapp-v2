"use client";

import {
  type BillLine,
  billCount,
  discountAgorot,
  toPayAgorot,
  vatInside,
} from "@domain/register";
import { BillList, BillTotal } from "@ui/bill";
import { VAT_PERCENT } from "./data";
import { Money, useBillRows, useRegisterWords } from "./parts";

/** A bill's lines: a sale still built changes them, an order only reads. */
export function BillLines({
  lines,
  onQuantity,
  onRemove,
}: {
  lines: readonly BillLine[];
  onQuantity?: (id: string, quantity: number) => void;
  onRemove?: (id: string) => void;
}) {
  const { t } = useRegisterWords();
  const rows = useBillRows();
  return (
    <BillList
      label={t("bill.lines")}
      quantityLabel={t("bill.quantity")}
      rows={rows(lines, Boolean(onQuantity))}
      onQuantity={onQuantity}
      onRemove={onRemove}
    />
  );
}

/** What a bill comes to, with its discount and the VAT inside it. */
export function BillSum({
  lines,
  discountPercent,
}: {
  lines: readonly BillLine[];
  discountPercent: number;
}) {
  const { t } = useRegisterWords();
  const total = toPayAgorot(lines, discountPercent);
  return (
    <BillTotal
      label={t("bill.total", { count: billCount(lines) })}
      total={<Money agorot={total} />}
      rows={[
        ...(discountPercent > 0
          ? [
              {
                key: "discount",
                label: t("bill.discount", { percent: discountPercent }),
                value: (
                  <Money agorot={-discountAgorot(lines, discountPercent)} />
                ),
              },
            ]
          : []),
        {
          key: "vat",
          label: t("bill.vat", { percent: VAT_PERCENT }),
          value: <Money agorot={vatInside(total, VAT_PERCENT)} />,
        },
      ]}
    />
  );
}
