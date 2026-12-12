"use client";

import { isolateWord } from "@domain/bidi";
import {
  type ListDetail,
  type ListItem,
  MAX_QUANTITY,
  parseQuantity,
  receiptDifferences,
  receivedStart,
} from "@domain/lists";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { cn } from "@ui/cn";
import { StatusToast } from "@ui/status-toast";
import { Stepper } from "@ui/stepper";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import type {
  ListActionResult,
  ListActions,
  ReceiptActionFailure,
  ReceiptCounts,
} from "../list-types";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * "מה הגיע" on a finished order that asks it ("התקבל", D2a): the department
 * that asked, whoever sent it and list managers count what came, each item
 * starting at its last count or what was given, and confirm it with one
 * press; a difference is said in words and kept, never refused. Once
 * confirmed, when and by whom, and each item not as given; "ספירה מחדש"
 * counts again. The department that gave reads the same, or that the other
 * one hasn't confirmed yet. Nobody is told.
 *
 * A count that isn't a whole number is said under its field once the press
 * finds it, and the focus goes there. A refusal is said by the screen's frame
 * (`notify`), which outlasts the card: a list opened again meanwhile, or no
 * longer asking, takes the card away with the refresh. The focus goes to the
 * card's title as it turns from counting to confirmed, and back.
 */
export function ReceiptCard({
  list,
  canReceive,
  receive,
  notify,
  lifted,
  asking,
  nameOf,
  whenOf,
}: {
  list: ListDetail;
  canReceive: boolean;
  receive: ListActions["receive"];
  /** Says something that outlasts the screen (`ListScreenFrame`). */
  notify: (text: string) => void;
  /** Lifted over the progress card, for the first count. */
  lifted: boolean;
  /** The department that asked, by its name; null when it can't be named. */
  asking: string | null;
  nameOf: (person: string | null) => string;
  /** A time, with its day when that isn't the list's. */
  whenOf: (at: string) => { time: string; date: string | null };
}) {
  const tr = useTranslations("app.lists.list.receipt");
  const tl = useTranslations("app.lists.list");
  const checks = list.items.filter((item) => item.kind === "check");
  const received = list.receipt.receivedAt !== null;
  const startCounts = () =>
    Object.fromEntries(
      checks.map((item) => [item.id, String(receivedStart(item))]),
    );
  const [correcting, setCorrecting] = useState(false);
  const counting = canReceive && (!received || correcting);
  const [drafts, setDrafts] = useState<Record<string, string>>(startCounts);
  // Set by a press that found a count to fix; each field's words say it then.
  const [checked, setChecked] = useState(false);
  const [pending, startPending] = useTransition();
  const [saved, setSaved] = useState<number | null>(null);
  const baseId = useId();
  const fieldId = (item: ListItem) => `${baseId}-count-${item.id}`;
  const title = useRef<HTMLHeadingElement>(null);
  const focusTitle = useRef(false);
  useEffect(() => {
    if (!focusTitle.current) return;
    focusTitle.current = false;
    title.current?.focus();
  });

  const counts: Record<string, number> = {};
  const invalid: ListItem[] = [];
  for (const item of checks) {
    const value = parseQuantity(drafts[item.id] ?? "");
    if (value === null) invalid.push(item);
    else counts[item.id] = value;
  }
  const differences = receiptDifferences(checks, counting ? counts : undefined);

  const failureWords = (failure: ReceiptActionFailure): string => {
    switch (failure) {
      case "reopened":
      case "noReceipt":
      case "noAccess":
        return tr(`failed.${failure}`);
      default:
        return tl(`failed.${failure}`);
    }
  };

  function confirm() {
    if (pending) return;
    const first = invalid[0];
    if (first) {
      setChecked(true);
      document.getElementById(fieldId(first))?.focus();
      return;
    }
    startPending(async () => {
      let result: ListActionResult<ReceiptCounts | null, ReceiptActionFailure>;
      try {
        result = await receive(list.id, counts);
      } catch {
        result = { ok: false, failure: "failed" };
      }
      if (result.ok) {
        setCorrecting(false);
        setChecked(false);
        focusTitle.current = true;
        setSaved(Date.now());
      } else {
        notify(failureWords(result.failure));
      }
    });
  }

  function countAgain() {
    setDrafts(startCounts());
    setChecked(false);
    setCorrecting(true);
    focusTitle.current = true;
  }

  function cancelCounting() {
    setCorrecting(false);
    setChecked(false);
    focusTitle.current = true;
  }

  const givenWords = (item: ListItem) => {
    const given = item.given ?? 0;
    return item.unit
      ? tr("givenOfIn", { given, unit: isolateWord(item.unit) })
      : tr("givenOf", { given });
  };
  const differenceWords = (difference: number) =>
    difference < 0
      ? tr("short", { count: -difference })
      : tr("over", { count: difference });
  /** After a press of minus or plus: the number, and how it stands. */
  const spokenOf = (item: ListItem) => (value: number) => {
    const difference = value - (item.given ?? 0);
    return difference === 0
      ? tr("spokenSame", { count: value })
      : tr("spoken", { count: value, difference: differenceWords(difference) });
  };
  const byWhom = () => {
    const at = list.receipt.receivedAt;
    if (at === null) return null;
    const { time, date } = whenOf(at);
    const name = nameOf(list.receipt.receivedBy);
    return date === null
      ? tr.rich("received", { name, time, ltr })
      : tr.rich("receivedOn", { name, time, date, ltr });
  };
  const lineOf = (item: {
    label: string;
    unit: string | null;
    given: number;
    received: number;
  }) =>
    item.unit
      ? tr("lineIn", {
          label: item.label,
          received: item.received,
          given: item.given,
          unit: isolateWord(item.unit),
        })
      : tr("line", {
          label: item.label,
          received: item.received,
          given: item.given,
        });

  return (
    <section
      aria-labelledby={`${baseId}-title`}
      className={cn(lifted && counting && "relative z-10 mx-3 -mt-[4.25rem]")}
    >
      <StatusToast
        message={saved === null ? null : tr("saved")}
        stamp={saved === null ? undefined : String(saved)}
      />
      <Card
        tone={lifted && counting ? "float" : "flat"}
        padding="lg"
        className="flex flex-col gap-3"
      >
        <h2
          ref={title}
          id={`${baseId}-title`}
          tabIndex={-1}
          className="font-bold text-ink text-lg outline-none"
        >
          {tr("title")}
        </h2>
        {counting ? (
          <>
            <p className="text-base text-ink-2">
              {correcting ? tr("askAgain") : tr("ask")}
            </p>
            <ul className="flex flex-col divide-y divide-line">
              {checks.map((item) => {
                const count = counts[item.id];
                const difference =
                  count === undefined ? 0 : count - (item.given ?? 0);
                const bad = checked && count === undefined;
                const wordsId = `${baseId}-words-${item.id}`;
                const badId = `${baseId}-bad-${item.id}`;
                return (
                  <li key={item.id} className="flex flex-col gap-1 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold text-ink text-md">
                          {item.label}
                        </span>
                        <span id={wordsId} className="text-base text-ink-2">
                          {givenWords(item)}
                          {difference !== 0 ? (
                            <>
                              {" · "}
                              <span className="font-semibold text-ink">
                                {differenceWords(difference)}
                              </span>
                            </>
                          ) : null}
                        </span>
                      </span>
                      <Stepper
                        id={fieldId(item)}
                        value={drafts[item.id] ?? ""}
                        onValueChange={(value) =>
                          setDrafts((current) => ({
                            ...current,
                            [item.id]: value,
                          }))
                        }
                        min={0}
                        max={MAX_QUANTITY}
                        wide
                        invalid={bad}
                        label={
                          item.unit
                            ? tr("countOfIn", {
                                label: item.label,
                                unit: isolateWord(item.unit),
                              })
                            : tr("countOf", { label: item.label })
                        }
                        decreaseLabel={tl("fewer", { label: item.label })}
                        increaseLabel={tl("more", { label: item.label })}
                        spoken={spokenOf(item)}
                        describedBy={bad ? `${badId} ${wordsId}` : wordsId}
                        disabled={pending}
                      />
                    </div>
                    {bad ? (
                      <p
                        id={badId}
                        className="font-semibold text-base text-danger"
                      >
                        {tr("invalidOf", { label: item.label })}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="font-semibold text-base text-ink" aria-live="polite">
              {invalid.length > 0
                ? tr("toFix", { count: invalid.length })
                : differences.length === 0
                  ? tr("all")
                  : tr("different", { count: differences.length })}
            </p>
            <div className="flex flex-col gap-2 md:flex-row md:items-center">
              <Button
                size="lg"
                loading={pending}
                onClick={confirm}
                className="w-full md:w-auto"
              >
                {tr("confirm")}
              </Button>
              {correcting ? (
                <Button
                  variant="ghost"
                  size="lg"
                  disabled={pending}
                  onClick={cancelCounting}
                  className="w-full md:w-auto"
                >
                  {tr("cancel")}
                </Button>
              ) : null}
            </div>
          </>
        ) : received ? (
          <>
            <p className="text-base text-ink">{byWhom()}</p>
            {differences.length === 0 ? (
              <p className="text-base text-ink-2">{tr("all")}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {differences.map((item) => (
                  <li key={item.id} className="text-base text-ink">
                    {lineOf(item)}
                  </li>
                ))}
              </ul>
            )}
            {canReceive ? (
              <Button
                variant="ghost"
                onClick={countAgain}
                className="-ms-3 self-start"
              >
                {tr("again")}
              </Button>
            ) : null}
          </>
        ) : (
          <p className="text-base text-ink-2">
            {asking === null
              ? tr("waiting")
              : tr("waitingIn", { department: asking })}
          </p>
        )}
      </Card>
    </section>
  );
}
