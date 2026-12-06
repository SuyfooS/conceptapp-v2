"use client";

import { firstShown } from "@domain/first-shown";
import { displayIsraeliMobile } from "@domain/phone";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { cn } from "@ui/cn";
import type { FocusCandidate } from "@ui/focus-after";
import { PersonAvatar, PersonList, PersonRow } from "@ui/person-row";
import { Spinner } from "@ui/spinner";
import { useFocusWhenGone } from "@ui/use-focus-after";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ComponentProps,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { InviteShareSetup } from "@/app/invite-share";
import { InviteLink } from "./invite-link";
import { type PeoplePack, type PersonShown, unpackPeople } from "./people-pack";

const th = "px-5 pt-4 pb-2.5 text-start font-medium text-ink-2 text-sm";
const td = "px-5 py-3 border-line border-t";

/**
 * Members drawn at first in each shape; the rest one press away, from the
 * copy the page already holds. Past the pilot's 20 to 40 people: up to 41
 * are drawn whole (`firstShown`). Invites are never held back: the
 * checklist sends the team to them (`#people`).
 */
export const FIRST_SHOWN = 40;

/**
 * Whether a link is on its way from the page: the press of a form that
 * InviteLink's useActionState holds busy (Button's `loading` says
 * `aria-busy`). ShowRest's own busy press is in no form. The owners'
 * /team has the same check (the heavy pages, step 4), copied here, as
 * neither screen waits for the other; one copy can serve both later.
 * Exported for its test.
 */
export const linkOnItsWay = (page: ParentNode) =>
  page.querySelector('form [aria-busy="true"]') !== null;

/**
 * A shape's window: closed until pressed, then open for as long as the
 * screen is kept; busy while the rest are drawn. Each shape has its own,
 * so a press on a phone never draws the table its width hides. Drawn in a
 * transition, so the press says it is busy within a frame. But one started
 * while an invite's link is on its way would wait for that action, the
 * server's answer and all (React puts it in the action's lane): then the
 * rest are drawn at once, outside one, as the team's hours do (step 2).
 */
function useShowRest() {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return {
    open,
    showing,
    show: () => {
      if (linkOnItsWay(document)) setOpen(true);
      else start(() => setOpen(true));
    },
  };
}

/**
 * A business's people on the console's page, drawn in the browser from one
 * compact copy (`PeoplePack`, the heavy pages, step 5): the list on phones
 * and tablets, the table on desktop, both from the same rows read back
 * once, so the data and the words are the same in each shape. The members,
 * then every invite, each with its link press (`InviteLink`); past 41
 * members, each shape draws its first 40 and a press for the rest between
 * them and the invites (`ShowRest`), never holding an invite back. The
 * words are the console's own, and an invite's link goes out in the
 * business's sentence (the page's `WordingProvider`). A memo is enough: a
 * row's own state (a link made, a refusal) lives in its InviteLink, keyed
 * by the invite, and nothing depends on the lists' identity.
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

  // Each shape's first 40 members, then its press for the rest, then
  // every invite. The first row a press draws is found by its place, the
  // 41st of the list or of the table's body, read once the press went.
  const listRest = useShowRest();
  const tableRest = useShowRest();
  const inList = firstShown(members, listRest.open, FIRST_SHOWN);
  const inTable = firstShown(members, tableRest.open, FIRST_SHOWN);
  const list = useRef<HTMLUListElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const more = (count: number) => t("setup.people.showRest", { count });

  // Members, then invites, as admin_business lists them: arrays in slots of
  // their own, the press's between them, so a row that moves within the
  // invites keeps its key and its slot, and the invites keep theirs, a link
  // made included, when the press goes; a claimed invite that becomes a
  // member draws anew there.
  return (
    <>
      <PersonList
        ref={list}
        aria-label={t("setup.people.listLabel")}
        className="xl:hidden"
      >
        {inList.shown.map(listRow)}
        {inList.firstHidden ? (
          <li className="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line">
            <ShowRest
              which="list"
              label={more(inList.hidden)}
              target={() => list.current?.children[FIRST_SHOWN]}
              showing={listRest.showing}
              onShow={listRest.show}
            />
          </li>
        ) : null}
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
          <tbody ref={body}>
            {inTable.shown.map(tableRow)}
            {inTable.firstHidden ? (
              <tr>
                <td colSpan={5} className={cn(td, "py-2")}>
                  <ShowRest
                    which="table"
                    label={more(inTable.hidden)}
                    target={() => body.current?.rows[FIRST_SHOWN]?.cells[0]}
                    showing={tableRest.showing}
                    onShow={tableRest.show}
                  />
                </td>
              </tr>
            ) : null}
            {invites.map(tableRow)}
          </tbody>
        </table>
      </div>
    </>
  );
}

/**
 * The press between a shape's first 40 members and the invites, with how
 * many more. Pressed, it is busy at once, and the rest are drawn from the
 * copy the page holds, with no request. Gone with the focus in it (a
 * keyboard's or a screen reader's press), the focus goes on to the first
 * member it drew, where it was; gone because the page read again left too
 * few to hold any back, to whichever row now stands there; else the page's
 * title. Busy while it draws, it keeps the focus, as the team's hours' and
 * availability's presses do: `aria-disabled`, not `disabled` (Button's
 * `loading`), which would drop the focus to the page until the rest are
 * drawn; a press meanwhile does nothing. A part of its own, so it watches
 * the focus from whenever it appears (`useFocusWhenGone` attaches once per
 * ref). Nothing folds again, so no `aria-expanded`. Exported for its test.
 */
export function ShowRest({
  which,
  label,
  target,
  showing,
  onShow,
}: {
  which: "list" | "table";
  label: string;
  /** The first member it draws, in this shape, read once it is gone. */
  target: () => FocusCandidate;
  showing: boolean;
  onShow: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => [target()]);
  return (
    <Button
      ref={button}
      variant="ghost"
      className="w-full"
      data-people-more={which}
      aria-disabled={showing || undefined}
      aria-busy={showing || undefined}
      onClick={() => {
        if (!showing) onShow();
      }}
    >
      {showing ? <Spinner /> : null}
      {label}
    </Button>
  );
}
