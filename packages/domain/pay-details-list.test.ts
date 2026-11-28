import { describe, expect, it } from "vitest";
import type { Role } from "./modules";
import {
  type DetailsListPerson,
  detailsFormOf,
  detailsWageStart,
  keptOrder,
  numberChanged,
  type PlanRow,
  payDetailsList,
  rowChanged,
  rowPlan,
  typedNumber,
  unsettled,
  wageTyped,
  withSaved,
} from "./pay-details-list";
import { wageCan } from "./payroll-access";
import {
  DEFAULT_DETAILS,
  type EmploymentPeriod,
  type PayrollDetails,
  parseDetailsForm,
} from "./payroll-details";
import { EMPTY_DATE } from "./typed-date";
import type { WageRow } from "./wages";

// A shop on 10 November 2026, paying October: its owner Uri, a second owner
// Dana, the accountant Galit, the manager Shiran, the workers Noa (number and
// wage), Yoav (a wage, no number), Maya (left on 19 October, with shifts),
// Lior (left in September, no shifts) and Tom (starts on 20 October, as a
// holder set).
const TODAY = "2026-11-10";
const MONTH = "2026-10";

const person = (
  userId: string,
  name: string | null,
  role: Role,
  active = true,
): DetailsListPerson => ({ userId, name, role, active });

const URI = person("uri", "אורי", "owner");
const DANA = person("dana", "דנה", "owner");
const GALIT = person("galit", "גלית", "accountant");
const SHIRAN = person("shiran", "שירן", "manager");
const NOA = person("noa", "נועה", "worker");
const YOAV = person("yoav", "יואב", "worker");
const MAYA = person("maya", "מאיה", "worker", false);
const LIOR = person("lior", "ליאור", "worker", false);
const TOM = person("tom", "תום", "worker");
const NAMELESS = person("nameless", null, "worker");

const wage = (agorot: number, from: string, setAt = "2026-09-01"): WageRow => ({
  id: `${agorot}-${from}`,
  agorot,
  from,
  setAt: `${setAt}T08:00:00.000Z`,
  setBy: null,
  note: null,
});

const numbered = (payrollNumber: string): PayrollDetails => ({
  ...DEFAULT_DETAILS,
  payrollNumber,
});

const period = (
  startedOn: string,
  source: EmploymentPeriod["source"] = "set",
): EmploymentPeriod => ({
  id: `p-${startedOn}`,
  startedOn,
  endedOn: null,
  lastPaidOn: null,
  source,
});

function list(
  reader: { userId: string; role: Role; viewOnly?: boolean } = {
    userId: "uri",
    role: "owner",
  },
  more: {
    closed?: string[];
    month?: string;
    today?: string;
    away?: Set<string>;
  } = {},
) {
  return payDetailsList({
    people: [URI, GALIT, SHIRAN, NOA, YOAV, MAYA, LIOR, TOM],
    details: new Map([
      ["shiran", numbered("101")],
      ["noa", numbered("102")],
      ["maya", { ...DEFAULT_DETAILS, youthUntil: "2027-04-15" }],
    ]),
    wages: new Map([
      ["shiran", [wage(4500, "2026-09-01")]],
      ["noa", [wage(3800, "2026-10-01"), wage(4000, "2026-12-01")]],
      ["yoav", [wage(3600, "2026-09-01")]],
    ]),
    periods: new Map([
      ["tom", [period("2026-10-20")]],
      // A start copied from joining limits nothing.
      ["yoav", [period("2026-10-12", "joined")]],
    ]),
    worked: new Set(["noa", "yoav", "maya", "shiran"]),
    away: more.away ?? new Set(),
    closed: more.closed ?? [],
    month: more.month ?? MONTH,
    today: more.today ?? TODAY,
    reader: { viewOnly: false, ...reader },
  });
}

const ids = (rows: readonly { person: { userId: string } }[]) =>
  rows.map((row) => row.person.userId);
const rowOf = (rows: ReturnType<typeof list>["rows"], id: string) => {
  const row = rows.find((one) => one.person.userId === id);
  if (!row) throw new Error(`${id} is not listed`);
  return row;
};

describe("detailsWageStart", () => {
  it("starts a wage on the first of the month paid", () => {
    expect(detailsWageStart("2026-10", TODAY, [])).toBe("2026-10-01");
    expect(detailsWageStart("2026-11", TODAY, [])).toBe("2026-11-01");
  });

  it("goes no further back than the first of last month", () => {
    expect(detailsWageStart("2026-08", TODAY, [])).toBe("2026-10-01");
  });

  it("starts past the months closed for payroll", () => {
    expect(detailsWageStart("2026-10", TODAY, ["2026-10"])).toBe("2026-11-01");
    expect(detailsWageStart("2026-08", TODAY, ["2026-10"])).toBe("2026-11-01");
  });

  it("starts after December's close in January", () => {
    expect(detailsWageStart("2026-12", "2027-01-05", ["2026-12"])).toBe(
      "2027-01-01",
    );
  });
});

describe("payDetailsList", () => {
  it("lists the staff and those who left with shifts in the month, never the accountant", () => {
    const { rows } = list();
    expect(ids(rows).sort()).toEqual(
      ["maya", "noa", "shiran", "tom", "uri", "yoav"].sort(),
    );
    expect(rowOf(rows, "maya").former).toBe(true);
    expect(rowOf(rows, "maya").worked).toBe(true);
    expect(rowOf(rows, "noa").former).toBe(false);
    expect(rowOf(rows, "tom").worked).toBe(false);
  });

  it("lists someone who left with only days away in the month, as the file does", () => {
    const { rows, counts } = list(undefined, { away: new Set(["lior"]) });
    const lior = rowOf(rows, "lior");
    expect(lior.former).toBe(true);
    expect(lior.worked).toBe(false);
    expect(lior.numberMissing).toBe(true);
    // Counted in the team, not among those the month's card counts.
    expect(counts).toEqual({ noNumber: 4, noNumberWorked: 2, noWage: 3 });
  });

  it("puts those missing a number first, then a wage, then the rest, each by name", () => {
    const { rows } = list();
    // Missing a number: Yoav, Maya and Tom (Maya and Tom without a wage
    // too), in Hebrew order; nobody missing only a wage; then Uri, Noa and
    // Shiran.
    expect(ids(rows)).toEqual(["yoav", "maya", "tom", "uri", "noa", "shiran"]);
  });

  it("puts those who worked in the month first among those missing a number", () => {
    // Avi comes first by name, but has no shifts in the month: the month's
    // card sent the reader here for Noa.
    const rows = payDetailsList({
      people: [person("avi", "אבי", "worker"), NOA],
      details: new Map(),
      wages: new Map(),
      periods: new Map(),
      worked: new Set(["noa"]),
      away: new Set(),
      closed: [],
      month: MONTH,
      today: TODAY,
      reader: { userId: "uri", role: "owner", viewOnly: false },
    }).rows;
    expect(ids(rows)).toEqual(["noa", "avi"]);
  });

  it("puts someone with a number and no wage between the two", () => {
    const rows = payDetailsList({
      people: [NOA, YOAV, NAMELESS, TOM],
      details: new Map([
        ["noa", numbered("102")],
        ["yoav", numbered("103")],
      ]),
      wages: new Map([["noa", [wage(3800, "2026-10-01")]]]),
      periods: new Map(),
      worked: new Set(),
      away: new Set(),
      closed: [],
      month: MONTH,
      today: TODAY,
      reader: { userId: "uri", role: "owner", viewOnly: false },
    }).rows;
    // Someone nobody named goes last in their group.
    expect(ids(rows)).toEqual(["tom", "nameless", "yoav", "noa"]);
  });

  it("counts a missing number or wage for everyone but owners", () => {
    const { counts, rows } = list();
    // Yoav and Maya worked in October; Tom starts on the 20th, no shifts yet.
    expect(counts).toEqual({ noNumber: 3, noNumberWorked: 2, noWage: 2 });
    // The owner has neither, and isn't counted for either.
    const owner = rowOf(rows, "uri");
    expect(owner.numberMissing).toBe(false);
    expect(owner.wage.missing).toBe(false);
    expect(owner.wage.atStart).toBeNull();
  });

  it("says where a typed wage starts: the month's first, or a later start a holder set", () => {
    const { from, rows } = list();
    expect(from).toBe("2026-10-01");
    expect(rowOf(rows, "maya").wage.from).toBe("2026-10-01");
    // Tom starts on the 20th, as a holder set: not before it.
    expect(rowOf(rows, "tom").wage).toMatchObject({
      from: "2026-10-20",
      startsOn: "2026-10-20",
      missing: true,
    });
  });

  it("types no wage where one is set already, and reads it on the day a new one would start", () => {
    const { rows } = list();
    expect(rowOf(rows, "noa").wage).toEqual({
      atStart: { agorot: 3800, from: "2026-10-01" },
      later: { agorot: 4000, from: "2026-12-01" },
      from: null,
      missing: false,
      startsOn: null,
    });
    // Yoav's start was copied from joining: his wage is read from the 1st.
    expect(rowOf(rows, "yoav").wage.atStart).toEqual({
      agorot: 3600,
      from: "2026-09-01",
    });
  });

  it("counts a wage that starts later in the month as missing until it does", () => {
    const { rows } = payDetailsList({
      people: [NOA],
      details: new Map([["noa", numbered("102")]]),
      wages: new Map([["noa", [wage(3800, "2026-10-15")]]]),
      periods: new Map(),
      worked: new Set(),
      away: new Set(),
      closed: [],
      month: MONTH,
      today: TODAY,
      reader: { userId: "uri", role: "owner", viewOnly: false },
    });
    expect(rowOf(rows, "noa").wage).toMatchObject({
      atStart: null,
      later: { agorot: 3800, from: "2026-10-15" },
      from: "2026-10-01",
      missing: true,
    });
  });

  it("starts past a closed month, the person's own start too", () => {
    const { from, rows } = list(undefined, { closed: ["2026-10"] });
    expect(from).toBe("2026-11-01");
    // Tom's start falls in October, which is closed: November's first.
    expect(rowOf(rows, "tom").wage.from).toBe("2026-11-01");
  });

  it("goes by the wage's rules for each row, as the person page does", () => {
    const owner = list();
    expect(rowOf(owner.rows, "uri").can).toBe("soleOwner");
    expect(rowOf(owner.rows, "noa").can).toBe("set");
    const accountant = list({ userId: "galit", role: "accountant" });
    expect(rowOf(accountant.rows, "uri").can).toBe("ownerOnly");
    expect(rowOf(accountant.rows, "shiran").can).toBe("set");
    // A manager who holds pay: never their own.
    const manager = list({ userId: "shiran", role: "manager" });
    expect(rowOf(manager.rows, "shiran").can).toBe("own");
    expect(rowOf(manager.rows, "uri").can).toBe("ownerOnly");
    // A worker's row is theirs to change, number and wage.
    expect(rowOf(manager.rows, "noa").can).toBe("set");
    expect(rowOf(manager.rows, "maya").wage.from).toBe("2026-10-01");
    // A view changes nothing, and offers no wage to type.
    const view = list({ userId: "galit", role: "accountant", viewOnly: true });
    expect(view.rows.every((row) => row.can === "viewOnly")).toBe(true);
    expect(view.rows.every((row) => row.wage.from === null)).toBe(true);
    // Still counted: the view says what is missing.
    expect(view.counts).toEqual({ noNumber: 3, noNumberWorked: 2, noWage: 2 });
  });

  it("offers no wage where the reader may not set it", () => {
    const manager = list({ userId: "shiran", role: "manager" });
    expect(rowOf(manager.rows, "uri").wage.from).toBeNull();
    const accountant = list({ userId: "galit", role: "accountant" });
    expect(rowOf(accountant.rows, "uri").wage.from).toBeNull();
  });

  it("gives a second owner's row to the other owner", () => {
    const rows = payDetailsList({
      people: [URI, DANA],
      details: new Map(),
      wages: new Map(),
      periods: new Map(),
      worked: new Set(),
      away: new Set(),
      closed: [],
      month: MONTH,
      today: TODAY,
      reader: { userId: "uri", role: "owner", viewOnly: false },
    }).rows;
    expect(rowOf(rows, "dana").can).toBe("set");
    expect(rowOf(rows, "dana").wage.from).toBe("2026-10-01");
    expect(rowOf(rows, "uri").can).toBe("ownOwner");
  });

  it("lists nobody in a business with no staff", () => {
    const empty = payDetailsList({
      people: [GALIT],
      details: new Map(),
      wages: new Map(),
      periods: new Map(),
      worked: new Set(["galit"]),
      away: new Set(["galit"]),
      closed: [],
      month: MONTH,
      today: TODAY,
      reader: { userId: "galit", role: "accountant", viewOnly: false },
    });
    expect(empty.rows).toEqual([]);
    expect(empty.counts).toEqual({
      noNumber: 0,
      noNumberWorked: 0,
      noWage: 0,
    });
  });
});

describe("wageCan", () => {
  const people = [URI, DANA, NOA, { ...person("old", "ותיק", "owner", false) }];
  it("is the person page's rule", () => {
    const owner = { userId: "uri", role: "owner" as const, viewOnly: false };
    expect(wageCan(owner, NOA, people)).toBe("set");
    expect(wageCan(owner, DANA, people)).toBe("set");
    expect(wageCan(owner, URI, people)).toBe("ownOwner");
    // An owner who left sets nobody's: the only active owner's is nobody's.
    expect(wageCan(owner, URI, [URI, people[3] ?? URI])).toBe("soleOwner");
    const worker = { userId: "noa", role: "worker" as const, viewOnly: false };
    expect(wageCan(worker, NOA, people)).toBe("own");
    expect(wageCan(worker, URI, people)).toBe("ownerOnly");
    expect(wageCan({ ...owner, viewOnly: true }, NOA, people)).toBe("viewOnly");
  });
});

describe("keptOrder", () => {
  const row = (userId: string) => ({ person: { userId } });
  it("keeps the first order, drops who left it and adds the new at the end", () => {
    expect(
      ids(keptOrder(["a", "b", "c"], [row("c"), row("d"), row("a")])),
    ).toEqual(["a", "c", "d"]);
    expect(ids(keptOrder([], [row("b"), row("a")]))).toEqual(["b", "a"]);
  });
});

describe("a row's press", () => {
  const settable: PlanRow = {
    can: "set",
    details: numbered("101"),
    wage: { from: "2026-10-01", startsOn: null },
  };
  const noNumber: PlanRow = {
    ...settable,
    details: { ...DEFAULT_DETAILS, restDay: 5, hoursLaw: "trust" },
  };

  it("reads a number from any keyboard, without its spaces", () => {
    expect(typedNumber(" ١٠٥ ")).toBe("105");
    expect(typedNumber("A–12")).toBe("A-12");
  });

  it("changes nothing for what is typed as it was, or untouched", () => {
    expect(numberChanged(settable, undefined)).toBe(false);
    expect(numberChanged(settable, { number: " 101 " })).toBe(false);
    expect(numberChanged(settable, { number: "102" })).toBe(true);
    // An empty field clears a number set.
    expect(numberChanged(settable, { number: "" })).toBe(true);
    expect(numberChanged(noNumber, { number: "  " })).toBe(false);
    expect(wageTyped(settable, { wage: "  " })).toBe(false);
    expect(wageTyped(settable, { wage: "38" })).toBe(true);
    expect(rowPlan(settable, { number: "101", wage: "" }, TODAY, [])).toEqual({
      kind: "none",
    });
  });

  it("sends the number alone through the details' save, never the rest as read", () => {
    // Her rest day and law as the screen read them are never sent: one
    // changed on her page since stays as it is.
    expect(rowPlan(noNumber, { number: "105" }, TODAY, [])).toEqual({
      kind: "send",
      details: {
        payrollNumber: "105",
        restDay: "",
        hoursLaw: "",
        compulsoryEducation: false,
        birth: EMPTY_DATE,
        numberOnly: true,
      },
      wage: null,
      previous: null,
      saved: { number: "105", wage: null },
    });
    expect(detailsFormOf("")).toMatchObject({
      payrollNumber: "",
      numberOnly: true,
    });
    // The details' own reading sends the number and nothing else.
    expect(
      parseDetailsForm(detailsFormOf(" 105 "), TODAY, { birth: true }),
    ).toEqual({
      ok: true,
      patch: { payroll_number: "105" },
      youthUntil: undefined,
    });
    // Cleared: the row reads no number once saved.
    expect(rowPlan(settable, { number: " " }, TODAY, [])).toMatchObject({
      kind: "send",
      details: { payrollNumber: " " },
      previous: "101",
      saved: { number: null },
    });
  });

  it("sends a wage from the row's day, with no note", () => {
    expect(rowPlan(settable, { wage: "38.50" }, TODAY, [])).toEqual({
      kind: "send",
      details: null,
      wage: { amount: "38.50", from: "2026-10-01", note: "" },
      previous: "101",
      saved: { number: null, wage: { agorot: 3850, from: "2026-10-01" } },
    });
  });

  it("says what is wrong and sends nothing of the row", () => {
    expect(
      rowPlan(settable, { number: "10 5", wage: "38" }, TODAY, []),
    ).toEqual({ kind: "invalid", problems: { number: "invalid" } });
    expect(rowPlan(settable, { number: "105", wage: "0" }, TODAY, [])).toEqual({
      kind: "invalid",
      problems: { amount: "zero" },
    });
    expect(rowPlan(settable, { wage: "abc" }, TODAY, [])).toEqual({
      kind: "invalid",
      problems: { amount: "invalid" },
    });
    expect(rowPlan(settable, { wage: "1200" }, TODAY, [])).toEqual({
      kind: "invalid",
      problems: { amount: "tooHigh" },
    });
    // A day closed since the screen was drawn, or before a start set since.
    expect(rowPlan(settable, { wage: "38" }, TODAY, ["2026-10"])).toEqual({
      kind: "invalid",
      problems: { from: "closed" },
    });
    expect(
      rowPlan(
        { ...settable, wage: { from: "2026-10-01", startsOn: "2026-10-05" } },
        { wage: "38" },
        TODAY,
        [],
      ),
    ).toEqual({ kind: "invalid", problems: { from: "beforeStart" } });
  });

  it("never sends anything for a row its reader may not change, a wage least of all", () => {
    for (const can of [
      "own",
      "ownOwner",
      "soleOwner",
      "ownerOnly",
      "viewOnly",
    ] as const) {
      const row: PlanRow = { ...settable, can };
      const draft = { number: "999", wage: "50" };
      expect(rowChanged(row, draft)).toBe(false);
      expect(rowPlan(row, draft, TODAY, [])).toEqual({ kind: "none" });
    }
    // Nor a wage where one is set already, typed or not.
    const setAlready: PlanRow = {
      ...settable,
      wage: { from: null, startsOn: null },
    };
    expect(rowPlan(setAlready, { wage: "50" }, TODAY, [])).toEqual({
      kind: "none",
    });
    expect(rowPlan(setAlready, { number: "7", wage: "50" }, TODAY, [])).toEqual(
      {
        kind: "send",
        details: detailsFormOf("7"),
        wage: null,
        previous: "101",
        saved: { number: "7", wage: null },
      },
    );
  });
});

describe("withSaved", () => {
  const { rows } = list();
  const maya = rowOf(rows, "maya");
  const noa = rowOf(rows, "noa");

  it("reads what a press saved until the page says so too", () => {
    expect(withSaved(maya, undefined)).toBe(maya);
    const saved = withSaved(maya, {
      number: { value: "104", over: null },
      wage: { agorot: 3400, from: "2026-10-01" },
    });
    expect(saved.details).toEqual({ ...maya.details, payrollNumber: "104" });
    expect(saved.numberMissing).toBe(false);
    // The wage set: no field for it any more, and nothing missing.
    expect(saved.wage).toEqual({
      ...maya.wage,
      atStart: { agorot: 3400, from: "2026-10-01" },
      from: null,
      missing: false,
    });
    // And nothing left to send from what was typed and saved.
    expect(rowChanged(saved, { number: "104" })).toBe(false);
  });

  it("reads a number cleared as missing, and leaves a wage the page has", () => {
    const cleared = withSaved(noa, {
      number: { value: null, over: "102" },
      wage: { agorot: 5000, from: "2026-10-01" },
    });
    expect(cleared.details.payrollNumber).toBeNull();
    expect(cleared.numberMissing).toBe(true);
    expect(cleared.wage).toBe(noa.wage);
    // An owner without a number is never missing one.
    expect(
      withSaved(rowOf(rows, "uri"), { number: { value: null, over: null } })
        .numberMissing,
    ).toBe(false);
  });

  it("leaves the number to the page once it has another than the one saved over", () => {
    const saved = { number: { value: "104", over: null } };
    // The page caught up: its number is the row's.
    const caughtUp = {
      ...maya,
      details: { ...maya.details, payrollNumber: "104" },
    };
    expect(withSaved(caughtUp, saved).details.payrollNumber).toBe("104");
    // Changed since on her page: that one, not the one saved here.
    const since = {
      ...maya,
      details: { ...maya.details, payrollNumber: "150" },
    };
    expect(withSaved(since, saved).details.payrollNumber).toBe("150");
    expect(numberChanged(withSaved(since, saved), { number: "150" })).toBe(
      false,
    );
  });
});

describe("unsettled", () => {
  const { rows } = list();
  const maya = rowOf(rows, "maya");
  const noa = rowOf(rows, "noa");
  const amount = { agorot: 3400, from: "2026-10-01" };

  it("keeps what the page hasn't drawn yet, as the same object", () => {
    const known = {
      maya: { number: { value: "104", over: null }, wage: amount },
    };
    expect(unsettled(known, rows)).toBe(known);
    expect(unsettled({}, rows)).toEqual({});
    // A row the page doesn't have keeps what it saved.
    const gone = { lior: { number: { value: "7", over: null } } };
    expect(unsettled(gone, rows)).toBe(gone);
  });

  it("lets each part go once the page has drawn it", () => {
    const known = {
      maya: { number: { value: "104", over: null }, wage: amount },
      noa: { number: { value: null, over: "102" } },
    };
    // Maya's number is on the page, her wage not yet.
    const numberDrawn = [
      { ...maya, details: { ...maya.details, payrollNumber: "104" } },
      noa,
    ];
    expect(unsettled(known, numberDrawn)).toEqual({
      maya: { wage: amount },
      noa: known.noa,
    });
    // Then her wage too, and Noa's number cleared: nothing is left.
    const allDrawn = [
      {
        ...maya,
        details: { ...maya.details, payrollNumber: "104" },
        wage: { ...maya.wage, atStart: amount, from: null, missing: false },
      },
      { ...noa, details: { ...noa.details, payrollNumber: null } },
    ];
    expect(unsettled(known, allDrawn)).toEqual({});
  });

  it("leaves the row to the page once it has caught up, a number changed back to the one saved over included", () => {
    // Maya had no number; "104" saved here, over none.
    const saved = { number: { value: "104", over: null } };
    const drawn = {
      ...maya,
      details: { ...maya.details, payrollNumber: "104" },
    };
    const left = unsettled({ maya: saved }, [drawn]);
    expect(left).toEqual({});
    // Then cleared on her page: the page's none is the row's, a number
    // missing, and "104" typed again is something to save.
    const cleared = withSaved(maya, left.maya);
    expect(cleared.details.payrollNumber).toBeNull();
    expect(cleared.numberMissing).toBe(true);
    expect(numberChanged(cleared, { number: "104" })).toBe(true);
    // Kept for good, it read as "104" still, with nothing missing.
    expect(withSaved(maya, saved).numberMissing).toBe(false);
  });
});
