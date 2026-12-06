"use client";

import { firstShown } from "@domain/first-shown";
import { displayIsraeliMobile } from "@domain/phone";
import { Badge } from "@ui/badge";
import { Button } from "@ui/button";
import { Card, CardText } from "@ui/card";
import { cn } from "@ui/cn";
import { ListGroup, ListRow } from "@ui/list-row";
import { PageSection } from "@ui/page";
import { PersonAvatar, PersonList, PersonRow } from "@ui/person-row";
import { Spinner } from "@ui/spinner";
import { useFocusWhenGone } from "@ui/use-focus-after";
import { ListPlus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  type ComponentProps,
  type ReactNode,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import type { InviteShareSetup } from "@/app/invite-share";
import {
  FileColumns,
  FileShown,
  FileTable,
  useFileChoice,
} from "./file-filter";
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
  usePendingHere,
  WhileAnyListed,
} from "./send-links";
import type { CancelInvite } from "./team-change-types";

type Resend = ComponentProps<typeof ResendLink>["resend"];

/**
 * Drawn at first in each list and in each group of the table; the rest one
 * press away, from the copy the page already holds. Step 3's number: a list
 * of up to 41 is drawn whole (`firstShown`), so no business of the pilot's
 * 20 to 40 people ever sees the press.
 */
export const FIRST_SHOWN = 40;

/** Where the focus goes once a press drew a row: its copy on screen. */
export const rowTarget = (id: string) =>
  `[data-team-row="${id.replace(/["\\]/g, "\\$&")}"]`;

/**
 * Whether a link is on its way from the screen: the press of a form the
 * screen's `useActionState` holds busy (ResendLink's new link, SendLinkRow's
 * first; Button's `loading` says `aria-busy`). Exported for its test.
 */
export const linkOnItsWay = (page: ParentNode) =>
  page.querySelector('form [aria-busy="true"]') !== null;

/** Whether a window is open, whether it is drawing the rest, and its press. */
type ShowRestState = { open: boolean; showing: boolean; show: () => void };

/**
 * A list's window: closed until pressed, then open for as long as the
 * screen is kept; busy while the rest are drawn. Each shape has its own, so
 * a press on a phone never draws the table its width hides.
 */
function useShowRest(): ShowRestState {
  const [open, setOpen] = useState(false);
  const [showing, start] = useTransition();
  return {
    open,
    showing,
    show: () => {
      // Drawn in a transition, so the press says it is busy within a frame
      // however many are behind it. But one started while a link is on its
      // way would wait for it, the server's answer and all (React puts it
      // in the action's lane, as step 2's approval): then they are drawn
      // at once, outside one.
      if (linkOnItsWay(document)) setOpen(true);
      else start(() => setOpen(true));
    },
  };
}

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
 * identity. A list of more than 41 draws its first 40, and the rest are one
 * press away (`ShowRest`): the lists' invites and members, and the table's
 * two groups, each with its own window.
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
  // The windows live here, not in Members, Invites or Everyone. The lists
  // draw Invites then Members while any invite is listed, else Members then
  // Invites: two unkeyed siblings that React mounts anew when the invites
  // go from some to none, or back. A window inside them would close again
  // then. Held here, each stays open while the screen is kept.
  const rest = {
    listInvites: useShowRest(),
    listMembers: useShowRest(),
    tableInvites: useShowRest(),
    tableMembers: useShowRest(),
  };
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
              <Members {...view} rest={rest.listMembers} />
            ) : team.invites.length > 0 ? (
              <>
                <Invites {...view} rest={rest.listInvites} />
                <Members {...view} rest={rest.listMembers} />
              </>
            ) : (
              <>
                <Members {...view} rest={rest.listMembers} />
                <Invites {...view} rest={rest.listInvites} />
              </>
            )}
          </FileColumns>
          <FileTable className="hidden xl:block">
            <Everyone
              {...view}
              invitesRest={rest.tableInvites}
              membersRest={rest.tableMembers}
            />
          </FileTable>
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

function Members({ rest, ...view }: ViewProps & { rest: ShowRestState }) {
  const { t, team } = view;
  // Filtered before the window, so the press counts whom the choice shows.
  const members = useShownMembers(team);
  const w = firstShown(members, rest.open, FIRST_SHOWN);
  return (
    <PageSection title={t("team.members.title")}>
      <PersonList aria-label={t("team.members.title")}>
        {w.shown.map((m) => (
          <PersonRow
            key={m.userId}
            data-team-row={m.userId}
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
      {w.firstHidden ? (
        <ShowRest
          which="members"
          className="w-full"
          label={t("team.members.showRest", { count: w.hidden })}
          behind={members.slice(w.shown.length).map((m) => m.userId)}
          showing={rest.showing}
          onShow={rest.show}
        />
      ) : null}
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
function Invites({ rest, ...view }: ViewProps & { rest: ShowRestState }) {
  const { t, team, invites } = view;
  const note = invitesNote(view);
  const listed = team.invites.filter((i) => i.state !== "pending");
  // Every listed id, drawn or behind the press: what the lists' undo and
  // their switches read.
  const ids = listed.map((i) => i.id);
  // Windowed without those listed under "עוד לא קיבלו קישור" meanwhile,
  // which no shape draws here: the press counts, and draws, only rows shown.
  const here = usePendingHere();
  const drawable = listed.filter((i) => !here.has(i.id));
  const w = firstShown(drawable, rest.open, FIRST_SHOWN);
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
                      {w.shown.map((i) => (
                        <UnlessCancelled key={i.id} id={i.id}>
                          <PersonRow
                            data-team-row={i.id}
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
                        </UnlessCancelled>
                      ))}
                    </PersonList>
                  </WhileAnyListed>
                  {w.firstHidden ? (
                    <ShowRest
                      which="invites"
                      className="w-full"
                      label={t("team.invites.showRest", { count: w.hidden })}
                      behind={drawable.slice(w.shown.length).map((i) => i.id)}
                      showing={rest.showing}
                      onShow={rest.show}
                    />
                  ) : null}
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
  row,
}: {
  person: string | null;
  photo?: string | null;
  label: string;
  /** A member's profile; invites have none. */
  href?: string;
  /** Its member's or invite's id, where a press that drew it puts the focus (`rowTarget`). */
  row: string;
}) {
  const content = (
    <>
      <PersonAvatar name={person} photo={photo} />
      {label}
    </>
  );
  return (
    <th
      scope="row"
      data-team-row={row}
      className={cn(td, "text-start font-medium")}
    >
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

function Everyone({
  invitesRest,
  membersRest,
  ...view
}: ViewProps & { invitesRest: ShowRestState; membersRest: ShowRestState }) {
  const { t, team, invites, edits, files, filesOnly } = view;
  // Each group windowed on its own, its press the row after its last drawn
  // row, so what a press draws appears where the press was.
  const members = useShownMembers(team);
  const wm = firstShown(members, membersRest.open, FIRST_SHOWN);
  // When each file last changed, for a holder (H6b-2): the desktop's extra.
  const changed = files?.changed === true;
  const note = filesOnly ? null : invitesNote(view);
  // The column of new links, for someone who may send them.
  const links = invites && edits;
  // The numbers, for whoever sees the team: a files-only reader has none.
  const phones = !filesOnly;
  // Those waiting for a link are the table's first rows (`PendingTableRows`),
  // with those whose first link was made there meanwhile (`usePendingHere`),
  // left out here before the window, so the press counts only rows shown.
  const here = usePendingHere();
  const shownInvites = filesOnly
    ? []
    : team.invites.filter((i) => i.state !== "pending" && !here.has(i.id));
  const wi = firstShown(shownInvites, invitesRest.open, FIRST_SHOWN);
  // What an invite has none of: the hiring file's columns.
  const blank = [
    ...(files ? ["details"] : []),
    ...(files?.form101 ? ["form101"] : []),
    ...(changed ? ["changed"] : []),
  ];
  // A press's row spans the head's columns, by the same flags.
  const columns =
    1 +
    (phones ? 1 : 0) +
    1 +
    blank.length +
    (filesOnly ? 0 : 1) +
    (links ? 1 : 0);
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
            {wi.shown.map((i) => (
              <UnlessCancelled key={i.id} id={i.id}>
                <FileShown tags={[]}>
                  <tr>
                    <NameCell
                      person={i.name}
                      label={name(t, i.name)}
                      row={i.id}
                    />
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
              </UnlessCancelled>
            ))}
            {wi.firstHidden ? (
              <FileShown tags={[]}>
                <tr>
                  <td colSpan={columns} className={td}>
                    <ShowRest
                      which="invites"
                      label={t("team.invites.showRest", { count: wi.hidden })}
                      behind={shownInvites
                        .slice(wi.shown.length)
                        .map((i) => i.id)}
                      showing={invitesRest.showing}
                      onShow={invitesRest.show}
                    />
                  </td>
                </tr>
              </FileShown>
            ) : null}
            {wm.shown.map((m) => (
              <tr key={m.userId}>
                <NameCell
                  person={m.name}
                  photo={m.photo}
                  label={name(t, m.name)}
                  href={memberHref(view, m.userId)}
                  row={m.userId}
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
            {wm.firstHidden ? (
              <tr>
                <td colSpan={columns} className={td}>
                  <ShowRest
                    which="members"
                    label={t("team.members.showRest", { count: wm.hidden })}
                    behind={members.slice(wm.shown.length).map((m) => m.userId)}
                    showing={membersRest.showing}
                    onShow={membersRest.show}
                  />
                </td>
              </tr>
            ) : null}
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

/**
 * The press under a list's first rows, or the row after a table group's,
 * that draws the rest, with how many. Pressed, it is busy at once, and the
 * rest are drawn in a transition, from the copy the page holds, with no
 * request (at once, while a link is on its way: `useShowRest`). Gone with
 * the focus in it (a keyboard's or a screen reader's press), the focus goes
 * on to the first row it drew, where it was (the copy of that row in the
 * shape on screen), else the page's title. That is the first of those
 * `behind` it that is drawn, not always the first: an invite deleted here
 * (in the other shape, the window pressed after a resize) is drawn in
 * neither shape meanwhile (`UnlessCancelled`). One whose first link was made
 * here is never behind it: each window leaves those out (`usePendingHere`),
 * so its count says what it draws. Busy while it draws, it keeps
 * the focus, as steps 2 and 3's presses do: `aria-disabled`, not `disabled`
 * (Button's `loading`), which would drop the focus to the page until the
 * rest are drawn; a press meanwhile does nothing. A part of its own, so it
 * watches the focus from whenever it appears. Nothing folds again, so no
 * `aria-expanded`. Exported for its test.
 */
export function ShowRest({
  which,
  label,
  behind,
  showing,
  onShow,
  className,
}: {
  which: "invites" | "members";
  label: string;
  /** The members or invites behind the press, in order: the first drawn takes the focus. */
  behind: readonly string[];
  showing: boolean;
  onShow: () => void;
  className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useFocusWhenGone(button, () => behind.map(rowTarget));
  return (
    <Button
      ref={button}
      variant="secondary"
      className={className}
      data-team-more={which}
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
