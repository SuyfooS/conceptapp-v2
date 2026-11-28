import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { PhoneChangeState } from "../../../../../../(admin)/admin/businesses/[slug]/people/[person]/phone-change-types";
import { PhoneChangeView } from "../../../../../../(admin)/admin/businesses/[slug]/people/[person]/phone-change-view";
import { demoChangeNumber } from "../../../../actions";
import { setups } from "../../../../data";
import { demoPeopleParams, demoPerson } from "./demo-people";

export const generateStaticParams = demoPeopleParams;

type Props = {
  params: Promise<{ slug: string; person: string }>;
  searchParams: Promise<{ state?: string }>;
};

/** A number the twin's people don't have, for the change just made. */
const NEW_NUMBER = "+972501112233";

// The real page for a member's sign-in number (closing the pilot, PR 23),
// with a mock person and the demo's stand-in action: the form's own checks,
// the number they have refused as already theirs, nothing stored. `?state=`
// `done`: the number just changed, with the way back to the one it
// replaced; `taken`: refused, another account has the number; `mismatch`:
// the second field typed otherwise; `team`: someone on the ConceptApp team,
// whose number changes in SQL alone.
export default function ConsolePersonDemo({ params, searchParams }: Props) {
  return (
    <Suspense>
      <Demo params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Demo({ params, searchParams }: Props) {
  const [{ slug, person: index }, { state }] = await Promise.all([
    params,
    searchParams,
  ]);
  const setup = setups[slug];
  const person = demoPerson(slug, index, state === "team");
  if (!setup || !person) notFound();
  const initial: PhoneChangeState =
    state === "done"
      ? { done: { phone: NEW_NUMBER, previous: person.phone } }
      : state === "taken"
        ? { failure: "taken" }
        : state === "mismatch"
          ? { errors: { again: "mismatch" } }
          : {};
  return (
    <PhoneChangeView
      person={person}
      business={{
        name: setup.business.name,
        href: `/design/console/businesses/${slug}`,
      }}
      change={demoChangeNumber.bind(null, person.phone)}
      initial={initial}
    />
  );
}
