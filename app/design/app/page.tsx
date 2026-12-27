import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OpenSample } from "./open-sample";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("design.appSample");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

// The way into the app in the register's look (Orel, 27 December 2026): it
// turns the look on for this tab and opens the demo's Today. From there every
// demo screen is dressed (`../look-frame`), beside a switch back to today's.
export default async function AppSample() {
  const t = await getTranslations("design.appSample");
  return <OpenSample label={t("open")} />;
}
