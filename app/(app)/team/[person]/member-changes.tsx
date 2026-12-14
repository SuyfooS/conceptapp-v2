"use client";

import type { Role } from "@domain/modules";
import { namedOnPayRole, type PayRole } from "@domain/payroll-access";
import type { AddressForm } from "@domain/profile";
import { type NamedRole, namedRoleName } from "@domain/role-access";
import {
  type LeftCounts,
  leavesStaff,
  type RoleChoice,
  roleChangeClears,
  roleChoiceKey,
  sameRoleChoice,
} from "@domain/team";
import { Button } from "@ui/button";
import { Card, CardText, CardTitle } from "@ui/card";
import { ChoiceList, ChoiceRow } from "@ui/choice-row";
import { useConfirm } from "@ui/confirm-dialog";
import { arrived, firstOnScreen, focusFirst } from "@ui/focus-after";
import { ListGroup, ListRow } from "@ui/list-row";
import { Sheet } from "@ui/sheet";
import { StatusToast } from "@ui/status-toast";
import { UndoRow } from "@ui/undo-row";
import { Clock, UserMinus } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  type RefObject,
  use,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type HeldTimer, heldTimer } from "../../held-timer";
import { HOLD_MS, useHeldWrite } from "../../use-held-write";
import type {
  MemberChangeActions,
  MemberChangeResult,
  TeamChangeActionFailure,
} from "../team-change-types";
import { markTeamChanged } from "../team-freshness";

/** What the person's page knows to change their place on the team. */
export type MemberChangesData = {
  personId: string;
  /** Their name as the page shows it, or the words for none. */
  name: string;
  /** Their first name, for the sentences that address them. */
  first: string;
  /** How the app writes about them, for the ICU `select`s. */
  form: AddressForm;
  /** Their role, and the role the business named that they hold, if any. */
  role: RoleChoice;
  /**
   * The roles the viewer gives (`invitableRoles`), built-in and named (the
   * roles plan's R11b): only these can they change the person to. A named
   * role they hold that the viewer doesn't give is shown too, as theirs,
   * and a change away from it is held for its undo, as changing back would
   * be refused.
   */
  roles: RoleChoice[];
  /**
   * The roles the business named on a role the viewer gives that hold what
   * they don't (`namedRolesBeyond`): shown in the sheet but not offered, as
   * an owner's to give, as a role that holds pay is.
   */
  beyond: RoleChoice[];
  /**
   * The names of the named roles among `roles`, `beyond` and theirs; never
   * what each holds (`namedRoleShown`).
   */
  namedRoles: NamedRole[];
  /**
   * The roles only an owner gives here (`ownerOnlyRoles`: those that hold
   * pay), for a viewer who isn't one: shown in the sheet but not offered,
   * and a change away from one is held for its undo, as changing back would
   * be refused.
   */
  ownerOnly: Role[];
  /**
   * Who sees pay, for an owner where pay access is in use: the roles given
   * it and whether the person was given it personally. A role the business
   * named never sees it by role (the roles plan's R11e), so a change to one
   * built on a role given it, for someone without their own access, says
   * so before it is made. Null for anyone else.
   */
  pay: { roles: readonly PayRole[]; personal: boolean } | null;
  /** Their shifts still to start, in published weeks and in drafts. */
  ahead: Pick<LeftCounts, "shifts" | "drafts">;
  /**
   * On the clock now: they can't leave the team or the staff until they
   * clock out. Null when the viewer doesn't read the team's hours: the page
   * then says so before the change, which the database refuses meanwhile.
   */
  clockedIn: boolean | null;
  /** Their hours on the clock, said while they are clocked in. */
  clockHref: string | null;
  /** Where the screen leads once they are off the team. */
  teamHref: string;
  scheduleHref: string;
};

/** What is held for its undo: their removal, or a role change that clears. */
type Held =
  | { kind: "remove" }
  | { kind: "role"; from: RoleChoice; to: RoleChoice };

/**
 * The roles the sheet shows: those the viewer gives, those named on a role
 * they give that only an owner gives (`beyond`), and the person's own where
 * it is neither, each after the roles built on the same one.
 */
function shownRoles(data: MemberChangesData): RoleChoice[] {
  const shown = [...data.roles];
  for (const choice of [...data.beyond, data.role]) {
    if (shown.some((given) => sameRoleChoice(given, choice))) continue;
    const last = shown.findLastIndex((given) => given.role === choice.role);
    shown.splice(last + 1, 0, choice);
  }
  return shown;
}

/** Whether changing back to `choice` would be refused: an owner's to give. */
function ownersAlone(data: MemberChangesData, choice: RoleChoice): boolean {
  if (choice.namedRole === null) return data.ownerOnly.includes(choice.role);
  return !data.roles.some((given) => sameRoleChoice(given, choice));
}

/** A role's name on the screen: a named one by its own, else in the business's words. */
function useRoleName(data: Pick<MemberChangesData, "namedRoles">) {
  const tRoles = useTranslations("app.team.roles");
  const locale = useLocale();
  return (choice: RoleChoice): string => {
    const named = data.namedRoles.find((role) => role.id === choice.namedRole);
    return named ? namedRoleName(named, locale) : tRoles(choice.role);
  };
}

/**
 * on: on the team as the screen shows them; sending: their removal is on its
 * way, past undoing; removed: off the team, with what came off them.
 */
type Phase = "on" | "sending" | "removed";

/**
 * A role change's way back. `key` is what it undoes (the role it gave), so
 * another change while it is up is a row of its own (UndoRow's `key`).
 */
type Undo = { key: string; message: string; run: () => void };

/** Why the last change was not made, and whether it was the removal. */
type Refusal = { failure: TeamChangeActionFailure; removal: boolean };

type ChangesValue = {
  data: MemberChangesData;
  /** Their role as the screen shows it, a held change included. */
  role: RoleChoice;
  phase: Phase;
  left: LeftCounts | null;
  failure: TeamChangeActionFailure | null;
  /**
   * The last refusal, when it was the removal's: "הסרה מהצוות" takes the
   * focus back as it arrives. Each refusal a new one.
   */
  removalRefusal: Refusal | null;
  /** A removal waits for its undo. */
  removing: boolean;
  /** Something waits for its undo: the role row waits too. */
  holding: boolean;
  /** The undo of a role change, written or held. */
  roleUndo: Undo | null;
  busy: boolean;
  choose: (to: RoleChoice) => Promise<boolean>;
  remove: () => void;
  undoRemoval: () => void;
  toast: { text: string; stamp: string } | null;
  /** "הסרה מהצוות": the focus comes back to it after "ביטול", or a refusal. */
  removeButton: RefObject<HTMLButtonElement | null>;
  /** "תפקיד", as last pressed: the focus comes back to it. */
  roleRow: RefObject<HTMLButtonElement | null>;
  keepRoleRow: (row: HTMLButtonElement) => void;
  /** The role change's "ביטול": its sheet closes onto it. */
  roleUndoButton: RefObject<HTMLButtonElement | null>;
  /** The removal's "ביטול" is being reached: the held removal waits. */
  removalWaits: (waiting: boolean) => void;
  /** The role change's "ביטול" is being reached: its write, or its undo, waits. */
  roleUndoWaits: (waiting: boolean) => void;
};

const ChangesContext = createContext<ChangesValue | null>(null);

const settle = (run: Promise<MemberChangeResult>) =>
  run.catch(() => ({ ok: false, failure: "failed" }) as const);

/**
 * Taking someone off the team and changing their role, on their page, for an
 * editor of the team who may (Orel, 14 November 2026: whoever invites to a
 * role removes from it and changes to it). Removing hides what the page
 * offers at once and holds the write for "ביטול", as the access screen holds
 * a removal (`useHeldWrite`); once written, the page says what came off them
 * and leads back to the team. A role change that changing back can't undo
 * (`roleChangeClears`: leaving the staff, or becoming an owner; or, for
 * someone other than an owner, leaving a role that holds pay, which only an
 * owner gives back, or a named role that holds more than the viewer, the
 * roles plan's R11b) is held the same way; any other is written at once,
 * and its undo is the change back.
 * The parts below read this state; without it they draw nothing.
 */
export function MemberChangesState({
  data,
  actions,
  children,
}: {
  data: MemberChangesData;
  actions: MemberChangeActions;
  children: ReactNode;
}) {
  const t = useTranslations("app.team.changes");
  const roleName = useRoleName(data);
  const [dialog, ask] = useConfirm();
  // The role as the server has it, and as the screen shows it.
  const [seen, setSeen] = useState(data.role);
  const [role, setRole] = useState(data.role);
  if (!sameRoleChoice(data.role, seen)) {
    setSeen(data.role);
    setRole(data.role);
  }
  const [phase, setPhase] = useState<Phase>("on");
  const [left, setLeft] = useState<LeftCounts | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);
  const [roleUndo, setRoleUndo] = useState<Undo | null>(null);
  // The undo of a written change waits as a held write does, and stops
  // with it while its "ביטול" is being reached.
  const undoTimer = useRef<HeldTimer | null>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const roleRow = useRef<HTMLButtonElement>(null);
  const roleUndoButton = useRef<HTMLButtonElement>(null);
  const [toast, setToast] = useState<{ text: string; stamp: string } | null>(
    null,
  );

  function clearUndo() {
    undoTimer.current?.clear();
    undoTimer.current = null;
    setRoleUndo(null);
  }
  function showUndo(next: Undo) {
    clearUndo();
    setRoleUndo(next);
    undoTimer.current = heldTimer(HOLD_MS, () => {
      undoTimer.current = null;
      setRoleUndo((now) => (now === next ? null : now));
    });
  }

  const held = useHeldWrite<Held>(async (value) => {
    if (value.kind === "remove") {
      setPhase("sending");
      const result = await settle(actions.remove(data.personId));
      if (result.ok) {
        // Nothing was revalidated, so this page keeps the card below; the
        // Team screen reads its list again when shown next.
        markTeamChanged();
        setLeft(result.left);
        setPhase("removed");
      } else {
        setPhase("on");
        setRefusal({ failure: result.failure, removal: true });
      }
      return;
    }
    // Sent: its undo goes with it.
    setRoleUndo(null);
    const result = await settle(
      actions.setRole(data.personId, value.to, value.from),
    );
    if (!result.ok) {
      setRole(value.from);
      setRefusal({ failure: result.failure, removal: false });
    }
  });

  /**
   * Gives them `to`: held for its undo when changing back can't undo it,
   * else written now with the change back as its undo. Whether the sheet
   * may close.
   */
  async function choose(to: RoleChoice): Promise<boolean> {
    const from = role;
    if (sameRoleChoice(to, from) || busy) return sameRoleChoice(to, from);
    // Making someone an owner, or an owner no longer one, is critical (Orel,
    // 14 December 2026): an owner holds everything, pay and roles included.
    if (to.role === "owner" || from.role === "owner") {
      const yes = await ask({
        title: t("confirmOwner.title", {
          name: data.name,
          role: roleName(to),
        }),
        body:
          to.role === "owner"
            ? t("confirmOwner.give", { name: data.name })
            : t("confirmOwner.take", { name: data.name }),
        confirm: t("confirmOwner.yes"),
        cancel: t("confirmOwner.no"),
        tone: to.role === "owner" ? "accent" : "danger",
      });
      if (!yes) return false;
    }
    setRefusal(null);
    clearUndo();
    // Changing back to a role that holds pay, or a named role that holds
    // more than the viewer, is an owner's: its undo only keeps the write
    // from going.
    if (roleChangeClears(from.role, to.role) || ownersAlone(data, from)) {
      setRole(to);
      held.hold({ kind: "role", from, to });
      setRoleUndo({
        key: roleChoiceKey(to),
        message: t("roleChanged", { name: data.name, role: roleName(to) }),
        run: () => {
          if (held.release()) setRole(from);
          setRoleUndo(null);
        },
      });
      return true;
    }
    setBusy(true);
    const result = await settle(actions.setRole(data.personId, to, from));
    setBusy(false);
    if (!result.ok) {
      setRefusal({ failure: result.failure, removal: false });
      return false;
    }
    setRole(to);
    showUndo({
      key: roleChoiceKey(to),
      message: t("roleChanged", { name: data.name, role: roleName(to) }),
      run: () => void changeBack(from, to),
    });
    return true;
  }

  /** The undo of a role change already written: the change back. */
  async function changeBack(from: RoleChoice, to: RoleChoice) {
    clearUndo();
    setRole(from);
    const result = await settle(actions.setRole(data.personId, from, to));
    if (!result.ok) {
      setRole(to);
      setRefusal({ failure: result.failure, removal: false });
      return;
    }
    setToast({
      text: t("roleBack", { name: data.name, role: roleName(from) }),
      stamp: new Date().toISOString(),
    });
  }

  async function remove() {
    if (phase !== "on") return;
    // Critical (Orel, 14 December 2026): asked once on screen, then held for
    // its undo as before.
    const yes = await ask({
      title: t("confirmRemove.title", { name: data.name }),
      body: t("removeHint", { name: data.first, form: data.form }),
      confirm: t("confirmRemove.yes"),
      cancel: t("confirmRemove.no"),
      tone: "danger",
    });
    if (!yes || phase !== "on") return;
    setRefusal(null);
    clearUndo();
    held.hold({ kind: "remove" });
  }

  function undoRemoval() {
    const value = held.release();
    if (value?.kind !== "remove") return;
    setPhase("on");
  }

  function keepRoleRow(row: HTMLButtonElement) {
    roleRow.current = row;
  }

  function removalWaits(waiting: boolean) {
    if (held.held?.kind !== "remove") return;
    if (waiting) held.pause();
    else held.resume();
  }

  // Only one is ever offered: a held change's write, or a written one's undo.
  function roleUndoWaits(waiting: boolean) {
    const role = held.held?.kind === "role";
    if (waiting) {
      if (role) held.pause();
      undoTimer.current?.pause();
    } else {
      if (role) held.resume();
      undoTimer.current?.resume();
    }
  }

  // Leaving the screen: the held write goes (`useHeldWrite`), and the undo
  // of a written change with it, so none comes back that can't undo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on leaving
  useLayoutEffect(() => () => clearUndo(), []);

  const removing = held.held?.kind === "remove";
  return (
    <>
      {dialog}
      <ChangesContext
        value={{
          data,
          role,
          phase,
          left,
          failure: refusal?.failure ?? null,
          removalRefusal: refusal?.removal === true ? refusal : null,
          removing,
          holding: held.held !== null,
          roleUndo,
          busy,
          choose,
          remove,
          undoRemoval,
          toast,
          removeButton,
          roleRow,
          keepRoleRow,
          roleUndoButton,
          removalWaits,
          roleUndoWaits,
        }}
      >
        {children}
      </ChangesContext>
    </>
  );
}

/**
 * Their role as the screen shows it, a change held for its undo included,
 * and whether something waits for one: for what follows the role before the
 * page is read again (the name row, gone for an owner). Null outside
 * `MemberChangesState`.
 */
export function useShownRole(): { role: RoleChoice; holding: boolean } | null {
  const value = use(ChangesContext);
  return value ? { role: value.role, holding: value.holding } : null;
}

/** What the page offers while the person is on the team; nothing once off it. */
export function WhileOnTeam({ children }: { children: ReactNode }) {
  const value = use(ChangesContext);
  if (value && (value.removing || value.phase !== "on")) return null;
  return children;
}

/**
 * "תפקיד" with their role, which opens the sheet to change it: a row for a
 * grouped list (`TeamPlace`), its sheet after it. None with fewer than two
 * roles to show.
 */
export function MemberRoleRow() {
  const value = use(ChangesContext);
  const t = useTranslations("app.team.changes");
  const [open, setOpen] = useState(false);
  // A change was made in this opening: the sheet closes onto its undo.
  const changed = useRef(false);
  const roleName = useRoleName(value?.data ?? NO_DATA);
  if (!value || shownRoles(value.data).length < 2) return null;
  const { role, holding, roleRow, keepRoleRow, roleUndoButton } = value;
  return (
    <>
      <ListRow
        title={t("role")}
        trailing={<span className="text-ink-2">{roleName(role)}</span>}
        // Dimmed while something waits for its undo, and still reachable:
        // the focus comes back to it when the undo goes.
        disabled={holding ? "focusable" : false}
        onClick={(event) => {
          keepRoleRow(event.currentTarget);
          changed.current = false;
          setOpen(true);
        }}
      />
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={t("roleSheet", { name: value.data.first })}
        closeLabel={t("close")}
        // Its "ביטול" came while the sheet was open, where its own focus
        // would be taken back: the sheet closes onto it, else the row.
        returnFocus={() => {
          const back = changed.current
            ? [roleUndoButton.current, roleRow.current]
            : [roleRow.current];
          changed.current = false;
          return firstOnScreen(back);
        }}
      >
        {/* Mounted on each opening, so it starts from the role they have. */}
        <RolePicker
          value={value}
          onDone={() => {
            changed.current = true;
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/** Under the role row: "… שוב …" once a change was taken back, and its undo. */
export function MemberRoleNotes() {
  const value = use(ChangesContext);
  if (!value || shownRoles(value.data).length < 2) return null;
  const { roleUndo, toast, roleRow, roleUndoButton, roleUndoWaits } = value;
  return (
    <>
      <StatusToast message={toast?.text ?? null} stamp={toast?.stamp} />
      {roleUndo ? (
        // Quiet: the sheet closes onto it, and its focus says its words.
        // Another change while it is up is a row of its own.
        <UndoRow
          key={roleUndo.key}
          message={roleUndo.message}
          onUndo={roleUndo.run}
          quiet
          buttonRef={roleUndoButton}
          onWaitingChange={roleUndoWaits}
          focusAfter={() => [roleRow.current]}
        />
      ) : null}
    </>
  );
}

/** For the hooks before the state is known: no roles, so nothing is drawn. */
const NO_DATA: Pick<MemberChangesData, "namedRoles"> = { namedRoles: [] };

function RolePicker({
  value,
  onDone,
}: {
  value: ChangesValue;
  onDone: () => void;
}) {
  const t = useTranslations("app.team.changes");
  const tRoles = useTranslations("app.team.roles");
  const tHints = useTranslations("app.team.invite.roleHint");
  const tInvite = useTranslations("app.team.invite");
  const { data, role, busy, failure } = value;
  const roleName = useRoleName(data);
  const [draft, setDraft] = useState<RoleChoice>(role);
  const [tried, setTried] = useState(false);
  const ahead = data.ahead.shifts + data.ahead.drafts;
  // Off the staff, they could not clock out.
  const clockBlocked = (r: RoleChoice) =>
    data.clockedIn === true && leavesStaff(role.role, r.role);
  // A role that holds pay is an owner's to give (their own one stays theirs).
  const payBlocked = (r: RoleChoice) =>
    r.namedRole === null &&
    !sameRoleChoice(r, role) &&
    data.ownerOnly.includes(r.role);
  // So is a named role that holds what the viewer doesn't.
  const heldBlocked = (r: RoleChoice) =>
    !sameRoleChoice(r, role) &&
    data.beyond.some((owners) => sameRoleChoice(owners, r));
  const blocked = (r: RoleChoice) =>
    clockBlocked(r) || payBlocked(r) || heldBlocked(r);
  // A role the business named on a role that sees pay: they would see it
  // only by their own access, which "מי רואה שכר" gives (R11e).
  const payOnlyPersonally =
    data.pay !== null &&
    !data.pay.personal &&
    !sameRoleChoice(draft, role) &&
    namedOnPayRole(draft, data.pay.roles);

  async function save() {
    setTried(true);
    if (await value.choose(draft)) onDone();
  }

  return (
    <div className="flex flex-col gap-4 px-2 pt-2 pb-1">
      <ChoiceList
        legend={t("roleSheet", { name: data.first })}
        legendClassName="sr-only"
      >
        {shownRoles(data).map((r) => (
          <ChoiceRow
            key={roleChoiceKey(r)}
            name="member-role"
            value={roleChoiceKey(r)}
            checked={sameRoleChoice(draft, r)}
            disabled={blocked(r)}
            onChange={() => {
              setDraft(r);
              setTried(false);
            }}
            title={roleName(r)}
            hint={
              payBlocked(r)
                ? t("payHint")
                : heldBlocked(r)
                  ? t("heldHint")
                  : clockBlocked(r)
                    ? t("clockedInHint")
                    : r.namedRole
                      ? tInvite("namedHint", { role: tRoles(r.role) })
                      : tHints(r.role)
            }
          />
        ))}
      </ChoiceList>
      {leavesStaff(role.role, draft.role) ? (
        <p className="px-2 text-pretty text-base text-ink-2">
          {t("accountantNote", { count: ahead })}
          {data.clockedIn === null
            ? ` ${t("clockUnknown", { name: data.first })}`
            : null}
        </p>
      ) : draft.role === "owner" && role.role !== "owner" ? (
        <p className="px-2 text-pretty text-base text-ink-2">
          {t("ownerNote")}
        </p>
      ) : payOnlyPersonally ? (
        <p className="px-2 text-pretty text-base text-ink-2">
          {t("namedPayNote", {
            role: roleName(draft),
            base: draft.role,
            name: data.first,
          })}
        </p>
      ) : null}
      {tried && failure ? (
        <p role="alert" className="text-center text-base text-danger">
          {t(`failures.${failure}`)}
        </p>
      ) : null}
      <Button
        size="lg"
        loading={busy}
        disabled={sameRoleChoice(draft, role)}
        onClick={save}
        className="w-full"
      >
        {t("roleSubmit")}
      </Button>
    </div>
  );
}

/**
 * "הסרה מהצוות", centred and red in a group of its own, with what it does;
 * while they are clocked in, why not yet and their hours instead. Under it,
 * either way, that a new number is never a removal and an invite (closing
 * the pilot, PR 23), then why the last change was not made.
 */
export function MemberRemoval() {
  const value = use(ChangesContext);
  const t = useTranslations("app.team.changes");
  const failure = value?.failure ?? null;
  // The removal came back refused: the page drew the button again, with
  // why under it, and the focus goes back to it. Only the removal's: a
  // role change's may come while its sheet is open over this button. Only
  // as it arrives: the page shown again from a hidden <Activity>, with the
  // refusal still under the button, leaves the focus where it is.
  const refusal = value?.removalRefusal ?? null;
  const focusedRefusal = useRef<Refusal | null>(null);
  useLayoutEffect(() => {
    if (arrived(focusedRefusal, refusal)) {
      focusFirst([value?.removeButton.current], { title: false });
    }
  }, [refusal, value?.removeButton]);
  if (!value) return null;
  const { data } = value;
  const ahead = data.ahead.shifts + data.ahead.drafts;
  return (
    <div className="flex flex-col gap-2">
      {data.clockedIn ? (
        <>
          <p className="px-1 text-base text-ink-2">
            {t("clockedIn", { name: data.first })}
          </p>
          {data.clockHref ? (
            <ListGroup>
              <ListRow
                href={data.clockHref}
                leading={<Clock />}
                title={t("clockedInLink", { name: data.first })}
              />
            </ListGroup>
          ) : null}
        </>
      ) : (
        <>
          <ListGroup>
            <button
              ref={value.removeButton}
              type="button"
              onClick={value.remove}
              className="flex min-h-[3.25rem] w-full items-center justify-center gap-2 px-4 font-medium text-danger transition-colors duration-150 ease-calm hover:bg-surface-2 active:bg-surface-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&_svg]:size-5"
            >
              <UserMinus aria-hidden="true" />
              {t("remove")}
            </button>
          </ListGroup>
          <p className="px-1 text-pretty text-ink-2 text-sm">
            {t("removeHint", { name: data.first, form: data.form })}
            {ahead > 0 ? ` ${t("removeShifts", { count: ahead })}` : null}
            {/* Whether they are on the clock isn't the viewer's to read. */}
            {data.clockedIn === null
              ? ` ${t("clockUnknown", { name: data.first })}`
              : null}
          </p>
        </>
      )}
      {/* A new number is the ConceptApp team's to change (closing the
          pilot, PR 23): removed and invited again, they would be a second
          person, with their hours and the month's pay split in two. */}
      <p className="px-1 text-pretty text-ink-2 text-sm">{t("newNumber")}</p>
      {failure ? (
        <p role="alert" className="px-1 text-base text-danger">
          {t(`failures.${failure}`)}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Where the page's offers were, once the person is going: the removal with
 * "ביטול" while it waits, then, written, that they are off the team, how many
 * shifts now lack someone, the swap requests on them cancelled and those
 * they had taken open to others again, and the way back to the team.
 */
export function MemberLeft() {
  const value = use(ChangesContext);
  const t = useTranslations("app.team.changes");
  const sendingLine = useRef<HTMLParagraphElement>(null);
  const leftTitle = useRef<HTMLHeadingElement>(null);
  const phase = value?.phase;
  // Written: what came off them takes the focus from the line that went,
  // where the line was, without moving the page. Only as it arrives, not
  // when the page is shown again from a hidden <Activity>.
  const card = phase === "removed" ? (value?.left ?? null) : null;
  const titled = useRef<LeftCounts | null>(null);
  useLayoutEffect(() => {
    if (arrived(titled, card)) {
      focusFirst([leftTitle.current], { preventScroll: true });
    }
  }, [card]);
  if (!value) return null;
  const { data, left, removing, removeButton } = value;
  const removed = t("removed", { name: data.name, form: data.form });
  if (removing) {
    // "הסרה מהצוות" went with the offers: "ביטול" takes its place and the
    // focus. Undone, the button takes it back; its time up, the line that
    // says it is on its way.
    return (
      <UndoRow
        message={removed}
        onUndo={value.undoRemoval}
        autoFocus
        onWaitingChange={value.removalWaits}
        focusAfter={() => [removeButton.current, sendingLine.current]}
      />
    );
  }
  if (phase === "sending") {
    return (
      <p
        ref={sendingLine}
        role="status"
        tabIndex={-1}
        className="px-1 text-base text-ink-2 outline-none"
      >
        {removed}
      </p>
    );
  }
  if (phase !== "removed" || !left) return null;
  return (
    <Card tone="flat" padding="lg" className="flex flex-col gap-3">
      <CardTitle
        ref={leftTitle}
        as="h2"
        tabIndex={-1}
        className="text-lg outline-none"
      >
        {t("removedTitle", { name: data.name })}
      </CardTitle>
      <div className="flex flex-col gap-1">
        <CardText>{t("removedShifts", { count: left.shifts })}</CardText>
        {left.drafts > 0 ? (
          <CardText>{t("removedDrafts", { count: left.drafts })}</CardText>
        ) : null}
        {left.swaps > 0 ? (
          <CardText>{t("removedSwaps", { count: left.swaps })}</CardText>
        ) : null}
        {left.reopened > 0 ? (
          <CardText>
            {t("removedReopened", { count: left.reopened, name: data.name })}
          </CardText>
        ) : null}
        <CardText>{t("removedKept")}</CardText>
      </div>
      <div className="mt-1 flex flex-col gap-2 md:flex-row">
        <Button asChild size="lg">
          <Link href={data.teamHref}>{t("backToTeam")}</Link>
        </Button>
        {left.shifts + left.drafts > 0 ? (
          <Button asChild size="lg" variant="secondary">
            <Link href={data.scheduleHref}>{t("toSchedule")}</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
