"use client";

import {
  asksRetired,
  type DetailsChange,
  type DetailsPart,
  type FileFact,
  missingParts,
  parseDetailsChange,
  withDefaults,
} from "@domain/payslip-forms";
import { Button } from "@ui/button";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { StatusToast } from "@ui/status-toast";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { useFullDate, useMonthName } from "./pay-parts";
import {
  LeaveForm,
  PartSheet,
  PensionForm,
  PersonalForm,
  TaxFormForm,
  TravelForm,
} from "./payslip-details-forms";
import { NotSaid, PartValue } from "./payslip-details-parts";
import { usePayslipSheet } from "./payslip-details-save";
import type {
  PayslipPaths,
  PersonDetailsData,
  SaveDetails,
} from "./payslip-types";

const PARTS: DetailsPart[] = [
  "taxForm",
  "personal",
  "pension",
  "travel",
  "leave",
];

const FACTS: FileFact[] = ["birth_date", "started_on", "pension_answer"];

/**
 * One person's payslip details (payslips S2b): five parts, each a row with
 * what is kept or that it is missing, and a sheet to fill it in; beside them
 * what the hiring file and the start of work say. Everything
 * filled in leads on to the next person with something missing.
 */
export function PersonDetailsView({
  data,
  paths,
  save,
}: {
  data: PersonDetailsData;
  paths: PayslipPaths;
  save: SaveDetails;
}) {
  const t = useTranslations("app.payslipDetails");
  const monthName = useMonthName();
  const fullDate = useFullDate();
  const sheet = usePayslipSheet<DetailsPart>();
  // What was just saved shows at once, before the page is read again.
  const [details, setDetails] = useState(data.person.details);
  const { month, defaults, next } = data;
  const { userId } = data.person;
  const name = data.person.name ?? t("noName");
  const full = missingParts(details, defaults, month).length === 0;
  const terms = details.terms;

  const saved = (change: DetailsChange) =>
    sheet.run(
      t(`parts.${change.part}`),
      () => save(userId, month, change),
      () => {
        const read = parseDetailsChange(change, month, details.birth_date);
        if (!read.ok) return;
        const { saved: part } = read;
        setDetails(
          part.kind === "taxForm"
            ? { ...details, tax_form: part.form }
            : {
                ...details,
                terms: {
                  ...withDefaults(terms, { pension: null, travel: null }),
                  ...part.patch,
                },
              },
        );
      },
    );

  const forms: Record<DetailsPart, (id: string) => ReactNode> = {
    taxForm: (id) => (
      <TaxFormForm
        id={id}
        kept={details.tax_form}
        month={month}
        save={(form) => saved({ part: "taxForm", form })}
      />
    ),
    personal: (id) => (
      <PersonalForm
        id={id}
        kept={terms}
        asked={asksRetired(details.birth_date, month)}
        save={(form) => saved({ part: "personal", form })}
      />
    ),
    pension: (id) => (
      <PensionForm
        id={id}
        kept={terms?.pension ?? null}
        everyone={defaults.pension}
        save={(form) => saved({ part: "pension", form })}
      />
    ),
    travel: (id) => (
      <TravelForm
        id={id}
        kept={terms?.travel ?? null}
        everyone={defaults.travel}
        save={(form) => saved({ part: "travel", form })}
      />
    ),
    leave: (id) => (
      <LeaveForm
        id={id}
        kept={terms?.leave ?? null}
        month={month}
        save={(form) => saved({ part: "leave", form })}
      />
    ),
  };
  const facts: Record<FileFact, { value: string | null; href: string }> = {
    birth_date: {
      value: details.birth_date && fullDate(details.birth_date),
      href: `${paths.team}/${userId}/file`,
    },
    started_on: {
      value: details.started_on && fullDate(details.started_on),
      href: `${paths.pay}/${userId}`,
    },
    pension_answer: {
      value:
        details.pension_answer &&
        t(details.pension_answer === "existing" ? "file.had" : "file.hadNot"),
      href: `${paths.team}/${userId}/file`,
    },
  };

  return (
    <PageBody>
      <StatusToast
        message={sheet.toast?.text ?? null}
        stamp={sheet.toast?.stamp}
      />
      <PageHeader
        back={{ href: paths.details, label: t("title") }}
        eyebrow={monthName(month)}
        title={name}
      />
      <div className="grid gap-6 md:grid-cols-2">
        <PageSection title={t("title")}>
          <ListGroup>
            {PARTS.map((part) => (
              <ListRow
                key={part}
                title={t(`parts.${part}`)}
                subtitle={
                  <PartValue
                    part={part}
                    person={{ ...data.person, details }}
                    data={{ month, defaults }}
                  />
                }
                onClick={() => sheet.show(part)}
              />
            ))}
          </ListGroup>
          <p className="px-1 text-ink-2 text-sm">{t("partHint")}</p>
        </PageSection>
        <PageSection title={t("file.title")}>
          <ListGroup>
            {FACTS.map((fact) => (
              <ListRow
                key={fact}
                href={facts[fact].href}
                title={t(`file.${fact}`)}
                subtitle={
                  facts[fact].value ??
                  (fact === "started_on" ? (
                    <span className="font-medium text-warning">
                      {t("file.unconfirmed")}
                    </span>
                  ) : (
                    <NotSaid />
                  ))
                }
              />
            ))}
          </ListGroup>
          <p className="px-1 text-ink-2 text-sm">{t("file.hint")}</p>
        </PageSection>
      </div>
      {full ? (
        <div className="flex flex-col items-start gap-3">
          <p className="px-1 text-ink">{t("allDone", { name })}</p>
          {next ? (
            <Button asChild size="lg" className="max-md:self-stretch">
              <Link href={`${paths.details}/${next.userId}`}>
                {t("next", { name: next.name ?? t("noName") })}
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Each stays mounted, closed, so it opens inside the business's colour. */}
      {PARTS.map((part) => (
        <PartSheet
          key={part}
          part={part}
          label={t(`parts.${part}`)}
          title={t("sheet.of", { part: t(`parts.${part}`), name })}
          subtitle={t(part === "taxForm" ? "fromYear" : "from", {
            month: monthName(month),
          })}
          state={sheet}
        >
          {forms[part]}
        </PartSheet>
      ))}
    </PageBody>
  );
}
