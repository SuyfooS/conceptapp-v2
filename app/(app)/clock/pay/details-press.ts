import {
  type DetailsListRow,
  detailsFormOf,
  type RowDraft,
  type RowProblems,
  type RowSaved,
  rowChanged,
  rowPlan,
  withSaved,
} from "@domain/pay-details-list";
import { z } from "zod";
import { isStaleBuild, type KeepForPage } from "@/app/stale-build";
import type {
  DetailsActionResult,
  PayDetailsPerson,
  SetDetails,
  SetWage,
  WageActionResult,
} from "./pay-types";

/*
 * A press on the screen of everyone's details for payroll (closing the
 * pilot, PR 22), with no React, for its tests: the rows a press saves, one
 * after the other, each through the person page's own saves, and the way
 * back of the numbers saved. Each row is read as it is when its turn comes
 * (what is typed now, what the screen saved in it), so a press made while
 * another saves (Enter in another row) waits for it and then goes, as typed
 * then (`runPresses`). Each row says how it went as soon as it knows,
 * so a field typed again meanwhile keeps its new typing and never gets the
 * old problem back. A save that meets a page from the release before stops
 * the press: every row after it would meet it too.
 */

type Row = DetailsListRow<PayDetailsPerson>;
export type Field = "number" | "wage";
/** What is wrong in a row, in words, by field. */
export type Problems = Partial<Record<Field, string>>;
/** A number a press saved, and the one before it, for "ביטול". */
export type NumberSaved = { userId: string; previous: string | null };
/** A press: the rows it saves, and the row whose Enter pressed it (null for the dock). */
export type Press = { ids: readonly string[]; row: string | null };

type DetailsFailed = Extract<DetailsActionResult, { ok: false }>;
type WageFailed = Extract<WageActionResult, { ok: false }>;

/** How a row's press went, said on the row. */
export type RowAnswer =
  | { kind: "saved" }
  | { kind: "failed"; problems: Problems }
  /** Its number came back (`undoNumbers`). */
  | { kind: "undone" };

/** What a press reads and writes of the screen, each as it is at that moment. */
export type PressScreen = {
  /** The row as the page last drawn has it. */
  page(id: string): Row | undefined;
  /** What a press saved in the row, until the page has it too. */
  saved(id: string): RowSaved | undefined;
  /** What is typed in the row now. */
  draft(id: string): RowDraft | undefined;
  setDetails: SetDetails;
  setWage: SetWage;
  /** The business's today, `YYYY-MM-DD`. */
  today: string;
  /** Months closed for payroll, `YYYY-MM`. */
  closed: readonly string[];
  words: {
    plan(problems: RowProblems): Problems;
    details(result: DetailsFailed): string;
    wage(result: WageFailed): string;
  };
  /** A part of the row saved: the row reads it so. */
  keep(id: string, saved: RowSaved): void;
  /** The field's typing is saved: it goes, and the field shows the row's. */
  clear(id: string, field: Field): void;
  /** How the row went, as soon as it is known. */
  answer(id: string, answer: RowAnswer): void;
};

/** What a press did, for its toast and the keyboard's focus. */
export type PressSum = {
  /** Each row's last answer: everything sent saved, or something to say. */
  rows: Map<string, "saved" | "failed">;
  /** The numbers saved, each row's first number before. */
  numbers: NumberSaved[];
  /** How many wages saved: a press that saved one has no way back here. */
  wages: number;
  /** A save met a page from the release before, and the press stopped. */
  stale: { error: unknown } | null;
};

/** What a save that threw answers: nothing is sent again by itself. */
const FAILED = { ok: false, failure: "failed" } as const;

type Sent<R> = { result: R } | { stale: unknown };

/** A save's answer, `failed` when it threw, or the release before it met. */
async function send<R>(call: () => Promise<R>, failed: R): Promise<Sent<R>> {
  try {
    return { result: await call() };
  } catch (error) {
    return isStaleBuild(error) ? { stale: error } : { result: failed };
  }
}

/** The row as it reads now: the page's, with what a press saved in it. */
export function rowNow(screen: PressScreen, id: string): Row | undefined {
  const page = screen.page(id);
  return page ? withSaved(page, screen.saved(id)) : undefined;
}

/**
 * The rows of a press with something to send now (`rowChanged`, as the
 * dock counts them). Enter in a row with nothing new in it, the phone
 * keyboard's "done" key say, presses nothing, so the way back of the press
 * before stays on screen.
 */
export function rowsToSend(
  ids: readonly string[],
  screen: PressScreen,
): string[] {
  return ids.filter((id) => {
    const row = rowNow(screen, id);
    return row !== undefined && rowChanged(row, screen.draft(id));
  });
}

/** What the screen saved over: the number the page has now, for `withSaved`. */
const pageNumber = (screen: PressScreen, id: string) =>
  screen.page(id)?.details.payrollNumber ?? null;

/** A field's problem, kept only while the field holds what it was about. */
function stillTyped(
  problems: Problems,
  then: RowDraft | undefined,
  now: RowDraft | undefined,
): Problems {
  const kept: Problems = {};
  for (const field of ["number", "wage"] as const) {
    const problem = problems[field];
    if (problem && now?.[field] === then?.[field]) kept[field] = problem;
  }
  return kept;
}

const someProblem = (problems: Problems) =>
  problems.number !== undefined || problems.wage !== undefined;

/**
 * Saves the rows (`ids`), one after the other, each through the person
 * page's own saves: what each sends is read first by the same rules
 * (`rowPlan`), and nothing goes for a row its reader may not change. A row
 * that fails says why under its field while the others save.
 */
export async function pressRows(
  ids: readonly string[],
  screen: PressScreen,
): Promise<PressSum> {
  const sum: PressSum = { rows: new Map(), numbers: [], wages: 0, stale: null };
  for (const id of ids) {
    const row = rowNow(screen, id);
    if (!row) continue;
    const typed = screen.draft(id);
    const plan = rowPlan(row, typed, screen.today, screen.closed);
    if (plan.kind === "none") continue;
    if (plan.kind === "invalid") {
      screen.answer(id, {
        kind: "failed",
        problems: screen.words.plan(plan.problems),
      });
      sum.rows.set(id, "failed");
      continue;
    }
    const own: Problems = {};
    let stopped = false;
    if (plan.details) {
      const details = plan.details;
      const sent = await send(() => screen.setDetails(id, details), FAILED);
      if ("stale" in sent) {
        sum.stale = { error: sent.stale };
        own.number = screen.words.details(FAILED);
        stopped = true;
      } else if (sent.result.ok) {
        sum.numbers.push({ userId: id, previous: plan.previous });
        screen.keep(id, {
          number: { value: plan.saved.number, over: pageNumber(screen, id) },
        });
        if (screen.draft(id)?.number === details.payrollNumber) {
          screen.clear(id, "number");
        }
      } else {
        own.number = screen.words.details(sent.result);
      }
    }
    if (plan.wage && !stopped) {
      const wage = plan.wage;
      const sent = await send(() => screen.setWage(id, wage), FAILED);
      if ("stale" in sent) {
        sum.stale = { error: sent.stale };
        own.wage = screen.words.wage(FAILED);
        stopped = true;
      } else if (sent.result.ok) {
        sum.wages += 1;
        if (plan.saved.wage) screen.keep(id, { wage: plan.saved.wage });
        if (screen.draft(id)?.wage === wage.amount) screen.clear(id, "wage");
      } else {
        own.wage = screen.words.wage(sent.result);
      }
    }
    // Said only under a field that still holds what was sent: one typed
    // again meanwhile is the person's, to press again.
    const problems = stillTyped(own, typed, screen.draft(id));
    if (someProblem(problems)) {
      screen.answer(id, { kind: "failed", problems });
      sum.rows.set(id, "failed");
    } else if (!someProblem(own)) {
      screen.answer(id, { kind: "saved" });
      sum.rows.set(id, "saved");
    }
    if (stopped) break;
  }
  return sum;
}

/**
 * The first press and every press made while it saved (`waiting`, which it
 * takes from), one after the other, each row read when its turn comes: what
 * they did, all told, and the presses it ran. A row's last answer counts,
 * and its first number before is the way back's. A page from the release
 * before stops it, and the presses waiting go with it.
 */
export async function runPresses(
  first: Press,
  waiting: Press[],
  screen: PressScreen,
): Promise<{ sum: PressSum; presses: Press[] }> {
  const all: PressSum = { rows: new Map(), numbers: [], wages: 0, stale: null };
  const presses: Press[] = [];
  let press: Press | undefined = first;
  while (press) {
    presses.push(press);
    const sum = await pressRows(press.ids, screen);
    for (const [id, how] of sum.rows) all.rows.set(id, how);
    for (const number of sum.numbers) {
      if (!all.numbers.some((one) => one.userId === number.userId)) {
        all.numbers.push(number);
      }
    }
    all.wages += sum.wages;
    if (sum.stale) {
      all.stale = sum.stale;
      waiting.length = 0;
      break;
    }
    press = waiting.shift();
  }
  return { sum: all, presses };
}

/**
 * "ביטול": the numbers before come back, through the same save, the number
 * alone. Each row says it again if it fails; one that comes back loses its
 * saved mark. A page from the release before stops it.
 */
export async function undoNumbers(
  numbers: readonly NumberSaved[],
  screen: PressScreen,
): Promise<{ failed: string[]; stale: { error: unknown } | null }> {
  const failed: string[] = [];
  for (const { userId, previous } of numbers) {
    if (!screen.page(userId)) continue;
    const sent = await send(
      () => screen.setDetails(userId, detailsFormOf(previous ?? "")),
      FAILED,
    );
    const result = "stale" in sent ? FAILED : sent.result;
    if (result.ok) {
      screen.keep(userId, {
        number: { value: previous, over: pageNumber(screen, userId) },
      });
      screen.answer(userId, { kind: "undone" });
    } else {
      screen.answer(userId, {
        kind: "failed",
        problems: { number: screen.words.details(result) },
      });
      failed.push(userId);
    }
    if ("stale" in sent) return { failed, stale: { error: sent.stale } };
  }
  return { failed, stale: null };
}

/** Where the keyboard is as a press is done, for where it goes then. */
export type FocusNow =
  /** Nothing holds it (`focusLost`): the body, a press disabled, nothing drawn. */
  | { at: "lost" }
  /** On the dock's press, which can still be pressed. */
  | { at: "dock" }
  /** On a row's field or name (`data-row`); `refused`, a field marked wrong. */
  | { at: "row"; row: string; refused: boolean }
  /** Anywhere else the person put it. */
  | { at: "elsewhere" };

/**
 * Where the keyboard goes once a press is done, from where it is now. It
 * stays where the person went on to meanwhile (another row they type in, a
 * link, the dock after an Enter): the toast says what the press did. A
 * press that failed rows sends it to the first field that says what is
 * wrong from a focus lost, from the dock that pressed it, or from a row of
 * the press, and leaves it on a field of the press that is marked wrong
 * itself. One that failed nothing goes on only from a focus lost (a wage
 * saved by Enter took its field away), to the row pressed, else the title.
 */
export function focusMove(
  now: FocusNow,
  press: { failed: readonly string[]; row: string | null },
): "stay" | "refused" | "row" {
  if (press.failed.length === 0) return now.at === "lost" ? "row" : "stay";
  if (now.at === "lost") return "refused";
  if (now.at === "dock") return press.row === null ? "refused" : "stay";
  if (now.at !== "row") return "stay";
  const failed = press.failed.includes(now.row);
  if (failed && now.refused) return "stay";
  return failed || now.row === press.row ? "refused" : "stay";
}

/**
 * Whether the press's "ביטול" takes the keyboard as it shows: a press of
 * the dock that saved numbers and no wage (`undo`), failed nothing, and
 * left nothing to save (`left`, the rows changed now), with the keyboard
 * still where the press left it, on the dock or lost. Never from a field
 * the person went on to meanwhile, where their next Enter would press it.
 */
export function undoTakesFocus({
  fromDock,
  failed,
  undo,
  left,
  now,
}: {
  fromDock: boolean;
  failed: number;
  undo: boolean;
  left: number;
  now: FocusNow;
}): boolean {
  return (
    fromDock &&
    failed === 0 &&
    undo &&
    left === 0 &&
    (now.at === "dock" || now.at === "lost")
  );
}

/**
 * The toast as a press starts: one with "ביטול" goes, which the press would
 * race; any other stays until the press says its own, so what the press
 * before said ("ביטול" done, say) is still drawn and heard.
 */
export function toastAtPress<T extends { undo: unknown }>(
  last: T | null,
): T | null {
  return last?.undo ? null : last;
}

/** What a press across a release keeps for the page loaded again: the month's typing. */
export const KeptDrafts = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  drafts: z.record(
    z.string().max(64),
    z.object({
      number: z.string().max(40).optional(),
      wage: z.string().max(40).optional(),
    }),
  ),
});

export type KeptDrafts = z.infer<typeof KeptDrafts>;

/** Under what the screen keeps it, which the screen alone takes back. */
export const KEPT_DRAFTS = "pay-details";

/**
 * What is typed and not saved, kept for the page loaded again for a release
 * (`reloadForRelease`'s `keep`), for the month on screen; nothing when
 * nothing is typed.
 */
export function keepDrafts(
  month: string,
  drafts: Readonly<Record<string, RowDraft>>,
): KeepForPage | undefined {
  const typed = Object.fromEntries(
    Object.entries(drafts).filter(
      ([, draft]) => draft.number !== undefined || draft.wage !== undefined,
    ),
  );
  if (Object.keys(typed).length === 0) return undefined;
  const value: KeptDrafts = { month, drafts: typed };
  return { of: "pay-details", value, words: "typed" };
}

/** What comes back on the page loaded again: the month's typing, for that month only. */
export function draftsBack(
  kept: KeptDrafts | null,
  month: string,
): Record<string, RowDraft> | null {
  if (!kept || kept.month !== month) return null;
  return Object.keys(kept.drafts).length > 0 ? kept.drafts : null;
}
