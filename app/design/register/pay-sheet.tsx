"use client";

import { parseShekels } from "@domain/money";
import { typedAgorot } from "@domain/order-taking";
import {
  changeAgorot,
  likelyCash,
  MAX_CASH_AGOROT,
  type PaymentMethod,
  type Sale,
} from "@domain/register";
import { Button } from "@ui/button";
import { Segmented } from "@ui/segmented";
import { Sheet } from "@ui/sheet";
import { Spinner } from "@ui/spinner";
import { ltrInputClass, TextField } from "@ui/text-field";
import { Check, CreditCard, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ltr, Money, useRegisterWords } from "./parts";
import { SampleReceipt } from "./receipt";

/** How long the stand-in terminal takes to say yes. */
const TERMINAL_MS = 2500;

/** Where a payment is: choosing, on the terminal, or refused by it. */
export type PayStep = "choose" | "terminal" | "declined";

/**
 * One payment, from how to its receipt, in one sheet. Cash asks what was
 * handed and says the change; a card goes to a stand-in terminal, which says
 * yes by itself or is told to refuse. While the terminal has it the sheet
 * stays, so nobody charges again beside it.
 */
export function PaySheet({
  open,
  title,
  totalAgorot,
  sale,
  opensOn = "choose",
  onPaid,
  onClose,
}: {
  open: boolean;
  title: string;
  totalAgorot: number;
  /** The payment once written: the sheet then shows its receipt. */
  sale: Sale | null;
  opensOn?: PayStep;
  onPaid: (method: PaymentMethod, receivedAgorot?: number) => void;
  onClose: () => void;
}) {
  const { t, shekels } = useRegisterWords();
  const [step, setStep] = useState<PayStep>(opensOn);
  const [method, setMethod] = useState<PaymentMethod>(
    opensOn === "declined" ? "card" : "cash",
  );
  const [typed, setTyped] = useState("");
  const [asked, setAsked] = useState(false);
  const received = typed.trim()
    ? parseShekels(typed, MAX_CASH_AGOROT)
    : totalAgorot;
  const change = received === null ? null : changeAgorot(totalAgorot, received);
  const landing = useRef<HTMLParagraphElement>(null);

  const paid = useRef(onPaid);
  useEffect(() => {
    paid.current = onPaid;
  });
  const waiting = open && step === "terminal" && !sale;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => paid.current("card"), TERMINAL_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  // Each step's own words take the focus: what was pressed went with the last.
  const at = sale ? "paid" : step;
  const shown = useRef(at);
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    landing.current?.focus({ preventScroll: true });
  }, [at]);

  const said = (icon: ReactNode, words: ReactNode, more?: ReactNode) => (
    <div className="flex flex-col items-center gap-3 px-4 py-6 text-center">
      {icon}
      <p
        ref={landing}
        tabIndex={-1}
        data-focus-landing=""
        className="text-balance font-bold text-xl outline-none"
      >
        {words}
      </p>
      {more ? <p className="text-ink-2">{more}</p> : null}
    </div>
  );

  let body: ReactNode;
  let footer: ReactNode;
  if (sale) {
    const back = changeAgorot(sale.totalAgorot, sale.receivedAgorot) ?? 0;
    body = (
      <>
        {said(
          <span
            aria-hidden="true"
            className="grid size-16 place-items-center rounded-full bg-success-soft text-success [&_svg]:size-8"
          >
            <Check />
          </span>,
          back > 0
            ? t.rich("pay.giveBack", { sum: shekels(back), ltr })
            : t("pay.done"),
          t.rich(`pay.took.${sale.method}`, {
            sum: shekels(sale.totalAgorot),
            ltr,
          }),
        )}
        <SampleReceipt sale={sale} />
      </>
    );
    footer = (
      <Button size="lg" onClick={onClose}>
        {t("pay.finish")}
      </Button>
    );
  } else if (step === "terminal") {
    body = said(
      <Spinner className="size-12 text-accent" />,
      t("pay.waiting"),
      t("pay.waitingHint"),
    );
    footer = (
      <>
        <Button variant="secondary" onClick={() => setStep("declined")}>
          {t("pay.refuse")}
        </Button>
        <Button variant="ghost" onClick={() => setStep("choose")}>
          {t("pay.stop")}
        </Button>
      </>
    );
  } else if (step === "declined") {
    body = said(
      <span
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-full bg-danger-soft text-danger [&_svg]:size-8"
      >
        <TriangleAlert />
      </span>,
      t("pay.declined"),
      t("pay.declinedHint"),
    );
    footer = (
      <>
        <Button size="lg" onClick={() => setStep("terminal")}>
          {t("pay.again")}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setMethod("cash");
            setStep("choose");
          }}
        >
          {t("pay.other")}
        </Button>
      </>
    );
  } else {
    const short = asked && change === null;
    body = (
      <div className="flex flex-col gap-4 px-2 pb-2">
        <p
          ref={landing}
          tabIndex={-1}
          data-focus-landing=""
          className="text-center font-bold text-2xl outline-none"
        >
          <span className="sr-only">{t("pay.toPay")} </span>
          <Money agorot={totalAgorot} />
        </p>
        <Segmented
          label={t("pay.how")}
          value={method}
          onChange={setMethod}
          options={[
            { value: "cash", label: t("methods.cash") },
            { value: "card", label: t("methods.card") },
          ]}
        />
        {method === "cash" ? (
          <>
            <TextField
              label={t("pay.received")}
              dir="ltr"
              inputMode="decimal"
              autoComplete="off"
              className={ltrInputClass}
              placeholder={typedAgorot(totalAgorot)}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              hint={t("pay.receivedHint")}
              error={
                short
                  ? received === null
                    ? t("pay.unreadable")
                    : t("pay.short")
                  : undefined
              }
            />
            <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
              <legend className="sr-only">{t("pay.quick")}</legend>
              {likelyCash(totalAgorot).map((sum) => (
                <Button
                  key={sum}
                  variant="secondary"
                  aria-pressed={received === sum}
                  className={
                    received === sum
                      ? "bg-accent-soft hover:bg-accent-soft"
                      : ""
                  }
                  onClick={() => setTyped(typedAgorot(sum))}
                >
                  <Money agorot={sum} />
                </Button>
              ))}
            </fieldset>
            <p aria-live="polite" className="font-semibold text-lg">
              {change === null
                ? t("pay.noChangeYet")
                : change === 0
                  ? t("pay.exact")
                  : t.rich("pay.change", { sum: shekels(change), ltr })}
            </p>
          </>
        ) : (
          <p className="text-ink-2">{t("pay.cardHint")}</p>
        )}
      </div>
    );
    footer =
      method === "cash" ? (
        <Button
          size="lg"
          onClick={() => {
            if (change === null || received === null) setAsked(true);
            else onPaid("cash", received);
          }}
        >
          <Check aria-hidden="true" />
          {t("pay.takeCash")}
        </Button>
      ) : (
        <Button size="lg" onClick={() => setStep("terminal")}>
          <CreditCard aria-hidden="true" />
          {t("pay.toTerminal")}
        </Button>
      );
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !waiting) onClose();
      }}
      title={sale ? t("pay.receiptTitle") : t("pay.title")}
      subtitle={title}
      closeLabel={t("close")}
      footer={footer}
    >
      {body}
    </Sheet>
  );
}
