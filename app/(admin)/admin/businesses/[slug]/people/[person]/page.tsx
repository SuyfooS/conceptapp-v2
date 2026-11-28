import { getBusinessSetup } from "@db/admin";
import { getConsolePerson } from "@db/phone-change";
import { isUuid } from "@domain/activity";
import { isDemoBusiness } from "@domain/passive-sign-in";
import { platformCan } from "@domain/platform";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { currentPlatformRole } from "../../../../../staff";
import { changeNumberAction } from "./actions";
import { PhoneChangeView } from "./phone-change-view";

export async function generateMetadata(): Promise<Metadata> {
  // The page's own name, not the person's: reading them needs the signed-in
  // person, and the page itself checks they may.
  const t = await getTranslations("admin.person");
  return { title: t("metaTitle") };
}

/**
 * Someone on a business's staff, from the console, for their sign-in number
 * (closing the pilot, PR 23): a platform admin's alone (`staff.phone`), as
 * `public.change_sign_in_number` is. Not found for anyone else, onboarders
 * too; for an unknown business, a demo one (its people keep their numbers:
 * the demo door signs them in) and someone not on its staff now. The person
 * is read with the secret key, the team being no member (`getConsolePerson`).
 */
export default async function ConsolePersonPage({
  params,
}: PageProps<"/admin/businesses/[slug]/people/[person]">) {
  const role = await currentPlatformRole();
  if (!platformCan(role, "staff.phone")) notFound();
  const { slug, person: personId } = await params;
  if (!isUuid(personId) || isDemoBusiness(slug)) notFound();
  const business = await getBusinessSetup(slug);
  if (!business) notFound();
  const person = await getConsolePerson(business.id, personId);
  if (!person) notFound();
  return (
    <PhoneChangeView
      person={person}
      business={{
        name: business.name,
        href: `/admin/businesses/${business.slug}`,
      }}
      // The action asks the same again before it writes.
      change={changeNumberAction.bind(null, {
        businessId: business.id,
        personId: person.userId,
      })}
    />
  );
}
