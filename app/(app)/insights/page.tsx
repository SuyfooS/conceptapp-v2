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

const paths: InsightsPaths = {
  href: (period: InsightsPeriod, at?: string) =>
    `/insights?period=${period}${at ? `&at=${at}` : ""}`,
  manage: "/manage",
  send: "/lists/send",
  clock: "/clock",
  schedule: "/schedule/build",
  swaps: "/schedule/swaps",
  templates: "/lists/templates",
  team: "/clock/team",
  orders: "/orders",
};

// The business's analytics (A1b), for those who hold insights.view while the
// module is on; the not-found screen for everyone else. Reached from Today's
// row and the management page's, not a tab.
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; at?: string }>;
}) {
  const access = await insightsAccess();
  if (!access) notFound();
  const [data, wording] = await Promise.all([
    insightsData(access, await searchParams),
    currentWording(),
  ]);
  return <InsightsView data={data} paths={paths} wording={wording} />;
}
