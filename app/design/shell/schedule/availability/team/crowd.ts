import type { AvailabilityAnswer } from "@domain/availability";
import type { TeamMember } from "@domain/team";
import { staff, teamMembers } from "../../../data";
import { demoWeek } from "../week";

/*
 * Eighty more workers for the team's availability twin (`?state=many`, the
 * heavy pages, step 3), so each list holds more than the 40 it draws at
 * first. Their names pair the first names and the family names of the ten
 * people the twin already has (the team's and the staff's, split at the
 * first space, so a family name of two words stays one), leaving out each
 * real pair: 90 names that are nobody's, of which the first 80 in a fixed
 * order, so no two repeat. No words of the app's here, only the twin's own
 * names, rearranged.
 */

const real = [
  ...new Set([
    ...teamMembers.flatMap((member) => (member.name ? [member.name] : [])),
    ...staff.map((person) => person.name),
  ]),
];

const split = (name: string) => {
  const space = name.indexOf(" ");
  return space < 0
    ? { first: name, family: "" }
    : { first: name.slice(0, space), family: name.slice(space + 1) };
};

const firsts = real.map((name) => split(name).first);
const families = real.map((name) => split(name).family);

const names = firsts
  .flatMap((first) => families.map((family) => `${first} ${family}`))
  .filter((name) => !real.includes(name))
  .slice(0, 80);

const two = (n: number) => String(n).padStart(2, "0");

/** The crowd's workers: ids crowd-01 to crowd-80, a phone each, no photo. */
export const crowd: TeamMember[] = names.map((name, i) => ({
  userId: `crowd-${two(i + 1)}`,
  name,
  phone: `+9725420000${two(i + 1)}`,
  role: "worker",
  namedRole: null,
  photo: null,
  addressForm: null,
}));

/**
 * The first 39 sent theirs for the demo week, on 27 October, before the due
 * moment: five to seven days each, mornings or evenings. The other 41
 * haven't.
 */
export const crowdAnswers: AvailabilityAnswer[] = crowd
  .slice(0, 39)
  .map((person, i) => ({
    userId: person.userId,
    note: null,
    updatedAt: new Date(
      Date.parse("2026-10-27T06:00:00.000Z") + i * 11 * 60_000,
    ).toISOString(),
    ranges: demoWeek.dates
      .slice(0, 5 + (i % 3))
      .map((day, d) =>
        (i + d) % 2 === 0
          ? { day, start: "08:00", end: "16:00" }
          : { day, start: "16:00", end: "23:00" },
      ),
  }));
