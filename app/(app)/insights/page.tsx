import type { InsightsPeriod } from "@domain/insights";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentWording } from "../current-wording";
import { baseWording, translator } from "../wording";
import { insightsAccess } from "./insights-access";
import { insightsData } from "./insights-data";
import type { InsightsPaths } from "./insights-types";
import { InsightsView } from "./insights-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(baseWording, "app.insights");
  return { title: t("title") };
}

type Query = { period?: string; at?: string; department?: string };

/** The screen's address: a period, a day in it, a department. */
const address = (query: Query) => {
  const params = new URLSearchParams();
  if (query.period) params.set("period", query.period);
  if (query.at) params.set("at", query.at);
  if (query.department) params.set("department", query.department);
  return `/insights?${params.toString()}`;
};

const pathsFor = (query: Query): InsightsPaths => ({
  href: (period: InsightsPeriod, at?: string) =>
    address({ period, at, department: query.department }),
  department: (key) => address({ ...query, department: key ?? undefined }),
  manage: "/manage",
  send: "/lists/send",
  clock: "/clock",
  schedule: "/schedule/build",
  swaps: "/schedule/swaps",
  templates: "/lists/templates",
  team: "/clock/team",
  orders: "/orders",
});

// The business's analytics (A1b), for those who hold insights.view while the
// module is on; the not-found screen for everyone else. Reached from Today's
// row and the management page's, not a tab.
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const access = await insightsAccess();
  if (!access) notFound();
  const query = await searchParams;
  const [data, wording] = await Promise.all([
    insightsData(access, query),
    currentWording(),
  ]);
  return <InsightsView data={data} paths={pathsFor(query)} wording={wording} />;
}
