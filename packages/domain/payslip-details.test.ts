import { describe, expect, it } from "vitest";
import {
  type PayTerms,
  payslipDetailsReply,
  payslipEmployer,
  payTermsPatch,
  pensionPersonOf,
  pensionRatesOf,
  type TaxForm,
  taxForm,
  taxWayOf,
  termsNotSaid,
  travelEarning,
} from "./payslip-details";
import { pensionDueIn } from "./pension-due";

const TERMS: PayTerms = {
  sex: null,
  retired: null,
  benefit: null,
  pension: null,
  travel: null,
  leave: null,
};
const CONTRACT = {
  by: "contract",
  employee: 700,
  employer: 750,
  severance: 833,
  past_average: true,
  wait: 0,
} as const;
const MAIN: TaxForm = {
  main: true,
  points: 225,
  certificate: null,
  elsewhere: false,
};
const SECOND: TaxForm = {
  main: false,
  points: null,
  certificate: { rate: 1500, up_to: 400_000, to: 8 },
  elsewhere: true,
};

describe("how a month's tax is taken", () => {
  it("is at the top rate with no form", () => {
    expect(taxWayOf(null, "2026-10")).toEqual({
      kind: "maximum",
      why: "noForm101",
    });
  });

  it("is the brackets and the points for a main job", () => {
    expect(taxWayOf(MAIN, "2026-10")).toEqual({
      kind: "main",
      creditPointsHundredths: 225,
    });
    expect(taxWayOf({ ...MAIN, points: 0 }, "2026-10")).toEqual({
      kind: "main",
      creditPointsHundredths: 0,
    });
  });

  it("is the certificate through its last month", () => {
    const certificate = {
      kind: "certificate",
      percentBp: 1500,
      upToAgorot: 400_000,
    };
    const top = { kind: "maximum", why: "secondJob" };
    expect(taxWayOf(SECOND, "2026-03")).toEqual(certificate);
    expect(taxWayOf(SECOND, "2026-08")).toEqual(certificate);
    expect(taxWayOf(SECOND, "2026-09")).toEqual(top);
    // A main job goes back to its points.
    expect(
      taxWayOf({ ...MAIN, certificate: SECOND.certificate }, "2026-09").kind,
    ).toBe("main");
  });
});

describe("a 101's figures", () => {
  it("have credit points for a main job, and none for a second one", () => {
    expect(taxForm.safeParse(MAIN).success).toBe(true);
    expect(taxForm.safeParse(SECOND).success).toBe(true);
    expect(taxForm.safeParse({ ...MAIN, points: null }).success).toBe(false);
    expect(taxForm.safeParse({ ...SECOND, points: 225 }).success).toBe(false);
  });
});

describe("the terms", () => {
  it("take only their parts, with rates never under the order's", () => {
    expect(payTermsPatch.parse({ sex: "female" })).toEqual({ sex: "female" });
    expect(payTermsPatch.safeParse({ religion: "x" }).success).toBe(false);
    const pension = {
      by: "contract",
      employee: 600,
      employer: 650,
      severance: 833,
      past_average: false,
      wait: 6,
    };
    expect(payTermsPatch.safeParse({ pension }).success).toBe(true);
    expect(
      payTermsPatch.safeParse({ pension: { ...pension, employer: 649 } })
        .success,
    ).toBe(false);
  });

  it("give the pension order what it asks, and null for what nobody said", () => {
    expect(
      pensionPersonOf(
        { terms: null, birth_date: null, pension_answer: null },
        "2026-03-01",
      ),
    ).toEqual({
      birthDate: null,
      sex: null,
      startedOn: "2026-03-01",
      hadPension: false,
      drawsPension: null,
    });
    expect(
      pensionPersonOf(
        {
          terms: { ...TERMS, sex: "male", retired: false },
          birth_date: "1994-03-01",
          pension_answer: "existing",
        },
        null,
      ),
    ).toEqual({
      birthDate: "1994-03-01",
      sex: "male",
      startedOn: null,
      hadPension: true,
      drawsPension: false,
    });
  });

  it("give the contract's rates, or none for the order's", () => {
    expect(pensionRatesOf(null)).toBeUndefined();
    expect(pensionRatesOf(TERMS)).toBeUndefined();
    expect(
      pensionRatesOf({
        ...TERMS,
        pension: CONTRACT,
      }),
    ).toEqual({ employee: 700, employer: 750, severance: 833 });
    expect(
      pensionRatesOf({ ...TERMS, pension: { by: "order" } }),
    ).toBeUndefined();
    // And its shorter wait, for the pension order's day.
    const person = pensionPersonOf(
      {
        terms: { ...TERMS, sex: "female", pension: CONTRACT },
        birth_date: "1994-03-01",
        pension_answer: "new",
      },
      "2026-04-15",
    );
    expect(pensionDueIn("2026-04", person)).toMatchObject({
      due: true,
      heldUntil: null,
    });
  });

  it("pay travel by the days worked or by the month, and none for no work", () => {
    const daily: PayTerms = {
      ...TERMS,
      travel: { by: "day", agorot: 1600, most: null },
    };
    const monthly: PayTerms = {
      ...TERMS,
      travel: { by: "month", agorot: 22_500 },
    };
    expect(travelEarning(daily, 12)).toMatchObject({
      kind: "travel",
      agorot: 19_200,
    });
    // Never past the month's most.
    expect(
      travelEarning(
        { ...TERMS, travel: { by: "day", agorot: 1600, most: 22_500 } },
        20,
      )?.agorot,
    ).toBe(22_500);
    expect(travelEarning({ ...TERMS, travel: { by: "none" } }, 12)).toBeNull();
    expect(travelEarning(monthly, 12)?.agorot).toBe(22_500);
    expect(travelEarning(monthly, 0)).toBeNull();
    expect(travelEarning(TERMS, 12)).toBeNull();
    expect(travelEarning(null, 12)).toBeNull();
  });
});

describe("what a payslip waits for", () => {
  it("is each part nobody said, and not one said to be none", () => {
    expect(termsNotSaid(null)).toEqual([
      "benefit",
      "pension",
      "travel",
      "leave",
    ]);
    expect(
      termsNotSaid({
        ...TERMS,
        benefit: "none",
        pension: { by: "order" },
        travel: { by: "none" },
      }),
    ).toEqual(["leave"]);
  });
});

describe("the employer", () => {
  it("has a nine-digit number, typed any way, and an address of one line", () => {
    expect(
      payslipEmployer.parse({ number: "51-234567-8", address: " הרצל 1 " }),
    ).toEqual({ number: "512345678", address: "הרצל 1" });
    for (const wrong of [
      { number: "51234567", address: "הרצל 1" },
      { number: "512345678", address: " " },
      { number: "512345678", address: "הרצל\n1" },
    ]) {
      expect(payslipEmployer.safeParse(wrong).success).toBe(false);
    }
  });
});

describe("the database's answer", () => {
  it("reads with nothing entered, and as a refusal", () => {
    expect(
      payslipDetailsReply.safeParse({
        access: "holder",
        terms: null,
        tax_form: null,
        tax_status: null,
        birth_date: null,
        pension_answer: null,
        pension_fund: null,
      }).success,
    ).toBe(true);
    expect(
      payslipDetailsReply.parse({ access: "denied", reason: "step_up" }),
    ).toEqual({ access: "denied", reason: "step_up" });
  });
});
