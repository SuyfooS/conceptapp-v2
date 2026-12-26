import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineManifest, MODULE_KEYS, type ModuleManifest } from "./modules";
import { validateTemplate } from "./templates";

// Fixtures, independent of the real manifests in modules/ (those are
// checked against the real templates in modules/templates.db.test.ts).
const manifest = (
  key: (typeof MODULE_KEYS)[number],
  requires: (typeof MODULE_KEYS)[number][] = [],
) =>
  defineManifest({
    key,
    requires,
    nav: null,
    homeWidget: null,
    permissions: [],
    settings: z.object({ level: z.int().min(0).max(5).default(1) }),
  });

const manifests: ModuleManifest[] = [
  manifest("scheduling"),
  manifest("time_clock", ["scheduling"]),
  manifest("reservations"),
  manifest("storefront"),
  manifest("notifications"),
  manifest("lists"),
  manifest("chat"),
  manifest("order_taking"),
  manifest("employee_files"),
  manifest("insights"),
  manifest("assistant"),
  manifest("calendar"),
];

const template = (overrides: Record<string, unknown> = {}) => ({
  modules: Object.fromEntries(
    MODULE_KEYS.map((key) => [key, { enabled: true, settings: {} }]),
  ),
  openingHours: [{ day: 0, open: "09:00", close: "17:00" }],
  ...overrides,
});

describe("validateTemplate", () => {
  it("fills every module's settings with defaults", () => {
    const valid = validateTemplate(manifests, template());
    expect(Object.keys(valid.modules)).toEqual([...MODULE_KEYS]);
    expect(valid.modules.scheduling).toEqual({
      enabled: true,
      settings: { level: 1 },
    });
    expect(valid.openingHours).toHaveLength(1);
  });

  it("keeps settings the template sets", () => {
    const input = template();
    input.modules.storefront = { enabled: false, settings: { level: 4 } };
    expect(validateTemplate(manifests, input).modules.storefront).toEqual({
      enabled: false,
      settings: { level: 4 },
    });
  });

  it("starts a module the template leaves out off, with its defaults", () => {
    const input = template();
    delete input.modules.notifications;
    expect(validateTemplate(manifests, input).modules.notifications).toEqual({
      enabled: false,
      settings: { level: 1 },
    });
  });

  it("refuses invalid and unknown settings", () => {
    const invalid = template();
    invalid.modules.scheduling = { enabled: true, settings: { level: 9 } };
    expect(() => validateTemplate(manifests, invalid)).toThrow(/scheduling/);

    const unknown = template();
    unknown.modules.reservations = { enabled: true, settings: { levle: 2 } };
    expect(() => validateTemplate(manifests, unknown)).toThrow(/levle/);
  });

  it("refuses a module switched on without what it requires", () => {
    const input = template();
    input.modules.scheduling = { enabled: false, settings: {} };
    expect(() => validateTemplate(manifests, input)).toThrow(/time_clock/);
  });

  it("refuses more tabs than the tab bar holds", () => {
    // Every fixture module gets a tab; the bar holds MAX_MODULE_NAV of them.
    const tabbed = manifests.map((m, i) => ({
      ...m,
      nav: {
        href: `/m${i}` as const,
        icon: "calendar" as const,
        minRole: "worker" as const,
        order: i,
      },
    }));
    expect(() => validateTemplate(tabbed, template())).toThrow(/tab bar/);

    const fewer = template();
    fewer.modules.notifications = { enabled: false, settings: {} };
    fewer.modules.lists = { enabled: false, settings: {} };
    fewer.modules.chat = { enabled: false, settings: {} };
    fewer.modules.order_taking = { enabled: false, settings: {} };
    fewer.modules.employee_files = { enabled: false, settings: {} };
    fewer.modules.insights = { enabled: false, settings: {} };
    fewer.modules.assistant = { enabled: false, settings: {} };
    fewer.modules.calendar = { enabled: false, settings: {} };
    expect(() => validateTemplate(tabbed, fewer)).not.toThrow();
  });

  it("starts a business with no departments or lists when it names none", () => {
    const valid = validateTemplate(manifests, template());
    expect(valid.departments).toEqual([]);
    expect(valid.listTemplates).toEqual([]);
  });

  it("keeps its departments and lists, a schedule going where its list goes", () => {
    const valid = validateTemplate(
      manifests,
      template({
        departments: [
          { key: "kitchen", name: "Kitchen" },
          { key: "bar", name: "Bar" },
        ],
        listTemplates: [
          {
            key: "kitchen-opening",
            name: "Kitchen opening",
            recipient: { kind: "department", department: "kitchen" },
            items: [{ kind: "check", label: "Clean" }],
            schedules: [{ days: [0], opens: "08:30", dueAfterMinutes: 45 }],
          },
        ],
      }),
    );
    expect(valid.departments.map((d) => d.key)).toEqual(["kitchen", "bar"]);
    expect(valid.listTemplates[0]?.schedules[0]?.recipient).toEqual({
      kind: "department",
      department: "kitchen",
    });
  });

  it("refuses lists that point at what the template doesn't have", () => {
    const list = (recipient: unknown, extra: Record<string, unknown> = {}) =>
      template({
        departments: [{ key: "kitchen", name: "Kitchen" }],
        listTemplates: [
          {
            key: "list",
            name: "List",
            recipient,
            items: [{ kind: "check", label: "A" }],
            ...extra,
          },
        ],
      });
    expect(() =>
      validateTemplate(
        manifests,
        list({ kind: "department", department: "bar" }),
      ),
    ).toThrow(/unknown department: bar/);
    // These fixtures' scheduling settings have no shift pattern.
    expect(() =>
      validateTemplate(manifests, list({ kind: "shift", shift: "evening" })),
    ).toThrow(/unknown shift: evening/);
    expect(() =>
      validateTemplate(
        manifests,
        list({ kind: "role", role: "worker" }, { fromDepartment: "kitchen" }),
      ),
    ).toThrow(/order/);
    // A photo item is a template's own from L6, as the restaurant's weekly
    // cleaning has one; a photo with a number's range is not.
    expect(
      validateTemplate(
        manifests,
        list(
          { kind: "role", role: "worker" },
          { items: [{ kind: "photo", label: "Picture", required: false }] },
        ),
      ).listTemplates[0]?.items[0]?.kind,
    ).toBe("photo");
    expect(() =>
      validateTemplate(
        manifests,
        list(
          { kind: "role", role: "worker" },
          { items: [{ kind: "photo", label: "Picture", unit: "°C" }] },
        ),
      ),
    ).toThrow(/Only numbers/);
    expect(() =>
      validateTemplate(
        manifests,
        template({
          departments: [
            { key: "kitchen", name: "Kitchen" },
            { key: "kitchen", name: "Second" },
          ],
        }),
      ),
    ).toThrow();
  });

  it("refuses a department taking orders that the template doesn't have", () => {
    // Waiter mode P3: the restaurant names its floor and bar
    // (20261120000200_order_taking_takers.sql).
    const takers = manifests.map((m) =>
      m.key === "order_taking"
        ? defineManifest({
            key: "order_taking",
            requires: [],
            nav: null,
            homeWidget: null,
            permissions: [],
            settings: z.object({
              takerDepartments: z.array(z.string()).default([]),
            }),
          })
        : m,
    );
    const restaurant = (takerDepartments?: string[]) => {
      const input = template({
        departments: [
          { key: "kitchen", name: "Kitchen" },
          { key: "floor", name: "Floor" },
          { key: "bar", name: "Bar" },
        ],
      });
      input.modules.order_taking = {
        enabled: false,
        settings: takerDepartments ? { takerDepartments } : {},
      };
      return input;
    };
    expect(
      validateTemplate(takers, restaurant(["floor", "bar"])).modules
        .order_taking.settings,
    ).toEqual({ takerDepartments: ["floor", "bar"] });
    expect(() =>
      validateTemplate(takers, restaurant(["floor", "kitchen-2"])),
    ).toThrow(/doesn't have: kitchen-2/);
    expect(
      validateTemplate(takers, restaurant()).modules.order_taking.settings,
    ).toEqual({ takerDepartments: [] });
  });

  it("refuses a position or shift in a department the template doesn't have", () => {
    // Departments D1 (20261209000100_departments_on_shifts.sql): the
    // restaurant's cook works in its kitchen.
    const staffed = manifests.map((m) =>
      m.key === "scheduling"
        ? defineManifest({
            key: "scheduling",
            requires: [],
            nav: null,
            homeWidget: null,
            permissions: [],
            settings: z.object({
              positions: z
                .array(
                  z.object({
                    key: z.string(),
                    department: z.string().optional(),
                  }),
                )
                .default([]),
              shifts: z
                .array(
                  z.object({
                    key: z.string(),
                    department: z.string().optional(),
                  }),
                )
                .default([]),
            }),
          })
        : m,
    );
    const restaurant = (settings: Record<string, unknown>) => {
      const input = template({
        departments: [
          { key: "kitchen", name: "Kitchen" },
          { key: "floor", name: "Floor" },
        ],
      });
      input.modules.scheduling = { enabled: true, settings };
      return input;
    };
    expect(
      validateTemplate(
        staffed,
        restaurant({
          positions: [{ key: "cook", department: "kitchen" }, { key: "lead" }],
          shifts: [{ key: "morning", department: "floor" }],
        }),
      ).modules.scheduling.settings,
    ).toEqual({
      positions: [{ key: "cook", department: "kitchen" }, { key: "lead" }],
      shifts: [{ key: "morning", department: "floor" }],
    });
    expect(() =>
      validateTemplate(
        staffed,
        restaurant({ positions: [{ key: "cook", department: "bar" }] }),
      ),
    ).toThrow(/doesn't have: bar/);
    expect(() =>
      validateTemplate(
        staffed,
        restaurant({ shifts: [{ key: "morning", department: "office" }] }),
      ),
    ).toThrow(/doesn't have: office/);
  });

  it("refuses unknown modules, unknown fields and bad hours", () => {
    const extraModule = template();
    extraModule.modules.payroll = { enabled: true, settings: {} };
    expect(() => validateTemplate(manifests, extraModule)).toThrow();
    expect(() =>
      validateTemplate(manifests, template({ colour: "#000000" })),
    ).toThrow();
    expect(() =>
      validateTemplate(
        manifests,
        template({ openingHours: [{ day: 9, open: "09:00", close: "17:00" }] }),
      ),
    ).toThrow();
  });
});

describe("a template's roles (the roles plan's R17)", () => {
  // Modules with keys, as the real ones declare theirs: the schedule's view
  // workers hold, building it managers, publishing on top; the clock's edit
  // and pay, an owner's to give; sending lists; reservations' one key, not
  // switched per role.
  const withKeys = (
    key: (typeof MODULE_KEYS)[number],
    permissions: ModuleManifest["permissions"],
    requires: (typeof MODULE_KEYS)[number][] = [],
  ): ModuleManifest => ({ ...manifest(key, requires), permissions });
  const keyed: ModuleManifest[] = [
    withKeys("scheduling", [
      {
        key: "scheduling.view",
        area: "scheduling",
        defaultRole: "worker",
        settable: true,
      },
      {
        key: "schedule.edit",
        area: "scheduling",
        defaultRole: "manager",
        requires: "scheduling.view",
        settable: true,
      },
      {
        key: "schedule.publish",
        area: "scheduling",
        defaultRole: "manager",
        requires: "schedule.edit",
        settable: true,
      },
    ]),
    withKeys(
      "time_clock",
      [
        {
          key: "clock.edit",
          area: "time_clock",
          defaultRole: "manager",
          settable: true,
        },
        {
          key: "clock.payroll",
          area: "time_clock",
          defaultRole: "manager",
          byOwner: true,
        },
      ],
      ["scheduling"],
    ),
    withKeys("reservations", [
      { key: "reservations.edit", area: "reservations", defaultRole: "worker" },
    ]),
    manifest("storefront"),
    manifest("notifications"),
    withKeys("lists", [
      {
        key: "lists.send",
        area: "lists",
        defaultRole: "manager",
        settable: true,
      },
    ]),
    manifest("chat"),
    manifest("order_taking"),
    manifest("employee_files"),
    manifest("insights"),
    manifest("assistant"),
    manifest("calendar"),
  ];
  const lead = {
    name: "אחראי/ת משמרת",
    nameEn: "Shift lead",
    base: "worker",
    gives: ["lists.send", "clock.edit"],
  };
  const withRoles = (roles: unknown[], overrides = {}) =>
    template({ roles, ...overrides });
  const problem =
    (roles: unknown[], overrides = {}) =>
    () =>
      validateTemplate(keyed, withRoles(roles, overrides));

  it("names none when it lists none", () => {
    expect(validateTemplate(keyed, template()).roles).toEqual([]);
  });

  it("keeps the roles it names, in order, each with what it gives and takes", () => {
    const valid = validateTemplate(
      keyed,
      withRoles([
        lead,
        { name: "Floor manager", base: "manager", takes: ["schedule.publish"] },
        {
          name: "Kitchen",
          base: "worker",
          takes: ["scheduling.view"],
        },
      ]),
    );
    expect(valid.roles).toEqual([
      { ...lead, takes: [] },
      {
        name: "Floor manager",
        base: "manager",
        gives: [],
        takes: ["schedule.publish"],
      },
      {
        name: "Kitchen",
        base: "worker",
        gives: [],
        takes: ["scheduling.view"],
      },
    ]);
    // Building the schedule with its view, which workers hold.
    expect(
      validateTemplate(
        keyed,
        withRoles([
          { name: "Planner", base: "worker", gives: ["schedule.edit"] },
        ]),
      ).roles,
    ).toHaveLength(1);
  });

  it("refuses more than five, and two by one name in any case", () => {
    const many = ["A", "B", "C", "D", "E", "F"].map((name) => ({
      name,
      base: "worker",
    }));
    expect(problem(many)).toThrow(/more than 5 roles/);
    expect(problem(many.slice(0, 5))).not.toThrow();
    expect(
      problem([
        { name: "Lead", base: "worker" },
        { name: "lead", base: "manager" },
      ]),
    ).toThrow(/two roles named lead/);
  });

  it("refuses a name the database would clean, an empty or long one, and a base but manager or worker", () => {
    for (const name of [" Lead", "Lead ", "Shift  lead", "", "x".repeat(41)]) {
      expect(problem([{ name, base: "worker" }])).toThrow();
    }
    expect(problem([{ name: "x".repeat(40), base: "worker" }])).not.toThrow();
    expect(problem([{ name: "Boss", base: "owner" }])).toThrow();
    expect(
      problem([{ name: "Lead", nameEn: "Shift  lead", base: "worker" }]),
    ).toThrow();
    expect(problem([{ name: "Lead", base: "worker", extra: true }])).toThrow();
  });

  it("refuses a key that isn't switched per role: unknown, pay, or never settable", () => {
    expect(
      problem([{ name: "Lead", base: "worker", gives: ["schedule.fly"] }]),
    ).toThrow(/unknown key schedule.fly/);
    expect(
      problem([{ name: "Lead", base: "worker", gives: ["clock.payroll"] }]),
    ).toThrow(/given to each person/);
    expect(
      problem([
        { name: "Lead", base: "manager", takes: ["reservations.edit"] },
      ]),
    ).toThrow(/isn't switched per role/);
  });

  it("refuses a key of a module the template doesn't switch on", () => {
    const off = template({ roles: [lead] });
    off.modules.lists = { enabled: false, settings: {} };
    expect(() => validateTemplate(keyed, off)).toThrow(
      /lists.send is of a module the template doesn't switch on/,
    );
  });

  it("refuses a key that changes nothing, or named twice", () => {
    expect(
      problem([{ name: "Lead", base: "worker", gives: ["scheduling.view"] }]),
    ).toThrow(/its base holds already/);
    expect(
      problem([{ name: "Lead", base: "worker", takes: ["lists.send"] }]),
    ).toThrow(/its base doesn't hold/);
    expect(
      problem([
        {
          name: "Lead",
          base: "worker",
          gives: ["lists.send"],
          takes: ["lists.send"],
        },
      ]),
    ).toThrow(/names lists.send twice/);
  });

  it("refuses a role that holds a key without what it requires", () => {
    // Publishing without building.
    expect(
      problem([{ name: "Lead", base: "worker", gives: ["schedule.publish"] }]),
    ).toThrow(/holds schedule.publish without schedule.edit/);
    // A manager hidden from the schedule who still builds it.
    expect(
      problem([
        { name: "Office", base: "manager", takes: ["scheduling.view"] },
      ]),
    ).toThrow(/holds schedule.edit without scheduling.view/);
    expect(
      problem([
        {
          name: "Office",
          base: "manager",
          takes: ["scheduling.view", "schedule.edit", "schedule.publish"],
        },
      ]),
    ).not.toThrow();
  });
});
