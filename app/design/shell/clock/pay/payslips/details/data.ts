import { missingParts, type PayslipDefaults } from "@domain/payslip-forms";
import type {
  DetailsPerson,
  PayslipDetailsData,
  PersonDetailsData,
} from "../../../../../../(app)/clock/pay/payslip-types";
import { demoBusinessDetails } from "../../../../data";
import { demoFileFacts, demoPayslipPeople, demoPayslips } from "../data";

// The payslip details' demo (payslips S2b), the same four people and figures
// as the payslips' own: Noa and Shiran are filled in, Yoav brought no Form
// 101 yet, and Maya has only what the business gives everyone. No name and
// no copy: names come from the pay rows.

const defaults: PayslipDefaults = {
  travel: { by: "day", agorot: 2250, most: 31_500 },
  pension: { by: "order" },
};

const files: Record<
  string,
  Pick<DetailsPerson["details"], "terms" | "tax_form">
> = {
  noa: {
    terms: {
      sex: "female",
      retired: null,
      benefit: "none",
      pension: null,
      travel: null,
      leave: { on: "2026-09-30", vacation: 450, sick: 900, a_year: null },
    },
    tax_form: { main: true, points: 275, certificate: null, elsewhere: false },
  },
  shiran: {
    terms: {
      sex: "female",
      retired: null,
      benefit: "none",
      pension: null,
      travel: { by: "month", agorot: 31_500 },
      leave: { on: "2026-09-30", vacation: -100, sick: 1650, a_year: 1600 },
    },
    tax_form: { main: true, points: 375, certificate: null, elsewhere: false },
  },
  yoav: {
    terms: {
      sex: "male",
      retired: null,
      benefit: "none",
      pension: null,
      travel: null,
      leave: null,
    },
    tax_form: null,
  },
  maya: { terms: null, tax_form: null },
};

function people(): DetailsPerson[] {
  const named = demoPayslips().slips?.people ?? [];
  return demoPayslipPeople.flatMap((userId) => {
    const details = files[userId];
    const name = named.find((person) => person.userId === userId)?.name;
    if (!details) return [];
    const facts = demoFileFacts(userId);
    // Maya's file has no answer about a pension yet.
    if (userId === "maya") facts.pension_answer = null;
    return [{ userId, name: name ?? null, details: { ...details, ...facts } }];
  });
}

/** `state` "new" is a business that hasn't filled in its own part yet. */
export function demoPayslipDetails(state?: string): PayslipDetailsData {
  const isNew = state === "new";
  return {
    month: demoPayslips().month,
    employer: isNew
      ? null
      : { number: "510000000", address: demoBusinessDetails.address ?? "" },
    defaults: isNew ? { travel: null, pension: null } : defaults,
    people: people(),
  };
}

export function demoPersonDetails(userId: string): PersonDetailsData | null {
  const { month, people: all } = demoPayslipDetails();
  const person = all.find((one) => one.userId === userId);
  if (!person) return null;
  // After this one only: the demo keeps no save, so one just filled in
  // would be offered again.
  const next = all
    .slice(all.indexOf(person) + 1)
    .find((one) => missingParts(one.details, defaults, month).length > 0);
  return {
    month,
    defaults,
    person,
    next: next ? { userId: next.userId, name: next.name } : null,
  };
}

export function demoDetailsMissing(): number {
  const { month } = demoPayslips();
  return people().filter(
    (one) => missingParts(one.details, defaults, month).length > 0,
  ).length;
}
