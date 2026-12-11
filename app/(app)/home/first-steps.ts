import "server-only";
import { getDepartments } from "@db/departments";
import { firstStepsHiddenFor } from "@db/first-steps";
import { hasPublishedWeek } from "@db/schedule";
import type { MemberBusiness } from "@db/session";
import {
  FIRST_STEPS_HIDDEN_COOKIE,
  type FirstStepsData,
  type FirstStepsFacts,
  firstSteps,
  firstStepsHidden,
  NO_TEAM_PROGRESS,
  stepsLeft,
  teamProgress,
} from "@domain/first-steps";
import { isDemoBusiness } from "@domain/passive-sign-in";
import { shabbatCityOf } from "@domain/shabbat";
import { canWrite } from "@domain/view-as";
import { cookies } from "next/headers";
import { cache } from "react";
import { shabbatCityState } from "../manage/manage";
import { currentMember } from "../member";
import { currentModuleSettings, currentModules } from "../modules";
import { currentTeam } from "../team";

/**
 * The owner's first steps for Today, once per request (`@domain/first-steps`),
 * from what the business already holds, each read under the owner's own
 * session: the team, the modules' settings, the departments and whether a
 * week was ever published. Null for anyone but an owner, in a demo business
 * (shown as one already at work, and the restaurant's week isn't published
 * after each reset), once every counted step is done, and when the owner hid
 * them, on any of their devices (`hiddenByOwner`, known issue 22). The
 * ConceptApp team viewing as the owner reads them whatever their own device
 * says, with no way to hide them. A failed read
 * leaves the card out rather than Today.
 */
export const currentFirstSteps = cache(
  async (): Promise<FirstStepsData | null> => {
    const member = await currentMember();
    const membership = member?.membership;
    if (!member || membership?.role !== "owner") return null;
    const { business } = membership;
    if (isDemoBusiness(business.slug)) return null;
    const viewing = !canWrite(member.viewing);
    if (!viewing && (await hiddenByOwner(business.id))) return null;
    try {
      const steps = firstSteps(await factsOf(business));
      return stepsLeft(steps) === 0 ? null : { steps, hides: !viewing };
    } catch (error) {
      console.error(
        "reading the first steps failed",
        (error as { code?: string }).code ?? "without a code",
      );
      return null;
    }
  },
);

/**
 * How many first steps are left that the owner hid, for "החזרת הצעדים
 * הראשונים" on their profile: null when there is nothing to bring back (anyone
 * but an owner as themselves, a demo business, steps not hidden, or every
 * counted step done). A failed read leaves the row out.
 */
export const currentHiddenFirstSteps = cache(
  async (): Promise<number | null> => {
    const member = await currentMember();
    const membership = member?.membership;
    if (!member || membership?.role !== "owner") return null;
    if (!canWrite(member.viewing)) return null;
    const { business } = membership;
    if (isDemoBusiness(business.slug)) return null;
    if (!(await hiddenByOwner(business.id))) return null;
    try {
      const left = stepsLeft(firstSteps(await factsOf(business)));
      return left === 0 ? null : left;
    } catch (error) {
      console.error(
        "reading the hidden first steps failed",
        (error as { code?: string }).code ?? "without a code",
      );
      return null;
    }
  },
);

/**
 * Whether the signed-in owner hid the first steps of `businessId`: their
 * choice kept in the database, on all their devices (known issue 22), and
 * the device's cookie where none is kept (a hide from before the migration,
 * a hide the database couldn't keep, or a failed read).
 */
async function hiddenByOwner(businessId: string): Promise<boolean> {
  const kept = await firstStepsHiddenFor(businessId);
  if (kept !== null) return kept;
  return firstStepsHidden(
    (await cookies()).get(FIRST_STEPS_HIDDEN_COOKIE)?.value,
    businessId,
  );
}

/** What the steps are worked out from; a module that is off isn't read. */
async function factsOf(business: MemberBusiness): Promise<FirstStepsFacts> {
  const enabled = await currentModules();
  const [team, scheduling, lists, timeClock] = await Promise.all([
    currentTeam(),
    enabled.includes("scheduling")
      ? Promise.all([
          currentModuleSettings("scheduling"),
          hasPublishedWeek(business.id),
        ]).then(([settings, published]) => ({
          positions: settings.positions.length,
          patterns: settings.shifts.length,
          published,
        }))
      : null,
    enabled.includes("lists")
      ? getDepartments(business.id).then((departments) => {
          // Before the departments' migration reaches a project, none.
          const live =
            departments === "notYet"
              ? []
              : departments.filter((d) => d.archivedAt === null);
          return {
            departments: live.length,
            empty: live.filter((d) => d.members.length === 0).length,
          };
        })
      : null,
    enabled.includes("time_clock")
      ? currentModuleSettings("time_clock").then((settings) => ({
          requirePunchCode: settings.requirePunchCode,
        }))
      : null,
  ]);
  return {
    // An owner always sees the team; none would read as nobody joined.
    team: team ? teamProgress(team) : NO_TEAM_PROGRESS,
    details: {
      address: business.address,
      // As /manage asks for it: only where the schedule closes on Shabbat.
      cityMissing:
        shabbatCityState(business.modules, {
          name: business.name,
          accent: business.accent,
          address: business.address,
          shabbatCity: shabbatCityOf(business.place.shabbatCity),
        }) === "missing",
    },
    scheduling,
    lists,
    timeClock,
  };
}
