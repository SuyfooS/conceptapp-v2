import {
  detailsFormOf,
  payDetailsList,
  type RowDraft,
  type RowSaved,
} from "@domain/pay-details-list";
import { DEFAULT_DETAILS } from "@domain/payroll-details";
import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadForRelease, takeKept } from "@/app/stale-build";
import {
  draftsBack,
  type Field,
  type FocusNow,
  focusMove,
  KEPT_DRAFTS,
  KeptDrafts,
  keepDrafts,
  type Press,
  type PressScreen,
  pressRows,
  type RowAnswer,
  rowsToSend,
  runPresses,
  toastAtPress,
  undoNumbers,
  undoTakesFocus,
} from "./details-press";
import type {
  DetailsActionResult,
  PayDetailsPerson,
  WageActionResult,
} from "./pay-types";

/*
 * A press on the screen of everyone's details for payroll (closing the
 * pilot, PR 22), over a screen stood in for: the rows as the app's own
 * `payDetailsList` works them out, what is typed, and saves that answer
 * when the test says. It holds what the screen promises: a press of two
 * rows where one is refused says so on that row while the other saves;
 * typing in a row while it saves is kept, and never gets the old problem
 * back; Enter in a row while another saves goes once that one is done, as
 * typed then, and nothing saved goes twice; the way back sends the number
 * alone; and a page from the release before stops the press, keeping what
 * is typed for the page loaded again.
 */

const TODAY = "2026-11-05";
const URI = "00000000-0000-4000-a000-000000000001";
const NOA = "00000000-0000-4000-a000-000000000003";
const MAYA = "00000000-0000-4000-a000-000000000004";

const person = (userId: string, name: string, role: "owner" | "worker") =>
  ({
    userId,
    name,
    photo: null,
    form: "x",
    role,
    active: true,
  }) satisfies PayDetailsPerson;

/** October, read by its owner: Noa with a number and a wage, Maya with neither. */
const ROWS = payDetailsList({
  people: [
    person(URI, "Uri", "owner"),
    person(NOA, "Noa", "worker"),
    person(MAYA, "Maya", "worker"),
  ],
  details: new Map([[NOA, { ...DEFAULT_DETAILS, payrollNumber: "102" }]]),
  wages: new Map([
    [
      NOA,
      [
        {
          id: "w1",
          agorot: 3800,
          from: "2026-10-01",
          setAt: "2026-09-28T07:00:00.000Z",
          setBy: URI,
          note: null,
        },
      ],
    ],
  ]),
  periods: new Map(),
  worked: new Set([NOA, MAYA]),
  away: new Set(),
  closed: [],
  month: "2026-10",
  today: TODAY,
  reader: { userId: URI, role: "owner", viewOnly: false },
}).rows;

type Saves = {
  setDetails?: PressScreen["setDetails"];
  setWage?: PressScreen["setWage"];
};

/** The screen, as typed (`drafts`), with saves that answer as told. */
function screenOf(drafts: Record<string, RowDraft>, saves: Saves = {}) {
  const known: Record<string, RowSaved> = {};
  const answers: [string, RowAnswer][] = [];
  const cleared: [string, Field][] = [];
  const setDetails = vi.fn<PressScreen["setDetails"]>(
    saves.setDetails ?? (async () => ({ ok: true })),
  );
  const setWage = vi.fn<PressScreen["setWage"]>(
    saves.setWage ?? (async () => ({ ok: true })),
  );
  const screen: PressScreen = {
    page: (id) => ROWS.find((row) => row.person.userId === id),
    saved: (id) => known[id],
    draft: (id) => drafts[id],
    setDetails,
    setWage,
    today: TODAY,
    closed: [],
    words: {
      plan: (problems) => ({
        number: problems.number ? "number: invalid" : undefined,
        wage: problems.amount ? `amount: ${problems.amount}` : undefined,
      }),
      details: (result) => `details: ${result.failure}`,
      wage: (result) => `wage: ${result.failure}`,
    },
    keep: (id, more) => {
      known[id] = { ...known[id], ...more };
    },
    clear: (id, field) => {
      const { [field]: _gone, ...rest } = drafts[id] ?? {};
      drafts[id] = rest;
      cleared.push([id, field]);
    },
    answer: (id, answer) => {
      answers.push([id, answer]);
    },
  };
  return { screen, known, answers, cleared, drafts, setDetails, setWage };
}

/** A save the test answers when it says. */
function later<R>() {
  let answer: (value: R) => void = () => {};
  const promise = new Promise<R>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

const sentNumbers = (calls: unknown[][]) =>
  calls.map(([id, form]) => [
    id,
    (form as { payrollNumber: string }).payrollNumber,
  ]);

describe("a press of several rows", () => {
  it("saves one row while another, refused, says why on its own", async () => {
    const { screen, known, answers, drafts, setDetails, setWage } = screenOf(
      {
        [MAYA]: { number: "104", wage: "34" },
        [NOA]: { number: "101" },
      },
      {
        setDetails: async (id) =>
          id === NOA ? { ok: false, failure: "numberTaken" } : { ok: true },
      },
    );
    const sum = await pressRows([MAYA, NOA], screen);
    // Each through the person page's saves, the number alone.
    expect(setDetails.mock.calls).toEqual([
      [MAYA, detailsFormOf("104")],
      [NOA, detailsFormOf("101")],
    ]);
    expect(setDetails.mock.calls[0]?.[1]).toMatchObject({ numberOnly: true });
    expect(setWage.mock.calls).toEqual([
      [MAYA, { amount: "34", from: "2026-10-01", note: "" }],
    ]);
    expect(answers).toEqual([
      [MAYA, { kind: "saved" }],
      [NOA, { kind: "failed", problems: { number: "details: numberTaken" } }],
    ]);
    expect([...sum.rows]).toEqual([
      [MAYA, "saved"],
      [NOA, "failed"],
    ]);
    // Maya's row reads what was saved, over the page's none; Noa's typing stays.
    expect(known[MAYA]).toEqual({
      number: { value: "104", over: null },
      wage: { agorot: 3400, from: "2026-10-01" },
    });
    expect(drafts[MAYA]).toEqual({});
    expect(drafts[NOA]).toEqual({ number: "101" });
    expect(sum.numbers).toEqual([{ userId: MAYA, previous: null }]);
    expect(sum.wages).toBe(1);
    expect(sum.stale).toBeNull();
  });

  it("says a typing mistake at once, and sends nothing of that row", async () => {
    const { screen, answers, setDetails, setWage } = screenOf({
      [MAYA]: { number: "10 4", wage: "34" },
      [NOA]: { number: "105" },
    });
    const sum = await pressRows([MAYA, NOA], screen);
    expect(sentNumbers(setDetails.mock.calls)).toEqual([[NOA, "105"]]);
    expect(setWage).not.toHaveBeenCalled();
    expect(answers[0]).toEqual([
      MAYA,
      { kind: "failed", problems: { number: "number: invalid" } },
    ]);
    expect(sum.rows.get(MAYA)).toBe("failed");
    expect(sum.numbers).toEqual([{ userId: NOA, previous: "102" }]);
  });
});

describe("typing in a row while it saves", () => {
  it("keeps what was typed since, over what was saved", async () => {
    const save = later<DetailsActionResult>();
    const { screen, known, cleared, drafts } = screenOf(
      { [NOA]: { number: "105" } },
      { setDetails: () => save.promise },
    );
    const pressing = pressRows([NOA], screen);
    drafts[NOA] = { number: "1055" };
    save.answer({ ok: true });
    await pressing;
    expect(known[NOA]?.number).toEqual({ value: "105", over: "102" });
    expect(cleared).toEqual([]);
    expect(drafts[NOA]).toEqual({ number: "1055" });
  });

  it("never brings a problem back to a field typed again meanwhile", async () => {
    const save = later<DetailsActionResult>();
    const { screen, answers, drafts } = screenOf(
      { [MAYA]: { number: "101" } },
      { setDetails: () => save.promise },
    );
    const pressing = pressRows([MAYA], screen);
    drafts[MAYA] = { number: "107" };
    save.answer({ ok: false, failure: "numberTaken" });
    const sum = await pressing;
    expect(answers).toEqual([]);
    expect(sum.rows.has(MAYA)).toBe(false);
  });
});

describe("Enter in a row while another saves", () => {
  it("goes once that one is done, as typed then, and nothing saved goes twice", async () => {
    const save = later<DetailsActionResult>();
    const { screen, setDetails, setWage } = screenOf(
      { [NOA]: { number: "105" } },
      {
        setDetails: (id) =>
          id === NOA ? save.promise : Promise.resolve({ ok: true }),
      },
    );
    const waiting: Press[] = [];
    const running = runPresses({ ids: [NOA], row: NOA }, waiting, screen);
    // While Noa's saves: Maya's row typed, and Enter in it, twice; then
    // Enter in Noa's again, with nothing new in it.
    screen.draft = (id) =>
      id === MAYA ? { number: "106", wage: "34" } : undefined;
    waiting.push({ ids: [MAYA], row: MAYA });
    waiting.push({ ids: [MAYA], row: MAYA });
    waiting.push({ ids: [NOA], row: NOA });
    save.answer({ ok: true });
    const { sum, presses } = await running;
    expect(sentNumbers(setDetails.mock.calls)).toEqual([
      [NOA, "105"],
      [MAYA, "106"],
    ]);
    // Her wage once: the second Enter finds it saved.
    expect(setWage).toHaveBeenCalledTimes(1);
    expect(presses.map((one) => one.row)).toEqual([NOA, MAYA, MAYA, NOA]);
    expect(waiting).toEqual([]);
    expect([...sum.rows]).toEqual([
      [NOA, "saved"],
      [MAYA, "saved"],
    ]);
    expect(sum.numbers).toEqual([
      { userId: NOA, previous: "102" },
      { userId: MAYA, previous: null },
    ]);
  });

  it("keeps a row's first number before, for the way back, when it saved twice", async () => {
    const drafts: Record<string, RowDraft> = { [NOA]: { number: "105" } };
    const { screen } = screenOf(drafts);
    const waiting: Press[] = [{ ids: [NOA], row: NOA }];
    // Typed again before the second Enter's turn.
    const setDetails = screen.setDetails;
    screen.setDetails = async (id, form) => {
      if (form.payrollNumber === "105") drafts[NOA] = { number: "106" };
      return setDetails(id, form);
    };
    const { sum } = await runPresses({ ids: [NOA], row: NOA }, waiting, screen);
    expect(sum.numbers).toEqual([{ userId: NOA, previous: "102" }]);
  });
});

describe("Enter in a row with nothing to send", () => {
  it("presses nothing, so the way back of the press before stays", async () => {
    const { screen } = screenOf({
      // Uri's own row, which he may not change; Noa's number typed as it
      // is, and a wage where one is set; Maya's number typed wrong.
      [URI]: { number: "100" },
      [NOA]: { number: "102", wage: "40" },
      [MAYA]: { number: "10 4" },
    });
    expect(rowsToSend([URI], screen)).toEqual([]);
    expect(rowsToSend([NOA], screen)).toEqual([]);
    expect(rowsToSend(["someone gone"], screen)).toEqual([]);
    // A number typed wrong still goes, to say why on its row.
    expect(rowsToSend([URI, NOA, MAYA], screen)).toEqual([MAYA]);
    // Once saved, the row has nothing new: Enter in it again sends nothing.
    screen.draft = (id) => (id === MAYA ? { number: "104" } : undefined);
    expect(rowsToSend([MAYA], screen)).toEqual([MAYA]);
    await pressRows([MAYA], screen);
    screen.draft = () => undefined;
    expect(rowsToSend([MAYA], screen)).toEqual([]);
    screen.draft = (id) => (id === MAYA ? { number: "104" } : undefined);
    expect(rowsToSend([MAYA], screen)).toEqual([]);
  });
});

describe("the way back", () => {
  it("sends each number before alone, and says the one refused", async () => {
    const { screen, known, answers, setDetails } = screenOf(
      {},
      {
        setDetails: async (id) =>
          id === MAYA ? { ok: false, failure: "failed" } : { ok: true },
      },
    );
    const back = await undoNumbers(
      [
        { userId: NOA, previous: "102" },
        { userId: MAYA, previous: null },
      ],
      screen,
    );
    expect(setDetails.mock.calls).toEqual([
      [NOA, detailsFormOf("102")],
      [MAYA, detailsFormOf("")],
    ]);
    expect(known[NOA]?.number).toEqual({ value: "102", over: "102" });
    expect(answers).toEqual([
      [NOA, { kind: "undone" }],
      [MAYA, { kind: "failed", problems: { number: "details: failed" } }],
    ]);
    expect(back).toEqual({ failed: [MAYA], stale: null });
  });
});

describe("a press on a page from the release before", () => {
  const stale = () =>
    new UnrecognizedActionError('Server Action "00abc" was not found.');

  it("stops, sends nothing after it, and lets the presses waiting go", async () => {
    const { screen, answers, setDetails } = screenOf(
      { [NOA]: { number: "105" }, [MAYA]: { number: "106" } },
      {
        setDetails: async () => {
          throw stale();
        },
      },
    );
    const waiting: Press[] = [{ ids: [MAYA], row: MAYA }];
    const { sum } = await runPresses(
      { ids: [NOA, MAYA], row: null },
      waiting,
      screen,
    );
    expect(setDetails).toHaveBeenCalledTimes(1);
    expect(sum.stale?.error).toBeInstanceOf(UnrecognizedActionError);
    expect(waiting).toEqual([]);
    // Said as a failure, should the page stay.
    expect(answers).toEqual([
      [NOA, { kind: "failed", problems: { number: "details: failed" } }],
    ]);
  });

  it("says any other error failed, and goes on", async () => {
    const { screen, setWage } = screenOf(
      { [NOA]: { number: "105" }, [MAYA]: { wage: "34" } },
      {
        setDetails: async () => {
          throw new Error("offline");
        },
        setWage: async (): Promise<WageActionResult> => ({ ok: true }),
      },
    );
    const sum = await pressRows([NOA, MAYA], screen);
    expect(sum.stale).toBeNull();
    expect(sum.rows.get(NOA)).toBe("failed");
    expect(setWage).toHaveBeenCalledTimes(1);
  });
});

describe("what is typed, kept across a release", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the month's typing only, and puts it back for that month", () => {
    const keep = keepDrafts("2026-10", {
      [NOA]: { number: "105" },
      [MAYA]: { wage: "34" },
      [URI]: {},
    });
    expect(keep).toEqual({
      of: KEPT_DRAFTS,
      value: {
        month: "2026-10",
        drafts: { [NOA]: { number: "105" }, [MAYA]: { wage: "34" } },
      },
      words: "typed",
    });
    expect(keepDrafts("2026-10", { [URI]: {} })).toBeUndefined();
    const kept = KeptDrafts.parse(JSON.parse(JSON.stringify(keep?.value)));
    expect(draftsBack(kept, "2026-10")).toEqual({
      [NOA]: { number: "105" },
      [MAYA]: { wage: "34" },
    });
    expect(draftsBack(kept, "2026-11")).toBeNull();
    expect(draftsBack(null, "2026-10")).toBeNull();
    expect(
      KeptDrafts.safeParse({
        month: "2026-10",
        drafts: { [NOA]: { number: 5 } },
      }).success,
    ).toBe(false);
  });

  it("goes through the page loaded again, for the same person at the same address", () => {
    const storage = new Map<string, string>();
    const reload = vi.fn();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        location: { reload, pathname: "/clock/pay/details" },
      }),
    );
    const person = `${URI}:business`;
    const keep = keepDrafts("2026-10", { [NOA]: { number: "105" } });
    expect(
      reloadForRelease(
        new UnrecognizedActionError('Server Action "00abc" was not found.'),
        person,
        keep,
      ),
    ).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      draftsBack(takeKept(person, KEPT_DRAFTS, KeptDrafts), "2026-10"),
    ).toEqual({ [NOA]: { number: "105" } });
    // Once only.
    expect(takeKept(person, KEPT_DRAFTS, KeptDrafts)).toBeNull();
  });
});

// Where the keyboard goes once a press is done (the view's `After`), from
// where it is: a press takes nothing from a row the person went on to while
// it saved, and its "ביטול" takes the keyboard only from where the press
// left it, with nothing left to save.
describe("the keyboard after a press", () => {
  const lost: FocusNow = { at: "lost" };
  const dock: FocusNow = { at: "dock" };
  const elsewhere: FocusNow = { at: "elsewhere" };
  const inRow = (row: string, refused = false): FocusNow => ({
    at: "row",
    row,
    refused,
  });

  it("brings it to a refused field from the dock that pressed, a focus lost, or a row of the press", () => {
    const docked = { failed: [MAYA], row: null };
    expect(focusMove(dock, docked)).toBe("refused");
    expect(focusMove(lost, docked)).toBe("refused");
    expect(focusMove(lost, { failed: [MAYA], row: MAYA })).toBe("refused");
    // Enter in Noa's row, Maya's waiting behind it refused.
    const entered = { failed: [MAYA], row: NOA };
    expect(focusMove(inRow(NOA), entered)).toBe("refused");
    // On Maya's row, on a field of hers that isn't wrong: to the one that is.
    expect(focusMove(inRow(MAYA), entered)).toBe("refused");
  });

  it("leaves it where the person went on to while the press saved", () => {
    // A dock's press with Maya refused, the person typing in Noa's row.
    expect(focusMove(inRow(NOA), { failed: [MAYA], row: null })).toBe("stay");
    // Enter in Maya's row, then on to Noa's before Maya's refusal came.
    expect(focusMove(inRow(NOA), { failed: [MAYA], row: MAYA })).toBe("stay");
    expect(focusMove(elsewhere, { failed: [MAYA], row: MAYA })).toBe("stay");
    // Enter in Maya's row, then on to the dock, to save everything.
    expect(focusMove(dock, { failed: [MAYA], row: MAYA })).toBe("stay");
    // Nothing failed: only a focus lost goes on, to the row or the title.
    expect(focusMove(inRow(NOA), { failed: [], row: MAYA })).toBe("stay");
    expect(focusMove(dock, { failed: [], row: null })).toBe("stay");
    expect(focusMove(lost, { failed: [], row: MAYA })).toBe("row");
  });

  it("keeps it on a field the press refused, which says why itself", () => {
    expect(focusMove(inRow(MAYA, true), { failed: [MAYA], row: MAYA })).toBe(
      "stay",
    );
    expect(
      focusMove(inRow(NOA, true), { failed: [MAYA, NOA], row: null }),
    ).toBe("stay");
  });

  it("gives it to 'ביטול' only from where the press left it, with nothing left to save", () => {
    const pressed = { fromDock: true, failed: 0, undo: true, left: 0 };
    expect(undoTakesFocus({ ...pressed, now: dock })).toBe(true);
    expect(undoTakesFocus({ ...pressed, now: lost })).toBe(true);
    // Gone on to another row meanwhile, typed in or not: Enter there is
    // that row's, never the way back's.
    expect(undoTakesFocus({ ...pressed, now: inRow(NOA) })).toBe(false);
    expect(undoTakesFocus({ ...pressed, now: elsewhere })).toBe(false);
    expect(undoTakesFocus({ ...pressed, left: 1, now: dock })).toBe(false);
    // A press of Enter, one that failed a row, or saved a wage.
    expect(undoTakesFocus({ ...pressed, fromDock: false, now: lost })).toBe(
      false,
    );
    expect(undoTakesFocus({ ...pressed, failed: 1, now: dock })).toBe(false);
    expect(undoTakesFocus({ ...pressed, undo: false, now: dock })).toBe(false);
  });
});

describe("the toast as a press starts", () => {
  it("takes away only a way back, which the press would race", () => {
    const back = { text: "saved", undo: [{ userId: NOA, previous: null }] };
    expect(toastAtPress(back)).toBeNull();
    // What "ביטול" just did stays until the press says its own.
    const undone = { text: "undone", undo: null };
    expect(toastAtPress(undone)).toBe(undone);
    expect(toastAtPress(null)).toBeNull();
  });
});
