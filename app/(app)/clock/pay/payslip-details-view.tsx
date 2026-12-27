"use client";

import {
  missingParts,
  parseEmployer,
  parsePension,
  parseTravel,
} from "@domain/payslip-forms";
import { Card } from "@ui/card";
import { DataTable } from "@ui/data-table";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { StatusToast } from "@ui/status-toast";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useMonthName } from "./pay-parts";
import {
  EmployerForm,
  PartSheet,
  PensionForm,
  TravelForm,
} from "./payslip-details-forms";
import {
  EmployerValue,
  NotSaid,
  PensionValue,
  TravelValue,
} from "./payslip-details-parts";
import { usePayslipSheet } from "./payslip-details-save";
import type {
  BusinessChange,
  PayslipDetailsData,
  PayslipPaths,
  SaveBusiness,
} from "./payslip-types";

/** What is asked of each person, a column each on a desktop. */
const COLUMNS = [
  "taxForm",
  "personal",
  "pension",
  "travel",
  "leave",
  "file",
] as const;

/**
 * What the payslips are made from (payslips S2b): the business's own part
 * first, with the travel and pension most of the staff share, so each person
 * is asked only for what is theirs; then everyone, those with something
 * missing first, each saying what. Two columns from a
 * tablet up, and on a desktop the people as a table, a column for each part.
 */
export function PayslipDetailsView({
  data,
  paths,
  save,
}: {
  data: PayslipDetailsData;
  paths: PayslipPaths;
  save: SaveBusiness;
}) {
  const t = useTranslations("app.payslipDetails");
  const monthName = useMonthName();
  const router = useRouter();
  const sheet = usePayslipSheet<BusinessChange["part"]>();
  // What was just saved shows at once, before the page is read again.
  const [employer, setEmployer] = useState(data.employer);
  const [defaults, setDefaults] = useState(data.defaults);
  const people = data.people
    .map((person) => ({
      ...person,
      missing: missingParts(person.details, defaults, data.month),
    }))
    .sort(
      (a, b) => Number(b.missing.length > 0) - Number(a.missing.length > 0),
    );
  const waiting = people.filter((person) => person.missing.length > 0).length;
  const labels = {
    employer: t("parts.employer"),
    pension: t("allPension"),
    travel: t("allTravel"),
  };
  const from = t("from", { month: monthName(data.month) });
  return (
    <PageBody>
      <StatusToast
        message={sheet.toast?.text ?? null}
        stamp={sheet.toast?.stamp}
      />
      <PageHeader
        back={{ href: paths.payslips, label: t("back") }}
        eyebrow={monthName(data.month)}
        title={t("title")}
        subtitle={
          data.people.length > 0
            ? t("subtitle", {
                employer: employer ? "yes" : "no",
                count: waiting,
              })
            : undefined
        }
      />
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-[20rem_minmax(0,1fr)]">
        <PageSection title={t("business.title")}>
          <ListGroup>
            <ListRow
              title={labels.employer}
              subtitle={
                employer ? <EmployerValue employer={employer} /> : <NotSaid />
              }
              onClick={() => sheet.show("employer")}
            />
            <ListRow
              title={labels.travel}
              subtitle={
                defaults.travel ? (
                  <TravelValue travel={defaults.travel} />
                ) : (
                  <NotSaid />
                )
              }
              onClick={() => sheet.show("travel")}
            />
            <ListRow
              title={labels.pension}
              subtitle={
                defaults.pension ? (
                  <PensionValue pension={defaults.pension} />
                ) : (
                  <NotSaid />
                )
              }
              onClick={() => sheet.show("pension")}
            />
          </ListGroup>
          <p className="px-1 text-ink-2 text-sm">{t("business.hint")}</p>
        </PageSection>
        <PageSection title={t("people.title")}>
          {people.length === 0 ? (
            <Card>
              <p>{t("people.none")}</p>
            </Card>
          ) : (
            <>
              <ListGroup className="xl:hidden">
                {people.map(({ userId, name, missing }) => (
                  <ListRow
                    key={userId}
                    href={`${paths.details}/${userId}`}
                    title={name ?? t("noName")}
                    subtitle={
                      missing.length === 0 ? (
                        t("people.full")
                      ) : (
                        <span className="font-medium text-warning">
                          {t("people.missing", {
                            parts: missing
                              .map((part) => t(`parts.${part}`))
                              .join(", "),
                          })}
                        </span>
                      )
                    }
                  />
                ))}
              </ListGroup>
              <Card padding="none" className="hidden overflow-hidden xl:block">
                <DataTable
                  caption={t("table.caption")}
                  rowHint={t("table.open")}
                  onSelect={(userId) =>
                    router.push(`${paths.details}/${userId}`)
                  }
                  columns={[
                    { key: "name", label: t("table.name") },
                    ...COLUMNS.map((part) => ({
                      key: part,
                      label: t(`parts.${part}`),
                    })),
                  ]}
                  rows={people.map(({ userId, name, missing }) => ({
                    key: userId,
                    cells: {
                      name: name ?? t("noName"),
                      ...Object.fromEntries(
                        COLUMNS.map((part) => [
                          part,
                          missing.includes(part) ? (
                            <span
                              key={part}
                              className="font-medium text-warning"
                            >
                              {t("table.missing")}
                            </span>
                          ) : (
                            t("table.full")
                          ),
                        ]),
                      ),
                    },
                  }))}
                />
              </Card>
            </>
          )}
        </PageSection>
      </div>

      <PartSheet
        part="employer"
        label={labels.employer}
        title={labels.employer}
        state={sheet}
      >
        {(id) => (
          <EmployerForm
            id={id}
            kept={employer}
            save={(form) =>
              sheet.run(
                labels.employer,
                () => save(data.month, { part: "employer", form }),
                () => {
                  const read = parseEmployer(form);
                  if (read.ok) setEmployer(read.value);
                },
              )
            }
          />
        )}
      </PartSheet>
      <PartSheet
        part="travel"
        label={labels.travel}
        title={labels.travel}
        subtitle={from}
        state={sheet}
      >
        {(id) => (
          <TravelForm
            id={id}
            kept={defaults.travel}
            save={(form) =>
              sheet.run(
                labels.travel,
                () => save(data.month, { part: "travel", form }),
                () => {
                  const read = parseTravel(form);
                  if (read.ok) setDefaults({ ...defaults, travel: read.value });
                },
              )
            }
          />
        )}
      </PartSheet>
      <PartSheet
        part="pension"
        label={labels.pension}
        title={labels.pension}
        subtitle={from}
        state={sheet}
      >
        {(id) => (
          <PensionForm
            id={id}
            kept={defaults.pension}
            save={(form) =>
              sheet.run(
                labels.pension,
                () => save(data.month, { part: "pension", form }),
                () => {
                  const read = parsePension(form);
                  if (read.ok)
                    setDefaults({ ...defaults, pension: read.value });
                },
              )
            }
          />
        )}
      </PartSheet>
    </PageBody>
  );
}
