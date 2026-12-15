import { getDayLists, getDayPlacements } from "@db/department-day";
import { getDepartments } from "@db/departments";
import { getColleagues } from "@db/team";
import { getTimeEntries } from "@db/time-clock";
import { addDays, dateIn, instantIn } from "@domain/availability";
import type { Department } from "@domain/departments";
import { manageReach } from "@domain/manage-access";
import { holdsPermission, isStaff, type Viewer } from "@domain/modules";
import { timeIn } from "@domain/shabbat";
import { editsClock } from "@domain/time-clock";
import { cache } from "react";
import { currentChatRows } from "../chat/chat";
import { currentMember } from "../member";
import { currentModules } from "../modules";
import type {
  DepartmentChat,
  DepartmentList,
  DepartmentOrder,
  DepartmentScreenData,
  DepartmentShift,
} from "./department-view";
import { placementsOfDay, punchesFor } from "./punch-for";

/** Where the department screens are. */
export const departmentPaths = {
  board: "/departments",
  department: (key: string) => `/departments/${encodeURIComponent(key)}`,
};

/**
 * Who reads the department screens (the departments plan's D2): the
 * business's staff while lists or taking orders are on, which give it
 * departments. Whoever reaches the management page (owners, managers by
 * default) reads every department and the board; anyone else the departments
 * they are in. The database decides each row again (RLS).
 */
export const departmentsAccess = cache(async () => {
  const [member, enabled] = await Promise.all([
    currentMember(),
    currentModules(),
  ]);
  const membership = member?.membership;
  if (!member || !membership || !isStaff(membership.role)) return null;
  if (!enabled.includes("lists") && !enabled.includes("order_taking")) {
    return null;
  }
  const viewer: Viewer = { role: membership.role, perms: membership.perms };
  const departments = await getDepartments(membership.business.id);
  if (departments === "notYet") return null;
  const live = departments.filter((d) => d.archivedAt === null);
  const seesAll = manageReach(viewer) !== null;
  const mine = live.filter((d) => d.members.includes(member.userId));
  const shown = seesAll ? live : mine;
  if (shown.length === 0) return null;
  return {
    userId: member.userId,
    businessId: membership.business.id,
    timeZone: membership.business.place.timeZone,
    viewer,
    enabled,
    seesAll,
    viewing: Boolean(member.viewing),
    departments: shown,
    all: departments,
    mine,
  };
});

type Access = NonNullable<Awaited<ReturnType<typeof departmentsAccess>>>;

/**
 * The board: every department this person reads, today. Someone in one
 * department only, who doesn't see them all, goes straight to it (`only`).
 */
export async function currentDepartmentBoard(): Promise<
  { only: string } | { screens: DepartmentScreenData[] } | null
> {
  const access = await departmentsAccess();
  if (!access) return null;
  const [first] = access.departments;
  if (!access.seesAll && access.departments.length === 1 && first) {
    return { only: departmentPaths.department(first.key) };
  }
  return { screens: await screensFor(access, access.departments) };
}

/** One department's screen, today; null when it isn't theirs to read. */
export async function currentDepartmentScreen(
  key: string,
): Promise<DepartmentScreenData | null> {
  const access = await departmentsAccess();
  const department = access?.departments.find((d) => d.key === key);
  if (!access || !department) return null;
  const [screen] = await screensFor(access, [department]);
  return screen ?? null;
}

/** The screens of these departments, from one read of the day each. */
async function screensFor(
  access: Access,
  departments: readonly Department[],
): Promise<DepartmentScreenData[]> {
  const now = new Date();
  const { businessId, timeZone, viewer } = access;
  const today = dateIn(now, timeZone);
  const from = instantIn(today, "00:00", timeZone);
  const to = instantIn(addDays(today, 1), "00:00", timeZone);
  const clock = access.enabled.includes("time_clock");
  const seesPunches = clock && editsClock(viewer);
  const lists = access.enabled.includes("lists");
  // Never chat while viewing the business as a role: the team doesn't
  // read chats (the database answers none either).
  const chatOn = access.enabled.includes("chat") && !access.viewing;
  // A clock-in up to two hours before a shift counts, and yesterday's late
  // shift runs into today: read from the evening before.
  const since = new Date(from.getTime() - 24 * 3_600_000);
  const [stored, dayLists, people, entries, chats] = await Promise.all([
    access.enabled.includes("scheduling")
      ? getDayPlacements(businessId, [addDays(today, -1), today])
      : [],
    lists ? getDayLists(businessId, today, from, to) : [],
    getColleagues(businessId),
    seesPunches ? getTimeEntries(businessId, since, to) : [],
    chatOn
      ? currentChatRows(businessId).catch(() => "notYet" as const)
      : ("notYet" as const),
  ]);
  const person = new Map(people.map((p) => [p.userId, p]));
  const departmentName = new Map(access.all.map((d) => [d.id, d.name]));
  const time = (at: string) => timeIn(new Date(at), timeZone);
  const canSend = holdsPermission(viewer, "lists.send");
  const placements = placementsOfDay(stored, timeZone, from, to);
  const punches = punchesFor(entries, placements);

  return departments.map((department) => {
    const shifts: DepartmentShift[] = placements
      .filter((p) => p.departmentId === department.id)
      .map((p) => {
        const punch = punches.get(p.id);
        const who = person.get(p.userId);
        return {
          id: p.id,
          userId: p.userId,
          name: who?.name ?? null,
          photo: who?.photo ?? null,
          start: p.start,
          end: p.end,
          inAt: punch?.clockIn ?? null,
          outAt: punch?.clockOut ?? null,
        };
      });

    const orders: DepartmentOrder[] = dayLists
      .filter(
        (l) =>
          l.from !== null &&
          l.to !== null &&
          l.status !== "missed" &&
          (l.from === department.id || l.to === department.id),
      )
      .map((l) => {
        const way = l.from === department.id ? "out" : "in";
        const other = way === "out" ? l.to : l.from;
        return {
          id: l.id,
          href: `/lists/${l.id}`,
          name: l.name,
          way,
          other: other ? (departmentName.get(other) ?? null) : null,
          state:
            l.receivedAt !== null
              ? "received"
              : l.status === "finished"
                ? "given"
                : "asked",
          confirmsReceipt: l.confirmsReceipt,
          differs: l.differs,
          at: l.createdAt,
        };
      });

    const ownLists: DepartmentList[] = dayLists
      .filter(
        (l) =>
          l.from === null &&
          l.to === department.id &&
          (l.status === "open" || l.status === "finished"),
      )
      .map((l) => ({
        id: l.id,
        href: `/lists/${l.id}`,
        name: l.name,
        status: l.status === "finished" ? "finished" : "open",
        done: l.done,
        total: l.total,
        dueAt: l.dueAt,
        finishedAt: l.finishedAt,
        finishedBy: l.finishedBy
          ? (person.get(l.finishedBy)?.name ?? null)
          : null,
      }));

    let chat: DepartmentChat | null | "off" = "off";
    if (chatOn && chats !== "notYet") {
      const row = chats.find(
        (c) => c.kind === "department" && c.department === department.id,
      );
      chat = row
        ? {
            href: `/chat/${row.conversation}`,
            name: department.name,
            preview: row.lastPreview,
            time: row.lastAt
              ? { label: time(row.lastAt), at: row.lastAt }
              : null,
            unread: row.unread,
          }
        : null;
    }

    return {
      now: now.toISOString(),
      timeZone,
      department: {
        key: department.key,
        name: department.name,
        href: departmentPaths.department(department.key),
      },
      seesPunches,
      shifts,
      orders,
      lists: ownLists,
      listsHref: `/lists?department=${department.id}`,
      scheduleHref: "/schedule",
      orderHref:
        lists && canSend && department.members.includes(access.userId)
          ? "/lists/send"
          : null,
      chat,
    };
  });
}
