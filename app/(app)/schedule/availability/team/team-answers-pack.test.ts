import {
  type AvailabilityAnswer,
  dateIn,
  instantIn,
  teamAvailability,
  weekDates,
} from "@domain/availability";
import { ROLES } from "@domain/modules";
import { ISRAEL_TIME_ZONE, timeIn } from "@domain/shabbat";
import { buildTeam, type TeamMember } from "@domain/team";
import { describe, expect, it } from "vitest";
import {
  teamAnswers,
  teamInvites,
  teamMembers,
  teamToday,
} from "@/app/design/shell/data";
import {
  crowd,
  crowdAnswers,
} from "@/app/design/shell/schedule/availability/team/crowd";
import { demoWeek } from "@/app/design/shell/schedule/availability/week";
import type { TeamAvailabilityWeek } from "../../week";
import {
  type PackedRange,
  packTeamAnswers,
  type TeamAnswers,
  type TeamAnswersPack,
  unpackTeamAnswers,
} from "./team-answers-pack";

// Next week's answers as the team's availability sends them to the browser
// (the heavy pages, step 3): one compact copy, read back exactly, each
// person once, with nothing the screen doesn't draw. The moments are the
// server's, read in the business's zone.

type Week = TeamAvailabilityWeek["week"];

/** A week as the screen gets it, its answers due at `dueAt`. */
function weekOf(start: string, dueAt: string, timeZone: string): Week {
  return {
    start,
    dates: weekDates(start),
    dueAt,
    timeZone,
    shabbat: null,
    shiftHours: [],
    mine: null,
  };
}

function dataOf(
  week: Week,
  members: readonly TeamMember[],
  answers: readonly AvailabilityAnswer[],
): TeamAvailabilityWeek {
  return { week, team: teamAvailability(members, answers, week.dueAt) };
}

/** The twin's states (app/design/shell/schedule/availability/team/page.tsx). */
function twin(state: string | undefined): TeamAvailabilityWeek {
  const many = state === "many";
  const { members } = buildTeam(
    many ? [...teamMembers, ...crowd] : teamMembers,
    teamInvites,
    teamToday,
  );
  const answers = many ? [...teamAnswers, ...crowdAnswers] : teamAnswers;
  const answered = new Set(answers.map((answer) => answer.userId));
  const team =
    state === "empty"
      ? []
      : state === "all"
        ? members.filter((member) => answered.has(member.userId))
        : members;
  return dataOf(demoWeek, team, state === "none" ? [] : answers);
}

const member = (
  userId: string,
  role: TeamMember["role"],
  more: Partial<TeamMember> = {},
): TeamMember => ({
  userId,
  name: `Person ${userId}`,
  phone: "+972501110000",
  role,
  photo: null,
  addressForm: null,
  ...more,
});

const SHIFT_LEAD = {
  id: "shift-lead",
  name: "Shift lead",
  nameEn: null,
  base: "worker" as const,
};

/** Every edge the database may hold, in a week of 1–7 November 2026. */
function edges(): TeamAvailabilityWeek {
  const week = weekOf(
    "2026-11-01",
    "2026-10-28T16:00:00.000Z",
    ISRAEL_TIME_ZONE,
  );
  const members: TeamMember[] = [
    // Every role in ROLES: the owner and the accountant send, so they show.
    member("owner-1", "owner", { photo: "https://example.com/owner.jpg" }),
    member("manager-1", "manager", {
      name: null,
      addressForm: "f",
      phone: "+972521110001",
    }),
    member("worker-1", "worker", {
      namedRole: SHIFT_LEAD,
      addressForm: "m",
      phone: "+972531110002",
    }),
    member("accountant-1", "accountant", { addressForm: "x" }),
    // Missing: no phone; a photo; no name.
    member("worker-2", "worker", { phone: null }),
    member("worker-3", "worker", {
      photo: "https://example.com/w3.jpg?size=96&v=2",
      phone: "+972541110003",
    }),
    member("worker-4", "worker", { name: null, phone: "+972551110004" }),
    member("manager-2", "manager", { phone: "+972561110005" }),
    // A sender with a note and a photo, one with an empty note.
    member("worker-5", "worker", {
      photo: "https://example.com/w5.jpg",
      phone: "+972571110006",
    }),
    member("worker-6", "worker", { phone: "+972581110007" }),
  ];
  const answers: AvailabilityAnswer[] = [
    {
      userId: "owner-1",
      note: 'She said "no", then \\ and $1 <b>&amp; ׳',
      // Before Israel's clocks go back on 25 October 2026: 01:30 summer time.
      updatedAt: "2026-10-24T22:30:00.000Z",
      ranges: [
        // Two on one day, out of order; past midnight; to midnight.
        { day: "2026-11-03", start: "18:00", end: "23:30" },
        { day: "2026-11-03", start: "08:00", end: "12:00" },
        { day: "2026-11-01", start: "22:00", end: "06:00" },
        { day: "2026-11-02", start: "00:00", end: "24:00" },
      ],
    },
    {
      userId: "manager-1",
      note: "$leading\nand a second line\r\nand a third",
      // After it: 01:30 again, winter time, an hour later.
      updatedAt: "2026-10-24T23:30:00.000Z",
      ranges: [
        // A time that isn't HH:MM, and a day outside the week.
        { day: "2026-11-04", start: "9:00", end: "17:00" },
        { day: "2026-11-09", start: "10:00", end: "14:00" },
        { day: "2026-11-07", start: "19:30", end: "00:30" },
      ],
    },
    {
      userId: "worker-1",
      note: null,
      // After the due moment.
      updatedAt: "2026-10-29T07:05:00.000Z",
      ranges: [{ day: "2026-11-05", start: "16:00", end: "23:30" }],
    },
    {
      userId: "accountant-1",
      note: null,
      updatedAt: "2026-10-27T09:12:00.000Z",
      // A sender with no ranges.
      ranges: [],
    },
    {
      userId: "worker-5",
      note: "<script>alert(1)</script>",
      updatedAt: "2026-10-28T16:00:00.000Z",
      ranges: [{ day: "2026-11-06", start: "08:00", end: "14:00" }],
    },
    {
      userId: "worker-6",
      note: "",
      updatedAt: "2026-10-28T16:00:01.000Z",
      ranges: [{ day: "2026-11-01", start: "23:30", end: "00:00" }],
    },
  ];
  return dataOf(week, members, answers);
}

/** A business in another zone: its moments read in its own. */
function elsewhere(): TeamAvailabilityWeek {
  const week = weekOf(
    "2026-11-02",
    "2026-10-29T22:00:00.000Z",
    "America/New_York",
  );
  return dataOf(
    week,
    [
      member("a", "worker"),
      member("b", "worker", { photo: "x.png", phone: "+972501110010" }),
    ],
    [
      {
        userId: "a",
        note: null,
        // 31 October, 23:59 in New York; 1 November in Israel.
        updatedAt: "2026-11-01T03:59:00.000Z",
        ranges: [{ day: "2026-11-08", start: "07:00", end: "15:00" }],
      },
    ],
  );
}

const STATES: [string, () => TeamAvailabilityWeek][] = [
  ["the twin's default", () => twin(undefined)],
  ["the twin's late", () => twin("late")],
  ["the twin's none", () => twin("none")],
  ["the twin's all", () => twin("all")],
  ["the twin's empty", () => twin("empty")],
  ["the twin's many", () => twin("many")],
  ["every edge", edges],
  ["a business in another zone", elsewhere],
  [
    "an empty team",
    () =>
      dataOf(
        weekOf("2026-11-01", "2026-10-28T16:00:00.000Z", ISRAEL_TIME_ZONE),
        [],
        [],
      ),
  ],
];

/** What the screen draws, written out from the data the server read. */
function projection(data: TeamAvailabilityWeek): TeamAnswers {
  const { week, team } = data;
  const at = (iso: string) => ({
    date: dateIn(new Date(iso), week.timeZone),
    time: timeIn(new Date(iso), week.timeZone),
  });
  return {
    dates: week.dates,
    due: at(week.dueAt),
    missing: team.missing.map(({ userId, name, photo, role, phone }) => ({
      userId,
      name,
      photo,
      role,
      phone,
    })),
    sent: team.sent.map((person) => ({
      userId: person.userId,
      name: person.name,
      photo: person.photo,
      role: person.role,
      sent: at(person.answer.updatedAt),
      late: person.late,
      days: person.days,
      answer: { note: person.answer.note, ranges: person.answer.ranges },
    })),
    counts: team.counts,
  };
}

/**
 * The data again from what was read back: each moment as the instant its
 * date and time are in the zone, which reads back as the same.
 */
function dataFrom(team: TeamAnswers, timeZone: string): TeamAvailabilityWeek {
  const iso = (moment: { date: string; time: string }) =>
    instantIn(moment.date, moment.time, timeZone).toISOString();
  const dueAt = iso(team.due);
  return {
    week: {
      ...weekOf(team.dates[0] ?? "", dueAt, timeZone),
      dates: team.dates,
    },
    team: {
      missing: team.missing.map((person) => ({ ...person, addressForm: null })),
      sent: team.sent.map((person) => ({
        userId: person.userId,
        name: person.name,
        photo: person.photo,
        role: person.role,
        phone: null,
        addressForm: null,
        late: person.late,
        days: person.days,
        answer: {
          userId: person.userId,
          note: person.answer.note,
          updatedAt: iso(person.sent),
          ranges: person.answer.ranges,
        },
      })),
      counts: team.counts,
    },
  };
}

const ISO = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

describe("the team's answers, packed", () => {
  for (const [name, make] of STATES) {
    it(`reads back as the screen draws them: ${name}`, () => {
      const data = make();
      expect(unpackTeamAnswers(packTeamAnswers(data))).toEqual(
        projection(data),
      );
    });

    it(`packs the same again from what it read back, in order: ${name}`, () => {
      const data = make();
      const pack = packTeamAnswers(data);
      const again = packTeamAnswers(
        dataFrom(unpackTeamAnswers(pack), data.week.timeZone),
      );
      expect(again).toEqual(pack);
      expect(again.missing.map(([userId]) => userId)).toEqual(
        data.team.missing.map((person) => person.userId),
      );
      expect(again.sent.map(([userId]) => userId)).toEqual(
        data.team.sent.map((person) => person.userId),
      );
    });

    it(`is the same through JSON, each person once, and nothing the screen doesn't draw: ${name}`, () => {
      const data = make();
      const pack = packTeamAnswers(data);
      const json = JSON.stringify(pack);
      expect(JSON.parse(json)).toEqual(pack);
      expect(unpackTeamAnswers(JSON.parse(json))).toEqual(projection(data));
      for (const person of [...data.team.missing, ...data.team.sent]) {
        expect(json.split(JSON.stringify(person.userId)).length - 1).toBe(1);
      }
      // No exact instant, the due moment's or an answer's.
      expect(json).not.toMatch(ISO);
      const leaves = new Set(
        json.match(/"(?:[^"\\]|\\.)*"/g)?.map((leaf) => JSON.parse(leaf)),
      );
      for (const person of data.team.sent) {
        if (person.phone) expect(json).not.toContain(person.phone);
        if (person.addressForm) {
          expect(leaves.has(person.addressForm)).toBe(false);
        }
        if (person.namedRole) {
          expect(json).not.toContain(person.namedRole.id);
          expect(json).not.toContain(person.namedRole.name);
        }
      }
      for (const person of data.team.missing) {
        if (person.addressForm) {
          expect(leaves.has(person.addressForm)).toBe(false);
        }
        if (person.namedRole) {
          expect(json).not.toContain(person.namedRole.id);
          expect(json).not.toContain(person.namedRole.name);
        }
      }
    });
  }

  it("holds what the twin's people and the edges have", () => {
    const twinPack = packTeamAnswers(twin(undefined));
    // Two missing, five sent; Yoav late, after the due moment.
    expect(twinPack.missing).toHaveLength(2);
    expect(twinPack.sent).toHaveLength(5);
    expect(twinPack.due).toEqual(["2026-10-28", "18:00"]);
    const yoav = twinPack.sent.find(([userId]) => userId === "yoav");
    expect(yoav?.slice(3, 6)).toEqual(["2026-10-28", 21 * 60 + 5, 1]);
    const edge = edges();
    const pack = packTeamAnswers(edge);
    expect(edge.week.dates).toEqual(pack.dates);
    // Every role, by its place.
    expect(
      new Set([...pack.missing, ...pack.sent].map(([, , role]) => ROLES[role])),
    ).toEqual(new Set(ROLES));
    const sent = (userId: string) =>
      pack.sent.find(([id]) => id === userId) ?? [];
    // Both sides of the clocks going back read 01:30 on 25 October.
    expect(sent("owner-1").slice(3, 5)).toEqual(["2026-10-25", 90]);
    expect(sent("manager-1").slice(3, 5)).toEqual(["2026-10-25", 90]);
    // A day of the week by its place, and minutes; "24:00" too.
    expect(sent("owner-1")[6]).toEqual([
      [2, 18 * 60, 23 * 60 + 30],
      [2, 8 * 60, 12 * 60],
      [0, 22 * 60, 6 * 60],
      [1, 0, 24 * 60],
    ] satisfies PackedRange[]);
    // A time that isn't HH:MM as its text, a day outside the week as its date.
    expect(sent("manager-1")[6]).toEqual([
      [3, "9:00", 17 * 60],
      ["2026-11-09", 10 * 60, 14 * 60],
      [6, 19 * 60 + 30, 30],
    ] satisfies PackedRange[]);
    // The note and the photo left off from the end while null.
    expect(sent("worker-1")).toHaveLength(7);
    expect(sent("accountant-1")).toHaveLength(7);
    expect(sent("worker-6")).toHaveLength(8);
    expect(sent("worker-6")[7]).toBe("");
    expect(sent("worker-5").slice(7)).toEqual([
      "<script>alert(1)</script>",
      "https://example.com/w5.jpg",
    ]);
    expect(sent("owner-1")[8]).toBe("https://example.com/owner.jpg");
    // Someone missing: the photo left off while null; no phone kept as null.
    const missing = (userId: string) =>
      pack.missing.find(([id]) => id === userId) ?? [];
    expect(missing("worker-2")).toEqual([
      "worker-2",
      "Person worker-2",
      ROLES.indexOf("worker"),
      null,
    ]);
    expect(missing("worker-3")[4]).toBe(
      "https://example.com/w3.jpg?size=96&v=2",
    );
    // Another zone's moments are its own.
    const other = packTeamAnswers(elsewhere());
    expect(other.due).toEqual(["2026-10-29", "18:00"]);
    expect(other.sent[0]?.slice(3, 5)).toEqual(["2026-10-31", 23 * 60 + 59]);
    expect(other.sent[0]?.[6]).toEqual([[6, 7 * 60, 15 * 60]]);
  });

  it("throws on a role or a day's place that isn't there", () => {
    const pack = packTeamAnswers(twin(undefined));
    const copy = () => JSON.parse(JSON.stringify(pack)) as TeamAnswersPack;
    const badRole = copy();
    const first = badRole.missing[0];
    if (!first) throw new Error("no one missing");
    first[2] = ROLES.length;
    expect(() => unpackTeamAnswers(badRole)).toThrow(
      `team answers pack: no role ${ROLES.length}`,
    );
    const badSentRole = copy();
    const sender = badSentRole.sent[0];
    if (!sender) throw new Error("no one sent");
    sender[2] = -1;
    expect(() => unpackTeamAnswers(badSentRole)).toThrow(
      "team answers pack: no role -1",
    );
    const badDay = copy();
    const range = badDay.sent[0]?.[6][0];
    if (!range) throw new Error("no range");
    range[0] = 7;
    expect(() => unpackTeamAnswers(badDay)).toThrow(
      "team answers pack: no day 7",
    );
    const data = twin(undefined);
    const [someone] = data.team.missing;
    if (!someone) throw new Error("no one missing");
    someone.role = "chef" as never;
    expect(() => packTeamAnswers(data)).toThrow(
      "team answers pack: no role chef",
    );
  });

  it("keeps each person of 300 small: at most 175 B an answer and 100 B someone missing", () => {
    // A team of 300 as the measuring's seed has it: ids random, names as
    // "תמר ב׳ 006", 270 sent over 5–7 days, 29 missing, every one with a
    // phone, no notes, no photos, nobody late; the owner owes none.
    let seed = 300;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    const hex = (n: number) =>
      Array.from({ length: n }, () =>
        Math.floor(random() * 16).toString(16),
      ).join("");
    const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
    const firsts = ["תמר", "נועה", "יואב", "אורי", "מאיה", "איתי", "שירה"];
    const families = ["ב׳", "כ׳", "ל׳", "מ׳", "פ׳"];
    const week = weekOf(
      "2026-12-06",
      "2026-12-02T16:00:00.000Z",
      ISRAEL_TIME_ZONE,
    );
    const members: TeamMember[] = Array.from({ length: 300 }, (_, i) => ({
      userId: uuid(),
      name: `${firsts[i % firsts.length]} ${families[i % families.length]} ${String(i + 1).padStart(3, "0")}`,
      phone: `+9725${String(10_000_000 + i).padStart(8, "0")}`,
      role: i === 0 ? "owner" : i < 10 ? "manager" : "worker",
      photo: null,
      addressForm: null,
    }));
    const hours = [
      ["07:00", "15:00"],
      ["15:00", "23:00"],
      ["09:00", "17:00"],
      ["17:00", "01:00"],
    ] as const;
    const answers: AvailabilityAnswer[] = members
      .slice(1, 271)
      .map((person) => {
        const days = 5 + Math.floor(random() * 3);
        return {
          userId: person.userId,
          note: null,
          updatedAt: new Date(
            Date.parse("2026-11-30T06:00:00.000Z") +
              Math.floor(random() * 3 * 86_400_000),
          ).toISOString(),
          ranges: week.dates.slice(0, days).map((day) => {
            const [start, end] =
              hours[Math.floor(random() * hours.length)] ?? hours[0];
            return { day, start, end };
          }),
        };
      });
    const data = dataOf(week, members, answers);
    expect(data.team.counts).toEqual({ sent: 270, missing: 29 });
    const pack = packTeamAnswers(data);
    const bytes = (value: unknown) =>
      Buffer.byteLength(JSON.stringify(value), "utf8");
    const perSent = (bytes(pack.sent) - 2) / pack.sent.length;
    const perMissing = (bytes(pack.missing) - 2) / pack.missing.length;
    expect(perSent).toBeLessThanOrEqual(175);
    expect(perMissing).toBeLessThanOrEqual(100);
    expect(Math.max(...pack.sent.map(bytes))).toBeLessThanOrEqual(175);
    expect(Math.max(...pack.missing.map(bytes))).toBeLessThanOrEqual(100);
    // About 49 KB in all (±10%), the plan's model.
    expect(bytes(pack)).toBeLessThan(56 * 1024);
  });
});
