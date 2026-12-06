import type { ConfirmRow } from "@domain/time-clock";
import type { ListsEvery } from "../pay/pay-pack";
import type { EntryToConfirm, TeamHoursData } from "./team-types";

/*
 * The team's hours as the screen sends them to the browser (the heavy pages,
 * step 2, F3's pattern): the entries waiting for approval and the month's
 * people, each one compact copy that its one client part reads back. Two
 * packs, not one shared, so nothing depends on React sending a shared object
 * once. Positional, as every field is on every row; each person a waiting
 * entry names is listed once, however many of theirs wait. Nothing is worked
 * out here: dates, times and ids stay the strings they were (the demo's
 * people are slugs, not uuids), and every number is the server's own. Pure,
 * for the server and the browser alike. A new required field of a waiting
 * entry or of a person fails the typecheck in unpack's typed objects; a new
 * optional one doesn't, and is dropped until packed here, which the
 * round-trip tests catch once a fixture has it.
 */

/**
 * What waits on an entry, by its place here. Every `ConfirmRow["what"]` must
 * be listed: `_everyWhat` below fails the typecheck until it is (packing an
 * entry of an unlisted one would throw).
 */
export const CONFIRM_WHATS = [
  "in",
  "out",
  "both",
  "self",
] as const satisfies readonly ConfirmRow["what"][];
const _everyWhat: ListsEvery<typeof CONFIRM_WHATS, ConfirmRow["what"]> = true;

/** Someone a waiting entry names: once, however many of theirs wait. */
export type PackedWaitingPerson = [userId: string, name: string | null];

/**
 * One entry: its uuid (the action's argument and `data-confirm-target`),
 * whose (a place in `people`), its business day `YYYY-MM-DD`, what waits (a
 * place in `CONFIRM_WHATS`) and the time as `confirmRowOf` said it.
 */
export type PackedWaiting = [
  entryId: string,
  person: number,
  date: string,
  what: number,
  time: string,
];

/** The entries waiting, packed (`packToConfirm`), oldest first as they came. */
export type ToConfirmPack = {
  people: PackedWaitingPerson[];
  entries: PackedWaiting[];
};

/** A value's place in its list; a value the list doesn't hold is a mistake, never a guess. */
function placeOf<T>(list: readonly T[], value: T, what: string): number {
  const index = list.indexOf(value);
  if (index < 0) throw new Error(`team pack: no ${what} ${String(value)}`);
  return index;
}

/** The value at a place in its list, which must be there. */
function atPlace<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) throw new Error(`team pack: no ${what} ${index}`);
  return value;
}

/**
 * The entries waiting, packed for the browser in their order: each person
 * listed once, in the order they first appear, named as their first entry
 * names them (the server names every entry of theirs alike, `nameOf`).
 */
export function packToConfirm(rows: readonly EntryToConfirm[]): ToConfirmPack {
  const people: PackedWaitingPerson[] = [];
  const places = new Map<string, number>();
  const entries = rows.map((row): PackedWaiting => {
    let person = places.get(row.userId);
    if (person === undefined) {
      person = people.length;
      places.set(row.userId, person);
      people.push([row.userId, row.name]);
    }
    return [
      row.entryId,
      person,
      row.date,
      placeOf(CONFIRM_WHATS, row.what, "what"),
      row.time,
    ];
  });
  return { people, entries };
}

/** The entries waiting as they were packed, in their order. Throws on an unknown `what` or person. */
export function unpackToConfirm(pack: ToConfirmPack): EntryToConfirm[] {
  return pack.entries.map(([entryId, person, date, what, time]) => {
    const [userId, name] = atPlace(pack.people, person, "person");
    return {
      entryId,
      userId,
      name,
      date,
      what: atPlace(CONFIRM_WHATS, what, "what"),
      time,
    };
  });
}

const readBack = new WeakMap<ToConfirmPack, EntryToConfirm[]>();

/**
 * `unpackToConfirm`, read once a pack: the same list for the same pack, kept
 * here and not in a memo, which React may drop. So the list's identity is
 * the pack's, which changes only when the page is read again (the confirm
 * action's `refresh()`, `RefreshOnReturn`, a navigation): exactly what the
 * list meant as the card's prop until now. The card's approvals stay gone
 * until that list changes, and a refusal is said while its list is the one
 * drawn (`refusalNow`); a pack cloned or packed again in the browser would
 * quietly break both. On the server it holds only the request's own packs,
 * which go with it.
 */
export function toConfirmOf(pack: ToConfirmPack): EntryToConfirm[] {
  const known = readBack.get(pack);
  if (known) return known;
  const rows = unpackToConfirm(pack);
  readBack.set(pack, rows);
  return rows;
}

type TeamPerson = TeamHoursData["people"][number];

/** One person of the month, in the list's order: `former` 1 for someone who left. */
export type PackedTeamPerson = [
  userId: string,
  name: string | null,
  former: 0 | 1,
  minutes: number,
  shifts: number,
  breakMinutes: number,
];

/** The month's people, packed (`packTeamPeople`), in the list's order. */
export type TeamPeoplePack = PackedTeamPerson[];

/** The month's people, packed for the browser, in their order. */
export function packTeamPeople(people: readonly TeamPerson[]): TeamPeoplePack {
  return people.map((person) => [
    person.userId,
    person.name,
    person.former ? 1 : 0,
    person.minutes,
    person.shifts,
    person.breakMinutes,
  ]);
}

/** The month's people as they were packed, in their order. */
export function unpackTeamPeople(pack: TeamPeoplePack): TeamPerson[] {
  return pack.map(([userId, name, former, minutes, shifts, breakMinutes]) => ({
    userId,
    name,
    former: former === 1,
    minutes,
    shifts,
    breakMinutes,
  }));
}
