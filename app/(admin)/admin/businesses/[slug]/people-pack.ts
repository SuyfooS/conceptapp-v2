import type { SetupPerson } from "@db/admin";
import { ROLES } from "@domain/modules";
import type { ListsEvery } from "@/app/(app)/clock/pay/pay-pack";

/*
 * A business's people as the console's page sends them to the browser (the
 * heavy pages, step 5, F3's pattern): one compact copy that its one client
 * part reads back, in place of every row drawn on the server once per shape
 * and sent again as a tree. Members and invites apart, each in the order the
 * page read them; admin_business lists every member before every invite
 * (`order by p.place`), so drawing the members and then the invites is
 * today's order. Positional, as every field is on every row. Nothing is
 * worked out here: names, numbers (E.164) and ids stay the strings they
 * were. `expiresAt` is not sent: the screen never reads it. A new field of
 * SetupPerson that the screen draws is dropped here until it is packed,
 * which the round-trip tests catch once a fixture has it. Pure, for the
 * server and the browser alike.
 */

type InviteStatus = Exclude<SetupPerson["status"], "member">;

/**
 * An invite's status, by its place here. Every status but "member" must be
 * listed: `_everyStatus` below fails the typecheck until it is (packing an
 * invite of an unlisted one would throw), and `_everyRole` the same for a
 * role ROLES doesn't list.
 */
export const INVITE_STATUSES = [
  "invited",
  "pending",
  "expired",
] as const satisfies readonly InviteStatus[];
const _everyStatus: ListsEvery<typeof INVITE_STATUSES, InviteStatus> = true;
const _everyRole: ListsEvery<typeof ROLES, SetupPerson["role"]> = true;

/**
 * A member: their name ("" when nobody wrote one), role (a place in ROLES),
 * number or null, and, when they have one, their page after `pages`. Three
 * entries without a page: never an `undefined` that React would send.
 */
export type PackedMember =
  | [name: string, role: number, phone: string | null]
  | [name: string, role: number, phone: string | null, page: string];

/**
 * An invite: its id (the row's key and the action's argument), name, role
 * (a place in ROLES), number or null, and status (a place in
 * INVITE_STATUSES).
 */
export type PackedInvite = [
  inviteId: string,
  name: string,
  role: number,
  phone: string | null,
  status: number,
];

/** The people, packed (`packPeople`), each group in the order it came. */
export type PeoplePack = {
  /**
   * What every member's page starts with: the first page's folder, "" when
   * the pages share none, null when nobody has one.
   */
  pages: string | null;
  members: PackedMember[];
  invites: PackedInvite[];
};

/** A row as the client part draws it: an invite never has a page. */
export type PersonShown = Pick<
  SetupPerson,
  "name" | "phone" | "role" | "status" | "inviteId"
> & { href: string | null };

/** A value's place in its list; a value the list doesn't hold is a mistake, never a guess. */
function placeOf<T>(list: readonly T[], value: T, what: string): number {
  const index = list.indexOf(value);
  if (index < 0) throw new Error(`people pack: no ${what} ${String(value)}`);
  return index;
}

/** The value at a place in its list, which must be there. */
function atPlace<T>(list: readonly T[], index: number, what: string): T {
  const value = list[index];
  if (value === undefined) throw new Error(`people pack: no ${what} ${index}`);
  return value;
}

/** Up to and including the last "/": "" for an href with none. */
const folderOf = (href: string) => href.slice(0, href.lastIndexOf("/") + 1);

/**
 * The people, packed for the browser: a person with no invite is a member
 * (whose status must be "member"), anyone else an invite (whose status must
 * not be). `personHref` is asked once for each member and never for an
 * invite, and what it answers comes back exactly: `pages` is the first
 * page's folder when every page is in it, each member's page the rest of
 * theirs; else "" and whole pages, so no link is ever lost.
 */
export function packPeople(
  people: readonly SetupPerson[],
  personHref?: (person: SetupPerson) => string | null,
): PeoplePack {
  const members: { name: string; role: number; phone: string | null }[] = [];
  const hrefs: (string | null)[] = [];
  const invites: PackedInvite[] = [];
  for (const person of people) {
    const role = placeOf(ROLES, person.role, "role");
    if (person.inviteId === null) {
      if (person.status !== "member") {
        throw new Error(`people pack: a member ${person.status}`);
      }
      members.push({ name: person.name, role, phone: person.phone });
      hrefs.push(personHref?.(person) ?? null);
    } else {
      if (person.status === "member") {
        throw new Error(`people pack: an invite member ${person.inviteId}`);
      }
      invites.push([
        person.inviteId,
        person.name,
        role,
        person.phone,
        placeOf(INVITE_STATUSES, person.status, "status"),
      ]);
    }
  }
  const first = hrefs.find((href): href is string => href !== null);
  const folder = first === undefined ? null : folderOf(first);
  const pages =
    folder === null
      ? null
      : hrefs.every((href) => href === null || href.startsWith(folder))
        ? folder
        : "";
  return {
    pages,
    members: members.map(({ name, role, phone }, i): PackedMember => {
      const href = hrefs[i] ?? null;
      return href === null || pages === null
        ? [name, role, phone]
        : [name, role, phone, href.slice(pages.length)];
    }),
    invites,
  };
}

/**
 * The people as they were packed, each group in its order: a member's page
 * is `pages` and theirs. Throws on a page with no `pages`, and on a role or
 * status with no place.
 */
export function unpackPeople(pack: PeoplePack): {
  members: PersonShown[];
  invites: PersonShown[];
} {
  return {
    members: pack.members.map(([name, role, phone, page]): PersonShown => {
      if (page !== undefined && pack.pages === null) {
        throw new Error("people pack: a page with no pages");
      }
      return {
        name,
        phone,
        role: atPlace(ROLES, role, "role"),
        status: "member",
        inviteId: null,
        href: page === undefined ? null : `${pack.pages}${page}`,
      };
    }),
    invites: pack.invites.map(
      ([inviteId, name, role, phone, status]): PersonShown => ({
        name,
        phone,
        role: atPlace(ROLES, role, "role"),
        status: atPlace(INVITE_STATUSES, status, "status"),
        inviteId,
        href: null,
      }),
    ),
  };
}
