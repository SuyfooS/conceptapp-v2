/**
 * The ConceptApp team's roles in the admin console (`platform_staff` in the
 * database). Separate from business roles: a platform role never gives a
 * place inside a business.
 */
export const PLATFORM_ROLES = ["platform_admin", "onboarder"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

/** What a console screen or server action may do. */
export const PLATFORM_ACTIONS = [
  "businesses.read",
  "businesses.create",
  "businesses.edit",
  "businesses.view_as",
  "businesses.delete",
  "staff.invite",
  /**
   * A person's sign-in number, changed from the console (closing the pilot,
   * PR 23): every SMS code goes to it from then on, so it stays with
   * platform admins. `public.change_sign_in_number` refuses anyone else.
   */
  "staff.phone",
  "templates.edit",
  "billing.manage",
  /**
   * The console's card for errors and the database's jobs (closing the pilot,
   * PR 14): the running of the site, which platform admins fix (Vault,
   * Vercel). `public.admin_health` refuses anyone else.
   */
  "health.read",
] as const;
export type PlatformAction = (typeof PLATFORM_ACTIONS)[number];

/**
 * Onboarders set businesses up, invite their staff and view the app as a
 * role to check it; deleting, templates, billing and the site's errors and
 * jobs stay with platform admins.
 */
const ONBOARDER: ReadonlySet<PlatformAction> = new Set([
  "businesses.read",
  "businesses.create",
  "businesses.edit",
  "businesses.view_as",
  "staff.invite",
]);

/** True when the role may perform the action. No role (null) may do nothing. */
export function platformCan(
  role: PlatformRole | null,
  action: PlatformAction,
): boolean {
  if (role === "platform_admin") return true;
  if (role === "onboarder") return ONBOARDER.has(action);
  return false;
}

/**
 * What the console's "מי רואה שכר" lets a team role do in a business (Orel's
 * payroll decision 1, 9 November 2026: the owner, and the ConceptApp team from
 * the console). Changing it takes `staff.invite`: the console's add-person
 * page lets a role holding it invite anyone in any role, an accountant
 * included, and an accountant always sees pay, so switching a role's or a
 * person's access gives no power the role lacks. A role that only reads
 * businesses would see the screen without changing it ("read"); none does
 * today, so both platform admins and onboarders change it. Off the team:
 * nothing (null), and the page is not found.
 */
export function consolePayAccess(
  role: PlatformRole | null,
): "change" | "read" | null {
  if (!platformCan(role, "businesses.read")) return null;
  return platformCan(role, "staff.invite") ? "change" : "read";
}

/**
 * What the console's "תפקידים והרשאות" lets a team role do in a business
 * (Orel, 15 November 2026, issue #1, Q5: the owner, and the ConceptApp team
 * from the console, as who sees pay), gated as "מי רואה שכר" is: changing
 * it takes `staff.invite`, since a role holding it invites anyone in any
 * role, an owner included, who changes all of it, so switching what a role
 * does gives no power the role lacks. A role that only reads businesses sees
 * it without changing it ("read"); off the team, nothing (null).
 */
export function consoleRolesAccess(
  role: PlatformRole | null,
): "change" | "read" | null {
  return consolePayAccess(role);
}
