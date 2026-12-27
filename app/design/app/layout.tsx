import type { NavItem } from "@ui/app-shell";
import { CalendarDays, Clock, House, Menu, Users } from "lucide-react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { business, totalOpenSlots, user } from "../shell/data";
import { SampleShell } from "./sample-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("design.appSample");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

// The app in the register's look (Orel, 27 December 2026), as a sample beside
// it: the real Today, schedule and clock with the shell demo's mock data, and
// a switch back to how they look now. Nothing of the live app draws this look.
export default function AppSampleLayout({
  children,
}: LayoutProps<"/design/app">) {
  const t = useTranslations("shell.nav");
  const tSample = useTranslations("design.appSample");
  const nav: NavItem[] = [
    {
      href: "/design/app",
      label: t("home"),
      icon: <House />,
      exact: true,
    },
    {
      href: "/design/app/schedule",
      label: t("schedule"),
      icon: <CalendarDays />,
      count: totalOpenSlots,
    },
    {
      href: "/design/app/clock",
      label: tSample("clock"),
      icon: <Clock />,
    },
    { href: "/design/shell/team", label: t("team"), icon: <Users /> },
    { href: "/design/shell/more", label: t("more"), icon: <Menu /> },
  ];
  return (
    <SampleShell businessName={business.name} user={user} nav={nav}>
      {children}
    </SampleShell>
  );
}
