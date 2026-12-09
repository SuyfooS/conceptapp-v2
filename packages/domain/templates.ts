import { z } from "zod";
import { type DepartmentSeed, departmentSeeds } from "./departments";
import { openingHours } from "./hours";
import {
  type ListTemplateSeed,
  listTemplateProblem,
  listTemplateSeeds,
} from "./lists";
import {
  enabledModules,
  fitsTabBar,
  MAX_MODULE_NAV,
  MODULE_KEYS,
  type ModuleKey,
  type ModuleManifest,
  validateModuleSettings,
} from "./modules";
import { declaredPermissions, type PermissionEntry } from "./permissions";

/**
 * A template is how a business starts: which modules are on, their
 * settings (positions and shifts are scheduling settings), the opening hours,
 * its departments, its lists (opening, closing, orders between departments)
 * and the roles it names (a shift lead). Templates are rows in the `templates` table, written by
 * migrations; `public.apply_template` copies one into an empty business in
 * a single transaction. This file is the contract both sides are tested
 * against.
 */

/** In the order the wizard offers them: kinds first, the general one last. */
export const TEMPLATE_KEYS = [
  "retail",
  "restaurant",
  "cafe-bar",
  "general",
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/**
 * Whether each template starts closed on Shabbat: scheduling's
 * `closedOnShabbat` as its row in `templates` leaves it. None sets it, so
 * each has the manifest's default, closed. The console's wizard starts its
 * question from here (`shabbatAnswerOf` in `business.ts`), so a template
 * that opens on Shabbat changes this too: `modules/templates.db.test.ts`
 * keeps the two equal.
 */
export const TEMPLATE_CLOSED_ON_SHABBAT: Readonly<
  Record<TemplateKey, boolean>
> = {
  retail: true,
  restaurant: true,
  "cafe-bar": true,
  general: true,
};

/**
 * At most this many roles a template names: two or three each (the roles
 * plan's R17), with room. A business adds up to twenty of its own
 * (`public.create_business_role`).
 */
export const MAX_TEMPLATE_ROLES = 5;

/**
 * A role's name as the database keeps it (`private.clean_role_name`): 1 to
 * 40 characters, no spaces at its ends and none doubled.
 */
const roleName = z
  .string()
  .min(1)
  .max(40)
  .refine((name) => name === name.trim().replace(/\s+/g, " "), {
    message: "A role's name has no spaces at its ends and none doubled",
  });

/**
 * A role a template names (the roles plan's R17): a manager or a worker by
 * another name, as a business names its own (`public.business_roles`), with
 * the keys where it differs from its base: those it holds that its base
 * doesn't by default (`gives`), and those its base holds by default that it
 * doesn't (`takes`), as `public.create_business_role` writes a role's rows.
 * A new business gets them (`public.apply_template`); one already set up
 * never does, so a template's roles change no business that has its own.
 */
export const templateRoleSeed = z.strictObject({
  name: roleName,
  nameEn: roleName.optional(),
  base: z.enum(["manager", "worker"]),
  gives: z.array(z.string()).default([]),
  takes: z.array(z.string()).default([]),
});

export type TemplateRoleSeed = z.infer<typeof templateRoleSeed>;

const moduleEntry = z.strictObject({
  enabled: z.boolean(),
  settings: z.record(z.string(), z.unknown()),
});

export const templateDefinition = z.strictObject({
  modules: z.partialRecord(z.enum(MODULE_KEYS), moduleEntry),
  openingHours,
  /** The business's own groups of people; none for a kind it can't know. */
  departments: departmentSeeds.default([]),
  /** The lists it starts with, pointing at its departments by key. */
  listTemplates: listTemplateSeeds.default([]),
  /** The roles it names, in the order the roles screen draws them. */
  roles: z.array(templateRoleSeed).default([]),
});

export type TemplateDefinition = z.infer<typeof templateDefinition>;

export type ValidTemplate = {
  modules: Record<ModuleKey, { enabled: boolean; settings: unknown }>;
  openingHours: z.infer<typeof openingHours>;
  departments: DepartmentSeed[];
  listTemplates: ListTemplateSeed[];
  roles: TemplateRoleSeed[];
};

/**
 * Checks a template (or a business it produced) against the manifests: every
 * module's settings valid with no unknown fields, every switched-on module's
 * requirements switched on too, no more tabs than the tab bar holds, lists
 * that point only at the template's own departments and shifts, and roles
 * that change only what an owner switches per role (`templateRoleProblem`). A module it
 * doesn't name starts off, with its defaults, so a module built for one
 * business touches no template. Throws with a readable message on the first
 * problem.
 */
export function validateTemplate(
  manifests: readonly ModuleManifest[],
  input: unknown,
): ValidTemplate {
  const parsed = templateDefinition.safeParse(input);
  if (!parsed.success) {
    throw new Error(`Invalid template: ${z.prettifyError(parsed.error)}`);
  }
  const { modules } = parsed.data;

  const result = {} as ValidTemplate["modules"];
  for (const manifest of manifests) {
    const entry = modules[manifest.key] ?? { enabled: false, settings: {} };
    const settings = validateModuleSettings(manifest, entry.settings);
    const unknown = Object.keys(entry.settings).filter(
      (field) => !(field in (settings as Record<string, unknown>)),
    );
    if (unknown.length > 0) {
      throw new Error(
        `Unknown settings for module ${manifest.key}: ${unknown.join(", ")}`,
      );
    }
    result[manifest.key] = { enabled: entry.enabled, settings };
  }

  const switchedOn = MODULE_KEYS.filter((key) => modules[key]?.enabled);
  const on = enabledModules(
    manifests,
    MODULE_KEYS.map((key) => ({
      key,
      enabled: modules[key]?.enabled ?? false,
      settings: modules[key]?.settings,
    })),
  );
  const blocked = switchedOn.filter((key) => !on.includes(key));
  if (blocked.length > 0) {
    throw new Error(
      `Modules switched on without what they require: ${blocked.join(", ")}`,
    );
  }
  if (!fitsTabBar(manifests, on)) {
    throw new Error(
      `More tabs than the tab bar holds (${MAX_MODULE_NAV}): ${on.join(", ")}`,
    );
  }

  const { departments, listTemplates } = parsed.data;
  const problem = listTemplateProblem(
    listTemplates,
    departments.map((d) => d.key),
    shiftKeysOf(result.scheduling?.settings),
  );
  if (problem) throw new Error(`Invalid template: ${problem}`);

  // The departments whose staff take orders (waiter mode P3) are the
  // template's own, as its lists' are: a key it doesn't have would leave
  // nobody taking orders there, without a word.
  const keys = departments.map((d) => d.key);
  const strange = takerKeysOf(result.order_taking?.settings).find(
    (key) => !keys.includes(key),
  );
  if (strange !== undefined) {
    throw new Error(
      `Invalid template: taking orders names a department the template doesn't have: ${strange}`,
    );
  }

  // A position or shift's department is the template's own too: a key it
  // doesn't have would record the shifts and hours under none, without a word.
  const stray = staffingDepartmentsOf(result.scheduling?.settings).find(
    (key) => !keys.includes(key),
  );
  if (stray !== undefined) {
    throw new Error(
      `Invalid template: a position or shift names a department the template doesn't have: ${stray}`,
    );
  }

  const { roles } = parsed.data;
  const roleProblem = templateRoleProblem(
    roles,
    declaredPermissions(manifests),
    on,
  );
  if (roleProblem) throw new Error(`Invalid template: ${roleProblem}`);

  return {
    modules: result,
    openingHours: parsed.data.openingHours,
    departments,
    listTemplates,
    roles,
  };
}

/**
 * What is wrong with a template's roles, or null: more than
 * `MAX_TEMPLATE_ROLES`, two by one name (in any case, as the database
 * refuses), or a role whose keys aren't what it changes. A key it gives or
 * takes is one an owner switches per role (`settable`), never pay (an
 * owner gives that to each person), of a module the template switches on (or
 * the team's and the management page's own), and named once: given only when
 * its base doesn't hold it by default, taken only when it does. What it holds
 * then holds what each of its keys requires (editing the schedule its view),
 * so no rule it brings is one that holds nothing.
 */
export function templateRoleProblem(
  roles: readonly TemplateRoleSeed[],
  catalogue: readonly PermissionEntry[],
  on: readonly ModuleKey[],
): string | null {
  if (roles.length > MAX_TEMPLATE_ROLES) {
    return `more than ${MAX_TEMPLATE_ROLES} roles`;
  }
  const names = new Set<string>();
  for (const role of roles) {
    const name = role.name.toLowerCase();
    if (names.has(name)) return `two roles named ${role.name}`;
    names.add(name);
  }

  const byKey = new Map<string, PermissionEntry>(
    catalogue.map((entry) => [entry.key, entry]),
  );
  for (const role of roles) {
    const named = [...role.gives, ...role.takes];
    const twice = named.find((key, i) => named.indexOf(key) !== i);
    if (twice !== undefined) {
      return `role ${role.name} names ${twice} twice`;
    }
    for (const key of named) {
      const entry = byKey.get(key);
      if (entry === undefined) return `role ${role.name}: unknown key ${key}`;
      if (entry.byOwner) {
        return `role ${role.name}: ${key} is given to each person, never to a role`;
      }
      if (!entry.settable) {
        return `role ${role.name}: ${key} isn't switched per role`;
      }
      if (entry.module !== null && !on.includes(entry.module)) {
        return `role ${role.name}: ${key} is of a module the template doesn't switch on`;
      }
      const byDefault = entry.defaultRoles.includes(role.base);
      if (role.gives.includes(key) && byDefault) {
        return `role ${role.name} gives ${key}, which its base holds already`;
      }
      if (role.takes.includes(key) && !byDefault) {
        return `role ${role.name} takes ${key}, which its base doesn't hold`;
      }
    }

    const holds = new Set(
      catalogue
        .filter(
          (entry) =>
            (entry.defaultRoles.includes(role.base) ||
              role.gives.includes(entry.key)) &&
            !role.takes.includes(entry.key),
        )
        .map((entry) => entry.key),
    );
    for (const key of holds) {
      const requires = byKey.get(key)?.requires ?? null;
      if (requires !== null && !holds.has(requires)) {
        return `role ${role.name} holds ${key} without ${requires}, which it requires`;
      }
    }
  }
  return null;
}

/** The departments taking orders' settings name, whatever they hold. */
function takerKeysOf(settings: unknown): string[] {
  const parsed = z
    .object({ takerDepartments: z.array(z.string()) })
    .safeParse(settings);
  return parsed.success ? parsed.data.takerDepartments : [];
}

/** The departments a scheduling settings' positions and shifts name. */
function staffingDepartmentsOf(settings: unknown): string[] {
  const named = z.array(z.object({ department: z.string().optional() }));
  const parsed = z
    .object({ positions: named.default([]), shifts: named.default([]) })
    .safeParse(settings);
  if (!parsed.success) return [];
  return [...parsed.data.positions, ...parsed.data.shifts].flatMap((item) =>
    item.department === undefined ? [] : [item.department],
  );
}

/** The keys of a scheduling settings' shift pattern, whatever it holds. */
function shiftKeysOf(settings: unknown): string[] {
  const parsed = z
    .object({ shifts: z.array(z.object({ key: z.string() })) })
    .safeParse(settings);
  return parsed.success ? parsed.data.shifts.map((shift) => shift.key) : [];
}
