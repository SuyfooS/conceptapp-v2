import type { ConfirmRow } from "@domain/time-clock";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  demoManyToConfirm,
  demoTeamHours,
} from "@/app/design/shell/clock/team/data";
import type { ListsEvery } from "../pay/pay-pack";
import {
  CONFIRM_WHATS,
  packTeamPeople,
  packToConfirm,
  type ToConfirmPack,
  toConfirmOf,
  unpackTeamPeople,
  unpackToConfirm,
} from "./team-pack";
import type { EntryToConfirm, TeamHoursData } from "./team-types";

// The team's hours as /clock/team sends them to the browser (the heavy
// pages, step 2): the entries waiting for approval and the month's people,
// each one compact copy that reads back to exactly what the server worked
// out, in its order, each person a waiting entry names listed once. The
// card's list keeps its identity while its pack does (`toConfirmOf`), which
// the approvals that stay gone and a refusal tied to its list rest on.

const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

const count = (text: string, part: string) => text.split(part).length - 1;

const uuid = (block: string, n: number) =>
  `71000000-${block}-4000-a000-${String(n).padStart(12, "0")}`;

/** Every edge the waiting entries' pack has a rule for. */
const EDGE: EntryToConfirm[] = [
  {
    entryId: "68000000-0000-4000-a000-000000000901",
    userId: "a",
    // Quotes, a backslash, a leading dollar, markup and a geresh.
    name: '$1 "נועה" \\ <b>&amp; ב׳',
    date: "2026-10-31",
    what: "in",
    time: "09:14",
  },
  {
    entryId: "68000000-0000-4000-a000-000000000902",
    userId: uuid("0000", 7),
    name: null,
    date: "2026-11-01",
    what: "both",
    time: "16:00–23:42",
  },
  // The first person's again, apart from their first.
  {
    entryId: "68000000-0000-4000-a000-000000000903",
    userId: "a",
    name: '$1 "נועה" \\ <b>&amp; ב׳',
    date: "2026-11-02",
    what: "out",
    time: "23:10",
  },
  {
    entryId: "68000000-0000-4000-a000-000000000904",
    userId: "$shiran",
    name: "$$ שירן & <i>",
    date: "2026-11-03",
    what: "self",
    time: "08:00",
  },
  // `both` with only its arrival's time (no departure yet).
  {
    entryId: "68000000-0000-4000-a000-000000000905",
    userId: uuid("0000", 7),
    name: null,
    date: "2026-11-04",
    what: "both",
    time: "16:00",
  },
];

const SETS: [string, EntryToConfirm[]][] = [
  ["the twin's", demoTeamHours.toConfirm],
  ["the twin's eight", demoManyToConfirm],
  ["every edge", EDGE],
  ["none", []],
];

/** 599 entries over 264 people, oldest first, as the shift lead's at 300. */
function atThreeHundred(): EntryToConfirm[] {
  const firsts = ["תמר", "נועם", "סמאח", "יוסף", "חן", "לינוי"];
  const whats = ["in", "out", "both"] as const;
  return Array.from({ length: 599 }, (_, n): EntryToConfirm => {
    const person = n % 264;
    const what = whats[n % whats.length] ?? "in";
    // 399 in November, 200 in December.
    const date =
      n < 399
        ? `2026-11-${String(1 + Math.floor(n / 14)).padStart(2, "0")}`
        : `2026-12-${String(1 + Math.floor((n - 399) / 40)).padStart(2, "0")}`;
    return {
      entryId: uuid("0010", n + 1),
      userId: uuid("0000", person + 100),
      name: `${firsts[person % firsts.length]} ב׳ ${String(person + 100).padStart(3, "0")}`,
      date,
      what,
      time: what === "both" ? "16:00–23:42" : "09:14",
    };
  });
}

describe("the entries waiting, packed", () => {
  it("lists every what an entry can wait on", () => {
    expectTypeOf<
      ListsEvery<typeof CONFIRM_WHATS, ConfirmRow["what"]>
    >().toEqualTypeOf<true>();
    expect(new Set(CONFIRM_WHATS).size).toBe(CONFIRM_WHATS.length);
  });

  it("read back to exactly what the server worked out, in their order", () => {
    for (const [what, rows] of SETS) {
      const pack = packToConfirm(rows);
      expect(unpackToConfirm(pack), what).toEqual(rows);
      // As the browser gets it: through JSON.
      const sent = JSON.parse(JSON.stringify(pack)) as ToConfirmPack;
      expect(unpackToConfirm(sent), what).toEqual(rows);
      expect(
        unpackToConfirm(pack).map((row) => row.entryId),
        what,
      ).toEqual(rows.map((row) => row.entryId));
    }
    expect(packToConfirm([])).toEqual({ people: [], entries: [] });
  });

  it("names each person once, however many of theirs wait, in the order they first appear", () => {
    for (const [what, rows] of [...SETS, ["300", atThreeHundred()] as const]) {
      const pack = packToConfirm(rows);
      const json = JSON.stringify(pack);
      const people = [...new Set(rows.map((row) => row.userId))];
      expect(
        pack.people.map(([userId]) => userId),
        what,
      ).toEqual(people);
      for (const userId of people) {
        expect(count(json, JSON.stringify(userId)), `${what} ${userId}`).toBe(
          1,
        );
      }
    }
    // The first person's two entries, apart in the list, point to one place.
    const pack = packToConfirm(EDGE);
    expect(pack.entries.map(([, person]) => person)).toEqual([0, 1, 0, 2, 1]);
    expect(pack.people).toHaveLength(3);
  });

  it("refuses a what or a person the pack doesn't hold, never guessing", () => {
    const pack = packToConfirm(EDGE);
    const [first] = pack.entries;
    if (!first) throw new Error("entries");
    const withEntry = (entry: ToConfirmPack["entries"][number]) => ({
      ...pack,
      entries: [entry],
    });
    expect(() =>
      unpackToConfirm(withEntry([first[0], first[1], first[2], 4, first[4]])),
    ).toThrow(/no what 4/);
    expect(() =>
      unpackToConfirm(withEntry([first[0], first[1], first[2], -1, first[4]])),
    ).toThrow(/no what -1/);
    expect(() =>
      unpackToConfirm(withEntry([first[0], 3, first[2], first[3], first[4]])),
    ).toThrow(/no person 3/);
    expect(() =>
      packToConfirm([
        { ...(EDGE[0] as EntryToConfirm), what: "later" as never },
      ]),
    ).toThrow(/no what later/);
  });

  it("reads a pack back once: the same list for it, another for an equal pack", () => {
    // What clears the card's approvals and retires a refusal: a list read
    // again is a new pack, even with the same entries.
    const pack = packToConfirm(demoTeamHours.toConfirm);
    const rows = toConfirmOf(pack);
    expect(toConfirmOf(pack)).toBe(rows);
    expect(rows).toEqual(demoTeamHours.toConfirm);
    const again = packToConfirm(demoTeamHours.toConfirm);
    expect(again).toEqual(pack);
    expect(toConfirmOf(again)).not.toBe(rows);
    expect(toConfirmOf(again)).toEqual(rows);
    expect(toConfirmOf(pack)).toBe(rows);
  });

  it("keeps the shift lead's 599 at 300 to about 104 bytes an entry", () => {
    const rows = atThreeHundred();
    const pack = packToConfirm(rows);
    expect(pack.people).toHaveLength(264);
    expect(pack.entries).toHaveLength(599);
    expect(unpackToConfirm(pack)).toEqual(rows);
    expect(bytes(pack) / rows.length).toBeLessThanOrEqual(110);
    // Against the rows as they were, whole: well under them.
    expect(bytes(pack)).toBeLessThan(bytes(rows) * 0.6);
  });
});

type TeamPerson = TeamHoursData["people"][number];

/** The twin's people, and someone for each edge the people's pack has. */
const PEOPLE: TeamPerson[] = [
  ...demoTeamHours.people,
  {
    userId: uuid("0000", 9),
    name: "דנה לוי",
    former: true,
    minutes: 375,
    shifts: 1,
    breakMinutes: 15,
  },
  {
    userId: uuid("0000", 10),
    name: null,
    former: false,
    minutes: 0,
    shifts: 0,
    breakMinutes: 0,
  },
  {
    userId: "$x",
    name: '"$1" \\ <b>&amp; ב׳',
    former: true,
    minutes: 0,
    shifts: 0,
    breakMinutes: 0,
  },
];

describe("the month's people, packed", () => {
  it("read back to exactly what the server worked out, in their order", () => {
    for (const people of [demoTeamHours.people, PEOPLE, []]) {
      const pack = packTeamPeople(people);
      expect(unpackTeamPeople(pack)).toEqual(people);
      expect(
        unpackTeamPeople(JSON.parse(JSON.stringify(pack)) as typeof pack),
      ).toEqual(people);
    }
    expect(packTeamPeople(PEOPLE).map(([, , former]) => former)).toEqual([
      ...demoTeamHours.people.map(() => 0),
      1,
      0,
      1,
    ]);
  });

  it("keeps 300 people to about 77 bytes each", () => {
    const firsts = ["תמר", "נועם", "סמאח", "יוסף", "חן", "לינוי"];
    const people = Array.from(
      { length: 300 },
      (_, n): TeamPerson => ({
        userId: uuid("0000", n + 100),
        name: `${firsts[n % firsts.length]} ב׳ ${String(n + 100).padStart(3, "0")}`,
        former: n % 40 === 0,
        // A full month: about 160 hours, 22 shifts, 30 minutes of breaks each.
        minutes: 9_000 + n * 7,
        shifts: 20 + (n % 5),
        breakMinutes: 600 + (n % 60),
      }),
    );
    const pack = packTeamPeople(people);
    expect(unpackTeamPeople(pack)).toEqual(people);
    expect(bytes(pack) / people.length).toBeLessThanOrEqual(85);
  });
});
