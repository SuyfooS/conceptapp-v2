"use client";

import {
  type DetailsListRow,
  keptOrder,
  type RowDraft,
  type RowProblems,
  type RowSaved,
  rowChanged,
  withSaved,
} from "@domain/pay-details-list";
import { parseWageForm } from "@domain/wages";
import { Card } from "@ui/card";
import { cn } from "@ui/cn";
import { type DataColumn, DataTable } from "@ui/data-table";
import { EmptyState } from "@ui/empty-state";
import { DockButton, FloatingDock } from "@ui/floating-dock";
import { PageBody, PageHeader } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import { PersonAvatar } from "@ui/person-row";
import { Spinner } from "@ui/spinner";
import { StatusToast } from "@ui/status-toast";
import { fieldInputClass, ltrInputClass, TextField } from "@ui/text-field";
import { Check, CircleCheck, Save, UsersRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { usePutBack, useSignedInId } from "@/app/release-note";
import { reloadForRelease, takeKept, untilReloaded } from "@/app/stale-build";
import {
  draftsBack,
  type Field,
  KEPT_DRAFTS,
  KeptDrafts,
  keepDrafts,
  type NumberSaved,
  type Press,
  type PressScreen,
  type Problems,
  type RowAnswer,
  rowsToSend,
  runPresses,
  undoNumbers,
} from "./details-press";
import { NoteView } from "./note-view";
import { useFullDate, useMonthName, useShekels } from "./pay-parts";
import type {
  DetailsActionResult,
  NotePayView,
  PayDetailsData,
  PayDetailsPerson,
  PayPaths,
  SetDetails,
  SetWage,
  WageActionResult,
} from "./pay-types";
import { WarningLine } from "./wage-card";

type Row = DetailsListRow<PayDetailsPerson>;
type Toast = {
  text: string;
  stamp: string;
  /** The numbers before, when the press saved numbers and no wage. */
  undo: NumberSaved[] | null;
  /** The press left nothing to save: the way back takes the keyboard. */
  focusUndo: boolean;
};
/** Where the keyboard goes after a press: a row that failed, else the row pressed. */
type After = {
  stamp: number;
  /** The rows this press left saying what is wrong. */
  failed: readonly string[];
  /** The row whose Enter pressed it, or the first "ביטול" put back; null for the dock. */
  row: string | null;
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** A field the person can see: the other shapes' are not drawn (`display: none`). */
const seen = (element: HTMLElement) => element.getClientRects().length > 0;

/** The shown fields and names of the rows, in their order (`data-row`). */
const marked = (screen: HTMLElement | null) =>
  [...(screen?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].filter(seen);

const isField = (element: HTMLElement): element is HTMLInputElement =>
  element instanceof HTMLInputElement;

/**
 * Where the keyboard goes in a row: its first field shown, else the next
 * row's (a wage saved there became its amount), else its name.
 */
function fieldFrom(
  screen: HTMLElement | null,
  userId: string,
): HTMLElement | undefined {
  const all = marked(screen);
  const at = all.findIndex((one) => one.dataset.row === userId);
  return at < 0 ? undefined : (all.slice(at).find(isField) ?? all[at]);
}

/**
 * Everyone's details for payroll on one screen (closing the pilot, PR 22):
 * each person's payroll number and, where none is set yet, an hourly wage
 * from the day the screen says, typed for the whole team before the month's
 * file. What is missing is counted first, as the month's card counts it and
 * for the whole team, and its rows come first; the order stays as first
 * drawn while saving. Phone: one list, a row a person with its two fields.
 * Tablet: the same rows as a grid of cards, two across. Desktop: one table
 * with a field in each cell. The one main action, in the dock on every
 * shape, saves every row changed; Enter in a field saves its row, and one
 * pressed while another row saves goes once that one is done
 * (`./details-press`). Each row goes through the person page's own saves
 * (`setDetails` with the number alone, `setWage`), one after the other:
 * their checks, the database's refusals and the log's lines hold, and a row
 * that fails says why under its field while the others save. What is typed
 * lives here, by person, so a row saved never takes another's. Numbers
 * saved come back with "ביטול"; a wage saved stays in the person's history
 * and changes on their page. A row the reader may not change (their own, an
 * owner's for someone who isn't one, a view) reads only, and sends nothing.
 * A press on a page from the release before loads it again, keeping what
 * is typed, which the page loaded puts back (`@/app/stale-build`).
 */
export function PayDetailsView({
  data,
  paths,
  note,
  setDetails,
  setWage,
}: {
  data: PayDetailsData;
  paths: PayPaths;
  note: NotePayView;
  /** The person page's save of details; the demo's stores nothing. */
  setDetails: SetDetails;
  /** The person page's save of a wage; the demo's stores nothing. */
  setWage: SetWage;
}) {
  const t = useTranslations("app.pay");
  const fullDate = useFullDate();
  const monthName = useMonthName();
  const screen = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Whose press it is, for a page loaded again for a release, and the
  // frame's word that what was typed came back.
  const signedIn = useSignedInId();
  const frameBack = usePutBack();
  // The order of the first drawing: a row saved never moves.
  const [first] = useState(() => data.rows.map((row) => row.person.userId));
  // What a press saved, while the page drawn again still has the value it
  // was saved over (`withSaved`).
  const [known, setKnown] = useState<Record<string, RowSaved>>({});
  const rows = keptOrder(first, data.rows).map((row) =>
    withSaved(row, known[row.person.userId]),
  );
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [problems, setProblems] = useState<Record<string, Problems>>({});
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [after, setAfter] = useState<After>({
    stamp: 0,
    failed: [],
    row: null,
  });

  // What a press reads as it goes, each row when its turn comes: the page
  // as last drawn, and what was saved and typed, as they are written.
  const pageNow = useRef(data.rows);
  useEffect(() => {
    pageNow.current = data.rows;
  });
  const knownNow = useRef(known);
  const draftsNow = useRef(drafts);
  // One press at a time: one made while another saves waits for it.
  const lock = useRef(false);
  const waiting = useRef<Press[]>([]);
  // The first row "ביטול" puts back, for the keyboard as its button goes.
  const undoneFirst = useRef<string | null>(null);

  const writeKnown = (
    change: (all: Record<string, RowSaved>) => Record<string, RowSaved>,
  ) => {
    knownNow.current = change(knownNow.current);
    setKnown(knownNow.current);
  };
  const writeDrafts = (
    change: (all: Record<string, RowDraft>) => Record<string, RowDraft>,
  ) => {
    draftsNow.current = change(draftsNow.current);
    setDrafts(draftsNow.current);
  };

  // Loaded again as a press met the release before: what was typed for
  // this month is back in its fields, for the person to save; never saved
  // by itself. The frame is told either way.
  useEffect(() => {
    const back = draftsBack(
      takeKept(signedIn, KEPT_DRAFTS, KeptDrafts),
      data.month,
    );
    if (!back) {
      frameBack(false);
      return;
    }
    frameBack(true);
    draftsNow.current = back;
    setDrafts(back);
  }, [signedIn, data.month, frameBack]);

  const editable = !data.viewOnly && rows.some((row) => row.can === "set");
  // Nobody but owners yet: what to do next comes first.
  const team = rows.some((row) => row.person.role !== "owner");
  const changed = rows.filter((row) =>
    rowChanged(row, drafts[row.person.userId]),
  );
  const nameOf = (row: Row) => row.person.name ?? t("noName");
  const nameOfId = (userId: string | undefined) => {
    const row = rows.find((one) => one.person.userId === userId);
    return row ? nameOf(row) : t("noName");
  };

  /** The keyboard goes to the row (`fieldFrom`); false when it isn't shown. */
  function focusRow(userId: string): boolean {
    const target = fieldFrom(screen.current, userId);
    target?.focus();
    return target !== undefined;
  }

  // After a press: the first field of a row it failed that says what is
  // wrong takes the keyboard. One that took the keyboard's field away (a
  // wage saved by Enter becomes its amount) goes on in that row, or the
  // next one with a field, where the person was; only a press left with
  // nothing to press goes to the title, without scrolling to it.
  useEffect(() => {
    if (after.stamp === 0) return;
    if (after.failed.length > 0) {
      const field = marked(screen.current)
        .filter(isField)
        .find(
          (one) =>
            after.failed.includes(one.dataset.row ?? "") &&
            one.getAttribute("aria-invalid") === "true",
        );
      if (field) {
        field.focus();
        return;
      }
    }
    const active = document.activeElement;
    if (
      active !== null &&
      active !== document.body &&
      !(active instanceof HTMLButtonElement && active.disabled)
    ) {
      return;
    }
    const next =
      after.row === null ? undefined : fieldFrom(screen.current, after.row);
    if (next) next.focus();
    else heading.current?.focus({ preventScroll: true });
  }, [after]);

  function edit(userId: string, field: Field, value: string) {
    writeDrafts((all) => ({
      ...all,
      [userId]: { ...all[userId], [field]: value },
    }));
    setProblems((all) => {
      const own = all[userId];
      if (!own?.[field]) return all;
      const { [field]: _gone, ...rest } = own;
      return { ...all, [userId]: rest };
    });
    setSaved((all) => {
      if (!all.has(userId)) return all;
      const next = new Set(all);
      next.delete(userId);
      return next;
    });
  }

  /** How a row went: what is wrong under its fields, or its saved mark. */
  function answerRow(userId: string, answer: RowAnswer) {
    if (answer.kind === "failed") {
      const { problems: own } = answer;
      setProblems((all) => ({ ...all, [userId]: own }));
    } else if (answer.kind === "saved") {
      setProblems((all) => {
        if (!(userId in all)) return all;
        const { [userId]: _gone, ...rest } = all;
        return rest;
      });
    }
    setSaved((all) => {
      if (answer.kind === "saved") {
        return all.has(userId) ? all : new Set([...all, userId]);
      }
      if (!all.has(userId)) return all;
      const next = new Set(all);
      next.delete(userId);
      return next;
    });
  }

  const problemWords = (found: RowProblems): Problems => ({
    number: found.number ? t("details.errors.number") : undefined,
    wage: found.amount
      ? t(`wage.errors.amount.${found.amount}`)
      : found.from
        ? t(`wage.errors.from.${found.from}`)
        : undefined,
  });

  const detailsWords = (
    result: Extract<DetailsActionResult, { ok: false }>,
  ): string =>
    result.errors?.payrollNumber
      ? t("details.errors.number")
      : t(`details.failure.${result.failure}`);

  const wageWords = (result: Extract<WageActionResult, { ok: false }>) =>
    result.errors?.amount
      ? t(`wage.errors.amount.${result.errors.amount}`)
      : result.errors?.from
        ? t(`wage.errors.from.${result.errors.from}`)
        : t(`wage.failure.${result.failure}`);

  // What a press reads and writes of the screen, each at its moment.
  const press: PressScreen = {
    page: (id) => pageNow.current.find((row) => row.person.userId === id),
    saved: (id) => knownNow.current[id],
    draft: (id) => draftsNow.current[id],
    setDetails,
    setWage,
    today: data.today,
    closed: data.closed,
    words: { plan: problemWords, details: detailsWords, wage: wageWords },
    keep: (id, more) =>
      writeKnown((all) => ({ ...all, [id]: { ...all[id], ...more } })),
    clear: (id, field) =>
      writeDrafts((all) => {
        const own = all[id];
        if (own?.[field] === undefined) return all;
        const { [field]: _gone, ...rest } = own;
        return { ...all, [id]: rest };
      }),
    answer: answerRow,
  };

  /**
   * A save met a page from the release before: the page loads again,
   * keeping what is typed for the page loaded; one that stays says the
   * press failed, as before.
   */
  async function reloadKeeping(stale: { error: unknown } | null) {
    if (!stale) return;
    const { error } = stale;
    const keep = keepDrafts(data.month, draftsNow.current);
    if (reloadForRelease(error, signedIn, keep)) await untilReloaded();
  }

  /** The next press that waited, once the one before let go. */
  function nextPress() {
    const waited = waiting.current.shift();
    if (waited) void run(waited);
  }

  /**
   * Saves the rows, or, while another press saves, waits for it. Rows with
   * nothing to send are left out, and a press left with none does nothing:
   * the toast with its "ביטול" stays, and the dock never turns busy.
   */
  function save(ids: readonly string[], row: string | null) {
    const sending = rowsToSend(ids, press);
    if (sending.length === 0) return;
    const pressed: Press = { ids: sending, row };
    if (lock.current) {
      waiting.current.push(pressed);
      return;
    }
    void run(pressed);
  }

  async function run(pressed: Press) {
    lock.current = true;
    setBusy(true);
    // The way back of a press before goes: pressed now, it would race this.
    setToast(null);
    const { sum, presses } = await runPresses(pressed, waiting.current, press);
    await reloadKeeping(sum.stale);
    lock.current = false;
    setBusy(false);
    const answers = [...sum.rows];
    const whole = answers
      .filter(([, how]) => how === "saved")
      .map(([id]) => id);
    const failed = answers
      .filter(([, how]) => how === "failed")
      .map(([id]) => id);
    const sentences = [
      whole.length > 0
        ? t("everyone.done", {
            count: whole.length,
            name: nameOfId(whole[0]),
          })
        : null,
      failed.length > 0 ? t("everyone.failed", { count: failed.length }) : null,
    ].filter((one) => one !== null);
    const undo = sum.numbers.length > 0 && sum.wages === 0 ? sum.numbers : null;
    const fromDock = presses.every((one) => one.row === null);
    const focusUndo = fromDock && failed.length === 0 && undo !== null;
    if (sentences.length > 0) {
      setToast({
        text: sentences.join(" "),
        stamp: new Date().toISOString(),
        undo,
        focusUndo,
      });
    }
    // The way back takes the keyboard itself when it is offered so.
    if (!focusUndo) {
      const row = presses.filter((one) => one.row !== null).at(-1)?.row;
      setAfter((last) => ({ stamp: last.stamp + 1, failed, row: row ?? null }));
    }
    nextPress();
  }

  /** The numbers before come back, through the same save, the number alone. */
  async function undo(numbers: readonly NumberSaved[]) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setToast(null);
    const back = numbers[0]?.userId ?? null;
    undoneFirst.current = back;
    const { failed, stale } = await undoNumbers(numbers, press);
    await reloadKeeping(stale);
    undoneFirst.current = null;
    lock.current = false;
    setBusy(false);
    setToast({
      text:
        failed.length > 0
          ? t("everyone.failed", { count: failed.length })
          : t("everyone.undone"),
      stamp: new Date().toISOString(),
      undo: null,
      focusUndo: false,
    });
    setAfter((last) => ({ stamp: last.stamp + 1, failed, row: back }));
    nextPress();
  }

  const onEnter = (userId: string) => (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    // Held down, it pressed once.
    if (event.repeat) return;
    save([userId], userId);
  };

  const fields = (row: Row, shape: "card" | "table", only?: Field) => (
    <RowFields
      row={row}
      data={data}
      shape={shape}
      only={only}
      draft={drafts[row.person.userId]}
      problems={problems[row.person.userId]}
      name={nameOf(row)}
      edit={(field, value) => edit(row.person.userId, field, value)}
      onEnter={onEnter(row.person.userId)}
    />
  );
  const undoNumbersOffered = toast?.undo ?? null;
  const state = (row: Row) => (
    <RowState
      row={row}
      changed={rowChanged(row, drafts[row.person.userId])}
      saved={saved.has(row.person.userId)}
    />
  );
  const personHref = (row: Row) =>
    `${paths.pay}/${row.person.userId}?month=${data.month}`;

  const columns: DataColumn[] = [
    { key: "name", label: t("everyone.columns.name") },
    { key: "number", label: t("everyone.columns.number") },
    { key: "wage", label: t("everyone.columns.wage") },
    { key: "state", label: t("everyone.columns.state") },
  ];

  // The month's card counts only who worked in it; the rest of the team
  // without a number is said apart, so the two never read as one count.
  const { noNumber, noNumberWorked, noWage } = data.counts;
  const noNumberRest = noNumber - noNumberWorked;

  return (
    <PageBody className={pageGlowClass}>
      <NoteView month={data.month} kind="month" note={note} />
      <StatusToast
        message={toast?.text ?? null}
        stamp={toast?.stamp}
        action={
          undoNumbersOffered
            ? {
                label: t("everyone.undo"),
                fullLabel: t("everyone.undoFull"),
                onClick: () => {
                  void undo(undoNumbersOffered);
                },
              }
            : null
        }
        focusAction={toast?.focusUndo ?? false}
        // "ביטול" pressed: the first number it puts back takes the
        // keyboard; else the title, where the page is.
        onFocusLeave={() => {
          const back = undoneFirst.current;
          if (back !== null && focusRow(back)) return;
          heading.current?.focus({ preventScroll: true });
        }}
      />
      <PageHeader
        headingRef={heading}
        back={{ href: `${paths.pay}?month=${data.month}`, label: t("title") }}
        title={t("everyone.title")}
        subtitle={t("everyone.subtitle")}
      />

      {team ? null : (
        <EmptyState
          icon={<UsersRound />}
          headingLevel="h2"
          title={t("everyone.empty.title")}
          body={t("everyone.empty.body")}
          className="py-8"
        />
      )}
      {rows.length > 0 ? (
        <div ref={screen} className="flex flex-col gap-6">
          {/* What is missing, before anything is asked. */}
          {!team ? null : noNumber > 0 || noWage > 0 ? (
            <Card tone="accent" padding="lg">
              <ul className="flex flex-col gap-1 text-base text-ink">
                {noNumberWorked > 0 ? (
                  <li>
                    {t("everyone.noNumberWorked", {
                      count: noNumberWorked,
                      month: monthName(data.month),
                    })}
                  </li>
                ) : null}
                {noNumberRest > 0 ? (
                  <li>
                    {noNumberWorked > 0
                      ? t("everyone.noNumberRest", { count: noNumberRest })
                      : t("everyone.noNumber", { count: noNumberRest })}
                  </li>
                ) : null}
                {noWage > 0 ? (
                  <li>
                    {t.rich("everyone.noWage", {
                      ltr,
                      count: noWage,
                      date: fullDate(data.from ?? data.today),
                    })}
                  </li>
                ) : null}
              </ul>
            </Card>
          ) : (
            <Card className="flex items-start gap-3">
              <CircleCheck
                aria-hidden="true"
                className="size-5 shrink-0 text-success"
              />
              <p className="text-ink-2">{t("everyone.allSet")}</p>
            </Card>
          )}

          <div className="flex flex-col gap-1 px-1 text-ink-2">
            {data.viewOnly ? (
              <p>{t("details.can.viewOnly")}</p>
            ) : editable ? (
              <>
                <p>{t("everyone.how")}</p>
                {data.from ? (
                  <p>
                    {t.rich("everyone.from", {
                      ltr,
                      date: fullDate(data.from),
                    })}
                  </p>
                ) : null}
              </>
            ) : null}
          </div>

          {/* Phone: one list, a person a row. */}
          <ul
            aria-label={t("everyone.title")}
            className="flex flex-col overflow-hidden rounded-card bg-surface shadow-card md:hidden"
          >
            {rows.map((row) => (
              <li
                key={row.person.userId}
                className="border-line border-t p-4 first:border-t-0"
              >
                <RowCard
                  row={row}
                  name={nameOf(row)}
                  href={personHref(row)}
                  state={state(row)}
                >
                  {fields(row, "card")}
                </RowCard>
              </li>
            ))}
          </ul>

          {/* Tablet: the same rows, two cards across. */}
          <ul
            aria-label={t("everyone.title")}
            className="hidden md:grid md:grid-cols-2 md:items-start md:gap-4 xl:hidden"
          >
            {rows.map((row) => (
              <li key={row.person.userId}>
                <Card padding="lg">
                  <RowCard
                    row={row}
                    name={nameOf(row)}
                    href={personHref(row)}
                    state={state(row)}
                  >
                    {fields(row, "card")}
                  </RowCard>
                </Card>
              </li>
            ))}
          </ul>

          {/* Desktop: the full picture, a field in each cell. */}
          <Card padding="none" className="hidden overflow-hidden xl:block">
            <DataTable
              caption={t("everyone.title")}
              // Each name leads to the person's page: the table is reached
              // through its links and fields.
              controls
              columns={columns}
              rows={rows.map((row) => ({
                key: row.person.userId,
                cells: {
                  name: (
                    <PersonName
                      row={row}
                      name={nameOf(row)}
                      href={personHref(row)}
                    />
                  ),
                  number: fields(row, "table", "number"),
                  wage: fields(row, "table", "wage"),
                  state: (
                    <span className="flex flex-col gap-1 text-sm">
                      {state(row)}
                      {row.can !== "set" && row.can !== "viewOnly" ? (
                        <span className="text-ink-2">
                          {t(`details.can.${row.can}`)}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
              }))}
            />
          </Card>
        </div>
      ) : null}

      {editable ? (
        <>
          <div aria-hidden="true" className="h-28" />
          <FloatingDock>
            <DockButton
              icon={busy ? <Spinner /> : <Save />}
              disabled={!busy && changed.length === 0}
              aria-busy={busy || undefined}
              onClick={() => {
                // Busy, it says so; what is still typed stays counted.
                if (busy) return;
                save(
                  changed.map((row) => row.person.userId),
                  null,
                );
              }}
            >
              {t("everyone.save", { count: changed.length })}
            </DockButton>
          </FloatingDock>
        </>
      ) : null}
    </PageBody>
  );
}

/** A person's name, leading to their pay page, with whether they left. */
function PersonName({
  row,
  name,
  href,
  id,
}: {
  row: Row;
  name: string;
  href: string;
  id?: string;
}) {
  const t = useTranslations("app.pay");
  return (
    <span className="flex min-w-0 items-center gap-3">
      <PersonAvatar name={row.person.name} photo={row.person.photo} />
      <span className="flex min-w-0 flex-col">
        <Link
          id={id}
          href={href}
          // Where the row starts, for the keyboard after a press.
          data-row={row.person.userId}
          className="inline-flex min-h-11 items-center self-start font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {name}
        </Link>
        {row.former ? (
          <span className="text-ink-2 text-sm">
            {t("former", { form: row.person.form })}
          </span>
        ) : null}
      </span>
    </span>
  );
}

/** A phone's and a tablet's row: the person, where it stands, and the two fields. */
function RowCard({
  row,
  name,
  href,
  state,
  children,
}: {
  row: Row;
  name: string;
  href: string;
  state: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("app.pay");
  const nameId = useId();
  return (
    // A group named by the person, without a legend: their name leads to
    // their page.
    <fieldset aria-labelledby={nameId} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <PersonName row={row} name={name} href={href} id={nameId} />
        <span className="pt-3 text-sm">{state}</span>
      </div>
      {children}
      {row.can !== "set" && row.can !== "viewOnly" ? (
        <p className="text-ink-2 text-sm">{t(`details.can.${row.can}`)}</p>
      ) : null}
    </fieldset>
  );
}

/** Where a row stands: saved, typed and not saved yet, or what it is missing. */
function RowState({
  row,
  changed,
  saved,
}: {
  row: Row;
  changed: boolean;
  saved: boolean;
}) {
  const t = useTranslations("app.pay");
  if (changed) {
    return (
      <span className="font-medium text-ink-2">
        {t("everyone.state.changed")}
      </span>
    );
  }
  if (saved) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-success">
        <Check aria-hidden="true" className="size-4" />
        {t("everyone.state.saved")}
      </span>
    );
  }
  const missing = [
    row.numberMissing ? t("numberMissing") : null,
    row.wage.missing ? t("wage.missing") : null,
  ].filter((one) => one !== null);
  return missing.length > 0 ? (
    <span className="font-medium text-warning">{missing.join(" · ")}</span>
  ) : null;
}

/**
 * A row's number and wage: fields where the reader may change them, else
 * what is saved. On a card each field has its words over it; in the table
 * the column says them, and each field is named with the person.
 */
function RowFields({
  row,
  data,
  shape,
  draft,
  problems,
  name,
  edit,
  onEnter,
  only,
}: {
  row: Row;
  data: PayDetailsData;
  shape: "card" | "table";
  draft: RowDraft | undefined;
  problems: Problems | undefined;
  name: string;
  edit: (field: Field, value: string) => void;
  onEnter: (event: KeyboardEvent) => void;
  /** The table's cell: one field only. */
  only?: Field;
}) {
  const t = useTranslations("app.pay");
  const shekels = useShekels();
  const fullDate = useFullDate();
  const settable = row.can === "set";
  const numberValue = draft?.number ?? row.details.payrollNumber ?? "";
  const wageValue = draft?.wage ?? "";
  // Under the minimum, said as it is typed; it still saves (payroll P4).
  const typed =
    row.wage.from && wageValue.trim() !== ""
      ? parseWageForm(
          { amount: wageValue, from: row.wage.from, note: "" },
          data.today,
          row.wage.startsOn,
          data.closed,
        )
      : null;

  const number = settable ? (
    <InputField
      row={row.person.userId}
      label={t("everyone.number")}
      tableLabel={t("everyone.numberOf", { name })}
      shape={shape}
      value={numberValue}
      onChange={(value) => edit("number", value)}
      onKeyDown={onEnter}
      error={problems?.number}
      maxLength={20}
    />
  ) : (
    <SavedValue label={t("everyone.columns.number")} shape={shape}>
      {row.details.payrollNumber ? (
        <span dir="ltr" className="font-semibold text-ink tabular-nums">
          {row.details.payrollNumber}
        </span>
      ) : (
        <span className="text-ink-2">{t("wage.notSet")}</span>
      )}
    </SavedValue>
  );

  const savedWage = row.wage.atStart ? (
    <span className="text-ink">
      {t.rich("wage.perHour", {
        ltr,
        amount: shekels(row.wage.atStart.agorot),
      })}
      {row.wage.later ? (
        <span className="block text-ink-2 text-sm">
          {t.rich("wage.next", {
            ltr,
            date: fullDate(row.wage.later.from),
            amount: shekels(row.wage.later.agorot),
          })}
        </span>
      ) : null}
    </span>
  ) : (
    <span className={row.wage.missing ? "text-warning" : "text-ink-2"}>
      {row.wage.missing ? t("wage.missing") : t("wage.notSet")}
    </span>
  );

  const wage =
    row.wage.from !== null ? (
      <div className="flex flex-col gap-1.5">
        <InputField
          row={row.person.userId}
          label={t("everyone.wage")}
          tableLabel={t("everyone.wageOf", { name })}
          shape={shape}
          value={wageValue}
          onChange={(value) => edit("wage", value)}
          onKeyDown={onEnter}
          error={problems?.wage}
          hint={
            row.wage.from !== data.from
              ? t.rich("everyone.fromLater", {
                  ltr,
                  date: fullDate(row.wage.from),
                })
              : undefined
          }
          inputMode="decimal"
          maxLength={12}
        />
        <div aria-live="polite">
          {typed?.ok ? (
            <WarningLine
              agorot={typed.agorot}
              from={typed.from}
              youthUntil={row.details.youthUntil}
              which="sheet"
              t={t}
            />
          ) : null}
        </div>
        {/* A wage set ahead, which the one typed here runs until. */}
        {row.wage.later ? (
          <p className="text-ink-2 text-sm">
            {t.rich("wage.spanFrom", {
              ltr,
              date: fullDate(row.wage.later.from),
              amount: shekels(row.wage.later.agorot),
            })}
          </p>
        ) : null}
      </div>
    ) : (
      <SavedValue label={t("everyone.columns.wage")} shape={shape}>
        {savedWage}
      </SavedValue>
    );

  if (only === "number") return number;
  if (only === "wage") return wage;
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      {number}
      {wage}
    </div>
  );
}

/** A saved value where a field would be: its words over it on a card. */
function SavedValue({
  label,
  shape,
  children,
}: {
  label: string;
  shape: "card" | "table";
  children: ReactNode;
}) {
  if (shape === "table") return <span>{children}</span>;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-medium text-ink text-sm">{label}</span>
      <span className="flex min-h-12 items-center">{children}</span>
    </div>
  );
}

/**
 * A field of a row, left to right for its digits (`ltrInputClass`): on a
 * card a `TextField` with its words over it, in the table one named with
 * the person, its column saying the rest. Marked with its row
 * (`data-row`), for the keyboard after a press.
 */
function InputField({
  row,
  label,
  tableLabel,
  shape,
  value,
  onChange,
  onKeyDown,
  error,
  hint,
  inputMode,
  maxLength,
}: {
  row: string;
  label: string;
  tableLabel: string;
  shape: "card" | "table";
  value: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  error?: string;
  hint?: ReactNode;
  inputMode?: "decimal";
  maxLength: number;
}) {
  const id = useId();
  const common = {
    value,
    onChange: (event: { target: { value: string } }) =>
      onChange(event.target.value),
    onKeyDown,
    inputMode,
    maxLength,
    autoComplete: "off",
    spellCheck: false,
    enterKeyHint: "done" as const,
    dir: "ltr" as const,
    "data-row": row,
  };
  if (shape === "card") {
    return (
      <TextField
        {...common}
        label={label}
        error={error}
        hint={hint}
        className={ltrInputClass}
      />
    );
  }
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      <input
        {...common}
        id={id}
        aria-label={tableLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className={cn(fieldInputClass, ltrInputClass, "w-40")}
      />
      {message ? (
        <p
          id={messageId}
          className={cn(
            "max-w-56 text-sm",
            error ? "text-danger" : "text-ink-2",
          )}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
