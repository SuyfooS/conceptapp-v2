import {
  type FileFilter as FileChoice,
  type FileTag,
  fileFilterTags,
} from "@domain/file-holders";
import type { Role, Viewer } from "@domain/modules";
import {
  canCancelInvite,
  canEditTeam,
  canResendInvite,
  type GivableNamedRole,
  type Team,
} from "@domain/team";
import { Button } from "@ui/button";
import { EmptyState } from "@ui/empty-state";
import { PageBody, PageHeader } from "@ui/page";
import { pageGlowClass } from "@ui/page-glow";
import { FolderLock, UserPlus } from "lucide-react";
import Link from "next/link";
import { createFormatter } from "next-intl";
import type { ComponentProps } from "react";
import { type AppWording, translator } from "../wording";
import { FileFilter, FileFilterChoice, FileFiltered } from "./file-filter";
import { changedCell, fileCells, fileLineWords } from "./file-lines";
import type { TeamFiles } from "./file-status";
import { packPeople } from "./people-pack";
import { roleLabel } from "./role-label";
import type { CancelInvite } from "./team-change-types";
import { type FileWords, TeamPeople } from "./team-people";

type Resend = ComponentProps<typeof TeamPeople>["resend"];

type Invite = Team["invites"][number];

/**
 * The Team screen: who is in, and who has not joined yet. Phone: what
 * needs action first, then everyone; tablet: the two lists side by side;
 * desktop: everyone in one table. Each invite the viewer may send gets a "new
 * link" button, and "מחיקת ההזמנה", held for its undo (`InviteCancels`);
 * each member leads to their profile (`peopleHref`/id), where their role is
 * changed and they are taken off the team. A business closed to invites (a
 * demo one, #80) gets no `inviteHref`: no invite, no new links, and a line
 * saying why. Someone who sees the team without editing it (team view, the
 * roles plan's R6) reads all of it, numbers and invites included, with no
 * invite, no new links and no deleting, and a line under the title says
 * so. Someone other than an owner gets no new link for an invite to a role
 * that holds pay (`ownerOnly`), which only an owner gives, and can still
 * delete it. A role the business named shows by its name, with the role it
 * is built on (the roles plan's R11b), and an invite to one gets a new link
 * only from someone who gives it (`named`), never once it was removed.
 * While the hiring file is on (H6a, `files`), each manager and worker has a
 * second line saying what their file lacks (to a holder) or how much (to
 * anyone else who sees the team), and the desktop table two columns of it.
 * Someone who reads the files without seeing the team (the accountant) gets
 * the files alone: managers and workers, no numbers, no invites, each row
 * leading to the file (`fileQuery` after it), and on a tablet one list
 * across, since there is no second; with no manager or worker yet, in every
 * shape, a line saying so and that their files come here once they join,
 * instead of an empty list and a table of headers. H6b-2 added a filter
 * over every shape (כולם · חסרים פרטים · 101 פתוח, from what the viewer
 * sees, not kept on reload; under a choice the invites go, and the members
 * are one list across a tablet) and, for a holder, the desktop's "שינוי
 * אחרון". The invites nobody got a link for yet (the console's wizard saves
 * its staff so; inviting from a list, part 2) come first, under "עוד לא
 * קיבלו קישור" with how many, by name: on a phone and a tablet a list of
 * their own above the open and expired invites, on a desktop the table's
 * first rows. Each one's link is made at the moment of sending ("יצירת
 * קישור", then WhatsApp or a copy, `SendLinkRow`), and a row whose link was
 * made stays in place until the page is loaded again. The rules and the
 * words that need the server (each role in the business's words, what the
 * viewer may do with each invite, the hiring file's lines) are worked out
 * here; the lists and the table are drawn in the browser from one compact
 * copy of the team (`packPeople`, `TeamPeople`, the heavy pages, step 4).
 * Also rendered with mock data on /design/shell/team.
 */
export function TeamView({
  team,
  viewer,
  inviteHref,
  peopleHref,
  fileQuery = "",
  resend,
  firstLink = resend,
  cancel,
  ownerOnly = [],
  named = [],
  files = null,
  filesOnly = files?.filesOnly === true,
  fileFilter = "all",
  businessName,
  whatsappToNumber = false,
  wording,
  importHref,
}: {
  team: Team;
  /** The signed-in person, with what they hold (`my_permissions`). */
  viewer: Viewer;
  /** The invite form, or nothing when the business takes no invites. */
  inviteHref?: string;
  /** Where each member's profile lives: `/team`, or the demo's. */
  peopleHref: string;
  /**
   * What follows a files-only reader's row, the member's file under
   * `peopleHref`: nothing, or the twin's `?as=accountant`, which reads it
   * as the accountant.
   */
  fileQuery?: string;
  resend: Resend;
  /**
   * The first link of an invite nobody got one for (`firstLinkAction`:
   * refused once a link was made meanwhile elsewhere, so a screen not read
   * again never replaces one already sent); `resend` by default, a twin's.
   */
  firstLink?: Resend;
  /**
   * `cancelInviteAction` bound to the business, or the demo's stand-in;
   * none while viewing as someone, who changes nothing.
   */
  cancel?: CancelInvite;
  /**
   * The roles only an owner gives (`currentOwnerOnlyRoles`: those that hold
   * pay), for a viewer who isn't one; none by default.
   */
  ownerOnly?: readonly Role[];
  /**
   * The business's live named roles (`currentGivableNamedRoles`), for a
   * viewer who edits the team; none by default.
   */
  named?: readonly GivableNamedRole[];
  /**
   * The hiring file's status lines (`currentTeamFiles`), while its module is
   * on for someone who sees the team or holds the files; none by default.
   */
  files?: TeamFiles | null;
  /**
   * The viewer reads the files without seeing the team (the accountant):
   * the files alone, even when their status couldn't be read.
   */
  filesOnly?: boolean;
  /**
   * The filter's choice the screen opens with: everyone, since none is kept
   * (H6b-2). Another only for a drawing of one already made (the tests).
   */
  fileFilter?: FileChoice;
  /** The business's name, for the message a link goes with on WhatsApp. */
  businessName: string;
  /**
   * WhatsApp to each person's own number (`whatsappToHref`), for every link
   * made here, first or new: the real screen's, behind the database. A
   * twin's made-up numbers may be someone's, so by default WhatsApp asks
   * whom to send to.
   */
  whatsappToNumber?: boolean;
  /** The business's words; the app's own on the demo. */
  wording: AppWording;
  /**
   * The import from a list (`/team/import`), when it would open for the
   * viewer (`importsPeople`): a quiet row at the foot of the invites, never
   * a second main action. Drawn only where invites are, for whoever edits.
   */
  importHref?: string;
}) {
  const t = translator(wording, "app");
  const invites = inviteHref !== undefined && !filesOnly;
  const edits = canEditTeam(viewer) && !filesOnly;
  const tagsOf = new Map(
    files
      ? Object.values(files.byPerson).map((status) => [
          status.user_id,
          fileFilterTags(status, files.form101),
        ])
      : [],
  );
  const tags = (userId: string): FileTag[] => tagsOf.get(userId) ?? [];
  const format = createFormatter({
    locale: wording.locale ?? "he",
    timeZone: "UTC",
  });
  // Each member and invite once, as the browser draws them: each role in
  // the business's words, what the viewer may do with each invite by the
  // screen's rules, and the file's tags. The database gives a files-only
  // reader no numbers (`public.team_phones`), and no invites are listed for
  // them: pinned here too.
  const people = packPeople({
    members: team.members.map((m) => ({
      userId: m.userId,
      name: m.name,
      phone: filesOnly ? null : m.phone,
      label: roleLabel(t, m.role, m.namedRole),
      tags: tags(m.userId),
      photo: m.photo ?? null,
    })),
    invites: filesOnly
      ? []
      : team.invites.map((i) => ({
          id: i.id,
          name: i.name,
          phone: i.phone,
          label: roleLabel(t, i.role, i.namedRole),
          state: i.state,
          sends: resendable({ viewer, ownerOnly, named }, i),
          cancels: canCancelInvite(viewer, i.role),
          roleGone: roleGone(i),
        })),
  });
  // The hiring file's words by member, in the pack's order, made here (dates
  // in the business's zone, lists, `<ltr>`), so the browser runs none of it.
  const fileWords = files
    ? team.members.map((m): FileWords | null => {
        const status = files.byPerson[m.userId];
        if (!status) return null;
        const cells = fileCells(t, format, status);
        return {
          line: fileLineWords(t, format, status, files),
          details: cells.details,
          form101: cells.form101,
          changed:
            files.reader === "holder"
              ? changedCell(t, format, status, files.timeZone)
              : null,
        };
      })
    : null;
  // The filter, while any file shows (H6b-2): counted from the members
  // drawn, so a choice that shows nobody says so.
  const filtered = files !== null && tagsOf.size > 0;
  const counted = (tag: FileTag) =>
    team.members.filter((m) => tags(m.userId).includes(tag)).length;
  const body =
    filesOnly && team.members.length === 0 ? (
      <EmptyState
        icon={<FolderLock />}
        headingLevel="h2"
        title={t("team.file.filesOnly.empty.title")}
        body={t("team.file.filesOnly.empty.body")}
      />
    ) : (
      <TeamPeople
        pack={people}
        fileWords={fileWords}
        files={
          files && {
            year: files.year,
            form101: files.form101,
            changed: files.reader === "holder",
          }
        }
        invites={invites}
        edits={edits}
        filesOnly={filesOnly}
        peopleHref={peopleHref}
        fileQuery={fileQuery}
        importHref={invites && edits ? importHref : undefined}
        business={businessName}
        toNumber={whatsappToNumber}
        resend={resend}
        firstLink={firstLink}
        cancel={cancel ?? null}
      />
    );
  return (
    <PageBody className={pageGlowClass}>
      <PageHeader
        title={t("team.title")}
        subtitle={
          filesOnly
            ? t("team.file.filesOnly.subtitle", { count: team.members.length })
            : t("team.subtitle", {
                members: team.counts.members,
                open: team.counts.open,
              })
        }
        actions={
          inviteHref && edits ? (
            <Button asChild size="lg">
              <Link href={inviteHref}>
                <UserPlus aria-hidden="true" />
                {t("team.inviteAction")}
              </Link>
            </Button>
          ) : undefined
        }
      />
      {filesOnly ? (
        <p className="text-ink-2 md:max-w-2xl">
          {t("team.file.filesOnly.note")}
        </p>
      ) : edits ? null : (
        <p className="text-ink-2 md:max-w-2xl">{t("team.readOnly")}</p>
      )}
      {filtered ? (
        <FileFilter
          counts={{ missing: counted("missing"), form101: counted("form101") }}
          initial={fileFilter}
        >
          <FileFilterChoice
            label={t("team.file.filter.label")}
            options={[
              { value: "all", label: t("team.file.filter.all") },
              { value: "missing", label: t("team.file.filter.missing") },
              ...(files.form101
                ? [
                    {
                      value: "form101" as const,
                      label: t("team.file.filter.form101"),
                    },
                  ]
                : []),
            ]}
          />
          <FileFiltered
            empty={{
              missing: t("team.file.filter.emptyMissing"),
              form101: t("team.file.filter.emptyForm101", {
                year: files.year,
              }),
            }}
            showAll={t("team.file.filter.showAll")}
          >
            {body}
          </FileFiltered>
        </FileFilter>
      ) : (
        body
      )}
    </PageBody>
  );
}

/** An invite to a role the business named that was removed since: no new link opens it. */
const roleGone = (invite: Invite) => invite.namedRole?.archived === true;

/**
 * Whether the viewer makes this invite a link (a new one, or its first): to
 * a role they give now (`canResendInvite`: a named role among `named`,
 * live), one that holds pay only from an owner (`ownerOnly`; a named role
 * never does).
 */
function resendable(
  {
    viewer,
    ownerOnly,
    named,
  }: {
    viewer: Viewer;
    ownerOnly: readonly Role[];
    named: readonly GivableNamedRole[];
  },
  invite: Invite,
): boolean {
  const namedRole = invite.namedRole?.id ?? null;
  return (
    canResendInvite(viewer, { role: invite.role, namedRole }, named) &&
    (namedRole !== null || !ownerOnly.includes(invite.role))
  );
}
