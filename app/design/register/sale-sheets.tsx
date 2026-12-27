"use client";

import { parseShekels } from "@domain/money";
import { type BillLine, DISCOUNTS } from "@domain/register";
import { Button } from "@ui/button";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { Sheet } from "@ui/sheet";
import { ltrInputClass, TextField } from "@ui/text-field";
import { useState } from "react";
import { newId } from "../../(app)/orders/new-id";
import { BillLines, BillSum } from "./bill-parts";
import type { OpenBill } from "./data";
import { useRegisterWords } from "./parts";

/** The dearest a free item may be: a slip of the finger stays small. */
const MOST_AGOROT = 1_000_000;

const NAME_MOST = 60;

/** Who the sale is for: a name, or an address. Emptied, it is a guest again. */
export function CustomerSheet({
  customer,
  onSave,
  onClose,
}: {
  customer: string | null;
  onSave: (customer: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [name, setName] = useState(customer ?? "");
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("customer.title")}
      closeLabel={t("close")}
      footer={
        <Button size="lg" onClick={() => onSave(name.trim() || null)}>
          {t("customer.save")}
        </Button>
      }
    >
      <div className="px-2 pb-2">
        <TextField
          label={t("customer.name")}
          hint={t("customer.hint")}
          autoComplete="off"
          maxLength={NAME_MOST}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
    </Sheet>
  );
}

/** Something the menu doesn't have, by its name and price. */
export function FreeItemSheet({
  onAdd,
  onClose,
}: {
  onAdd: (line: BillLine) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [name, setName] = useState("");
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);
  const price = parseShekels(typed, MOST_AGOROT);
  const bad = price === null || price === 0;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("free.title")}
      closeLabel={t("close")}
      footer={
        <Button
          size="lg"
          onClick={() => {
            if (bad || name.trim() === "") {
              setAsked(true);
              return;
            }
            onAdd({
              id: newId(),
              name: name.trim(),
              choices: [],
              unitAgorot: price,
              quantity: 1,
            });
          }}
        >
          {t("free.add")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-2 pb-2">
        <TextField
          label={t("free.name")}
          autoComplete="off"
          maxLength={NAME_MOST}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={asked && name.trim() === "" ? t("free.nameFirst") : undefined}
        />
        <TextField
          label={t("free.price")}
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          className={ltrInputClass}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          error={asked && bad ? t("free.priceFirst") : undefined}
        />
      </div>
    </Sheet>
  );
}

/** A discount on the whole bill, or none. */
export function DiscountSheet({
  percent,
  onSave,
  onClose,
}: {
  percent: number;
  onSave: (percent: number) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [chosen, setChosen] = useState(percent);
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("discount.title")}
      closeLabel={t("close")}
      footer={
        <Button size="lg" onClick={() => onSave(chosen)}>
          {t("discount.save")}
        </Button>
      }
    >
      <div className="px-2 pb-2">
        <ChoiceList
          legend={t("discount.how")}
          groupClassName="bg-elevated shadow-none"
        >
          {[0, ...DISCOUNTS].map((one) => (
            <ChoiceRow
              key={one}
              name="discount"
              title={
                one === 0
                  ? t("discount.none")
                  : t("discount.percent", { percent: one })
              }
              checked={chosen === one}
              onChange={() => setChosen(one)}
            />
          ))}
        </ChoiceList>
      </div>
    </Sheet>
  );
}

/** An order waiting to be paid: what is on it, and the way to its payment. */
export function OrderSheet({
  bill,
  closed,
  onPay,
  onClose,
}: {
  bill: OpenBill;
  closed: boolean;
  onPay: () => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={bill.title}
      subtitle={bill.customer ?? t(`kinds.${bill.kind}`)}
      closeLabel={t("close")}
      readingLabel={t("bill.lines")}
      footer={
        <Button size="lg" disabled={closed} onClick={onPay}>
          {t("bill.pay")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 px-2 pb-2">
        <BillLines lines={bill.lines} />
        <BillSum lines={bill.lines} discountPercent={bill.discountPercent} />
        {closed || bill.pending > 0 ? (
          <p className="rounded-control bg-warning-soft px-3 py-2 text-base">
            {closed
              ? t("bill.closed")
              : t("bill.pending", { count: bill.pending })}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
