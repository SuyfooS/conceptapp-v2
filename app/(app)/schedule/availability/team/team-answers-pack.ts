import {
  type AvailabilityRange,
  dateIn,
  daysWithHours,
} from "@domain/availability";
import { ROLES } from "@domain/modules";
import { timeIn } from "@domain/shabbat";
import type { TeamMember } from "@domain/team";
import type { TeamAvailabilityWeek } from "../../week";

/*
 * Next week's answers as the team's availability sends them to the browser
 * (the heavy pages, step 3): one compact copy, which its one client part
 * reads back once and draws the hero, both lists and the week's table from.
 * Each person once, positional; a range as its day's place in the week and
 * its times as minutes. The moments are the server's: when each answer was
 * sent and when the week is due, as dates and times in the business's zone,
 * so the browser needs no zone. The order of people and of each person's
 * ranges is kept, so it reads back exactly. Never packed, as nothing draws
 * it: a sent person's phone, the named role, the form of address, the exact
 * ISO times, and anything of the week beyond its dates and due moment. A
 * day outside the week packs as its date and a time that isn't `HH:MM` as
 * its text, so nothing the database holds throws. Pure, for the server and
 * the browser alike. A new required field of these types fails the
 * typecheck in unpack's typed objects; a new optional one doesn't, and is
 * dropped until packed here.
 */

/** A day of the week shown, by its place in `dates`; the whole date when it is outside the week. */
type PackedDay = number | string;
/** A time of day as minutes from midnight (`HH:MM`, "24:00" too); as it was when it isn't one. */
type PackedTime = number | string;

export type PackedRange = [day: PackedDay, start: PackedTime, end: PackedTime];

/** Someone who hasn't sent: role by its place in ROLES; photo left off when null. */
export type PackedMissing = [
  userId: string,
  name: string | null,
  role: number,
  phone: string | null,
  photo?: string,
];

/**
 * Someone who sent: when, in the business's zone (`dateIn`/`timeIn` of the
 * answer's updatedAt), late 1 when after the due moment, their ranges in
 * order; note and photo left off from the end while null.
 */
export type PackedSent = [
  userId: string,
  name: string | null,
  role: number,
  sentOn: string,
  sentAt: PackedTime,
  late: 0 | 1,
  ranges: PackedRange[],
  note?: string | null,
  photo?: string | null,
];

/** The week's answers, packed (`packTeamAnswers`). */
export type TeamAnswersPack = {
  dates: string[];
  due: [date: string, time: string];
  missing: PackedMissing[];
  sent: PackedSent[];
};

/** An instant as the business's zone reads it: its date and its time of day. */
export type Moment = { date: string; time: string };

export type MissingPerson = Pick<
  TeamMember,
  "userId" | "name" | "photo" | "role" | "phone"
>;

export type SentPerson = Pick<
  TeamMember,
  "userId" | "name" | "photo" | "role"
> & {
  sent: Moment;
  /** Sent or last changed after the due moment. */
  late: boolean;
  /** The days with hours, in week order (`daysWithHours`). */
  days: string[];
  answer: { note: string | null; ranges: AvailabilityRange[] };
};

/** The week's answers read back: what the screen draws, every shape from it. */
export type TeamAnswers = {
  dates: string[];
  due: Moment;
  missing: MissingPerson[];
  sent: SentPerson[];
  counts: { sent: number; missing: number };
};

const pad = (value: number) => String(value).padStart(2, "0");

function unpackTime(time: PackedTime): string {
  return typeof time === "number"
    ? `${pad(Math.floor(time / 60))}:${pad(time % 60)}`
    : time;
}

/** `HH:MM` as minutes from midnight, only where it reads back as it was. */
function packTime(time: string): PackedTime {
  if (/^\d{2}:\d{2}$/.test(time)) {
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    if (unpackTime(minutes) === time) return minutes;
  }
  return time;
}

/** A value's place in its list; a value the list doesn't hold is a mistake, never a guess. */
function placeOf<T>(list: readonly T[], value: T, what: string): number {
  const index = list.indexOf(value);
  if (index < 0)
    throw new Error(`team answers pack: no ${what} ${String(value)}`);
  return index;
}

/** The value at a place in its list, which must be there. */
function atPlace<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) {
    throw new Error(`team answers pack: no ${what} ${index}`);
  }
  return value;
}

/** An instant (ISO) as the business's zone reads it. */
function momentOf(iso: string, timeZone: string): Moment {
  const instant = new Date(iso);
  return { date: dateIn(instant, timeZone), time: timeIn(instant, timeZone) };
}

function packRange(range: AvailabilityRange, dates: string[]): PackedRange {
  const place = dates.indexOf(range.day);
  return [
    place < 0 ? range.day : place,
    packTime(range.start),
    packTime(range.end),
  ];
}

function unpackRange(
  [day, start, end]: PackedRange,
  dates: string[],
): AvailabilityRange {
  return {
    day: typeof day === "number" ? atPlace(dates, day, "day") : day,
    start: unpackTime(start),
    end: unpackTime(end),
  };
}

/** Next week's answers, packed for the browser, in their order. */
export function packTeamAnswers(data: TeamAvailabilityWeek): TeamAnswersPack {
  const { week, team } = data;
  const { dates, timeZone } = week;
  const due = momentOf(week.dueAt, timeZone);
  return {
    dates: [...dates],
    due: [due.date, due.time],
    missing: team.missing.map((person) => {
      const packed: PackedMissing = [
        person.userId,
        person.name,
        placeOf(ROLES, person.role, "role"),
        person.phone,
      ];
      if (person.photo !== null) packed.push(person.photo);
      return packed;
    }),
    sent: team.sent.map((person) => {
      const sent = momentOf(person.answer.updatedAt, timeZone);
      const packed: PackedSent = [
        person.userId,
        person.name,
        placeOf(ROLES, person.role, "role"),
        sent.date,
        packTime(sent.time),
        person.late ? 1 : 0,
        person.answer.ranges.map((range) => packRange(range, dates)),
      ];
      if (person.photo !== null) {
        packed.push(person.answer.note, person.photo);
      } else if (person.answer.note !== null) {
        packed.push(person.answer.note);
      }
      return packed;
    }),
  };
}

/**
 * The week's answers as they were packed, as typed objects. Throws only on
 * a malformed pack: a role or a day's place that isn't there.
 */
export function unpackTeamAnswers(pack: TeamAnswersPack): TeamAnswers {
  const { dates } = pack;
  const missing = pack.missing.map(
    ([userId, name, role, phone, photo]): MissingPerson => ({
      userId,
      name,
      photo: photo ?? null,
      role: atPlace(ROLES, role, "role"),
      phone,
    }),
  );
  const sent = pack.sent.map(
    ([
      userId,
      name,
      role,
      sentOn,
      sentAt,
      late,
      packedRanges,
      note,
      photo,
    ]): SentPerson => {
      const ranges = packedRanges.map((range) => unpackRange(range, dates));
      return {
        userId,
        name,
        photo: photo ?? null,
        role: atPlace(ROLES, role, "role"),
        sent: { date: sentOn, time: unpackTime(sentAt) },
        late: late === 1,
        days: daysWithHours(ranges),
        answer: { note: note ?? null, ranges },
      };
    },
  );
  return {
    dates: [...dates],
    due: { date: pack.due[0], time: pack.due[1] },
    missing,
    sent,
    counts: { sent: sent.length, missing: missing.length },
  };
}
