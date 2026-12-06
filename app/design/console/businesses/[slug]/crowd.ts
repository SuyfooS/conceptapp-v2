import type { BusinessSetup, SetupPerson } from "@db/admin";
import { setups } from "../../data";

/*
 * Forty-two more workers for the console's page of a business on its twin
 * (`?people=many`, the heavy pages, step 5), so the demo restaurant has more
 * members than the 40 each shape draws at first. Their names pair the first
 * and the family names of the console demo's seven named people (split at
 * the first space, so a family name of two words stays one), leaving out
 * each real pair: exactly 42 names that are nobody's, each once. Numbers
 * from +972543000001 up, which no demo person has. No words of the app's
 * here, only the twin's own names, rearranged. None of them is in `setups`,
 * so none has a page of their own.
 */

const real = [
  ...new Set(
    Object.values(setups).flatMap(({ business }) =>
      business.people.flatMap((person) => (person.name ? [person.name] : [])),
    ),
  ),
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
  .filter((name) => !real.includes(name));

const two = (n: number) => String(n).padStart(2, "0");

/** The crowd's workers, members all, each with a number. */
export const crowd: SetupPerson[] = names.map((name, i) => ({
  name,
  phone: `+9725430000${two(i + 1)}`,
  role: "worker",
  status: "member",
  inviteId: null,
  expiresAt: null,
}));

/**
 * The business with the crowd after its own members and before its
 * invites, as admin_business lists members first.
 */
export function withCrowd(business: BusinessSetup): BusinessSetup {
  const members = business.people.filter((p) => p.status === "member");
  const invites = business.people.filter((p) => p.status !== "member");
  return { ...business, people: [...members, ...crowd, ...invites] };
}
