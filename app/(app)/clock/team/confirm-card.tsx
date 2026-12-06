"use client";

import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { type FocusCandidate, focusFirst } from "@ui/focus-after";
import { PersonAvatar } from "@ui/person-row";
import { Spinner } from "@ui/spinner";
import { StatusToast } from "@ui/status-toast";
import { useFocusWhenGone } from "@ui/use-focus-after";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  afterApproval,
  afterShowRest,
  CONFIRM_TITLE,
  type Refusal,
  refusalNow,
} from "./next-approval";
import { type ToConfirmPack, toConfirmOf } from "./team-pack";
import type { EntryFailure, EntryToConfirm, TeamActions } from "./team-types";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** Drawn at first, oldest first; the rest one press away. */
const FIRST_SHOWN = 5;

/**
 * Hours waiting for this viewer's approval: entries made without a code, and
 * those a manager set for themselves, for an owner. Each is approved here, or
 * opened to fix. A lifted card, not the accent one: the overdue shifts under
 * it are what needs action first. Nothing when nothing waits. An approved
 * entry leaves the card at once, until the list is read again without it
 * (the demo's stand-in reads nothing again), and the toast names whose hours
 * were approved. The focus, gone with its "אישור", goes on to the next
 * entry's words (`afterApproval`), or to the page's title once the card is
 * gone; the toast's words come after it. A refusal keeps the entry, and
 * gives the focus back to its "אישור" (busy meanwhile, so it lost it) once
 * nothing is on its way, else to the card's title; then it says why, in the
 * card, or where it was when the list read again took the card along (the
 * last entry, cancelled meanwhile), for as long as that list is the one
 * drawn (`refusalNow`). The entries come as one compact copy, each person
 * named once, read back once a copy (`toConfirmOf`): the list is the same
 * until the page is read again, as the approvals and the refusal need. With
 * more than six waiting, the card draws the five oldest and a press under
 * them draws the rest at once, from what the page already holds, an
 * approval on its way or not; an approval slides the next oldest in, and
 * gone with the focus in it, that press gives the focus to the first entry
 * it drew (`ShowRest`).
 */
export function ConfirmCard({
  pack,
  confirm,
  teamPath,
  viewOnly,
}: {
  /** What this viewer may approve, oldest first, packed (`packToConfirm`). */
  pack: ToConfirmPack;
  confirm: TeamActions["confirm"];
  /** The team's hours, whose person pages fix a shift. */
  teamPath: string;
  viewOnly: boolean;
}) {
  const rows = toConfirmOf(pack);
  const t = useTranslations("app.clock.team");
  const format = useFormatter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<Refusal<
    EntryFailure,
    EntryToConfirm[]
  > | null>(null);
  const [toast, setToast] = useState<{ name: string; stamp: string } | null>(
    null,
  );
  /**
   * A refusal, held until the write is over and the focus is back where it
   * was: said before that move, it would be cut off.
   */
  const refusal = useRef<{
    failure: EntryFailure;
    from: Element | null;
  } | null>(null);
  useEffect(() => {
    const held = refusal.current;
    if (pending || !held) return;
    refusal.current = null;
    // A microtask on, so an entry the list read again took away has moved
    // the focus on first (`useFocusWhenGone`). With the list drawn now,
    // which the write read again: a later read takes the refusal away.
    queueMicrotask(() => {
      focusFirst([held.from, CONFIRM_TITLE]);
      setFailure({ failure: held.failure, list: rows });
    });
  }, [pending, rows]);
  /** Approved here, until the list is read again without them. */
  const [approved, setApproved] = useState<readonly string[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the list read again is what clears it
  useEffect(() => {
    setApproved([]);
  }, [rows]);
  const waiting = rows.filter((row) => !approved.includes(row.entryId));
  /** Every entry drawn, once "show the rest" was pressed: kept with the card. */
  const [all, setAll] = useState(false);
  const [showing, show] = useTransition();
  // The first entry behind the press, or none when every one is drawn. A
  // single entry left over is drawn, never put behind a press that takes its
  // place. (`?.` because noUncheckedIndexedAccess is on.)
  const firstHidden =
    !all && waiting.length > FIRST_SHOWN + 1
      ? waiting[FIRST_SHOWN]?.entryId
      : undefined;
  const shown =
    firstHidden === undefined ? waiting : waiting.slice(0, FIRST_SHOWN);
  // Every entry waiting, drawn or behind the press, an entry that goes next
  // time among them: so the next one down takes the focus once it slides in.
  const ids = waiting.map((row) => row.entryId);
  const after = (id: string) => () => afterApproval(ids, id);
  const refused = refusalNow(failure, rows);
  const failed = (className: string) =>
    refused ? (
      <p role="alert" className={className}>
        {t(`failure.${refused}`)}
      </p>
    ) : null;

  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "long",
      day: "numeric",
      month: "numeric",
      timeZone: "UTC",
    });

  function approve(row: EntryToConfirm, name: string) {
    setBusy(row.entryId);
    setFailure(null);
    // The "אישור" pressed, for the focus to come back to after a refusal.
    const from = document.activeElement;
    refusal.current = null;
    start(async () => {
      try {
        const result = await confirm(row.entryId);
        if (result.ok) {
          setApproved((done) => [...done, row.entryId]);
          setToast({ name, stamp: new Date().toISOString() });
        } else {
          refusal.current = { failure: result.failure, from };
        }
      } catch {
        refusal.current = { failure: "failed", from };
      }
      setBusy(null);
    });
  }

  return (
    <>
      <StatusToast
        message={toast ? t("confirm.done", { name: toast.name }) : null}
        stamp={toast?.stamp}
      />
      {waiting.length > 0 ? (
        <Card tone="float" padding="none" className="overflow-hidden">
          <div className="flex flex-col gap-0.5 px-4 pt-4 pb-2">
            <h2
              data-confirm-title=""
              className="font-semibold text-ink text-md"
            >
              {t("confirm.title", { count: waiting.length })}
            </h2>
            <p className="text-ink-2 text-sm">{t("confirm.body")}</p>
          </div>
          {failed("px-4 pb-2 font-medium text-danger")}
          <ul>
            {shown.map((row) => {
              const name = row.name ?? t("noName");
              return (
                <WaitingEntry
                  key={row.entryId}
                  row={row}
                  name={name}
                  line={t.rich("confirm.row", {
                    what: row.what,
                    day: day(row.date),
                    time: row.time,
                    ltr,
                  })}
                  approving={pending && busy === row.entryId}
                  disabled={pending || viewOnly}
                  onApprove={() => approve(row, name)}
                  fixHref={`${teamPath}/${row.userId}?month=${row.date.slice(0, 7)}`}
                  after={after(row.entryId)}
                />
              );
            })}
          </ul>
          {firstHidden !== undefined ? (
            <ShowRest
              count={waiting.length - FIRST_SHOWN}
              ids={ids}
              showing={showing}
              onShow={() => {
                // Drawn in a transition, so the press says it is busy
                // within a frame however many are behind it. But one
                // started while an approval is on its way would wait for
                // that approval, the server's answer and all (React puts
                // it in the action's lane): then they are drawn at once,
                // outside one.
                if (pending) setAll(true);
                else show(() => setAll(true));
              }}
            />
          ) : null}
        </Card>
      ) : (
        failed("font-medium text-danger")
      )}
    </>
  );
}

/**
 * The press under the first entries that draws the rest, with how many.
 * Gone with the focus in it (a keyboard's or a screen reader's press), the
 * focus goes on to the first entry it drew, where it was; gone because a
 * list read again left too few to put any behind it, to whichever entry
 * now stands where it was (`afterShowRest`). Busy while it draws, it keeps
 * the focus: `aria-disabled`, not `disabled` (Button's `loading`), which
 * would drop the focus to the page until the rest are drawn; a press
 * meanwhile does nothing. A part of its own, so it watches the focus from
 * whenever it appears: after a list read again brought more entries, too.
 * Exported for its test.
 */
export function ShowRest({
  count,
  ids,
  showing,
  onShow,
}: {
  count: number;
  /** Every entry waiting, drawn or behind it, oldest first. */
  ids: readonly string[];
  showing: boolean;
  onShow: () => void;
}) {
  const t = useTranslations("app.clock.team");
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => afterShowRest(ids, FIRST_SHOWN));
  return (
    <div className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
      <Button
        ref={button}
        variant="ghost"
        className="w-full"
        data-confirm-more=""
        aria-disabled={showing || undefined}
        aria-busy={showing || undefined}
        onClick={() => {
          if (!showing) onShow();
        }}
      >
        {showing ? <Spinner /> : null}
        {t("confirm.showRest", { count })}
      </Button>
    </div>
  );
}

/**
 * One entry waiting: whose, what waits, and its "אישור" and "תיקון". Once
 * approved it goes, and when its "אישור" had the focus, the focus goes
 * where `after` says.
 */
function WaitingEntry({
  row,
  name,
  line,
  approving,
  disabled,
  onApprove,
  fixHref,
  after,
}: {
  row: EntryToConfirm;
  name: string;
  line: ReactNode;
  approving: boolean;
  disabled: boolean;
  onApprove: () => void;
  fixHref: string;
  after: () => readonly FocusCandidate[];
}) {
  const t = useTranslations("app.clock.team");
  const item = useRef<HTMLLIElement>(null);
  useFocusWhenGone(item, after);
  return (
    <li
      ref={item}
      className="relative flex flex-col gap-2 px-4 py-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line md:flex-row md:items-center md:gap-3"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <PersonAvatar name={row.name} />
        {/* Where the focus goes on to once another entry it held was
            approved (`entryTarget`): the person and what waits, read
            together. */}
        <div
          data-confirm-target={row.entryId}
          className="flex min-w-0 flex-col"
        >
          <span className="font-medium text-ink">{name}</span>
          <span className="text-ink-2 text-sm">{line}</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 ps-[52px] md:ms-auto md:ps-0">
        <Button
          variant="secondary"
          aria-label={t("confirm.approveLabel", { name })}
          loading={approving}
          disabled={disabled}
          onClick={onApprove}
        >
          {t("confirm.approve")}
        </Button>
        <Button asChild variant="ghost">
          <Link href={fixHref} aria-label={t("confirm.fixLabel", { name })}>
            {t("confirm.fix")}
          </Link>
        </Button>
      </div>
    </li>
  );
}
