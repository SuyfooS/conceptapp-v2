import { INSIGHTS_PERIODS, type InsightsPeriod } from "@domain/insights";
import { Suspense } from "react";
import type { InsightsPaths } from "../../../(app)/insights/insights-types";
import { InsightsView } from "../../../(app)/insights/insights-view";
import { baseWording } from "../../../(app)/wording";
import { demoInsights } from "./data";

type Props = {
  searchParams: Promise<{ state?: string; period?: string; at?: string }>;
};

// The analytics screen's twin (A1b), drawn by the real view on a made-up
// restaurant's numbers. `?period=month` is the month so far; `?state=empty`
// a business with nothing yet, `hoursOnly` someone who sees the hours
// alone, `listsOnly` the lists alone, `scheduleOnly` the schedule alone
// (A2), `nothing` someone who holds the key but none of the others, `off`
// a business with the lists, the clock and the schedule off, `updating`
// numbers the project doesn't have yet, `check` every kind of "what is
// worth checking" (A3), `clock` the business without order taking, its
// people at work in its place (A4c), `clockEven` one of fixed shifts.
export default function ShellInsights({ searchParams }: Props) {
  return (
    <Suspense>
      <Demo searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ searchParams }: Props) {
  const { state, period: asked, at } = await searchParams;
  const period: InsightsPeriod = INSIGHTS_PERIODS.includes(
    asked as InsightsPeriod,
  )
    ? (asked as InsightsPeriod)
    : "week";
  const keep = state ? `&state=${state}` : "";
  const paths: InsightsPaths = {
    href: (p, day) =>
      `/design/shell/insights?period=${p}${day ? `&at=${day}` : ""}${keep}`,
    manage: "/design/shell/manage",
    send: "/design/shell/lists/send",
    clock: "/design/shell/clock",
    schedule: "/design/shell/schedule/build",
    swaps: "/design/shell/schedule/swaps",
    templates: "/design/shell/lists/templates",
    team: "/design/shell/clock/team",
    orders: "/design/order-taking",
  };
  return (
    <InsightsView
      data={demoInsights(state, period, at)}
      paths={paths}
      wording={baseWording}
    />
  );
}
