"use client";

import { parseShekels } from "@domain/money";
import {
  type BillLine,
  itemsAgorot,
  MAX_CASH_AGOROT,
  shareAgorot,
} from "@domain/register";
import { Button } from "@ui/button";
import { Keypad } from "@ui/register";
import { Sheet } from "@ui/sheet";
import { Stepper } from "@ui/stepper";
import { ltrInputClass, TextField } from "@ui/text-field";
import { useState } from "react";
import { ltr, Money, useRegisterWords } from "./parts";

/** The most people one bill is shared between. */
export const MOST_PEOPLE = 30;

/** A sum typed on the page's own keys. */
export function SumSheet({
  title,
  label,
  most,
  tooMuch,
  onSave,
  onClose,
}: {
  title: string;
  label: string;
  most: number;
  /** What it says past `most`. */
  tooMuch: string;
  onSave: (agorot: number) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);
  const sum = parseShekels(typed, MAX_CASH_AGOROT);
  const readable = sum !== null && sum > 0;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      closeLabel={t("close")}
      footer={
        <Button
          size="lg"
          onClick={() => {
            if (readable && sum <= most) onSave(sum);
            else setAsked(true);
          }}
        >
          {t("sum.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-2 pb-2">
        <TextField
          label={label}
          dir="ltr"
          inputMode="none"
          autoComplete="off"
          className={ltrInputClass}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          error={
            !asked
              ? undefined
              : !readable
                ? t("sum.unreadable")
                : sum > most
                  ? tooMuch
                  : undefined
          }
        />
        <Keypad
          label={t("sum.keys")}
          backLabel={t("sum.erase")}
          value={typed}
          onChange={setTyped}
        />
      </div>
    </Sheet>
  );
}

/** How many share what is left, each paying the same. */
export function PeopleSheet({
  leftAgorot,
  people,
  onSave,
  onClose,
}: {
  leftAgorot: number;
  people: number;
  onSave: (people: number) => void;
  onClose: () => void;
}) {
  const { t, shekels } = useRegisterWords();
  const [typed, setTyped] = useState(String(people));
  const count = Number(typed);
  const fits = Number.isInteger(count) && count >= 1 && count <= MOST_PEOPLE;
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("split.byPeople")}
      closeLabel={t("close")}
      footer={
        <Button size="lg" disabled={!fits} onClick={() => onSave(count)}>
          {t("split.save")}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 px-2 pb-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold">{t("split.people")}</p>
          <Stepper
            value={typed}
            onValueChange={setTyped}
            min={1}
            max={MOST_PEOPLE}
            label={t("split.people")}
            decreaseLabel={t("split.fewer")}
            increaseLabel={t("split.more")}
          />
        </div>
        <p
          aria-live="polite"
          className="rounded-card bg-accent-soft px-4 py-3 font-bold text-lg"
        >
          {fits
            ? t.rich("split.each", {
                sum: shekels(shareAgorot(leftAgorot, count)),
                ltr,
              })
            : t("split.peopleFirst")}
        </p>
      </div>
    </Sheet>
  );
}

/** Which of the items one person pays for; what was paid for is not offered. */
export function ItemsSheet({
  lines,
  discountPercent,
  taken,
  onSave,
  onClose,
}: {
  lines: readonly BillLine[];
  discountPercent: number;
  /** How many of each line were paid for already. */
  taken: Readonly<Record<string, number>>;
  onSave: (units: Record<string, number>) => void;
  onClose: () => void;
}) {
  const { t } = useRegisterWords();
  const [units, setUnits] = useState<Record<string, number>>({});
  const sum = itemsAgorot(lines, discountPercent, units);
  return (
    <Sheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("split.byItems")}
      closeLabel={t("close")}
      footer={
        <Button size="lg" disabled={sum === 0} onClick={() => onSave(units)}>
          {t("split.payItems")}
          <Money agorot={sum} />
        </Button>
      }
    >
      <ul className="flex flex-col px-2 pb-2">
        {lines
          .filter((line) => !line.free)
          .map((line) => {
            const left = line.quantity - (taken[line.id] ?? 0);
            return (
              <li
                key={line.id}
                className="relative flex min-h-16 items-center justify-between gap-3 py-2 not-first:before:absolute not-first:before:inset-x-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-['']"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-medium">{line.name}</span>
                  <span className="text-base text-ink-2">
                    {left > 0 ? (
                      <>
                        <Money agorot={line.unitAgorot} />
                        {` · ${t("split.left", { count: left })}`}
                      </>
                    ) : (
                      t("split.paid")
                    )}
                  </span>
                </span>
                {left > 0 ? (
                  <Stepper
                    value={String(units[line.id] ?? 0)}
                    onValueChange={(value) => {
                      const next = Number(value);
                      if (Number.isInteger(next) && next >= 0 && next <= left) {
                        setUnits({ ...units, [line.id]: next });
                      }
                    }}
                    min={0}
                    max={left}
                    label={t("bill.quantityOf", { name: line.name })}
                    decreaseLabel={t("bill.less", { name: line.name })}
                    increaseLabel={t("bill.more", { name: line.name })}
                  />
                ) : null}
              </li>
            );
          })}
      </ul>
    </Sheet>
  );
}
