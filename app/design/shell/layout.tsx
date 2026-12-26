import { needsAction } from "@domain/notifications";
import type { NavItem } from "@ui/app-shell";
import {
  CalendarDays,
  Clock,
  FileText,
  House,
  ListChecks,
  Menu,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { drawerMenu } from "../../(app)/drawer-menu";
import { baseWording } from "../../(app)/wording";
import { ReleaseNote } from "../../release-note";
import { demoSwitcher } from "./businesses";
import { demoAccountantName } from "./clock/pay/data";
import { business, demoBusinesses, totalOpenSlots, user } from "./data";
import { DemoShell } from "./demo-shell";
import { demoUnread } from "./notifications/data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shell");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

// Layout demo with mock data: the same app in phone, tablet and desktop form.
export default function ShellDemoLayout({
  children,
}: LayoutProps<"/design/shell">) {
  const t = useTranslations("shell.nav");
  const tModules = useTranslations("modules");
  const tRoles = useTranslations("app.roles");
  const nav: NavItem[] = [
    {
      href: "/design/shell",
      label: t("home"),
      icon: <House />,
      exact: true,
    },
    {
      href: "/design/shell/schedule",
      label: t("schedule"),
      icon: <CalendarDays />,
      count: totalOpenSlots,
    },
    {
      href: "/design/shell/lists",
      label: t("lists"),
      icon: <ListChecks />,
    },
    { href: "/design/shell/team", label: t("team"), icon: <Users /> },
    { href: "/design/shell/more", label: t("more"), icon: <Menu /> },
  ];
  // The demo's accountant's tabs, as the app gives someone off the staff:
  // Home, the clock's tab for the books and chat's for the documents
  // (`moduleNav`'s `outsideStaff`; plan §11.8), which opens the office's
  // documents in the chat demo.
  const accountantNav: NavItem[] = [
    {
      href: "/design/shell/today/businesses",
      label: t("home"),
      icon: <House />,
      exact: true,
    },
    {
      href: "/design/shell/clock/pay",
      label: tModules("time_clock.outsideNav"),
      icon: <Clock />,
    },
    {
      href: "/design/chat/documents",
      label: tModules("chat.outsideNav"),
      icon: <FileText />,
    },
  ];
  // Home counts, by the app's own rule, the lines in Shiran's inbox that need
  // her to act: hours to confirm, a swap to approve and a shift she could take.
  const toAct = demoUnread.filter((row) => needsAction(row.kind)).length;

  // The side menu as an owner of the demo business has it, every screen
  // leading to its twin here.
  const drawer = drawerMenu({
    viewer: { role: "owner", perms: [] },
    enabled: [
      "scheduling",
      "time_clock",
      "lists",
      "chat",
      "notifications",
      "insights",
      "employee_files",
      "calendar",
    ],
    viewing: false,
    departments: true,
    wording: baseWording,
  }).map((section) => ({
    ...section,
    items: section.items.map((item) => ({
      ...item,
      // Chat's twins live beside the shell, at /design/chat.
      href: item.href.startsWith("/chat")
        ? `/design${item.href}`
        : `/design/shell${item.href}`,
    })),
  }));

  return (
    <DemoShell
      drawer={drawer}
      businessName={business.name}
      shopName={
        demoBusinesses.find((b) => b.id === "shop")?.name ?? business.name
      }
      user={{ ...user, href: "/design/shell/me" }}
      nav={nav}
      homeCount={toAct}
      // The switcher's twins (payroll P3b) name the business as a menu, and
      // are the demo's accountant's own: her name, her role and her tabs.
      businesses={demoSwitcher()}
      accountant={{
        user: {
          name: demoAccountantName,
          role: tRoles("accountant"),
          photo: null,
          href: "/design/shell/me/businesses",
        },
        nav: accountantNav,
      }}
    >
      {/* Shiran is the one signed in, in the demo business: a press on a
          page from the release before, as e2e/release.ts sends one, loads
          it again, and the page loaded says so once, as the app's frame
          does. */}
      <ReleaseNote userId="shiran" businessId="demo">
        {children}
      </ReleaseNote>
    </DemoShell>
  );
}
