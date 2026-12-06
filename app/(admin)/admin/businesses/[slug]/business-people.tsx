"use client";

import { displayIsraeliMobile } from "@domain/phone";
import { Badge } from "@ui/badge";
import { cn } from "@ui/cn";
import { PersonAvatar, PersonList, PersonRow } from "@ui/person-row";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ComponentProps, useMemo } from "react";
import type { InviteShareSetup } from "@/app/invite-share";
import { InviteLink } from "./invite-link";
import { type PeoplePack, type PersonShown, unpackPeople } from "./people-pack";

const th = "px-5 pt-4 pb-2.5 text-start font-medium text-ink-2 text-sm";
const td = "px-5 py-3 border-line border-t";

/**
 * A business's people on the console's page, drawn in the browser from one
 * compact copy (`PeoplePack`, the heavy pages, step 5): the list on phones
 * and tablets, the table on desktop, both from the same rows read back
 * once, so the data and the words are the same in each shape. Every member,
 * then every invite, each with its link press (`InviteLink`). The words are
 * the console's own, and an invite's link goes out in the business's
 * sentence (the page's `WordingProvider`). A memo is enough: a row's own
 * state (a link made, a refusal) lives in its InviteLink, keyed by the
 * invite, and nothing depends on the lists' identity.
 */
export function BusinessPeople({
  pack,
  share,
  issue,
}: {
  pack: PeoplePack;
  /** Where each link goes on WhatsApp (`InviteShare`). */
  share: InviteShareSetup;
  /** `inviteLinkAction`, or the design demo's stand-in. */
  issue: ComponentProps<typeof InviteLink>["issue"];
}) {
  const t = useTranslations("admin");
  const { members, invites } = useMemo(() => unpackPeople(pack), [pack]);
  const name = (n: string) => n || t("setup.people.noName");
  const phone = (p: string | null) =>
    p ? <span dir="ltr">{displayIsraeliMobile(p)}</span> : null;
  // One nobody got a link for yet (the wizard's) says so, as the owners'
  // Team screen does: never "הוזמן", nor "ההזמנה פגה" once its date passed.
  const status = (s: PersonShown["status"]) =>
    s === "expired" ? (
      <Badge tone="danger">{t("setup.people.expired")}</Badge>
    ) : s === "invited" ? (
      <Badge tone="warning">{t("setup.people.invited")}</Badge>
    ) : s === "pending" ? (
      <Badge tone="accent">{t("setup.people.pending")}</Badge>
    ) : (
      <span className="text-ink-2">{t("setup.people.member")}</span>
    );
  // Keyed by the invite, so a renewed one keeps its new link on screen when
  // the page reads again and the row moves up.
  const key = (p: PersonShown) =>
    p.inviteId ?? `member-${p.phone ?? ""}-${p.name}`;
  // An invite's link, and for one waiting for its first who sends it: an
  // owner's is made and sent from here (a business the wizard opened has no
  // owner yet to send it), anyone else's by the owners, from /team. In the
  // same wrapper whatever its state: making a link reads the page again, and
  // the row it was made on is "הוזמן" now; a slot that changed its element
  // would draw a new press in place of the link just made.
  const invite = (p: PersonShown) => {
    if (!p.inviteId) return null;
    return (
      <div className="flex flex-col gap-2">
        {p.status === "pending" ? (
          <p className="text-pretty text-ink-2 text-sm">
            {t(
              p.role === "owner"
                ? "setup.people.ownerPendingHint"
                : "setup.people.pendingHint",
            )}
          </p>
        ) : null}
        <InviteLink
          inviteId={p.inviteId}
          name={name(p.name)}
          phone={p.phone}
          share={share}
          // The owner's first link, from here, says it is theirs to manage.
          words={p.role === "owner" ? "owner" : "team"}
          renew={p.status === "expired"}
          issue={issue}
        />
      </div>
    );
  };
  // Their own page, for their number: only where the page offers it.
  const listRow = (person: PersonShown) => (
    <PersonRow
      key={key(person)}
      name={person.name || null}
      title={name(person.name)}
      subtitle={
        <>
          {t(`memberRoles.${person.role}`)}
          {person.phone ? " · " : null}
          {phone(person.phone)}
        </>
      }
      trailing={person.status === "member" ? null : status(person.status)}
      below={invite(person)}
      href={person.href ?? undefined}
    />
  );
  const tableRow = (person: PersonShown) => {
    const href = person.href ?? undefined;
    const who = (
      <>
        <PersonAvatar name={person.name || null} />
        <span>{name(person.name)}</span>
      </>
    );
    return (
      <tr key={key(person)}>
        <th scope="row" className={cn(td, "text-start font-medium")}>
          {href ? (
            <Link
              href={href}
              className="-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2 underline-offset-4 transition-colors duration-150 ease-calm hover:bg-surface-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent active:bg-surface-3"
            >
              {who}
            </Link>
          ) : (
            <span className="flex items-center gap-3">{who}</span>
          )}
        </th>
        <td className={cn(td, "text-ink-2")}>{phone(person.phone)}</td>
        <td className={td}>{t(`memberRoles.${person.role}`)}</td>
        <td className={td}>{status(person.status)}</td>
        <td className={cn(td, "w-2/5")}>{invite(person)}</td>
      </tr>
    );
  };

  // Members, then invites, as admin_business lists them: two arrays in two
  // slots, so a row that moves within the invites keeps its key and its
  // slot, and a claimed invite that becomes a member draws anew there.
  return (
    <>
      <PersonList
        aria-label={t("setup.people.listLabel")}
        className="xl:hidden"
      >
        {members.map(listRow)}
        {invites.map(listRow)}
      </PersonList>
      <div className="hidden overflow-hidden rounded-card bg-surface shadow-card xl:block">
        <table className="w-full border-collapse">
          <caption className="sr-only">{t("setup.people.listLabel")}</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                {t("setup.people.name")}
              </th>
              <th scope="col" className={th}>
                {t("setup.people.phone")}
              </th>
              <th scope="col" className={th}>
                {t("setup.people.role")}
              </th>
              <th scope="col" className={th}>
                {t("setup.people.status")}
              </th>
              <th scope="col" className={th}>
                {t("setup.people.invite")}
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map(tableRow)}
            {invites.map(tableRow)}
          </tbody>
        </table>
      </div>
    </>
  );
}
