"use client";

import { displayIsraeliMobile } from "@domain/phone";
import { Badge } from "@ui/badge";
import { Card, CardText } from "@ui/card";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { PersonAvatar, PersonList, PersonRow } from "@ui/person-row";
import { ListPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ComponentProps, type ReactNode, useMemo } from "react";
import type { InviteShareSetup } from "@/app/invite-share";
import { FileColumns, FileShown, useFileChoice } from "./file-filter";
import {
  CancelInviteButton,
  InviteCancels,
  InviteCancelUndo,
  UnlessCancelled,
} from "./invite-cancel";
import type { PendingRow } from "./pending-links";
import {
  type People,
  type PeoplePack,
  type ShownInvite,
  type ShownMember,
  unpackPeople,
} from "./people-pack";
import { InviteLinks, ResendLink } from "./resend-link";
import {
  ListedUndo,
  PendingCount,
  PendingLinks,
  PendingList,
  PendingTableRows,
  UnlessAllPendingHere,
  UnlessPendingHere,
  WhileAnyListed,
} from "./send-links";
import type { CancelInvite } from "./team-change-types";

type Resend = ComponentProps<typeof ResendLink>["resend"];

/**
 * The hiring file's words for one member, made on the server (`file-lines`:
 * the business's zone, lists and `<ltr>`), so the browser runs none of it:
 * the line under their name, and the desktop's cells.
 */
export type FileWords = {
  line: ReactNode;
  details: ReactNode;
  form101: ReactNode;
  /** When their file last changed, for a holder; null for anyone else. */
  changed: ReactNode;
};

/** The desktop's file columns: whether the 101 is in the app, and the last change. */
type TableFiles = { year: number; form101: boolean; changed: boolean };

type T = ReturnType<typeof useTranslations<"app">>;
type Member = ShownMember & { file: FileWords | null };
type Team = Omit<People, "members"> & { members: Member[] };
type Invite = ShownInvite;
type ViewProps = {
  t: T;
  team: Team;
  resend: Resend;
  /** The first link of an invite with none (`SendLinkRow`). */
  firstLink: Resend;
  /** Where a new link goes on WhatsApp (`InviteShare`). */
  share: InviteShareSetup;
  /** A member's own page, under this path. */
  peopleHref: string;
  /** After a files-only reader's `<id>/file`: "" or the twin's `?as=accountant`. */
  fileQuery: string;
  /** Whether the business takes invites: a demo one doesn't (#80). */
  invites: boolean;
  /** Whether the viewer changes the team (`canEditTeam`), or only reads it. */
  edits: boolean;
  /** The hiring file's columns, while its status shows; null for none. */
  files: TableFiles | null;
  /** Reads the files without seeing the team: the files alone, no invites. */
  filesOnly: boolean;
  /** "הזמנה מרשימה", for whoever may invite from a list here; none otherwise. */
  importHref?: string;
};

/** Each member with their file's words, by their place in the pack. */
function withFiles(
  people: People,
  fileWords: readonly (FileWords | null)[] | null,
): Team {
  return {
    ...people,
    members: people.members.map((m, at) => ({
      ...m,
      file: fileWords?.[at] ?? null,
    })),
  };
}

/**
 * Who is in and who is invited, in each shape: the lists, or the table,
 * drawn in the browser from one compact copy of the team (`PeoplePack`, the
 * heavy pages, step 4), each person and invite read back once. An invite
 * deleted, given a new link or its first, is the same in both. The words
 * are the business's, from the app's provider (the (app) layout's
 * `WordingProvider`, the same sentences the server's translator merges);
 * each role's and the hiring file's come made from the server. Reading the
 * copy back once a copy is enough: every row's state (held, linked,
 * deleted, sent, a refusal) is kept by its id (`InviteCancels`,
 * `InviteLinks`, `PendingLinks`), and nothing depends on the list's
 * identity.
 */
export function TeamPeople({
  pack,
  fileWords,
  files,
  invites,
  edits,
  filesOnly,
  peopleHref,
  fileQuery,
  importHref,
  business,
  toNumber,
  resend,
  firstLink,
  cancel,
}: {
  pack: PeoplePack;
  /** The hiring file's words by member (pack order), made on the server; null without the module. */
  fileWords: readonly (FileWords | null)[] | null;
  /** The table's file columns: null without the module. */
  files: TableFiles | null;
  invites: boolean;
  edits: boolean;
  filesOnly: boolean;
  peopleHref: string;
  fileQuery: string;
  importHref?: string;
  business: string;
  toNumber: boolean;
  resend: Resend;
  firstLink: Resend;
  cancel: CancelInvite | null;
}) {
  const t = useTranslations("app");
  const team = useMemo(
    () => withFiles(unpackPeople(pack), fileWords),
    [pack, fileWords],
  );
  const view: ViewProps = {
    t,
    team,
    resend,
    firstLink,
    share: { business, toNumber },
    peopleHref,
    fileQuery,
    invites,
    edits,
    files,
    filesOnly,
    importHref,
  };
  return (
    <InviteCancels cancel={cancel}>
      <InviteLinks>
        <PendingLinks
          rows={filesOnly ? [] : pendingRows(view)}
          invites={filesOnly ? [] : team.invites.map((invite) => invite.id)}
          business={business}
          toNumber={toNumber}
          resend={view.firstLink}
        >
          {/* The files alone are one list: across the tablet, capped, with no
            empty column beside it. So are the members under a choice of the
            filter, which hides the invites. */}
          <FileColumns
            columns={filesOnly ? 1 : 2}
            className="grid gap-6 md:items-start md:gap-8 xl:hidden"
          >
            {filesOnly ? (
              <Members {...view} />
            ) : team.invites.length > 0 ? (
              <>
                <Invites {...view} />
                <Members {...view} />
              </>
            ) : (
              <>
                <Members {...view} />
                <Invites {...view} />
              </>
            )}
          </FileColumns>
          <div className="hidden xl:block">
            <Everyone {...view} />
          </div>
        </PendingLinks>
      </InviteLinks>
    </InviteCancels>
  );
}

/**
 * The invites nobody got a link for yet, as "עוד לא קיבלו קישור" draws them
 * (`buildTeam` lists them first, by name), with what the viewer may do:
 * make one's link where they could send a new one (the server's `sends`),
 * else why someone else does; delete it by the rank rule (`cancels`).
 * Someone who only reads the team, or a business closed to invites, gets
 * the rows alone.
 */
function pendingRows(view: ViewProps): PendingRow[] {
  const { t, invites, edits } = view;
  return view.team.invites
    .filter((invite) => invite.state === "pending")
    .map((invite) => ({
      id: invite.id,
      name: invite.name,
      shown: name(t, invite.name),
      phone: invite.phone,
      role: invite.label,
      send:
        !invites || !edits
          ? null
          : invite.roleGone
            ? "roleGone"
            : invite.sends
              ? "link"
              : "ownerSends",
      cancels: invites && invite.cancels,
    }));
}

const name = (t: T, n: string | null) => n ?? t("team.noName");
const phone = (p: string | null) =>
  p ? <span dir="ltr">{displayIsraeliMobile(p)}</span> : null;

function InviteBadge({ t, state }: { t: T; state: Invite["state"] }) {
  return (
    <Badge
      tone={
        state === "pending" ? "accent" : state === "open" ? "warning" : "danger"
      }
    >
      {t(`team.state.${state}`)}
    </Badge>
  );
}

/**
 * What the viewer may do with this invite, as the server decided it: a new
 * link, to a role they give now (`sends`), and deleting it, by the rank rule
 * (`cancels`). An invite whose named role was removed since gets none from
 * anyone, so a line says why and what to do instead, beside its deleting.
 */
function inviteActions(view: ViewProps, invite: Invite) {
  const { t, resend, share, invites } = view;
  if (!invites) return null;
  const who = name(t, invite.name);
  const sends = invite.sends;
  const cancellable = invite.cancels;
  if (!sends && !cancellable) return null;
  return (
    <div className="flex flex-wrap items-start gap-2">
      {invite.roleGone ? (
        <p className="basis-full text-pretty text-ink-2 text-sm">
          {t("team.invites.roleGone")}
        </p>
      ) : null}
      {sends ? (
        <ResendLink
          inviteId={invite.id}
          name={who}
          phone={invite.phone}
          share={share}
          resend={resend}
        />
      ) : null}
      {cancellable ? (
        <CancelInviteButton inviteId={invite.id} name={who} />
      ) : null}
    </div>
  );
}

/** Where a member's row leads: their profile, or for a files-only reader their file. */
const memberHref = (
  { peopleHref, fileQuery, filesOnly }: ViewProps,
  userId: string,
) =>
  filesOnly
    ? `${peopleHref}/${userId}/file${fileQuery}`
    : `${peopleHref}/${userId}`;

/** The file's line under a member, while there is one (managers and workers). */
function fileLine(m: Member) {
  return m.file ? (
    <span className="block text-pretty">{m.file.line}</span>
  ) : null;
}

/** The members the filter's choice shows: everyone under "כולם", else by their file's tags. */
function useShownMembers(team: Team): Member[] {
  const choice = useFileChoice();
  return team.members.filter(
    (m) => choice === "all" || m.tags.includes(choice),
  );
}

function Members(view: ViewProps) {
  const { t, team } = view;
  const rows = useShownMembers(team);
  return (
    <PageSection title={t("team.members.title")}>
      <PersonList aria-label={t("team.members.title")}>
        {rows.map((m) => (
          <PersonRow
            key={m.userId}
            name={m.name}
            photo={m.photo}
            href={memberHref(view, m.userId)}
            title={name(t, m.name)}
            subtitle={
              <>
                {m.label}
                {m.phone ? " · " : null}
                {phone(m.phone)}
                {fileLine(m)}
              </>
            }
          />
        ))}
      </PersonList>
    </PageSection>
  );
}

/**
 * The line under the invites: why there are none in a business closed to
 * them, else how many expired, which a new link opens again for whoever
 * sends one. For them, those whose named role was removed since are not
 * counted: no new link opens those, and their own line says so.
 */
function invitesNote(view: ViewProps): string | null {
  const { t, team, invites, edits } = view;
  if (!invites) return closedNote(view);
  if (!edits) {
    const { expired } = team.counts;
    return expired === 0
      ? null
      : t("team.invites.expiredReadOnly", { count: expired });
  }
  const expired = team.invites.filter(
    (i) => i.state === "expired" && !i.roleGone,
  ).length;
  return expired === 0
    ? null
    : t("team.invites.expiredHint", { count: expired });
}

/**
 * Why a business closed to invites (a demo one) has none: for whoever edits
 * the team, where they would invite from in a real one; for anyone else, only
 * why.
 */
function closedNote({ t, edits }: ViewProps): string {
  return edits ? t("team.invites.closed") : t("team.invites.closedReadOnly");
}

/** No invite waits: how to invite someone, for whoever may. */
function noInvites({ t, edits }: ViewProps): string {
  return edits ? t("team.invites.empty") : t("team.invites.emptyReadOnly");
}

/**
 * The invites on a phone and a tablet: "עוד לא קיבלו קישור" first, while any
 * waits for a link, then the open and expired ones under their own title.
 * With some waiting and none sent, their list says it all; with none at
 * all, what to do instead. A row whose first link was made here stays in
 * the first list, so the second leaves it out meanwhile. Each list says its
 * own deleted invites' undo and refusals; one the screen reads no more
 * (claimed or deleted meanwhile) is said above both.
 */
function Invites(view: ViewProps) {
  const { t, team, invites } = view;
  const note = invitesNote(view);
  const listed = team.invites.filter((i) => i.state !== "pending");
  const ids = listed.map((i) => i.id);
  return (
    // No invite has a file: shown under "כולם" only (H6b-2).
    <FileShown tags={[]}>
      <div className="flex flex-col gap-6 md:gap-8">
        {/* Every row of both lists is one the screen read: a held one only
            while its invite is (`pendingShown`). */}
        <InviteCancelUndo strays={team.invites.map((i) => i.id)} />
        <PendingList />
        {listed.length > 0 || team.counts.pending === 0 ? (
          <UnlessAllPendingHere ids={ids}>
            <PageSection title={t("team.invites.title")}>
              {listed.length === 0 ? (
                <Card tone="flat" padding="lg">
                  <CardText>
                    {invites ? noInvites(view) : closedNote(view)}
                  </CardText>
                </Card>
              ) : (
                <>
                  <WhileAnyListed ids={ids}>
                    <PersonList aria-label={t("team.invites.title")}>
                      {listed.map((i) => (
                        <UnlessCancelled key={i.id} id={i.id}>
                          <UnlessPendingHere id={i.id}>
                            <PersonRow
                              name={i.name}
                              title={name(t, i.name)}
                              subtitle={
                                <>
                                  {i.label}
                                  {" · "}
                                  {phone(i.phone)}
                                </>
                              }
                              trailing={<InviteBadge t={t} state={i.state} />}
                              below={inviteActions(view, i)}
                            />
                          </UnlessPendingHere>
                        </UnlessCancelled>
                      ))}
                    </PersonList>
                  </WhileAnyListed>
                  <ListedUndo ids={ids} />
                  {note ? (
                    <p className="px-1 text-ink-2 text-sm">{note}</p>
                  ) : null}
                </>
              )}
            </PageSection>
          </UnlessAllPendingHere>
        ) : null}
        <ImportEntry {...view} />
      </div>
    </FileShown>
  );
}

/**
 * "הזמנה מרשימה · יש רשימה? כמה אנשים בבת אחת": a quiet row at the foot of
 * the invites, leading to the import, for whoever may invite from a list;
 * the screen's one main action stays "הזמנה לצוות".
 */
function ImportEntry({ t, importHref }: ViewProps) {
  if (!importHref) return null;
  return (
    <ListGroup>
      <ListRow
        href={importHref}
        leading={<ListPlus />}
        title={t("team.import.entry")}
        subtitle={t("team.import.entryHint")}
      />
    </ListGroup>
  );
}

const th = "px-5 pt-4 pb-2.5 text-start font-medium text-ink-2 text-sm";
const td = "px-5 py-3 border-line border-t";

function NameCell({
  person,
  photo,
  label,
  href,
}: {
  person: string | null;
  photo?: string | null;
  label: string;
  /** A member's profile; invites have none. */
  href?: string;
}) {
  const content = (
    <>
      <PersonAvatar name={person} photo={photo} />
      {label}
    </>
  );
  return (
    <th scope="row" className={cn(td, "text-start font-medium")}>
      {href ? (
        <Link
          href={href}
          className="-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {content}
        </Link>
      ) : (
        <span className="flex items-center gap-3">{content}</span>
      )}
    </th>
  );
}

function Everyone(view: ViewProps) {
  const { t, team, invites, edits, files, filesOnly } = view;
  const members = useShownMembers(team);
  // When each file last changed, for a holder (H6b-2): the desktop's extra.
  const changed = files?.changed === true;
  const note = filesOnly ? null : invitesNote(view);
  // The column of new links, for someone who may send them.
  const links = invites && edits;
  // The numbers, for whoever sees the team: a files-only reader has none.
  const phones = !filesOnly;
  // Those waiting for a link are the table's first rows (`PendingTableRows`).
  const shownInvites = filesOnly
    ? []
    : team.invites.filter((i) => i.state !== "pending");
  // What an invite has none of: the hiring file's columns.
  const blank = [
    ...(files ? ["details"] : []),
    ...(files?.form101 ? ["form101"] : []),
    ...(changed ? ["changed"] : []),
  ];
  // The files alone list the staff only: the table is named as its section.
  const title = filesOnly ? t("team.members.title") : t("team.everyone");
  return (
    <PageSection title={title}>
      {/* Above the table, where the invites are its first rows: with a long
          team, under it would be out of sight while the undo waits. */}
      <InviteCancelUndo />
      {filesOnly ? null : (
        // How many wait for a link, over their rows (none under a choice).
        <FileShown tags={[]}>
          <PendingCount />
        </FileShown>
      )}
      <div className="overflow-hidden rounded-card bg-surface shadow-card">
        {/* Where the next person's "יצירת קישור" is found (`PENDING_LIST`). */}
        <table className="w-full border-collapse" data-pending-links="">
          <caption className="sr-only">{title}</caption>
          <thead>
            <tr>
              <th scope="col" className={th}>
                {t("team.columns.name")}
              </th>
              {phones ? (
                <th scope="col" className={th}>
                  {t("team.columns.phone")}
                </th>
              ) : null}
              <th scope="col" className={th}>
                {t("team.columns.role")}
              </th>
              {files ? (
                <th scope="col" className={th}>
                  {t("team.file.columns.details")}
                </th>
              ) : null}
              {files?.form101 ? (
                <th scope="col" className={th}>
                  {t("team.file.columns.form101", { year: files.year })}
                </th>
              ) : null}
              {changed ? (
                <th scope="col" className={th}>
                  {t("team.file.columns.changed")}
                </th>
              ) : null}
              {filesOnly ? null : (
                <th scope="col" className={th}>
                  {t("team.columns.status")}
                </th>
              )}
              {links ? (
                <th scope="col" className={th}>
                  {t("team.columns.link")}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {filesOnly ? null : (
              <FileShown tags={[]}>
                <PendingTableRows cell={td} blank={blank} links={links} />
              </FileShown>
            )}
            {shownInvites.map((i) => (
              <UnlessCancelled key={i.id} id={i.id}>
                <UnlessPendingHere id={i.id}>
                  <FileShown tags={[]}>
                    <tr>
                      <NameCell person={i.name} label={name(t, i.name)} />
                      <td className={cn(td, "text-ink-2")}>{phone(i.phone)}</td>
                      <td className={td}>{i.label}</td>
                      {blank.map((column) => (
                        <td key={column} className={td} />
                      ))}
                      <td className={td}>
                        <InviteBadge t={t} state={i.state} />
                      </td>
                      {links ? (
                        <td className={cn(td, "w-[28rem]")}>
                          {inviteActions(view, i)}
                        </td>
                      ) : null}
                    </tr>
                  </FileShown>
                </UnlessPendingHere>
              </UnlessCancelled>
            ))}
            {members.map((m) => (
              <tr key={m.userId}>
                <NameCell
                  person={m.name}
                  photo={m.photo}
                  label={name(t, m.name)}
                  href={memberHref(view, m.userId)}
                />
                {phones ? (
                  <td className={cn(td, "text-ink-2")}>{phone(m.phone)}</td>
                ) : null}
                <td className={td}>{m.label}</td>
                {files ? <td className={td}>{m.file?.details}</td> : null}
                {files?.form101 ? (
                  <td className={td}>{m.file?.form101}</td>
                ) : null}
                {changed ? <td className={td}>{m.file?.changed}</td> : null}
                {filesOnly ? null : (
                  <td className={cn(td, "text-ink-2")}>
                    {t("team.state.member")}
                  </td>
                )}
                {links ? <td className={td} /> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filesOnly ? null : invites && team.invites.length === 0 ? (
        <p className="px-1 text-ink-2 text-sm">{noInvites(view)}</p>
      ) : note ? (
        <p className="px-1 text-ink-2 text-sm">{note}</p>
      ) : null}
      {/* With the invites, which a choice of the filter hides (H6b-2). */}
      <FileShown tags={[]}>
        <ImportEntry {...view} />
      </FileShown>
    </PageSection>
  );
}
