import type { FileFilter } from "@domain/file-holders";
import type { Role } from "@domain/modules";
import type { TeamInvite } from "@domain/team";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TeamFiles } from "./file-status";

// The Team screen's people drawn in the browser from one compact copy (the
// heavy pages, step 4), rendered on the server as a page first is: every
// shape draws every person from the same copy, the lists and the table
// switched by CSS as before; each member leads to their page from both, and
// each invite the viewer deletes has its delete in both; a named role reads
// by its name with its base, and one removed since says so and gives no new
// link; a manager gets no new link for a role an owner gives, and still its
// delete; the accountant gets the files alone, no number and no invite,
// each row leading to the file; under a choice of the filter only those it
// shows, in both shapes; and the file's lines and cells, made on the
// server, as the screen always said them.

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  usePathname: () => "/team",
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { NextIntlClientProvider, createTranslator } = await import("next-intl");
const { TeamView } = await import("./team-view");
const { buildTeam } = await import("@domain/team");
const { fileStaff } = await import("@domain/file-holders");
const {
  demoNamedRole,
  teamFileStatusFor,
  teamInvites,
  teamMembers,
  teamToday,
} = await import("../../design/shell/data");
const { baseWording } = await import("../wording");
const he = (await import("@/messages/he.json")).default;

const heT = createTranslator({ locale: "he", messages: he });
const tt = he.app.team;

const resend = async () => ({}) as never;
const cancel = async () => ({ ok: true }) as const;
const owner = { role: "owner" as const, perms: [] };
const manager = {
  role: "manager" as const,
  perms: ["team.view", "team.edit"],
};
const accountant = {
  role: "accountant" as const,
  perms: ["clock.payroll", "people.files"],
};

const files = (
  reader: "holder" | "team",
  over: Partial<TeamFiles> = {},
): TeamFiles => ({
  reader,
  filesOnly: false,
  year: 2026,
  form101: true,
  timeZone: "Asia/Jerusalem",
  byPerson: teamFileStatusFor(reader),
  ...over,
});

/** The screen as a page draws it, with anything else it is drawn with. */
function draw(extra: Record<string, unknown> = {}): string {
  const missing: string[] = [];
  const provider = {
    locale: "he",
    timeZone: "Asia/Jerusalem",
    messages: he,
    onError: (error: Error) => {
      missing.push(error.message);
    },
  } as unknown as Parameters<typeof NextIntlClientProvider>[0];
  const html = renderToString(
    createElement(
      NextIntlClientProvider,
      provider,
      createElement(TeamView, {
        team: buildTeam(teamMembers, teamInvites, teamToday),
        viewer: owner,
        inviteHref: "/team/invite",
        peopleHref: "/team",
        resend,
        cancel,
        named: [demoNamedRole],
        businessName: "מסעדת הדגמה",
        wording: baseWording,
        ...extra,
      }),
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

/** The files alone, as the accountant reads them. */
const filesOnly = (extra: Record<string, unknown> = {}) =>
  draw({
    team: buildTeam(
      fileStaff(teamMembers).map((m) => ({ ...m, phone: null })),
      [],
      teamToday,
    ),
    viewer: accountant,
    inviteHref: undefined,
    cancel: undefined,
    named: [],
    files: files("holder", { filesOnly: true }),
    ...extra,
  });

const text = (html: string) => html.replace(/<[^>]+>/g, "");
const count = (page: string, part: string) => page.split(part).length - 1;
/** The desktop's table, apart from the phone's and the tablet's lists. */
const table = (html: string) =>
  html.slice(html.indexOf("<table"), html.indexOf("</table>"));
/** The phone's and the tablet's lists, before the table. */
const lists = (html: string) => html.slice(0, html.indexOf("<table"));
/** The table's rows. */
const tableRows = (html: string) =>
  table(html).slice(table(html).indexOf("<tbody")).split("<tr").slice(1);

const named = heT("app.team.namedRole", {
  name: demoNamedRole.name,
  role: tt.roles.worker,
});

describe("the team drawn from one copy", () => {
  it("leads each member to their page from both shapes, a table row each", () => {
    const html = draw();
    for (const m of teamMembers) {
      expect(count(html, `href="/team/${m.userId}"`), m.userId).toBe(2);
      expect(count(lists(html), `href="/team/${m.userId}"`)).toBe(1);
      expect(count(table(html), `href="/team/${m.userId}"`)).toBe(1);
    }
    // A row each: the members, the two invites that got a link, and the two
    // waiting for one.
    expect(tableRows(html)).toHaveLength(teamMembers.length + 4);
  });

  it("deletes each invite from both shapes", () => {
    const html = draw();
    for (const invite of teamInvites) {
      expect(count(html, `data-invite-cancel="${invite.id}"`), invite.id).toBe(
        2,
      );
    }
  });

  it("switches the lists and the table by CSS, as before", () => {
    const html = draw();
    expect(html).toMatch(/class="grid [^"]*xl:hidden[^"]*"/);
    expect(html).toContain('<div class="hidden xl:block">');
  });

  it("names a named role by its name and base in both shapes", () => {
    const html = draw();
    // Yoav and Itay hold it, and Dana is invited to it.
    expect(count(lists(html), named)).toBe(3);
    expect(count(table(html), named)).toBe(3);
  });

  it("says an invite's named role was removed, with no new link and its delete, in both shapes", () => {
    const gone: TeamInvite = {
      id: "gal",
      name: "גל שקד",
      phone: "+972501112233",
      role: "worker",
      namedRole: {
        id: "bar",
        name: "ברמן/ית",
        nameEn: null,
        base: "worker",
        archived: true,
      },
      expiresAt: "2026-11-02T09:00:00+02:00",
    };
    const html = draw({
      team: buildTeam(teamMembers, [...teamInvites, gone], teamToday),
    });
    expect(count(html, tt.invites.roleGone)).toBe(2);
    expect(
      count(
        html,
        `aria-label="${heT("app.team.link.newFor", { name: gone.name ?? "" })}"`,
      ),
    ).toBe(0);
    expect(count(html, 'data-invite-cancel="gal"')).toBe(2);
    // Dana's named role is live: her new link stays.
    expect(
      count(
        html,
        `aria-label="${heT("app.team.link.newFor", { name: "דנה אברהם" })}"`,
      ),
    ).toBe(2);
  });

  it("gives a manager no new link for a role an owner gives, and still its delete", () => {
    const managerInvite: TeamInvite = {
      id: "tal",
      name: "טל מנהלת",
      phone: "+972501112244",
      role: "manager",
      expiresAt: "2026-11-02T09:00:00+02:00",
    };
    const html = draw({
      team: buildTeam(teamMembers, [...teamInvites, managerInvite], teamToday),
      viewer: manager,
      ownerOnly: ["manager"] satisfies Role[],
    });
    const newFor = (who: string) =>
      `aria-label="${heT("app.team.link.newFor", { name: who })}"`;
    expect(count(html, newFor("טל מנהלת"))).toBe(0);
    expect(count(html, 'data-invite-cancel="tal"')).toBe(2);
    // A worker's invite keeps its new link.
    expect(count(html, newFor("רון שפירא"))).toBe(2);
  });

  it("gives the accountant the files alone: no number, no invite, rows to the file", () => {
    const html = filesOnly();
    expect(html).not.toMatch(/05\d-\d{3}-\d{4}/);
    expect(html).not.toContain("+972");
    expect(text(html)).not.toContain(tt.invites.title);
    expect(html).not.toContain("data-invite-cancel");
    for (const m of fileStaff(teamMembers)) {
      expect(count(html, `href="/team/${m.userId}/file"`), m.userId).toBe(2);
    }
    expect(html).not.toMatch(/href="\/team\/[a-z]+"/);
    const twin = filesOnly({
      peopleHref: "/design/shell/team",
      fileQuery: "?as=accountant",
    });
    expect(
      count(twin, 'href="/design/shell/team/noa/file?as=accountant"'),
    ).toBe(2);
    expect(twin).not.toContain('href="/design/shell/team/noa/file"');
  });

  it("draws only whom a choice of the filter shows, in both shapes, and no invites", () => {
    const html = draw({
      files: files("holder"),
      fileFilter: "missing" satisfies FileFilter,
    });
    const shown = (part: string) =>
      teamMembers.filter((m) => part.includes(`href="/team/${m.userId}"`));
    expect(shown(lists(html)).map((m) => m.userId)).toEqual(["yoav", "maya"]);
    expect(shown(table(html)).map((m) => m.userId)).toEqual(["yoav", "maya"]);
    expect(html).not.toContain("data-invite-cancel");
    expect(tableRows(html)).toHaveLength(2);
  });

  it("says the file's lines and cells as the server made them, the dates left to right", () => {
    const html = draw({ files: files("holder") });
    const page = text(html);
    expect(page).toContain(
      heT("app.team.file.line.missingGroups", { groups: "חשבון בנק ופנסיה" }),
    );
    expect(page).toContain(he.app.team.file.line.complete);
    expect(text(table(html))).toContain(he.app.team.file.line.bankReview);
    // Shiran's 101 needs an update by a date: in the line and in its cell,
    // each read left to right.
    expect(count(html, '<span dir="ltr">1.12</span>')).toBe(2);
    expect(text(lists(html))).toContain("עדכון עד 1.12");
    expect(text(table(html))).toContain("עדכון עד 1.12");
    // The holder's last change, on the desktop only.
    expect(text(table(html))).toContain("22.11.2026");
    expect(text(lists(html))).not.toContain("22.11.2026");
    expect(text(table(html))).toContain(
      heT("app.team.file.columns.form101", { year: 2026 }),
    );
  });
});
