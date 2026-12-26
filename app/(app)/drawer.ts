import { manageReach } from "@domain/manage-access";
import {
  canOpenModule,
  holdsPermission,
  homeWidgetShown,
  isStaff,
  type ModuleKey,
  permissionInUse,
  type Viewer,
} from "@domain/modules";
import { canGrantPay, canSeePay } from "@domain/payroll-access";
import { changesPermissions } from "@domain/role-access";
import { buildsSchedule } from "@domain/schedule";
import { canSeeTeam } from "@domain/team";
import { editsClock } from "@domain/time-clock";
import { manifestFor, manifests } from "@modules/registry";

/**
 * The side menu's screens (launch polish, Orel, 14 December 2026): every
 * screen the person opens, beyond the tabs, so a phone reaches them without
 * knowing which card or picture leads there. Each one asks what its own page
 * asks before it opens (the page's access read), so the menu never offers a
 * screen that answers not found. The tabs themselves come first, drawn from
 * the frame's own items; these are the rest, by area.
 */
export type DrawerLinkKey =
  | "shifts"
  | "availability"
  | "build"
  | "teamAvailability"
  | "swaps"
  | "clockHistory"
  | "teamHours"
  | "clockCode"
  | "pay"
  | "listsToday"
  | "listsSend"
  | "listsTemplates"
  | "announcements"
  | "documents"
  | "insights"
  | "departments"
  | "team"
  | "manage"
  | "roles"
  | "access"
  | "activity"
  | "calendar"
  | "file"
  | "notifications"
  | "notificationSettings";

export type DrawerSectionKey =
  | "scheduling"
  | "clock"
  | "lists"
  | "chat"
  | "manage"
  | "personal";

export type DrawerLink = { key: DrawerLinkKey; href: string };

export type DrawerSection = { key: DrawerSectionKey; links: DrawerLink[] };

export const DRAWER_PATHS: Record<DrawerLinkKey, string> = {
  shifts: "/schedule/shifts",
  availability: "/schedule/availability",
  build: "/schedule/build",
  teamAvailability: "/schedule/availability/team",
  swaps: "/schedule/swaps",
  clockHistory: "/clock/history",
  teamHours: "/clock/team",
  clockCode: "/clock/code",
  pay: "/clock/pay",
  listsToday: "/lists/today",
  listsSend: "/lists/send",
  listsTemplates: "/lists/templates",
  announcements: "/chat/announcements",
  documents: "/chat/documents",
  insights: "/insights",
  departments: "/departments",
  team: "/team",
  manage: "/manage",
  roles: "/manage/roles",
  access: "/manage/access",
  activity: "/manage/activity",
  calendar: "/calendar",
  file: "/me/file",
  notifications: "/notifications",
  notificationSettings: "/notifications/settings",
};

export type DrawerInput = {
  viewer: Viewer;
  enabled: readonly ModuleKey[];
  /** Viewing as someone (the team): screens of one's own are theirs, not the role's. */
  viewing: boolean;
  /** The department screen is built and on for the business. */
  departments: boolean;
};

/**
 * The menu's sections for this person, in order, each with the screens they
 * open. A section with nothing left is dropped; a tab's own screen is never
 * repeated here.
 */
export function drawerSections({
  viewer,
  enabled,
  viewing,
  departments,
}: DrawerInput): DrawerSection[] {
  const staff = isStaff(viewer.role);
  const opens = (key: ModuleKey) =>
    staff && canOpenModule(manifestFor(key), enabled, viewer);
  const on = (key: ModuleKey) => enabled.includes(key);
  const link = (key: DrawerLinkKey): DrawerLink => ({
    key,
    href: DRAWER_PATHS[key],
  });
  const when = (yes: boolean, key: DrawerLinkKey) => (yes ? [link(key)] : []);

  const scheduling = opens("scheduling");
  const builds = scheduling && buildsSchedule(viewer);
  const clock = opens("time_clock");
  const lists = opens("lists");
  const chat = opens("chat");
  const reach = manageReach(viewer);

  const sections: DrawerSection[] = [
    {
      key: "scheduling",
      links: [
        ...when(scheduling, "shifts"),
        ...when(scheduling && !viewing, "availability"),
        ...when(builds, "build"),
        ...when(builds, "teamAvailability"),
        ...when(builds, "swaps"),
      ],
    },
    {
      key: "clock",
      links: [
        ...when(clock && !viewing, "clockHistory"),
        ...when(clock && editsClock(viewer), "teamHours"),
        ...when(clock && editsClock(viewer), "clockCode"),
        // Pay opens by its key alone, an accountant's too; for them it is
        // already their tab.
        ...when(staff && on("time_clock") && canSeePay(viewer), "pay"),
      ],
    },
    {
      key: "lists",
      links: [
        ...when(lists && holdsPermission(viewer, "lists.manage"), "listsToday"),
        ...when(lists && holdsPermission(viewer, "lists.send"), "listsSend"),
        ...when(
          lists && holdsPermission(viewer, "lists.manage"),
          "listsTemplates",
        ),
      ],
    },
    {
      key: "chat",
      links: [
        ...when(chat && !viewing, "announcements"),
        // The office's documents are an accountant's tab already.
        ...when(chat, "documents"),
      ],
    },
    {
      key: "manage",
      links: [
        ...when(
          staff &&
            on("insights") &&
            holdsPermission(viewer, "insights.view") &&
            homeWidgetShown(manifestFor("insights"), enabled, viewer),
          "insights",
        ),
        ...when(staff && departments && on("lists"), "departments"),
        ...when(
          canSeeTeam(viewer) ||
            (on("employee_files") && holdsPermission(viewer, "people.files")),
          "team",
        ),
        ...when(reach !== null, "manage"),
        ...when(changesPermissions(viewer.role), "roles"),
        ...when(
          canGrantPay(viewer.role) &&
            permissionInUse(manifests, enabled, "clock.payroll"),
          "access",
        ),
        ...when(reach !== null, "activity"),
      ],
    },
    {
      key: "personal",
      links: [
        // The business's events and the person's own, for all who see it.
        ...when(opens("calendar"), "calendar"),
        ...when(opens("employee_files") && !viewing, "file"),
        ...when(on("notifications") && !viewing, "notifications"),
        ...when(on("notifications") && !viewing, "notificationSettings"),
      ],
    },
  ];
  return sections.filter((section) => section.links.length > 0);
}
