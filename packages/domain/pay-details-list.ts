import { isStaff, type Role } from "./modules";
import { type WageCan, wageCan } from "./payroll-access";
import {
  DEFAULT_DETAILS,
  type DetailsForm,
  type EmploymentPeriod,
  type PayrollDetails,
  parseDetailsForm,
  wageFloorOf,
} from "./payroll-details";
import { EMPTY_DATE } from "./typed-date";
import { cleanTyped } from "./typed-text";
import {
  firstOpenDay,
  parseWageForm,
  type WageForm,
  type WageFormErrors,
  type WageRow,
  wageFromBounds,
  wageNow,
} from "./wages";

/*
 * Pay details for everyone, on one screen (closing the pilot, PR 22): each
 * person's payroll number and, where none is set yet, an hourly wage, typed
 * for the whole team before the first month's file. A row saves through the
 * person page's own saves (`setDetailsAction`, `setWageAction` in
 * app/(app)/clock/pay/actions.ts), so their checks, the database's refusals
 * and the log's lines hold as they are. These say who is listed and in what
 * order, what is missing, where a wage typed here starts, and what a row's
 * press sends: never anything for a row its reader may not change
 * (`wageCan`).
 */

/** Someone in the business, as the screen reads them. */
export type DetailsListPerson = {
  userId: string;
  name: string | null;
  role: Role;
  /** Still in the business: one who left is listed only with shifts in the month. */
  active: boolean;
};

/** A wage as the row shows it: how much, and from which day. */
export type DetailsListAmount = { agorot: number; from: string };

export type DetailsListWage = {
  /** The wage on the day a new one here would start (else today's); null with none. */
  atStart: DetailsListAmount | null;
  /** The next different wage after that day, set ahead; null with none. */
  later: DetailsListAmount | null;
  /**
   * Where a wage typed here starts: the screen's day, or the start a holder
   * set when that is later. Null when none is typed here: one is set already
   * (it changes on the person's page, from a day and with a note), or the
   * reader may not set theirs.
   */
  from: string | null;
  /** No wage on that day, for someone on the staff who isn't an owner: counted. */
  missing: boolean;
  /** No wage may start before this: the start a holder set (payroll P5). */
  startsOn: string | null;
};

export type DetailsListRow<P extends DetailsListPerson = DetailsListPerson> = {
  person: P;
  /** Left the business, with shifts or days away in the month still to pay. */
  former: boolean;
  /**
   * Has shifts in the month: a number missing here is one the month's file
   * lacks, as the month's card counts it (`lacksNumber`).
   */
  worked: boolean;
  /** What the reader may do with this row: the wage's rules (`wageCan`). */
  can: WageCan;
  /** Their details now; a save here sends the number alone (`detailsFormOf`). */
  details: PayrollDetails;
  /** No payroll number, for someone who isn't an owner: counted. */
  numberMissing: boolean;
  wage: DetailsListWage;
};

export type DetailsList<P extends DetailsListPerson = DetailsListPerson> = {
  /**
   * Missing a number first (who worked in the month before the rest), then
   * a wage, then everyone else; by name within each.
   */
  rows: DetailsListRow<P>[];
  /** Where a wage typed here starts; null when no wage may start now. */
  from: string | null;
  counts: DetailsCounts;
};

/** What is missing: numbers in the team, those of them who worked in the month, wages. */
export type DetailsCounts = {
  noNumber: number;
  /** Of `noNumber`, with shifts in the month: the month's card's count. */
  noNumberWorked: number;
  noWage: number;
};

/**
 * The day a wage typed on the screen starts, for the month it is for (the
 * pay screens' month, `YYYY-MM`): its first day, or the first of last month
 * when it is older, which is as far back as a wage may go
 * (`wageFromBounds`), and past every month closed for payroll
 * (`firstOpenDay`, payroll P9). Null past a year ahead.
 */
export function detailsWageStart(
  month: string,
  today: string,
  closed: readonly string[],
): string | null {
  const { earliest, latest } = wageFromBounds(today);
  const first = `${month}-01`;
  const day = firstOpenDay(first > earliest ? first : earliest, closed);
  return day <= latest ? day : null;
}

/** A person's own start: the screen's day, or their start once later, past closed months. */
function personStart(
  start: string | null,
  startsOn: string | null,
  closed: readonly string[],
  latest: string,
): string | null {
  if (start === null) return null;
  const day = firstOpenDay(
    startsOn !== null && startsOn > start ? startsOn : start,
    closed,
  );
  return day <= latest ? day : null;
}

const byName = (a: { name: string | null }, b: { name: string | null }) =>
  (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0) ||
  (a.name ?? "").localeCompare(b.name ?? "", "he");

// A missing number the month's file lacks comes first: the one the month's
// card sent the reader here for.
const groupOf = (row: DetailsListRow<DetailsListPerson>) =>
  row.numberMissing ? (row.worked ? 0 : 1) : row.wage.missing ? 2 : 3;

/**
 * Everyone's details for payroll, for `reader` (a pay holder): the staff
 * now, and anyone on it who left with shifts or days away in the month
 * (`worked`, `away`), as the month's list and file have them
 * (`payListOf`); never the accountant, who has no hours here. Each with
 * what the reader may do (`wageCan`), whether the number is missing, and
 * their wage on the day a new one would start. Owners are listed and never
 * counted as missing anything, as on the month's screen: an owner is often
 * paid otherwise.
 */
export function payDetailsList<P extends DetailsListPerson>(input: {
  people: readonly P[];
  details: ReadonlyMap<string, PayrollDetails>;
  wages: ReadonlyMap<string, readonly WageRow[]>;
  periods: ReadonlyMap<string, readonly EmploymentPeriod[]>;
  /** Who has shifts in the month. */
  worked: { has(userId: string): boolean };
  /** Who has days away in the month (`awayInMonth`), shifts or not. */
  away: { has(userId: string): boolean };
  /** Months closed for payroll, `YYYY-MM`. */
  closed: readonly string[];
  /** The month the screen is for, `YYYY-MM`. */
  month: string;
  /** The business's today, `YYYY-MM-DD`. */
  today: string;
  reader: { userId: string; role: Role; viewOnly: boolean };
}): DetailsList<P> {
  const { people, closed, today, reader } = input;
  const from = detailsWageStart(input.month, today, closed);
  const { latest } = wageFromBounds(today);
  const rows = people
    .filter(
      (person) =>
        isStaff(person.role) &&
        (person.active ||
          input.worked.has(person.userId) ||
          input.away.has(person.userId)),
    )
    .map((person): DetailsListRow<P> => {
      const details = input.details.get(person.userId) ?? DEFAULT_DETAILS;
      const startsOn = wageFloorOf(input.periods.get(person.userId) ?? []);
      const day = personStart(from, startsOn, closed, latest);
      const { current, next } = wageNow(
        input.wages.get(person.userId) ?? [],
        day ?? today,
      );
      const can = wageCan(reader, person, people);
      const owner = person.role === "owner";
      return {
        person,
        former: !person.active,
        worked: input.worked.has(person.userId),
        can,
        details,
        numberMissing: !owner && details.payrollNumber === null,
        wage: {
          atStart: current,
          later: next,
          from: can === "set" && day !== null && current === null ? day : null,
          missing: !owner && current === null,
          startsOn,
        },
      };
    })
    .sort((a, b) => groupOf(a) - groupOf(b) || byName(a.person, b.person));
  return {
    rows,
    from,
    counts: {
      noNumber: rows.filter((row) => row.numberMissing).length,
      noNumberWorked: rows.filter((row) => row.numberMissing && row.worked)
        .length,
      noWage: rows.filter((row) => row.wage.missing).length,
    },
  };
}

/**
 * The rows in the order the screen first drew them (`first`, ids), so a row
 * saved never jumps out from under the next one being typed: those still
 * here in that order, then any new ones in theirs.
 */
export function keptOrder<R extends { person: { userId: string } }>(
  first: readonly string[],
  rows: readonly R[],
): R[] {
  const byId = new Map(rows.map((row) => [row.person.userId, row]));
  const kept = first.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
  const known = new Set(first);
  return [...kept, ...rows.filter((row) => !known.has(row.person.userId))];
}

/** What is typed in a row and not saved yet; a field left alone is absent. */
export type RowDraft = { number?: string; wage?: string };

/**
 * What a press saved in a row, as the row will read it once the page is
 * drawn again: the number (`value`, null for none), with the number the
 * page had as it was saved (`over`), and the wage from its day.
 */
export type RowSaved = {
  number?: { value: string | null; over: string | null };
  wage?: DetailsListAmount;
};

/**
 * A row with what a press saved in it, until the page drawn again says so
 * too: the field then shows what was saved, never the value before for a
 * moment. The number saved reads only while the page still has the one it
 * was saved over: once the page has another (this save's, or one saved
 * since elsewhere), the page's is the row's. A wage the page already has
 * stays the page's.
 */
export function withSaved<R extends DetailsListRow>(
  row: R,
  saved: RowSaved | undefined,
): R {
  if (!saved) return row;
  let next = row;
  const number = saved.number;
  if (number && row.details.payrollNumber === number.over) {
    next = {
      ...next,
      details: { ...next.details, payrollNumber: number.value },
      numberMissing: next.person.role !== "owner" && number.value === null,
    };
  }
  if (saved.wage && next.wage.atStart === null) {
    next = {
      ...next,
      wage: { ...next.wage, atStart: saved.wage, from: null, missing: false },
    };
  }
  return next;
}

/**
 * What a press saved that the page drawn (`rows`) doesn't say yet: a number
 * goes once the page has it, a wage once the page has one on its day. From
 * then on the page's is the row's, whatever it says next: a number changed
 * back elsewhere to the one this one was saved over included, which
 * `withSaved` would otherwise read as the page not caught up yet. A row the
 * page doesn't have keeps what it saved. The same object when nothing went.
 */
export function unsettled(
  known: Readonly<Record<string, RowSaved>>,
  rows: readonly DetailsListRow[],
): Readonly<Record<string, RowSaved>> {
  const page = new Map(rows.map((row) => [row.person.userId, row]));
  let went = false;
  const left: Record<string, RowSaved> = {};
  for (const [id, saved] of Object.entries(known)) {
    const row = page.get(id);
    const number =
      row && saved.number?.value === row.details.payrollNumber
        ? undefined
        : saved.number;
    const wage = row && row.wage.atStart !== null ? undefined : saved.wage;
    if (number !== saved.number || wage !== saved.wage) went = true;
    if (number || wage) {
      left[id] = { ...(number ? { number } : {}), ...(wage ? { wage } : {}) };
    }
  }
  return went ? left : known;
}

/** A row as its press reads it. */
export type PlanRow = Pick<DetailsListRow, "can" | "details"> & {
  wage: Pick<DetailsListWage, "from" | "startsOn">;
};

/** A payroll number as the save reads it: any keyboard's digits, no space at its ends. */
export function typedNumber(text: string): string {
  return cleanTyped(text).trim();
}

/** The number typed differs from the one saved (an empty field clears it). */
export function numberChanged(row: PlanRow, draft?: RowDraft): boolean {
  return (
    row.can === "set" &&
    draft?.number !== undefined &&
    typedNumber(draft.number) !== (row.details.payrollNumber ?? "")
  );
}

/** A wage is typed where one may be. */
export function wageTyped(row: PlanRow, draft?: RowDraft): boolean {
  return (
    row.can === "set" &&
    row.wage.from !== null &&
    draft?.wage !== undefined &&
    draft.wage.trim() !== ""
  );
}

/** The row has something to save. */
export function rowChanged(row: PlanRow, draft?: RowDraft): boolean {
  return numberChanged(row, draft) || wageTyped(row, draft);
}

/**
 * The details form the person page's save takes, for the number alone
 * (`numberOnly`): the rest day, the Hours law, school and the birth date are
 * never sent, so one changed elsewhere since the screen was drawn stays as
 * it is. The rest of the form is left blank, which a save that read it
 * would refuse rather than write. The database then logs only the number's
 * field.
 */
export function detailsFormOf(payrollNumber: string): DetailsForm {
  return {
    payrollNumber,
    restDay: "",
    hoursLaw: "",
    compulsoryEducation: false,
    birth: EMPTY_DATE,
    numberOnly: true,
  };
}

/** What is wrong in a row before anything is sent, by field. */
export type RowProblems = {
  number?: "invalid";
  /** The wage's amount. */
  amount?: NonNullable<WageFormErrors["amount"]>;
  /** The wage's day: closed for payroll since the screen was drawn, say. */
  from?: NonNullable<WageFormErrors["from"]>;
};

export type RowPlan =
  /** Nothing to send: nothing changed, or the reader may not change the row. */
  | { kind: "none" }
  /** Something typed is wrong, said under its field; nothing of the row goes. */
  | { kind: "invalid"; problems: RowProblems }
  | {
      kind: "send";
      /** The number, through the details' save; null when it didn't change. */
      details: DetailsForm | null;
      /** The wage, through the wage's save; null when none was typed. */
      wage: WageForm | null;
      /** The number before, for the way back. */
      previous: string | null;
      /** What the row reads once each part is saved. */
      saved: { number: string | null; wage: DetailsListAmount | null };
    };

/**
 * What a row's press sends, read by the same rules as the saves it goes
 * through (`parseDetailsForm`, `parseWageForm`, against the business's
 * `today` and the months closed for payroll). Nothing for a row the reader
 * may not change, whatever is typed in it: no wage goes for a reader who may
 * not set it.
 */
export function rowPlan(
  row: PlanRow,
  draft: RowDraft | undefined,
  today: string,
  closed: readonly string[],
): RowPlan {
  if (row.can !== "set" || !rowChanged(row, draft)) return { kind: "none" };
  const problems: RowProblems = {};
  let details: DetailsForm | null = null;
  if (numberChanged(row, draft) && draft?.number !== undefined) {
    details = detailsFormOf(draft.number);
    if (!parseDetailsForm(details, today, { birth: false }).ok) {
      problems.number = "invalid";
    }
  }
  let wage: WageForm | null = null;
  let amount: DetailsListAmount | null = null;
  if (wageTyped(row, draft) && row.wage.from && draft?.wage !== undefined) {
    wage = { amount: draft.wage, from: row.wage.from, note: "" };
    const read = parseWageForm(wage, today, row.wage.startsOn, closed);
    if (read.ok) amount = { agorot: read.agorot, from: read.from };
    else {
      if (read.errors.amount) problems.amount = read.errors.amount;
      if (read.errors.from) problems.from = read.errors.from;
    }
  }
  if (problems.number || problems.amount || problems.from) {
    return { kind: "invalid", problems };
  }
  return {
    kind: "send",
    details,
    wage,
    previous: row.details.payrollNumber,
    saved: {
      number: details ? typedNumber(details.payrollNumber) || null : null,
      wage: amount,
    },
  };
}
