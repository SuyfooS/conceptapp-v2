import { SHIFT_DAYS_AHEAD, upcomingShifts } from "@domain/lists";
import { inInbox, needsAction } from "@domain/notifications";
import { addMonths, monthOf, monthRange } from "@domain/time-clock";
import { clockAt } from "@domain/today";
import type { Page } from "@playwright/test";
import type { Sql } from "postgres";
import type { AppWords } from "./app-words";
import type { Agreement } from "./result";
import type { RunFile } from "./run";
import { PREFIX, ZONE } from "./scale/ids";

/**
 * What a screen shows, against what the database holds (the plan's 2.1,
 * "Correctness", part 2b): 300 members on /team, 300 rows of pay, next
 * week's 200 shifts and how many are placed on them in the builder, the
 * team's group of 300, "everyone" as 299 when a document is sent and every
 * one of them on the procedure's page, the notifications' two counts (the
 * Home tab's, of what needs action, and the bell's) as the database counts
 * them for the viewer under RLS, and each upcoming shift's people on
 * /lists/send, the one read with embedded rows (`getPublishedShifts`'s
 * `shift_assignments`), which settles whether `max_rows` cuts them.
 *
 * Each is read once, on the desktop, from the first sample (the full
 * picture: every row of the list in one shape), from what the page shows
 * (`visibleIn`, run in the page), and compared with SQL on the local stack
 * as postgres, or as the viewer under RLS where what they may read decides
 * (the notifications). A difference, or a number the screen's page could
 * not be read for, is a hard failure (the plan's 2.6), kept as the load's
 * finding. The database's side is read before the screen's samples, so
 * pg_stat_statements never counts it; a list read item by item (the
 * shifts) is asked after, as postgres, whose statements are never counted:
 * each item the page showed, and each it should have shown, so an item
 * missing from the page differs too.
 */

/** What the page holds of one visible match. */
export type Seen = {
  /** Its text, every run of white space as one space. */
  text: string;
  href: string | null;
  value: string | null;
  /** The text of the label it sits in, when it does (a choice's row). */
  label: string | null;
  aria: string | null;
};

/**
 * Where to look: a selector, inside the visible section whose heading
 * reads `section` when given (the group's members, a document's
 * recipients).
 */
export type Collect = { selector: string; section?: string };

/**
 * In the page: every visible match of `collect.selector`, in the visible
 * sections headed `collect.section` when given (their own first heading),
 * never inside the list of chats beside a conversation from the tablet up
 * (`[data-chat-list]`, which streams apart). Self-contained: Playwright
 * sends its source.
 */
export function visibleIn(collect: Collect): Seen[] {
  const flat = (value: string | null | undefined) =>
    (value ?? "").replace(/\s+/g, " ").trim();
  const roots: ParentNode[] =
    collect.section === undefined
      ? [document]
      : Array.from(document.querySelectorAll("section")).filter(
          (section) =>
            section.checkVisibility() &&
            flat(section.querySelector("h2, h3")?.textContent) ===
              collect.section,
        );
  const seen: Seen[] = [];
  for (const root of roots) {
    for (const element of Array.from(root.querySelectorAll(collect.selector))) {
      if (!element.checkVisibility()) continue;
      if (element.closest("[data-chat-list]")) continue;
      const label = element.closest("label");
      seen.push({
        text: flat(element.textContent),
        href: element.getAttribute("href"),
        value:
          "value" in element
            ? String((element as { value: unknown }).value)
            : element.getAttribute("value"),
        label: label ? flat(label.textContent) : null,
        aria: element.getAttribute("aria-label"),
      });
    }
  }
  return seen;
}

// ------------------------------------------------------ reading the words

const literalOf = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A message's text as a pattern: `<tag>`s dropped, `{arg}` a number, any other placeholder anything. */
export function patternOf(text: string, arg: string): RegExp {
  let source = "";
  let at = 0;
  const token = /<\/?\w+>|\{(\w+)\}|#/g;
  for (const match of text.matchAll(token)) {
    source += literalOf(text.slice(at, match.index));
    if (match[0] === "#" || match[1] === arg) source += "([\\d,]+)";
    else if (match[1] !== undefined) source += ".*?";
    at = (match.index ?? 0) + match[0].length;
  }
  source += literalOf(text.slice(at));
  return new RegExp(source);
}

/** A number as the screen writes it: digits, maybe grouped ("1,000"). */
const numberOf = (digits: string) => Number(digits.replace(/,/g, ""));

/**
 * The branches of ICU's `{arg, plural, …}` in a message, each by its
 * selector (`=0`, `one`, `other`…) with its text; none when it has none.
 */
export function pluralBranches(
  message: string,
  arg = "count",
): { selector: string; text: string }[] {
  const head = new RegExp(`\\{\\s*${literalOf(arg)}\\s*,\\s*plural\\s*,`);
  const found = head.exec(message);
  if (!found) return [];
  const branches: { selector: string; text: string }[] = [];
  let at = found.index + found[0].length;
  while (at < message.length) {
    const selector = /^\s*(=\d+|zero|one|two|few|many|other)\s*\{/.exec(
      message.slice(at),
    );
    if (!selector?.[1]) break;
    at += selector[0].length;
    let depth = 1;
    let text = "";
    while (at < message.length && depth > 0) {
      const char = message[at] ?? "";
      if (char === "{") depth += 1;
      if (char === "}") depth -= 1;
      if (depth > 0) text += char;
      at += 1;
    }
    branches.push({ selector: selector[1], text });
  }
  return branches;
}

const EXACT: Record<string, number> = { zero: 0, one: 1, two: 2 };

/**
 * The count a plural message says in `text` (ICU's `{count, plural, =0 {…}
 * one {…} other {# …}}`, as next-intl writes it): the branch whose words
 * are found there, the longest when several are; null when none is.
 */
export function pluralCount(
  message: string,
  text: string,
  arg = "count",
): number | null {
  let best: { length: number; count: number } | null = null;
  for (const branch of pluralBranches(message, arg)) {
    const match = patternOf(branch.text, arg).exec(text);
    if (!match) continue;
    const exact = /^=(\d+)$/.exec(branch.selector)?.[1];
    const count =
      match[1] !== undefined
        ? numberOf(match[1])
        : exact !== undefined
          ? Number(exact)
          : EXACT[branch.selector];
    if (count === undefined) continue;
    if (!best || match[0].length > best.length) {
      best = { length: match[0].length, count };
    }
  }
  return best?.count ?? null;
}

/** The number in `text` where a plain message has its `{arg}`; null when the message isn't there. */
export function templateNumber(
  message: string,
  text: string,
  arg = "count",
): number | null {
  const match = patternOf(message, arg).exec(text);
  return match?.[1] === undefined ? null : numberOf(match[1]);
}

// ------------------------------------------------------------ the checks

/** What a screen's page said: a number, maybe only "more than" it, or one a key. */
export type Shown = {
  total: number | null;
  more?: boolean;
  items?: Map<string, number>;
  note?: string;
};

/** The database's side: one number, or one a key (each shown item's). */
export type Expected = number | Map<string, number>;

/** What the database reads are given. */
export type AgreementContext = {
  run: RunFile;
  /** The person whose screen it is. */
  viewer: string;
};

export type AgreementSpec = {
  /** A key of words.ts's agreements. */
  name: string;
  /** Read once the load is measured (`load`), or after its press (`press`), whose result it reads. */
  when: "load" | "press";
  /** A press of its own before reading, when the screen shows it only then (the shift choice). */
  prepare?: (page: Page, words: AppWords) => Promise<void>;
  collect: (words: AppWords) => Collect;
  shown: (seen: readonly Seen[], words: AppWords) => Shown;
  /**
   * The database's number: asked before the samples (`before`), or after,
   * as postgres, for the items the page showed and every item it should
   * have shown (`items`): one missing from the page differs.
   */
  database:
    | {
        before: (sql: Sql, context: AgreementContext) => Promise<number>;
      }
    | {
        items: (
          sql: Sql,
          context: AgreementContext,
          keys: readonly string[],
        ) => Promise<Map<string, number>>;
      };
};

/** The count of what was seen, or null when nothing was: a page that drew none can't be told from one that wasn't read. */
const counted = (seen: readonly Seen[]): Shown => ({
  total: seen.length === 0 ? null : seen.length,
  note: seen.length === 0 ? "nothing of it was on the page" : undefined,
});

const one = async (rows: Promise<{ n: number }[]>) => (await rows)[0]?.n ?? 0;

/** Every active member of the business: the team's list, the accountant on it too. */
export const activeMembers = (sql: Sql, business: string) =>
  one(sql<{ n: number }[]>`
    select count(*)::int as n from public.memberships
    where business_id = ${business} and active`);

/** The staff's active members: the team's group, "everyone" but the sender. */
const staffCount = (sql: Sql, business: string, but: string | null) =>
  one(sql<{ n: number }[]>`
    select count(*)::int as n from public.memberships
    where business_id = ${business} and active and role <> 'accountant'
      and (${but}::uuid is null or user_id <> ${but}::uuid)`);

/**
 * The viewer's unread lines in the business, counted as the app counts
 * them (`unreadCounts`, @domain/notifications): those the bell shows, and
 * of them those that need them to act. Read as the viewer, under RLS, as
 * the app reads them: a line for a permission they no longer hold, or of
 * a module off, is not theirs.
 */
export async function unreadAsViewer(
  sql: Sql,
  business: string,
  viewer: string,
): Promise<{ all: number; action: number }> {
  const rows = await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: viewer, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
    return await tx<{ kind: string; n: number }[]>`
      select kind, count(*)::int as n from public.notifications
      where user_id = ${viewer} and business_id = ${business} and read_at is null
      group by kind`;
  });
  return unreadOf(rows);
}

/**
 * The entries Today's clock row says wait for the viewer's approval (F6),
 * as the database holds them: since the 1st of last month in the
 * business's day, not cancelled, with an arrival made without a code or set
 * for oneself and not confirmed, or such a departure not confirmed since it
 * was made (`entryToConfirm`, @domain/time-clock), read as the viewer under
 * RLS; then the app's rule of who confirms what (`canConfirm`): an owner
 * every one, anyone else neither their own nor one set for oneself.
 */
export async function toConfirmAsViewer(
  sql: Sql,
  business: string,
  viewer: string,
  now: Date = new Date(),
): Promise<number> {
  const month = monthOf(clockAt(now, ZONE).date);
  const since = monthRange(addMonths(month, -1), ZONE).from.toISOString();
  const [member] = await sql<{ role: string }[]>`
    select role from public.memberships
    where business_id = ${business} and user_id = ${viewer} and active`;
  const rows = await sql.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: viewer, role: "authenticated" })}, true)`;
    await tx`set local role authenticated`;
    return await tx<{ own: boolean; owner_only: boolean; n: number }[]>`
      select e.user_id = ${viewer}::uuid as own,
        coalesce((e.in_proof = 'self' and e.confirmed_at is null)
          or (e.out_proof = 'self'
            and (e.confirmed_at is null or e.confirmed_at < e.clock_out)), false)
          as owner_only,
        count(*)::int as n
      from public.time_entries e
      where e.business_id = ${business} and e.cancelled_at is null
        and e.clock_in >= ${since}::timestamptz
        and ((e.in_proof in ('none', 'self') and e.confirmed_at is null)
          or (e.out_proof in ('none', 'self')
            and (e.confirmed_at is null or e.confirmed_at < e.clock_out)))
      group by 1, 2`;
  });
  const owner = member?.role === "owner";
  return rows
    .filter((row) => owner || (!row.own && !row.owner_only))
    .reduce((sum, row) => sum + row.n, 0);
}

/**
 * Today's clock row (F6): the number of hours waiting for approval it
 * says, 0 when it says something else or isn't there (nothing waits).
 */
export function clockConfirmOf(seen: readonly Seen[], words: AppWords): Shown {
  const row = seen[0];
  if (!row) return { total: 0, note: "no clock row to approve hours from" };
  const total = pluralCount(words.app.clock.team.confirm.title, row.text);
  if (total !== null) return { total };
  // Shifts to fix come first on the row, and hide the count.
  return pluralCount(words.app.clock.team.overdue.title, row.text) !== null
    ? { total: null, note: "the row said shifts to fix, before the count" }
    : { total: null, note: "the clock row said no number" };
}

const clockConfirm: AgreementSpec = {
  name: "clockConfirm",
  when: "load",
  // The row links to the team's hours only while hours wait.
  collect: () => ({ selector: 'main a[href$="/clock/team"]' }),
  shown: clockConfirmOf,
  database: {
    before: (sql, { run, viewer }) =>
      toConfirmAsViewer(sql, run.business, viewer),
  },
};

/** The bell's count and the Home tab's from the unread lines by kind. */
export function unreadOf(rows: readonly { kind: string; n: number }[]): {
  all: number;
  action: number;
} {
  let all = 0;
  let action = 0;
  for (const row of rows) {
    if (!inInbox(row.kind)) continue;
    all += row.n;
    if (needsAction(row.kind)) action += row.n;
  }
  return { all, action };
}

/** The first of the month after `month` (`YYYY-MM`). */
function nextMonthStart(month: string): string {
  const [year, m] = month.split("-").map(Number) as [number, number];
  return m === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(m + 1).padStart(2, "0")}-01`;
}

/**
 * The pay screen's people for a month, by its rule (`payListOf`,
 * @domain/pay-month, with `payrollPeopleOf`): everyone active on the staff,
 * and anyone of the business with hours in the month (an entry not
 * cancelled whose clock-in falls in it, by the business's day) or a day
 * away in it.
 */
const payPeople = (sql: Sql, business: string, month: string) =>
  one(sql<{ n: number }[]>`
    select count(*)::int as n from public.memberships m
    where m.business_id = ${business} and (
      (m.active and m.role <> 'accountant')
      or exists (
        select 1 from public.time_entries e
        where e.business_id = m.business_id and e.user_id = m.user_id
          and e.cancelled_at is null
          and to_char(e.clock_in at time zone ${ZONE}, 'YYYY-MM') = ${month})
      or exists (
        select 1 from public.absences a
        where a.business_id = m.business_id and a.user_id = m.user_id
          and a.removed_at is null
          and a.from_day < ${nextMonthStart(month)}::date
          and a.to_day >= ${`${month}-01`}::date)
    )`);

const payRows = (month: (run: RunFile) => string): AgreementSpec => ({
  name: "payRows",
  when: "load",
  collect: () => ({ selector: "table tbody tr" }),
  shown: counted,
  database: {
    before: (sql, { run }) => payPeople(sql, run.business, month(run)),
  },
});

/** The builder's card says "{assigned} מתוך {needed} עובדים" to a screen reader. */
function placedOf(seen: readonly Seen[], words: AppWords): Shown {
  if (seen.length === 0) return counted(seen);
  let total = 0;
  for (const card of seen) {
    const placed = templateNumber(
      words.app.build.people,
      card.text,
      "assigned",
    );
    if (placed === null) {
      return { total: null, note: "a shift card did not say its people" };
    }
    total += placed;
  }
  return { total };
}

/** Next week's shifts and the people placed on them, as the draft holds them. */
const nextWeek = (sql: Sql, run: RunFile) =>
  sql<{ shifts: number; placed: number }[]>`
    select count(distinct s.id)::int as shifts, count(a.user_id)::int as placed
    from public.schedule_shifts s
    join public.schedule_weeks w on w.id = s.week_id
    left join public.shift_assignments a on a.shift_id = s.id
    where w.business_id = ${run.business} and w.starts_on = ${run.targets.nextWeek ?? "1970-01-01"}::date`;

/**
 * Each shift's people as /lists/send says them ("{day} · {start}–{end} ·
 * {count} אנשים"), by the shift's id, its choice's value.
 */
function shiftPeopleOf(seen: readonly Seen[], words: AppWords): Shown {
  if (seen.length === 0) {
    return { total: 0, items: new Map(), note: "no upcoming shift to read" };
  }
  const items = new Map<string, number>();
  for (const choice of seen) {
    const people = pluralCount(
      words.app.lists.send.shiftHint,
      choice.label ?? choice.text,
    );
    if (choice.value === null || people === null) {
      return { total: null, note: "a shift's choice did not say its people" };
    }
    items.set(choice.value.toLowerCase(), people);
  }
  return {
    total: [...items.values()].reduce((sum, n) => sum + n, 0),
    items,
  };
}

/** A shift as the database has it, for /lists/send's window (`shiftsExpected`). */
export type ShiftRow = {
  id: string;
  day: string;
  name: string;
  start: string;
  end: string;
  published: boolean;
  /** Its people still on the staff, as `send_list` counts them. */
  n: number;
};

/**
 * How long before the database is asked the page may have been drawn: a
 * load and its press take far less. A shift the page never showed is
 * missing only when it was upcoming at both ends of that time, so it was
 * when the page was drawn, whenever that was.
 */
export const DRAWN_WITHIN_MS = 15 * 60_000;

/**
 * The people of each shift /lists/send showed (`keys`), whatever it is now,
 * and of every published shift it should have shown: upcoming as the app
 * reads them (`upcomingShifts`, @domain/lists, from today to
 * `SHIFT_DAYS_AHEAD` days ahead and not over), both now and
 * `DRAWN_WITHIN_MS` before, so one that ended or came in meanwhile is
 * never taken as missing.
 */
export function shiftsExpected(
  rows: readonly ShiftRow[],
  keys: readonly string[],
  now: Date,
  zone: string = ZONE,
): Map<string, number> {
  const shown = new Set(keys.map((key) => key.toLowerCase()));
  const published = rows.filter((row) => row.published);
  const upcoming = (at: Date) =>
    new Set(upcomingShifts(published, at, zone).map((row) => row.id));
  const later = upcoming(now);
  const earlier = upcoming(new Date(now.getTime() - DRAWN_WITHIN_MS));
  return new Map(
    rows
      .filter(
        (row) =>
          shown.has(row.id.toLowerCase()) ||
          (later.has(row.id) && earlier.has(row.id)),
      )
      .map((row) => [row.id.toLowerCase(), row.n]),
  );
}

/**
 * The checks of each screen, by its key in ./screens.ts. Each is the
 * plan's (2.1): what grows with the team, where a cut or a wrong count
 * would show.
 */
export const AGREEMENTS: Readonly<Record<string, readonly AgreementSpec[]>> = {
  "pay.this": [payRows((run) => run.thisMonth)],
  "pay.last": [payRows((run) => run.lastMonth)],
  "pay.owner": [payRows((run) => run.thisMonth)],
  build: [
    {
      name: "buildShifts",
      when: "load",
      collect: () => ({ selector: "button[data-shift-card]" }),
      shown: counted,
      database: {
        before: async (sql, { run }) =>
          (await nextWeek(sql, run))[0]?.shifts ?? 0,
      },
    },
    {
      name: "buildPlaced",
      when: "load",
      collect: () => ({ selector: "button[data-shift-card]" }),
      shown: placedOf,
      database: {
        before: async (sql, { run }) =>
          (await nextWeek(sql, run))[0]?.placed ?? 0,
      },
    },
  ],
  "home.owner": [clockConfirm],
  "home.scheduler": [
    {
      name: "bell",
      when: "load",
      collect: () => ({ selector: 'main a[href="/notifications"]' }),
      shown: (seen, words) => {
        const bell = seen[0];
        if (!bell) return counted(seen);
        const aria = bell.aria ?? "";
        const more = templateNumber(
          words.app.notifications.bellCountMore,
          aria,
        );
        if (more !== null) return { total: more, more: true };
        return {
          total: pluralCount(words.app.notifications.bellCount, aria) ?? 0,
        };
      },
      database: {
        before: async (sql, { run, viewer }) =>
          (await unreadAsViewer(sql, run.business, viewer)).all,
      },
    },
    clockConfirm,
  ],
  "home.lead": [clockConfirm],
  team: [
    {
      name: "members",
      when: "load",
      // Each member's link and the press for the rest, in the width's shape
      // (only visible ones are read): a list of more than 41 draws its first
      // 40 (the heavy pages, step 4).
      collect: () => ({
        selector: `main a[href^="/team/${PREFIX}"], main [data-team-more="members"]`,
      }),
      // One link a member, distinct, in case a row carries two; and as many
      // more as the press under them says.
      shown: (seen, words) => {
        const links = seen.filter((one) => one.href !== null);
        // A press alone is no member drawn: nothing read.
        if (links.length === 0) return counted(links);
        const drawn = new Set(links.map((one) => one.href)).size;
        const press = seen.find((one) => one.href === null);
        if (!press) return { total: drawn };
        const rest = pluralCount(words.app.team.members.showRest, press.text);
        return rest === null
          ? { total: null, note: "the press under the people said no number" }
          : { total: drawn + rest };
      },
      database: {
        before: (sql, { run }) => activeMembers(sql, run.business),
      },
    },
  ],
  "documents.send": [
    {
      name: "everyone",
      when: "press",
      collect: () => ({ selector: 'main p[role="status"]' }),
      shown: (seen, words) => {
        const line = seen[0];
        if (!line) return counted(seen);
        const total = pluralCount(
          words.app.chat.documents.send.count,
          line.text,
        );
        return total === null
          ? { total, note: "the line under the choice said no number" }
          : { total };
      },
      database: {
        before: (sql, { run, viewer }) => staffCount(sql, run.business, viewer),
      },
    },
  ],
  notifications: [
    {
      name: "homeTab",
      when: "load",
      collect: () => ({ selector: 'nav a[href="/home"]' }),
      shown: (seen, words) => {
        const tab = seen[0];
        if (!tab) return counted(seen);
        // No count shown is none: the tab draws its badge only above 0.
        return {
          total: pluralCount(words.ui.appShell.needsAction, tab.text) ?? 0,
        };
      },
      database: {
        before: async (sql, { run, viewer }) =>
          (await unreadAsViewer(sql, run.business, viewer)).action,
      },
    },
  ],
  "documents.procedure": [
    {
      name: "recipients",
      when: "load",
      collect: (words) => ({
        selector: ":scope > :last-child > *",
        section: words.app.chat.documents.page.recipients,
      }),
      shown: counted,
      database: {
        before: (sql, { run }) =>
          one(sql<{ n: number }[]>`
            select count(*)::int as n from public.document_recipients
            where document_id = ${run.targets.procedureDocument}`),
      },
    },
  ],
  "chat.info": [
    {
      name: "groupMembers",
      when: "load",
      collect: (words) => ({
        selector: "li",
        section: words.app.chat.details.members,
      }),
      shown: counted,
      database: {
        before: (sql, { run }) => staffCount(sql, run.business, null),
      },
    },
  ],
  "lists.send": [
    {
      name: "shiftPeople",
      when: "press",
      prepare: async (page, words) => {
        await page
          .getByRole("button", {
            name: words.app.lists.send.kinds.shift,
            exact: true,
          })
          .filter({ visible: true })
          .first()
          .click({ timeout: 10_000 });
        // The choices drawn, or the line that says there are none: read
        // after either, and never read when neither came (a failure, with
        // why), so a list still drawing is never taken for none.
        await page
          .locator(
            `input[type="radio"][name="shift"], main p:text-is(${JSON.stringify(words.app.lists.send.noShifts)})`,
          )
          .filter({ visible: true })
          .first()
          .waitFor({ timeout: 10_000 });
      },
      collect: () => ({ selector: 'input[type="radio"][name="shift"]' }),
      shown: shiftPeopleOf,
      database: {
        // As `send_list` counts them: the shift's people still on the
        // staff. The shifts shown, and every one around the window the page
        // reads (`shiftsExpected` keeps those it should have shown).
        items: async (sql, { run }, keys) => {
          const rows = await sql<ShiftRow[]>`
            select s.id::text as id, s.day::text as day, s.name,
              to_char(s.starts_at, 'HH24:MI') as start,
              to_char(s.ends_at, 'HH24:MI') as "end",
              w.schedule_published_at is not null as published,
              count(m.user_id)::int as n
            from public.schedule_shifts s
            join public.schedule_weeks w on w.id = s.week_id
            left join public.shift_assignments a on a.shift_id = s.id
            left join public.memberships m
              on m.business_id = s.business_id and m.user_id = a.user_id
              and m.active and m.role <> 'accountant'
            where s.business_id = ${run.business}
              and (s.id = any(${sql.array([...keys])}::uuid[])
                or s.day between (now() at time zone ${ZONE})::date - 1
                  and (now() at time zone ${ZONE})::date + ${SHIFT_DAYS_AHEAD + 1}::int)
            group by s.id, w.schedule_published_at`;
          return shiftsExpected(rows, keys, new Date());
        },
      },
    },
  ],
};

/** The screens whose checks are read on the page: every key of `AGREEMENTS`. */
export const AGREED_SCREENS = Object.keys(AGREEMENTS);

/**
 * The verdict: the screen's number against the database's, or each item's
 * against its own, every item of either side (one the page left out
 * differs, and an empty page against a database with items fails); never
 * a pass for a number that could not be read.
 */
export function agreementOf(
  name: string,
  shown: Shown,
  database: Expected,
): Agreement {
  if (shown.total === null) {
    return {
      name,
      shown: null,
      more: false,
      database: typeof database === "number" ? database : sum(database),
      items: null,
      differ: null,
      ok: false,
      note: shown.note ?? "the screen's number could not be read",
    };
  }
  if (typeof database !== "number") {
    const items = shown.items ?? new Map<string, number>();
    const keys = new Set([...items.keys(), ...database.keys()]);
    let differ = 0;
    let expected = 0;
    for (const key of keys) {
      const db = database.get(key);
      expected += db ?? 0;
      if (db !== items.get(key)) differ += 1;
    }
    return {
      name,
      shown: shown.total,
      more: false,
      database: expected,
      items: keys.size,
      differ,
      ok: differ === 0,
      note: shown.note ?? "",
    };
  }
  const more = shown.more === true;
  return {
    name,
    shown: shown.total,
    more,
    database,
    items: null,
    differ: null,
    ok: more ? database > shown.total : database === shown.total,
    note: shown.note ?? "",
  };
}

const sum = (map: ReadonlyMap<string, number>) =>
  [...map.values()].reduce((total, n) => total + n, 0);

/** A disagreement as a load's finding (a hard failure), in words. */
export function agreementFinding(
  screen: string,
  agreement: Agreement,
): string | null {
  if (agreement.ok) return null;
  if (agreement.shown === null) {
    return `${screen} could not be checked against the database (${agreement.name}): ${agreement.note}`;
  }
  return agreement.items === null
    ? `${screen} shows ${agreement.more ? "more than " : ""}${agreement.shown} for ${agreement.name}, the database ${agreement.database}`
    : `${screen} shows ${agreement.differ} of ${agreement.items} items with another ${agreement.name} than the database (${agreement.shown} against ${agreement.database} in all)`;
}

/**
 * Reads a screen's checks of one kind (`when`) on its page and judges
 * them: the database's numbers asked before (`expected`, by name), or now
 * for a list of items. Each disagreement is a finding of the load. A
 * check of a press's result whose press was not made (`pressed` false) is
 * never read: the page still shows what came before it, so it fails as a
 * check that could not be read, saying why, and never as the screen
 * disagreeing. One with a press of its own (`prepare`: the shift choice)
 * reads what that shows, and is read all the same.
 */
export async function readAgreements(
  page: Page,
  specs: readonly AgreementSpec[],
  options: {
    words: AppWords;
    expected: ReadonlyMap<string, Asked>;
    sql: Sql;
    context: AgreementContext;
    screen: string;
    findings: string[];
    /** Whether the load's press was made and its result shown (`after`'s); true unless said. */
    pressed?: boolean;
  },
): Promise<Agreement[]> {
  const out: Agreement[] = [];
  const known = (name: string) => {
    const asked = options.expected.get(name);
    return typeof asked === "number" ? asked : 0;
  };
  for (const spec of specs) {
    let agreement: Agreement;
    const asked = options.expected.get(spec.name);
    try {
      if (spec.when === "press" && !spec.prepare && options.pressed === false) {
        throw new Error("the press was not made, so its result never showed");
      }
      // The database could not say: no number to compare with, a failure.
      if (typeof asked === "string") throw new Error(asked);
      if (spec.prepare) await spec.prepare(page, options.words);
      const seen = (await page.evaluate(
        visibleIn,
        spec.collect(options.words),
      )) as Seen[];
      const shown = spec.shown(seen, options.words);
      const database =
        "before" in spec.database
          ? known(spec.name)
          : await spec.database.items(options.sql, options.context, [
              ...(shown.items?.keys() ?? []),
            ]);
      agreement = agreementOf(spec.name, shown, database);
    } catch (error) {
      agreement = agreementOf(
        spec.name,
        {
          total: null,
          note: `it could not be read: ${(error as Error).message.split("\n")[0] ?? ""}`,
        },
        known(spec.name),
      );
    }
    const finding = agreementFinding(options.screen, agreement);
    if (finding) options.findings.push(finding);
    out.push(agreement);
  }
  return out;
}

/** The database's number for a check, or why it could not be asked. */
export type Asked = number | string;

/**
 * The database's numbers a screen's checks need, asked once before its
 * samples; a question that fails is its check's failure, never the
 * screen's: its samples are measured all the same.
 */
export async function expectedOf(
  sql: Sql,
  specs: readonly AgreementSpec[],
  context: AgreementContext,
): Promise<Map<string, Asked>> {
  const expected = new Map<string, Asked>();
  for (const spec of specs) {
    if (!("before" in spec.database)) continue;
    try {
      expected.set(spec.name, await spec.database.before(sql, context));
    } catch (error) {
      expected.set(
        spec.name,
        `the database's number could not be asked: ${(error as Error).message.split("\n")[0] ?? ""}`,
      );
    }
  }
  return expected;
}
