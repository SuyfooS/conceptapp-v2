import type { FileTag } from "@domain/file-holders";
import type { InviteState, Team } from "@domain/team";
import type { ListsEvery } from "../clock/pay/pay-pack";

/*
 * The team as /team sends it to the browser (the heavy pages, step 4): one
 * compact copy, which its one client part reads back once and draws the
 * phone's and the tablet's lists and the desktop's table from. Each member
 * and each invite once, positional; each role as the server says it, in the
 * business's words (`roleLabel`), written once and named by its place. What
 * the viewer may do with an invite is worked out on the server with the
 * screen's own rules and sent as bits, never the rules themselves. The order
 * is the server's (`buildTeam`, which sorts by name in Hebrew), kept exactly:
 * the browser never sorts. Never packed, as nothing in the browser draws it:
 * the form of address, a named role's id or the archived flag (only its bit),
 * when an invite runs out, whether its link is pending, anyone's permissions,
 * the roles only an owner gives, the business's named roles, or the viewer.
 * Ids are kept as they are (the twin's are slugs, not uuids). Pure, for the
 * server and the browser alike. A new required field of a shown member or
 * invite fails the typecheck in unpack's typed objects; a new optional one
 * doesn't, and is dropped until packed here.
 */

/** An invite's state, by its place here. Every `InviteState` must be listed. */
export const INVITE_STATES = [
  "pending",
  "open",
  "expired",
] as const satisfies readonly InviteState[];
const _everyState: ListsEvery<typeof INVITE_STATES, InviteState> = true;

/**
 * A member's file tags (`fileFilterTags`, worked out on the server), as bits
 * by place, read back in this order. Every `FileTag` must be listed.
 */
export const FILE_TAGS = [
  "missing",
  "form101",
] as const satisfies readonly FileTag[];
const _everyTag: ListsEvery<typeof FILE_TAGS, FileTag> = true;

/** The viewer makes the invite a link, new or its first (team-view's `resendable`). */
export const SENDS = 1;
/** The viewer deletes the invite (`canCancelInvite(viewer, role)`). */
export const CANCELS = 2;
/** The named role it gives was removed since (team-view's `roleGone`). */
export const ROLE_GONE = 4;

/**
 * A member: their number in E.164 (null for none), their role by its place
 * in `labels`, their file tags as bits by place in FILE_TAGS, and their
 * photo, left off while null.
 */
export type PackedMember = [
  userId: string,
  name: string | null,
  phone: string | null,
  label: number,
  tags: number,
  photo?: string,
];

/**
 * An invite: its number in E.164, its role by place in `labels`, its state
 * by place in INVITE_STATES, and what the viewer may do with it as bits
 * (SENDS, CANCELS, ROLE_GONE).
 */
export type PackedInvite = [
  id: string,
  name: string | null,
  phone: string,
  label: number,
  state: number,
  can: number,
];

/** The team, packed (`packPeople`). `labels`: each role as the server said it, once. */
export type PeoplePack = {
  labels: string[];
  members: PackedMember[];
  invites: PackedInvite[];
};

/** A member as the screen draws them. */
export type ShownMember = {
  userId: string;
  name: string | null;
  phone: string | null;
  /** Their role as the server says it (`roleLabel`). */
  label: string;
  /** The filter's choices their file shows under, in FILE_TAGS order. */
  tags: FileTag[];
  photo: string | null;
};

/** An invite as the screen draws it, with what the viewer may do with it. */
export type ShownInvite = {
  id: string;
  name: string | null;
  phone: string;
  label: string;
  state: InviteState;
  sends: boolean;
  cancels: boolean;
  roleGone: boolean;
};

/** The team read back: what every shape draws, counted as `buildTeam` counts. */
export type People = {
  members: ShownMember[];
  invites: ShownInvite[];
  counts: Team["counts"];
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

const flag = (on: boolean, bit: number) => (on ? bit : 0);
const has = (bits: number, bit: number) => (bits & bit) !== 0;

/** The team in one compact copy, in its order. */
export function packPeople(input: {
  members: readonly ShownMember[];
  invites: readonly ShownInvite[];
}): PeoplePack {
  const labels: string[] = [];
  const label = (text: string) => {
    const at = labels.indexOf(text);
    if (at >= 0) return at;
    labels.push(text);
    return labels.length - 1;
  };
  const members = input.members.map((m): PackedMember => {
    const tags = m.tags.reduce(
      (bits, tag) => bits | (1 << placeOf(FILE_TAGS, tag, "file tag")),
      0,
    );
    const packed: PackedMember = [
      m.userId,
      m.name,
      m.phone,
      label(m.label),
      tags,
    ];
    if (m.photo !== null) packed.push(m.photo);
    return packed;
  });
  const invites = input.invites.map(
    (i): PackedInvite => [
      i.id,
      i.name,
      i.phone,
      label(i.label),
      placeOf(INVITE_STATES, i.state, "invite state"),
      flag(i.sends, SENDS) |
        flag(i.cancels, CANCELS) |
        flag(i.roleGone, ROLE_GONE),
    ],
  );
  return { labels, members, invites };
}

/** The team read back: typed objects in the pack's order, and its counts. */
export function unpackPeople(pack: PeoplePack): People {
  const members = pack.members.map(
    ([userId, name, phone, label, tags, photo]): ShownMember => {
      if (tags >> FILE_TAGS.length !== 0) {
        throw new Error(`team pack: no file tag in ${tags}`);
      }
      return {
        userId,
        name,
        phone,
        label: atPlace(pack.labels, label, "label"),
        tags: FILE_TAGS.filter((_, at) => has(tags, 1 << at)),
        photo: photo ?? null,
      };
    },
  );
  const invites = pack.invites.map(
    ([id, name, phone, label, state, can]): ShownInvite => ({
      id,
      name,
      phone,
      label: atPlace(pack.labels, label, "label"),
      state: atPlace(INVITE_STATES, state, "invite state"),
      sends: has(can, SENDS),
      cancels: has(can, CANCELS),
      roleGone: has(can, ROLE_GONE),
    }),
  );
  const counted = (state: InviteState) =>
    invites.filter((i) => i.state === state).length;
  return {
    members,
    invites,
    counts: {
      members: members.length,
      open: counted("open"),
      expired: counted("expired"),
      pending: counted("pending"),
    },
  };
}
