"use client";

import { formatHours } from "@domain/time-clock-format";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PersonAvatar } from "@ui/person-row";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { type TeamPeoplePack, unpackTeamPeople } from "./team-pack";

const th = "px-4 py-3 text-start font-medium text-ink-2 text-sm";
const td = "border-line border-t px-4 py-3";

/**
 * Everyone's hours in the month on the team's hours (the heavy pages, step
 * 2), drawn once in the browser from one compact copy (`TeamPeoplePack`,
 * read back once), as the pay screen's people are (fix F3): the phone's and
 * the tablet's list rising over the month's hero, and the desktop's table,
 * a row header a person. Each row leads to the person's month. The same
 * words and numbers the server drew them with; nothing here reads the
 * clock, the width or the time, so it hydrates as it was drawn.
 */
export function TeamPeople({
  pack,
  month,
  teamPath,
}: {
  pack: TeamPeoplePack;
  /** The month shown, `YYYY-MM`, which each person's link opens. */
  month: string;
  /** The team's hours, whose person pages show a month. */
  teamPath: string;
}) {
  const t = useTranslations("app.clock.team");
  const people = useMemo(() => unpackTeamPeople(pack), [pack]);
  const personHref = (userId: string) => `${teamPath}/${userId}?month=${month}`;
  const name = (value: string | null) => value ?? t("noName");

  return (
    <>
      <ListGroup className="relative z-10 mx-3 -mt-[56px] shadow-float xl:hidden">
        {people.map((person) => (
          <ListRow
            key={person.userId}
            href={personHref(person.userId)}
            leading={<PersonAvatar name={person.name} />}
            title={name(person.name)}
            subtitle={
              person.former
                ? t("former")
                : t("shifts", { count: person.shifts })
            }
            trailing={
              <span dir="ltr" className="font-semibold text-ink tabular-nums">
                {formatHours(person.minutes)}
              </span>
            }
          />
        ))}
      </ListGroup>
      <div className="relative z-10 mx-5 -mt-[56px] hidden overflow-hidden rounded-card bg-surface shadow-float xl:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">{t("title")}</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                {t("columns.name")}
              </th>
              <th scope="col" className={th}>
                {t("columns.shifts")}
              </th>
              <th scope="col" className={th}>
                {t("columns.breaks")}
              </th>
              <th scope="col" className={th}>
                {t("columns.hours")}
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr key={person.userId}>
                <th scope="row" className={cn(td, "text-start font-medium")}>
                  <Link
                    href={personHref(person.userId)}
                    className="flex min-h-11 items-center gap-3 rounded-control text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <PersonAvatar name={person.name} />
                    <span className="flex flex-col">
                      <span>{name(person.name)}</span>
                      {person.former ? (
                        <span className="font-normal text-ink-2 text-sm">
                          {t("former")}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </th>
                <td className={cn(td, "tabular-nums")}>{person.shifts}</td>
                <td className={cn(td, "text-ink-2")}>
                  {person.breakMinutes > 0
                    ? t("breakMinutes", {
                        minutes: person.breakMinutes,
                      })
                    : t("noBreak")}
                </td>
                <td className={cn(td, "font-semibold tabular-nums")}>
                  <span dir="ltr">{formatHours(person.minutes)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
