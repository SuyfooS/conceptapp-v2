import type { SetupPerson } from "@db/admin";
import type { ConsolePerson } from "@db/phone-change";
import { setups } from "../../../../data";

/**
 * The console demo's members, each by their place among their business's
 * members (`0`, `1`…), as the twin of a person's page for their sign-in
 * number reads them (closing the pilot, PR 23). An invite is nobody's page.
 */
function membersOf(slug: string): SetupPerson[] {
  return (setups[slug]?.business.people ?? []).filter(
    (person) => person.status === "member",
  );
}

/** Every business's members, as their pages' params. */
export function demoPeopleParams(): { slug: string; person: string }[] {
  return Object.keys(setups).flatMap((slug) =>
    membersOf(slug).map((_, index) => ({ slug, person: String(index) })),
  );
}

/** The twin's page for a member, or none for an invite. */
export function demoPersonHref(
  slug: string,
  person: SetupPerson,
): string | null {
  const index = membersOf(slug).indexOf(person);
  return index < 0
    ? null
    : `/design/console/businesses/${slug}/people/${index}`;
}

/**
 * The member at `person` as the real page reads them, or null; `team`
 * stands them on the ConceptApp team.
 */
export function demoPerson(
  slug: string,
  person: string,
  team: boolean,
): ConsolePerson | null {
  const member = /^\d+$/.test(person)
    ? membersOf(slug)[Number(person)]
    : undefined;
  if (!member) return null;
  return {
    userId: `${slug}-${person}`,
    name: member.name || null,
    phone: member.phone,
    role: member.role,
    team,
  };
}
