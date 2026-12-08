import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SetupPerson } from "@db/admin";
import type { MessageTree } from "@domain/wording";
import { createElement, useActionState } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { messagesForRoute } from "@/i18n/client-messages";

// A business's people on the console's page as it first draws them (the
// heavy pages, step 5), from one compact copy: the list on phones and
// tablets and the table on desktop, the members and then every invite in
// each, with the words, badges, pages and link presses the server drew
// before; past 41 members, each shape's first 40 and a press for the rest
// before the invites. Drawn on the server, every message there; next/link
// is stood in for. Made-up people only, and the twin's.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) =>
    createElement("a", { href, ...rest }, children as never),
}));

const { createTranslator, NextIntlClientProvider } = await import("next-intl");
const { BusinessPeople, FIRST_SHOWN, ShowRest } = await import(
  "./business-people"
);
const { linkOnItsWay } = await import("@/app/invite-share");
const { packPeople } = await import("./people-pack");
const { displayIsraeliMobile } = await import("@domain/phone");
const { setups } = await import("@/app/design/console/data");
const { demoPersonHref } = await import(
  "@/app/design/console/businesses/[slug]/people/[person]/demo-people"
);
const { crowd, withCrowd } = await import(
  "@/app/design/console/businesses/[slug]/crowd"
);
const he = (await import("@/messages/he.json")).default;

/** The words the browser has where this is drawn (fix F8: each screen gets only the messages it uses). */
const routeWords = messagesForRoute(
  "(admin)/admin/businesses/[slug]",
  he as MessageTree,
) as typeof he;
const t = createTranslator({ locale: "he", messages: he, namespace: "admin" });

const issue = async () => ({});
const share = { business: "shop", toNumber: false };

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

/** The people drawn, every message there. */
function draw(
  people: readonly SetupPerson[],
  personHref?: (person: SetupPerson) => string | null,
  act: Parameters<typeof BusinessPeople>[0]["issue"] = issue,
): string {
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
      createElement(BusinessPeople, {
        pack: packPeople(people, personHref),
        share,
        issue: act,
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

  it("draws every invite's form with no hidden fields, even over a server action", () => {
    expectFieldsOverItsOwnBind();
    // The twin's restaurant makes a first link, the bar renews one.
    for (const slug of ["demo-restaurant", "bar-hayam"]) {
      const people = setups[slug]?.business.people ?? [];
      const waiting = people.filter((p) => p.status !== "member");
      expect(waiting.length, slug).toBeGreaterThan(0);
      const html = draw(people, undefined, serverLike(issue));
      expect(html, slug).not.toContain("$ACTION_");
      expect(html, slug).not.toContain("multipart/form-data");
      const forms = html.match(/<form[\s>][^>]*>/g) ?? [];
      expect(forms, slug).toHaveLength(2 * waiting.length);
      for (const form of forms) expect(form).toContain('action="javascript:');
      // React's one small script that keeps a press made before the page is
      // ready (it names `$$reactFormReplay` twice).
      expect(count(html, 'addEventListener("submit"'), slug).toBe(1);
    }
  });
});

/** The list's press as an item, its start: the rows' hairline row. */
const PRESS_ITEM =
  '<li class="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line"><button';

/** The press of a shape's window (`data-people-more`), its element to its end. */
function pressElement(html: string, which: "list" | "table"): string {
  const found = new RegExp(
    `<button[^>]*data-people-more="${which}"[^>]*>[\\s\\S]*?</button>`,
  ).exec(html);
  if (!found) throw new Error(`no press ${which}`);
  return found[0];
}

/** What a shape's press says. */
const press = (html: string, which: "list" | "table") =>
  text(pressElement(html, which));

/** `count` workers who joined, then `waiting` invites. */
const team = (count: number, waiting: number) => [
  ...Array.from({ length: count }, (_, i) => member(100 + i)),
  ...Array.from({ length: waiting }, (_, i) => invite(900 + i)),
];

const more = (count: number) => t("setup.people.showRest", { count });

describe("BusinessPeople's window", () => {
  it("draws 41 members whole, and the pilot's teams, with no press", () => {
    for (const [count, waiting] of [
      [41, 0],
      [41, 3],
      [40, 0],
      [40, 2],
      [31, 13],
      [20, 0],
      [0, 2],
    ] as const) {
      const html = draw(team(count, waiting), pageOf);
      expect(html, `${count}+${waiting}`).not.toContain("data-people-more");
      expect(items(html)).toHaveLength(count + waiting);
      expect(rows(html)).toHaveLength(count + waiting);
    }
    for (const setup of Object.values(setups)) {
      if (setup.business.people.length === 0) continue;
      expect(draw(setup.business.people)).not.toContain("data-people-more");
    }
  });

  it("draws 40 of 42 members in each shape, then the press for 2, then every invite", () => {
    const people = team(42, 2);
    const html = draw(people, pageOf);
    expect(FIRST_SHOWN).toBe(40);
    // The list: 40 members, the press's item, the 2 invites.
    const listed = items(html);
    expect(listed).toHaveLength(43);
    listed.slice(0, 40).forEach((item, i) => {
      expect(text(item)).toContain(people[i]?.name);
    });
    expect(listed[40]).toContain('data-people-more="list"');
    expect(text(listed[41] ?? "")).toContain(people[42]?.name);
    expect(text(listed[42] ?? "")).toContain(people[43]?.name);
    expect(press(html, "list")).toBe(more(2));
    expect(press(html, "list")).toBe("הצגת עוד 2 מהצוות");
    // The table: 40 rows, the press's row across the five columns, the 2.
    const body = rows(html);
    expect(body).toHaveLength(43);
    expect(body[40]).toMatch(
      /^<td colSpan="5" class="[^"]*"><button[^>]*data-people-more="table"/,
    );
    expect(count(body[40] ?? "", "<td")).toBe(1);
    expect(press(html, "table")).toBe(more(2));
    expect(text(body[41] ?? "")).toContain(people[42]?.name);
    // The 41st and 42nd members are nowhere yet: their numbers, their pages.
    for (const hidden of people.slice(40, 42)) {
      expect(text(html)).not.toContain(
        displayIsraeliMobile(hidden.phone ?? ""),
      );
      expect(html).not.toContain(`href="${pageOf(hidden)}"`);
    }
    expect(text(html)).toContain(displayIsraeliMobile(people[39]?.phone ?? ""));
    expect(count(html, "<a ")).toBe(2 * 40);
  });

  it("puts the press in the list's card with a hairline, and in the table as a row", () => {
    const html = draw(team(42, 2), pageOf);
    expect(list(html)).toContain(
      '<li class="relative px-4 pt-2 pb-3 before:absolute before:start-4 before:end-0 before:top-0 before:h-px before:bg-line"><button',
    );
    expect(rows(html)[40]).toContain(
      `<td colSpan="5" class="px-5 border-line border-t py-2"><button`,
    );
    // A full-width ghost press, 44 px tall (Button's md), never expanded.
    for (const which of ["list", "table"] as const) {
      const button = pressElement(html, which);
      expect(button).toContain("min-h-11");
      expect(button).toContain("w-full");
      expect(button).toContain('type="button"');
      // At rest: not busy, nothing dimmed, no spinner.
      expect(button).not.toContain(" aria-disabled=");
      expect(button).not.toContain(" aria-busy=");
      expect(button).not.toContain("<svg");
    }
    expect(html).not.toContain("aria-expanded");
  });

  it("holds back the 300's 261 members, never an invite", () => {
    const people = [...team(301, 130)];
    const html = draw(people, pageOf);
    expect(items(html)).toHaveLength(40 + 1 + 130);
    expect(rows(html)).toHaveLength(40 + 1 + 130);
    expect(press(html, "list")).toBe(more(261));
    expect(press(html, "table")).toBe(more(261));
    // Every invite's press, in each shape.
    expect(count(html, "<form")).toBe(2 * 130);
  });

  it("draws the twin's many: its 3 members and 37 of the crowd, the press for 5, then its 2 invites", () => {
    const business = setups["demo-restaurant"]?.business;
    if (!business) throw new Error("no restaurant");
    // 42 names that are nobody's, each once, and numbers of their own.
    expect(crowd).toHaveLength(42);
    const real = Object.values(setups).flatMap((s) =>
      s.business.people.map((p) => p.name),
    );
    expect(new Set(crowd.map((p) => p.name)).size).toBe(42);
    for (const one of crowd) expect(real).not.toContain(one.name);
    expect(crowd.map((p) => p.phone)).toEqual(
      Array.from(
        { length: 42 },
        (_, i) => `+9725430000${String(i + 1).padStart(2, "0")}`,
      ),
    );
    const many = withCrowd(business);
    expect(many.people).toHaveLength(47);
    const html = draw(many.people, (p) => demoPersonHref("demo-restaurant", p));
    expect(press(html, "list")).toBe(more(5));
    expect(press(html, "list")).toBe("הצגת עוד 5 מהצוות");
    expect(press(html, "table")).toBe(more(5));
    expect(items(html)).toHaveLength(43);
    expect(rows(html)).toHaveLength(43);
    // The real three keep their pages; nobody of the crowd has one.
    expect(count(html, "<a ")).toBe(6);
    // Dana's invite and the nameless one after the press, in each shape.
    expect(text(items(html)[41] ?? "")).toContain("דנה אברהם");
    expect(text(items(html)[42] ?? "")).toContain(t("setup.people.noName"));
    expect(text(rows(html)[41] ?? "")).toContain("דנה אברהם");
  });

  it("keeps the press focusable while it draws: busy, dimmed, never disabled", () => {
    // `disabled` (Button's `loading`) would drop the focus to the page
    // until the rest are drawn: `aria-disabled` keeps it on the press.
    const label = more(9);
    for (const which of ["list", "table"] as const) {
      const html = renderToString(
        createElement(ShowRest, {
          which,
          label,
          target: () => null,
          showing: true,
          onShow: () => {},
        }),
      );
      // The list's press is an item of its own, with the rows' hairline;
      // the table's sits in the caller's cell.
      expect(html.startsWith(which === "list" ? PRESS_ITEM : "<button")).toBe(
        true,
      );
      const button = pressElement(html, which);
      expect(button).toContain('aria-disabled="true"');
      expect(button).toContain('aria-busy="true"');
      expect(button).not.toContain(" disabled=");
      expect(button).not.toContain("aria-expanded");
      // Its spinner, then the same words.
      expect(button).toContain('<svg viewBox="0 0 24 24" aria-hidden="true"');
      expect(text(button)).toBe(label);
    }
  });

  it("holds both windows in BusinessPeople, each drawn at once while a link is on its way", () => {
    // The held-link e2e presses only on the twin; the source says every
    // window passes the one busy check the team's screen passes too.
    const source = readFileSync(join(__dirname, "business-people.tsx"), "utf8");
    const calls = (part: string) => part.match(/useShowRest\(/g)?.length ?? 0;
    const atOnce = (part: string) =>
      part.match(/useShowRest\(atOnceWhileLink\)/g)?.length ?? 0;
    const start = source.indexOf("function BusinessPeople(");
    expect(start).toBeGreaterThan(-1);
    const body = source.slice(start, source.indexOf("\n}\n", start));
    expect(calls(source)).toBe(2);
    expect(atOnce(source)).toBe(2);
    expect(calls(body)).toBe(2);
    expect(atOnce(body)).toBe(2);
  });
});

/** An element of a stand-in page: its tag, attributes and children. */
type Spot = { tag: string; attrs: Record<string, string>; children: Spot[] };
const spot = (
  tag: string,
  attrs: Record<string, string> = {},
  ...children: Spot[]
): Spot => ({ tag, attrs, children });

/** Whether an element matches one compound selector: a tag, then [name="value"]s. */
function matchesOne(element: Spot, compound: string): boolean {
  const found = /^([a-z]*)((?:\[[^\]]+\])*)$/.exec(compound);
  if (!found)
    throw new Error(`a selector the stand-in can't read: ${compound}`);
  const [, tag, attrs] = found;
  if (tag && element.tag !== tag) return false;
  for (const [, name, value] of (attrs ?? "").matchAll(
    /\[([\w-]+)="([^"]*)"\]/g,
  )) {
    if (element.attrs[name ?? ""] !== value) return false;
  }
  return true;
}

/**
 * A page that answers `querySelector` for selectors of compounds joined by
 * spaces (each a descendant of the one before), as a browser does.
 */
function standInPage(root: Spot): ParentNode {
  const querySelector = (selectors: string) => {
    const parts = selectors.trim().split(/\s+/);
    const visit = (element: Spot, above: Spot[]): Spot | null => {
      const last = parts.at(-1) ?? "";
      if (matchesOne(element, last)) {
        // Every earlier part an ancestor, in order.
        let at = above.length - 1;
        let ok = true;
        for (let p = parts.length - 2; p >= 0; p--) {
          while (at >= 0 && !matchesOne(above[at] as Spot, parts[p] ?? "")) {
            at--;
          }
          if (at < 0) {
            ok = false;
            break;
          }
          at--;
        }
        if (ok) return element;
      }
      for (const child of element.children) {
        const hit = visit(child, [...above, element]);
        if (hit) return hit;
      }
      return null;
    };
    for (const child of root.children) {
      const hit = visit(child, []);
      if (hit) return hit;
    }
    return null;
  };
  return { querySelector } as unknown as ParentNode;
}

describe("linkOnItsWay", () => {
  // What the page holds: InviteLink's press in its form, busy while its
  // link is on its way (Button's `loading`: disabled, aria-busy), and
  // ShowRest's own press, busy while it draws, in no form.
  const linkPress = (busy: boolean) =>
    spot(
      "form",
      {},
      spot(
        "button",
        busy
          ? { type: "submit", disabled: "", "aria-busy": "true" }
          : { type: "submit" },
      ),
    );
  const restPress = (busy: boolean) =>
    spot(
      "li",
      {},
      spot(
        "button",
        busy
          ? {
              type: "button",
              "data-people-more": "list",
              "aria-disabled": "true",
              "aria-busy": "true",
            }
          : { type: "button", "data-people-more": "list" },
      ),
    );
  const page = (...rows: Spot[]) =>
    standInPage(spot("html", {}, spot("main", {}, spot("ul", {}, ...rows))));

  it("is true while an invite's link is on its way", () => {
    expect(linkOnItsWay(page(linkPress(false), linkPress(true)))).toBe(true);
    expect(
      linkOnItsWay(page(restPress(true), spot("li", {}, linkPress(true)))),
    ).toBe(true);
  });

  it("is false with none on its way, ShowRest's own busy press aside", () => {
    expect(linkOnItsWay(page(linkPress(false), linkPress(false)))).toBe(false);
    expect(linkOnItsWay(page(restPress(true), linkPress(false)))).toBe(false);
    expect(linkOnItsWay(page())).toBe(false);
  });
});
