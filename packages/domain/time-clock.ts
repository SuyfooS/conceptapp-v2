import { z } from "zod";
import { addDays, dateIn, instantIn } from "./availability";
import { holdsPermission, type Viewer } from "./modules";
import type { PunchProof } from "./punch-code-format";
import { timeIn } from "./shabbat";
import {
  addMonths,
  breakMs,
  countedEnd,
  entryMs,
  entryOverdue,
  formatElapsed,
  formatHours,
  MAX_ENTRY_HOURS,
  type Span,
} from "./time-clock-format";

export {
  addMonths,
  entryMs,
  entryOverdue,
  formatElapsed,
  formatHours,
  MAX_ENTRY_HOURS,
};

/**
 * The time clock: entries of time at work and the breaks inside them, as the
 * database stores them (`public.time_entries`, `public.time_breaks`). The
 * database holds the rules (`clock_in`, `clock_out`, `start_break`,
 * `end_break`, `add_time_entry`, `correct_time_entry`); these are the sums
 * the screens show. An entry belongs to the day its clock-in falls on in the
 * business's time zone, so an evening that runs past midnight counts on the
 * evening's day and in that day's week and month.
 *
 * A break records whether it was unpaid when it began, from the business's
 * setting, so changing the setting never rewrites hours already worked.
 */

/**
 * A punch code stays valid this long after the device shows it: the
 * database's private.punch_code_ttl(), checked by punch-code-ttl.db.test.ts.
 */
export const PUNCH_CODE_TTL_SECONDS = 60;
/** The device shows a fresh code this often, so one on screen has 40 s left. */
export const PUNCH_CODE_REFRESH_SECONDS = 20;
/** How long after leaving a person can take it back themselves. */
export const UNDO_CLOCK_OUT_SECONDS = 120;

export const timeBreak = z.object({
  id: z.uuid(),
  startedAt: z.iso.datetime({ offset: true }),
  endedAt: z.iso.datetime({ offset: true }).nullable(),
  unpaid: z.boolean(),
});
export type TimeBreak = z.infer<typeof timeBreak>;

/**
 * How a time of an entry was made (20261108000200_qr_clock.sql and
 * 20261108000300_sealed.sql): scan, typed (the digits under the QR), none
 * (without a code, for a manager to confirm), owner (owners need no code), off
 * (the business asks for none), manager (a manager set it), self (someone set
 * it for themselves, for an owner to confirm). Null for times from before.
 */
export const ENTRY_PROOFS = [
  "scan",
  "typed",
  "none",
  "owner",
  "off",
  "manager",
  "self",
] as const;
export type EntryProof = (typeof ENTRY_PROOFS)[number];

export const timeEntry = z
  .object({
    id: z.uuid(),
    userId: z.string(),
    clockIn: z.iso.datetime({ offset: true }),
    clockOut: z.iso.datetime({ offset: true }).nullable(),
    source: z.enum(["punch", "manager"]),
    breaks: z.array(timeBreak).default([]),
    inProof: z.enum(ENTRY_PROOFS).nullable().default(null),
    outProof: z.enum(ENTRY_PROOFS).nullable().default(null),
    /** When a manager last confirmed what was made without a code. */
    confirmedAt: z.iso.datetime({ offset: true }).nullable().default(null),
    /**
     * Why a manager added or last corrected it (20261110000100_hours_kept.sql
     * requires one), and who did and when. Null for an entry nobody changed.
     */
    note: z.string().nullable().default(null),
    editedBy: z.string().nullable().default(null),
    editedAt: z.iso.datetime({ offset: true }).nullable().default(null),
    /**
     * When it was written. A shift a manager adds is edited as it is written,
     * so an `editedAt` later than this means it was corrected since.
     */
    createdAt: z.iso.datetime({ offset: true }).nullable().default(null),
    /**
     * When it was last brought back after a cancel
     * (20261117000200_cancelled_shifts.sql), so a payroll file made before
     * sees a change. Null for one never cancelled.
     */
    restoredAt: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .refine(
    (e) =>
      e.clockOut === null || Date.parse(e.clockOut) > Date.parse(e.clockIn),
    {
      message: "An entry must end after it starts",
      path: ["clockOut"],
    },
  );
export type TimeEntry = z.infer<typeof timeEntry>;

/**
 * A shift someone who edits the clock cancelled instead of deleting it
 * (20261117000200_cancelled_shifts.sql): kept, with who, when and why, and
 * counted nowhere. `wasOpen`: it was still open, and the cancel ended it, so
 * its end is the cancel's and no clock-out. The entry is as it was, so an
 * earlier correction's reason stays its own.
 */
export const cancelledEntry = z.object({
  entry: timeEntry,
  cancelledAt: z.iso.datetime({ offset: true }),
  /** Null once their profile is gone. */
  cancelledBy: z.string().nullable(),
  reason: z.string(),
  wasOpen: z.boolean(),
});
export type CancelledEntry = z.infer<typeof cancelledEntry>;

/** The whole minutes an entry counts for. */
export function entryMinutes(entry: Span, now: Date): number {
  return Math.floor(entryMs(entry, now) / 60_000);
}

/** Whole minutes on break in an entry, paid or not. */
export function breakMinutes(entry: Span, now: Date): number {
  const end = countedEnd(entry, now);
  const all = (entry.breaks ?? []).reduce(
    (sum, pause) => sum + breakMs(pause, end),
    0,
  );
  return Math.floor(all / 60_000);
}

/** The business day an entry belongs to: its clock-in's date there. */
export function entryDate(
  entry: Pick<TimeEntry, "clockIn">,
  timeZone: string,
): string {
  return dateIn(new Date(entry.clockIn), timeZone);
}

export type WeekSummary = {
  /** The seven dates of the week, each with its minutes. */
  days: { date: string; minutes: number }[];
  total: number;
};

/**
 * One person's week starting on `weekStart`: minutes per day and in all.
 * Pass only their entries; entries of other weeks are left out.
 */
export function weekSummary(
  entries: readonly Span[],
  weekStart: string,
  timeZone: string,
  now: Date,
): WeekSummary {
  const days = Array.from({ length: 7 }, (_, i) => ({
    date: addDays(weekStart, i),
    minutes: 0,
  }));
  for (const entry of entries) {
    const day = days.find((d) => d.date === entryDate(entry, timeZone));
    if (day) day.minutes += entryMinutes(entry, now);
  }
  return { days, total: days.reduce((sum, d) => sum + d.minutes, 0) };
}

/** Each person's minutes in the week, for the manager's table. */
export function weekTotals(
  entries: readonly Pick<TimeEntry, "userId" | "clockIn" | "clockOut">[],
  weekStart: string,
  timeZone: string,
  now: Date,
): Map<string, number> {
  const byUser = new Map<string, Span[]>();
  for (const entry of entries) {
    byUser.set(entry.userId, [...(byUser.get(entry.userId) ?? []), entry]);
  }
  return new Map(
    [...byUser].map(([userId, mine]) => [
      userId,
      weekSummary(mine, weekStart, timeZone, now).total,
    ]),
  );
}

export type AtWork = {
  userId: string;
  since: string;
  minutes: number;
  onBreak: boolean;
};

/**
 * Who is at work at `now`: everyone with an open entry that has started,
 * the longest there first.
 */
export function atWorkNow(
  entries: readonly (Pick<TimeEntry, "userId" | "clockIn" | "clockOut"> &
    Pick<Span, "breaks">)[],
  now: Date,
): AtWork[] {
  return entries
    .filter(
      (e) => e.clockOut === null && Date.parse(e.clockIn) <= now.getTime(),
    )
    .sort((a, b) => Date.parse(a.clockIn) - Date.parse(b.clockIn))
    .map((e) => ({
      userId: e.userId,
      since: e.clockIn,
      minutes: entryMinutes(e, now),
      onBreak: (e.breaks ?? []).some((pause) => pause.endedAt === null),
    }));
}

/** The person's open entry, if they are clocked in. */
export function openEntryOf<E extends Pick<TimeEntry, "userId" | "clockOut">>(
  entries: readonly E[],
  userId: string,
): E | null {
  return (
    entries.find((e) => e.userId === userId && e.clockOut === null) ?? null
  );
}

/** Where a person stands: away, at work, or on a break of their open entry. */
export type ClockStatus<E extends Pick<TimeEntry, "breaks">> =
  | { state: "off" }
  | { state: "working"; entry: E }
  | { state: "break"; entry: E; pause: TimeBreak };

export function clockStatus<E extends Pick<TimeEntry, "breaks">>(
  open: E | null,
): ClockStatus<E> {
  if (!open) return { state: "off" };
  const pause = open.breaks.find((b) => b.endedAt === null);
  return pause
    ? { state: "break", entry: open, pause }
    : { state: "working", entry: open };
}

/** A month as `YYYY-MM`: the first seven characters of a date. */
export const monthOf = (date: string): string => date.slice(0, 7);

/** The instants a month starts and ends in the business's time zone. */
export function monthRange(
  month: string,
  timeZone: string,
): { from: Date; to: Date } {
  return {
    from: instantIn(`${month}-01`, "00:00", timeZone),
    to: instantIn(`${addMonths(month, 1)}-01`, "00:00", timeZone),
  };
}

/**
 * The minutes one person's entries count for in a month, each rounded by the
 * module's `roundToMinutes`. Pass only their entries; other months are left out.
 */
export function monthMinutes(
  entries: readonly Span[],
  month: string,
  timeZone: string,
  now: Date,
  step: 0 | 5 | 15 = 0,
): number {
  return entries
    .filter((entry) => monthOf(entryDate(entry, timeZone)) === month)
    .reduce(
      (sum, entry) => sum + roundMinutes(entryMinutes(entry, now), step),
      0,
    );
}

/** A time made without a code, or set by someone for themselves, waits for a confirmation. */
const awaitsConfirming = (proof: EntryProof | null) =>
  proof === "none" || proof === "self";

export type ToConfirm = {
  arrival: boolean;
  departure: boolean;
  /** A time someone set for themselves: only an owner confirms it. */
  ownerOnly: boolean;
};

/**
 * What still needs confirming: the arrival until confirmed, and a departure
 * made after the last confirmation. Null when nothing does. The same rules as
 * the database's confirm_time_entry.
 */
export function entryToConfirm(
  e: Pick<TimeEntry, "inProof" | "outProof" | "confirmedAt" | "clockOut">,
): ToConfirm | null {
  const arrival = awaitsConfirming(e.inProof) && e.confirmedAt === null;
  const departure =
    awaitsConfirming(e.outProof) &&
    (e.confirmedAt === null ||
      (e.clockOut !== null &&
        Date.parse(e.confirmedAt) < Date.parse(e.clockOut)));
  if (!arrival && !departure) return null;
  return {
    arrival,
    departure,
    ownerOnly:
      (arrival && e.inProof === "self") || (departure && e.outProof === "self"),
  };
}

/**
 * Whether the viewer edits the clock: reads the team's hours and the stations,
 * corrects, adds and confirms hours, and shows the punch code. It is
 * `clock.edit` as the database answers it (`public.my_permissions`): owners
 * always, managers by default, and anyone whose role an owner raised (the
 * roles plan's R4; Orel's answers of 15 November 2026). Everyone on the staff
 * punches and reads their own hours whatever it says (view is the floor). The
 * database asks the same (`private.can_edit_clock`), at every read of the
 * team's hours and every write.
 */
export function editsClock(viewer: Viewer): boolean {
  return holdsPermission(viewer, "clock.edit");
}

/**
 * Who may confirm it: anyone who edits the clock (`editsClock`) but the
 * person, unless an owner; a time someone set for themselves, a manager's
 * correction of their own hours included, only an owner (a fixed rule).
 */
export function canConfirm(
  toConfirm: ToConfirm,
  entryUserId: string,
  viewer: Viewer & { userId: string },
): boolean {
  if (!editsClock(viewer)) return false;
  const owner = viewer.role === "owner";
  if (entryUserId === viewer.userId && !owner) return false;
  return owner || !toConfirm.ownerOnly;
}

/**
 * Entries waiting for approval, counted by what decides who approves them:
 * whether they are the viewer's own, and whether only an owner approves
 * them. What `public.entries_to_confirm_counts` answers (fix F6), at most
 * four groups however many entries.
 */
export type WaitingGroup = {
  own: boolean;
  ownerOnly: boolean;
  entries: number;
};

/**
 * The group an entry is counted in for `viewerId`, or null when nothing of
 * it waits: the database function's grouping, written here as its
 * specification and tested against it.
 */
export function waitingGroupOf(
  entry: Pick<
    TimeEntry,
    "userId" | "inProof" | "outProof" | "confirmedAt" | "clockOut"
  >,
  viewerId: string,
): Omit<WaitingGroup, "entries"> | null {
  const toConfirm = entryToConfirm(entry);
  if (!toConfirm) return null;
  return { own: entry.userId === viewerId, ownerOnly: toConfirm.ownerOnly };
}

/**
 * How many of the waiting entries the viewer may approve, from their groups:
 * what Today's clock row says. Each group is asked of `canConfirm`, so the
 * rule of who approves what stays in one place; only `ownerOnly` and whose
 * the entry is matter to it, never which time waits.
 */
export function confirmableCount(
  groups: readonly WaitingGroup[],
  viewer: Viewer & { userId: string },
): number {
  if (!editsClock(viewer)) return 0;
  return groups.reduce((sum, group) => {
    const toConfirm = {
      arrival: true,
      departure: false,
      ownerOnly: group.ownerOnly,
    };
    // Someone else's: any id but the viewer's own.
    const whose = group.own ? viewer.userId : `not ${viewer.userId}`;
    return canConfirm(toConfirm, whose, viewer) ? sum + group.entries : sum;
  }, 0);
}

/** What an approval row says waits, and the time it names. */
export type ConfirmRow = {
  /** The arrival, the departure, both, or a time someone set for themselves. */
  what: "in" | "out" | "both" | "self";
  /** `HH:MM`, or `HH:MM–HH:MM` when both times wait. */
  time: string;
};

/**
 * An approval row from an entry's times (as the business's clock shows them)
 * and what waits on it: the arrival's time for an arrival and for a time set
 * for oneself, the departure's for a departure (the arrival's while there is
 * none), and both for both.
 */
export function confirmRowOf(
  times: { in: string; out: string | null },
  toConfirm: ToConfirm,
): ConfirmRow {
  if (toConfirm.ownerOnly) return { what: "self", time: times.in };
  if (toConfirm.arrival && toConfirm.departure) {
    return {
      what: "both",
      time: times.out ? `${times.in}–${times.out}` : times.in,
    };
  }
  return toConfirm.arrival
    ? { what: "in", time: times.in }
    : { what: "out", time: times.out ?? times.in };
}

/** How an entry was recorded, for its label: the weaker of its two times. */
export type Attendance = {
  how: "scan" | "typed" | "none" | "self";
  /** Still waiting for a confirmation. */
  pending: boolean;
};

/** From strongest to weakest. */
const ATTENDANCE: readonly Attendance["how"][] = [
  "scan",
  "typed",
  "none",
  "self",
];

/**
 * How an entry was recorded, the weaker of its two times (self > none > typed
 * > scan). Null when there is nothing to say: no code was asked for, an owner
 * punched, a manager set it, or it is from before codes.
 */
export function attendanceOf(
  e: Pick<TimeEntry, "inProof" | "outProof" | "confirmedAt" | "clockOut">,
): Attendance | null {
  const rank = (proof: EntryProof | null) =>
    ATTENDANCE.indexOf(proof as Attendance["how"]);
  const weakest = Math.max(rank(e.inProof), rank(e.outProof));
  const how = ATTENDANCE[weakest];
  if (!how) return null;
  return { how, pending: entryToConfirm(e) !== null };
}

export type ShiftRecord = {
  id: string;
  /** The business day it belongs to. */
  date: string;
  in: string;
  /** Null while still at work. */
  out: string | null;
  minutes: number;
  breakMinutes: number;
  /** A manager wrote it down instead of the person punching. */
  byManager: boolean;
  /** Left open for longer than an entry can be: only a manager can close it. */
  overdue: boolean;
  /** How it was recorded, when the business asks for a code or it waits. */
  attendance: Attendance | null;
  /**
   * Who added or last corrected it, and why. `kind` says which: "added" for a
   * shift a manager wrote down and nobody changed since, "corrected" otherwise.
   * `by` is their name, null when it isn't known to the reader; `note` is null
   * for a change from before reasons were asked for. Null when nobody changed it.
   */
  correction: ShiftCorrection | null;
  /**
   * Who cancelled it, when and why (20261117000200_cancelled_shifts.sql):
   * then it counts for nothing (no minutes, no break, never overdue or
   * waiting) and says so instead. Null for a live shift.
   */
  cancelled: ShiftCancel | null;
  /**
   * Its breaks, earliest first, for whoever edits the clock to fix one at a
   * time (20261117000300_break_edits.sql). Live ones only: a removed break
   * counts nowhere. None for a cancelled shift, which counts for nothing.
   */
  breaks: BreakRecord[];
};

/** One break of a shift, as the person's page lists it. */
export type BreakRecord = {
  id: string;
  /** By the business's clock, HH:MM. */
  start: string;
  /** Null while it is still running. */
  end: string | null;
  /** Whole minutes, up to now while it runs, paid or not. */
  minutes: number;
  /** It came off the hours: what the business's setting said when it began. */
  unpaid: boolean;
};

export type ShiftCorrection = {
  kind: "added" | "corrected";
  by: string | null;
  note: string | null;
};

export type ShiftCancel = {
  /** Their name; null when it isn't known to the reader, or they are gone. */
  by: string | null;
  /** When, by the business's clock: its date and its time, HH:MM. */
  date: string;
  time: string;
  note: string;
};

/**
 * Whether a shift a manager added was corrected after it was written: its
 * last edit more than a second after it was written (add_time_entry writes
 * both at once). Unknown times count as the add itself.
 */
function editedSinceWritten(entry: TimeEntry): boolean {
  if (entry.editedAt === null || entry.createdAt === null) return false;
  return Date.parse(entry.editedAt) - Date.parse(entry.createdAt) > 1000;
}

/** Who added or last corrected an entry, and why; null when nobody did. */
export function correctionOf(
  entry: TimeEntry,
  nameOf: (userId: string) => string | null,
): ShiftCorrection | null {
  if (entry.editedBy === null) return null;
  return {
    kind:
      entry.source === "manager" && !editedSinceWritten(entry)
        ? "added"
        : "corrected",
    by: nameOf(entry.editedBy),
    note: entry.note,
  };
}

/** An entry's breaks as its record lists them, earliest first. */
function breakRecordsOf(
  entry: TimeEntry,
  timeZone: string,
  now: Date,
): BreakRecord[] {
  const end = countedEnd(entry, now);
  return [...entry.breaks]
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
    .map((pause) => ({
      id: pause.id,
      start: timeIn(new Date(pause.startedAt), timeZone),
      end:
        pause.endedAt === null
          ? null
          : timeIn(new Date(pause.endedAt), timeZone),
      minutes: Math.floor(breakMs(pause, end) / 60_000),
      unpaid: pause.unpaid,
    }));
}

/**
 * One person's entries of a month as the history shows them, newest first.
 * `nameOf` names whoever corrected or cancelled an entry. `cancelled`, the
 * person's cancelled shifts (`getCancelledEntries`), take their place among
 * them, each saying who cancelled it, when and why, and counting for nothing;
 * one the cancel ended shows no end, since its end was the cancel's. A live
 * shift at the same moment comes first: the one added in its place.
 */
export function monthRecords(
  entries: readonly TimeEntry[],
  month: string,
  timeZone: string,
  now: Date,
  step: 0 | 5 | 15 = 0,
  nameOf: (userId: string) => string | null = () => null,
  cancelled: readonly CancelledEntry[] = [],
): ShiftRecord[] {
  const inMonth = (entry: TimeEntry) =>
    monthOf(entryDate(entry, timeZone)) === month;
  const live = entries
    .filter(inMonth)
    .map((entry): [TimeEntry, ShiftRecord] => [
      entry,
      {
        id: entry.id,
        date: entryDate(entry, timeZone),
        in: timeIn(new Date(entry.clockIn), timeZone),
        out:
          entry.clockOut === null
            ? null
            : timeIn(new Date(entry.clockOut), timeZone),
        minutes: roundMinutes(entryMinutes(entry, now), step),
        breakMinutes: breakMinutes(entry, now),
        byManager: entry.source === "manager",
        overdue: entryOverdue(entry, now),
        attendance: attendanceOf(entry),
        correction: correctionOf(entry, nameOf),
        cancelled: null,
        breaks: breakRecordsOf(entry, timeZone, now),
      },
    ]);
  const gone = cancelled
    .filter((one) => inMonth(one.entry))
    .map(
      ({
        entry,
        cancelledAt,
        cancelledBy,
        reason,
        wasOpen,
      }): [TimeEntry, ShiftRecord] => {
        const at = new Date(cancelledAt);
        return [
          entry,
          {
            id: entry.id,
            date: entryDate(entry, timeZone),
            in: timeIn(new Date(entry.clockIn), timeZone),
            out:
              wasOpen || entry.clockOut === null
                ? null
                : timeIn(new Date(entry.clockOut), timeZone),
            minutes: 0,
            breakMinutes: 0,
            byManager: entry.source === "manager",
            overdue: false,
            attendance: null,
            // The cancel's line says what happened to it; an earlier
            // correction stays in the log.
            correction: null,
            cancelled: {
              by: cancelledBy === null ? null : nameOf(cancelledBy),
              date: dateIn(at, timeZone),
              time: timeIn(at, timeZone),
              note: reason,
            },
            // Nothing of it counts, so none of its breaks is fixed: the
            // shift comes back first.
            breaks: [],
          },
        ];
      },
    );
  return [...live, ...gone]
    .sort(
      ([a, first], [b, second]) =>
        Date.parse(b.clockIn) - Date.parse(a.clockIn) ||
        Number(first.cancelled !== null) - Number(second.cancelled !== null),
    )
    .map(([, record]) => record);
}

export type PersonMonth = {
  minutes: number;
  shifts: number;
  breakMinutes: number;
};

/** Each person's month, from a business's entries, for the manager's table. */
export function teamMonth(
  entries: readonly TimeEntry[],
  month: string,
  timeZone: string,
  now: Date,
  step: 0 | 5 | 15 = 0,
): Map<string, PersonMonth> {
  const people = new Map<string, PersonMonth>();
  for (const entry of entries) {
    if (monthOf(entryDate(entry, timeZone)) !== month) continue;
    const sum = people.get(entry.userId) ?? {
      minutes: 0,
      shifts: 0,
      breakMinutes: 0,
    };
    people.set(entry.userId, {
      minutes: sum.minutes + roundMinutes(entryMinutes(entry, now), step),
      shifts: sum.shifts + 1,
      breakMinutes: sum.breakMinutes + breakMinutes(entry, now),
    });
  }
  return people;
}

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const entryTimes = z.object({
  date: z.iso.date(),
  in: clockTime,
  out: z.union([clockTime, z.literal("")]),
});
export type EntryTimes = z.infer<typeof entryTimes>;

export type EntryProblem = "invalid" | "needsEnd" | "sameTime" | "future";

/**
 * What a manager typed for an entry, as instants in the business's time zone.
 * An end before the start is on the next day, so an evening past midnight takes
 * no extra field. An end equal to the start is a mistake, not 24 hours. The
 * database has the last word on overlaps and length.
 */
export function parseEntryTimes(
  input: unknown,
  timeZone: string,
  now: Date,
  { endRequired }: { endRequired: boolean },
):
  | { ok: true; clockIn: string; clockOut: string | null }
  | { ok: false; problem: EntryProblem } {
  const parsed = entryTimes.safeParse(input);
  if (!parsed.success) return { ok: false, problem: "invalid" };
  const { date, in: start, out } = parsed.data;
  if (out === "" && endRequired) return { ok: false, problem: "needsEnd" };
  if (out === start) return { ok: false, problem: "sameTime" };

  const clockIn = instantIn(date, start, timeZone);
  const clockOut =
    out === ""
      ? null
      : instantIn(out > start ? date : addDays(date, 1), out, timeZone);
  if (Math.max(clockIn.getTime(), clockOut?.getTime() ?? 0) > now.getTime()) {
    return { ok: false, problem: "future" };
  }
  return {
    ok: true,
    clockIn: clockIn.toISOString(),
    clockOut: clockOut?.toISOString() ?? null,
  };
}

const breakTimes = z.object({ start: clockTime, end: clockTime });
export type BreakTimes = z.infer<typeof breakTimes>;

/**
 * What can be wrong with a break's typed times: one missing or not a time,
 * the same minute twice, an end not yet come, or a break that isn't inside
 * its shift.
 */
export type BreakProblem =
  | "breakTimes"
  | "breakSameTime"
  | "future"
  | "breakOutside";

/**
 * Every real moment a wall-clock time on a date is, in a time zone: one, or
 * two in the hour the clocks repeat when they go back (earliest first). A
 * time the clocks skip has none, and is read as `instantIn` reads it.
 */
function readingsOf(date: string, time: string, timeZone: string): Date[] {
  const later = instantIn(date, time, timeZone);
  const real = [-120, -60, -30, 0]
    .map((minutes) => new Date(later.getTime() + minutes * 60_000))
    .filter(
      (moment) =>
        dateIn(moment, timeZone) === date && timeIn(moment, timeZone) === time,
    );
  return real.length > 0 ? real : [later];
}

/**
 * What a manager typed for a break of `entry`, HH:MM by the business's clock,
 * as instants: the start is the first moment at or after the clock-in with
 * that time (in the hour the clocks repeat, the first of the two; for a break
 * being changed, the one nearest its start as it was), and the end the first
 * after the start, so a break past midnight, or in a night
 * shift, takes no date. A start in the clock-in's own minute is the
 * clock-in itself, as the database has it (to the microsecond), and one in
 * the minute another of its breaks ended starts where that one ended. A
 * break being changed (`keep`, its id) keeps a time left as it shows, as
 * stored: by the minute it would move, and in the hour the clocks repeat it
 * could be read in the other of the two. It must be inside the shift (up to now
 * while it is open) and over by now, as private.check_break_fits asks. The
 * database has the last word, and on another break at the same time.
 */
export function parseBreakTimes(
  entry: Pick<TimeEntry, "clockIn" | "clockOut"> & {
    breaks?: TimeEntry["breaks"];
  },
  input: unknown,
  timeZone: string,
  now: Date,
  keep?: string,
):
  | { ok: true; start: string; end: string }
  | { ok: false; problem: BreakProblem } {
  const parsed = breakTimes.safeParse(input);
  if (!parsed.success) return { ok: false, problem: "breakTimes" };
  const { start, end } = parsed.data;
  const breaks = entry.breaks ?? [];
  const kept = keep ? breaks.find((pause) => pause.id === keep) : undefined;
  const shown = (instant: string) => timeIn(new Date(instant), timeZone);
  const keptStart = kept && start === shown(kept.startedAt);
  const keptEnd =
    kept?.endedAt != null && end === shown(kept.endedAt) ? kept.endedAt : null;
  if (start === end && !(keptStart && keptEnd !== null)) {
    return { ok: false, problem: "breakSameTime" };
  }

  const clockIn = new Date(entry.clockIn);
  const inDate = dateIn(clockIn, timeZone);
  // By the minute: a break from the clock-in's own minute starts with it. A
  // time before the clock-in's is on the next day.
  const nextDay = start < timeIn(clockIn, timeZone);
  const fromClockIn = (moment: Date) =>
    moment.getTime() <= clockIn.getTime() &&
    clockIn.getTime() - moment.getTime() < 60_000;
  // Where other breaks ended in that minute: the last of those ends, as
  // stored.
  const endedIn = (moment: Date) =>
    breaks
      .filter(
        (pause): pause is typeof pause & { endedAt: string } =>
          pause.id !== keep &&
          pause.endedAt !== null &&
          Date.parse(pause.endedAt) >= moment.getTime() &&
          Date.parse(pause.endedAt) - moment.getTime() < 60_000,
      )
      .map((pause) => pause.endedAt)
      .sort((a, b) => Date.parse(a) - Date.parse(b))
      .at(-1) ?? null;
  // A reading of the start: the minute itself, or what in it comes later and
  // the break follows (the clock-in, another break's end), as stored.
  const startOf = (moment: Date): { at: Date; text: string | null } => {
    let at = moment;
    let text: string | null = null;
    if (fromClockIn(moment)) {
      at = clockIn;
      text = entry.clockIn;
    }
    const ended = endedIn(moment);
    if (ended !== null && Date.parse(ended) >= at.getTime()) {
      at = new Date(ended);
      text = ended;
    }
    return { at, text };
  };
  let startText: string | null = null;
  let startAt: Date | undefined;
  if (keptStart && kept) {
    startText = kept.startedAt;
    startAt = new Date(kept.startedAt);
  } else {
    const readings = [inDate, addDays(inDate, 1)]
      .flatMap((date) => readingsOf(date, start, timeZone))
      .map(startOf)
      .filter(({ at }) => at.getTime() >= clockIn.getTime())
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    // A changed break's new start is the reading nearest the one it had, so
    // in the hour the clocks repeat it stays on that side of the change; a
    // new break's is the first.
    const was = kept ? Date.parse(kept.startedAt) : null;
    const chosen =
      was === null
        ? readings[0]
        : [...readings].sort(
            (a, b) =>
              Math.abs(a.at.getTime() - was) - Math.abs(b.at.getTime() - was),
          )[0];
    startAt = chosen?.at;
    startText = chosen?.text ?? null;
  }
  if (startAt === undefined) return { ok: false, problem: "breakOutside" };
  const from = startAt;
  const startDate = dateIn(from, timeZone);
  const endText =
    keptEnd !== null && Date.parse(keptEnd) > from.getTime() ? keptEnd : null;
  const endAt =
    endText !== null
      ? new Date(endText)
      : [startDate, addDays(startDate, 1)]
          .flatMap((date) => readingsOf(date, end, timeZone))
          .filter((moment) => moment.getTime() > from.getTime())
          .sort((a, b) => a.getTime() - b.getTime())[0];
  if (endAt === undefined) return { ok: false, problem: "breakTimes" };
  if (entry.clockOut !== null) {
    // A shift that ended has, so its breaks are all before now.
    if (endAt.getTime() > Date.parse(entry.clockOut)) {
      return { ok: false, problem: "breakOutside" };
    }
  } else if (endAt.getTime() > now.getTime()) {
    // Still open: an end still to come, unless the start, taken to the next
    // day, can only have been meant before the clock-in.
    return {
      ok: false,
      problem:
        nextDay && startAt.getTime() > now.getTime()
          ? "breakOutside"
          : "future",
    };
  }
  return {
    ok: true,
    // Stored strings as they are: a Date holds milliseconds, the database
    // microseconds, and a start a hair before what it follows is refused.
    start: startText ?? startAt.toISOString(),
    end: endText ?? endAt.toISOString(),
  };
}

/** The longest reason the database keeps for a correction (time_entries.note). */
export const REASON_MAX = 200;

/**
 * Why a manager adds or corrects a shift, as the database keeps it: trimmed,
 * at least one character and at most `REASON_MAX`. Null otherwise.
 */
export function parseReason(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const reason = input.trim();
  return reason.length > 0 && reason.length <= REASON_MAX ? reason : null;
}

/**
 * The entry the person can still take back: the one they left last, within
 * `UNDO_CLOCK_OUT_SECONDS`, when they punched it themselves.
 */
export function undoableEntry<E extends Pick<TimeEntry, "clockOut" | "source">>(
  entries: readonly E[],
  now: Date,
): E | null {
  const closed = entries
    .filter((entry) => entry.clockOut !== null)
    .sort(
      (a, b) => Date.parse(b.clockOut ?? "") - Date.parse(a.clockOut ?? ""),
    )[0];
  if (closed?.source !== "punch") return null;
  const age = now.getTime() - Date.parse(closed.clockOut ?? "");
  return age <= UNDO_CLOCK_OUT_SECONDS * 1000 ? closed : null;
}

/** Minutes rounded to the nearest `step` (the module's `roundToMinutes`). */
export function roundMinutes(minutes: number, step: 0 | 5 | 15): number {
  return step === 0 ? minutes : Math.round(minutes / step) * step;
}

/** Why the database refused a clock write, for the screen to say. */
export type ClockFailure =
  | "code"
  /** Too many wrong digits: typing waits a while. */
  | "codeLocked"
  /** A code shown on the person's own phone. */
  | "ownCode"
  /** The business shows codes on its stations only. */
  | "stationsOnly"
  | "alreadyIn"
  | "notIn"
  | "alreadyOnBreak"
  | "notOnBreak"
  | "tooLate"
  | "needsEnd"
  | "tooLong"
  | "times"
  /** Adding or correcting: the reason is missing. */
  | "reasonNeeded"
  /**
   * Confirming: someone else confirms a person's own hours. Cancelling,
   * bringing back or editing a break: only an owner does it to their own
   * shift.
   */
  | "ownHours"
  /** Confirming: a time someone set for themselves waits for an owner. */
  | "ownerOnly"
  /** Confirming: nothing on the entry waits for it. */
  | "nothingToConfirm"
  /** The shift is cancelled: it is brought back before anything else changes it. */
  | "cancelled"
  /** Bringing back: the shift isn't cancelled (any more). */
  | "notCancelled"
  /**
   * Cancelling a shift still open: a break of it starts or ends after its
   * first day, where the cancel would end it, so its end is fixed first.
   */
  | "breaksAfterDay"
  /** Bringing back one a cancel ended: the person is off the staff now. */
  | "notOnStaff"
  /** A break edit: the break isn't inside its shift. */
  | "breakOutside"
  /**
   * A break edit: its times are missing, or the end isn't after the start
   * (the screen's own check comes first).
   */
  | "breakTimes"
  /** A break edit: another break of the shift covers that time. */
  | "breakOverlap"
  /** A break edit: the break is still running; it ends first. */
  | "breakOpen"
  /**
   * A break edit: the break isn't there any more, removed by someone else or
   * cut away by a correction of the shift meanwhile.
   */
  | "breakGone"
  /** Taking a removal back: the break is already back. */
  | "notRemoved"
  | "noAccess"
  | "failed";

/**
 * What a punch, a break or taking a clock-out back can answer, for the clock
 * screen's words: never a confirmation's refusals, and `codeNeeded` for a
 * press sent without a code to a business that now asks for one.
 */
export type PunchFailure =
  | Exclude<
      ClockFailure,
      | "ownHours"
      | "ownerOnly"
      | "nothingToConfirm"
      | "reasonNeeded"
      | "cancelled"
      | "notCancelled"
      | "breaksAfterDay"
      | "notOnStaff"
      | "breakOutside"
      | "breakTimes"
      | "breakOverlap"
      | "breakOpen"
      | "breakGone"
      | "notRemoved"
    >
  | "codeNeeded";

/**
 * A clock write's refusal as the clock screen says it. `proof` is how the
 * punch was proved, or null for a break and for taking a clock-out back.
 */
export function punchFailureOf(
  failure: ClockFailure,
  proof: PunchProof["kind"] | null,
): PunchFailure {
  switch (failure) {
    case "ownHours":
    case "ownerOnly":
    case "nothingToConfirm":
    case "reasonNeeded":
    case "notCancelled":
    case "breaksAfterDay":
    case "notOnStaff":
    // A manager's break edits: a punch never meets them.
    case "breakOutside":
    case "breakTimes":
    case "breakOverlap":
    case "breakOpen":
    case "breakGone":
    case "notRemoved":
      return "failed";
    case "cancelled":
      // Taking a clock-out back from a shift a manager cancelled meanwhile:
      // it reads as it did before a cancel had words of its own (not clocked
      // in), and the screen, read again, shows the shift cancelled.
      return "notIn";
    case "code":
      // The owner switched codes on after the page loaded: no digits were
      // wrong, the press had none.
      return proof === "plain" ? "codeNeeded" : "code";
    default:
      return failure;
  }
}

/**
 * Maps an error from the clock functions to what the screen says: by its
 * code, its words and, where the database gives one, its hint.
 */
export function clockFailureOf(
  code: string | undefined,
  message = "",
  hint: string | null = null,
): ClockFailure {
  switch (code) {
    case "28000":
      if (/too many/i.test(message)) return "codeLocked";
      return /yourself/i.test(message) ? "ownCode" : "code";
    case "23P01":
      if (/already clocked in/i.test(message)) return "alreadyIn";
      if (/already on a break/i.test(message)) return "alreadyOnBreak";
      // A break edit over another live break of the shift: the constraint's.
      return /time_breaks_no_overlap/.test(message) ? "breakOverlap" : "times";
    case "55000":
      // Cancelling and bringing back (20261117000200_cancelled_shifts.sql).
      if (hint === "breaks_after_day") return "breaksAfterDay";
      if (hint === "not_on_staff") return "notOnStaff";
      // Editing a break, and taking a removal back
      // (20261117000300_break_edits.sql).
      if (hint === "break_open") return "breakOpen";
      if (hint === "too_late") return "tooLate";
      if (/break is not removed/i.test(message)) return "notRemoved";
      if (/break is removed/i.test(message)) return "breakGone";
      if (/is not cancelled/i.test(message)) return "notCancelled";
      if (/is cancelled/i.test(message)) return "cancelled";
      if (/24 hours/i.test(message)) return "tooLong";
      if (/not on a break/i.test(message)) return "notOnBreak";
      if (/needs confirming/i.test(message)) return "nothingToConfirm";
      return /too late/i.test(message) ? "tooLate" : "notIn";
    case "22023":
      if (/reason/i.test(message)) return "reasonNeeded";
      if (hint === "break_outside") return "breakOutside";
      // private.check_break_fits's other refusals.
      if (/^a break/i.test(message)) return "breakTimes";
      return /needs an end/i.test(message) ? "needsEnd" : "times";
    case "42501":
      if (/stations only/i.test(message)) return "stationsOnly";
      if (/your own hours/i.test(message)) return "ownHours";
      if (/only an owner/i.test(message)) return "ownerOnly";
      return "noAccess";
    case "P0002":
      // A break cut away by a correction of its shift meanwhile.
      return /unknown break/i.test(message) ? "breakGone" : "noAccess";
    default:
      return "failed";
  }
}
