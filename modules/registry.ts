import type { ModuleKey, ModuleManifest } from "@domain/modules";
import { declaredPermissions } from "@domain/permissions";
import { manifest as assistant } from "./assistant/manifest";
import { manifest as calendar } from "./calendar/manifest";
import { manifest as chat } from "./chat/manifest";
import { manifest as employeeFiles } from "./employee_files/manifest";
import { manifest as insights } from "./insights/manifest";
import { manifest as lists } from "./lists/manifest";
import { manifest as notifications } from "./notifications/manifest";
import { manifest as orderTaking } from "./order_taking/manifest";
import { manifest as reservations } from "./reservations/manifest";
import { manifest as scheduling } from "./scheduling/manifest";
import { manifest as storefront } from "./storefront/manifest";
import { manifest as timeClock } from "./time_clock/manifest";

/**
 * Every module, in nav order. The app builds navigation, home cards and
 * module gates from this list and the business's `business_modules` rows;
 * no screen checks a module by hand.
 */
export const manifests = [
  scheduling,
  timeClock,
  reservations,
  storefront,
  notifications,
  lists,
  chat,
  orderTaking,
  employeeFiles,
  insights,
  assistant,
  calendar,
] as const satisfies readonly ModuleManifest[];

export type Manifests = typeof manifests;

/**
 * Every permission, the modules' and the core ones, as
 * `public.permission_keys` holds them: what the session computes today's
 * answer from while the database can't give its own (`@db/session`).
 */
export const permissions = declaredPermissions(manifests);

export function manifestFor<Key extends ModuleKey>(
  key: Key,
): Extract<Manifests[number], { key: Key }> {
  const found = manifests.find((m) => m.key === key);
  if (!found) throw new Error(`No manifest for module ${key}`);
  return found as Extract<Manifests[number], { key: Key }>;
}
