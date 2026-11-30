"use client";

import type { RestName } from "@domain/pay-rates";
import { Badge } from "@ui/badge";
import { ListGroup, ListRow, type ListRowNavigate } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { PersonAvatar } from "@ui/person-row";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type PayPack, unpackPayPeople } from "./pay-pack";
import {
  MissingWage,
  PayDayList,
  PersonLine,
  personHref,
  WageSpans,
} from "./pay-parts";
import { PayMonthTable } from "./pay-table";
import type { PayPaths, PayPerson } from "./pay-types";
import { type ClockT, dayRatesExtra, RatesList } from "./rates-parts";

/** From here up (`md`) the chosen person's month is beside the list. */
const BESIDE = "(min-width: 48rem)";

const besideNow = () => window.matchMedia(BESIDE).matches;

function hearBeside(changed: () => void) {
  const query = window.matchMedia(BESIDE);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}

/** Whether the chosen person is beside the list (`BESIDE`); never on the server. */
function useBeside(): boolean {
  return useSyncExternalStore(hearBeside, besideNow, () => false);
}

/**
 * Whose month shows beside the list: the one asked for (`?person=`), else
 * the first, as the server chooses it (`currentPayMonth`'s `selected`).
 */
export function chosenOf(
  people: readonly PayPerson[],
  asked: string | null,
): PayPerson | null {
  return people.find((person) => person.userId === asked) ?? people[0] ?? null;
}

/**
 * The month's people on the pay screen (fix F3), drawn once from one compact
 * copy (`PayPack`, read back once). Phone and tablet share one list, its
 * rows each a link to the person's own month: on a phone a press opens it;
 * from the tablet up it shows them beside the list at once, with no request,
 * and puts `?person=` in the address, so back and forward move between
 * people and a reload shows the same one. A press that opens a new tab gives
 * the person's page. The desktop's table reads the same people, a person's
 * days in a sheet. The month's hero comes drawn, the overlapped one for the
 * list and the flat one for the table. Every number is the engine's own.
 */
export function PayPeople({
  pack,
  month,
  selected,
  amounts,
  restName,
  paths,
  hero,
  flatHero,
}: {
  pack: PayPack;
  /** The month shown, `YYYY-MM`: the pack's dates are read by it. */
  month: string;
  /** Whom the server shows beside the list first (`PayMonthData.selected`). */
  selected: string | null;
  /** The business shows amounts (`payEstimate`). */
  amounts: boolean;
  /** How the table names the rest rates. */
  restName: RestName;
  paths: PayPaths;
  /** The month's hero with room for the list to rise over it. */
  hero: ReactNode;
  /** And without, above the table. */
  flatHero: ReactNode;
}) {
  const t = useTranslations("app.pay");
  const tc: ClockT = useTranslations("modules.time_clock");
  const people = useMemo(() => unpackPayPeople(pack, month), [pack, month]);
  const [asked, setAsked] = useState(selected);
  const chosen = chosenOf(people, asked);
  const beside = useBeside();
  const shapes = useRef<HTMLDivElement>(null);
  const name = (person: { name: string | null }) => person.name ?? t("noName");
  // What a choice never changes, kept: a press draws again only the bar of
  // the current row and the column beside the list, never every row's line
  // or the desktop's table.
  const rows = useMemo(
    () =>
      people.map((person) => ({
        person,
        leading: <PersonAvatar name={person.name} photo={person.photo} />,
        subtitle: <PersonLine person={person} t={t} amounts={amounts} />,
        // A minor: the row's one badge.
        trailing: person.minor ? <Badge>{t("minor")}</Badge> : undefined,
      })),
    [people, t, amounts],
  );
  const table = useMemo(
    () => (
      <PayMonthTable
        people={people}
        month={month}
        paths={paths}
        amounts={amounts}
        restName={restName}
      />
    ),
    [people, month, paths, amounts, restName],
  );

  // Back and forward move between the people chosen, as the address says.
  useEffect(() => {
    function onPopState() {
      setAsked(new URLSearchParams(window.location.search).get("person"));
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  /**
   * A row's plain press: below the tablet the person's page opens; from it
   * up they show beside the list, the address keeping everything else it
   * says (the month, `?show=`, the demo's own).
   */
  const open =
    (userId: string): ListRowNavigate =>
    (event) => {
      if (!besideNow()) return;
      event.preventDefault();
      setAsked(userId);
      const url = new URL(window.location.href);
      if (url.searchParams.get("person") !== userId) {
        url.searchParams.set("person", userId);
        window.history.pushState(null, "", url);
      }
      // Up to the month beside the list, as a new page would have come.
      if ((shapes.current?.getBoundingClientRect().top ?? 0) < 0) {
        window.scrollTo({ top: 0 });
      }
    };

  return (
    <>
      {/* Phone: the month, the people rising over it. Tablet: the same
          list, and the chosen person's month beside it. */}
      <div
        ref={shapes}
        className="flex flex-col md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start md:gap-6 xl:hidden"
      >
        <div className="flex min-w-0 flex-col">
          {hero}
          <ListGroup className="relative z-10 mx-3 -mt-[56px] shadow-float">
            {rows.map(({ person, leading, subtitle, trailing }) => (
              <ListRow
                key={person.userId}
                href={personHref(paths.pay, person.userId, month)}
                onNavigate={open(person.userId)}
                leading={leading}
                title={name(person)}
                subtitle={subtitle}
                trailing={trailing}
                // The person shown beside the list, once it is beside it.
                current={beside && person.userId === chosen?.userId}
              />
            ))}
          </ListGroup>
        </div>
        {chosen ? (
          <PageSection
            className="hidden md:flex"
            title={name(chosen)}
            action={
              <Link
                href={personHref(paths.pay, chosen.userId, month)}
                className="inline-flex min-h-11 items-center font-medium text-ink-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
              >
                {t("sheet.page", { name: name(chosen) })}
              </Link>
            }
          >
            <p className="px-1 text-ink-2">
              {t("person.caption", {
                days: chosen.totals.days,
                shifts: chosen.totals.shifts,
              })}
              {chosen.wage && chosen.wage.spans.length > 0 ? (
                <span className="block">
                  <WageSpans wage={chosen.wage} t={t} />
                </span>
              ) : null}
              {chosen.wage?.missing ? (
                <span className="block font-medium text-warning">
                  <MissingWage wage={chosen.wage} t={t} />
                </span>
              ) : null}
            </p>
            {/* The person column shows the rates (payroll P7). */}
            {chosen.rates ? (
              <RatesList
                rates={chosen.rates}
                amounts={amounts}
                form={chosen.form}
                t={t}
                tc={tc}
              />
            ) : null}
            {chosen.days.length > 0 ? (
              <PayDayList
                days={chosen.days}
                t={t}
                extra={
                  chosen.rates
                    ? dayRatesExtra(chosen.rates, chosen.days, t, tc)
                    : undefined
                }
              />
            ) : (
              <p className="px-1 text-ink-2">
                {t("person.empty.body", { form: chosen.form })}
              </p>
            )}
          </PageSection>
        ) : null}
      </div>

      {/* Desktop: the full picture. */}
      <div className="hidden flex-col gap-6 xl:flex">
        <div className="max-w-xl">{flatHero}</div>
        {table}
      </div>
    </>
  );
}
