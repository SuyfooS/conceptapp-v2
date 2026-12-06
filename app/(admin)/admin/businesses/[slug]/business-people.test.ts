import type { SetupPerson } from "@db/admin";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// A business's people on the console's page as it first draws them (the
// heavy pages, step 5), from one compact copy: the list on phones and
// tablets and the table on desktop, every member and then every invite in
// each, with the words, badges, pages and link presses the server drew
// before. Drawn on the server, every message there; next/link is stood in
// for. Made-up people only.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { BusinessPeople } = await import("./business-people");
const { packPeople } = await import("./people-pack");
const { displayIsraeliMobile } = await import("@domain/phone");
const { setups } = await import("@/app/design/console/data");
const { demoPersonHref } = await import(
  "@/app/design/console/businesses/[slug]/people/[person]/demo-people"
);
const he = (await import("@/messages/he.json")).default;
const t = createTranslator({ locale: "he", messages: he, namespace: "admin" });

const issue = async () => ({});
const share = { business: "shop", toNumber: false };

/** The people drawn, every message there. */
function draw(
  people: readonly SetupPerson[],
  personHref?: (person: SetupPerson) => string | null,
): string {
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
      createElement(BusinessPeople, {
        pack: packPeople(people, personHref),
        share,
        issue,
      }),
    ),
  );
  expect(missing).toEqual([]);
  return html;
}

const count = (html: string, part: string) => html.split(part).length - 1;

/** What a part of the HTML reads as: its text, as the browser shows it. */
const text = (html: string) =>
  html
    .replaceAll("<!-- -->", "")
    .replace(/<[^>]+>/g, "")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");

/** From the first `start` to the first `end` after it, both included. */
function part(html: string, start: string, end: string): string {
  const at = html.indexOf(start);
  if (at < 0) throw new Error(`nothing has ${start}`);
  const to = html.indexOf(end, at);
  if (to < 0) throw new Error(`nothing ends ${start}`);
  return html.slice(at, to + end.length);
}

const LIST = `aria-label="${t("setup.people.listLabel")}"`;
const TABLE_WRAPPER =
  '<div class="hidden overflow-hidden rounded-card bg-surface shadow-card xl:block">';
const list = (html: string) => part(html, "<ul", "</ul>");
const table = (html: string) => part(html, TABLE_WRAPPER, "</table>");
/** Each item of the list, in order (not an icon's `<line>`). */
const items = (html: string) =>
  list(html)
    .split(/<li[\s>]/)
    .slice(1)
    .map((item) => item.slice(0, item.indexOf("</li>")));
/** Each row of the table's body, in order. */
const rows = (html: string) =>
  part(html, "<tbody>", "</tbody>")
    .split("<tr>")
    .slice(1)
    .map((row) => row.slice(0, row.indexOf("</tr>")));

/** A made-up uuid, by number. */
const uuid = (n: number) =>
  `73000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** A made-up mobile number in E.164, by number. */
const number = (n: number) => `+97252555${String(n).padStart(4, "0")}`;
/** A made-up name of two words, built from letters here. */
const nameOf = (i: number) => {
  const letter = (k: number) => String.fromCharCode(0x5d0 + (k % 27));
  return `${letter(i).repeat(4)} ${letter(i + 7).repeat(5)}`;
};

const member = (i: number, over: Partial<SetupPerson> = {}): SetupPerson => ({
  name: nameOf(i),
  phone: number(i),
  role: "worker",
  status: "member",
  inviteId: null,
  expiresAt: null,
  ...over,
});

const invite = (i: number, over: Partial<SetupPerson> = {}): SetupPerson => ({
  name: nameOf(i),
  phone: number(i),
  role: "worker",
  status: "invited",
  inviteId: uuid(i),
  expiresAt: "2026-12-20T09:00:00+02:00",
  ...over,
});

const FOLDER = "/admin/businesses/shop/people/";
/** As the real page answers: a member's page by their number; none without one. */
const pageOf = (person: SetupPerson) =>
  person.status === "member" && person.phone
    ? `${FOLDER}${uuid(Number(person.phone.slice(-4)))}`
    : null;

/**
 * Members of each role, one with no name and one with no number; invites
 * of each status, an owner's waiting for its first link and one that ran
 * out, one with no name and one with no number.
 */
const people = [
  member(1, { role: "owner" }),
  member(2, { role: "manager" }),
  member(3, { name: "" }),
  member(4, { phone: null }),
  member(5, { role: "accountant" }),
  invite(11, { role: "owner", status: "pending" }),
  invite(12, { role: "manager", status: "pending" }),
  invite(13),
  invite(14, { name: "" }),
  invite(15, { phone: null }),
  invite(16, { role: "owner", status: "expired" }),
  invite(17, { status: "expired" }),
];
const members = people.filter((p) => p.status === "member");
const invites = people.filter((p) => p.status !== "member");
const shownName = (p: SetupPerson) => p.name || t("setup.people.noName");

describe("BusinessPeople", () => {
  it("draws every member, then every invite, in each shape", () => {
    const html = draw(people, pageOf);
    expect(items(html)).toHaveLength(people.length);
    expect(rows(html)).toHaveLength(people.length);
    items(html).forEach((item, i) => {
      const person = people[i];
      if (!person) throw new Error("no person");
      expect(text(item)).toContain(shownName(person));
      expect(text(item)).toContain(t(`memberRoles.${person.role}`));
    });
    rows(html).forEach((row, i) => {
      const person = people[i];
      if (!person) throw new Error("no person");
      expect(text(row)).toContain(shownName(person));
      expect(text(row)).toContain(t(`memberRoles.${person.role}`));
    });
    // The list below 1280px, the table from it up, in that order.
    expect(list(html)).toMatch(/^<ul class="[^"]*\bxl:hidden"/);
    expect(html.indexOf(TABLE_WRAPPER)).toBeGreaterThan(html.indexOf("</ul>"));
  });

  it("names the list and the table, with a row a person and five columns", () => {
    const html = draw(people, pageOf);
    expect(list(html)).toContain(LIST);
    expect(table(html)).toContain(
      `<caption class="sr-only">${t("setup.people.listLabel")}</caption>`,
    );
    const heads = part(html, "<thead>", "</thead>");
    expect(count(heads, '<th scope="col"')).toBe(5);
    expect(text(heads)).toBe(
      ["name", "phone", "role", "status", "invite"]
        .map((key) => t(`setup.people.${key}` as "setup.people.name"))
        .join(""),
    );
    expect(count(table(html), '<th scope="row"')).toBe(people.length);
  });

  it("leads each member with a page to it in each shape, and never an invite", () => {
    const html = draw(people, pageOf);
    for (const person of members) {
      const href = pageOf(person);
      expect(count(html, `href="${href}"`), person.name).toBe(href ? 2 : 0);
    }
    // The member with no number has no page: no link in their row.
    expect(items(html)[3]).not.toContain("<a ");
    expect(rows(html)[3]).not.toContain("<a ");
    for (const i of invites.keys()) {
      expect(items(html)[members.length + i]).not.toContain("<a ");
      expect(rows(html)[members.length + i]).not.toContain("<a ");
    }
    expect(count(html, "<a ")).toBe(2 * (members.length - 1));
  });

  it("leads nowhere when the page gives no pages", () => {
    for (const html of [draw(people), draw(people, () => null)]) {
      expect(html).not.toContain("<a ");
      expect(html).not.toContain("person-row-link");
    }
  });

  it("says each invite's status, and a member's in the table alone", () => {
    const html = draw(people, pageOf);
    const badge = (tone: string, word: string) =>
      count(html, `<span class="badge badge-${tone}">${word}</span>`);
    const of = (status: SetupPerson["status"]) =>
      invites.filter((p) => p.status === status).length;
    // Each shape says it once.
    expect(badge("warning", t("setup.people.invited"))).toBe(2 * of("invited"));
    expect(badge("accent", t("setup.people.pending"))).toBe(2 * of("pending"));
    expect(badge("danger", t("setup.people.expired"))).toBe(2 * of("expired"));
    // A member's row in the list has no badge; the table's column says so.
    expect(
      count(
        html,
        `<span class="text-ink-2">${t("setup.people.member")}</span>`,
      ),
    ).toBe(members.length);
    for (const item of items(html).slice(0, members.length)) {
      expect(item).not.toContain("badge");
    }
  });

  it("has each invite's press in each shape, and the hint of one waiting for its first link", () => {
    const html = draw(people, pageOf);
    for (const person of invites) {
      const name = shownName(person);
      const label = t(
        person.status === "expired"
          ? "setup.invite.renewFor"
          : "setup.invite.createFor",
        { name },
      );
      expect(count(html, `aria-label="${label}"`), name).toBe(2);
    }
    // The owner's link is made here; anyone else's by the owners.
    expect(count(html, t("setup.people.ownerPendingHint"))).toBe(2);
    expect(count(html, t("setup.people.pendingHint"))).toBe(2);
    expect(count(html, "<form")).toBe(2 * invites.length);
  });

  it("draws a person's number left to right, and nothing for none", () => {
    const html = draw(people, pageOf);
    const first = members[0];
    if (!first?.phone) throw new Error("no number");
    const shown = `<span dir="ltr">${displayIsraeliMobile(first.phone)}</span>`;
    expect(count(html, shown)).toBe(2);
    // The member with no number: their role alone under the name.
    expect(text(items(html)[3] ?? "")).toContain(t("memberRoles.worker"));
    expect(text(items(html)[3] ?? "")).not.toContain(" · ");
    expect(text(items(html)[0] ?? "")).toContain(" · ");
    // No name: the list's and the table's words for it, a face for the avatar.
    expect(text(items(html)[2] ?? "")).toContain(t("setup.people.noName"));
    expect(text(rows(html)[2] ?? "")).toContain(t("setup.people.noName"));
  });

  it("draws the twin's restaurant: three members with their pages, then two invites", () => {
    const restaurant = setups["demo-restaurant"]?.business.people ?? [];
    const html = draw(restaurant, (p) => demoPersonHref("demo-restaurant", p));
    expect(items(html)).toHaveLength(5);
    expect(rows(html)).toHaveLength(5);
    for (const page of ["0", "1", "2"]) {
      expect(
        count(
          html,
          `href="/design/console/businesses/demo-restaurant/people/${page}"`,
        ),
      ).toBe(2);
    }
    expect(count(html, "<a ")).toBe(6);
  });
});
