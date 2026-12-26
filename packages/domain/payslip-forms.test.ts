import { describe, expect, it } from "vitest";
import type { PayTerms } from "./payslip-details";
import {
  leaveForm,
  missingParts,
  parseDetailsChange,
  parseEmployer,
  parseHundredths,
  parseLeave,
  parsePension,
  parsePersonal,
  parseTaxForm,
  parseTravel,
  pensionForm,
  personalForm,
  taxFormForm,
  travelForm,
  typedHundredths,
  withDefaults,
} from "./payslip-forms";

const terms: PayTerms = {
  sex: "female",
  retired: false,
  benefit: "none",
  pension: {
    by: "contract",
    employee: 700,
    employer: 750,
    severance: 833,
    past_average: true,
    wait: 0,
  },
  travel: { by: "day", agorot: 1600, most: 31_500 },
  leave: { on: "2026-09-30", vacation: -150, sick: 1225, a_year: 1600 },
};
const none = { pension: null, travel: null };

describe("typed numbers", () => {
  it("reads hundredths and writes them back", () => {
    for (const [typed, value] of [
      ["2.25", 225],
      ["2,5", 250],
      ["6", 600],
      ["-1.5", -150],
      [" 8.33% ", 833],
      ["0", 0],
    ] as const) {
      expect(parseHundredths(typed)).toBe(value);
    }
    expect(["2.25", "2.5", "6", "-1.5", "0.05", "10"]).toEqual(
      [225, 250, 600, -150, 5, 1000].map(typedHundredths),
    );
  });
  it("refuses what isn't a number", () => {
    for (const typed of ["", "abc", "1.234", "1-2", "1,000.5"]) {
      expect(parseHundredths(typed)).toBeNull();
    }
  });
});

describe("the parts", () => {
  it("open with what is kept and read back the same", () => {
    expect(parsePersonal(personalForm(terms), true)).toEqual({
      ok: true,
      value: { sex: "female", retired: false, benefit: "none" },
    });
    expect(parsePension(pensionForm(terms.pension, true))).toEqual({
      ok: true,
      value: terms.pension,
    });
    expect(parseTravel(travelForm(terms.travel, true))).toEqual({
      ok: true,
      value: terms.travel,
    });
    expect(parseLeave(leaveForm(terms.leave, "2026-10"), "2026-10")).toEqual({
      ok: true,
      value: terms.leave,
    });
    const form = {
      main: true,
      points: 275,
      certificate: { rate: 1000, up_to: 500_000, to: 12 },
      elsewhere: false,
    };
    expect(parseTaxForm(taxFormForm(form), "2026-10")).toEqual({
      ok: true,
      value: form,
    });
  });

  it("a choice nobody made is asked for", () => {
    expect(parsePersonal(personalForm(null), false)).toEqual({
      ok: false,
      errors: { sex: true, benefit: true },
    });
    expect(parsePersonal(personalForm(null), true)).toEqual({
      ok: false,
      errors: { sex: true, retired: true, benefit: true },
    });
    expect(parseTaxForm(taxFormForm(null), "2026-10")).toEqual({
      ok: false,
      errors: { job: true },
    });
    expect(parsePension(pensionForm(null, false)).ok).toBe(false);
    expect(parseTravel(travelForm(null, false)).ok).toBe(false);
  });

  it("a second job has no credit points, and a main one no other employer", () => {
    const form = taxFormForm(null);
    expect(parseTaxForm({ ...form, job: "second" }, "2026-10")).toEqual({
      ok: false,
      errors: { elsewhere: true },
    });
    expect(
      parseTaxForm(
        { ...form, job: "second", points: "2.25", elsewhere: "yes" },
        "2026-10",
      ),
    ).toEqual({
      ok: true,
      value: { main: false, points: null, certificate: null, elsewhere: true },
    });
    expect(
      parseTaxForm({ ...form, job: "main", points: "2.25" }, "2026-10"),
    ).toMatchObject({ value: { points: 225, elsewhere: false } });
  });

  it("a certificate ends in this month or after it", () => {
    const form = {
      ...taxFormForm(null),
      job: "second" as const,
      elsewhere: "yes" as const,
      certificate: true,
      rate: "10",
      limit: "no" as const,
    };
    expect(parseTaxForm({ ...form, limit: "" }, "2026-10")).toEqual({
      ok: false,
      errors: { to: true, limit: true },
    });
    expect(parseTaxForm({ ...form, to: "9" }, "2026-10")).toEqual({
      ok: false,
      errors: { to: true },
    });
    expect(parseTaxForm({ ...form, to: "10" }, "2026-10").ok).toBe(true);
    expect(
      parseTaxForm({ ...form, rate: "", limit: "yes" }, "2026-10"),
    ).toEqual({
      ok: false,
      errors: { to: true, rate: true, upTo: true },
    });
  });

  it("a contract gives no less than the order", () => {
    const open = { ...pensionForm(null, false), by: "contract" as const };
    expect(parsePension(open).ok).toBe(false);
    const form = {
      ...open,
      employee: "6",
      employer: "6.5",
      severance: "8.33",
      wait: "0",
    };
    expect(parsePension(form).ok).toBe(true);
    expect(
      parsePension({ ...form, employee: "5.5", severance: "9", wait: "7" }),
    ).toEqual({
      ok: false,
      errors: { employee: true, severance: true, wait: true },
    });
  });

  it("a monthly limit isn't under one day's fare", () => {
    const form = { by: "day" as const, amount: "16", most: "10" };
    expect(parseTravel(form)).toEqual({ ok: false, errors: { most: true } });
    expect(parseTravel({ ...form, most: "" })).toEqual({
      ok: true,
      value: { by: "day", agorot: 1600, most: null },
    });
  });

  it("days left start from the end of the month before", () => {
    expect(leaveForm(null, "2026-10").on).toBe("2026-09-30");
    expect(leaveForm(null, "2027-01").on).toBe("2026-12-31");
    const form = { on: "2026-11-01", vacation: "3", sick: "-1", aYear: "" };
    expect(parseLeave(form, "2026-10")).toEqual({
      ok: false,
      errors: { on: true, sick: true },
    });
    expect(parseLeave({ ...form, on: "", sick: "1" }, "2026-10").ok).toBe(
      false,
    );
  });

  it("the employer's number is nine digits, however typed", () => {
    expect(
      parseEmployer({ number: "51-234567-8", address: " הרצל 1,  חיפה " }),
    ).toEqual({
      ok: true,
      value: { number: "512345678", address: "הרצל 1, חיפה" },
    });
    expect(parseEmployer({ number: "123", address: "" })).toEqual({
      ok: false,
      errors: { number: true, address: true },
    });
  });
});

describe("the business's defaults", () => {
  const defaults = {
    pension: { by: "order" } as const,
    travel: { by: "day", agorot: 1600, most: null } as const,
  };
  it("stand in only where a person has none of their own", () => {
    expect(withDefaults(terms, defaults)).toEqual(terms);
    expect(withDefaults(null, defaults)).toMatchObject(defaults);
  });
  it("being like the business keeps nothing of their own", () => {
    expect(
      parseDetailsChange(
        { part: "travel", form: travelForm(null, true) },
        "2026-10",
        null,
      ),
    ).toEqual({
      ok: true,
      saved: { kind: "terms", patch: { travel: null } },
    });
  });
  it("leave only what differs to fill in", () => {
    const known = {
      birth_date: "1990-01-01",
      started_on: "2026-01-01",
      pension_answer: "new" as const,
    };
    const empty = { terms: null, tax_form: null, ...known };
    expect(missingParts(empty, none, "2026-10")).toEqual([
      "taxForm",
      "personal",
      "pension",
      "travel",
      "leave",
    ]);
    expect(missingParts(empty, defaults, "2026-10")).toEqual([
      "taxForm",
      "personal",
      "leave",
    ]);
    expect(
      missingParts({ ...empty, started_on: null }, defaults, "2026-10"),
    ).toContain("file");
    // Whether they retired is asked from 67 alone.
    const full = {
      ...known,
      terms: { ...terms, retired: null },
      tax_form: {
        main: true,
        points: 225,
        certificate: null,
        elsewhere: false,
      },
    };
    expect(missingParts(full, defaults, "2026-10")).toEqual([]);
    const at67 = { ...full, birth_date: "1959-10-31" };
    expect(missingParts(at67, defaults, "2026-09")).toEqual([]);
    expect(missingParts(at67, defaults, "2026-10")).toEqual(["personal"]);
  });
});
