import type { TeamInvite, TeamMember } from "@domain/team";
import { teamToday } from "../data";
import { crowd } from "../schedule/availability/team/crowd";

/*
 * A team past the 40 each list draws at first (`?state=many`, the heavy
 * pages, step 4), from the availability twin's crowd of eighty workers who
 * are nobody: the first forty join the team, and the other forty are open
 * invites to workers, a week from the twin's today. No words of the app's
 * here, only the twin's own names, rearranged.
 */

/** Forty more workers on the team: crowd-01 to crowd-40. */
export const manyMembers: TeamMember[] = crowd.slice(0, 40);

/** Forty open invites to workers, each to one of crowd-41 to crowd-80. */
export const manyInvites: TeamInvite[] = crowd
  .slice(40, 80)
  // Every one of the crowd has a number.
  .flatMap((person): TeamInvite[] =>
    person.phone
      ? [
          {
            id: `invite-${person.userId}`,
            name: person.name,
            phone: person.phone,
            role: "worker",
            expiresAt: new Date(
              teamToday.getTime() + 7 * 86_400_000,
            ).toISOString(),
          },
        ]
      : [],
  );
