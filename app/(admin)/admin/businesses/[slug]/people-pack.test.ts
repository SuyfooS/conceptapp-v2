import type { SetupPerson } from "@db/admin";
import { ROLES } from "@domain/modules";
import { describe, expect, it, vi } from "vitest";
import { demoPersonHref } from "@/app/design/console/businesses/[slug]/people/[person]/demo-people";
import { setups } from "@/app/design/console/data";
import {
  INVITE_STATUSES,
  type PeoplePack,
  type PersonShown,
  packPeople,
  unpackPeople,
} from "./people-pack";

// A business's people as the console's page sends them (the heavy pages,
// step 5): one compact copy, members and invites apart, read back exactly,
// with each member's page after the folder they share. Made-up people
// only: uuids, numbers and names built here, none of the test business's.

/** A made-up uuid, by number. */
const uuid = (n: number) =>
  `73000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** A made-up mobile number in E.164, by number. */
const number = (n: number) => `+97252555${String(n).padStart(4, "0")}`;
/** A made-up name of two words, built from letters here. */
const nameOf = (i: number) => {
  const letter = (k: number) => String.fromCharCode(0x5d0 + (k % 27));
  return `${letter(i).repeat(4)} ${letter(i + 7).repeat(5)}`;
};

const FOLDER = "/admin/businesses/shop/people/";
const EXPIRES = "2026-12-20T09:00:00+02:00";

const member = (i: number, over: Partial<SetupPerson> = {}): SetupPerson => ({
  name: nameOf(i),
  phone: number(i),
  role: "worker",
  status: "member",
  inviteId: null,
  expiresAt: null,
  ...over,
});

const invite = (i: number, over: Partial<SetupPerson> = {}): SetupPerson => ({
  name: nameOf(i),
  phone: number(i),
  role: "worker",
  status: "invited",
  inviteId: uuid(i),
  expiresAt: EXPIRES,
  ...over,
});

/** What the client part reads back for a person. */
const shown = (
  person: SetupPerson,
  href: string | null = null,
): PersonShown => ({
  name: person.name,
  phone: person.phone,
  role: person.role,
  status: person.status,
  inviteId: person.inviteId,
  href,
});

/**
 * A business as admin_business lists it: its members (one of each role, one
 * with no name, one with no number), then its invites (each status, an
 * owner's waiting for its first link and one that ran out, one with no
 * name, one with no number).
 */
const members = [
  member(1, { role: "owner" }),
  member(2, { role: "manager" }),
  member(3, { name: "" }),
  member(4, { phone: null }),
  member(5, { role: "accountant" }),
];
const invites = [
  invite(11, { role: "owner", status: "pending" }),
  invite(12, { role: "manager", status: "pending" }),
  invite(13),
  invite(14, { name: "" }),
  invite(15, { phone: null }),
  invite(16, { role: "owner", status: "expired" }),
  invite(17, { status: "expired" }),
];
const people = [...members, ...invites];

/** As the real page answers: a member's page by their number; none without one. */
const pageOf = (person: SetupPerson) =>
  person.status === "member" && person.phone
    ? `${FOLDER}${uuid(Number(person.phone.slice(-4)))}`
    : null;

const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

describe("packPeople and unpackPeople", () => {
  it("read back every person as they were, members then invites, each in its order", () => {
    const pack = packPeople(people, pageOf);
    const back = unpackPeople(pack);
    expect(back.members).toEqual(members.map((p) => shown(p, pageOf(p))));
    expect(back.invites).toEqual(invites.map((p) => shown(p)));
    // admin_business lists every member first: together they are the list.
    expect([...back.members, ...back.invites]).toEqual(
      people.map((p) => shown(p, pageOf(p))),
    );
    // Every role and every status went through.
    expect(new Set(people.map((p) => p.role))).toEqual(new Set(ROLES));
    expect(new Set(invites.map((p) => p.status))).toEqual(
      new Set(INVITE_STATUSES),
    );
    // As the browser receives it, through JSON, the same.
    const sent = JSON.parse(JSON.stringify(pack)) as PeoplePack;
    expect(sent).toEqual(pack);
    expect(unpackPeople(sent)).toEqual(back);
  });

  it("reads back names and ids with quotes, backslashes and a leading $, through JSON", () => {
    // React's flight writes a string that starts with $ as $$…: whatever
    // reaches the browser, the pack itself never changes a string.
    const odd = '"$1" \\ <b>&amp; ב׳';
    const listed = [
      member(21, { name: odd }),
      member(22, { name: "$leading" }),
      member(23, { name: "$$" }),
      invite(24, { name: odd, inviteId: "$x" }),
      invite(25, { name: "$leading", inviteId: '"$1" \\' }),
    ];
    const pack = packPeople(listed, pageOf);
    const sent = JSON.parse(JSON.stringify(pack)) as PeoplePack;
    expect(sent).toEqual(pack);
    expect(unpackPeople(sent).members).toEqual(
      listed.slice(0, 3).map((p) => shown(p, pageOf(p))),
    );
    expect(unpackPeople(sent).invites).toEqual(
      listed.slice(3).map((p) => shown(p)),
    );
    expect(unpackPeople(sent).invites.map((p) => p.inviteId)).toEqual([
      "$x",
      '"$1" \\',
    ]);
  });

  it("draws the members first and keeps each group's order, were the list ever mixed", () => {
    const mixed = [
      invites[0],
      members[0],
      invites[1],
      members[1],
      members[2],
      invites[2],
    ].filter((p) => p !== undefined);
    const back = unpackPeople(packPeople(mixed, pageOf));
    expect(back.members.map((p) => p.phone)).toEqual(
      [members[0], members[1], members[2]].map((p) => p?.phone),
    );
    expect(back.invites.map((p) => p.inviteId)).toEqual(
      [invites[0], invites[1], invites[2]].map((p) => p?.inviteId),
    );
  });

  it("reads back each of the twin's businesses, with their pages", () => {
    for (const [slug, { business }] of Object.entries(setups)) {
      const href = (person: SetupPerson) => demoPersonHref(slug, person);
      const pack = packPeople(business.people, href);
      const back = unpackPeople(pack);
      expect([...back.members, ...back.invites], slug).toEqual(
        business.people.map((p) => shown(p, href(p))),
      );
      const listed = business.people.filter((p) => p.status === "member");
      expect(pack.pages, slug).toBe(
        listed.length > 0 ? `/design/console/businesses/${slug}/people/` : null,
      );
    }
    // The restaurant's three members are pages 0 to 2 of its folder.
    const restaurant = setups["demo-restaurant"]?.business.people ?? [];
    const pack = packPeople(restaurant, (p) =>
      demoPersonHref("demo-restaurant", p),
    );
    expect(pack.members.map((m) => m[3])).toEqual(["0", "1", "2"]);
    expect(pack.invites.map((i) => i[0])).toEqual(["invite-1", "invite-2"]);
  });

  describe("pages", () => {
    it("are the folder every page is in, and each page the rest", () => {
      const pack = packPeople(people, pageOf);
      expect(pack.pages).toBe(FOLDER);
      expect(pack.members.map((m) => m[3])).toEqual([
        uuid(1),
        uuid(2),
        uuid(3),
        undefined,
        uuid(5),
      ]);
    });

    it("are the first page's folder, when an earlier member has none", () => {
      const listed = [member(4, { phone: null }), member(6), member(7)];
      const pack = packPeople(listed, pageOf);
      expect(pack.pages).toBe(FOLDER);
      expect(pack.members).toEqual([
        [nameOf(4), ROLES.indexOf("worker"), null],
        [nameOf(6), ROLES.indexOf("worker"), number(6), uuid(6)],
        [nameOf(7), ROLES.indexOf("worker"), number(7), uuid(7)],
      ]);
    });

    it("are empty when the pages share no folder, and each page whole", () => {
      const elsewhere = "/admin/businesses/other/people/x";
      const href = (person: SetupPerson) =>
        person === members[1] ? elsewhere : pageOf(person);
      const pack = packPeople(people, href);
      expect(pack.pages).toBe("");
      expect(pack.members[0]?.[3]).toBe(`${FOLDER}${uuid(1)}`);
      expect(pack.members[1]?.[3]).toBe(elsewhere);
      expect(unpackPeople(pack).members).toEqual(
        members.map((p) => shown(p, href(p))),
      );
    });

    it("are empty for a page with no folder, which comes back whole", () => {
      for (const odd of ["page", ""]) {
        const href = (person: SetupPerson) =>
          person === members[0] ? odd : pageOf(person);
        const pack = packPeople(members, href);
        expect(pack.pages, odd).toBe("");
        expect(unpackPeople(pack).members, odd).toEqual(
          members.map((p) => shown(p, href(p))),
        );
      }
    });

    it("are null with no page at all, every member three entries long", () => {
      for (const pack of [packPeople(people), packPeople(people, () => null)]) {
        expect(pack.pages).toBeNull();
        for (const packed of pack.members) expect(packed).toHaveLength(3);
        expect(unpackPeople(pack).members).toEqual(
          members.map((p) => shown(p)),
        );
      }
    });

    it("never leave an undefined in a member without one", () => {
      const pack = packPeople(people, pageOf);
      const withoutPage = pack.members[3];
      expect(withoutPage).toEqual([nameOf(4), ROLES.indexOf("worker"), null]);
      expect(withoutPage).toHaveLength(3);
      // An undefined would come back from JSON as null.
      expect(JSON.parse(JSON.stringify(pack))).toEqual(pack);
      expect(JSON.stringify(pack)).not.toContain(",null,null]");
      expect(JSON.stringify(pack.members[3])).toBe(
        JSON.stringify([nameOf(4), ROLES.indexOf("worker"), null]),
      );
    });
  });

  it("asks for a page once for each member, as the page listed them, and never for an invite", () => {
    const href = vi.fn(pageOf);
    packPeople(people, href);
    expect(href).toHaveBeenCalledTimes(members.length);
    href.mock.calls.forEach(([person], i) => {
      // The very person, as the twin finds its members by identity.
      expect(person).toBe(members[i]);
    });
  });

  it("sends no expiry, and each invite's id once", () => {
    const text = JSON.stringify(packPeople(people, pageOf));
    expect(text).not.toContain("expiresAt");
    expect(text).not.toContain(EXPIRES);
    for (const one of invites) {
      expect(text.split(one.inviteId ?? "?").length - 1).toBe(1);
    }
  });

  describe("throws", () => {
    it("on a role or a status with no place", () => {
      expect(() =>
        packPeople([member(1, { role: "cook" as SetupPerson["role"] })]),
      ).toThrow("people pack: no role cook");
      expect(() =>
        packPeople([invite(1, { status: "lost" as SetupPerson["status"] })]),
      ).toThrow("people pack: no status lost");
    });

    it("on a member with an invite's status, and an invite with a member's", () => {
      expect(() => packPeople([member(1, { status: "invited" })])).toThrow(
        "people pack: a member invited",
      );
      expect(() => packPeople([invite(1, { status: "member" })])).toThrow(
        "people pack: an invite member",
      );
    });

    it("on a pack that isn't one: a page with no pages, a place out of range", () => {
      const worker = ROLES.indexOf("worker");
      const bad: PeoplePack[] = [
        { pages: null, members: [["", worker, null, "x"]], invites: [] },
        { pages: "", members: [["", ROLES.length, null]], invites: [] },
        { pages: "", members: [["", -1, null]], invites: [] },
        {
          pages: null,
          members: [],
          invites: [[uuid(1), "", ROLES.length, null, 0]],
        },
        {
          pages: null,
          members: [],
          invites: [[uuid(1), "", worker, null, INVITE_STATUSES.length]],
        },
      ];
      for (const pack of bad) {
        expect(() => unpackPeople(pack), JSON.stringify(pack)).toThrow(
          /^people pack: /,
        );
      }
    });
  });

  it("stays small at 300: 301 members and 130 invites, every member with a page", () => {
    // The test business's shape at 300 (docs/agent/plans/heavy-console-plan.md,
    // section 2), with made-up people: 1 owner, 4 managers, 295 workers and
    // 1 accountant; 100 invites open and 30 run out.
    const role = (i: number): SetupPerson["role"] =>
      i === 0
        ? "owner"
        : i <= 4
          ? "manager"
          : i === 300
            ? "accountant"
            : "worker";
    const many = [
      ...Array.from({ length: 301 }, (_, i) =>
        member(i + 1, { role: role(i) }),
      ),
      ...Array.from({ length: 130 }, (_, i) =>
        invite(1001 + i, { status: i < 100 ? "invited" : "expired" }),
      ),
    ];
    const pack = packPeople(many, pageOf);
    expect(pack.pages).toBe(FOLDER);
    expect(pack.members).toHaveLength(301);
    expect(pack.invites).toHaveLength(130);
    expect(bytes(pack.members)).toBeLessThanOrEqual(301 * 90);
    expect(bytes(pack.invites)).toBeLessThanOrEqual(130 * 100);
    expect(bytes(pack)).toBeLessThanOrEqual(301 * 90 + 130 * 100 + 100);
    expect([
      ...unpackPeople(pack).members,
      ...unpackPeople(pack).invites,
    ]).toEqual(many.map((p) => shown(p, pageOf(p))));
  });
});
