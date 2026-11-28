import { isStaff, type Role, type Viewer } from "./modules";
import type { NamedRole } from "./role-access";

/**
 * Who sees pay (payroll P2 and P3; Orel, 8 and 9 November 2026, issue #1).
 * `clock.payroll` opens everyone's hours for payroll, and from P4 wages,
 * payroll details and estimates. Owners and accountants always hold it; an
 * owner gives it to managers or workers as a role, or to one person. The
 * database decides every read (`private.holds_perm`); these say what the
 * screens offer.
 */

/** The permission that opens the pay screens. */
export const PAY_PERMISSION = "clock.payroll";

/**
 * Whether the viewer opens the pay screens: they hold `clock.payroll`, as
 * `public.my_permissions` says, and nothing else decides it. A view as an owner
 * or a manager holds it never, as an accountant always: by role, a view as
 * owner would open the screens and read no pay at all.
 */
export function canSeePay(viewer: Viewer): boolean {
  return viewer.perms.includes(PAY_PERMISSION);
}

/** Who gives pay access, and adds an accountant: the owner (and the team, from the console). */
export function canGrantPay(role: Role): boolean {
  return role === "owner";
}

/** The roles an owner switches pay access on or off for, in the order shown. */
export const PAY_ROLES = [
  "manager",
  "worker",
] as const satisfies readonly Role[];

export type PayRole = (typeof PAY_ROLES)[number];

/**
 * More people than this seeing pay moves a business up a security level
 * (profile design §4.2): the access screen says so.
 */
export const PAY_HOLDERS_WARNING = 10;

/** Someone in the business, as the access screen counts them. */
export type PayHolderCandidate = {
  userId: string;
  role: Role;
  /**
   * The role the business named that they hold (the roles plan's R11b),
   * built on `role`; null for the role itself.
   */
  namedRole: Pick<NamedRole, "id"> | null;
  /** Given pay access to them alone (`memberships.perms`). */
  personal: boolean;
};

/**
 * Whether their role gives them pay: one the business gives it to, held as
 * it is. A role the business named never does, whatever it is built on
 * (`private.role_gives` refuses it a key an owner gives, the roles plan's
 * R11a), so its people see pay only by their own access (R11e).
 */
export function coveredByRole(
  person: Pick<PayHolderCandidate, "role" | "namedRole">,
  roles: readonly Role[],
): boolean {
  return person.namedRole === null && roles.includes(person.role);
}

/**
 * Whether they hold (or would hold) a role the business named built on one
 * it gives pay to: that role's switch reads as theirs too and isn't
 * (`coveredByRole`), so they see pay only by their own access. `namedRole`
 * is the named role, or its id as a role choice names it.
 */
export function namedOnPayRole(
  person: { role: Role; namedRole: string | Pick<NamedRole, "id"> | null },
  roles: readonly Role[],
): boolean {
  return person.namedRole !== null && roles.includes(person.role);
}

/**
 * The roles the business named that `people` hold on a role it gives pay to
 * (`namedOnPayRole`), each once and in the order first held, with the role
 * it is built on: the access screen names each, for those it still offers.
 */
export function namedRolesBesidePay<R extends Pick<NamedRole, "id">>(
  people: readonly { role: Role; namedRole: R | null }[],
  roles: readonly Role[],
): { namedRole: R; base: Role }[] {
  const named: { namedRole: R; base: Role }[] = [];
  for (const person of people) {
    const role = person.namedRole;
    if (role === null || !namedOnPayRole(person, roles)) continue;
    if (named.some((seen) => seen.namedRole.id === role.id)) continue;
    named.push({ namedRole: role, base: person.role });
  }
  return named;
}

/**
 * How many active people see pay: owners and accountants always, everyone
 * whose role gives it (`coveredByRole`), and everyone given it personally,
 * each once.
 */
export function payHolderCount(
  people: readonly PayHolderCandidate[],
  roles: readonly Role[],
): number {
  return people.filter(
    (person) =>
      person.role === "owner" ||
      !isStaff(person.role) ||
      coveredByRole(person, roles) ||
      person.personal,
  ).length;
}

/** Whether the count is past the warning. */
export function overPayHoldersWarning(count: number): boolean {
  return count > PAY_HOLDERS_WARNING;
}

/**
 * Who may be given pay access personally: active staff who hold it neither as
 * owners nor by their role (`coveredByRole`: someone in a role the business
 * named is offered), and don't have it yet. Never the giver.
 */
export function canGetPersonalPay(
  person: PayHolderCandidate,
  roles: readonly Role[],
  giverId: string,
): boolean {
  return (
    person.userId !== giverId &&
    person.role !== "owner" &&
    isStaff(person.role) &&
    !coveredByRole(person, roles) &&
    !person.personal
  );
}

/**
 * Whether the business has anyone pay access is given to, by role or on their
 * own: a manager or a worker. A business the team has just set up may have
 * nobody yet, or only its owner, and the access screen says so rather than
 * that everyone already sees pay.
 */
export function hasPayRoleStaff(people: readonly { role: Role }[]): boolean {
  return people.some((person) =>
    (PAY_ROLES as readonly Role[]).includes(person.role),
  );
}

/**
 * What the reader may do with someone's hourly wage and details for payroll
 * (payroll P4 and P5): the person page's cards and the screen of everyone's
 * details (closing the pilot, PR 22) both go by it, and the database says the
 * same (`public.set_hourly_wage`, `public.set_payroll_details`).
 */
export type WageCan =
  /** Set it: a pay holder, for someone else. */
  | "set"
  /** It is their own: someone else sets it. */
  | "own"
  /** It is an owner's own: only the business's other owners set it. */
  | "ownOwner"
  /** It is the only owner's own: nobody sets it here. */
  | "soleOwner"
  /** It is an owner's, and they are no owner. */
  | "ownerOnly"
  /** Someone from ConceptApp is looking; nothing can be pressed. */
  | "viewOnly";

/**
 * What `reader`, a pay holder, may do with `person`'s wage and details:
 * nothing in a view, and never their own or, but for an owner, an owner's.
 * An owner's own is set only by another active owner of the business
 * (`people`), so the only owner's is set by nobody here.
 */
export function wageCan(
  reader: { userId: string; role: Role; viewOnly: boolean },
  person: { userId: string; role: Role },
  people: readonly { userId: string; role: Role; active: boolean }[],
): WageCan {
  if (reader.viewOnly) return "viewOnly";
  if (person.userId === reader.userId) {
    if (person.role !== "owner") return "own";
    return people.some(
      (other) =>
        other.role === "owner" &&
        other.active &&
        other.userId !== person.userId,
    )
      ? "ownOwner"
      : "soleOwner";
  }
  if (person.role === "owner" && reader.role !== "owner") return "ownerOnly";
  return "set";
}

/**
 * The order the access screen lists people in, the owner's and the console's
 * alike: by name in Hebrew order, and those without one last.
 */
export function accessOrder(
  a: { name: string | null },
  b: { name: string | null },
): number {
  return (
    (a.name === null ? 1 : 0) - (b.name === null ? 1 : 0) ||
    (a.name ?? "").localeCompare(b.name ?? "", "he")
  );
}

/** The day of the month up to which the pay screens open on the month before. */
export const PAY_MONTH_TURNS_ON = 10;

/**
 * The month the pay screens open on, from the business's date today
 * (`YYYY-MM-DD`): the month before until the 10th, when payroll is done for
 * it, and this month from the 11th.
 */
export function defaultPayMonth(today: string): string {
  const day = Number(today.slice(8, 10));
  const month = today.slice(0, 7);
  return day <= PAY_MONTH_TURNS_ON ? previousMonth(month) : month;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * The month from the address (`?month=`), when it is a real month no later
 * than the current one; the default month otherwise.
 */
export function payMonthFrom(
  asked: unknown,
  currentMonth: string,
  fallback: string,
): string {
  return typeof asked === "string" && MONTH.test(asked) && asked <= currentMonth
    ? asked
    : fallback;
}

function previousMonth(month: string): string {
  const [year = 0, index = 1] = month.split("-").map(Number);
  return index === 1
    ? `${year - 1}-12`
    : `${year}-${String(index - 1).padStart(2, "0")}`;
}

/**
 * Hours as payroll writes them: minutes summed first, then to hours with two
 * decimals (`168.50`), never a sum of rounded days.
 */
export function decimalHours(minutes: number): string {
  return (Math.max(0, minutes) / 60).toFixed(2);
}
