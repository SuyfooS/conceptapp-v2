"use client";

import { Trash2 } from "lucide-react";
import { type ReactNode, useState } from "react";
import { cn } from "./cn";
import { IconButton } from "./icon-button";
import { Stepper } from "./stepper";

export type BillRow = {
  key: string;
  name: string;
  /** The options chosen, under the name ("גדול · גבינה"). */
  choices?: readonly string[];
  quantity: number;
  /** The price for one, in an LTR span; shown when there is more than one. */
  each: ReactNode;
  /** What the line comes to, in an LTR span. */
  total: ReactNode;
  /** On the house, in these words, in place of a price. */
  free?: string | null;
  /** The names of its controls, each with the item, on a bill still built. */
  labels?: { quantity: string; less: string; more: string; remove: string };
};

export type BillListProps = {
  /** Names the list ("הפריטים בחשבון"). */
  label: string;
  rows: readonly BillRow[];
  /** Said before how many, to screen readers ("כמות"). */
  quantityLabel: string;
  /** How many of a line, on a bill still built. */
  onQuantity?: (key: string, quantity: number) => void;
  /** Takes a line off; the screen offers its undo. */
  onRemove?: (key: string) => void;
};

/** The most of one line a bill takes. */
const MOST = 99;

/**
 * How many of a line. The field may stand empty while a number is typed: the
 * bill keeps its last count until there is one, and shows it again on leaving.
 */
function Quantity({
  value,
  labels,
  onChange,
}: {
  value: number;
  labels: NonNullable<BillRow["labels"]>;
  onChange: (quantity: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const take = (text: string) => {
    const next = Number(text);
    if (Number.isInteger(next) && next >= 1 && next <= MOST) onChange(next);
  };
  return (
    <Stepper
      value={typed ?? String(value)}
      onValueChange={(text) => {
        setTyped(text);
        take(text);
      }}
      onStep={(text) => {
        setTyped(null);
        take(text);
      }}
      onBlur={() => setTyped(null)}
      min={1}
      max={MOST}
      label={labels.quantity}
      decreaseLabel={labels.less}
      increaseLabel={labels.more}
    />
  );
}

/**
 * A bill's lines at the register: how many, what, and what each comes to.
 * With `onQuantity` and `onRemove` it is a bill still built, each line with
 * its count and its way off; without them it only reads, as an order from
 * the floor and a receipt do. No card of its own: it goes inside one.
 */
export function BillList({
  label,
  rows,
  quantityLabel,
  onQuantity,
  onRemove,
}: BillListProps) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {rows.map((row) => {
        const edits = row.labels && onQuantity && onRemove ? row.labels : null;
        return (
          <li
            key={row.key}
            className="relative flex flex-col gap-1 py-2.5 transition-[opacity,translate] duration-150 ease-calm starting:-translate-y-1.5 starting:opacity-0 not-first:before:absolute not-first:before:inset-x-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-['']"
          >
            <div className="flex items-start gap-3">
              {edits ? null : (
                <span className="min-w-6 shrink-0 font-bold text-ink-2 tabular-nums">
                  <span className="sr-only">{quantityLabel} </span>
                  {row.quantity}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{row.name}</span>
                {row.choices && row.choices.length > 0 ? (
                  <span className="text-ink-2 text-sm">
                    {row.choices.join(" · ")}
                  </span>
                ) : null}
                {row.quantity > 1 && !row.free ? (
                  <span className="text-ink-2 text-sm">{row.each}</span>
                ) : null}
              </span>
              <span
                className={cn(
                  "shrink-0",
                  row.free ? "font-medium text-ink-2" : "font-semibold",
                )}
              >
                {row.free ?? row.total}
              </span>
            </div>
            {edits ? (
              <div className="flex items-center justify-between gap-2">
                <Quantity
                  value={row.quantity}
                  labels={edits}
                  onChange={(quantity) => onQuantity?.(row.key, quantity)}
                />
                <IconButton
                  label={edits.remove}
                  icon={<Trash2 />}
                  className="-me-3"
                  onClick={() => onRemove?.(row.key)}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export type BillTotalProps = {
  /** "לתשלום", "שולם". */
  label: string;
  total: ReactNode;
  /** Under it, quieter: the VAT inside, how it was paid. */
  rows?: readonly { key: string; label: ReactNode; value: ReactNode }[];
};

/** What a bill comes to, large, with what is inside it under it. */
export function BillTotal({ label, total, rows = [] }: BillTotalProps) {
  return (
    <dl className="flex flex-col gap-1 border-line border-t pt-3">
      <div className="flex items-baseline justify-between gap-3">
        <dt className="font-semibold">{label}</dt>
        <dd className="whitespace-nowrap font-bold text-xl">{total}</dd>
      </div>
      {rows.map((row) => (
        <div
          key={row.key}
          className="flex items-baseline justify-between gap-3 text-base text-ink-2"
        >
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
