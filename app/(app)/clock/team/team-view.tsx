import type { Attendance } from "@domain/time-clock";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card } from "@ui/card";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import { PersonAvatar } from "@ui/person-row";
import { ReceiptText } from "lucide-react";
import Link from "next/link";
import { useFormatter } from "next-intl";
import type { ReactNode } from "react";
import { RefreshOnReturn } from "../../home/refresh-on-return";
import { type AppWording, type Translator, translator } from "../../wording";
import { MonthHero } from "../month-hero";
import { proofInline } from "../shift-list";
import { ConfirmCard } from "./confirm-card";
import { StationsCard } from "./stations-card";
import { packTeamPeople, packToConfirm } from "./team-pack";
import { TeamPeople } from "./team-people";
import type { TeamActions, TeamHoursData, TeamPaths } from "./team-types";

const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

/**
 * How someone at work came in, to follow their start time: nothing when there
 * is nothing to say. In the line, not a badge, so it wraps on a phone.
 */
function attendanceLine(
  attendance: Attendance | null,
  required: boolean,
  t: Translator<"app.clock.history">,
): string | null {
  if (!attendance || (!required && attendance.how === "scan")) return null;
  const label = proofInline(attendance, t);
  return label ? t("withProof", { proof: label }) : null;
}

/**
 * The team on the clock: hours waiting for approval, what needs fixing, who
 * is at work now and how they came in, and each person's hours in a month,
 * leading to their shifts, drawn in the browser from one compact copy
 * (`TeamPeople`, the heavy pages' step 2). When the business asks for a code,
 * showing it is the screen's main action. Last, the clock stations running,
 * to stop.
 */
export function TeamHoursView({
  data,
  actions,
  paths,
  wording,
}: {
  data: TeamHoursData;
  actions: TeamActions;
  paths: TeamPaths;
  /** The business's words. */
  wording: AppWording;
}) {
  const t = translator(wording, "app.clock.team");
  const tPay = translator(wording, "app.pay");
  const tClock = translator(wording, "app.clock");
  const tHistory = translator(wording, "app.clock.history");
  const tAbsences = translator(wording, "app.clock.absences");
  const format = useFormatter();
  const away = new Set(data.awayToday.map((row) => row.userId));
  const shortDay = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      day: "numeric",
      month: "numeric",
      timeZone: "UTC",
    });
  const weekday = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "long",
      timeZone: "UTC",
    });
  const personHref = (userId: string, month = data.month) =>
    `${paths.team}/${userId}?month=${month}`;
  const name = (value: string | null) => value ?? t("noName");
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "long",
      day: "numeric",
      month: "numeric",
      timeZone: "UTC",
    });

  return (
    <PageBody className={pageGlowClass}>
      <RefreshOnReturn />
      <PageHeader
        back={{ href: paths.clock, label: t("back") }}
        title={t("title")}
        actions={
          data.showCode ? (
            <Button asChild size="lg">
              <Link href={paths.code}>{tClock("showCode.title")}</Link>
            </Button>
          ) : undefined
        }
      />

      <ConfirmCard
        pack={packToConfirm(data.toConfirm)}
        confirm={actions.confirm}
        teamPath={paths.team}
        viewOnly={data.viewOnly}
      />

      {data.overdue.length > 0 ? (
        <Card tone="accent" padding="none" className="overflow-hidden">
          <div className="flex flex-col gap-0.5 px-4 pt-4 pb-2">
            <h2 className="font-semibold text-ink text-md">
              {t("overdue.title", { count: data.overdue.length })}
            </h2>
            <p className="text-ink text-sm">{t("overdue.body")}</p>
          </div>
          {data.overdue.map((entry) => (
            <ListRow
              key={entry.entryId}
              href={personHref(entry.userId, entry.date.slice(0, 7))}
              leading={<PersonAvatar name={entry.name} />}
              title={name(entry.name)}
              subtitle={t.rich("overdue.row", {
                day: day(entry.date),
                time: entry.in,
                ltr,
              })}
            />
          ))}
        </Card>
      ) : null}

      <div className="flex flex-col gap-6 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start md:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <PageSection title={t("atWork.title")}>
            {data.atWork.length > 0 ? (
              <ListGroup>
                {data.atWork.map((person) => (
                  <ListRow
                    key={person.userId}
                    href={personHref(person.userId, person.month)}
                    leading={<PersonAvatar name={person.name} />}
                    title={name(person.name)}
                    subtitle={
                      <>
                        {t.rich("atWork.since", { time: person.since, ltr })}
                        {attendanceLine(
                          person.attendance,
                          data.required,
                          tHistory,
                        )}
                        {away.has(person.userId) ? (
                          <span className="block text-warning">
                            {tAbsences("recordedToday")}
                          </span>
                        ) : null}
                      </>
                    }
                    trailing={
                      person.onBreak ? (
                        <Badge tone="warning">{t("atWork.onBreak")}</Badge>
                      ) : null
                    }
                  />
                ))}
              </ListGroup>
            ) : (
              <Card>
                <p className="text-ink-2">{t("atWork.empty")}</p>
              </Card>
            )}
          </PageSection>

          {/* Days away (known issue 19): who isn't at work today, and why. */}
          {data.awayToday.length > 0 ? (
            <PageSection title={tAbsences("awayToday")}>
              <ListGroup>
                {data.awayToday.map((row) => (
                  <ListRow
                    key={row.userId}
                    href={personHref(row.userId, data.currentMonth)}
                    leading={<PersonAvatar name={row.name} />}
                    title={name(row.name)}
                    subtitle={
                      row.until === data.stations.today
                        ? tAbsences("kindToday", {
                            kind: tAbsences(`kinds.${row.kind}`),
                          })
                        : tAbsences.rich("kindUntil", {
                            ltr,
                            kind: tAbsences(`kinds.${row.kind}`),
                            weekday: weekday(row.until),
                            date: shortDay(row.until),
                          })
                    }
                  />
                ))}
              </ListGroup>
            </PageSection>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col">
          <MonthHero
            month={data.month}
            currentMonth={data.currentMonth}
            hrefFor={(month) => `${paths.team}?month=${month}`}
            minutes={data.minutes}
            countId="team"
            caption={t("caption", { count: data.shifts })}
            t={tHistory}
            overlap={data.people.length > 0}
          />
          {data.people.length > 0 ? (
            <TeamPeople
              pack={packTeamPeople(data.people)}
              month={data.month}
              teamPath={paths.team}
            />
          ) : (
            <Card className="mt-4">
              <p className="text-ink-2">{t("noPeople")}</p>
            </Card>
          )}
          {data.payroll ? (
            <ListGroup className="mt-6">
              <ListRow
                href={`${paths.pay}?month=${data.month}`}
                leading={<ReceiptText />}
                title={tPay("clockRow.title")}
                subtitle={tPay("clockRow.subtitle")}
              />
            </ListGroup>
          ) : null}
        </div>
      </div>

      {/* Always in place, also showing nothing: a stop's toast lives in it.
          From a tablet up it lines up with the column of who is at work. */}
      <div className="empty:hidden md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
        <StationsCard
          stations={data.stations}
          stop={actions.stopStation}
          restart={actions.restartStation}
          viewOnly={data.viewOnly}
        />
      </div>
    </PageBody>
  );
}
