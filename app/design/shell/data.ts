// Mock data for the layout demo. Fictional restaurant and people.
// It stands in for database rows (names, roles, shift names a business
// sets itself), so its Hebrew stays here rather than in messages/; the
// Hebrew-literal check in tooling/ allows this one file.

import type {
  ActivityEntry,
  ActivityLookups,
  ActivityRow,
} from "@domain/activity";
import { askFixOf, type ClockEditor, hoursFixers } from "@domain/ask-fix";
import type { AvailabilityAnswer } from "@domain/availability";
import { accountHint } from "@domain/bank-account";
import type { BusinessDetails } from "@domain/business-details";
import type { Department } from "@domain/departments";
import {
  type BankReview,
  FILE_GROUPS,
  type FileGroup,
  type FileStatus,
  maskedHint,
} from "@domain/employee-file";
import type { FileReview } from "@domain/file-holders";
import { helpers, helpOf } from "@domain/help";
import type { ModuleRow } from "@domain/modules";
import type { AddressForm, CoverPreset } from "@domain/profile";
import type { Position, ShiftPattern } from "@domain/staffing";
import type { FileSpace } from "@domain/storage-use";
import type { GivableNamedRole, TeamInvite, TeamMember } from "@domain/team";
import type { ClockAskFix } from "../../(app)/clock/clock-types";
import type { HelpData } from "../../(app)/me/help-sheet";
import type {
  FileHistory,
  HolderFileData,
} from "../../(app)/team/[person]/file/holder-file-types";
import { portraits } from "../portraits";

/** What the holder twin's "הצגה" shows: the test range's ID and an account that checks valid. */
export const DEMO_HOLDER_NUMBERS = { id: "000000018", bankAccount: "100001" };

export const business = { name: "מסעדת הדגמה" };
/**
 * The name the demo business keeps for Shiran over her own, for
 * /design/shell/me?name=kept.
 */
export const shiranTeamName = "שירן א.";
/** A business the demo's accountant was taken off the team of. */
export const leftBusiness = { name: "בית הקפה של נועה" };
export const user = {
  name: "שירן",
  role: "מנהלת משמרת",
  photo: portraits.shiran,
};

/** Some of the demo's people have a photo; the rest show their initials. */
const photos: Record<string, string> = {
  shiran: portraits.shiran,
  yoav: portraits.yoav,
  maya: portraits.maya,
};

/** How each demo person chose to be addressed; the rest haven't yet. */
const forms: Record<string, AddressForm> = {
  shiran: "f",
  noa: "f",
  yoav: "m",
  maya: "f",
  itay: "m",
  omer: "x",
};

export type Staff = { id: string; name: string; role: string };

export const staff: Staff[] = [
  { id: "noa", name: "נועה כהן", role: "מלצרית" },
  { id: "yoav", name: "יואב לוי", role: "ברמן" },
  { id: "maya", name: "מאיה פרץ", role: "מלצרית" },
  { id: "itay", name: "איתי מזרחי", role: "טבח" },
  { id: "shira", name: "שירה ביטון", role: "מארחת" },
  { id: "omer", name: "עומר אזולאי", role: "טבח" },
  { id: "dana", name: "דנה אברהם", role: "מלצרית" },
  { id: "ron", name: "רון שפירא", role: "ברמן" },
];

export const byId = Object.fromEntries(staff.map((s) => [s.id, s])) as Record<
  string,
  Staff
>;

export const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("");

export const firstName = (name: string) => name.split(" ")[0] ?? name;

export type ShiftType = {
  key: "m" | "e";
  name: string;
  time: string;
  hours: number;
  needed: number;
};

const weekday: ShiftType[] = [
  { key: "m", name: "בוקר", time: "09:00–16:00", hours: 7, needed: 3 },
  { key: "e", name: "ערב", time: "16:00–23:30", hours: 7.5, needed: 4 },
];

export type DayKey = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

/** Day names come from messages (`days.<key>.short` / `.long`). */
export type Day = {
  key: DayKey;
  date: string;
  shifts: ShiftType[];
};

// Week of 18–24 October 2026. Friday closes early, Saturday opens after Shabbat.
export const days: Day[] = [
  { key: "sun", date: "18", shifts: weekday },
  { key: "mon", date: "19", shifts: weekday },
  { key: "tue", date: "20", shifts: weekday },
  { key: "wed", date: "21", shifts: weekday },
  { key: "thu", date: "22", shifts: weekday },
  {
    key: "fri",
    date: "23",
    shifts: [
      { key: "m", name: "בוקר", time: "08:00–14:30", hours: 6.5, needed: 5 },
    ],
  },
  {
    key: "sat",
    date: "24",
    shifts: [
      { key: "e", name: "מוצ״ש", time: "19:30–00:00", hours: 4.5, needed: 4 },
    ],
  },
];

export const assignments: Record<
  string,
  Partial<Record<"m" | "e", string[]>>
> = {
  sun: { m: ["noa", "itay", "shira"], e: ["maya", "yoav", "omer", "dana"] },
  mon: { m: ["dana", "itay"], e: ["noa", "ron", "omer", "shira"] },
  tue: { m: ["maya", "itay", "shira"], e: ["noa", "yoav", "omer", "dana"] },
  wed: { m: ["noa", "omer"], e: ["maya", "ron", "itay", "shira"] },
  thu: {
    m: ["dana", "itay", "shira"],
    e: ["noa", "maya", "yoav", "omer", "ron"],
  },
  fri: { m: ["noa", "maya", "itay", "yoav", "shira"] },
  sat: { e: ["dana", "ron", "omer", "shira"] },
};

export const missingAvailability = ["ron", "dana"];

export function assigned(day: Day, shift: ShiftType): string[] {
  return assignments[day.key]?.[shift.key] ?? [];
}

export function openSlots(day: Day): number {
  return day.shifts.reduce(
    (n, s) => n + Math.max(0, s.needed - assigned(day, s).length),
    0,
  );
}

/** The shift a person works on a day, if any. */
export function shiftFor(personId: string, day: Day): ShiftType | undefined {
  return day.shifts.find((s) => assigned(day, s).includes(personId));
}

export function weeklyHours(personId: string): number {
  return days.reduce((h, d) => h + (shiftFor(personId, d)?.hours ?? 0), 0);
}

export const totalOpenSlots = days.reduce((n, d) => n + openSlots(d), 0);

// The Team screen: members and invites as the database returns them.
export const teamToday = new Date("2026-10-23T09:00:00+03:00");

/**
 * The role the demo restaurant named itself (the roles plan's R11), as the
 * team's screens give it: "אחראי משמרת", built on workers, building the
 * schedule without publishing it, running the lists and seeing the team
 * (the roles twin's `demoShiftLead`). Yoav and Itay hold it, and Dana is
 * invited to it.
 */
export const demoNamedRole: GivableNamedRole = {
  id: "shift-lead",
  name: "אחראי משמרת",
  nameEn: null,
  base: "worker",
  holds: ["lists.manage", "lists.send", "schedule.edit", "team.view"],
};

const demoNamedRoleNames = {
  id: demoNamedRole.id,
  name: demoNamedRole.name,
  nameEn: demoNamedRole.nameEn,
  base: demoNamedRole.base,
};

/** Who holds the demo's named role. */
const inNamedRole = (id: string) =>
  id === "yoav" || id === "itay" ? demoNamedRoleNames : null;

export const teamMembers: TeamMember[] = [
  {
    userId: "shiran",
    name: "שירן אלון",
    phone: "+972501234567",
    role: "manager",
    photo: photos.shiran ?? null,
    addressForm: forms.shiran ?? null,
  },
  {
    userId: "uri",
    name: "אורי בן דוד",
    phone: "+972521234567",
    role: "owner",
    photo: null,
    addressForm: null,
  },
  ...staff.slice(0, 6).map((s, i) => ({
    userId: s.id,
    name: s.name,
    phone: `+97254123456${i}`,
    role: "worker" as const,
    namedRole: inNamedRole(s.id),
    photo: photos[s.id] ?? null,
    addressForm: forms[s.id] ?? null,
  })),
];

/**
 * What a few of the demo's people wrote about themselves and the covers they
 * picked, for their profiles (/design/shell/me, /design/shell/team/[person]).
 */
export const teamProfiles: Record<
  string,
  {
    bio: string | null;
    cover: CoverPreset;
    since: string;
    /** A minor's 18th birthday, as a manager sees it (payroll P5). */
    youthUntil?: string;
  }
> = {
  shiran: {
    bio: "אחראית משמרת בערב. אם משהו לא ברור בסידור, אפשר לשאול אותי.",
    cover: "dots",
    since: "2026-03-02T08:00:00.000Z",
  },
  noa: {
    bio: "בבוקר בקופה, בערב בבר. אפשר לשאול אותי על כל עוגה בוויטרינה.",
    cover: "waves",
    since: "2026-04-12T08:00:00.000Z",
  },
  yoav: {
    bio: "ערבי חמישי ושישי בבר. את קוקטייל הבית המצאתי בעצמי.",
    cover: "arcs",
    since: "2026-10-04T08:00:00.000Z",
  },
  // A minor: her manager sees until when, and nothing else of her details.
  maya: {
    bio: null,
    cover: "glow",
    since: "2026-03-01T08:00:00.000Z",
    youthUntil: "2027-04-15",
  },
};

/**
 * Their shifts still to start in the demo, in the published schedule and in
 * the draft: what their page says comes off them, and then that it did
 * (/design/shell/team/[person]). Noa has the most; anyone not named has one.
 */
export const teamShiftsAhead: Record<
  string,
  { shifts: number; drafts: number }
> = {
  noa: { shifts: 3, drafts: 2 },
  yoav: { shifts: 2, drafts: 0 },
  maya: { shifts: 0, drafts: 0 },
};

/** Someone's shifts still to start in the demo (`teamShiftsAhead`). */
export const shiftsAheadOf = (person: string) =>
  teamShiftsAhead[person] ?? { shifts: 1, drafts: 0 };

/**
 * The swap requests their removal settles in the demo, said on the card once
 * they are off the team: Noa asked to give one of her shifts away, which is
 * cancelled, and took a colleague's, still waiting for approval, which is
 * open to others again. Anyone not named has none.
 */
export const teamSwapsLeft: Record<
  string,
  { swaps: number; reopened: number }
> = {
  noa: { swaps: 1, reopened: 1 },
};

/** The swaps someone's removal settles in the demo (`teamSwapsLeft`). */
export const swapsLeftOf = (person: string) =>
  teamSwapsLeft[person] ?? { swaps: 0, reopened: 0 };

/**
 * The demo's invites nobody claimed: Dana's open, Ron's expired, and two the
 * console's wizard saved with no link yet (inviting from a list, part 2),
 * Lior's past its date, which a pending invite never reads as, so both show
 * under "עוד לא קיבלו קישור" on /design/shell/team.
 */
export const teamInvites: TeamInvite[] = [
  {
    id: "dana",
    name: "דנה אברהם",
    phone: "+972531234567",
    role: "worker",
    namedRole: demoNamedRoleNames,
    expiresAt: "2026-11-02T09:00:00+02:00",
  },
  {
    id: "ron",
    name: "רון שפירא",
    phone: "+972581234567",
    role: "worker",
    expiresAt: "2026-10-18T09:00:00+03:00",
  },
  {
    id: "ido",
    name: "עידו ברק",
    phone: "+972551234567",
    role: "manager",
    expiresAt: "2026-11-05T09:00:00+02:00",
    linkPending: true,
  },
  {
    id: "lior",
    name: "ליאור גבאי",
    phone: "+972521234568",
    role: "worker",
    expiresAt: "2026-10-20T09:00:00+03:00",
    linkPending: true,
  },
];

// Answers for the demo week of 1–7 November 2026 (due 28 October, 18:00).
// Shira and Omer have not sent theirs; Yoav sent after the due moment.
export const teamAnswers: AvailabilityAnswer[] = [
  {
    userId: "shiran",
    note: null,
    updatedAt: "2026-10-26T07:40:00.000Z",
    ranges: [
      { day: "2026-11-01", start: "08:00", end: "16:00" },
      { day: "2026-11-02", start: "08:00", end: "16:00" },
      { day: "2026-11-04", start: "08:00", end: "16:00" },
      { day: "2026-11-05", start: "16:00", end: "23:30" },
    ],
  },
  {
    userId: "noa",
    note: "מבחן ביום שלישי בבוקר",
    updatedAt: "2026-10-27T09:12:00.000Z",
    ranges: [
      { day: "2026-11-01", start: "09:00", end: "17:00" },
      { day: "2026-11-03", start: "17:00", end: "23:30" },
      { day: "2026-11-06", start: "08:00", end: "14:00" },
      { day: "2026-11-07", start: "19:30", end: "00:30" },
    ],
  },
  {
    userId: "yoav",
    note: null,
    updatedAt: "2026-10-28T19:05:00.000Z",
    ranges: [
      { day: "2026-11-02", start: "12:00", end: "16:00" },
      { day: "2026-11-02", start: "18:00", end: "23:00" },
      { day: "2026-11-05", start: "18:00", end: "02:00" },
    ],
  },
  {
    userId: "maya",
    note: "בחופשה כל השבוע",
    updatedAt: "2026-10-25T18:30:00.000Z",
    ranges: [],
  },
  {
    userId: "itay",
    note: null,
    updatedAt: "2026-10-28T10:00:00.000Z",
    ranges: [
      { day: "2026-11-01", start: "10:00", end: "18:00" },
      { day: "2026-11-02", start: "10:00", end: "18:00" },
      { day: "2026-11-03", start: "10:00", end: "18:00" },
      { day: "2026-11-04", start: "10:00", end: "18:00" },
      { day: "2026-11-05", start: "10:00", end: "18:00" },
    ],
  },
];

// The restaurant template's positions (supabase/migrations, templates).
export const demoPositions: Position[] = [
  { key: "waiter", name: "מלצר/ית", department: "floor" },
  { key: "bartender", name: "ברמן/ית", department: "bar" },
  { key: "cook", name: "טבח/ית", department: "kitchen" },
  { key: "host", name: "מארח/ת", department: "floor" },
];

// The restaurant template's shift pattern (supabase/migrations, templates),
// for the demo of building the week of 1–7 November 2026.
export const demoShiftPatterns: ShiftPattern[] = [
  {
    key: "morning",
    name: "בוקר",
    days: [0, 1, 2, 3, 4],
    start: "09:00",
    end: "16:00",
    needed: 3,
  },
  {
    key: "evening",
    name: "ערב",
    days: [0, 1, 2, 3, 4],
    start: "16:00",
    end: "23:30",
    needed: 4,
  },
  {
    key: "friday",
    name: "בוקר",
    days: [5],
    start: "08:00",
    end: "14:30",
    needed: 5,
  },
  {
    key: "saturday-night",
    name: "מוצ״ש",
    days: [6],
    start: "19:30",
    end: "00:00",
    needed: 4,
  },
];

// The demo business's own details. No city yet, so the demo shows what asks
// for one.
export const demoBusinessDetails: BusinessDetails = {
  name: business.name,
  accent: "#2563eb",
  address: "רחוב הדגמה 1, תל אביב",
  shabbatCity: null,
};

// A moment in the demo's week, for the Shabbat times it shows.
export const demoNow = new Date("2026-11-04T12:00:00+02:00");

// The demo business's modules, for the management demos. What's left out takes
// the module's defaults.
export const demoModuleRows: ModuleRow[] = [
  {
    key: "scheduling",
    enabled: true,
    settings: { positions: demoPositions, shifts: demoShiftPatterns },
  },
  { key: "time_clock", enabled: true, settings: { unpaidBreaks: true } },
  { key: "reservations", enabled: false, settings: {} },
  { key: "storefront", enabled: false, settings: {} },
  { key: "notifications", enabled: true, settings: {} },
  { key: "lists", enabled: true, settings: {} },
  // Chat, on as the local seed has it: its settings on
  // /design/shell/manage/chat, with how full the spaces are (bigger teams).
  { key: "chat", enabled: true, settings: {} },
  // Taking orders, on as the local seed's restaurant has it (waiter mode
  // P2): its menu on /design/order-taking.
  { key: "order_taking", enabled: true, settings: {} },
  // The hiring file (profile H5b), on the twin only, with what an owner set:
  // Form 101 by an approved system's link, and the names the notice gives.
  {
    key: "employee_files",
    enabled: true,
    settings: {
      form101: "link",
      form101Provider: "משרד השכר",
      form101Link: "https://101.example/demo",
      payrollProvider: "משרד רואי החשבון",
      employerName: "מסעדת הדגמה בע״מ",
      employerPhone: "+97231234567",
      deductionsFile: "912345678",
    },
  },
];

// A shift a manager added by hand on the demo week's Sunday, overlapping both
// of the day's regular shifts, so its people show as busy on them.
export const demoExtraShift = {
  name: "אמצע",
  start: "12:00",
  end: "20:00",
  needed: 2,
  pattern: null,
  assignees: [],
};

// The demo business's activity log, as rows from its audit log and what they
// point at: the demo's week up to its Wednesday, newest first. Two edits to
// the availability time a moment apart read as one change, and one line is
// the app's own.
const demoPerson = (id: string) => ({
  active: true,
  name: byId[id]?.name ?? null,
});

export const demoActivityLookups: ActivityLookups = {
  members: new Map([
    ["shiran", { active: true, name: user.name }],
    ["noa", demoPerson("noa")],
    ["yoav", demoPerson("yoav")],
    ["dana", demoPerson("dana")],
  ]),
  invites: new Map([["invite-dana", { name: "דנה אברהם", role: "worker" }]]),
  shifts: new Map([
    [
      "shift-thu-evening",
      { day: "2026-11-05", name: "ערב", start: "16:00", end: "23:00" },
    ],
  ]),
  swaps: new Map([
    [
      "swap-thu",
      {
        shiftId: "shift-thu-evening",
        shift: { day: "2026-11-05", name: "ערב", start: "16:00", end: "23:00" },
        requestedBy: "noa",
        takenBy: "yoav",
      },
    ],
  ]),
  departments: new Map([
    ["dep-kitchen", "מטבח"],
    ["dep-bar", "בר"],
  ]),
  stations: new Map([
    ["station-entrance", "עמדת הכניסה"],
    ["station-kitchen", "טאבלט המטבח"],
  ]),
};

const demoRow = (
  id: number,
  createdAt: string,
  actorId: string | null,
  action: string,
  details: unknown,
): ActivityRow => ({ id, action, details, createdAt, actorId });

/** The list a run of fixes names, by an id the log folds them by (L6b-1). */
const DEMO_FIXED_LIST = "00000000-0000-4000-8000-00000000f1a1";

export const demoActivityRows: ActivityRow[] = [
  // Noa's days away (known issue 19), as record_absence, change_absence,
  // remove_absence and restore_absence log them: the kind and the days,
  // never the note. Each leads to her hours of the month.
  demoRow(152, "2026-11-04T16:45:00+02:00", "shiran", "clock.absence_restore", {
    absence: "absence-noa-sick",
    person: "noa",
    kind: "sick",
    from: "2026-11-05",
    to: "2026-11-05",
  }),
  demoRow(151, "2026-11-04T16:40:00+02:00", "shiran", "clock.absence_remove", {
    absence: "absence-noa-sick",
    person: "noa",
    kind: "sick",
    from: "2026-11-05",
    to: "2026-11-05",
  }),
  demoRow(150, "2026-11-04T16:35:00+02:00", "shiran", "clock.absence_change", {
    absence: "absence-noa-reserve",
    person: "noa",
    from: { kind: "other", from: "2026-11-26", to: "2026-11-30" },
    to: { kind: "reserve", from: "2026-11-26", to: "2026-12-03" },
    note_changed: false,
  }),
  demoRow(149, "2026-11-04T16:30:00+02:00", "shiran", "clock.absence_add", {
    absence: "absence-noa-vacation",
    person: "noa",
    kind: "vacation",
    from: "2026-11-09",
    to: "2026-11-11",
    noted: true,
  }),
  // The file's settings (H5b), set up by the team as set_module_settings
  // logs them: the business's own values, the phone as people write it and
  // left to right, nothing before as "לא נקבע".
  demoRow(148, "2026-11-04T16:20:00+02:00", "team", "module.settings", {
    module: "employee_files",
    from: { payrollProvider: "", employerPhone: "" },
    to: {
      payrollProvider: "משרד רואי החשבון",
      employerPhone: "+97231234567",
    },
  }),
  // The hiring file (profile H4), as set_employee_details, a refused
  // employee_file and set_emergency_contact log them: which parts changed,
  // why a view was refused, whose contact, never a value or a hint.
  demoRow(147, "2026-11-04T16:10:00+02:00", "noa", "member.emergency", {
    person: "noa",
  }),
  demoRow(146, "2026-11-04T16:05:00+02:00", "yoav", "employee.view_denied", {
    person: "noa",
    fields: ["file"],
    reason: "not_holder",
  }),
  demoRow(145, "2026-11-04T16:00:00+02:00", "shiran", "employee.details", {
    person: "noa",
    fields: ["identity", "address"],
  }),
  // Two lines of table 12 fixed (waiter mode P3), as cancel_order_line and
  // comp_order_line log them: the line as it was sent, its quantity and unit
  // price in agorot and never a total, where it went, why, and who sent it.
  demoRow(144, "2026-11-04T15:55:00+02:00", "shiran", "order.line.comp", {
    line: "line-lemonade",
    order: "order-12",
    item: "item-lemonade",
    name: "לימונדה",
    choices: [],
    quantity: 1,
    unitAgorot: 1600,
    where: { place: "12" },
    day: "2026-11-04",
    department: "dep-bar",
    ticket: "served",
    sender: "yoav",
    reason: "staff",
  }),
  demoRow(143, "2026-11-04T15:50:00+02:00", "shiran", "order.line.cancel", {
    line: "line-schnitzel",
    order: "order-12",
    item: "item-schnitzel",
    name: "שניצל",
    choices: [],
    quantity: 2,
    unitAgorot: 6200,
    where: { place: "12" },
    day: "2026-11-04",
    department: "dep-kitchen",
    ticket: "new",
    sender: "yoav",
    reason: "guest",
  }),
  // A name fixed on the person's page, as set_member_name logs it: the
  // person only, never a name.
  demoRow(142, "2026-11-04T15:40:00+02:00", "shiran", "member.name", {
    person: "noa",
  }),
  // The entrance's tablet locked into the clock station from the code
  // screen, and the kitchen's stopped from the team's hours (#78 phase 5),
  // as approve_station_pairing and set_clock_station_stopped log them.
  demoRow(141, "2026-11-04T15:30:00+02:00", "shiran", "clock.station.stop", {
    station: "station-kitchen",
  }),
  demoRow(140, "2026-11-04T15:20:00+02:00", "shiran", "clock.station.add", {
    station: "station-entrance",
    name: "עמדת הכניסה",
  }),
  // A shift recorded by mistake, cancelled with why, and a break pressed by
  // mistake, removed (the clock plan's PR1 and PR2), as cancel_time_entry and
  // remove_time_break log them: each leads to Yoav's hours of the month.
  demoRow(139, "2026-11-04T15:10:00+02:00", "shiran", "clock.cancel", {
    entry: "entry-yoav-cancelled",
    person: "yoav",
    clock_in: "2026-11-03T16:00:00+02:00",
    clock_out: "2026-11-03T23:00:00+02:00",
    note: "נרשמה פעמיים בטעות",
  }),
  demoRow(138, "2026-11-04T15:05:00+02:00", "shiran", "clock.break_edit", {
    entry: "entry-yoav-break",
    person: "yoav",
    clock_in: "2026-11-02T16:00:00+02:00",
    break: "break-yoav-3",
    change: "remove",
    from: {
      start: "2026-11-02T19:00:00+02:00",
      end: "2026-11-02T19:20:00+02:00",
    },
    to: null,
    unpaid: false,
    note: "ההפסקה נלחצה בטעות",
  }),
  // A closed list fixed in place (lists L6b-1): Shiran fixed two readings
  // of the kitchen's opening after Noa closed it, one with its comment,
  // which read as one line with each reading from before to after.
  demoRow(137, "2026-11-04T14:56:00+02:00", "shiran", "lists.fix", {
    list: DEMO_FIXED_LIST,
    name: "פתיחת מטבח",
    item: "00000000-0000-4000-8000-00000000f1a3",
    label: "מקרר ראשי",
    kind: "number",
    unit: "°C",
    changed: ["reading", "comment"],
    from: { checked: null, given: null, reading: 7 },
    to: { checked: null, given: null, reading: 4 },
  }),
  demoRow(136, "2026-11-04T14:52:00+02:00", "shiran", "lists.fix", {
    list: DEMO_FIXED_LIST,
    name: "פתיחת מטבח",
    item: "00000000-0000-4000-8000-00000000f1a2",
    label: "מקפיא",
    kind: "number",
    unit: "°C",
    changed: ["reading"],
    from: { checked: null, given: null, reading: -12 },
    to: { checked: null, given: null, reading: -19 },
  }),
  // Roles and permissions (roles R2): the ConceptApp team, from the console,
  // let workers build the schedule and took publishing from managers.
  demoRow(135, "2026-11-04T14:40:00+02:00", "team-staff", "role.permission", {
    role: "manager",
    perm: "schedule.publish",
    area: "scheduling",
    from: true,
    to: false,
  }),
  demoRow(134, "2026-11-04T14:30:00+02:00", "team-staff", "role.permission", {
    role: "worker",
    perm: "schedule.edit",
    area: "scheduling",
    from: false,
    to: true,
  }),
  // Closing a month for payroll (payroll P9): October closed, reopened with
  // its reason, and closed again.
  demoRow(133, "2026-11-04T14:20:00+02:00", "shiran", "payroll.close", {
    month: "2026-10",
    engine: "2026-11",
  }),
  demoRow(132, "2026-11-04T14:10:00+02:00", "shiran", "payroll.reopen", {
    month: "2026-10",
    reason: "חסרה משמרת של יואב",
  }),
  demoRow(131, "2026-11-04T14:00:00+02:00", "shiran", "payroll.close", {
    month: "2026-10",
    engine: "2026-11",
  }),
  // The file for payroll (payroll P8): October's, with what it listed.
  demoRow(130, "2026-11-04T13:50:00+02:00", "shiran", "payroll.export", {
    month: "2026-10",
    format: "xlsx",
    people: 4,
    shifts: 76,
    ids: false,
    engine: "2026-11",
  }),
  // Details for payroll (payroll P5): a number and a minor's age entered,
  // never their values, and a start copied from joining set right.
  demoRow(129, "2026-11-04T13:40:00+02:00", "shiran", "payroll.details", {
    person: "dana",
    fields: ["payroll_number", "youth_until"],
  }),
  demoRow(128, "2026-11-04T13:30:00+02:00", "shiran", "payroll.period", {
    person: "yoav",
    period: "period-yoav",
    added: false,
    confirmed: true,
    fields: ["started_on"],
  }),
  // Hourly wages (payroll P4): a raise, with what it was and its note, and a
  // wage under the minimum of its day, which was saved all the same.
  demoRow(127, "2026-11-04T13:20:00+02:00", "shiran", "wage.set", {
    person: "dana",
    wage: "wage-dana",
    from_agorot: null,
    to_agorot: 3000,
    effective_from: "2026-11-01",
    minimum_agorot: 3540,
    note: null,
  }),
  demoRow(126, "2026-11-04T13:10:00+02:00", "shiran", "wage.set", {
    person: "yoav",
    wage: "wage-yoav",
    from_agorot: 3600,
    to_agorot: 3800,
    effective_from: "2026-11-01",
    minimum_agorot: 3540,
    note: "העלאה אחרי חצי שנה",
  }),
  // One correction, two rows: its own and, written first, the breaks it cut
  // (one shortened, one removed), as correct_time_entry logs them.
  demoRow(125, "2026-11-04T12:50:00+02:00", "shiran", "clock.correct", {
    entry: "entry-yoav",
    person: "yoav",
    from: {
      clock_in: "2026-11-03T16:00:00+02:00",
      clock_out: "2026-11-03T23:45:00+02:00",
    },
    to: {
      clock_in: "2026-11-03T16:00:00+02:00",
      clock_out: "2026-11-03T22:45:00+02:00",
    },
    note: "יצא ב-22:45 והחתים מהבית",
  }),
  demoRow(124, "2026-11-04T12:50:00+02:00", "shiran", "clock.break_fit", {
    entry: "entry-yoav",
    person: "yoav",
    clock_in: "2026-11-03T16:00:00+02:00",
    breaks: [
      {
        break: "break-yoav-1",
        from: {
          start: "2026-11-03T22:30:00+02:00",
          end: "2026-11-03T22:50:00+02:00",
        },
        to: {
          start: "2026-11-03T22:30:00+02:00",
          end: "2026-11-03T22:45:00+02:00",
        },
      },
      {
        break: "break-yoav-2",
        from: {
          start: "2026-11-03T23:00:00+02:00",
          end: "2026-11-03T23:40:00+02:00",
        },
        to: null,
      },
    ],
  }),
  demoRow(123, "2026-11-04T12:40:00+02:00", "noa", "lists.finish", {
    list: "list-kitchen-opening",
    name: "פתיחת מטבח",
    late: false,
    left_optional: 1,
  }),
  demoRow(122, "2026-11-04T12:05:00+02:00", "shiran", "lists.send", {
    list: "list-kitchen-opening",
    name: "פתיחת מטבח",
    recipient: { kind: "department", id: "dep-kitchen" },
  }),
  demoRow(121, "2026-11-04T11:55:00+02:00", "shiran", "departments.members", {
    department: "dep-kitchen",
    added: ["yoav"],
    removed: [],
  }),
  demoRow(120, "2026-11-04T11:40:00+02:00", "shiran", "business.details", {
    from: { address: "רחוב הדגמה 1, תל אביב" },
    to: { address: "רחוב הרצל 12, תל אביב" },
  }),
  demoRow(119, "2026-11-04T11:05:00+02:00", "team", "module.settings", {
    module: "time_clock",
    from: { roundToMinutes: null },
    to: { roundToMinutes: 15 },
  }),
  demoRow(118, "2026-11-04T10:30:00+02:00", "shiran", "swap.approve", {
    swap: "swap-thu",
    shift: "shift-thu-evening",
    from: "noa",
    to: "yoav",
  }),
  demoRow(117, "2026-11-04T10:12:00+02:00", "yoav", "swap.take", {
    swap: "swap-thu",
  }),
  demoRow(116, "2026-11-04T09:50:00+02:00", "noa", "swap.request", {
    swap: "swap-thu",
    shift: "shift-thu-evening",
  }),
  demoRow(115, "2026-11-04T09:20:00+02:00", "shiran", "clock.correct", {
    entry: "entry-noa",
    person: "noa",
    from: { clock_in: "2026-11-03T16:00:00+02:00", clock_out: null },
    to: {
      clock_in: "2026-11-03T16:00:00+02:00",
      clock_out: "2026-11-03T23:30:00+02:00",
    },
    note: "שכחה לצאת",
  }),
  demoRow(114, "2026-11-04T09:03:00+02:00", "shiran", "module.settings", {
    module: "scheduling",
    from: { availabilityDueTime: "17:00" },
    to: { availabilityDueTime: "18:00" },
  }),
  demoRow(113, "2026-11-04T09:01:00+02:00", "shiran", "module.settings", {
    module: "scheduling",
    from: { availabilityDueTime: "16:00" },
    to: { availabilityDueTime: "17:00" },
  }),
  // A list invited in one go (inviting from a list,
  // 20261128000300_people_import.sql), after a wrong one taken back: ids and
  // counts only, never who.
  demoRow(155, "2026-11-04T08:35:00+02:00", "shiran", "invite.import", {
    import: "import-staff",
    created: 4,
    updated: 1,
    same: 0,
    member: 1,
    invited: 0,
    expired: 0,
    kept: 0,
    roles: { worker: 4, manager: 1 },
    by: "team",
  }),
  demoRow(154, "2026-11-04T08:22:00+02:00", "shiran", "invite.import_undo", {
    import: "import-wrong",
    cancelled: 3,
    kept: 0,
  }),
  demoRow(153, "2026-11-04T08:20:00+02:00", "shiran", "invite.import", {
    import: "import-wrong",
    created: 3,
    updated: 0,
    same: 0,
    member: 0,
    invited: 0,
    expired: 0,
    kept: 0,
    roles: { worker: 3 },
    by: "team",
  }),
  demoRow(112, "2026-11-03T18:10:00+02:00", "shiran", "schedule.publish", {
    week: "week-8",
    starts_on: "2026-11-08",
    shifts: 14,
    first: false,
    swaps_removed: 1,
  }),
  demoRow(111, "2026-11-03T12:00:00+02:00", "shiran", "schedule.publish", {
    week: "week-8",
    starts_on: "2026-11-08",
    shifts: 13,
    first: true,
    swaps_removed: 0,
  }),
  demoRow(110, "2026-11-03T11:20:00+02:00", "dana", "invite.claim", {
    invite: "invite-dana",
    role: "worker",
  }),
  demoRow(109, "2026-11-03T10:45:00+02:00", "shiran", "invite.create", {
    invite: "invite-dana",
    role: "worker",
  }),
  demoRow(108, "2026-11-03T10:40:00+02:00", "team", "view_as.end", {
    session: "view-1",
    role: "manager",
  }),
  demoRow(107, "2026-11-03T10:02:00+02:00", "team", "view_as.start", {
    session: "view-1",
    role: "manager",
  }),
  demoRow(106, "2026-11-03T09:15:00+02:00", "shiran", "module.settings", {
    module: "time_clock",
    from: { unpaidBreaks: false },
    to: { unpaidBreaks: true },
  }),
  // The app's own line (no actor): Sunday's floor opening, which nobody did,
  // closed by the lists' job on Monday morning, as the lists demo has it
  // (private.lists_tick_business logs `lists.missed`).
  demoRow(105, "2026-11-02T08:00:00+02:00", null, "lists.missed", {
    list: "list-floor-opening-sun",
    name: "פתיחת אולם",
  }),
  demoRow(104, "2026-11-01T10:00:00+02:00", "shiran", "business.details", {
    from: { accent: "#7c3aed" },
    to: { accent: "#2563eb" },
  }),
  demoRow(103, "2026-11-01T09:30:00+02:00", "team", "module.enabled", {
    module: "time_clock",
    enabled: true,
  }),
  demoRow(102, "2026-11-01T09:00:00+02:00", "team", "business.create", {
    template: "restaurant",
    slug: "demo-restaurant",
    invites: 6,
  }),
];

/**
 * The businesses one login is in, for the switcher's demo (payroll P3b): the
 * demo's accountant keeps the books of this restaurant, where she is now, and
 * of a shop with two lines she hasn't read. In the switcher's order.
 */
export const demoBusinesses: {
  id: string;
  name: string;
  accent: string;
  role: "accountant";
  unread: number;
}[] = [
  {
    id: "shop",
    name: "חנות הדגמה",
    accent: "#7c3aed",
    role: "accountant",
    unread: 2,
  },
  {
    id: "restaurant",
    name: business.name,
    accent: demoBusinessDetails.accent,
    role: "accountant",
    unread: 1,
  },
];

/** Where the demo's accountant is now. */
export const demoBusinessHere = "restaurant";

/**
 * Waiter mode's way in, as Shiran finds it on a shift (P4): one of her
 * tickets ready to serve and two being made, leading to the twin's floor.
 * Words of the restaurant's template, as the app's mode rows say them.
 */
export const demoOrdersMode = {
  key: "order_taking",
  href: "/design/order-taking/floor?state=service",
  icon: "pad",
  title: "מצב מלצרות",
  subtitle: "אחד מוכן להגשה · 2 בהכנה",
  open: true,
  action: "פתיחת מצב מלצרות",
} as const;

/**
 * How complete each demo person's hiring file is (profile H6a), as
 * `public.employee_file_status` gives it to a holder, for the team's twins:
 * Noa complete with this year's 101 in, Yoav without his account and his
 * pension and no 101 yet, Maya, a minor, without her identity details and
 * with a new account to look at, Shiran complete with an updated 101 due,
 * Itay complete after his "לא שיניתי" on the account (H6b-1), and the rest
 * complete. Each file last written on the day beside it (H6b-2), Yoav's
 * never. Owners have no row. Whoever sees the team without the files reads
 * the same rows without `detail` (`teamFileStatusFor`).
 */
export const teamFileStatus: Record<string, FileStatus> = Object.fromEntries(
  (
    [
      ["shiran", [], "change_due", null, "2026-11-18T07:30:00Z"],
      ["noa", [], "handed_in", null, "2026-11-20T08:00:00Z"],
      ["yoav", ["bank", "pension"], null, null, null],
      ["maya", ["identity"], "accepted", "new", "2026-11-21T16:10:00Z"],
      ["itay", [], "accepted", "disputed", "2026-11-22T06:45:00Z"],
      ["shira", [], "handed_in", null, "2026-09-20T09:05:00Z"],
      ["omer", [], "accepted", null, "2026-10-02T12:00:00Z"],
    ] as const
  ).map(([userId, missing, status, review, changed]) => [
    userId,
    {
      user_id: userId,
      complete: missing.length === 0,
      missing: missing.length,
      form101_in: status !== null,
      detail: {
        missing: [...missing],
        tax_year: 2026,
        status,
        returned_reason: null,
        change_due_by: status === "change_due" ? "2026-12-01" : null,
        pension_due_on: null,
        bank_review: review,
        youth_until: userId === "maya" ? "2027-04-15" : null,
        submitted_at: missing.length === 0 ? "2026-09-20T09:05:00Z" : null,
        changed_at: changed,
      },
    },
  ]),
);

/** The same rows as a holder or as anyone else who sees the team reads them. */
export function teamFileStatusFor(
  reader: "holder" | "team",
): Record<string, FileStatus> {
  return reader === "holder"
    ? teamFileStatus
    : Object.fromEntries(
        Object.entries(teamFileStatus).map(([id, row]) => [
          id,
          { ...row, detail: null },
        ]),
      );
}

/**
 * The same rows with every file complete, its 101 accepted and no account
 * to look at (the team twin's ?complete=1): no choice of the filter but
 * "כולם" shows anyone, so each says so, with its way back to everyone.
 */
export function teamFileStatusComplete(
  reader: "holder" | "team",
): Record<string, FileStatus> {
  return Object.fromEntries(
    Object.entries(teamFileStatusFor(reader)).map(
      ([id, row]): [string, FileStatus] => [
        id,
        {
          ...row,
          complete: true,
          missing: 0,
          form101_in: true,
          detail: row.detail && {
            ...row.detail,
            missing: [],
            status: "accepted",
            change_due_by: null,
            bank_review: null,
            submitted_at: row.detail.submitted_at ?? "2026-09-20T09:05:00Z",
          },
        },
      ],
    ),
  );
}

/** Noa's made-up file, as a holder opens it: complete, from the test ranges. */
const DEMO_HOLDER_FILE: HolderFileData = {
  today: "2026-11-24",
  year: 2026,
  asked: ["identity", "address", "bank", "pension"],
  missing: [],
  direct: [],
  form101: { provider: null },
  identity: {
    legalName: "נועה כהן",
    kind: "il",
    country: null,
    documentName: null,
    expiresOn: null,
    birthDate: "1995-01-01",
    masked: maskedHint("0018"),
    youthUntil: null,
    minor: null,
  },
  contact: {
    address: {
      kind: "street",
      cityCode: 5000,
      street: "הרצל",
      number: "12",
    },
    email: "noa@demo.conceptapp.invalid",
    workLanguage: null,
    emergency: { name: "דנה כהן", phone: "+972541234570" },
  },
  bank: {
    code: 12,
    branch: 600,
    masked: maskedHint(accountHint(DEMO_HOLDER_NUMBERS.bankAccount)),
    holder: "self",
    holderName: null,
    instructionAt: "2026-09-20T09:00:00Z",
    review: null,
    changedAt: "2026-09-20T09:00:00Z",
  },
  pension: { answer: "existing", fund: "harel", dueOn: null },
  taxYear: {
    status: "handed_in",
    route: "print",
    returnedReason: null,
    changeDueBy: null,
  },
  submittedAt: "2026-09-20T09:05:00Z",
};

/** The account's last change, as the database writes a moment: microseconds and an offset. */
export const DEMO_BANK_CHANGED_AT = "2026-11-20T08:00:00.123456+00:00";

/**
 * A demo person's file as a holder opens it on the twin: Noa's, with what
 * their status row says is missing left out and its account to look at;
 * `review` makes the account one to look at of that kind (`disputed`: one
 * she said she didn't change). `direct` marks parts "נמסר ישירות לשכר"
 * (H6b-1), out of what is missing; `passed` makes Yoav's pension one he
 * would choose later whose day passed. A minor's file starts four days ago,
 * for the checklist (H6b-2).
 */
export function demoHolderFile(
  person: string,
  review: BankReview | null = null,
  direct: readonly FileGroup[] = [],
  passed = false,
): HolderFileData {
  const status = teamFileStatus[person]?.detail;
  const held = status?.missing ?? [];
  const missing = held.filter((group) => !direct.includes(group));
  const marked = FILE_GROUPS.filter((group) => direct.includes(group));
  const member = teamMembers.find((m) => m.userId === person);
  const base = DEMO_HOLDER_FILE;
  const youthUntil = status?.youth_until ?? null;
  const minor = youthUntil ? { startedOn: "2026-11-20" } : null;
  return {
    ...base,
    missing,
    direct: marked,
    identity: held.includes("identity")
      ? {
          ...base.identity,
          legalName: null,
          kind: null,
          birthDate: null,
          masked: null,
          youthUntil,
          minor,
        }
      : {
          ...base.identity,
          legalName: member?.name ?? base.identity.legalName,
          youthUntil,
          minor,
        },
    bank: held.includes("bank")
      ? {
          code: null,
          branch: null,
          masked: null,
          holder: null,
          holderName: null,
          instructionAt: null,
          review: null,
          changedAt: null,
        }
      : base.bank && {
          ...base.bank,
          review: review ?? status?.bank_review ?? null,
          changedAt:
            (review ?? status?.bank_review) ? DEMO_BANK_CHANGED_AT : null,
        },
    pension: passed
      ? { answer: "later", fund: null, dueOn: "2026-11-01" }
      : held.includes("pension")
        ? { answer: null, fund: null, dueOn: null }
        : base.pension,
    taxYear: status?.status
      ? {
          status: status.status,
          route: "print",
          returnedReason: null,
          changeDueBy: status.change_due_by,
        }
      : null,
    submittedAt: status?.submitted_at ?? null,
  };
}

/**
 * "מה קרה בתיק" on the file twin (H6b-1), newest first, as the log's lines
 * read: the accountant showed Noa's account, Noa said "לא שיניתי" after a
 * change made in her own SMS-confirmed session, and before that she sent
 * her file and the owner marked her 101 handed in. `empty` has nothing
 * recorded yet; `failed` couldn't be read.
 */
export function demoFileHistory(
  person: string,
  which: "full" | "empty" | "failed" = "full",
): FileHistory {
  if (which === "failed") return null;
  if (which === "empty") return { entries: [], more: false };
  const name = teamMembers.find((m) => m.userId === person)?.name ?? null;
  const them = { kind: "member", name } as const;
  const entries: ActivityEntry[] = [
    {
      id: 5,
      at: "2026-11-22T12:05:00Z",
      actor: { kind: "member", name: "גלית הדגמה" },
      line: { action: "employee.view", person: them, fields: ["bank_account"] },
    },
    {
      id: 4,
      at: "2026-11-21T07:40:00Z",
      actor: them,
      line: { action: "employee.bank_disputed", person: them },
    },
    {
      id: 3,
      at: "2026-11-20T08:00:00Z",
      actor: them,
      line: { action: "employee.details", person: them, fields: ["bank"] },
    },
    {
      id: 2,
      at: "2026-09-22T10:15:00Z",
      actor: { kind: "member", name: "אורי בן דוד" },
      line: {
        action: "employee.tax_year",
        person: them,
        year: 2026,
        status: "handed_in",
      },
    },
    {
      id: 1,
      at: "2026-09-20T09:05:00Z",
      actor: them,
      line: { action: "employee.submit", person: them },
    },
  ];
  return { entries, more: false };
}

/** The owner's Today twin's accounts to look at (H6b-1): Itay's "לא שיניתי", then Maya's new one. */
export const demoFileReviews: FileReview[] = [
  { userId: "itay", review: "disputed" },
  { userId: "maya", review: "new" },
];

/** How full the demo business's spaces for files are (`?space=` on /design/shell/manage/chat). */
export type DemoSpaceLevel = "quiet" | "near" | "full";

/**
 * The demo business's spaces as `public.file_space` gives them (bigger
 * teams): quiet, its documents at 12 of 50 MB and its chat files at 34 of
 * 100; `near`, documents at 42 and chat files at 86; `full`, documents at
 * 49.6 of 50 (less than a page's photo left) and chat files at 97.
 */
export function demoFileSpace(level: DemoSpaceLevel): FileSpace {
  const MB = 1024 * 1024;
  const [documents, chat] =
    level === "full" ? [49.6, 97] : level === "near" ? [42, 86] : [12, 34];
  return {
    filesOpen: true,
    documentBytes: Math.round(documents * MB),
    documentSpaceBytes: 50 * MB,
    chatBytes: Math.round(chat * MB),
    chatSpaceBytes: 100 * MB,
  };
}

/**
 * Whom Noa asks to correct her hours on the clock's demo (closing the pilot,
 * PR 8), its `?ask=`, worked out as the app does (`hoursFixers`,
 * `askFixOf`): by default Shiran, the restaurant's one manager, and not Uri,
 * the owner, since someone else may; `pick`, Itay too, as if the restaurant
 * let him correct hours (a grant of his own), first since he shares Noa's
 * kitchen; `name`, chat off, so Shiran is only named. Their chats open the
 * chat demo, which is Shiran's.
 */
export function demoAskFix(kind: string | undefined): ClockAskFix | null {
  const editors: ClockEditor[] = [
    { id: "uri", role: "owner", name: "אורי בן דוד" },
    { id: "shiran", role: "manager", name: "שירן הדגמה" },
    ...(kind === "pick"
      ? [{ id: "itay", role: "worker" as const, name: "איתי מזרחי" }]
      : []),
  ];
  const departments: Department[] = [
    {
      id: "dep-kitchen",
      key: "kitchen",
      name: "מטבח",
      archivedAt: null,
      members: ["noa", "itay", "omer"],
    },
    {
      id: "dep-floor",
      key: "floor",
      name: "אולם",
      archivedAt: null,
      members: ["shiran", "maya"],
    },
    {
      id: "dep-bar",
      key: "bar",
      name: "בר",
      archivedAt: null,
      members: ["shiran", "yoav"],
    },
  ];
  const fixers = hoursFixers({
    editors,
    person: "noa",
    departments,
    chat: kind !== "name",
  });
  return askFixOf(
    fixers.map((fixer) => ({
      ...fixer,
      href: fixer.chat ? "/design/chat" : null,
    })),
  );
}

/**
 * "עזרה" on the profile's demo, Shiran's (closing the pilot, PR 15), worked
 * out as the app does (`helpers`, `helpOf`): a manager asks the owner, Uri,
 * whose chat opens the chat demo (Shiran's); `chat: false`, chat off, so Uri
 * is only named. ConceptApp's team as on a deployment that names its number
 * (`support`), outside a demo business; on the twin, WhatsApp to no number
 * (`phone: null`), so WhatsApp asks whom to write to, as no twin writes to a
 * made-up number that may be someone's.
 */
export function demoHelp({
  support,
  chat,
  demo,
}: {
  support: boolean;
  chat: boolean;
  demo: boolean;
}): HelpData | null {
  const fixers = helpers({
    role: "manager",
    person: "shiran",
    editors: [],
    owners: [{ id: "uri", role: "owner", name: "אורי בן דוד" }],
    departments: [],
    chat,
  }).map((fixer) => ({
    ...fixer,
    href: fixer.chat ? "/design/chat" : null,
  }));
  const help = helpOf({
    fixers,
    role: "manager",
    viewing: false,
    demo,
    support,
  });
  return help
    ? {
        ask: help.ask,
        team: help.team ? { phone: null } : null,
        business: business.name,
      }
    : null;
}
