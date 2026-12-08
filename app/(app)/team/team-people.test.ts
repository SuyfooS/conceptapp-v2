import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FileFilter } from "@domain/file-holders";
import type { Role } from "@domain/modules";
import type { TeamInvite, TeamMember } from "@domain/team";
import type { MessageTree } from "@domain/wording";
import { createElement, useActionState } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";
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
// Where each press sends the focus once it went, as it asks
// `useFocusWhenGone` while it draws: kept here to read. On the server the
// hook does nothing more (its effects never run), so nothing drawn changes.
const whenGone = vi.hoisted(() => [] as (() => readonly unknown[])[]);
vi.mock("@ui/use-focus-after", () => ({
  useFocusWhenGone: (_ref: unknown, candidates?: () => readonly unknown[]) => {
    if (candidates) whenGone.push(candidates);
  },
}));
// The invites whose first link was made under "עוד לא קיבלו קישור"
// (`PendingLinks`' `here`, listed as open once the screen is read again):
// held only after a press there, which no drawing on the server makes, so
// a test names them here, as each window reads them (`usePendingHere`).
const madeHere = vi.hoisted(() => new Set<string>());
vi.mock("./send-links", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./send-links")>();
  return {
    ...actual,
    usePendingHere: () => {
      const here = actual.usePendingHere();
      return madeHere.size === 0 ? here : new Set([...here, ...madeHere]);
    },
  };
});

const { NextIntlClientProvider, createTranslator } = await import("next-intl");
const { PAGE_TITLE, focusWhenGone } = await import("@ui/focus-after");
const { TeamView } = await import("./team-view");
const { FIRST_SHOWN, ShowRest, rowTarget } = await import("./team-people");
const { linkOnItsWay } = await import("@/app/invite-share");
const { Button } = await import("@ui/button");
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

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(app)/team",
  he as MessageTree,
) as typeof he;

const heT = createTranslator({ locale: "he", messages: he });
const tt = he.app.team;

const resend = async () => ({}) as never;
const cancel = async () => ({ ok: true }) as const;

/**
 * What React reads on a server action as a page draws it: `$$FORM_ACTION`,
 * kept by its `bind` as the Flight client's own bind keeps it. A form drawn
 * over it, bound, gets React's hidden fields.
 */
function serverLike<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const ref = (...args: A) => fn(...args);
  const encode = (prefix: string) => {
    const data = new FormData();
    data.append(`$ACTION_${prefix}:0`, "{}");
    return {
      name: `$ACTION_REF_${prefix}`,
      method: "POST",
      encType: "multipart/form-data",
      data,
    };
  };
  return Object.defineProperties(ref, {
    $$FORM_ACTION: { value: encode },
    bind: {
      value: (_: unknown, ...bound: unknown[]) =>
        serverLike((...rest: unknown[]) =>
          (fn as (...all: unknown[]) => R)(...bound, ...rest),
        ),
    },
  });
}

/** A bare form over an action, as the invite links' forms draw theirs. */
function BareForm({
  act,
}: {
  act: (prev: object, form: FormData) => Promise<object>;
}) {
  const [, action] = useActionState(act, {});
  return createElement(
    "form",
    { action },
    createElement("button", { type: "submit" }),
  );
}

/**
 * The guard: a form drawn over a server action's own `bind` gets React's
 * hidden fields, as the links' forms did. A stand-in React ignored could
 * never fail the test after it.
 */
function expectFieldsOverItsOwnBind() {
  const act = serverLike(
    async (_inviteId: string, prev: object, _form: FormData) => prev,
  );
  const html = renderToString(
    createElement(BareForm, { act: act.bind(null, "x") }),
  );
  expect(html).toContain('name="$ACTION_REF_');
  expect(html).toContain('name="$ACTION_KEY"');
  expect(html).toContain("multipart/form-data");
}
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
    messages: routeWords,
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

  it("draws every link's form with no hidden fields, even over a server action", () => {
    expectFieldsOverItsOwnBind();
    // "קישור חדש" (ResendLink) and "יצירת קישור" (SendLinkRow) both get it:
    // `firstLink` is `resend` unless a page gives its own.
    const plain = draw();
    const html = draw({ resend: serverLike(resend) });
    expect(count(html, `>${tt.link.new}<`)).toBeGreaterThan(0);
    expect(count(html, `>${tt.pending.create}<`)).toBeGreaterThan(0);
    expect(html).not.toContain("$ACTION_");
    expect(html).not.toContain("multipart/form-data");
    const forms = html.match(/<form[\s>][^>]*>/g) ?? [];
    expect(forms).toHaveLength(count(plain, "<form"));
    for (const form of forms) expect(form).toContain('action="javascript:');
    // React's one small script that keeps a press made before the page is
    // ready (it names `$$reactFormReplay` twice).
    expect(count(html, 'addEventListener("submit"')).toBe(1);
  });
});

// A list of more than 41 draws its first 40, and the rest are one press
// away, in each shape on its own (the heavy pages, step 4): the lists'
// invites and members, and the table's two groups, each press right after
// its group's last row drawn.

const three = (n: number) => String(n).padStart(3, "0");
/** `n` workers, in their order by name: w-001 first. */
const workers = (n: number, from = 1): TeamMember[] =>
  Array.from({ length: n }, (_, i) => ({
    userId: `w-${three(from + i)}`,
    name: `עובד/ת ${three(from + i)}`,
    phone: `+97254000${String(from + i).padStart(4, "0")}`,
    role: "worker",
    namedRole: null,
    photo: null,
    addressForm: null,
  }));
/** `n` invites to workers in one state, ids `<prefix>-001` on. */
const invitesOf = (
  n: number,
  prefix: string,
  state: "open" | "expired" | "pending",
): TeamInvite[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}-${three(i + 1)}`,
    name: `מוזמן/ת ${prefix} ${three(i + 1)}`,
    phone: `+97252000${String(i + 1).padStart(4, "0")}`,
    role: "worker",
    expiresAt:
      state === "expired"
        ? "2026-10-18T09:00:00+03:00"
        : "2026-11-02T09:00:00+02:00",
    ...(state === "pending" ? { linkPending: true } : {}),
  }));
const many = (members: TeamMember[], invites: TeamInvite[] = []) => ({
  team: buildTeam(members, invites, teamToday),
});

/** The ids marked for the focus in a part of the page, in order. */
const marked = (part: string, prefix: string) =>
  [...part.matchAll(/data-team-row="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((id) => id?.startsWith(prefix));
/** A press, by which list it draws the rest of. */
const presses = (part: string, which: "invites" | "members") =>
  part.match(new RegExp(`<button[^>]*data-team-more="${which}"[^>]*>`, "g")) ??
  [];
const membersRest = (count: number) =>
  heT("app.team.members.showRest", { count });
/**
 * Where `focusWhenGone` puts the focus once a press went, on a page where
 * only the rows `drawn` are found, and the title: the selector it found.
 */
function landedOn(candidates: readonly unknown[], drawn: readonly string[]) {
  const page = {
    activeElement: null as Element | null,
    body: null,
    querySelectorAll: (selector: string): Element[] => {
      const found =
        selector === PAGE_TITLE || drawn.map(rowTarget).includes(selector);
      if (!found) return [];
      const row = {
        selector,
        isConnected: true,
        getClientRects: () => ({ length: 1 }),
        matches: () => false,
        closest: () => null,
        hasAttribute: () => false,
        setAttribute: () => {},
        focus: () => {
          page.activeElement = row as unknown as Element;
        },
      };
      return [row as unknown as Element];
    },
  };
  const to = focusWhenGone(candidates as string[], { doc: page });
  return (to as unknown as { selector: string } | null)?.selector ?? null;
}
const invitesRest = (count: number) =>
  heT("app.team.invites.showRest", { count });

describe("long lists, 40 at a time", () => {
  it("draws 40 of 42 members in each shape, the same 40, and a press for the rest", () => {
    const html = draw(many(workers(42)));
    const first40 = workers(40).map((m) => m.userId);
    expect(marked(lists(html), "w-")).toEqual(first40);
    expect(marked(table(html), "w-")).toEqual(first40);
    expect(html).not.toContain("w-041");
    expect(html).not.toContain("w-042");
    expect(presses(lists(html), "members")).toHaveLength(1);
    expect(presses(table(html), "members")).toHaveLength(1);
    expect(count(text(lists(html)), membersRest(2))).toBe(1);
    expect(count(text(table(html)), membersRest(2))).toBe(1);
    // Under the card in the lists, and the table's last row.
    const list = lists(html);
    expect(list.indexOf('data-team-more="members"')).toBeGreaterThan(
      list.lastIndexOf('data-team-row="w-'),
    );
    const rows = tableRows(html);
    expect(rows.at(-1)).toContain('data-team-more="members"');
    expect(rows).toHaveLength(40 + 1);
    expect(FIRST_SHOWN).toBe(40);
  });

  it("draws 41 whole, and nobody with no press", () => {
    const html = draw(many(workers(41)));
    expect(marked(lists(html), "w-")).toHaveLength(41);
    expect(marked(table(html), "w-")).toHaveLength(41);
    expect(html).not.toContain("data-team-more");
    expect(draw(many([]))).not.toContain("data-team-more");
    // The twin's own team, as every pilot business: no press anywhere.
    expect(draw()).not.toContain("data-team-more");
  });

  it("draws 40 of 42 listed invites and a press, the two waiting for a link whole", () => {
    const html = draw(
      many(teamMembers, [
        ...invitesOf(42, "o", "open"),
        ...invitesOf(2, "p", "pending"),
      ]),
    );
    expect(marked(lists(html), "o-")).toEqual(
      invitesOf(40, "o", "open").map((i) => i.id),
    );
    expect(presses(lists(html), "invites")).toHaveLength(1);
    expect(count(text(lists(html)), invitesRest(2))).toBe(1);
    expect(html).not.toContain('"o-041"');
    // The two waiting, in each shape, with no mark of the window's.
    for (const id of ["p-001", "p-002"]) {
      expect(count(lists(html), `data-pending-create="${id}"`)).toBe(1);
      expect(count(table(html), `data-pending-create="${id}"`)).toBe(1);
    }
    expect(marked(html, "p-")).toEqual([]);
    // The table: the two waiting, 40 invites, their press, then the members.
    const rows = tableRows(html);
    expect(rows).toHaveLength(2 + 40 + 1 + teamMembers.length);
    expect(rows[0]).toContain('data-pending-create="p-001"');
    expect(rows[2]).toContain('data-team-row="o-001"');
    expect(rows[41]).toContain('data-team-row="o-040"');
    expect(rows[42]).toContain('data-team-more="invites"');
    expect(text(`<tr${rows[42]}`)).toBe(invitesRest(2));
    const first = buildTeam(teamMembers, [], teamToday).members[0];
    expect(rows[43]).toContain(`href="/team/${first?.userId}"`);
  });

  it("keeps the expired behind the press when more than 40 are open, still counted under it", () => {
    const html = draw(
      many(teamMembers, [
        ...invitesOf(41, "o", "open"),
        ...invitesOf(3, "x", "expired"),
      ]),
    );
    expect(marked(html, "x-")).toEqual([]);
    expect(html).not.toContain('data-invite-cancel="x-');
    expect(count(text(lists(html)), invitesRest(4))).toBe(1);
    expect(count(text(table(html)), invitesRest(4))).toBe(1);
    expect(
      count(text(html), heT("app.team.invites.expiredHint", { count: 3 })),
    ).toBe(2);
  });

  it("spans a press's row across the head's columns, for each reader", () => {
    const span = (html: string) => {
      const head = table(html).slice(0, table(html).indexOf("<tbody"));
      return {
        head: count(head, 'scope="col"'),
        press: Number(
          /<td colSpan="(\d+)"[^>]*><button[^>]*data-team-more="members"/i.exec(
            table(html),
          )?.[1],
        ),
      };
    };
    const owner = span(draw(many(workers(42))));
    expect(owner).toEqual({ head: 5, press: 5 });
    const holder = span(draw({ ...many(workers(42)), files: files("holder") }));
    expect(holder).toEqual({ head: 8, press: 8 });
    const reader = span(
      draw({
        ...many(workers(42)),
        viewer: { role: "worker", perms: ["team.view"] },
      }),
    );
    expect(reader).toEqual({ head: 4, press: 4 });
    const books = span(
      filesOnly({
        team: buildTeam(
          workers(42).map((m) => ({ ...m, phone: null })),
          [],
          teamToday,
        ),
      }),
    );
    expect(books).toEqual({ head: 5, press: 5 });
  });

  it("windows whom a choice of the filter shows, and counts them", () => {
    const statuses = Object.values(teamFileStatusFor("holder"));
    const lacking = statuses.find((s) => !s.complete);
    const done = statuses.find((s) => s.complete);
    if (!lacking || !done) throw new Error("the twin has both");
    const fifty = workers(50);
    const byPerson = Object.fromEntries(
      fifty.map((m, at) => [
        m.userId,
        { ...(at < 45 ? lacking : done), user_id: m.userId },
      ]),
    );
    const html = draw({
      ...many(fifty),
      files: files("holder", { byPerson }),
      fileFilter: "missing" satisfies FileFilter,
    });
    expect(marked(lists(html), "w-")).toEqual(workers(40).map((m) => m.userId));
    expect(count(text(lists(html)), membersRest(5))).toBe(1);
    expect(count(text(table(html)), membersRest(5))).toBe(1);
    expect(html).not.toContain("w-046");
  });

  it("marks every row drawn, in the lists and the table, and no row waiting for a link", () => {
    for (const extra of [
      {},
      many(teamMembers, [
        ...invitesOf(42, "o", "open"),
        ...invitesOf(2, "p", "pending"),
      ]),
      many(workers(42)),
    ]) {
      const html = draw(extra);
      const pending = count(html, "data-pending-create=") / 2;
      const rowsLi = lists(html).match(/<li[^>]*class="person-row/g) ?? [];
      expect(rowsLi.filter((li) => li.includes("data-team-row="))).toHaveLength(
        rowsLi.length - pending,
      );
      const heads = table(html).match(/<th scope="row"[^>]*>/g) ?? [];
      expect(heads.filter((th) => th.includes("data-team-row="))).toHaveLength(
        heads.length - pending,
      );
      expect(html).not.toContain("aria-expanded");
    }
  });

  it("keeps the press focusable while it draws: busy, dimmed, never disabled, as steps 2 and 3's", () => {
    const label = membersRest(9);
    const busy = renderToString(
      createElement(ShowRest, {
        which: "members",
        label,
        behind: ["someone"],
        showing: true,
        onShow: () => {},
      }),
    );
    expect(busy).toContain('aria-disabled="true"');
    expect(busy).toContain('aria-busy="true"');
    expect(busy).not.toContain(" disabled=");
    expect(busy).toContain(`data-team-more="members"`);
    expect(busy).toContain("<svg");
    expect(text(busy)).toBe(label);
    const idle = renderToString(
      createElement(ShowRest, {
        which: "members",
        label,
        behind: ["someone"],
        showing: false,
        onShow: () => {},
      }),
    );
    expect(idle).not.toContain(" aria-busy=");
    expect(idle).not.toContain(" aria-disabled=");
    expect(idle).toContain('type="button"');
  });

  it("finds a row by its id, whatever the id holds", () => {
    expect(rowTarget("noa")).toBe('[data-team-row="noa"]');
    expect(rowTarget('a"b\\c')).toBe('[data-team-row="a\\"b\\\\c"]');
  });

  it("sends the focus to the first row behind a press that is drawn, not only the first behind it", () => {
    whenGone.length = 0;
    draw(
      many(workers(43), [
        ...invitesOf(43, "o", "open"),
        ...invitesOf(2, "p", "pending"),
      ]),
    );
    // Every one behind each press, in order: the lists' invites and
    // members, then the table's.
    const invites = ["o-041", "o-042", "o-043"].map(rowTarget);
    const members = ["w-041", "w-042", "w-043"].map(rowTarget);
    const asked = whenGone.map((candidates) => candidates());
    expect(asked).toEqual([invites, members, invites, members]);
    // The 41st invite deleted here (in the other shape, the window pressed
    // after a resize) is drawn in neither shape meanwhile (`UnlessCancelled`):
    // the 42nd, drawn where the press was, takes the focus, not the title.
    // One whose first link was made here is behind no press (the next test).
    expect(landedOn(asked[0] ?? [], ["o-042", "o-043"])).toBe(
      rowTarget("o-042"),
    );
    expect(landedOn(asked[2] ?? [], ["o-043"])).toBe(rowTarget("o-043"));
    expect(landedOn(asked[1] ?? [], ["w-041", "w-042"])).toBe(
      rowTarget("w-041"),
    );
    // None of them drawn: the page's title, as before.
    expect(landedOn(asked[0] ?? [], [])).toBe(PAGE_TITLE);
  });

  it("leaves out of each invites' window those whose first link was made here, so a press says what it draws", () => {
    const open = (n: number) => invitesOf(n, "o", "open").map((i) => i.id);
    const drawnIn = (html: string, prefix: string) => ({
      lists: marked(lists(html), prefix),
      table: marked(table(html), prefix),
    });
    whenGone.length = 0;
    try {
      // Made from "עוד לא קיבלו קישור", read again as open and sorted among
      // the open by name: two at the window's edge, one behind it. The 40
      // drawn are the first 40 of the others, the press counts the two it
      // draws, and the focus is asked of those two alone.
      const held = ["o-039", "o-040", "o-044"];
      for (const id of held) madeHere.add(id);
      const others = open(45).filter((id) => !held.includes(id));
      const html = draw(many(teamMembers, invitesOf(45, "o", "open")));
      expect(drawnIn(html, "o-")).toEqual({
        lists: others.slice(0, 40),
        table: others.slice(0, 40),
      });
      for (const id of held) expect(html).not.toContain(`"${id}"`);
      expect(count(text(lists(html)), invitesRest(2))).toBe(1);
      expect(count(text(table(html)), invitesRest(2))).toBe(1);
      const behind = ["o-043", "o-045"].map(rowTarget);
      expect(whenGone.map((candidates) => candidates())).toEqual([
        behind,
        behind,
      ]);

      // The two behind the 40th both made here: no press that would draw
      // nothing and leave the focus to the page's title.
      madeHere.clear();
      for (const id of ["o-041", "o-042"]) madeHere.add(id);
      const edge = draw(many(teamMembers, invitesOf(42, "o", "open")));
      expect(edge).not.toContain("data-team-more");
      expect(drawnIn(edge, "o-")).toEqual({
        lists: open(40),
        table: open(40),
      });

      // Every one of the first 40 made here: the expired behind them are the
      // list, drawn whole, never an empty list over a press.
      madeHere.clear();
      for (const id of open(40)) madeHere.add(id);
      const expired = draw(
        many(teamMembers, [
          ...invitesOf(40, "o", "open"),
          ...invitesOf(2, "x", "expired"),
        ]),
      );
      expect(expired).not.toContain("data-team-more");
      expect(drawnIn(expired, "o-")).toEqual({ lists: [], table: [] });
      expect(drawnIn(expired, "x-")).toEqual({
        lists: ["x-001", "x-002"],
        table: ["x-001", "x-002"],
      });
    } finally {
      madeHere.clear();
    }
  });

  it("draws the rest at once while a link is on its way, as Button's loading says it", () => {
    const asked: string[] = [];
    const page = (found: boolean) =>
      ({
        querySelector: (selector: string) => {
          asked.push(selector);
          return found ? {} : null;
        },
      }) as unknown as ParentNode;
    expect(linkOnItsWay(page(true))).toBe(true);
    expect(linkOnItsWay(page(false))).toBe(false);
    expect(asked).toEqual([
      'form [aria-busy="true"]',
      'form [aria-busy="true"]',
    ]);
    // What it looks for is what a link's press says while its form is on
    // its way (ResendLink's and SendLinkRow's `loading`), and the press
    // itself is never in a form.
    const sending = renderToString(
      createElement(
        "form",
        null,
        createElement(Button, { type: "submit", loading: true }, "x"),
      ),
    );
    expect(sending).toMatch(/^<form><button[^>]*aria-busy="true"/);
    const html = draw(
      many(workers(42), [
        ...invitesOf(42, "o", "open"),
        ...invitesOf(2, "p", "pending"),
      ]),
    );
    for (const part of html.split("<form").slice(1)) {
      expect(part.slice(0, part.indexOf("</form>"))).not.toContain(
        "data-team-more",
      );
    }
  });

  it("holds the four windows in TeamPeople, above the lists' two orders, each drawn at once while a link is on its way", () => {
    // Vitest has no DOM to press with, so the source says it: the lists draw
    // Invites then Members while any invite is listed, else Members then
    // Invites, two unkeyed siblings React mounts anew when the invites go
    // from some to none. A window held inside them would close again then.
    // The twin's stand-ins never remove an invite and the real stack's seed
    // is too small for a window, so no e2e can make that swap with one open.
    // Each passes `atOnceWhileLink`, which no e2e here can press with a
    // link on its way (the twin offers none in a demo business).
    const source = readFileSync(join(__dirname, "team-people.tsx"), "utf8");
    const calls = (part: string) => part.match(/useShowRest\(/g)?.length ?? 0;
    const atOnce = (part: string) =>
      part.match(/useShowRest\(atOnceWhileLink\)/g)?.length ?? 0;
    const body = (name: string) => {
      const start = source.indexOf(`function ${name}(`);
      expect(start, name).toBeGreaterThan(-1);
      return source.slice(start, source.indexOf("\n}\n", start));
    };
    expect(calls(source)).toBe(4);
    expect(atOnce(source)).toBe(4);
    expect(calls(body("TeamPeople"))).toBe(4);
    expect(atOnce(body("TeamPeople"))).toBe(4);
    for (const name of ["Members", "Invites", "Everyone"]) {
      expect(calls(body(name)), name).toBe(0);
      expect(body(name), name).toMatch(
        /Rest: ShowRestState|rest: ShowRestState/,
      );
    }
  });
});
