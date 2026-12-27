import { type Earning, type Payslip, payslipBlockers } from "@domain/payslip";
import { Card } from "@ui/card";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import type { ReactNode } from "react";
import { type AppWording, type Translator, translator } from "../../wording";
import {
  useHoursText,
  useMonthName,
  useShekels,
  useShortDate,
} from "./pay-parts";
import type { PayslipPaths, PayslipPerson } from "./payslip-types";

export type PayslipT = Translator<"app.payslips">;

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/** An amount in shekels, left to right, each digit the same width. */
export function Shekels({
  agorot,
  strong = false,
}: {
  agorot: number;
  strong?: boolean;
}) {
  const shekels = useShekels();
  return (
    <span
      dir="ltr"
      className={
        strong
          ? "font-bold text-ink text-lg tabular-nums"
          : "text-ink tabular-nums"
      }
    >
      {shekels(agorot)}
    </span>
  );
}

/** The one large amount of a payslip screen, on the business's colour. */
export function NetHero({
  label,
  agorot,
  caption,
}: {
  label: ReactNode;
  agorot: number;
  caption?: ReactNode;
}) {
  const shekels = useShekels();
  return (
    <Card tone="hero" padding="lg">
      <p className="font-medium text-base">{label}</p>
      <p dir="ltr" className="font-bold text-2xl tabular-nums rtl:text-end">
        {shekels(agorot)}
      </p>
      {caption ? <p className="mt-1 text-base">{caption}</p> : null}
    </Card>
  );
}

function EarningRow({ earning, t }: { earning: Earning; t: PayslipT }) {
  const hours = useHoursText();
  const shekels = useShekels();
  const shortDate = useShortDate();
  const { date, minutes, hourlyAgorot } = earning;
  return (
    <ListRow
      title={t(`earnings.${earning.kind}`)}
      subtitle={
        minutes === null
          ? undefined
          : hourlyAgorot === null
            ? t.rich("slip.holidayHours", {
                ltr,
                date: date ? shortDate(date) : "",
                hours: hours(minutes),
              })
            : t.rich("slip.hours", {
                ltr,
                hours: hours(minutes),
                amount: shekels(hourlyAgorot),
              })
      }
      trailing={<Shekels agorot={earning.agorot} />}
    />
  );
}

/** What the tax rests on, in one line: the credits, a certificate, or no Form 101. */
function TaxHint({ tax, t }: { tax: Payslip["tax"]; t: PayslipT }) {
  const shekels = useShekels();
  if (tax.way === "certificate") return t("slip.taxCertificate");
  if (tax.way === "noForm101") return t("slip.taxNoForm101");
  if (tax.way === "secondJob") return t("slip.taxSecondJob");
  return t.rich("slip.taxMain", {
    ltr,
    before: shekels(tax.beforeCreditsAgorot),
    points: shekels(tax.creditPointsAgorot),
    pension: shekels(tax.pensionCreditAgorot),
  });
}

/**
 * One person's payslip for a month, as a draft (payslips S1): the net first,
 * what is left to settle before it is approved, then the pay, the deductions
 * and what the business pays on top, each line with what it was worked out
 * from. One column on a phone, the three parts side by side on a desktop.
 */
export function PayslipView({
  person,
  paths,
  wording,
}: {
  person: PayslipPerson;
  paths: PayslipPaths;
  wording: AppWording;
}) {
  const t = translator(wording, "app.payslips");
  const monthName = useMonthName();
  const shekels = useShekels();
  const { payslip } = person;
  const { insurance, pension, tax } = payslip;
  const blockers = payslipBlockers(payslip);
  return (
    <PageBody>
      <PageHeader
        back={{ href: paths.payslips, label: t("title") }}
        title={t("slip.title")}
        subtitle={t("slip.of", {
          name: person.name ?? t("people.noName"),
          month: monthName(payslip.month),
        })}
      />
      <NetHero
        label={t("slip.netLabel")}
        agorot={payslip.netAgorot}
        caption={t("draft")}
      />
      {payslip.flags.length > 0 ? (
        <PageSection title={t("slip.check")}>
          <ListGroup>
            {payslip.flags.map((flag) => (
              <ListRow
                key={flag}
                title={
                  <span
                    className={
                      blockers.includes(flag)
                        ? "font-medium text-warning"
                        : "font-normal"
                    }
                  >
                    {t(`flags.${flag}`)}
                  </span>
                }
              />
            ))}
            <ListRow
              href={`${paths.details}/${person.userId}`}
              title={t("fill")}
            />
          </ListGroup>
        </PageSection>
      ) : null}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <PageSection title={t("slip.earnings")}>
          <ListGroup>
            {payslip.earnings.length === 0 ? (
              <ListRow title={t("slip.empty")} />
            ) : null}
            {payslip.earnings.map((earning) => (
              <EarningRow
                key={`${earning.kind}-${earning.hourlyAgorot}-${earning.date}`}
                earning={earning}
                t={t}
              />
            ))}
            <ListRow
              title={t("slip.gross")}
              trailing={<Shekels agorot={payslip.grossAgorot} strong />}
            />
          </ListGroup>
        </PageSection>
        <PageSection title={t("slip.deductions")}>
          <ListGroup>
            <ListRow
              title={t("slip.incomeTax")}
              subtitle={<TaxHint tax={tax} t={t} />}
              trailing={<Shekels agorot={tax.agorot} />}
            />
            <ListRow
              title={t("slip.national")}
              trailing={<Shekels agorot={insurance.nationalAgorot} />}
            />
            <ListRow
              title={t("slip.health")}
              trailing={<Shekels agorot={insurance.healthAgorot} />}
            />
            {pension ? (
              <ListRow
                title={t("slip.pension")}
                subtitle={t.rich("slip.pensionHint", {
                  ltr,
                  amount: shekels(pension.payAgorot),
                })}
                trailing={<Shekels agorot={pension.employeeAgorot} />}
              />
            ) : null}
            {payslip.otherDeductions.map((line) => (
              <ListRow
                key={line.id}
                title={line.label}
                trailing={<Shekels agorot={line.agorot} />}
              />
            ))}
            <ListRow
              title={t("slip.deductionsTotal")}
              trailing={<Shekels agorot={payslip.deductionsAgorot} strong />}
            />
          </ListGroup>
        </PageSection>
        <PageSection title={t("slip.employer")}>
          <ListGroup>
            <ListRow
              title={t("slip.employerNational")}
              trailing={<Shekels agorot={insurance.employerAgorot} />}
            />
            {pension ? (
              <>
                <ListRow
                  title={t("slip.employerPension")}
                  trailing={<Shekels agorot={pension.employerAgorot} />}
                />
                <ListRow
                  title={t("slip.severance")}
                  trailing={<Shekels agorot={pension.severanceAgorot} />}
                />
              </>
            ) : null}
            <ListRow
              title={t("slip.cost")}
              trailing={<Shekels agorot={payslip.employerCostAgorot} strong />}
            />
          </ListGroup>
        </PageSection>
      </div>
    </PageBody>
  );
}
