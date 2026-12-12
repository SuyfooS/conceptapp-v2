import { ISRAEL_TIME_ZONE } from "@domain/shabbat";
import type {
  DepartmentList,
  DepartmentOrder,
  DepartmentScreenData,
  DepartmentShift,
} from "../../../(app)/departments/department-view";
import { byId, teamMembers } from "../data";
import { demoDepartments, demoListsNow } from "../lists/data";

// The department screen on the design demo (the departments plan's D2c): the
// restaurant's four departments on the lists demo's morning, 08:12. Mock
// rows, standing in for what the schedule, the clock, the lists and the
// chat would read. Two ways to see it: a manager's, with the punches, and a
// worker's in the department, with the shifts alone (`?as=worker`).

/** A demo person's name: the staff's, or the team's (Shiran runs it). */
const personName = (userId: string) =>
  byId[userId]?.name ??
  teamMembers.find((m) => m.userId === userId)?.name ??
  null;

const iso = (time: string) =>
  new Date(`2026-11-03T${time}:00.000+02:00`).toISOString();

function shift(
  id: string,
  userId: string,
  start: string,
  end: string,
  inAt: string | null = null,
  outAt: string | null = null,
): DepartmentShift {
  return {
    id,
    userId,
    name: personName(userId),
    photo: teamMembers.find((m) => m.userId === userId)?.photo ?? null,
    start: iso(start),
    end: iso(end),
    inAt: inAt ? iso(inAt) : null,
    outAt: outAt ? iso(outAt) : null,
  };
}

const nameOf = (key: string) =>
  demoDepartments.find((d) => d.key === key)?.name ?? null;

/** The lists demo's screen of one department's lists. */
const listsOf = (key: string) =>
  `/design/shell/lists?department=${demoDepartments.find((d) => d.key === key)?.id ?? ""}`;

type OrderOptions = {
  confirmsReceipt?: boolean;
  differs?: number;
  /** The order's screen when the lists demo has it; its lists else. */
  href?: string;
};

function order(
  id: string,
  name: string,
  from: { key: string; way: DepartmentOrder["way"]; other: string },
  state: DepartmentOrder["state"],
  time: string,
  { confirmsReceipt = false, differs = 0, href }: OrderOptions = {},
): DepartmentOrder {
  return {
    id,
    href: href ?? listsOf(from.key),
    name,
    way: from.way,
    other: nameOf(from.other),
    state,
    confirmsReceipt,
    differs,
    at: iso(time),
  };
}

function list(
  key: string,
  id: string,
  name: string,
  done: number,
  total: number,
  due: string | null,
  finished: { time: string; by: string } | null = null,
  demo = false,
): DepartmentList {
  return {
    id,
    href: demo ? `/design/shell/lists/${id}` : listsOf(key),
    name,
    status: finished ? "finished" : "open",
    done,
    total,
    dueAt: due ? iso(due) : null,
    finishedAt: finished ? iso(finished.time) : null,
    finishedBy: finished ? personName(finished.by) : null,
  };
}

const chat = (
  key: string,
  preview: string,
  time: string,
  unread: number,
): DepartmentScreenData["chat"] => ({
  href: `/design/chat/${key}`,
  name: nameOf(key) ?? "",
  preview,
  time: { label: time, at: iso(time) },
  unread,
});

// The bar's order to the storeroom, as the lists demo has it once the
// storeroom gave it: the bar is to confirm what came, the storeroom waits.
const barOrder = "/design/shell/lists/list-bar-order";

type Rows = Pick<DepartmentScreenData, "shifts" | "orders" | "lists" | "chat">;

const departments: Record<string, Rows> = {
  kitchen: {
    shifts: [
      shift("k1", "itay", "07:00", "15:00", "06:56"),
      shift("k2", "omer", "08:00", "16:00"),
      shift("k3", "noa", "16:00", "23:00"),
    ],
    orders: [
      order(
        "order-veg",
        "ירקות מהמחסן",
        { key: "kitchen", way: "out", other: "storeroom" },
        "received",
        "07:10",
        { confirmsReceipt: true, differs: 2 },
      ),
      order(
        "order-kitchen-dry",
        "הזמנה מהמטבח למחסן",
        { key: "kitchen", way: "out", other: "storeroom" },
        "asked",
        "08:00",
      ),
      order(
        "order-bar-preps",
        "הכנות לבר",
        { key: "kitchen", way: "in", other: "bar" },
        "asked",
        "07:45",
      ),
    ],
    lists: [
      list(
        "kitchen",
        "list-kitchen-opening",
        "פתיחת מטבח",
        3,
        5,
        "09:00",
        null,
        true,
      ),
      list("kitchen", "list-kitchen-fridges", "בדיקת מקררים", 2, 4, "08:00"),
    ],
    chat: chat("kitchen", "איתי: המקרר השני חזר ל-3 מעלות", "07:58", 2),
  },
  floor: {
    shifts: [
      shift("f1", "shiran", "08:00", "16:00", "07:51"),
      shift("f2", "maya", "08:00", "16:00", "08:03"),
      shift("f3", "dana", "06:30", "08:00", "06:28", "08:01"),
      shift("f4", "shira", "11:00", "14:00"),
      shift("f5", "noa", "16:00", "23:00"),
      shift("f6", "ron", "17:00", "23:00"),
      shift("f7", "shira", "18:00", "22:00"),
    ],
    orders: [],
    lists: [
      list(
        "floor",
        "list-floor-opening",
        "פתיחת אולם",
        5,
        9,
        "10:30",
        null,
        true,
      ),
      list(
        "floor",
        "list-cash-check",
        "בדיקת קופה לפני המשמרת",
        2,
        2,
        null,
        { time: "07:58", by: "shiran" },
        true,
      ),
    ],
    chat: chat("floor", "מאיה: שולחן 12 הזמין ל-13:00", "08:09", 5),
  },
  bar: {
    shifts: [
      shift("b1", "yoav", "16:00", "23:30"),
      shift("b2", "shiran", "17:00", "23:30"),
    ],
    orders: [
      order(
        "list-bar-order",
        "הזמנה מהבר למחסן",
        { key: "bar", way: "out", other: "storeroom" },
        "given",
        "07:55",
        { confirmsReceipt: true, href: `${barOrder}?state=receive` },
      ),
      order(
        "order-ice",
        "קרח מהמחסן",
        { key: "bar", way: "out", other: "storeroom" },
        "given",
        "07:30",
      ),
      order(
        "order-bar-preps",
        "הכנות לבר",
        { key: "bar", way: "out", other: "kitchen" },
        "asked",
        "07:45",
      ),
    ],
    lists: [list("bar", "list-bar-closing", "סגירת בר", 0, 6, "23:45")],
    chat: chat("bar", "יואב: הלימונים בדרך", "08:06", 0),
  },
  storeroom: {
    shifts: [shift("s1", "yoav", "07:00", "12:00", "06:58")],
    orders: [
      order(
        "order-kitchen-dry",
        "הזמנה מהמטבח למחסן",
        { key: "storeroom", way: "in", other: "kitchen" },
        "asked",
        "08:00",
      ),
      order(
        "list-bar-order",
        "הזמנה מהבר למחסן",
        { key: "storeroom", way: "in", other: "bar" },
        "given",
        "07:55",
        { confirmsReceipt: true, href: `${barOrder}?state=waiting` },
      ),
      order(
        "order-ice",
        "קרח מהמחסן",
        { key: "storeroom", way: "in", other: "bar" },
        "given",
        "07:30",
      ),
      order(
        "order-veg",
        "ירקות מהמחסן",
        { key: "storeroom", way: "in", other: "kitchen" },
        "received",
        "07:10",
        { confirmsReceipt: true, differs: 2 },
      ),
    ],
    lists: [
      list("storeroom", "list-storeroom-delivery", "קבלת סחורה", 2, 7, "10:00"),
    ],
    chat: null,
  },
};

/** Who reads the screen: a manager sees the punches, a worker the shifts. */
export type DemoDepartmentView = "manager" | "worker";

function screenOf(
  department: (typeof demoDepartments)[number],
  view: DemoDepartmentView,
): DepartmentScreenData | null {
  const rows = departments[department.key];
  if (!rows) return null;
  return {
    now: demoListsNow,
    timeZone: ISRAEL_TIME_ZONE,
    department: {
      key: department.key,
      name: department.name,
      href: `/design/shell/departments/${department.key}`,
    },
    seesPunches: view === "manager",
    listsHref: listsOf(department.key),
    scheduleHref: "/design/shell/schedule",
    orderHref: "/design/shell/lists/send",
    ...rows,
  };
}

/** The departments in the demo's order, as a manager reads them. */
export const demoDepartmentScreens: DepartmentScreenData[] =
  demoDepartments.flatMap((d) => screenOf(d, "manager") ?? []);

export function demoDepartmentScreen(key: string, view: DemoDepartmentView) {
  const department = demoDepartments.find((d) => d.key === key);
  return department ? screenOf(department, view) : null;
}
