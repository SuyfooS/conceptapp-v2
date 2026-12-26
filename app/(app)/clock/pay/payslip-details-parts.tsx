"use client";

import type {
  PayslipEmployer,
  PayTerms,
  TaxForm,
} from "@domain/payslip-details";
import {
  asksRetired,
  type DetailsPart,
  typedHundredths,
  withDefaults,
} from "@domain/payslip-forms";
import { PENSION_RATES } from "@domain/pension-due";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { useFullDate, useMonthName, useShekels } from "./pay-parts";
import type { DetailsPerson, PayslipDetailsData } from "./payslip-types";

export const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** What nobody filled in yet, in the colour of what still needs doing. */
export function NotSaid() {
  const t = useTranslations("app.payslipDetails");
  return <span className="font-medium text-warning">{t("notSaid")}</span>;
}

const percent = (bp: number) => `${typedHundredths(bp)}%`;

export function EmployerValue({ employer }: { employer: PayslipEmployer }) {
  const t = useTranslations("app.payslipDetails.values");
  return t.rich("employer", { ltr, ...employer });
}

export function PensionValue({
  pension,
}: {
  pension: NonNullable<PayTerms["pension"]>;
}) {
  const t = useTranslations("app.payslipDetails.values");
  const { employee, employer, severance } =
    pension.by === "contract" ? pension : PENSION_RATES;
  const rates = t.rich(pension.by, {
    ltr,
    employee: percent(employee),
    employer: percent(employer),
    severance: percent(severance),
  });
  return pension.by === "contract" ? (
    <>
      <span className="block">{rates}</span>
      <span className="block">{t("wait", { months: pension.wait })}</span>
    </>
  ) : (
    rates
  );
}

export function TravelValue({
  travel,
}: {
  travel: NonNullable<PayTerms["travel"]>;
}) {
  const t = useTranslations("app.payslipDetails.values");
  const shekels = useShekels();
  if (travel.by === "none") return t("noTravel");
  const amount = shekels(travel.agorot);
  if (travel.by === "month") return t.rich("month", { ltr, amount });
  return travel.most === null
    ? t.rich("day", { ltr, amount })
    : t.rich("dayMost", { ltr, amount, most: shekels(travel.most) });
}

function TaxFormValue({ form, month }: { form: TaxForm; month: string }) {
  const t = useTranslations("app.payslipDetails.values");
  const monthName = useMonthName();
  const { certificate } = form;
  return (
    <>
      <span className="block">
        {form.points === null
          ? t("second")
          : t.rich("main", {
              ltr,
              count: form.points / 100,
              points: typedHundredths(form.points),
            })}
      </span>
      {certificate ? (
        <span className="block">
          {t.rich("certificate", {
            ltr,
            rate: percent(certificate.rate),
            month: monthName(
              `${month.slice(0, 4)}-${String(certificate.to).padStart(2, "0")}`,
            ),
          })}
        </span>
      ) : null}
    </>
  );
}

/** One part of a person's details as its row says it: their own, everyone's, or missing. */
export function PartValue({
  part,
  person,
  data,
}: {
  part: DetailsPart;
  person: DetailsPerson;
  data: Pick<PayslipDetailsData, "month" | "defaults">;
}) {
  const t = useTranslations("app.payslipDetails");
  const fullDate = useFullDate();
  const { tax_form: form, terms: own } = person.details;
  const terms = withDefaults(own, data.defaults);
  if (part === "taxForm") {
    return form ? <TaxFormValue form={form} month={data.month} /> : <NotSaid />;
  }
  if (part === "personal") {
    // Only that there is one: which benefit it is stays in the sheet.
    const asked = asksRetired(person.details.birth_date, data.month);
    return terms.sex && terms.benefit && (terms.retired !== null || !asked) ? (
      t("values.benefit", {
        any:
          (asked && terms.retired) || terms.benefit !== "none" ? "yes" : "no",
      })
    ) : (
      <NotSaid />
    );
  }
  if (part === "leave") {
    const { leave } = terms;
    if (!leave) return <NotSaid />;
    return (
      <>
        <span className="block">
          {t.rich("values.vacation", {
            ltr,
            sign: leave.vacation < 0 ? "minus" : "other",
            count: Math.abs(leave.vacation) / 100,
            days: typedHundredths(Math.abs(leave.vacation)),
          })}
        </span>
        <span className="block">
          {t.rich("values.sick", {
            ltr,
            count: leave.sick / 100,
            days: typedHundredths(leave.sick),
          })}
        </span>
        <span className="block">
          {t.rich("values.on", { ltr, on: fullDate(leave.on) })}
        </span>
      </>
    );
  }
  const value =
    part === "pension"
      ? terms.pension && <PensionValue pension={terms.pension} />
      : terms.travel && <TravelValue travel={terms.travel} />;
  if (!value) return <NotSaid />;
  return (
    <>
      {own?.[part] ? null : <span className="block">{t("likeAll")}</span>}
      <span className="block">{value}</span>
    </>
  );
}
