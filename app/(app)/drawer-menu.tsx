import type { ModuleKey } from "@domain/modules";
import type { NavDrawerSection } from "@ui/nav-drawer";
import {
  ArrowLeftRight,
  Bell,
  BellRing,
  CalendarCheck,
  CalendarClock,
  CalendarCog,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FileText,
  FolderLock,
  History,
  KeyRound,
  LayoutTemplate,
  Megaphone,
  Network,
  QrCode,
  ScrollText,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  type DrawerInput,
  type DrawerLinkKey,
  type DrawerSectionKey,
  drawerSections,
} from "./drawer";
import { type AppWording, translator } from "./wording";

const ICONS: Record<DrawerLinkKey, ReactNode> = {
  shifts: <CalendarDays />,
  availability: <CalendarCheck />,
  build: <CalendarCog />,
  teamAvailability: <UsersRound />,
  swaps: <ArrowLeftRight />,
  clockHistory: <History />,
  teamHours: <Users />,
  clockCode: <QrCode />,
  pay: <Wallet />,
  listsToday: <ClipboardList />,
  listsSend: <Send />,
  listsTemplates: <LayoutTemplate />,
  announcements: <Megaphone />,
  documents: <FileText />,
  insights: <ChartColumn />,
  departments: <Network />,
  team: <Users />,
  manage: <SlidersHorizontal />,
  roles: <ShieldCheck />,
  access: <KeyRound />,
  activity: <ScrollText />,
  calendar: <CalendarClock />,
  file: <FolderLock />,
  notifications: <Bell />,
  notificationSettings: <BellRing />,
};

/** The section named by its module, in the business's words. */
const MODULE_OF: Partial<Record<DrawerSectionKey, ModuleKey>> = {
  scheduling: "scheduling",
  clock: "time_clock",
  lists: "lists",
  chat: "chat",
};

/**
 * The side menu's sections below the tabs, drawn with their words and
 * icons: an area's own screens under its name as the tab says it (the
 * business's words), then management and the person's own.
 */
export function drawerMenu(
  input: Omit<DrawerInput, "departments"> & {
    wording: AppWording;
    departments?: boolean;
  },
): NavDrawerSection[] {
  const t = translator(input.wording, "app.drawer");
  const tm = translator(input.wording, "modules");
  return drawerSections({
    ...input,
    departments: input.departments ?? false,
  }).map((section) => {
    const module = MODULE_OF[section.key];
    return {
      title: module
        ? tm(`${module}.name`)
        : t(`sections.${section.key as "manage" | "personal"}`),
      items: section.links.map((link) => ({
        href: link.href,
        label: t(`links.${link.key}`),
        icon: ICONS[link.key],
      })),
    };
  });
}
