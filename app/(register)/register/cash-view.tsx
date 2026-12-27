"use client";

import {
  COINS,
  cashAgorot,
  changeAgorot,
  MAX_CASH_AGOROT,
  NOTES,
} from "@domain/register";
import { Button } from "@ui/button";
import { LiquidGlass } from "@ui/liquid";
import { CashPiece } from "@ui/register";
import { Check, Equal, Keyboard, RotateCcw } from "lucide-react";
import { type Ref, useState } from "react";
import { ltr, Money, useRegisterWords } from "./parts";
import { SumSheet } from "./pay-sheets";

const PIECES = [...COINS, ...NOTES];

/**
 * Cash, counted as it is handed over: a press on each coin and note adds it,
 * and the change shows by itself. The exact sum is one press, and a sum can
 * be typed instead.
 */
export function CashView({
  amountAgorot,
  busy,
  landing,
  onTake,
}: {
  amountAgorot: number;
  /** It is being recorded. */
  busy: boolean;
  landing: Ref<HTMLHeadingElement>;
  onTake: (receivedAgorot: number) => void;
}) {
  const { t, shekels } = useRegisterWords();
  const [counts, setCounts] = useState<Record<number, number>>({});
  /** A sum typed, in place of what was counted. */
  const [typed, setTyped] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const received = typed ?? cashAgorot(counts);
  const change = changeAgorot(amountAgorot, received);
  const count = (piece: number, to: number) => {
    setTyped(null);
    setCounts({ ...(typed === null ? counts : {}), [piece]: to });
  };
  const figure = (label: string, agorot: number) => (
    <div className="flex flex-col">
      <dt className="text-base">{label}</dt>
      <dd className="font-bold text-2xl">
        <Money agorot={agorot} />
      </dd>
    </div>
  );
  return (
    <div className="register-in flex flex-1 flex-col gap-4">
      <h2 ref={landing} tabIndex={-1} data-focus-landing="" className="sr-only">
        {t("cash.title")}
      </h2>
      <div className="liquid-tint rounded-sheet px-6 py-5">
        <dl aria-live="polite" className="grid grid-cols-3 gap-4">
          {figure(t("cash.toPay"), amountAgorot)}
          {figure(t("cash.received"), received)}
          {change === null
            ? figure(t("cash.missing"), amountAgorot - received)
            : figure(t("cash.change"), change)}
        </dl>
      </div>
      <ul
        aria-label={t("cash.pieces")}
        className="grid grid-cols-4 gap-3 lg:grid-cols-5 xl:gap-4"
      >
        {PIECES.map((piece) => {
          const sum = shekels(piece);
          const note = piece >= 2_000;
          const name = t(note ? "cash.note" : "cash.coin", { sum });
          const now = counts[piece] ?? 0;
          return (
            <li key={piece} className="flex">
              <CashPiece
                agorot={piece}
                addLabel={t("cash.add", { name })}
                lessLabel={t("cash.less", { name })}
                moreLabel={t("cash.more", { name })}
                countLabel={t("cash.count", { name })}
                count={typed === null ? now : 0}
                onCount={(to) => count(piece, to)}
              />
            </li>
          );
        })}
      </ul>
      <LiquidGlass className="sticky bottom-5 z-10 mt-auto flex flex-wrap items-center gap-2 rounded-[2.25rem] p-2">
        <Button
          size="lg"
          variant="secondary"
          disabled={busy}
          onClick={() => onTake(amountAgorot)}
        >
          <Equal aria-hidden="true" />
          {t("cash.exact")}
        </Button>
        <Button size="lg" variant="secondary" onClick={() => setTyping(true)}>
          <Keyboard aria-hidden="true" />
          {t("cash.type")}
        </Button>
        <Button
          size="lg"
          variant="ghost"
          disabled={received === 0}
          onClick={() => {
            setTyped(null);
            setCounts({});
          }}
        >
          <RotateCcw aria-hidden="true" />
          {t("cash.again")}
        </Button>
        <Button
          size="lg"
          className="ms-auto min-w-64"
          disabled={change === null}
          loading={busy}
          onClick={() => onTake(received)}
        >
          {busy ? null : <Check aria-hidden="true" />}
          {change !== null && change > 0 ? (
            <span>
              {t.rich("cash.takeWithChange", { sum: shekels(change), ltr })}
            </span>
          ) : (
            t("cash.take")
          )}
        </Button>
      </LiquidGlass>
      {typing ? (
        <SumSheet
          title={t("cash.type")}
          label={t("cash.received")}
          most={MAX_CASH_AGOROT}
          tooMuch={t("sum.unreadable")}
          onSave={(agorot) => {
            setTyped(agorot);
            setTyping(false);
          }}
          onClose={() => setTyping(false)}
        />
      ) : null}
    </div>
  );
}
