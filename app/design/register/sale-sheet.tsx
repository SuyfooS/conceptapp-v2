"use client";

import {
  paidBy,
  REFUND_REASONS,
  type RefundReason,
  type Sale,
} from "@domain/register";
import { Button } from "@ui/button";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { Sheet } from "@ui/sheet";
import { useState } from "react";
import { ltr, useRegisterWords } from "./parts";
import { SampleReceipt } from "./receipt";

/**
 * A sale of the day: its receipt, and its refund, which asks why first and
 * is a manager's to approve. The sale stays, marked; nothing is deleted.
 */
export function SaleSheet({
  sale,
  closed,
  refunding: opensRefunding = false,
  onRefund,
  onClose,
}: {
  sale: Sale;
  closed: boolean;
  refunding?: boolean;
  onRefund: (reason: RefundReason) => void;
  onClose: () => void;
}) {
  const { t, shekels } = useRegisterWords();
  const [refunding, setRefunding] = useState(opensRefunding);
  const [reason, setReason] = useState<RefundReason | null>(null);
  const [asked, setAsked] = useState(false);
  const asks = refunding && !sale.refund;
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={asks ? t("refund.title") : t("pay.receiptTitle")}
      subtitle={sale.title}
      closeLabel={t("close")}
      readingLabel={asks ? undefined : t("pay.receiptTitle")}
      footer={
        sale.refund || closed ? null : asks ? (
          <Button
            size="lg"
            variant="danger"
            onClick={() => {
              if (reason) onRefund(reason);
              else setAsked(true);
            }}
          >
            <span>
              {t.rich("refund.approve", {
                sum: shekels(sale.totalAgorot),
                ltr,
              })}
            </span>
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => setRefunding(true)}>
            {t("refund.start")}
          </Button>
        )
      }
    >
      {asks ? (
        <div className="flex flex-col gap-3 px-2 pb-2">
          <ChoiceList
            legend={t("refund.why")}
            groupClassName="bg-elevated shadow-none"
            error={asked && !reason ? t("refund.whyFirst") : undefined}
          >
            {REFUND_REASONS.map((one) => (
              <ChoiceRow
                key={one}
                name="refund-reason"
                title={t(`refund.reasons.${one}`)}
                checked={reason === one}
                onChange={() => setReason(one)}
              />
            ))}
          </ChoiceList>
          <p className="px-1 text-base text-ink-2">
            {t(`refund.note.${paidBy(sale)}`)}
          </p>
        </div>
      ) : (
        <SampleReceipt sale={sale} />
      )}
    </Sheet>
  );
}
