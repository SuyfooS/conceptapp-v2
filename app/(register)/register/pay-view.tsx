"use client";

import {
  type BillLine,
  discountAgorot,
  givenBack,
  itemsAgorot,
  leftAgorot,
  type Payment,
  type RecordedMethod,
  type Sale,
  shareAgorot,
  toPayAgorot,
  vatInside,
} from "@domain/register";
import { BillTotal } from "@ui/bill";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { IconButton } from "@ui/icon-button";
import { MethodCard, ShareTile } from "@ui/register";
import { Spinner } from "@ui/spinner";
import {
  Check,
  Coins,
  CreditCard,
  Ellipsis,
  Hourglass,
  Keyboard,
  Landmark,
  ListChecks,
  Pencil,
  Smartphone,
  TriangleAlert,
  Undo2,
  Users,
  Utensils,
} from "lucide-react";
import {
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { newId } from "../../(app)/orders/new-id";
import { CashView } from "./cash-view";
import { ltr, Money, useRegisterWords } from "./parts";
import { ItemsSheet, PeopleSheet, SumSheet } from "./pay-sheets";
import { SaleSummary } from "./receipt";
import { useRegisterFacts } from "./register-facts";

/** How long the stand-in terminal takes to say yes. */
const TERMINAL_MS = 1500;

/** Where a payment is: choosing, counting cash, on the terminal, or refused. */
export type PayStep = "choose" | "cash" | "terminal" | "declined";

/** The ways a payment is taken, and leaving it for later. */
export type PayTile =
  | "card"
  | "cash"
  | "typed"
  | "meal"
  | "app"
  | "transfer"
  | "other"
  | "later";

const TILE_ICONS: Record<PayTile, ReactNode> = {
  card: <CreditCard />,
  cash: <Coins />,
  typed: <Keyboard />,
  meal: <Utensils />,
  app: <Smartphone />,
  transfer: <Landmark />,
  other: <Ellipsis />,
  later: <Hourglass />,
};

/** What each tile is written as; a typed card is a card all the same. */
const methodOf = (tile: PayTile): RecordedMethod =>
  tile === "typed" || tile === "later" ? "card" : tile;

/** How much is paid now: a share between people, some items, or a sum. */
type Split =
  | { by: "people"; people: number }
  | { by: "items"; units: Record<string, number> }
  | { by: "sum"; agorot: number };

const WHOLE: Split = { by: "people", people: 1 };
const SHARES = [1, 2, 3, 4] as const;

/**
 * One bill's payment, on a page of its own: how much is paid now, all of it
 * or a share, and by which way. A share taken leaves the rest to pay, by
 * another way or person, until nothing is left and the receipt shows. Cash
 * is counted on its own screen; a card goes to the terminal: the sample's
 * stand-in says yes by itself or is told to refuse, and a real one stands on
 * the counter, so the seller says what it answered, as they say that any
 * other way's money arrived. Nothing is recorded by one press alone.
 */
export function PayView({
  lines,
  discountPercent,
  guests,
  payments,
  sale,
  step,
  tiles,
  busy = false,
  securing = false,
  landing,
  onStep,
  onPaid,
  onCancel,
  onLater,
  onDone,
}: {
  lines: readonly BillLine[];
  discountPercent: number;
  /** How many sat together: what a split between people opens on. */
  guests: number;
  /** Taken so far. */
  payments: readonly Payment[];
  /** Once all of it is paid: the page then shows its receipt. */
  sale: Sale | null;
  step: PayStep;
  /** The ways offered, the main one first. */
  tiles: readonly PayTile[];
  /** A payment is being recorded: nothing else is pressed. */
  busy?: boolean;
  /** Its bill is being saved, before anyone is charged. */
  securing?: boolean;
  /** Each step's own words take the focus. */
  landing: Ref<HTMLHeadingElement>;
  onStep: (step: PayStep) => void;
  /** Answers whether it was recorded; one that wasn't is pressed again. */
  onPaid: (payment: Payment) => boolean | Promise<boolean>;
  /** Left out for whoever may not take a payment back. */
  onCancel?: (key: string) => void;
  onLater: () => void;
  onDone: () => void;
}) {
  const { t, shekels } = useRegisterWords();
  const { vatPercent, sample } = useRegisterFacts();
  const [method, setMethod] = useState<RecordedMethod>("card");
  const [split, setSplit] = useState<Split>(WHOLE);
  const [asking, setAsking] = useState<"sum" | "people" | "items" | null>(null);
  /** The items each payment was for, by its key. */
  const [paidUnits, setPaidUnits] = useState<
    Record<string, Record<string, number>>
  >({});
  const total = toPayAgorot(lines, discountPercent);
  const left = leftAgorot(total, payments);
  const amount =
    split.by === "people"
      ? shareAgorot(left, split.people)
      : Math.min(
          left,
          split.by === "sum"
            ? split.agorot
            : itemsAgorot(lines, discountPercent, split.units),
        );
  const taken = payments.reduce<Record<string, number>>((sums, one) => {
    for (const [id, count] of Object.entries(paidUnits[one.key] ?? {})) {
      sums[id] = (sums[id] ?? 0) + count;
    }
    return sums;
  }, {});

  /** The payment last tried: tried again as it was, it keeps its key. */
  const tried = useRef<Payment | null>(null);
  const take = async (receivedAgorot = amount, by = method) => {
    const last = tried.current;
    const again =
      last?.method === by &&
      last.amountAgorot === amount &&
      last.receivedAgorot === receivedAgorot;
    const key = again ? last.key : newId();
    const payment = { key, method: by, amountAgorot: amount, receivedAgorot };
    tried.current = payment;
    if (!(await onPaid(payment))) return;
    tried.current = null;
    if (split.by === "items") {
      setPaidUnits((units) => ({ ...units, [key]: split.units }));
    }
    // The next one of the same people; anything else goes back to the rest.
    setSplit(
      split.by === "people" && split.people > 1
        ? { by: "people", people: split.people - 1 }
        : WHOLE,
    );
  };
  const taking = useRef(take);
  useEffect(() => {
    taking.current = take;
  });
  const waiting = sample && step === "terminal" && !sale;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => void taking.current(), TERMINAL_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  const more = useId();
  const said = (
    icon: ReactNode,
    tone: string,
    words: ReactNode,
    detail: ReactNode,
    presses: ReactNode,
  ) => (
    <Card
      key={sale ? "paid" : step}
      padding="lg"
      className="register-in liquid-pane mx-auto rounded-sheet flex w-full max-w-2xl flex-1 flex-col items-center justify-center gap-4 text-center"
    >
      <span
        aria-hidden="true"
        className={`grid size-24 place-items-center rounded-full [&_svg]:size-12 ${tone}`}
      >
        {icon}
      </span>
      <h2
        ref={landing}
        tabIndex={-1}
        data-focus-landing=""
        aria-describedby={more}
        className="text-balance font-bold text-2xl outline-none"
      >
        {words}
      </h2>
      <p id={more} className="text-ink-2">
        {detail}
      </p>
      <div className="flex w-full max-w-md flex-col gap-3 pt-4">{presses}</div>
    </Card>
  );

  if (sale) {
    const back = givenBack(sale.payments);
    return (
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)_20rem] items-start *:max-w-none gap-5 xl:grid-cols-[minmax(0,1fr)_26rem]">
        {said(
          <Check />,
          "bg-success-soft text-success",
          back > 0
            ? t.rich("pay.giveBack", { sum: shekels(back), ltr })
            : t("pay.done"),
          t.rich("pay.took", { sum: shekels(sale.totalAgorot), ltr }),
          <Button size="lg" onClick={onDone}>
            {t("pay.finish")}
          </Button>,
        )}
        <section aria-label={t("pay.receiptTitle")}>
          <SaleSummary sale={sale} />
        </section>
      </div>
    );
  }
  if (step === "terminal" && !sample) {
    const onTerminal = method === "card" || method === "meal";
    return said(
      TILE_ICONS[method],
      "bg-accent-soft text-accent",
      <Money agorot={amount} />,
      <>
        <span className="block font-semibold text-ink">
          {t(
            securing
              ? "terminal.first"
              : onTerminal
                ? "terminal.title"
                : "terminal.arrives",
          )}
        </span>
        {securing
          ? null
          : t(onTerminal ? "terminal.body" : "terminal.arrivesBody")}
      </>,
      <>
        <Button size="lg" loading={busy} onClick={() => void take()}>
          {t(
            busy
              ? "saving"
              : onTerminal
                ? "terminal.approved"
                : "terminal.arrived",
          )}
        </Button>
        <Button
          size="lg"
          variant="secondary"
          disabled={busy}
          onClick={() => onStep(onTerminal ? "declined" : "choose")}
        >
          {t(onTerminal ? "terminal.refused" : "pay.other")}
        </Button>
      </>,
    );
  }
  if (step === "terminal") {
    return said(
      <Spinner className="size-12" />,
      "bg-accent-soft text-accent",
      <Money agorot={amount} />,
      <>
        <span className="block font-semibold text-ink">{t("pay.waiting")}</span>
        {t("pay.waitingHint")}
      </>,
      <>
        <Button size="lg" variant="secondary" onClick={() => onStep("choose")}>
          {t("pay.stop")}
        </Button>
        <Button variant="ghost" onClick={() => onStep("declined")}>
          {t("pay.refuse")}
        </Button>
      </>,
    );
  }
  if (step === "declined") {
    return said(
      <TriangleAlert />,
      "bg-danger-soft text-danger",
      t("pay.declined"),
      t("pay.declinedHint"),
      <>
        <Button size="lg" onClick={() => onStep("terminal")}>
          {t("pay.again")}
        </Button>
        <Button size="lg" variant="secondary" onClick={() => onStep("choose")}>
          {t("pay.other")}
        </Button>
      </>,
    );
  }
  if (step === "cash") {
    return (
      <CashView
        amountAgorot={amount}
        busy={busy}
        landing={landing}
        onTake={(received) => void take(received, "cash")}
      />
    );
  }

  const started = payments.length > 0;
  return (
    <div
      key="choose"
      className="register-in grid flex-1 grid-cols-[20rem_minmax(0,1fr)] items-stretch gap-5 lg:grid-cols-[24rem_minmax(0,1fr)] xl:grid-cols-[28rem_minmax(0,1fr)] xl:gap-6"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div className="liquid-tint rounded-sheet p-5 xl:p-6">
          <h2
            ref={landing}
            tabIndex={-1}
            data-focus-landing=""
            className="outline-none"
          >
            {t(
              amount < left ? "pay.nowPart" : started ? "pay.rest" : "pay.now",
            )}
          </h2>
          <div className="flex items-center justify-between gap-3">
            <p
              aria-live="polite"
              className="font-bold text-[44px] leading-[52px]"
            >
              <Money agorot={amount} />
            </p>
            <IconButton
              label={t("sum.change")}
              icon={<Pencil />}
              className="bg-surface text-accent hover:bg-surface-2"
              onClick={() => setAsking("sum")}
            />
          </div>
        </div>
        <Card
          padding="lg"
          className="liquid-pane flex flex-col gap-3 rounded-sheet"
        >
          <h2 className="font-bold text-lg">{t("split.title")}</h2>
          <fieldset className="m-0 grid grid-cols-4 gap-2 border-0 p-0">
            <legend className="sr-only">{t("split.title")}</legend>
            {SHARES.map((people) => (
              <ShareTile
                key={people}
                label={t(`split.shares.${people}`)}
                sum={<Money agorot={shareAgorot(left, people)} />}
                pressed={split.by === "people" && split.people === people}
                onClick={() => setSplit({ by: "people", people })}
              />
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              className="px-2"
              onClick={() => setAsking("items")}
            >
              <ListChecks aria-hidden="true" />
              {t("split.byItems")}
            </Button>
            <Button
              variant="secondary"
              className="px-2"
              onClick={() => setAsking("people")}
            >
              <Users aria-hidden="true" />
              {t("split.byPeople")}
            </Button>
          </div>
          <BillTotal
            label={t("pay.total")}
            total={<Money agorot={total} />}
            rows={[
              ...(discountPercent > 0
                ? [
                    {
                      key: "discount",
                      label: t("bill.discount", { percent: discountPercent }),
                      value: (
                        <Money
                          agorot={-discountAgorot(lines, discountPercent)}
                        />
                      ),
                    },
                  ]
                : []),
              ...(vatPercent > 0
                ? [
                    {
                      key: "before",
                      label: t("pay.beforeVat"),
                      value: (
                        <Money agorot={total - vatInside(total, vatPercent)} />
                      ),
                    },
                    {
                      key: "vat",
                      label: t("pay.vat", { percent: vatPercent }),
                      value: <Money agorot={vatInside(total, vatPercent)} />,
                    },
                  ]
                : []),
            ]}
          />
          {started ? (
            <>
              <ul
                aria-label={t("pay.taken")}
                className="flex flex-col border-line border-t pt-2"
              >
                {payments.map((one) => (
                  <li key={one.key} className="flex items-center gap-2">
                    <span className="flex-1">
                      {t("pay.paidBy", { method: t(`methods.${one.method}`) })}
                    </span>
                    <span className="font-semibold">
                      <Money agorot={one.amountAgorot} />
                    </span>
                    {onCancel ? (
                      <IconButton
                        disabled={busy}
                        label={t("pay.cancelPart", {
                          method: t(`methods.${one.method}`),
                          sum: shekels(one.amountAgorot),
                        })}
                        icon={<Undo2 />}
                        className="-me-3"
                        onClick={() => {
                          setSplit(WHOLE);
                          onCancel(one.key);
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="flex justify-between rounded-control bg-warning-soft px-3 py-2 font-semibold">
                {t("pay.left")}
                <Money agorot={left} />
              </p>
            </>
          ) : null}
        </Card>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <h2 className="px-1 font-bold text-lg">{t("pay.how")}</h2>
        <fieldset className="m-0 grid max-h-[27rem] min-w-0 flex-1 auto-rows-fr grid-cols-6 gap-3 border-0 p-0 *:flex xl:gap-4">
          <legend className="sr-only">{t("pay.how")}</legend>
          {tiles.map((one, index) => (
            <div
              key={one}
              className={
                index < 2 || tiles.length === 4 ? "col-span-3" : "col-span-2"
              }
            >
              <MethodCard
                icon={TILE_ICONS[one]}
                label={t(`tiles.${one}`)}
                hint={
                  one === "card" ? (
                    <Money agorot={amount} />
                  ) : (
                    t(`tileHints.${one}`)
                  )
                }
                main={one === "card"}
                disabled={busy || (one === "later" && started)}
                onClick={() => {
                  if (one === "later") {
                    onLater();
                    return;
                  }
                  setMethod(methodOf(one));
                  onStep(one === "cash" ? "cash" : "terminal");
                }}
              />
            </div>
          ))}
        </fieldset>
      </div>

      {asking === "sum" ? (
        <SumSheet
          title={t("sum.change")}
          label={t("pay.nowPart")}
          most={left}
          tooMuch={t("sum.tooMuch", { sum: shekels(left) })}
          onSave={(agorot) => {
            setSplit(agorot === left ? WHOLE : { by: "sum", agorot });
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking === "people" ? (
        <PeopleSheet
          leftAgorot={left}
          people={
            split.by === "people" && split.people > 1 ? split.people : guests
          }
          onSave={(people) => {
            setSplit({ by: "people", people });
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking === "items" ? (
        <ItemsSheet
          lines={lines}
          discountPercent={discountPercent}
          taken={taken}
          onSave={(units) => {
            setSplit({ by: "items", units });
            setAsking(null);
          }}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </div>
  );
}
