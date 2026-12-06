import { fileFilterTags, fileStaff } from "@domain/file-holders";
import type { Role, Viewer } from "@domain/modules";
import {
  buildTeam,
  canCancelInvite,
  canResendInvite,
  type GivableNamedRole,
  type Team,
  type TeamInvite,
  type TeamMember,
} from "@domain/team";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  demoNamedRole,
  teamFileStatusComplete,
  teamFileStatusFor,
  teamInvites,
  teamMembers,
  teamToday,
} from "@/app/design/shell/data";
import type { ListsEvery } from "../clock/pay/pay-pack";
import { baseWording, translator } from "../wording";
import {
  CANCELS,
  FILE_TAGS,
  INVITE_STATES,
  type PeoplePack,
  packPeople,
  ROLE_GONE,
  SENDS,
  type ShownInvite,
  type ShownMember,
  unpackPeople,
} from "./people-pack";
import { roleLabel } from "./role-label";

// The team as /team sends it to the browser (the heavy pages, step 4): one
// compact copy that reads back to exactly what the server worked out, in
// its order, each member and invite once, each role's words once, and
// nothing the browser doesn't draw: no form of address, no named role's id,
// no dates, no permissions. A files-only reader's copy has no number and no
// invite. The ids and numbers of the size check are look-alikes of the test
// business's, never its own (tooling/measure-guards.test.ts reads this file).

vi.mock("server-only", () => ({}));

const t = translator(baseWording, "app");

const bytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value)).length;

const count = (text: string, part: string) => text.split(part).length - 1;

type Invite = Team["invites"][number];

/**
 * What TeamView packs for a viewer, with the screen's own rules: a new link
 * for a role they give now, one that holds pay only from an owner; deleting
 * by the rank rule; a removed named role said. A files-only reader gets no
 * numbers and no invites.
 */
function shownAs(
  team: Team,
  viewer: Viewer,
  {
    ownerOnly = [],
    named = [],
    tags = {},
    filesOnly = false,
  }: {
    ownerOnly?: readonly Role[];
    named?: readonly GivableNamedRole[];
    tags?: Record<string, ShownMember["tags"]>;
    filesOnly?: boolean;
  } = {},
): { members: ShownMember[]; invites: ShownInvite[] } {
  const sends = (i: Invite) => {
    const namedRole = i.namedRole?.id ?? null;
    return (
      canResendInvite(viewer, { role: i.role, namedRole }, named) &&
      (namedRole !== null || !ownerOnly.includes(i.role))
    );
  };
  return {
    members: team.members.map((m) => ({
      userId: m.userId,
      name: m.name,
      phone: filesOnly ? null : m.phone,
      label: roleLabel(t, m.role, m.namedRole),
      tags: tags[m.userId] ?? [],
      photo: m.photo ?? null,
    })),
    invites: filesOnly
      ? []
      : team.invites.map((i) => ({
          id: i.id,
          name: i.name,
          phone: i.phone,
          label: roleLabel(t, i.role, i.namedRole),
          state: i.state,
          sends: sends(i),
          cancels: canCancelInvite(viewer, i.role),
          roleGone: i.namedRole?.archived === true,
        })),
  };
}

const owner: Viewer = { role: "owner", perms: [] };
const manager: Viewer = { role: "manager", perms: ["team.view", "team.edit"] };
const watcher: Viewer = { role: "worker", perms: ["team.view"] };
const accountant: Viewer = {
  role: "accountant",
  perms: ["clock.payroll", "people.files"],
};

const twin = buildTeam(teamMembers, teamInvites, teamToday);

/** Each reader's file tags over the twin's people, as TeamView works them out. */
const tagsFor = (reader: "holder" | "team", complete: boolean) =>
  Object.fromEntries(
    Object.values(
      complete ? teamFileStatusComplete(reader) : teamFileStatusFor(reader),
    ).map((status) => [status.user_id, fileFilterTags(status, true)]),
  );

/** A named role the business removed since, as an invite still names it. */
const archived = {
  id: "gone-role",
  name: "ברמן/ית",
  nameEn: null,
  base: "worker" as const,
  archived: true,
};

const EDGE_MEMBERS: TeamMember[] = [
  {
    userId: "a",
    // Quotes, a backslash, a leading dollar, markup, an ampersand and a geresh.
    name: '$1 "נועה" \\ <b>&amp; ב׳',
    phone: "+972501230001",
    role: "owner",
    photo: "https://example.com/a.jpg",
    addressForm: "f",
  },
  {
    userId: "$b",
    name: null,
    phone: null,
    role: "manager",
    photo: null,
    addressForm: null,
  },
  {
    userId: "c",
    name: "גל & <i>",
    phone: "+972501230003",
    role: "worker",
    namedRole: {
      id: demoNamedRole.id,
      name: demoNamedRole.name,
      nameEn: null,
      base: "worker",
    },
    photo: null,
    addressForm: "m",
  },
  {
    userId: "d",
    name: "רוני",
    phone: "+972501230004",
    role: "accountant",
    photo: null,
    addressForm: null,
  },
];

const EDGE_INVITES: TeamInvite[] = [
  {
    id: "i-open",
    name: '"שקד" \\',
    phone: "+972501230011",
    role: "worker",
    namedRole: { ...archived },
    expiresAt: "2026-11-02T09:00:00+02:00",
  },
  {
    id: "i-expired",
    name: null,
    phone: "+972501230012",
    role: "manager",
    expiresAt: "2026-10-01T09:00:00+03:00",
  },
  {
    id: "i-pending",
    name: "$ליאור",
    phone: "+972501230013",
    role: "accountant",
    expiresAt: "2026-10-01T09:00:00+03:00",
    linkPending: true,
  },
];

const edgeTeam = buildTeam(EDGE_MEMBERS, EDGE_INVITES, teamToday);

/** Every combination of what the viewer may do with an invite. */
const everyCan: ShownInvite[] = Array.from({ length: 8 }, (_, can) => ({
  id: `can-${can}`,
  name: `הזמנה ${can}`,
  phone: `+97250123010${can}`,
  label: can % 2 === 0 ? "עובד/ת" : "מנהל/ת",
  state: INVITE_STATES[can % 3] ?? "open",
  sends: (can & 1) !== 0,
  cancels: (can & 2) !== 0,
  roleGone: (can & 4) !== 0,
}));

/** Each team as the screen packs it, with its name. */
const CASES: [
  string,
  Team,
  { members: ShownMember[]; invites: ShownInvite[] },
][] = [
  ["the owner", twin, shownAs(twin, owner, { named: [demoNamedRole] })],
  [
    "a manager, managers' roles an owner's alone",
    twin,
    shownAs(twin, manager, {
      ownerOnly: ["manager"],
      named: [demoNamedRole],
    }),
  ],
  ["someone who sees the team only", twin, shownAs(twin, watcher)],
  [
    "a demo business, with no invites",
    buildTeam(teamMembers, [], teamToday),
    shownAs(buildTeam(teamMembers, [], teamToday), owner),
  ],
  ...(["holder", "team"] as const).flatMap((reader) =>
    [false, true].map(
      (complete) =>
        [
          `the files' tags for a ${reader}${complete ? ", complete" : ""}`,
          twin,
          shownAs(twin, reader === "holder" ? owner : manager, {
            tags: tagsFor(reader, complete),
          }),
        ] as [string, Team, { members: ShownMember[]; invites: ShownInvite[] }],
    ),
  ),
  (() => {
    const team = buildTeam(
      fileStaff(teamMembers).map((m) => ({ ...m, phone: null })),
      [],
      teamToday,
    );
    return [
      "the accountant, files only",
      team,
      shownAs(team, accountant, {
        filesOnly: true,
        tags: tagsFor("holder", false),
      }),
    ] as [string, Team, { members: ShownMember[]; invites: ShownInvite[] }];
  })(),
  [
    "every edge",
    edgeTeam,
    shownAs(edgeTeam, owner, {
      named: [demoNamedRole],
      tags: { $b: ["missing"], c: ["missing", "form101"], d: ["form101"] },
    }),
  ],
  [
    "nobody",
    buildTeam([], [], teamToday),
    shownAs(buildTeam([], [], teamToday), owner),
  ],
];

describe("the team's pack", () => {
  it("reads back to exactly what was packed, in its order, with buildTeam's counts", () => {
    for (const [, team, shown] of CASES) {
      const pack = packPeople(shown);
      const back = unpackPeople(pack);
      expect(back).toEqual({ ...shown, counts: team.counts });
      expect(back.members.map((m) => m.userId)).toEqual(
        team.members.map((m) => m.userId),
      );
      // A copy that crossed as JSON reads back the same.
      expect(unpackPeople(JSON.parse(JSON.stringify(pack)))).toEqual(back);
      // And packing what was read back gives the same copy.
      expect(packPeople(back)).toEqual(pack);
    }
  });

  it("reads back every combination of what the viewer may do", () => {
    const shown = { members: [], invites: everyCan };
    const back = unpackPeople(packPeople(shown));
    expect(back.invites).toEqual(everyCan);
    expect(packPeople(shown).invites.map((i) => i[5])).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(SENDS | CANCELS | ROLE_GONE).toBe(7);
  });

  it("lists each member and invite once, and each role's words once", () => {
    for (const [, , shown] of CASES) {
      const pack = packPeople(shown);
      const json = JSON.stringify(pack);
      for (const m of shown.members) {
        expect(count(json, JSON.stringify(m.userId))).toBe(1);
      }
      for (const i of shown.invites) {
        expect(count(json, JSON.stringify(i.id))).toBe(1);
      }
      expect(new Set(pack.labels).size).toBe(pack.labels.length);
      expect([...pack.labels].sort()).toEqual(
        [
          ...new Set([
            ...shown.members.map((m) => m.label),
            ...shown.invites.map((i) => i.label),
          ]),
        ].sort(),
      );
    }
  });

  it("names a named role by its words, with its base, and an archived one by its bit", () => {
    const [, , shown] = CASES.find(([name]) => name === "every edge") ?? [];
    if (!shown) throw new Error("no edge case");
    const back = unpackPeople(packPeople(shown));
    expect(back.members.find((m) => m.userId === "c")?.label).toBe(
      t("team.namedRole", {
        name: demoNamedRole.name,
        role: t("team.roles.worker"),
      }),
    );
    expect(back.invites.find((i) => i.id === "i-open")).toMatchObject({
      roleGone: true,
      sends: false,
      cancels: true,
    });
  });

  it("sends nothing the browser doesn't draw", () => {
    for (const [, , shown] of CASES) {
      const json = JSON.stringify(packPeople(shown));
      for (const key of [
        "addressForm",
        "archived",
        "expiresAt",
        "linkPending",
        "perms",
        "namedRole",
        "ownerOnly",
      ]) {
        expect(json).not.toContain(key);
      }
      // No named role's id, removed or live.
      expect(json).not.toContain(`"${demoNamedRole.id}"`);
      expect(json).not.toContain(`"${archived.id}"`);
      // No ISO time.
      expect(json).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:/);
    }
  });

  it("gives a files-only reader no number and no invite", () => {
    const [, , shown] =
      CASES.find(([name]) => name === "the accountant, files only") ?? [];
    if (!shown) throw new Error("no accountant case");
    const pack = packPeople(shown);
    expect(pack.invites).toEqual([]);
    expect(pack.members.length).toBeGreaterThan(0);
    expect(pack.members.every((m) => m[2] === null)).toBe(true);
    expect(JSON.stringify(pack)).not.toMatch(/\+972/);
  });

  it("throws on a place it doesn't know, never guessing", () => {
    const good: PeoplePack = {
      labels: ["עובד/ת"],
      members: [["a", "א", null, 0, 0]],
      invites: [["i", "ב", "+972501230011", 0, 1, 3]],
    };
    expect(() => unpackPeople(good)).not.toThrow();
    expect(() =>
      unpackPeople({ ...good, members: [["a", "א", null, 1, 0]] }),
    ).toThrow(/team pack: no label 1/);
    expect(() =>
      unpackPeople({ ...good, members: [["a", "א", null, 0, 4]] }),
    ).toThrow(/team pack: no file tag/);
    expect(() =>
      unpackPeople({
        ...good,
        invites: [["i", "ב", "+972501230011", 0, 3, 0]],
      }),
    ).toThrow(/team pack: no invite state 3/);
    expect(() =>
      unpackPeople({
        ...good,
        invites: [["i", "ב", "+972501230011", 2, 1, 0]],
      }),
    ).toThrow(/team pack: no label 2/);
    expect(() =>
      packPeople({
        members: [
          {
            userId: "a",
            name: null,
            phone: null,
            label: "x",
            tags: ["other" as never],
            photo: null,
          },
        ],
        invites: [],
      }),
    ).toThrow(/team pack: no file tag other/);
  });

  it("lists every state and tag, which the typecheck holds", () => {
    expectTypeOf<
      ListsEvery<typeof INVITE_STATES, Invite["state"]>
    >().toEqualTypeOf<true>();
    expectTypeOf<
      ListsEvery<typeof FILE_TAGS, ShownMember["tags"][number]>
    >().toEqualTypeOf<true>();
    expect(FILE_TAGS).toEqual(["missing", "form101"]);
  });
});

/*
 * The size check, on a team shaped like the test business at 300 (301
 * members: the owner, 4 managers, 295 workers of whom 10 hold a named role,
 * and the accountant; 130 invites to workers, 100 open and 30 expired), with
 * look-alike ids (another prefix, the same length) and numbers (the same
 * length, outside the test business's block), and names of its shape.
 */
const uuid = (block: string, n: number) =>
  `72000000-${block}-4000-a000-${String(n).padStart(12, "0")}`;
const number = (n: number) => `+12015559${String(n % 1000).padStart(3, "0")}`;
const FIRSTS = ["נועם", "יעל", "אביגיל", "עומר", "מאיה", "יהונתן", "תמר"];
const nameOf = (n: number) => {
  const first = FIRSTS[n % FIRSTS.length] ?? "נועה";
  const padded = String(n).padStart(3, "0");
  return n % 25 === 0
    ? `${first}-רבקה בדיקה-ארוכה ${padded}`
    : `${first} בדיקה ${padded}`;
};

function team300(): Team {
  const role = (n: number): Role =>
    n === 0
      ? "owner"
      : n <= 4
        ? "manager"
        : n === 300
          ? "accountant"
          : "worker";
  const members: TeamMember[] = Array.from({ length: 301 }, (_, n) => ({
    userId: uuid("0000", n),
    name: nameOf(n),
    phone: number(n),
    role: role(n),
    namedRole:
      role(n) === "worker" && n % 29 === 0
        ? { id: "lead", name: "אחראי/ת משמרת", nameEn: null, base: "worker" }
        : null,
    photo: null,
    addressForm: null,
  }));
  const invites: TeamInvite[] = Array.from({ length: 130 }, (_, j) => ({
    id: uuid("0001", j),
    name: `מוזמן/ת בדיקה ${String(j + 1).padStart(3, "0")}`,
    phone: number(500 + j),
    role: "worker",
    expiresAt:
      j < 100 ? "2026-11-20T09:00:00+02:00" : "2026-10-01T09:00:00+03:00",
  }));
  return buildTeam(members, invites, teamToday);
}

describe("the team's pack at 300", () => {
  const team = team300();
  const shown = shownAs(team, owner, { named: [] });
  const pack = packPeople(shown);

  it("is shaped like the test business", () => {
    expect(team.members).toHaveLength(301);
    expect(team.counts).toEqual({
      members: 301,
      open: 100,
      expired: 30,
      pending: 0,
    });
    expect(
      team.members.filter((m) => m.namedRole).length,
    ).toBeGreaterThanOrEqual(10);
    expect(pack.labels).toHaveLength(5);
  });

  it("stays small: about 84 B a member, 93 an invite, 37,000 in all", () => {
    const perMember =
      pack.members.reduce((sum, m) => sum + bytes(m), 0) / pack.members.length;
    const perInvite =
      pack.invites.reduce((sum, i) => sum + bytes(i), 0) / pack.invites.length;
    expect(perMember).toBeLessThanOrEqual(90);
    expect(perInvite).toBeLessThanOrEqual(100);
    expect(bytes(pack)).toBeLessThanOrEqual(40_000);
  });

  it("reads back as it was", () => {
    expect(unpackPeople(pack)).toEqual({ ...shown, counts: team.counts });
  });
});
