"use client";

import { WEEKDAY_KEYS } from "@domain/availability-form";
import {
  MAX_PEOPLE_ON_A_SHIFT,
  newStaffingKey,
  type ShiftPattern,
  shiftPattern,
} from "@domain/staffing";
import { Button } from "@ui/button";
import { ChoiceMenu } from "@ui/choice-menu";
import { cn } from "@ui/cn";
import { DayToggles } from "@ui/day-toggles";
import { FieldGroup, GroupedField } from "@ui/field-group";
import { FieldRow, rowPillInputClass } from "@ui/field-row";
import { focusFirst, inViewWhenFocused } from "@ui/focus-after";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { Sheet } from "@ui/sheet";
import { Stepper } from "@ui/stepper";
import { ltrInputClass } from "@ui/text-field";
import { UndoRow } from "@ui/undo-row";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { groupRow, refusalArrived } from "./editor-focus";
import { NO_DEPARTMENT } from "./positions-editor";
import { useSheetReturn } from "./use-sheet-return";

const SHIFTS_MAX = 30;
const NAME_MAX = 40;
const NEEDED_MAX = MAX_PEOPLE_ON_A_SHIFT;

/** A new shift's first values: nothing here is about any kind of business. */
const blank = (): ShiftPattern => ({
  key: newStaffingKey("shift"),
  name: "",
  days: [0, 1, 2, 3, 4],
  start: "08:00",
  end: "16:00",
  needed: 1,
});

/**
 * The shifts every new week starts from. Each row says what it is at a glance,
 * and opens a sheet to change it. Weeks already saved keep their own shifts.
 * Removing one closes its sheet onto the removal's "ביטול", which says what
 * went; undone, the focus is back on the shift's row, and on "ביטול" again
 * when that undo was refused and took the row away; the removal refused, on
 * the shift's row, back in its place, and only then is the refusal said
 * (accessibility, part 8). Where the business has departments, a shift may
 * be for one (departments D1): everyone on it is recorded there.
 */
export function ShiftsEditor({
  title,
  hint,
  shifts,
  departments,
  disabled,
  onChange,
  sayRefusal,
}: {
  title: string;
  hint: string | undefined;
  shifts: ShiftPattern[];
  /** The business's live departments, in their order. */
  departments: readonly { key: string; name: string }[];
  disabled: boolean;
  /**
   * Saves the list; says whether it saved. With `hold`, what a refusal says
   * waits for `sayRefusal`.
   */
  onChange: (next: ShiftPattern[], hold?: boolean) => Promise<boolean>;
  /** Says the refusal held back (`hold`): the focus is where it goes now. */
  sayRefusal: () => void;
}) {
  const t = useTranslations("app.manage.shifts");
  const tDays = useTranslations("days");
  const [open, setOpen] = useState(false);
  // Kept while the sheet slides away, so it doesn't empty as it leaves.
  const [editing, setEditing] = useState<{
    shift: ShiftPattern;
    isNew: boolean;
    failed: boolean;
  } | null>(null);
  // The way back of the last removal; `refused` when it is there again
  // because its undo didn't save.
  const [removed, setRemoved] = useState<{
    shift: ShiftPattern;
    index: number;
    refused: boolean;
  } | null>(null);
  const back = useSheetReturn();
  // The rows, for the one "ביטול" puts back.
  const group = useRef<HTMLDivElement>(null);
  // Its undo refused, the shift it brought back goes again, with the focus
  // that row had: "ביטול", there again, takes a focus lost as it is drawn,
  // before its row would say its words, so its focus says them once. Where
  // the person went on meanwhile, or with the row still there, the focus
  // stays, and the row says itself. Once for each refusal (a new `removed`
  // each time): the screen shown again from a hidden <Activity> leaves the
  // focus where it is.
  const refocused = useRef<typeof removed>(null);
  useLayoutEffect(() => {
    if (refusalArrived(refocused, removed?.refused ? removed : null, false)) {
      focusFirst([back.undoButton.current], { title: false });
    }
  }, [removed, back.undoButton]);
  // A removal refused once its sheet had gone: its "ביטול", gone in this
  // drawing while it held the focus, gives it to the shift's row (its
  // `focusAfter`, queued as it went, a moment after this drawing), and only
  // then is the refusal said, queued after that move: said before it, the
  // move would cut it off. Once for each refusal (a new one each time).
  const [goneRefusal, setGoneRefusal] = useState<{ index: number } | null>(
    null,
  );
  const saidGone = useRef<typeof goneRefusal>(null);
  useLayoutEffect(() => {
    if (refusalArrived(saidGone, goneRefusal, false)) {
      queueMicrotask(sayRefusal);
    }
  }, [goneRefusal, sayRefusal]);

  const daysOf = (days: number[]) =>
    days.length === 7
      ? t("everyDay")
      : [...days]
          .sort((a, b) => a - b)
          .map((day) => tDays(`${WEEKDAY_KEYS[day] ?? "sun"}.short`))
          .join(" ");

  /** The shift's department, while the business still has it. */
  const departmentName = (shift: ShiftPattern) =>
    departments.find((department) => department.key === shift.department)?.name;

  function show(shift: ShiftPattern, isNew: boolean) {
    back.opening();
    setEditing({ shift, isNew, failed: false });
    setOpen(true);
  }

  async function saveShift(shift: ShiftPattern) {
    const known = shifts.some((other) => other.key === shift.key);
    setOpen(false);
    const saved = await onChange(
      known
        ? shifts.map((other) => (other.key === shift.key ? shift : other))
        : [...shifts, shift],
    );
    if (saved) {
      setRemoved(null);
      return;
    }
    // Nothing typed is lost: the sheet comes back with it.
    setEditing({ shift, isNew: !known, failed: true });
    setOpen(true);
  }

  async function removeShift(key: string) {
    const index = shifts.findIndex((shift) => shift.key === key);
    const shift = shifts[index];
    setOpen(false);
    if (!shift) return;
    const removal = back.removing();
    const before = removed;
    setRemoved({ shift, index, refused: false });
    // A refusal is said once the focus is back on the shift's row.
    const saved = await onChange(
      shifts.filter((other) => other.key !== key),
      true,
    );
    if (saved) return;
    // Refused: the shift is back, and an earlier removal's way back if there
    // was one. A sheet still closing gives the focus to the shift's row,
    // not to that "ביטול", and the refusal is said once it has; a sheet
    // gone already, the "ביטול" that goes gives it, and the refusal is said
    // after that (`goneRefusal`).
    if (!back.kept(removal, () => groupRow(group.current, index), sayRefusal)) {
      setGoneRefusal({ index });
    }
    setRemoved(before);
  }

  async function undo() {
    if (!removed) return;
    const { shift, index } = removed;
    setRemoved(null);
    if (shifts.some((other) => other.key === shift.key)) return;
    const next = [...shifts];
    next.splice(index, 0, shift);
    if (!(await onChange(next))) setRemoved({ shift, index, refused: true });
  }

  return (
    <PageSection title={title} headingRef={back.heading}>
      <ListGroup ref={group}>
        {shifts.length === 0 ? (
          <p className="px-4 py-3.5 text-ink-2">
            {t(disabled ? "emptyViewOnly" : "empty")}
          </p>
        ) : null}
        {shifts.map((shift) => {
          const summary = (
            <>
              {daysOf(shift.days)}
              {" · "}
              <span dir="ltr">
                {shift.start}–{shift.end}
              </span>
              {" · "}
              {t("people", { count: shift.needed })}
              {departmentName(shift) ? ` · ${departmentName(shift)}` : null}
            </>
          );
          return disabled ? (
            <ListRow key={shift.key} title={shift.name} subtitle={summary} />
          ) : (
            <ListRow
              key={shift.key}
              title={shift.name}
              subtitle={summary}
              onClick={() => show(shift, false)}
            />
          );
        })}
        {disabled || shifts.length >= SHIFTS_MAX ? null : (
          <ListRow
            leading={<Plus />}
            title={t("add")}
            onClick={() => show(blank(), true)}
          />
        )}
      </ListGroup>
      {removed ? (
        <UndoRow
          // Each removal a row of its own.
          key={removed.shift.key}
          message={t("removed", { name: removed.shift.name })}
          onUndo={undo}
          // The sheet closes onto it, and its focus says it. There again
          // after a refused undo, it says itself unless it took the focus.
          quiet={!removed.refused}
          buttonRef={back.undoButton}
          // Undone, the shift is back in its place, maybe above this row:
          // its row takes the focus, brought into view.
          focusAfter={() => [
            inViewWhenFocused(groupRow(group.current, removed.index)),
            back.heading.current,
          ]}
        />
      ) : null}
      {hint ? <p className="px-1 text-ink-2 text-sm">{hint}</p> : null}
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={editing?.isNew ? t("newTitle") : editing?.shift.name}
        closeLabel={t("close")}
        returnFocus={back.returnFocus}
      >
        {editing ? (
          <ShiftForm
            key={editing.shift.key}
            shift={editing.shift}
            isNew={editing.isNew}
            departments={departments}
            failed={editing.failed}
            onSave={saveShift}
            onRemove={() => removeShift(editing.shift.key)}
          />
        ) : null}
      </Sheet>
    </PageSection>
  );
}

type Problem = "name" | "days" | "needed" | "time" | "times";

function ShiftForm({
  shift,
  isNew,
  departments,
  failed,
  onSave,
  onRemove,
}: {
  shift: ShiftPattern;
  isNew: boolean;
  departments: readonly { key: string; name: string }[];
  /** The sheet came back because saving this failed. */
  failed: boolean;
  onSave: (shift: ShiftPattern) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("app.manage.shifts");
  const tDays = useTranslations("days");
  const id = useId();
  const [name, setName] = useState(shift.name);
  const [days, setDays] = useState(shift.days);
  const [start, setStart] = useState(shift.start);
  const [end, setEnd] = useState(shift.end);
  const [needed, setNeeded] = useState(String(shift.needed));
  // A department the business no longer has counts as none.
  const [department, setDepartment] = useState(
    departments.find((d) => d.key === shift.department)?.key ?? NO_DEPARTMENT,
  );
  const departmentShown =
    departments.find((d) => d.key === department)?.name ?? t("noDepartment");
  const [problem, setProblem] = useState<Problem | null>(null);

  function submit() {
    const parsed = shiftPattern.safeParse({
      key: shift.key,
      name,
      days,
      start,
      end,
      needed: Number(needed),
      ...(department === NO_DEPARTMENT ? {} : { department }),
    });
    if (parsed.success) {
      onSave(parsed.data);
      return;
    }
    // An issue with no field is the two times being the same.
    const field = parsed.error.issues[0]?.path[0];
    setProblem(
      field === "name" || field === "days" || field === "needed"
        ? field
        : field === "start" || field === "end"
          ? "time"
          : "times",
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <FieldGroup className="bg-elevated">
        <GroupedField
          label={t("name")}
          value={name}
          maxLength={NAME_MAX}
          error={problem === "name" ? t("problem.name") : undefined}
          onChange={(event) => {
            setName(event.target.value);
            setProblem(null);
          }}
        />
        <FieldRow label={t("start")} htmlFor={`${id}-start`}>
          <input
            id={`${id}-start`}
            type="time"
            dir="ltr"
            value={start}
            aria-invalid={
              problem === "times" || problem === "time" || undefined
            }
            className={cn(rowPillInputClass, ltrInputClass)}
            onChange={(event) => {
              setStart(event.target.value);
              setProblem(null);
            }}
          />
        </FieldRow>
        <FieldRow
          label={t("end")}
          htmlFor={`${id}-end`}
          hint={start && end && end < start ? t("nextDay") : undefined}
        >
          <input
            id={`${id}-end`}
            type="time"
            dir="ltr"
            value={end}
            aria-invalid={
              problem === "times" || problem === "time" || undefined
            }
            className={cn(rowPillInputClass, ltrInputClass)}
            onChange={(event) => {
              setEnd(event.target.value);
              setProblem(null);
            }}
          />
        </FieldRow>
        <FieldRow label={t("needed")} htmlFor={`${id}-needed`}>
          <Stepper
            id={`${id}-needed`}
            value={needed}
            min={1}
            max={NEEDED_MAX}
            invalid={problem === "needed"}
            decreaseLabel={t("fewer")}
            increaseLabel={t("more")}
            onValueChange={(value) => {
              setNeeded(value);
              setProblem(null);
            }}
          />
        </FieldRow>
        {departments.length > 0 ? (
          <FieldRow label={t("department")} hint={t("departmentHint")}>
            <ChoiceMenu
              label={`${t("department")}: ${departmentShown}`}
              value={department}
              options={[
                { key: NO_DEPARTMENT, label: t("noDepartment") },
                ...departments.map((d) => ({ key: d.key, label: d.name })),
              ]}
              // A long department wraps, and leaves the hint its room.
              className="max-w-40 px-2 text-start [&_svg]:shrink-0"
              onChange={setDepartment}
            />
          </FieldRow>
        ) : null}
      </FieldGroup>

      <DayToggles
        legend={t("days")}
        value={days}
        onChange={(next) => {
          setProblem(null);
          setDays(next);
        }}
        days={WEEKDAY_KEYS.map((day) => ({
          short: tDays(`${day}.short`),
          long: tDays(`${day}.long`),
        }))}
      />

      {problem && problem !== "name" ? (
        <p role="alert" className="px-2 font-medium text-danger">
          {t(`problem.${problem}`)}
        </p>
      ) : failed ? (
        <p role="alert" className="px-2 font-medium text-danger">
          {t("notSaved")}
        </p>
      ) : null}

      <Button size="lg" onClick={submit}>
        {t(isNew ? "create" : "save")}
      </Button>
      {isNew ? null : (
        <Button
          size="lg"
          variant="ghost"
          className="text-danger"
          onClick={onRemove}
        >
          {t("remove")}
        </Button>
      )}
    </div>
  );
}
