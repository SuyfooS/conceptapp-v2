"use server";

import {
  type DetailsChange,
  parseDetailsChange,
  parseEmployer,
  parsePension,
  parseTravel,
} from "@domain/payslip-forms";
import type {
  BusinessChange,
  SaveResult,
} from "../../../../../../(app)/clock/pay/payslip-types";
import { demoFileFacts } from "../data";

// Stand-ins for the demo: a part is read by the app's own rules and stored
// nowhere. The screen shows it until the page is loaded again.
const answer = (ok: boolean): SaveResult =>
  ok ? { ok: true } : { ok: false, failure: "invalid" };

export async function demoSavePayslipDetails(
  personId: string,
  month: string,
  change: DetailsChange,
): Promise<SaveResult> {
  return answer(
    parseDetailsChange(change, month, demoFileFacts(personId).birth_date).ok,
  );
}

export async function demoSavePayslipBusiness(
  _month: string,
  change: BusinessChange,
): Promise<SaveResult> {
  if (change.part === "employer") return answer(parseEmployer(change.form).ok);
  return change.part === "pension"
    ? answer(parsePension(change.form).ok)
    : answer(parseTravel(change.form).ok);
}
