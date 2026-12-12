import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineManifest } from "./modules";
import {
  CORE_PERMISSIONS,
  declaredPermissions,
  moduleKeysToConfirm,
  type PermissionEntry,
  permissionsByDefault,
  seesArea,
  withUnlistedKeys,
} from "./permissions";

// Fixtures, independent of the real manifests in modules/.
const scheduling = defineManifest({
  key: "scheduling",
  requires: [],
  nav: null,
  homeWidget: null,
  permissions: [
    { key: "schedule.edit", area: "scheduling", defaultRole: "manager" },
    {
      key: "schedule.publish",
      area: "scheduling",
      defaultRole: "manager",
      requires: "schedule.edit",
    },
  ],
  settings: z.object({}),
});
const clock = defineManifest({
  key: "time_clock",
  requires: [],
  nav: null,
  homeWidget: null,
  permissions: [
    {
      key: "clock.payroll",
      area: "time_clock",
      defaultRole: "owner",
      byOwner: true,
    },
  ],
  settings: z.object({}),
});
const reservations = defineManifest({
  key: "reservations",
  requires: [],
  nav: null,
  homeWidget: null,
  permissions: [
    { key: "reservations.edit", area: "reservations", defaultRole: "worker" },
  ],
  settings: z.object({}),
});
const catalogue = declaredPermissions([scheduling, clock, reservations]);
const core = CORE_PERMISSIONS.map((p) => p.key);

describe("declaredPermissions", () => {
  it("lists the manifests' permissions with their module, then the core ones", () => {
    expect(catalogue.map((p) => [p.key, p.module, p.area])).toEqual([
      ["schedule.edit", "scheduling", "scheduling"],
      ["schedule.publish", "scheduling", "scheduling"],
      ["clock.payroll", "time_clock", "time_clock"],
      ["reservations.edit", "reservations", "reservations"],
      ["team.view", null, "team"],
      ["team.edit", null, "team"],
      ["manage.view", null, "manage"],
      ["manage.edit", null, "manage"],
    ]);
  });

  it("gives each the default roles the database keeps, what it requires and whether owners switch it", () => {
    const byKey = new Map(catalogue.map((p) => [p.key, p]));
    expect(byKey.get("schedule.publish")).toEqual({
      key: "schedule.publish",
      module: "scheduling",
      area: "scheduling",
      defaultRoles: ["manager"],
      byOwner: false,
      requires: "schedule.edit",
      settable: false,
      opensModule: false,
    });
    // A minimum: "worker" is managers and workers; never the owner, who
    // holds every key, and none for one an owner gives.
    expect(byKey.get("reservations.edit")?.defaultRoles).toEqual([
      "manager",
      "worker",
    ]);
    expect(byKey.get("clock.payroll")).toMatchObject({
      defaultRoles: [],
      byOwner: true,
      requires: null,
    });
    expect(byKey.get("team.edit")).toMatchObject({
      defaultRoles: ["manager"],
      requires: "team.view",
    });
    // Of the fixtures' and the core keys, only the team's (R6) and the
    // management page's (R7) are switched per role; none of the fixtures
    // says so.
    expect(catalogue.filter((p) => p.settable).map((p) => p.key)).toEqual([
      "team.view",
      "team.edit",
      "manage.view",
      "manage.edit",
    ]);
  });
});

describe("permissionsByDefault", () => {
  const member = (role: PermissionEntry["defaultRoles"][number] | "owner") => ({
    role,
    given: [],
    viewing: false,
  });

  it("gives an owner every key, and an owner's view every key but one an owner gives", () => {
    expect(permissionsByDefault(catalogue, member("owner"))).toEqual(
      catalogue.map((p) => p.key).sort(),
    );
    expect(
      permissionsByDefault(catalogue, {
        role: "owner",
        given: [],
        viewing: true,
      }),
    ).not.toContain("clock.payroll");
  });

  it("gives an accountant, and a view as one, only what accountants hold", () => {
    for (const viewing of [false, true]) {
      expect(
        permissionsByDefault(catalogue, {
          role: "accountant",
          given: ["reservations.edit"],
          viewing,
        }),
      ).toEqual(["clock.payroll"]);
    }
  });

  it("gives an accountant, and a view as one, the files too where they are declared (H4)", () => {
    const files = defineManifest({
      key: "employee_files",
      requires: [],
      nav: null,
      homeWidget: null,
      permissions: [
        {
          key: "people.files",
          area: "employee_files",
          defaultRole: "owner",
          byOwner: true,
        },
      ],
      settings: z.object({}),
    });
    const withFiles = declaredPermissions([scheduling, clock, files]);
    for (const viewing of [false, true]) {
      expect(
        permissionsByDefault(withFiles, {
          role: "accountant",
          given: [],
          viewing,
        }),
      ).toEqual(["clock.payroll", "people.files"]);
    }
    // Never a manager's by role, and never a view's as an owner.
    expect(
      permissionsByDefault(withFiles, {
        role: "manager",
        given: [],
        viewing: false,
      }),
    ).not.toContain("people.files");
    expect(
      permissionsByDefault(withFiles, {
        role: "owner",
        given: [],
        viewing: true,
      }),
    ).not.toContain("people.files");
  });

  it("gives the staff their role's defaults, core ones included, and never pay by role", () => {
    expect(permissionsByDefault(catalogue, member("manager"))).toEqual(
      [
        "reservations.edit",
        "schedule.edit",
        "schedule.publish",
        ...core,
      ].sort(),
    );
    expect(permissionsByDefault(catalogue, member("worker"))).toEqual([
      "reservations.edit",
    ]);
  });

  it("adds what was given, as it was given, whatever it requires", () => {
    expect(
      permissionsByDefault(catalogue, {
        role: "worker",
        given: ["schedule.publish", "clock.payroll", "billing.manage"],
        viewing: false,
      }),
    ).toEqual([
      "billing.manage",
      "clock.payroll",
      "reservations.edit",
      "schedule.publish",
    ]);
  });

  it("gives a view nothing of its own", () => {
    expect(
      permissionsByDefault(catalogue, {
        role: "worker",
        given: ["schedule.edit"],
        viewing: true,
      }),
    ).toEqual(["reservations.edit"]);
  });

  it("holds a key by role only with what it requires, held either way", () => {
    // A key workers hold by default that needs one only managers do.
    const needs: PermissionEntry[] = [
      ...catalogue,
      {
        key: "schedule.swaps",
        module: "scheduling",
        area: "scheduling",
        defaultRoles: ["manager", "worker"],
        byOwner: false,
        requires: "schedule.edit",
        settable: false,
        opensModule: false,
      },
    ];
    expect(permissionsByDefault(needs, member("worker"))).not.toContain(
      "schedule.swaps",
    );
    expect(
      permissionsByDefault(needs, {
        role: "worker",
        given: ["schedule.edit"],
        viewing: false,
      }),
    ).toContain("schedule.swaps");
    expect(permissionsByDefault(needs, member("manager"))).toContain(
      "schedule.swaps",
    );
  });

  it("holds nothing down a chain that loops", () => {
    const loop: PermissionEntry[] = [
      {
        key: "a.one",
        module: null,
        area: "team",
        defaultRoles: ["manager"],
        byOwner: false,
        requires: "a.two",
        settable: false,
        opensModule: false,
      },
      {
        key: "a.two",
        module: null,
        area: "team",
        defaultRoles: ["manager"],
        byOwner: false,
        requires: "a.one",
        settable: false,
        opensModule: false,
      },
    ];
    expect(permissionsByDefault(loop, member("manager"))).toEqual([]);
  });
});

describe("the keys that open a module (the roles plan's R13)", () => {
  const lists = defineManifest({
    key: "lists",
    requires: [],
    nav: { href: "/lists", icon: "list", minRole: "worker", order: 25 },
    homeWidget: { minRole: "worker" },
    view: "lists.view",
    permissions: [
      {
        key: "lists.view",
        area: "lists",
        defaultRole: "worker",
        settable: true,
      },
      {
        key: "lists.manage",
        area: "lists",
        defaultRole: "manager",
        requires: "lists.view",
      },
    ],
    settings: z.object({}),
  });
  const withLists = declaredPermissions([scheduling, lists]);

  it("marks the key a manifest names as its view, and no other", () => {
    expect(withLists.filter((p) => p.opensModule).map((p) => p.key)).toEqual([
      "lists.view",
    ]);
  });

  it("asks about them for a manager or a worker who holds none, and for nobody else", () => {
    expect(moduleKeysToConfirm(withLists, "worker", [])).toEqual([
      "lists.view",
    ]);
    expect(
      moduleKeysToConfirm(withLists, "manager", ["schedule.edit"]),
    ).toEqual(["lists.view"]);
    expect(moduleKeysToConfirm(withLists, "worker", ["lists.view"])).toEqual(
      [],
    );
    expect(moduleKeysToConfirm(withLists, "owner", [])).toEqual([]);
    expect(moduleKeysToConfirm(withLists, "accountant", [])).toEqual([]);
    expect(moduleKeysToConfirm(catalogue, "worker", [])).toEqual([]);
  });

  it("holds one the database doesn't list yet, as before it came, and keeps one it lists off", () => {
    // Before the migration: the database lists none of them.
    expect(withUnlistedKeys(["schedule.edit"], ["lists.view"], [])).toEqual([
      "lists.view",
      "schedule.edit",
    ]);
    // After it, with the role's lists hidden: it lists the key, so it stays off.
    expect(
      withUnlistedKeys(["schedule.edit"], ["lists.view"], ["lists.view"]),
    ).toEqual(["schedule.edit"]);
  });
});

describe("seesArea (the roles plan's R13b-2)", () => {
  it("is false only for a key the database names as hidden from them, whatever the id's case", () => {
    const hidden = new Map([["abc-1", new Set(["chat.use"])]]);
    expect(seesArea(hidden, "ABC-1", "chat.use")).toBe(false);
    expect(seesArea(hidden, "abc-1", "lists.view")).toBe(true);
    expect(seesArea(hidden, "abc-2", "chat.use")).toBe(true);
    expect(seesArea(new Map(), "abc-1", "chat.use")).toBe(true);
  });
});
