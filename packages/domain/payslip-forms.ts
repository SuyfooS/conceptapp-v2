import {
  type PayslipDetails,
  type PayslipEmployer,
  type PayTerms,
  type PayTermsPatch,
  payslipEmployer,
  payTermsPatch,
  type TaxForm,
  taxForm,
} from "./payslip-details";
import { RETIREMENT_AGE } from "./pension-due";
import { cleanTyped, tidyLine } from "./typed-text";
import { lastDayOf } from "./wages";
import { addYears } from "./youth";

/*
 * The payslip details as a person types them (payslips S2b): each part of
 * `payslip-details.ts` as a sheet's fields, and how the fields are read back.
 * One press saves one part. Nothing is guessed: a choice nobody made is an
 * error under it, never a default.
 */

/** Two parts most of a business's staff share, for whoever has none of their own. */
export type PayslipDefaults = Pick<PayTerms, "pension" | "travel">;

export type PersonalForm = {
  sex: "" | "female" | "male";
  retired: "" | "yes" | "no";
  benefit: "" | "none" | "oldAgePension" | "disabilityPension";
};
export type TaxFormForm = {
  job: "" | "main" | "second";
  points: string;
  certificate: boolean;
  rate: string;
  /** Whether the certificate stops at an amount: asked, so none is never a field forgotten. */
  limit: "" | "yes" | "no";
  upTo: string;
  /** The certificate's last month, "1" to "12"; "" until chosen. */
  to: string;
  elsewhere: "" | "yes" | "no";
};
/** `business`: as the business's default, so nothing of their own is kept. */
export type PensionForm = {
  by: "" | "business" | "order" | "contract";
  employee: string;
  employer: string;
  severance: string;
  wait: string;
  pastAverage: boolean;
};
export type TravelForm = {
  by: "" | "business" | "none" | "day" | "month";
  amount: string;
  most: string;
};
export type LeaveForm = {
  on: string;
  vacation: string;
  sick: string;
  aYear: string;
};
export type EmployerForm = { number: string; address: string };

export type FormErrors<Form> = Partial<Record<keyof Form, true>>;
type Read<Value, Form> =
  | { ok: true; value: Value }
  | { ok: false; errors: FormErrors<Form> };

/** One part of a person's details, as a sheet sends it. */
export type DetailsChange =
  | { part: "personal"; form: PersonalForm }
  | { part: "taxForm"; form: TaxFormForm }
  | { part: "pension"; form: PensionForm }
  | { part: "travel"; form: TravelForm }
  | { part: "leave"; form: LeaveForm };
export type DetailsPart = DetailsChange["part"];

const HUNDREDTHS = /^(-?)(\d{1,7})(?:[.,](\d{1,2}))?$/;

/** A typed number in hundredths: "2.25" is 225, "-1,5" is -150. Null for anything else. */
export function parseHundredths(typed: string): number | null {
  const match = HUNDREDTHS.exec(cleanTyped(typed).replace(/[\s%₪]/g, ""));
  if (!match) return null;
  const [, sign, whole = "0", decimals = ""] = match;
  const size = Number(whole) * 100 + Number(decimals.padEnd(2, "0"));
  return sign && size > 0 ? -size : size;
}

/** Hundredths as they are typed: 225 is "2.25", 600 is "6". */
export function typedHundredths(value: number): string {
  const size = Math.abs(value);
  const rest = size % 100;
  const decimals = rest === 0 ? "" : `.${String(rest).padStart(2, "0")}`;
  return `${value < 0 ? "-" : ""}${Math.floor(size / 100)}${decimals.replace(/0$/, "")}`;
}

/** Collects what is wrong while the fields of one form are read. */
function reader<Form>() {
  const errors: FormErrors<Form> = {};
  const wrong = (key: keyof Form) => {
    errors[key] = true;
  };
  return {
    errors,
    wrong,
    /** A number between two bounds, in hundredths. */
    number(key: keyof Form, typed: string, min: number, max: number): number {
      const value = parseHundredths(typed);
      if (value === null || value < min || value > max) {
        wrong(key);
        return min;
      }
      return value;
    },
    done<Value>(value: Value): Read<Value, Form> {
      return Object.keys(errors).length > 0
        ? { ok: false, errors }
        : { ok: true, value };
    },
  };
}

/**
 * Whether the pension order asks if they retired: only from the retirement
 * age. With no birth date the file is what is missing, not this.
 */
export function asksRetired(birthDate: string | null, payMonth: string) {
  return (
    birthDate !== null &&
    addYears(birthDate, RETIREMENT_AGE) <= lastDayOf(payMonth)
  );
}

/** `asked`: whether the sheet asked if they retired (`asksRetired`). */
export function parsePersonal(
  form: PersonalForm,
  asked: boolean,
): Read<PayTermsPatch, PersonalForm> {
  const read = reader<PersonalForm>();
  if (form.sex === "") read.wrong("sex");
  if (asked && form.retired === "") read.wrong("retired");
  if (form.benefit === "") read.wrong("benefit");
  return read.done({
    sex: form.sex || null,
    ...(asked ? { retired: form.retired === "yes" } : {}),
    benefit: form.benefit || null,
  });
}

/** `payMonth` is the month being filled: a certificate can't end before it. */
export function parseTaxForm(
  form: TaxFormForm,
  payMonth: string,
): Read<TaxForm, TaxFormForm> {
  const read = reader<TaxFormForm>();
  const main = form.job === "main";
  if (form.job === "") read.wrong("job");
  const points = main ? read.number("points", form.points, 0, 5000) : null;
  let certificate: TaxForm["certificate"] = null;
  if (form.certificate) {
    const to = Number(form.to);
    if (!Number.isInteger(to) || to > 12 || to < Number(payMonth.slice(5, 7))) {
      read.wrong("to");
    }
    if (form.limit === "") read.wrong("limit");
    certificate = {
      rate: read.number("rate", form.rate, 0, 5000),
      up_to:
        form.limit === "yes"
          ? read.number("upTo", form.upTo, 1, 999_999_999)
          : null,
      to,
    };
  }
  if (form.job === "second" && form.elsewhere === "") read.wrong("elsewhere");
  return read.done({
    main,
    points,
    certificate,
    // Asked only of a second job: a main one takes the reduced rate itself.
    elsewhere: !main && form.elsewhere === "yes",
  });
}

/** Null for the business's default. */
export function parsePension(
  form: PensionForm,
): Read<PayTerms["pension"], PensionForm> {
  const read = reader<PensionForm>();
  if (form.by === "") read.wrong("by");
  if (form.by === "business") return read.done(null);
  if (form.by !== "contract") return read.done({ by: "order" });
  const wait = form.wait.trim();
  if (!/^[0-6]$/.test(wait)) read.wrong("wait");
  return read.done({
    by: "contract",
    employee: read.number("employee", form.employee, 600, 2000),
    employer: read.number("employer", form.employer, 650, 2000),
    severance: read.number("severance", form.severance, 600, 833),
    past_average: form.pastAverage,
    wait: Number(wait),
  });
}

/** Past this many credit points (in hundredths) a sheet asks to look again. */
export const MANY_CREDIT_POINTS = 1000;

const MOST_FARE = 1_000_000;

/** Null for the business's default. */
export function parseTravel(
  form: TravelForm,
): Read<PayTerms["travel"], TravelForm> {
  const read = reader<TravelForm>();
  if (form.by === "") read.wrong("by");
  if (form.by === "business") return read.done(null);
  if (form.by !== "day" && form.by !== "month") {
    return read.done({ by: "none" });
  }
  const agorot = read.number("amount", form.amount, 1, MOST_FARE);
  if (form.by === "month") return read.done({ by: "month", agorot });
  const most =
    form.most.trim() === ""
      ? null
      : read.number("most", form.most, 1, MOST_FARE);
  // A monthly limit under a single day's fare is a slip of the hand.
  if (most !== null && !read.errors.most && most < agorot) read.wrong("most");
  return read.done({ by: "day", agorot, most });
}

/** `payMonth` is the month being filled: the days are counted up to a day by its end. */
export function parseLeave(
  form: LeaveForm,
  payMonth: string,
): Read<PayTerms["leave"], LeaveForm> {
  const read = reader<LeaveForm>();
  // The database takes none older than two years.
  const oldest = `${Number(payMonth.slice(0, 4)) - 1}-01-01`;
  if (
    !payTermsDay(form.on) ||
    form.on < oldest ||
    form.on.slice(0, 7) > payMonth
  ) {
    read.wrong("on");
  }
  return read.done({
    on: form.on,
    vacation: read.number("vacation", form.vacation, -10_000, 30_000),
    sick: read.number("sick", form.sick, 0, 30_000),
    a_year:
      form.aYear.trim() === ""
        ? null
        : read.number("aYear", form.aYear, 100, 10_000),
  });
}

const payTermsDay = (day: string) =>
  payTermsPatch.shape.leave.safeParse({
    on: day,
    vacation: 0,
    sick: 0,
    a_year: null,
  }).success;

export function parseEmployer(
  form: EmployerForm,
): Read<PayslipEmployer, EmployerForm> {
  const read = reader<EmployerForm>();
  const number = payslipEmployer.shape.number.safeParse(
    cleanTyped(form.number),
  );
  const address = payslipEmployer.shape.address.safeParse(
    tidyLine(form.address),
  );
  if (!number.success) read.wrong("number");
  if (!address.success) read.wrong("address");
  return read.done({
    number: number.data ?? "",
    address: address.data ?? "",
  });
}

/** What a part saves: a change to the terms, or the year's Form 101. */
export type DetailsSaved =
  | { kind: "terms"; patch: PayTermsPatch }
  | { kind: "taxForm"; form: TaxForm };

/** One part read, and checked once more by the shape the database takes. */
export function parseDetailsChange(
  change: DetailsChange,
  payMonth: string,
  birthDate: string | null,
):
  | { ok: true; saved: DetailsSaved }
  | { ok: false; errors: Partial<Record<string, true>> } {
  if (change.part === "taxForm") {
    const read = parseTaxForm(change.form, payMonth);
    return read.ok
      ? {
          ok: true,
          saved: { kind: "taxForm", form: taxForm.parse(read.value) },
        }
      : read;
  }
  const patch = (value: PayTermsPatch) =>
    ({
      ok: true,
      saved: { kind: "terms", patch: payTermsPatch.parse(value) },
    }) as const;
  if (change.part === "personal") {
    const read = parsePersonal(change.form, asksRetired(birthDate, payMonth));
    return read.ok ? patch(read.value) : read;
  }
  if (change.part === "pension") {
    const read = parsePension(change.form);
    return read.ok ? patch({ pension: read.value }) : read;
  }
  if (change.part === "travel") {
    const read = parseTravel(change.form);
    return read.ok ? patch({ travel: read.value }) : read;
  }
  const read = parseLeave(change.form, payMonth);
  return read.ok ? patch({ leave: read.value }) : read;
}

/** The fields as the sheets open: what is kept, or empty. */
export const personalForm = (terms: PayTerms | null): PersonalForm => ({
  sex: terms?.sex ?? "",
  retired:
    terms?.retired === true ? "yes" : terms?.retired === false ? "no" : "",
  benefit: terms?.benefit ?? "",
});

export const taxFormForm = (form: TaxForm | null): TaxFormForm => ({
  job: form === null ? "" : form.main ? "main" : "second",
  points:
    form === null || form.points === null ? "" : typedHundredths(form.points),
  certificate: form?.certificate != null,
  rate: form?.certificate ? typedHundredths(form.certificate.rate) : "",
  limit: !form?.certificate
    ? ""
    : form.certificate.up_to === null
      ? "no"
      : "yes",
  upTo:
    form?.certificate?.up_to != null
      ? typedHundredths(form.certificate.up_to)
      : "",
  to: form?.certificate ? String(form.certificate.to) : "",
  elsewhere: form === null || form.main ? "" : form.elsewhere ? "yes" : "no",
});

/** `fallback`: whether the business has a default to be like. */
export function pensionForm(
  pension: PayTerms["pension"],
  fallback: boolean,
): PensionForm {
  const contract = pension?.by === "contract" ? pension : null;
  return {
    by: pension?.by ?? (fallback ? "business" : ""),
    // Better terms open empty: the order's own would look like the contract's.
    employee: contract ? typedHundredths(contract.employee) : "",
    employer: contract ? typedHundredths(contract.employer) : "",
    severance: contract ? typedHundredths(contract.severance) : "",
    wait: contract ? String(contract.wait) : "",
    pastAverage: contract?.past_average ?? false,
  };
}

export function travelForm(
  travel: PayTerms["travel"],
  fallback: boolean,
): TravelForm {
  return {
    by: travel?.by ?? (fallback ? "business" : ""),
    amount:
      travel && travel.by !== "none" ? typedHundredths(travel.agorot) : "",
    most:
      travel?.by === "day" && travel.most !== null
        ? typedHundredths(travel.most)
        : "",
  };
}

export const leaveForm = (
  leave: PayTerms["leave"],
  payMonth: string,
): LeaveForm => ({
  on: leave?.on ?? dayBefore(payMonth),
  vacation: leave ? typedHundredths(leave.vacation) : "",
  sick: leave ? typedHundredths(leave.sick) : "",
  aYear: leave?.a_year != null ? typedHundredths(leave.a_year) : "",
});

/** The last day of the month before `month`. */
function dayBefore(month: string): string {
  const day = new Date(`${month}-01T12:00:00Z`);
  day.setUTCDate(0);
  return day.toISOString().slice(0, 10);
}

/** A person's terms, with the business's default where they have none of their own. */
export function withDefaults(
  terms: PayTerms | null,
  defaults: PayslipDefaults,
): PayTerms {
  return {
    sex: terms?.sex ?? null,
    retired: terms?.retired ?? null,
    benefit: terms?.benefit ?? null,
    pension: terms?.pension ?? defaults.pension,
    travel: terms?.travel ?? defaults.travel,
    leave: terms?.leave ?? null,
  };
}

/** What the hiring file and the periods of work say, which payslips need too. */
export type FileFacts = Pick<
  PayslipDetails,
  "birth_date" | "pension_answer"
> & {
  /** Null while nobody confirmed it: a start copied from joining is not one. */
  started_on: string | null;
};
export type FileFact = keyof FileFacts;

export const missingFacts = (facts: FileFacts): FileFact[] =>
  (["birth_date", "started_on", "pension_answer"] as const).filter(
    (fact) => facts[fact] === null,
  );

/** The parts of someone's details still to fill in, in the screen's order. */
export function missingParts(
  details: Pick<PayslipDetails, "terms" | "tax_form"> & FileFacts,
  defaults: PayslipDefaults,
  payMonth: string,
): (DetailsPart | "file")[] {
  const terms = withDefaults(details.terms, defaults);
  const personal =
    terms.sex !== null &&
    terms.benefit !== null &&
    (terms.retired !== null || !asksRetired(details.birth_date, payMonth));
  const said: [DetailsPart | "file", boolean][] = [
    ["taxForm", details.tax_form !== null],
    ["personal", personal],
    ["pension", terms.pension !== null],
    ["travel", terms.travel !== null],
    ["leave", terms.leave !== null],
    ["file", missingFacts(details).length === 0],
  ];
  return said.filter(([, is]) => !is).map(([part]) => part);
}
