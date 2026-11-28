import type { ConsolePerson } from "@db/phone-change";
import { displayIsraeliMobile } from "@domain/phone";
import { Card, CardText } from "@ui/card";
import { PageBody, PageHeader, PageSection } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import { PersonAvatar } from "@ui/person-row";
import {
  BellOff,
  CalendarClock,
  MailX,
  MessageSquareLock,
  ShieldCheck,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PhoneChangeForm } from "./phone-change-form";
import type { PhoneChangeState } from "./phone-change-types";

/**
 * A person's page in the console, for their sign-in number (closing the
 * pilot, PR 23; known issue 102): who they are in the business, the number
 * they sign in with now, what a change does and what it doesn't (the same
 * account, so the hours, chat and month's pay stay; the code goes to the
 * new number only, and every phone signed in is signed out within the hour;
 * an invite still open for the new number where they are on the staff is
 * deleted, so it can't change their role; a week with no bank account
 * change and no files opened; nobody is sent anything), and the form, the
 * new number typed twice. Its
 * one main action, "החלפת המספר", in the accent. Someone on the ConceptApp
 * team gets a line in place of the form: their numbers change in SQL alone.
 * Phone: one column, the number first; tablet and desktop: the number and
 * what a change does beside the form. Also rendered with mock data on
 * /design/console/businesses/[slug]/people/[person].
 */
export async function PhoneChangeView({
  person,
  business,
  change,
  initial,
}: {
  person: ConsolePerson;
  /** The business the page is for, and the way back to its page. */
  business: { name: string; href: string };
  /** `changeNumberAction` bound to the business and the person, or the demo's. */
  change: (prev: PhoneChangeState, form: FormData) => Promise<PhoneChangeState>;
  /** What the form shows first: nothing answered, but on the design demo. */
  initial?: PhoneChangeState;
}) {
  const t = await getTranslations("admin.person");
  const tRoles = await getTranslations("admin.memberRoles");
  const name = person.name ?? t("noName");
  const ltr = (chunks: ReactNode) => <span dir="ltr">{chunks}</span>;

  const keeps: { icon: ReactNode; text: string }[] = [
    { icon: <ShieldCheck />, text: t("keeps.account") },
    { icon: <MessageSquareLock />, text: t("keeps.code") },
    { icon: <MailX />, text: t("keeps.invites") },
    { icon: <CalendarClock />, text: t("keeps.week") },
    { icon: <BellOff />, text: t("keeps.nothingSent") },
  ];

  return (
    <PageBody className={pageGlowClass}>
      <PageHeader
        back={{ href: business.href, label: business.name }}
        title={name}
        subtitle={t("subtitle", {
          role: tRoles(person.role),
          business: business.name,
        })}
      />
      <div className="flex flex-col gap-6 md:grid md:grid-cols-2 md:items-start md:gap-8">
        <div className="flex flex-col gap-6">
          <Card tone="flat" padding="lg" className="flex items-center gap-4">
            <PersonAvatar name={person.name} />
            <span className="flex min-w-0 flex-col">
              <span className="text-ink-2 text-sm">{t("current.title")}</span>
              <span className="font-semibold text-lg">
                {person.phone
                  ? ltr(displayIsraeliMobile(person.phone))
                  : t("current.none")}
              </span>
            </span>
          </Card>
          <PageSection title={t("keeps.title")}>
            <ul className="flex flex-col gap-4 rounded-card bg-surface p-5 shadow-card">
              {keeps.map((line) => (
                <li key={line.text} className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-ink-2 [&_svg]:size-[18px]"
                  >
                    {line.icon}
                  </span>
                  <span className="text-pretty text-base">{line.text}</span>
                </li>
              ))}
            </ul>
          </PageSection>
        </div>
        {person.team ? (
          <Card tone="flat" padding="lg">
            <CardText>{t("team", { name })}</CardText>
          </Card>
        ) : (
          <PhoneChangeForm
            name={name}
            business={business}
            change={change}
            initial={initial}
          />
        )}
      </div>
    </PageBody>
  );
}
