import type { PensionLine } from "@domain/payroll-reports";
import { payslipBlockers } from "@domain/payslip";
import { isPensionFund } from "@domain/pension-funds";
import { Card } from "@ui/card";
import { DataTable } from "@ui/data-table";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import type { ReactNode } from "react";
import { type AppWording, translator } from "../../wording";
import { useFullDate, useMonthName, useShekels } from "./pay-parts";
import type { PayslipPaths, PayslipsMonthData } from "./payslip-types";
import { NetHero, Shekels } from "./payslip-view";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * A month's payslips as drafts (payslips S1): what the staff are paid, each
 * person's payslip and whether it can be approved, the totals for the income
 * tax's and National Insurance's Form 102, and the pension report by fund.
 * The pension is a list per person on a phone and a tablet, and a table with
 * every part on a desktop.
 */
export function PayslipsView({
  data,
  detailsMissing,
  paths,
  wording,
}: {
  data: PayslipsMonthData;
  /** How many people have payslip details still to fill in. */
  detailsMissing: number;
  paths: PayslipPaths;
  wording: AppWording;
}) {
  const t = translator(wording, "app.payslips");
  const tFunds = translator(wording, "pensionFunds");
  const monthName = useMonthName();
  const date = useFullDate();
  const shekels = useShekels();
  const header = (
    <PageHeader
      back={{ href: paths.pay, label: t("backPay") }}
      title={t("title")}
      subtitle={monthName(data.month)}
    />
  );
  if (data.slips === null) {
    return (
      <PageBody>
        {header}
        <Card>
          <p>{t("noLaw", { month: monthName(data.month) })}</p>
        </Card>
      </PageBody>
    );
  }
  const { people, totals, funds } = data.slips;
  const ready = people.filter(
    ({ payslip }) => payslipBlockers(payslip).length === 0,
  ).length;
  const nameOf = (userId: string) =>
    people.find((person) => person.userId === userId)?.name ??
    t("people.noName");
  const fundName = (fund: string | null) =>
    fund !== null && isPensionFund(fund) ? (
      tFunds(fund)
    ) : (
      <span className="font-medium text-warning">{t("pension.noFund")}</span>
    );
  const parts = (line: PensionLine) =>
    t.rich("pension.parts", {
      ltr,
      employee: shekels(line.employeeAgorot),
      employer: shekels(line.employerAgorot),
      severance: shekels(line.severanceAgorot),
    });
  return (
    <PageBody>
      {header}
      <NetHero
        label={t("net")}
        agorot={totals.netAgorot}
        caption={t("netCaption", { people: people.length, ready })}
      />
      <div className="grid gap-6 md:grid-cols-2">
        <PageSection title={t("people.title")}>
          <ListGroup>
            {people.map(({ userId, name, payslip }) => (
              <ListRow
                key={userId}
                href={`${paths.payslips}/${userId}`}
                title={name ?? t("people.noName")}
                subtitle={
                  <>
                    <span className="block">
                      {t.rich("people.gross", {
                        ltr,
                        amount: shekels(payslip.grossAgorot),
                      })}
                    </span>
                    {payslipBlockers(payslip).length > 0 ? (
                      <span className="block font-medium text-warning">
                        {t("people.blocked")}
                      </span>
                    ) : (
                      <span className="block">{t("people.ready")}</span>
                    )}
                  </>
                }
                trailing={<Shekels agorot={payslip.netAgorot} />}
              />
            ))}
          </ListGroup>
          <p className="px-1 text-ink-2 text-sm">{t("draft")}</p>
          <ListGroup>
            <ListRow
              href={paths.details}
              title={t("details")}
              subtitle={
                detailsMissing > 0 ? (
                  <span className="font-medium text-warning">
                    {t("detailsHint", { count: detailsMissing })}
                  </span>
                ) : (
                  t("detailsHint", { count: 0 })
                )
              }
            />
          </ListGroup>
        </PageSection>
        <PageSection title={t("state.title")}>
          <ListGroup>
            <ListRow
              title={t("state.incomeTax")}
              subtitle={t("state.incomeTaxHint")}
              trailing={<Shekels agorot={totals.incomeTax.withheldAgorot} />}
            />
            <ListRow
              title={t("state.insurance")}
              subtitle={t.rich("state.insuranceHint", {
                ltr,
                employees: shekels(totals.insurance.employeesAgorot),
                employer: shekels(totals.insurance.employerAgorot),
              })}
              trailing={<Shekels agorot={totals.insurance.totalAgorot} />}
            />
            <ListRow
              title={t("state.cost")}
              subtitle={t("state.costHint")}
              trailing={<Shekels agorot={totals.employerCostAgorot} strong />}
            />
          </ListGroup>
          <p className="px-1 text-ink-2 text-sm">
            {t.rich("state.dueBy", { ltr, date: date(data.dueBy) })}
          </p>
        </PageSection>
      </div>
      <PageSection title={t("pension.title")}>
        {funds.length === 0 ? (
          <Card>
            <p>{t("pension.none")}</p>
          </Card>
        ) : (
          <>
            <div className="flex flex-col gap-4 xl:hidden">
              {funds.map((fund) => (
                <ListGroup key={fund.fund ?? "none"}>
                  <ListRow
                    title={fundName(fund.fund)}
                    subtitle={t("pension.people", { count: fund.people })}
                    trailing={<Shekels agorot={fund.totalAgorot} strong />}
                  />
                  {fund.lines.map((line) => (
                    <ListRow
                      key={line.userId}
                      title={
                        <span className="font-normal">
                          {nameOf(line.userId)}
                        </span>
                      }
                      subtitle={
                        <>
                          <span className="block">{parts(line)}</span>
                          {line.held ? (
                            <span className="block">{t("pension.held")}</span>
                          ) : null}
                          {line.catchUp ? (
                            <span className="block font-medium text-warning">
                              {t("pension.catchUp")}
                            </span>
                          ) : null}
                        </>
                      }
                      trailing={<Shekels agorot={line.totalAgorot} />}
                    />
                  ))}
                </ListGroup>
              ))}
            </div>
            <Card padding="none" className="hidden overflow-hidden xl:block">
              <DataTable
                caption={t("pension.table")}
                columns={[
                  { key: "name", label: t("pension.columns.name") },
                  { key: "fund", label: t("pension.columns.fund") },
                  ...(
                    [
                      "pay",
                      "employee",
                      "employer",
                      "severance",
                      "total",
                    ] as const
                  ).map((key) => ({
                    key,
                    label: t(`pension.columns.${key}`),
                    align: "end" as const,
                    numeric: true,
                  })),
                ]}
                rows={funds
                  .flatMap((fund) => fund.lines)
                  .map((line) => ({
                    key: line.userId,
                    cells: {
                      name: nameOf(line.userId),
                      fund: (
                        <>
                          {fundName(line.fund)}
                          {line.held ? (
                            <span className="block text-ink-2 text-sm">
                              {t("pension.held")}
                            </span>
                          ) : null}
                          {line.catchUp ? (
                            <span className="block font-medium text-sm text-warning">
                              {t("pension.catchUp")}
                            </span>
                          ) : null}
                        </>
                      ),
                      pay: shekels(line.payAgorot),
                      employee: shekels(line.employeeAgorot),
                      employer: shekels(line.employerAgorot),
                      severance: shekels(line.severanceAgorot),
                      total: (
                        <span className="font-semibold">
                          {shekels(line.totalAgorot)}
                        </span>
                      ),
                    },
                  }))}
              />
            </Card>
          </>
        )}
        <p className="px-1 text-ink-2 text-sm">
          {t.rich("pension.dueBy", { ltr, date: date(data.dueBy) })}
        </p>
      </PageSection>
    </PageBody>
  );
}
