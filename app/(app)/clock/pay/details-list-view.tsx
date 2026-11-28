"use client";

import {
  type DetailsListRow,
  detailsFormOf,
  keptOrder,
  type RowDraft,
  type RowProblems,
  type RowSaved,
  rowChanged,
  rowPlan,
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
import { NoteView } from "./note-view";
import { useFullDate, useShekels } from "./pay-parts";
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
type Field = "number" | "wage";
/** What is wrong in a row, in words, by field. */
type Problems = Partial<Record<Field, string>>;
type Toast = {
  text: string;
  stamp: string;
  /** The numbers before, when the press saved numbers and no wage. */
  undo: { userId: string; previous: string | null }[] | null;
  /** The press left nothing to save: the way back takes the keyboard. */
  focusUndo: boolean;
};

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** What a save that threw answers: nothing is sent again by itself. */
const FAILED = { ok: false, failure: "failed" } as const;

/** A field the person can see: the other shapes' are not drawn (`display: none`). */
const seen = (element: HTMLElement) => element.getClientRects().length > 0;

/**
 * Everyone's details for payroll on one screen (closing the pilot, PR 22):
 * each person's payroll number and, where none is set yet, an hourly wage
 * from the day the screen says, typed for the whole team before the month's
 * file. What is missing is counted first, and its rows come first; the order
 * stays as first drawn while saving. Phone: one list, a row a person with its
 * two fields. Tablet: the same rows as a grid of cards, two across. Desktop:
 * one table with a field in each cell. The one main action, in the dock on
 * every shape, saves every row changed; Enter in a field saves its row. Each
 * row goes through the person page's own saves (`setDetails` with the rest of
 * their details as they are, `setWage`), one after the other: their checks,
 * the database's refusals and the log's lines hold, and a row that fails
 * says why under its field while the others save. What is typed lives here,
 * by person, so a row saved never takes another's. Numbers saved come back
 * with "ביטול"; a wage saved stays in the person's history and changes on
 * their page. A row the reader may not change (their own, an owner's for
 * someone who isn't one, a view) reads only, and sends nothing.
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
  const screen = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The order of the first drawing: a row saved never moves.
  const [first] = useState(() => data.rows.map((row) => row.person.userId));
  // What a press saved, until the page drawn again says so too.
  const [known, setKnown] = useState<Record<string, RowSaved>>({});
  const rows = keptOrder(first, data.rows).map((row) =>
    withSaved(row, known[row.person.userId]),
  );
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [problems, setProblems] = useState<Record<string, Problems>>({});
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [after, setAfter] = useState<{ stamp: number; failed: boolean }>({
    stamp: 0,
    failed: false,
  });
  // The rows as last drawn, for a way back pressed after the page changed.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  });

  const editable = !data.viewOnly && rows.some((row) => row.can === "set");
  const changed = rows.filter((row) =>
    rowChanged(row, drafts[row.person.userId]),
  );
  const nameOf = (row: Row) => row.person.name ?? t("noName");
  const nameOfId = (userId: string | undefined) => {
    const row = rows.find((one) => one.person.userId === userId);
    return row ? nameOf(row) : t("noName");
  };

  // After a press: the first field that says what is wrong takes the
  // keyboard; one left with nothing to press goes to the title.
  useEffect(() => {
    if (after.stamp === 0) return;
    if (after.failed) {
      const field = [
        ...(screen.current?.querySelectorAll<HTMLInputElement>(
          'input[aria-invalid="true"]',
        ) ?? []),
      ].find(seen);
      if (field) {
        field.focus();
        return;
      }
    }
    const active = document.activeElement;
    if (
      active === null ||
      active === document.body ||
      (active instanceof HTMLButtonElement && active.disabled)
    ) {
      heading.current?.focus();
    }
  }, [after]);

  function edit(userId: string, field: Field, value: string) {
    setDrafts((all) => ({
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

  /**
   * What was sent is saved: the row reads it (`withSaved`), and the field
   * shows it, unless typed again since.
   */
  function settle(userId: string, field: Field, sent: string, saved: RowSaved) {
    setKnown((all) => ({ ...all, [userId]: { ...all[userId], ...saved } }));
    setDrafts((all) => {
      const own = all[userId];
      if (own?.[field] !== sent) return all;
      const { [field]: _gone, ...rest } = own;
      return { ...all, [userId]: rest };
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

  /**
   * Saves the rows, one after the other, each through the person page's own
   * saves: what each sends is read first by the same rules
   * (`rowPlan`), and nothing goes for a row its reader may not change.
   */
  async function save(ids: readonly string[], fromDock: boolean) {
    if (busy) return;
    setBusy(true);
    const found: Record<string, Problems> = {};
    const whole: string[] = [];
    const numbers: { userId: string; previous: string | null }[] = [];
    let wages = 0;
    for (const id of ids) {
      const row = rows.find((one) => one.person.userId === id);
      if (!row) continue;
      const plan = rowPlan(row, drafts[id], data.today, data.closed);
      if (plan.kind === "none") continue;
      if (plan.kind === "invalid") {
        found[id] = problemWords(plan.problems);
        continue;
      }
      const own: Problems = {};
      if (plan.details) {
        const details = plan.details;
        const result = await attempt(() => setDetails(id, details), FAILED);
        if (result.ok) {
          numbers.push({ userId: id, previous: plan.previous });
          settle(id, "number", details.payrollNumber, {
            number: plan.saved.number,
          });
        } else {
          own.number = detailsWords(result);
        }
      }
      if (plan.wage) {
        const wage = plan.wage;
        const result = await attempt(() => setWage(id, wage), FAILED);
        if (result.ok) {
          wages += 1;
          if (plan.saved.wage) {
            settle(id, "wage", wage.amount, { wage: plan.saved.wage });
          }
        } else {
          own.wage = wageWords(result);
        }
      }
      if (own.number || own.wage) found[id] = own;
      else whole.push(id);
    }
    const failed = Object.keys(found).length;
    setProblems((all) => {
      const next = { ...all, ...found };
      for (const id of whole) delete next[id];
      return next;
    });
    setSaved((all) => new Set([...all, ...whole]));
    setBusy(false);
    const sentences = [
      whole.length > 0
        ? t("everyone.done", {
            count: whole.length,
            name: nameOfId(whole[0]),
          })
        : null,
      failed > 0 ? t("everyone.failed", { count: failed }) : null,
    ].filter((one) => one !== null);
    const undo = numbers.length > 0 && wages === 0 ? numbers : null;
    if (sentences.length > 0) {
      setToast({
        text: sentences.join(" "),
        stamp: new Date().toISOString(),
        undo,
        focusUndo: fromDock && failed === 0 && undo !== null,
      });
    }
    // The way back takes the keyboard itself when it is offered so.
    if (!(fromDock && failed === 0 && undo !== null)) {
      setAfter((last) => ({ stamp: last.stamp + 1, failed: failed > 0 }));
    }
  }

  /** The numbers before come back, through the same save, the rest as it is now. */
  async function undo(numbers: { userId: string; previous: string | null }[]) {
    setToast(null);
    setBusy(true);
    const found: Record<string, Problems> = {};
    for (const { userId, previous } of numbers) {
      const row = latest.current.find((one) => one.person.userId === userId);
      if (!row) continue;
      const result = await attempt(
        () => setDetails(userId, detailsFormOf(row.details, previous ?? "")),
        FAILED,
      );
      if (!result.ok) found[userId] = { number: detailsWords(result) };
      else {
        setKnown((all) => ({
          ...all,
          [userId]: { ...all[userId], number: previous },
        }));
      }
    }
    const failed = Object.keys(found).length;
    setProblems((all) => ({ ...all, ...found }));
    setSaved((all) => {
      const next = new Set(all);
      for (const { userId } of numbers) next.delete(userId);
      return next;
    });
    setBusy(false);
    setToast({
      text:
        failed > 0
          ? t("everyone.failed", { count: failed })
          : t("everyone.undone"),
      stamp: new Date().toISOString(),
      undo: null,
      focusUndo: false,
    });
    setAfter((last) => ({ stamp: last.stamp + 1, failed: failed > 0 }));
  }

  const onEnter = (userId: string) => (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void save([userId], false);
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
  const undoNumbers = toast?.undo ?? null;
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

  return (
    <PageBody className={pageGlowClass}>
      <NoteView month={data.month} kind="month" note={note} />
      <StatusToast
        message={toast?.text ?? null}
        stamp={toast?.stamp}
        action={
          undoNumbers
            ? {
                label: t("everyone.undo"),
                fullLabel: t("everyone.undoFull"),
                onClick: () => {
                  void undo(undoNumbers);
                },
              }
            : null
        }
        focusAction={toast?.focusUndo ?? false}
        onFocusLeave={() => heading.current?.focus()}
      />
      <PageHeader
        headingRef={heading}
        back={{ href: `${paths.pay}?month=${data.month}`, label: t("title") }}
        title={t("everyone.title")}
        subtitle={t("everyone.subtitle")}
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          headingLevel="h2"
          title={t("everyone.empty.title")}
          body={t("everyone.empty.body")}
          className="py-8"
        />
      ) : (
        <div ref={screen} className="flex flex-col gap-6">
          {/* What is missing, before anything is asked. */}
          {data.counts.noNumber > 0 || data.counts.noWage > 0 ? (
            <Card tone="accent" padding="lg">
              <ul className="flex flex-col gap-1 text-base text-ink">
                {data.counts.noNumber > 0 ? (
                  <li>
                    {t("beforePayroll.noNumber", {
                      count: data.counts.noNumber,
                    })}
                  </li>
                ) : null}
                {data.counts.noWage > 0 ? (
                  <li>
                    {t.rich("everyone.noWage", {
                      ltr,
                      count: data.counts.noWage,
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
      )}

      {editable ? (
        <>
          <div aria-hidden="true" className="h-28" />
          <FloatingDock>
            <DockButton
              icon={busy ? <Spinner /> : <Save />}
              disabled={!busy && changed.length === 0}
              aria-busy={busy || undefined}
              onClick={() => {
                if (busy) return;
                void save(
                  changed.map((row) => row.person.userId),
                  true,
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

/** A save's answer, or `failed` when it threw: nothing is sent again. */
async function attempt<R>(call: () => Promise<R>, failed: R): Promise<R> {
  try {
    return await call();
  } catch {
    return failed;
  }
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
      label={t("everyone.columns.number")}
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
          label={t("everyone.columns.wage")}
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
 * the person, its column saying the rest.
 */
function InputField({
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
