import { describe, expect, it } from "vitest";
import { type PensionPerson, pensionDueIn, pensionPayBy } from "./pension-due";

const person = (extra: Partial<PensionPerson> = {}): PensionPerson => ({
  birthDate: "1990-05-05",
  sex: "female",
  startedOn: "2026-04-15",
  hadPension: false,
  drawsPension: null,
  ...extra,
});

describe("pensionDueIn", () => {
  it("asks whether they came with a pension only while it decides", () => {
    const asked = person({ hadPension: null });
    expect(pensionDueIn("2026-09", asked)).toEqual({
      due: null,
      missing: "hadPension",
    });
    expect(pensionDueIn("2026-11", asked)).toMatchObject({ due: true });
    // Under the order's age, and before they start, it changes nothing.
    expect(
      pensionDueIn("2026-09", { ...asked, birthDate: "2009-05-05" }),
    ).toMatchObject({ due: false, why: "age" });
    expect(pensionDueIn("2026-03", asked)).toMatchObject({ due: false });
  });

  it("waits six months for someone with no pension", () => {
    expect(pensionDueIn("2026-09", person())).toEqual({
      due: false,
      why: "waiting",
      from: "2026-10-15",
    });
    expect(pensionDueIn("2026-10", person())).toEqual({
      due: true,
      startsInMonth: "2026-10-15",
      heldUntil: null,
      catchUpFrom: null,
    });
    expect(pensionDueIn("2026-11", person())).toMatchObject({
      due: true,
      startsInMonth: null,
    });
  });

  it("waits less when the contract says so, and never more", () => {
    const starts = (waitMonths: number, month: string) =>
      pensionDueIn(month, person({ waitMonths }));
    // From the first day, and nothing held.
    expect(starts(0, "2026-04")).toEqual({
      due: true,
      startsInMonth: null,
      heldUntil: null,
      catchUpFrom: null,
    });
    expect(starts(3, "2026-06")).toMatchObject({ from: "2026-07-15" });
    expect(starts(9, "2026-10")).toMatchObject({ due: true });
  });

  it("counts from day one for someone who came with one, held three months or to the year's end", () => {
    const had = person({ hadPension: true });
    expect(pensionDueIn("2026-04", had)).toEqual({
      due: true,
      startsInMonth: null,
      heldUntil: "2026-07-15",
      catchUpFrom: null,
    });
    // The hold ends in July: April to June go out with it, and only then.
    expect(pensionDueIn("2026-07", had)).toMatchObject({
      heldUntil: null,
      catchUpFrom: "2026-04-15",
    });
    expect(pensionDueIn("2026-08", had)).toMatchObject({ catchUpFrom: null });
    expect(
      pensionDueIn(
        "2026-11",
        person({ hadPension: true, startedOn: "2026-11-10" }),
      ),
    ).toMatchObject({ heldUntil: "2026-12-31" });
  });

  it("starts at 20 for a woman and 21 for a man, and asks only between them", () => {
    const at = (birthDate: string, sex: PensionPerson["sex"]) =>
      pensionDueIn(
        "2026-10",
        person({ birthDate, sex, startedOn: "2025-01-01" }),
      );
    expect(at("2006-05-05", "female").due).toBe(true);
    expect(at("2006-05-05", "male")).toEqual({
      due: false,
      why: "age",
      from: "2027-05-05",
    });
    expect(at("2006-05-05", null)).toEqual({ due: null, missing: "sex" });
    expect(at("2007-05-05", null)).toMatchObject({ due: false, why: "age" });
    expect(at("2005-05-05", null).due).toBe(true);
  });

  it("leaves out who retired and draws a pension, and asks from 67", () => {
    const at = (drawsPension: boolean | null, birthDate = "1955-01-05") =>
      pensionDueIn(
        "2026-10",
        person({ birthDate, drawsPension, startedOn: "2025-01-01" }),
      );
    expect(at(null)).toEqual({ due: null, missing: "drawsPension" });
    expect(at(true)).toEqual({ due: false, why: "retired" });
    expect(at(false).due).toBe(true);
    expect(at(null, "1965-01-05").due).toBe(true);
  });

  it("says what is missing", () => {
    expect(pensionDueIn("2026-10", person({ birthDate: null }))).toEqual({
      due: null,
      missing: "birthDate",
    });
    expect(pensionDueIn("2026-10", person({ startedOn: null }))).toEqual({
      due: null,
      missing: "startedOn",
    });
  });
});

describe("pensionPayBy", () => {
  it("is seven business days after the pay, never past the 15th", () => {
    // Sunday 1.11.2026: Mon–Thu 2–5, Sun–Tue 8–10.
    expect(pensionPayBy("2026-10", "2026-11-01")).toBe("2026-11-10");
    expect(pensionPayBy("2026-10", "2026-11-09")).toBe("2026-11-15");
    expect(pensionPayBy("2026-12", null)).toBe("2027-01-15");
  });
});
