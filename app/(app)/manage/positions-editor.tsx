"use client";

import {
  newStaffingKey,
  type Position,
  positions as positionsSchema,
} from "@domain/staffing";
import { ChoiceMenu } from "@ui/choice-menu";
import { firstOnScreen, focusLost, inViewWhenFocused } from "@ui/focus-after";
import { IconButton } from "@ui/icon-button";
import { ListGroup } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { UndoRow } from "@ui/undo-row";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useRef, useState } from "react";
import { byAttribute } from "./editor-focus";

const NAME_MAX = 40;
const POSITIONS_MAX = 30;

/** The menu's "no department": never a department's key, which starts with a letter. */
export const NO_DEPARTMENT = "-";

/** The attribute each position's remove button carries: its key. */
const POSITION_REMOVE = "data-position-remove";

const rowClass =
  "relative flex min-h-[3.25rem] items-center gap-1 ps-4 pe-1.5 not-first:before:absolute not-first:before:start-4 not-first:before:end-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-['']";
const inputClass =
  "min-h-11 w-full min-w-0 rounded-[10px] bg-transparent text-md text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-accent";

/**
 * The jobs people do at this business, in its own words. Each is a name to type
 * over, and a person keeps their shift when the job they had on it goes. Whatever
 * doesn't save comes back as it was, with the way back still there. The
 * remove button goes with its row, so "ביטול" takes the focus as it appears;
 * undone, the focus is on the position's remove button again, not its name,
 * a field a phone would open its keyboard for (accessibility, part 8).
 * Where the business has departments, each position may be in one
 * (departments D1): its people's shifts and hours are recorded there unless
 * the shift has a department of its own.
 */
export function PositionsEditor({
  title,
  hint,
  positions,
  departments,
  disabled,
  onChange,
}: {
  title: string;
  hint: string | undefined;
  positions: Position[];
  /** The business's live departments, in their order. */
  departments: readonly { key: string; name: string }[];
  disabled: boolean;
  /** Saves the list; says whether it saved. */
  onChange: (next: Position[]) => Promise<boolean>;
}) {
  const t = useTranslations("app.manage.positions");
  const [name, setName] = useState("");
  // The name someone tried that another position already has.
  const [taken, setTaken] = useState<string | null>(null);
  // The way back of the last removal; `focus` when its "ביטול" takes the
  // focus as it appears, `quiet` when it was up already and nothing says it
  // again as it appears (no news).
  const [removed, setRemoved] = useState<{
    position: Position;
    index: number;
    focus: boolean;
    quiet: boolean;
  } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const named = (text: string, except?: string) =>
    positions.some(
      (position) =>
        position.key !== except &&
        position.name.toLowerCase() === text.toLowerCase(),
    );

  async function add(event: FormEvent) {
    event.preventDefault();
    const text = name.trim();
    if (!text) return;
    if (named(text)) {
      setTaken(text);
      return;
    }
    const next = [
      ...positions,
      { key: newStaffingKey("position"), name: text },
    ];
    if (!positionsSchema.safeParse(next).success) return;
    setName("");
    setTaken(null);
    if (await onChange(next)) setRemoved(null);
    else setName((current) => current || text);
  }

  /** The position's department, while the business still has it. */
  const departmentOf = (position: Position) =>
    departments.find((department) => department.key === position.department);

  function setDepartment(position: Position, key: string) {
    if (key === (departmentOf(position)?.key ?? NO_DEPARTMENT)) return;
    void onChange(
      positions.map((other) =>
        other.key !== position.key
          ? other
          : key === NO_DEPARTMENT
            ? { key: other.key, name: other.name }
            : { ...other, department: key },
      ),
    );
  }

  const departmentOptions = [
    { key: NO_DEPARTMENT, label: t("noDepartment") },
    ...departments.map((department) => ({
      key: department.key,
      label: department.name,
    })),
  ];

  /** False when the name stays as it was. */
  function rename(position: Position, text: string): boolean {
    const clean = text.trim();
    if (!clean || clean === position.name) return false;
    if (named(clean, position.key)) {
      setTaken(clean);
      return false;
    }
    setTaken(null);
    void onChange(
      positions.map((other) =>
        other.key === position.key ? { ...other, name: clean } : other,
      ),
    );
    return true;
  }

  /**
   * Its trash button goes with its row: "ביטול" takes the focus. Refused,
   * the position is back, and so is the earlier way back, which takes no
   * focus (this one's row, going, gives it back to the trash button) and
   * says nothing as it appears: it was up already, about another position.
   */
  async function remove(index: number) {
    const position = positions[index];
    if (!position) return;
    const before = removed;
    setRemoved({ position, index, focus: true, quiet: false });
    const saved = await onChange(positions.filter((_, at) => at !== index));
    if (!saved) setRemoved(before && { ...before, focus: false, quiet: true });
  }

  /**
   * Refused, the position goes again, and its way back is there again: its
   * "ביטול" takes the focus only from the trash button about to go, or when
   * nothing has it, never from where the person went on meanwhile.
   */
  async function undo() {
    if (!removed) return;
    const { position, index } = removed;
    setRemoved(null);
    if (positions.some((other) => other.key === position.key)) return;
    const next = [...positions];
    next.splice(index, 0, position);
    if (await onChange(next)) return;
    const onTrash =
      document.activeElement?.matches(
        byAttribute(POSITION_REMOVE, position.key),
      ) === true;
    setRemoved({
      position,
      index,
      focus: focusLost() || onTrash,
      quiet: false,
    });
  }

  return (
    <PageSection title={title} headingRef={heading}>
      <ListGroup>
        {positions.length === 0 ? (
          <p className="px-4 py-3.5 text-ink-2">
            {t(disabled ? "emptyViewOnly" : "empty")}
          </p>
        ) : null}
        {positions.map((position, index) => (
          <div key={position.key} className={rowClass}>
            <input
              // Back to the stored name after a failed save.
              key={position.name}
              aria-label={t("nameOf", { name: position.name })}
              defaultValue={position.name}
              maxLength={NAME_MAX}
              disabled={disabled}
              className={inputClass}
              onBlur={(event) => {
                if (!rename(position, event.target.value)) {
                  event.target.value = position.name;
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
            {departments.length === 0 ? null : disabled ? (
              <span className="min-w-0 max-w-[50%] pe-3 text-start font-medium text-ink-2">
                {departmentOf(position)?.name ?? t("noDepartment")}
              </span>
            ) : (
              <ChoiceMenu
                label={t("departmentOf", {
                  name: position.name,
                  department: departmentOf(position)?.name ?? t("noDepartment"),
                })}
                value={departmentOf(position)?.key ?? NO_DEPARTMENT}
                options={departmentOptions}
                // A long department wraps, and the name keeps half the row.
                className="min-w-0 max-w-[50%] px-2 text-start [&_svg]:shrink-0"
                onChange={(key) => setDepartment(position, key)}
              />
            )}
            {disabled ? null : (
              <IconButton
                label={t("remove", { name: position.name })}
                icon={<Trash2 />}
                className="text-ink-2"
                // Found again by its key once "ביטול" brings it back
                // (POSITION_REMOVE).
                data-position-remove={position.key}
                onClick={() => remove(index)}
              />
            )}
          </div>
        ))}
        {disabled || positions.length >= POSITIONS_MAX ? null : (
          <form onSubmit={add} className={rowClass}>
            <input
              aria-label={t("newName")}
              placeholder={t("newName")}
              value={name}
              maxLength={NAME_MAX}
              aria-invalid={taken !== null || undefined}
              className={inputClass}
              onChange={(event) => {
                setName(event.target.value);
                setTaken(null);
              }}
            />
            <IconButton
              type="submit"
              label={t("add")}
              icon={<Plus />}
              variant="secondary"
              disabled={!name.trim()}
            />
          </form>
        )}
      </ListGroup>
      {taken ? (
        <p role="alert" className="px-1 text-danger text-sm">
          {t("taken", { name: taken })}
        </p>
      ) : null}
      {removed ? (
        <UndoRow
          // Each removal a row of its own: another while this one is up
          // takes the focus again.
          key={removed.position.key}
          message={t("removed", { name: removed.position.name })}
          onUndo={undo}
          // The row went with the button pressed (`focus`).
          autoFocus={removed.focus}
          quiet={removed.quiet}
          // Undone, the position is back where it was, maybe far above this
          // row: its remove button takes the focus, brought into view.
          focusAfter={() => [
            inViewWhenFocused(
              firstOnScreen([
                byAttribute(POSITION_REMOVE, removed.position.key),
              ]),
            ),
            heading.current,
          ]}
        />
      ) : null}
      {hint ? <p className="px-1 text-ink-2 text-sm">{hint}</p> : null}
      {departments.length > 0 ? (
        <p className="px-1 text-ink-2 text-sm">{t("departmentHint")}</p>
      ) : null}
    </PageSection>
  );
}
