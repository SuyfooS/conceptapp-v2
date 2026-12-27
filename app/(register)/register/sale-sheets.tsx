"use client";

import { parseShekels } from "@domain/money";
import {
  type BillLine,
  DISCOUNTS,
  NAME_RULES,
  type NameRule,
  toPayAgorot,
} from "@domain/register";
import { Button } from "@ui/button";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { Sheet } from "@ui/sheet";
import { Stepper } from "@ui/stepper";
import { ltrInputClass, TextField } from "@ui/text-field";
import { useId, useState } from "react";
import { newId } from "../../(app)/orders/new-id";
import { BillLines, BillSum } from "./bill-parts";
import { Loading, ltr, useRegisterWords } from "./parts";
import { MOST_PEOPLE } from "./pay-sheets";
import { type OpenBill, useRegisterFacts } from "./register-facts";

/** The dearest a free item may be: a slip of the finger stays small. */
const MOST_AGOROT = 1_000_000;

/** As the database keeps them (`saleInput` in @domain/register-records). */
const CUSTOMER_MOST = 40;
const ITEM_MOST = 60;
const NOTE_MOST = 120;

/** What is known about an order beside what is on it. */
export type Details = {
  customer: string | null;
  guests: number;
  note: string;
};

/** Who the order is for, how many they are and a word about it; all optional. */
export function DetailsSheet({
  details,
  asksGuests,
  needsName = false,
  onSave,
  onClose,
}: {
  details: Details;
  /** They sit down here, so how many they are matters. */
  asksGuests: boolean;
  /** The business asks for a name, so one isn't taken off. */
  needsName?: boolean;
  onSave: (details: Details) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [name, setName] = useState(details.customer ?? "");
  const [guests, setGuests] = useState(String(details.guests));
  const [note, setNote] = useState(details.note);
  const count = Number(guests);
  const fits = Number.isInteger(count) && count >= 1 && count <= MOST_PEOPLE;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("customer.title")}
      closeLabel={t("close")}
      footer={
        <Button
          size="lg"
          disabled={!fits || (needsName && name.trim() === "")}
          onClick={() =>
            onSave({
              customer: name.trim() || null,
              guests: count,
              note: note.trim(),
            })
          }
        >
          {t("customer.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-2 pb-2">
        <TextField
          label={t("customer.name")}
          hint={t("customer.hint")}
          autoComplete="off"
          maxLength={CUSTOMER_MOST}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        {asksGuests ? (
          <div className="flex items-center justify-between gap-3">
            <p className="font-medium">{t("customer.guests")}</p>
            <Stepper
              value={guests}
              onValueChange={setGuests}
              min={1}
              max={MOST_PEOPLE}
              label={t("customer.guests")}
              decreaseLabel={t("split.fewer")}
              increaseLabel={t("split.more")}
            />
          </div>
        ) : null}
        <TextField
          label={t("customer.note")}
          autoComplete="off"
          maxLength={NOTE_MOST}
          value={note}
          onChange={(event) => setNote(event.target.value)}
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
          maxLength={ITEM_MOST}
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

/**
 * The customer's name, asked as a bill ends: one field, ready to type in, and
 * Enter goes on.
 */
export function NameSheet({
  goOn,
  skips,
  onName,
  returnFocus,
  onClose,
}: {
  /** The words of its press: to payment, or saving the order. */
  goOn: string;
  /** The business lets a sale go on without one. */
  skips: boolean;
  onName: (name: string | null) => void;
  /** Where the focus goes on closing, when what opened it is gone. */
  returnFocus?: () => HTMLElement | null;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const form = useId();
  const [name, setName] = useState("");
  const said = name.trim();
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("name.title")}
      returnFocus={returnFocus}
      closeLabel={t("close")}
      footer={
        <>
          <Button size="lg" type="submit" form={form} disabled={said === ""}>
            {goOn}
          </Button>
          {skips ? (
            <Button variant="ghost" onClick={() => onName(null)}>
              {t("name.skip")}
            </Button>
          ) : null}
        </>
      }
    >
      <form
        id={form}
        className="px-2 pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (said !== "") onName(said);
        }}
      >
        <TextField
          label={t("name.label")}
          autoFocus
          autoComplete="off"
          enterKeyHint="go"
          maxLength={CUSTOMER_MOST}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </form>
    </Sheet>
  );
}

/** What each business sets for its register. */
export function SettingsSheet({
  nameRule,
  onSave,
  onClose,
}: {
  nameRule: NameRule;
  onSave: (nameRule: NameRule) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [chosen, setChosen] = useState(nameRule);
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("settings.title")}
      closeLabel={t("close")}
      footer={
        <Button size="lg" onClick={() => onSave(chosen)}>
          {t("settings.save")}
        </Button>
      }
    >
      <div className="px-2 pb-2">
        <ChoiceList
          legend={t("settings.name")}
          groupClassName="bg-elevated shadow-none"
        >
          {NAME_RULES.map((one) => (
            <ChoiceRow
              key={one}
              name="name-rule"
              title={t(`settings.${one}`)}
              hint={t(`settings.${one}Hint`)}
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
  loading = false,
  paidAgorot = 0,
  onPay,
  onEdit,
  onCancel,
  onClose,
}: {
  bill: OpenBill;
  closed: boolean;
  /** What is on it is on its way. */
  loading?: boolean;
  /** Part of it was paid already: its lines stand. */
  paidAgorot?: number;
  onPay: () => void;
  /** Goes back to its bill, to add to it. */
  onEdit?: () => void;
  /** Lets go of it, for whoever may. */
  onCancel?: () => void;
  onClose: () => void;
}) {
  const { t, shekels } = useRegisterWords();
  const { runs } = useRegisterFacts();
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={bill.title}
      subtitle={bill.customer ?? t(`kinds.${bill.kind}`)}
      closeLabel={t("close")}
      readingLabel={t("bill.lines")}
      footer={
        <>
          <Button size="lg" disabled={closed || loading} onClick={onPay}>
            {t("bill.pay")}
          </Button>
          {onEdit ? (
            <Button variant="secondary" disabled={loading} onClick={onEdit}>
              {t("orders.edit")}
            </Button>
          ) : null}
          {onCancel ? (
            <Button variant="ghost" disabled={loading} onClick={onCancel}>
              {t("orders.cancel")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col gap-3 px-2 pb-2">
        {bill.note ? (
          <p className="rounded-control bg-surface-2 px-3 py-2">{bill.note}</p>
        ) : null}
        {loading ? (
          <Loading label={t("opening")} />
        ) : (
          <>
            <BillLines lines={bill.lines} />
            <BillSum
              lines={bill.lines}
              discountPercent={bill.discountPercent}
            />
          </>
        )}
        {paidAgorot > 0 ? (
          <p className="rounded-control bg-accent-soft px-3 py-2 text-base">
            {t.rich("orders.paidPart", {
              sum: shekels(paidAgorot),
              left: shekels(
                toPayAgorot(bill.lines, bill.discountPercent) - paidAgorot,
              ),
              ltr,
            })}
          </p>
        ) : null}
        {closed || bill.pending > 0 ? (
          <p className="rounded-control bg-warning-soft px-3 py-2 text-base">
            {closed
              ? t(runs ? "bill.closed" : "bill.closedAsk")
              : t("bill.pending", { count: bill.pending })}
          </p>
        ) : null}
      </div>
    </Sheet>
  );
}
