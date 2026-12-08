import type { Page } from "@playwright/test";
import { AGREEMENTS } from "./agree";
import { type AppWords, headOf, tailOf } from "./app-words";
import { ROUND_TRIP_MS } from "./budgets";
import { burstsEstimateMs } from "./bursts";
import { clockEstimateMs } from "./clock";
import {
  type Interaction,
  type LoadOptions,
  PHONE_THROTTLE,
  PHONE_THROTTLE_6X,
  type Ready,
  timeFromNextPress,
} from "./collect";
import { DATABASE_MS } from "./plans";
import type { Load, Width } from "./result";
import type { RunFile, Viewer } from "./run";
import { PREFIX } from "./scale/ids";
import { SCALE, type Shape } from "./scale/shape";
import { writesEstimateMs } from "./writes";

/**
 * The measured screens (the plan's 2.2): for each, who opens it, its path,
 * what it waits for before it is ready at each width, the server actions it
 * sends once it is up, what it writes when it opens and how the run puts
 * that back, its one interaction, and how many samples each width takes.
 * pay.measure.ts loads the pay screens, screens.measure.ts the rest, both
 * through ./screen-run.ts, in this order, which is the plan's.
 *
 * Every page of the app draws its content in one streamed part, after its
 * reads (no Suspense inside a page; the loading skeletons are the routes'
 * own, `loading.tsx`, and draw no `section`, `li`, `tr` or header `h1`), so
 * a screen's last visible element of its own content is committed with the
 * rest of it. Where a screen has a list that grows with the team, its ready
 * element is that list's last row, when something finds its rows (an id
 * in a link, a data attribute); elsewhere `CONTENT`, whose last is then the
 * section that holds them (the procedure's recipients, the activity log's
 * rows below 1280px, which are a ListGroup's, never `li`s).
 *
 * One layout draws inside its pages' `main` too, and streams apart from
 * them: the chat's (`app/(app)/chat/(talk)/layout.tsx`), whose list of
 * chats (`[data-chat-list]`, with its notice's rows) stands beside a
 * conversation and its details from the tablet up, and can be revealed
 * before the page under it. So a screen under it waits for what only its
 * page draws: the conversation's log, or a row outside the list
 * (screens.test.ts holds both).
 */

export const payPath = (month: string) => `/clock/pay?month=${month}`;

/**
 * Ready when the last person's row is visible and committed, in the shape
 * this width draws (app/(app)/clock/pay/pay-people.tsx): the phone's and
 * the tablet's one list, whose rows each link to the person's month
 * (`/clock/pay/<id>?month=`; from the tablet up a press shows them beside
 * the list instead, fix F3), and the desktop's table, a row each. The
 * list's rows carry the seed's prefix, so nobody else's row is taken for
 * one; the tablet's leaves out the column beside the list (its one
 * `section`), whose link to the chosen person's page comes after the rows.
 * The desktop's rows carry no id (each opens a sheet), and the table holds
 * the business's own people alone. Only the width's own shape is looked
 * through. The month's hero, with its total, comes in the same streamed
 * part.
 */
export function payReady(width: Width): Ready {
  const selector = {
    phone: `a[href^="/clock/pay/${PREFIX}"]`,
    tablet: `a[href^="/clock/pay/${PREFIX}"]:not(section a)`,
    desktop: "table tbody tr",
  }[width];
  return { selector, min: 1, actions: 1 };
}

/**
 * A page's own content, as no skeleton draws it: its header's title, its
 * sections, its rows. The last visible one is the end of the page.
 */
export const CONTENT = "main :is(header h1, section, li, tr)";

/** How a screen's samples are taken: see `samplesOf`. */
export type Weight = "pay" | "key" | "screen" | "baseline";

/**
 * What a screen writes when it opens (the plan's 2.1, "Writes on open are
 * put back"): nothing; the pay screens' `payroll.view`, written once a day
 * a person (`NoteView`), so the first sample writes it and the rest find it
 * there, an action of the log the activity feed skips, which nothing reads
 * back and nothing needs to put back; or the team group's read mark
 * (`read_chat`: the viewer's `chat_reads` row and their chat line in the
 * bell), put back by SQL after every sample (./put-back.ts), so each sample
 * finds the group as unread as the seed left it.
 */
export type Opens = "nothing" | "payrollView" | "chatRead";

export type PressContext = { run: RunFile; words: AppWords; width: Width };

/** An interaction as a screen declares it: made for the run, at the widths it is taken. */
export type ScreenInteraction = {
  /** A key of words.ts's interactions. */
  name: string;
  /** The widths it is taken at; every width the screen is by default. */
  widths?: readonly Width[];
  /**
   * The smallest run it is taken at, in people; every size by default. Below
   * it nothing is behind the press, which would only wait out `PRESS_MS` and
   * be reported as not made.
   */
  from?: number;
  /**
   * The server actions what it opens sends once up, which the press waits
   * for (`Interaction.actions`): `chatRead`, the team group's read, sent
   * only while the viewer has unread messages there.
   */
  actions?: "chatRead";
  make: (context: PressContext) => Omit<Interaction, "name" | "actions">;
};

export type ScreenSpec = {
  /** A key of words.ts's screens. */
  key: string;
  viewer: Viewer;
  weight: Weight;
  widths: readonly Width[];
  path: (run: RunFile) => string;
  /** The ready element at each width, and how many must be visible. */
  ready: (width: Width) => { selector: string; min?: number };
  /**
   * The server actions it sends once it is up, which each load waits for:
   * a number, or `chatRead` for the team group's read, sent only while the
   * viewer has unread messages there (read from the database before each
   * sample, ./put-back.ts).
   */
  actions: number | "chatRead";
  opens: Opens;
  interaction: ScreenInteraction | null;
  /** /clock's scan needs a camera: the e2e tests' stand-in, filming a grey room. */
  camera?: boolean;
};

const ALL: readonly Width[] = ["phone", "tablet", "desktop"];

/** Text as it is, inside a pattern. */
export const literal = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** How long a press waits for what it presses: a missing one is a note, soon. */
export const PRESS_MS = 10_000;

/** A link's first visible copy (the tab bar and the sidebar each draw one), pressed. */
const click = async (page: Page, selector: string) => {
  await page
    .locator(selector)
    .filter({ visible: true })
    .first()
    .click({ timeout: PRESS_MS });
};

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/**
 * The builder's card of a shift, as e2e/build-screen.ts finds it: its name
 * ("משמרת {name}, יום {day} {date}") up to the date, for a day (YYYY-MM-DD).
 */
export function shiftCardName(
  words: AppWords,
  shift: { name: string; day: string },
): RegExp {
  const day =
    words.app.availability.weekdays[
      WEEKDAYS[new Date(`${shift.day}T00:00:00Z`).getUTCDay()] ?? "sun"
    ];
  const label = words.app.build.shift
    .replace("{name}", shift.name)
    .replace("{day}", day);
  return new RegExp(`^${literal(headOf(label))}`);
}

/** Today's way to the schedule: the tab bar's link (the sidebar's on a desktop), a client navigation. */
const TODAY_TO_SCHEDULE: ScreenInteraction = {
  name: "toSchedule",
  make: () => ({
    press: (page) => click(page, 'nav a[href="/schedule"]'),
    shown: { at: "/schedule", selector: CONTENT },
  }),
};

/** Today (/home), as one of its five viewers. */
const today = (
  viewer: Viewer,
  weight: Weight,
  interaction: ScreenInteraction | null,
): ScreenSpec => ({
  key: `home.${viewer}`,
  viewer,
  weight,
  widths: ALL,
  path: () => "/home",
  ready: () => ({ selector: CONTENT }),
  actions: 0,
  opens: "nothing",
  interaction,
});

/** A viewer's /me: the worker's a screen, the others' the baseline of their data (`dataBeyondMe`). */
const me = (viewer: Viewer, weight: Weight): ScreenSpec => ({
  key: weight === "baseline" ? `me.${viewer}` : "me",
  viewer,
  weight,
  widths: weight === "baseline" ? ["desktop"] : ALL,
  path: () => "/me",
  ready: () => ({ selector: "main section" }),
  actions: 0,
  opens: "nothing",
  interaction: null,
});

const MESSAGE = '[role="log"] [data-message-id]';
const teamPath = (run: RunFile) => `/chat/${run.targets.teamConversation}`;
const consolePath = `/admin/businesses/${SCALE.slug}`;

/**
 * The pay screen's last person, opened: on the desktop their row, which
 * opens their month in a sheet from what the page holds; on the tablet
 * (fix F3) their row in the list, which shows their month beside it, the
 * column's title (its one `section`, the only one on the screen there)
 * then their name. The tablet's row is the one its ready element waits
 * for (`payReady`), so the press is the same before and after the list's
 * rows change. On the phone a person is a page of their own, drawn on
 * the server as the month is: a second load of the same length, not a
 * press.
 */
const PAY_PERSON: ScreenInteraction = {
  name: "payPerson",
  widths: ["tablet", "desktop"],
  make: ({ width }) =>
    width === "tablet"
      ? {
          press: async (page) => {
            await page
              .locator(payReady("tablet").selector)
              .filter({ visible: true })
              .last()
              .click({ timeout: PRESS_MS });
          },
          shown: { selector: "main section h2", changed: true },
        }
      : {
          press: async (page) => {
            await page
              .locator("table tbody tr")
              .filter({ visible: true })
              .last()
              .locator("button")
              .first()
              .click({ timeout: PRESS_MS });
          },
          shown: { selector: '[role="dialog"] *' },
        },
};

const pay = (
  key: string,
  viewer: Viewer,
  widths: readonly Width[],
  month: (run: RunFile) => string,
): ScreenSpec => ({
  key,
  viewer,
  weight: "pay",
  widths,
  path: (run) => payPath(month(run)),
  ready: (width) => payReady(width),
  actions: 1,
  opens: "payrollView",
  interaction: PAY_PERSON,
});

/**
 * Every screen, in the plan's order (2.2): /clock/pay first (screen 1),
 * then 2 to 20, then /schedule/swaps once on the desktop, then the other
 * viewers' /me.
 */
export const SCREENS: readonly ScreenSpec[] = [
  // 1. "שעות לשכר": this month as the accountant at every width; last
  // month, closed, at the tablet and the desktop (its phone sample would
  // be another minute of the same throttled load); and this month as the
  // owner, on the desktop, where an owner reads it.
  pay("pay.this", "accountant", ALL, (run) => run.thisMonth),
  pay("pay.last", "accountant", ["tablet", "desktop"], (run) => run.lastMonth),
  pay("pay.owner", "owner", ["desktop"], (run) => run.thisMonth),

  // 2. Building next week: every shift card of the shape at this width.
  {
    key: "build",
    viewer: "scheduler",
    weight: "screen",
    widths: ALL,
    path: () => "/schedule/build",
    ready: () => ({ selector: "button[data-shift-card]" }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "bigShift",
      make: ({ run, words }) => ({
        press: async (page) => {
          const shift = run.targets.bigShift;
          if (!shift) throw new Error("next week has no shift in the shape");
          await page
            .getByRole("button", { name: shiftCardName(words, shift) })
            .filter({ visible: true })
            .first()
            .click({ timeout: PRESS_MS });
        },
        shown: {
          selector:
            '[role="dialog"] :is([data-add-person], [data-remove-person])',
        },
      }),
    },
  },

  // 3. Today, for each of its five viewers; the worker's is one of the two
  // the plan names for the phone, with the cheaper phone too.
  today("owner", "screen", TODAY_TO_SCHEDULE),
  today("scheduler", "screen", TODAY_TO_SCHEDULE),
  today("lead", "screen", TODAY_TO_SCHEDULE),
  today("worker", "key", TODAY_TO_SCHEDULE),
  // The accountant's Today has no schedule; its tab bar's way is the pay
  // screen, measured as screen 1.
  today("accountant", "screen", null),

  // 4. Chat: the list as the worker, then the team's group of the whole
  // staff as the worker (older messages) and as a manager, its moderator
  // (an announcement's readers). Opening the group marks it read.
  {
    key: "chat.list",
    viewer: "worker",
    weight: "screen",
    widths: ALL,
    path: () => "/chat",
    ready: () => ({
      selector:
        'main a[href^="/chat/"]:not([href^="/chat/documents"]):not([href^="/chat/announcements"])',
    }),
    actions: 0,
    // Its press opens the group, which marks it read.
    opens: "chatRead",
    interaction: {
      name: "openTeam",
      // The group's read, answered before the sample ends and is put back.
      actions: "chatRead",
      make: ({ run }) => ({
        press: (page) => click(page, `main a[href="${teamPath(run)}"]`),
        shown: { at: teamPath(run), selector: MESSAGE },
      }),
    },
  },
  {
    key: "chat.team.worker",
    viewer: "worker",
    weight: "screen",
    widths: ALL,
    path: teamPath,
    ready: () => ({ selector: MESSAGE }),
    actions: "chatRead",
    opens: "chatRead",
    interaction: {
      name: "older",
      make: ({ words }) => ({
        press: async (page) => {
          await page
            .locator('[role="log"] button')
            .filter({ hasText: words.app.chat.conversation.older })
            .first()
            .click({ timeout: PRESS_MS });
        },
        shown: { selector: MESSAGE, more: true },
      }),
    },
  },
  {
    key: "chat.team.scheduler",
    viewer: "scheduler",
    weight: "screen",
    widths: ALL,
    path: teamPath,
    ready: () => ({ selector: MESSAGE }),
    actions: "chatRead",
    opens: "chatRead",
    interaction: {
      name: "readers",
      make: ({ words }) => ({
        // The pinned announcement's "… אישרו שקראו", which opens who read it.
        press: async (page) => {
          await page
            .getByRole("button", {
              name: new RegExp(
                literal(tailOf(words.app.chat.announcement.readBy)),
              ),
            })
            .filter({ visible: true })
            .first()
            .click({ timeout: PRESS_MS });
        },
        shown: { selector: '[role="dialog"] li' },
      }),
    },
  },

  // 5. The team: everyone, then one person.
  {
    key: "team",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/team",
    ready: () => ({ selector: `a[href^="/team/${PREFIX}"]` }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "person",
      make: ({ run }) => ({
        // A manager's page, the scheduler's: among the first rows in every
        // shape, where a window of the first 40 always draws it (the heavy
        // pages, step 4). The worker's own page stays `team.person`'s.
        press: (page) =>
          click(page, `main a[href="/team/${run.viewers.scheduler.id}"]`),
        shown: {
          at: `/team/${run.viewers.scheduler.id}`,
          selector: CONTENT,
        },
      }),
    },
  },
  // The team, then everyone: each list draws its first 40 and a press for
  // the rest (the heavy pages, step 4). Ready as the team is, at its last
  // member link drawn, which React committed with the press in the same
  // part, so the press comes after the page's script listens; never at the
  // press itself, which a team of 30 has none of. On the phone, as steps 2
  // and 3 measure theirs: the tablet draws the same rows unthrottled, and
  // the desktop's table has its own windows.
  {
    key: "team.rest",
    viewer: "owner",
    weight: "screen",
    widths: ["phone"],
    path: () => "/team",
    ready: () => ({ selector: `a[href^="/team/${PREFIX}"]` }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "teamRest",
      // From 100 people: at 30 the 31 members are drawn whole (a list is
      // windowed past 41), so nothing is behind the press.
      from: 100,
      make: () => ({
        press: (page) => click(page, '[data-team-more="members"]'),
        shown: { selector: "main li[data-team-row]", more: true },
      }),
    },
  },
  {
    key: "team.person",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: (run) => `/team/${run.targets.person}`,
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // 6. The console's page of the business: its first 40 members and every
  // invite, from one compact copy (the heavy pages, step 5). Only a
  // member's row is a link (an invite has none), and the rows come in the
  // same streamed part: ready at a member's link.
  {
    key: "console.business",
    viewer: "admin",
    weight: "screen",
    widths: ALL,
    path: () => consolePath,
    ready: () => ({ selector: `a[href^="${consolePath}/people/${PREFIX}"]` }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "import",
      make: () => ({
        press: (page) =>
          click(page, `main a[href="${consolePath}/people/import"]`),
        shown: { at: `${consolePath}/people/import`, selector: CONTENT },
      }),
    },
  },

  // 7. Sending a document: the people to choose from, then everyone. By
  // the office's way in (`?to=people`): without it the owner, who may send
  // to the business too, gets that form, which has nobody to choose.
  {
    key: "documents.send",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/chat/documents/send?to=people",
    ready: () => ({ selector: 'input[type="radio"][name$="-person"]' }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "everyone",
      make: ({ words }) => ({
        press: async (page) => {
          await page
            .getByRole("button", {
              name: words.app.chat.documents.send.toEveryone,
              exact: true,
            })
            .filter({ visible: true })
            .first()
            .click({ timeout: PRESS_MS });
        },
        // The one live line under the choice says how many it goes to.
        shown: { selector: 'main p[role="status"]', changed: true },
      }),
    },
  },

  // 8. The clock, as the worker: the circle; its press opens the scan.
  {
    key: "clock",
    viewer: "worker",
    weight: "key",
    widths: ALL,
    path: () => "/clock",
    ready: () => ({ selector: 'button[data-clock="circle"]' }),
    actions: 0,
    opens: "nothing",
    camera: true,
    interaction: {
      name: "scan",
      make: ({ words }) => ({
        // Pressed only when it scans: a circle that would punch at once
        // (no code asked) would write an entry, which part 3b's punch does.
        press: async (page) => {
          const circle = page
            .locator('button[data-clock="circle"]')
            .filter({ visible: true })
            .first();
          const name = (await circle.textContent({ timeout: PRESS_MS })) ?? "";
          const { scanIn, scanOut } = words.app.clock.circle;
          if (!name.includes(scanIn) && !name.includes(scanOut)) {
            throw new Error("the circle punches without a code here");
          }
          await circle.click({ timeout: PRESS_MS });
        },
        shown: { selector: "main video" },
      }),
    },
  },

  // 9. The team's hours as a shift lead: every entry waiting, then one
  // person's month. Confirming one (the plan's press) writes the log,
  // which no SQL may take back (its deletes are refused), and resolves the
  // line of everyone who edits the clock: part 3a's, after every screen.
  {
    key: "clock.team",
    viewer: "lead",
    weight: "screen",
    widths: ALL,
    path: () => "/clock/team",
    ready: () => ({ selector: "[data-confirm-target]" }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "month",
      make: () => ({
        press: (page) =>
          click(
            page,
            `li:has([data-confirm-target]) a[href^="/clock/team/${PREFIX}"]`,
          ),
        shown: { at: `/clock/team/${PREFIX}`, selector: CONTENT },
      }),
    },
  },
  // The card draws the five oldest entries waiting and one press for the
  // rest (the heavy pages, step 2): here, on the slowed phone, is where the
  // cost of drawing the others lands. Ready once React mounted the press,
  // so it comes after the page's script listens; shown once more entries
  // are drawn than before it, which the transition commits all together.
  {
    key: "clock.team.rest",
    viewer: "lead",
    weight: "screen",
    widths: ["phone"],
    path: () => "/clock/team",
    ready: () => ({ selector: "[data-confirm-more]" }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "rest",
      make: () => ({
        press: (page) => click(page, "[data-confirm-more]"),
        shown: { selector: "[data-confirm-target]", more: true },
      }),
    },
  },
  {
    key: "clock.person",
    viewer: "lead",
    weight: "screen",
    widths: ALL,
    path: (run) => `/clock/team/${run.targets.person}?month=${run.thisMonth}`,
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // 10. The schedule as the worker: this week, then next week.
  {
    key: "schedule",
    viewer: "worker",
    weight: "screen",
    widths: ALL,
    path: () => "/schedule",
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "nextWeek",
      make: ({ words }) => ({
        press: async (page) => {
          await page
            .getByRole("button", {
              name: words.app.shifts.week.next,
              exact: true,
            })
            .filter({ visible: true })
            .first()
            .click({ timeout: PRESS_MS });
        },
        shown: {
          selector: 'button[aria-pressed="true"]',
          text: words.app.shifts.week.next,
        },
      }),
    },
  },

  // 11. The notifications as a manager, then the page before.
  {
    key: "notifications",
    viewer: "scheduler",
    weight: "screen",
    widths: ALL,
    path: () => "/notifications",
    ready: () => ({ selector: "main section" }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "olderPage",
      make: () => ({
        press: (page) => click(page, 'main a[href^="/notifications?before="]'),
        shown: { at: "/notifications?before=", selector: "main section" },
      }),
    },
  },

  // 12. The departments, then the biggest one's people (a switch each).
  {
    key: "departments",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/manage/departments",
    ready: () => ({ selector: "[data-department-remove]" }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "department",
      // On the phone, where the people open in a sheet. From the tablet up
      // they sit beside the list, the first department's open from the
      // load (the shape's first is its biggest): their cost is the load's,
      // and the press would find its result already there.
      widths: ["phone"],
      make: ({ run, words }) => {
        const where = words.app.manage.departments.peopleWhere.replace(
          "{name}",
          run.targets.bigDepartment.name,
        );
        return {
          press: async (page) => {
            await page
              .getByRole("button", { name: new RegExp(`${literal(where)}$`) })
              .filter({ visible: true })
              .first()
              .click({ timeout: PRESS_MS });
          },
          shown: {
            selector: `[role="switch"][aria-label$=${JSON.stringify(where)}]`,
          },
        };
      },
    },
  },

  // 13. /me as the worker: the baseline that takes the shell and the
  // messages constant out of every screen's data (`dataBeyondMe`).
  me("worker", "screen"),

  // 14. The procedure sent to everyone: every recipient, with no search.
  // Its recipients are a ListGroup's plain rows (`div`s, no `li`), in the
  // page's one streamed part: CONTENT's last is their section, committed
  // with every one of them.
  {
    key: "documents.procedure",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: (run) => `/chat/documents/${run.targets.procedureDocument}`,
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    // "Reading this page marks nothing; opening its file does" (its page).
    opens: "nothing",
    interaction: null,
  },

  // 15. The team group's details: its members. An announcement's readers
  // open from the group itself (chat.team.scheduler's press). Its last row
  // outside the list of chats: from the tablet up the list stands beside
  // it, streamed apart, and its notice (who sees what) has rows of its own.
  {
    key: "chat.info",
    viewer: "scheduler",
    weight: "screen",
    widths: ALL,
    path: (run) => `${teamPath(run)}/info`,
    ready: () => ({ selector: "main li:not([data-chat-list] li)" }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // 16. The activity log, then the page before. A day is a section, in the
  // page's one streamed part: below 1280px its rows are a ListGroup's
  // (links and `div`s, no `li`) and its table is hidden, so CONTENT, whose
  // last is the last day's section there and its table's last row on the
  // desktop.
  {
    key: "activity",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/manage/activity",
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "olderPage",
      make: () => ({
        press: (page) =>
          click(page, 'main a[href^="/manage/activity?before="]'),
        shown: { at: "/manage/activity?before=", selector: CONTENT },
      }),
    },
  },

  // 17. Roles with the worker role open (its link, the plan's press: on a
  // phone its own step, on a tablet beside the list, on a desktop every
  // role at once, so the link is the one press all three share), then
  // who sees pay, which notes its opening as the pay screens do.
  {
    key: "roles",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/manage/roles?role=worker",
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },
  {
    key: "access",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/manage/access",
    ready: () => ({ selector: CONTENT }),
    actions: 1,
    opens: "payrollView",
    interaction: null,
  },

  // 18. The team's availability, as the manager who builds the schedule,
  // then every answer: each list draws its first 40 and one press for the
  // rest (the heavy pages, step 3). Ready at its last row, which React
  // committed with the press in the same part, so the press comes after the
  // page's script listens.
  {
    key: "availability",
    viewer: "scheduler",
    weight: "screen",
    widths: ALL,
    path: () => "/schedule/availability/team",
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "answers",
      // On the phone: the answers past the first 40, drawn from the copy
      // already in the page. The tablet draws the same rows unthrottled, and
      // the desktop's table has its own window: one width says what it costs.
      widths: ["phone"],
      // From 100 people: at 30 the 26 answers are all drawn (a list is
      // windowed past 41), so nothing is behind the press. The sizes are 30,
      // 100, 300 and 600.
      from: 100,
      make: () => ({
        press: (page) => click(page, '[data-team-more="sent"]'),
        shown: { selector: "main li[data-team-row]", more: true },
      }),
    },
  },

  // 19. Sending a list: the people, then the worker role.
  {
    key: "lists.send",
    viewer: "owner",
    weight: "screen",
    widths: ALL,
    path: () => "/lists/send",
    ready: () => ({ selector: 'input[type="radio"][name="person"]' }),
    actions: 0,
    opens: "nothing",
    interaction: {
      name: "workers",
      make: ({ words }) => ({
        press: async (page) => {
          await page
            .getByRole("button", {
              name: words.app.lists.send.kinds.role,
              exact: true,
            })
            .filter({ visible: true })
            .first()
            .click({ timeout: PRESS_MS });
          // The role's choice shows only after its own press: timed from it.
          await timeFromNextPress(page);
          await page
            .getByRole("radio", {
              name: words.app.lists.send.roles.worker,
              exact: true,
            })
            .first()
            .check({ timeout: PRESS_MS });
        },
        shown: { selector: 'input[name="role"][value="worker"]:checked' },
      }),
    },
  },

  // 20. The console's home: every business, its storage beside it.
  {
    key: "console.home",
    viewer: "admin",
    weight: "screen",
    widths: ALL,
    path: () => "/admin",
    ready: () => ({ selector: 'main a[href^="/admin/businesses/"]' }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // And once, on the desktop: the swaps waiting and ended.
  {
    key: "swaps",
    viewer: "scheduler",
    weight: "screen",
    widths: ["desktop"],
    path: () => "/schedule/swaps",
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // The analytics, the owner's, for the whole of last month: a month of
  // lists (each department's checklist and order, scale/sql/55-lists.sql)
  // and of hours, read by the day, the heaviest of its views. On the
  // desktop alone, as the swaps: the budget holds no more (measure.yml).
  {
    key: "insights",
    viewer: "owner",
    weight: "screen",
    widths: ["desktop"],
    path: (run) => `/insights?period=month&at=${run.lastMonth}-01`,
    ready: () => ({ selector: CONTENT }),
    actions: 0,
    opens: "nothing",
    interaction: null,
  },

  // The other viewers' /me, on the desktop: only the baseline of their data.
  me("owner", "baseline"),
  me("scheduler", "baseline"),
  me("lead", "baseline"),
  me("accountant", "baseline"),
];

/**
 * What the screens open and press, from the shape (setup adds the team's
 * group, whose id is the database's): the procedure sent to everyone, the
 * department with the most people (its home people and those it is their
 * second), next week's biggest shift on its first day (the phone's builder
 * opens on it), and the worker, whose pages are opened.
 */
export function shapeTargets(
  s: Pick<Shape, "scale" | "viewers">,
): Omit<RunFile["targets"], "teamConversation"> {
  const procedure = s.scale.documents.find(
    (document) => document.category === "procedure",
  );
  if (!procedure) throw new Error("The shape sends no procedure to everyone");
  const staff = s.scale.people.filter((p) => p.kind === "staff");
  const sizes = s.scale.departments.map((department, d) => ({
    department,
    people: staff.filter((p) => p.department === d || p.second === d).length,
  }));
  const biggest = sizes.reduce<(typeof sizes)[number] | null>(
    (best, one) => (best === null || one.people > best.people ? one : best),
    null,
  );
  if (!biggest) throw new Error("The shape has no department");
  const next = s.scale.weeks.find((week) => week.kind === "next");
  const first = next?.shifts
    .filter((shift) => shift.day === next.startsOn)
    .reduce<Shape["scale"]["weeks"][number]["shifts"][number] | null>(
      (best, one) => (best === null || one.needed > best.needed ? one : best),
      null,
    );
  return {
    procedureDocument: procedure.id,
    bigDepartment: {
      id: biggest.department.id,
      name: biggest.department.name,
    },
    bigShift: first
      ? { name: first.name, day: first.day, needed: first.needed }
      : null,
    nextWeek: next?.startsOn ?? null,
    person: s.viewers.worker,
  };
}

/** The pay screens, which pay.measure.ts loads. */
export const PAY_SCREENS = SCREENS.filter((spec) => spec.weight === "pay");

/** The rest, which screens.measure.ts loads. */
export const OTHER_SCREENS = SCREENS.filter((spec) => spec.weight !== "pay");

/**
 * The screens that take the hosted passes (the counter's 15 and 40 ms on
 * every Supabase request, the plan's 2.1) and the prefetch measure, one
 * load each, on the desktop. Not every screen, so the run fits its time
 * (docs/measure.md, "כמה דגימות"): the ones the plan names first (the
 * builder, the team's group, the team, Today, sending a document, the
 * console's page of the business), Today as the owner, the shift lead and
 * the worker (the shift change), /clock and /schedule (the two the
 * workers open most). Not /clock/pay: a load of about a minute at 300,
 * already past every band many times, whose hosted figure the arithmetic
 * beside every screen gives (local time plus waves × the round trip). Not
 * the baselines' /me.
 */
export const PASSES: readonly string[] = [
  "build",
  "home.owner",
  "home.lead",
  "home.worker",
  "chat.team.worker",
  "team",
  "console.business",
  "documents.send",
  "clock",
  "schedule",
];

/** The samples of one screen at one width. */
export type Plan = {
  warm: number;
  throttled: number;
  throttled6: number;
  /** The hosted passes, at 15 and at 40 ms a request. */
  hosted15: number;
  hosted40: number;
  /** A load whose held prefetches are let go and measured. */
  prefetch: number;
};

const NONE: Plan = {
  warm: 0,
  throttled: 0,
  throttled6: 0,
  hosted15: 0,
  hosted40: 0,
  prefetch: 0,
};

/**
 * How many samples a screen takes at a width, chosen so the run at 300
 * fits the workflow's 45 minutes (docs/measure.md, "כמה דגימות"): one a
 * width, the phone's at 4× and slow 4G, where its bands are read (ready,
 * the press, the long tasks); the two screens the plan names for the phone
 * (Today as the worker, /clock) `key` samples at 4× and on the tablet and
 * the desktop, and one at 6×; a baseline one warm. No warm sample on the
 * phone: the page and its data are the same at every width (one document,
 * every width's shape in it), so the phone's own numbers are what it
 * feels, read throttled. On the desktop, the screens of `PASSES` take the
 * two hosted passes and the prefetch measure too, one load each.
 */
export function samplesOf(
  spec: Pick<ScreenSpec, "key" | "weight" | "widths">,
  width: Width,
  key: number,
): Plan {
  if (!spec.widths.includes(width)) return NONE;
  if (spec.weight === "baseline") return { ...NONE, warm: 1 };
  const n = spec.weight === "key" ? key : 1;
  if (width === "phone") {
    return {
      ...NONE,
      throttled: n,
      throttled6: spec.weight === "key" ? 1 : 0,
    };
  }
  const passes = width === "desktop" && PASSES.includes(spec.key) ? 1 : 0;
  return {
    ...NONE,
    warm: n,
    hosted15: passes,
    hosted40: passes,
    prefetch: passes,
  };
}

/** The kinds of a plan's samples, in the order they are taken. */
export function kindsOf(plan: Partial<Plan>): Load["kind"][] {
  const of = (kind: keyof Plan) =>
    Array.from({ length: plan[kind] ?? 0 }, () => kind);
  return [
    ...of("warm"),
    ...of("throttled"),
    ...of("throttled6"),
    ...of("hosted15"),
    ...of("hosted40"),
    ...of("prefetch"),
  ];
}

/** What the counter adds to every Supabase request in a kind of sample: a hosted pass's round trip, or nothing. */
export function delayOf(kind: Load["kind"]): number {
  if (kind === "hosted15") return ROUND_TRIP_MS.hosted15;
  if (kind === "hosted40") return ROUND_TRIP_MS.hosted40;
  return 0;
}

/**
 * Whether a kind of sample makes the screen's press: the ones a person
 * uses the screen in (warm, and the phone's), never a hosted pass or the
 * prefetch measure, whose numbers are the load's.
 */
export function pressesIn(kind: Load["kind"]): boolean {
  return kind === "warm" || kind === "throttled" || kind === "throttled6";
}

/** The throttle a kind of sample takes: the phone at 4×, the cheaper phone at 6×, or none. */
export function throttleOf(kind: Load["kind"]): LoadOptions["throttle"] {
  if (kind === "throttled") return PHONE_THROTTLE;
  if (kind === "throttled6") return PHONE_THROTTLE_6X;
  return null;
}

/**
 * What a load takes at 300 people, an estimate from part 1b's runs and
 * part 2a's (a smaller screen's few seconds): the sample, its press, the
 * 5 s after ready that a throttled sample waits out, the context, the
 * counter's quiet moments. The pay screens share one: in run 46235220229
 * last month's was ready at about 51 s on the tablet and the desktop, the
 * owner's took 8.5 s, and this month's was ready at about 68 s on the
 * throttled phone and not in the 60 s it had unthrottled; in run
 * 46241127751 this month's failed at every width, and last month's on the
 * tablet and the desktop, with Supabase answers of 500 or more. So this
 * month's has no unthrottled number yet: 62 s is below what it needs and
 * above what the owner's takes, and stays until a run measures it. The
 * run's own times replace these once it has run. Part 2b's, before any
 * run of it: a hosted pass is a warm load with a second or so of round
 * trips; the prefetch measure a warm load and the prefetches' answers,
 * waited out; the checks against the database a few reads and SQL; the
 * load due for refresh a sign-in and Today's load; the chat's two syncs a
 * second each.
 */
export const ESTIMATE_MS = {
  warm: 5_000,
  throttled: 20_000,
  throttled6: 24_000,
  hosted: 6_000,
  prefetch: 8_000,
  interaction: { warm: 2_000, throttled: 4_000 },
  pay: { warm: 62_000, throttled: 80_000 },
  /** The checks of a screen against the database, on the desktop. */
  agreements: 2_000,
  /** The chat's poll and the sync after the version moved, on the desktop. */
  sync: 3_000,
  /** The load due for refresh, on the desktop: a sign-in of its own and Today. */
  refresh: 15_000,
  /** Setup: the guards, the two months closed on /clock/pay, the station. */
  setup: 4 * 60_000,
  /** Each width: the six viewers signed in again, the benchmark (a few seconds). */
  project: 10_000,
} as const;

/** The screen whose first desktop sample asks the chat's sync too. */
export const SYNC_SCREEN = "chat.list";

/**
 * Whether a screen's interaction is taken at a width, and in a run of
 * `people` (`ScreenInteraction.from`). Without a size, as the estimate
 * counts it, at every size: a run too small for a press only takes less.
 */
export function pressedAt(
  spec: ScreenSpec,
  width: Width,
  people?: number,
): boolean {
  return (
    spec.interaction !== null &&
    spec.widths.includes(width) &&
    (spec.interaction.widths ?? spec.widths).includes(width) &&
    (people === undefined || people >= (spec.interaction.from ?? 0))
  );
}

/** The estimate of one screen at one width, its samples and presses. */
export function estimateMs(
  spec: ScreenSpec,
  width: Width,
  key: number,
): number {
  const plan = samplesOf(spec, width, key);
  const pressed = pressedAt(spec, width);
  const press = (kind: "warm" | "throttled") =>
    pressed ? ESTIMATE_MS.interaction[kind] : 0;
  const pay = spec.weight === "pay";
  const warm = (pay ? ESTIMATE_MS.pay.warm : ESTIMATE_MS.warm) + press("warm");
  const throttled =
    (pay ? ESTIMATE_MS.pay.throttled : ESTIMATE_MS.throttled) +
    press("throttled");
  const desktop = width === "desktop" && plan.warm > 0;
  return (
    plan.warm * warm +
    plan.throttled * throttled +
    plan.throttled6 * (ESTIMATE_MS.throttled6 + press("throttled")) +
    (plan.hosted15 + plan.hosted40) * ESTIMATE_MS.hosted +
    plan.prefetch * ESTIMATE_MS.prefetch +
    (desktop && AGREEMENTS[spec.key] ? ESTIMATE_MS.agreements : 0) +
    (desktop && spec.key === SYNC_SCREEN ? ESTIMATE_MS.sync : 0)
  );
}

/** The run's parts after setup, in their order: the widths, then part 3a's writes. */
export type RunPart = Width | "writes";

const PARTS: readonly RunPart[] = ["phone", "tablet", "desktop", "writes"];

export type RunEstimate = { setup: number } & Record<RunPart, number> & {
    total: number;
  };

/**
 * The estimate of each part of the run, in its order: setup, each width,
 * then the writes (./writes.ts, `writesEstimateMs`), whose share of the
 * budget comes last, so the widths leave them their time.
 */
export function runEstimate(
  screens: readonly ScreenSpec[],
  key: number,
): RunEstimate {
  const of = (width: Width) =>
    ESTIMATE_MS.project +
    screens.reduce((sum, spec) => sum + estimateMs(spec, width, key), 0);
  const phone = of("phone");
  const tablet = of("tablet");
  // The load due for refresh is the desktop's, after its screens.
  const desktop = of("desktop") + ESTIMATE_MS.refresh;
  const writes = writesEstimateMs();
  return {
    setup: ESTIMATE_MS.setup,
    phone,
    tablet,
    desktop,
    writes,
    total: ESTIMATE_MS.setup + phone + tablet + desktop + writes,
  };
}

/**
 * When a part must be done by: its share of the budget, counted from the
 * run's start, as far into it as the estimates of setup and the parts up
 * to it reach. A part that ends early leaves its time to the next; the
 * writes, last, end with the budget.
 */
export function deadlineFor(
  part: RunPart,
  startedAt: number,
  budgetMs: number,
  estimate: RunEstimate,
): number {
  let reach = estimate.setup;
  for (const one of PARTS) {
    reach += estimate[one];
    if (one === part) break;
  }
  return startedAt + budgetMs * (reach / estimate.total);
}

/**
 * Whether a screen at a width is left out for time: when what it is
 * estimated to take would end past its width's deadline. Never when the
 * run has no start (a spec run on its own).
 */
export function outOfTime(
  now: number,
  deadline: number | null,
  needMs: number,
): boolean {
  return deadline !== null && now + needMs > deadline;
}

// ------------------------------------------- part 3b's job: the clock, at once

/** Part 3b's job (MEASURE_PART=clock, ./part.ts): its parts after setup, in their order. */
export type LoadsPart = "database" | "bursts" | "clock";

const LOADS_PARTS: readonly LoadsPart[] = ["database", "bursts", "clock"];

export type LoadsEstimate = { setup: number } & Record<LoadsPart, number> & {
    total: number;
  };

/**
 * The estimate of part 3b's job at 300, in its order: setup (the same as
 * the screens' job: the guards, the two months closed, the station), the
 * database's reads (./plans.ts) with the viewers signed in, the loads at
 * once (./bursts.ts), and the clock (./clock.ts), its one punch taking the
 * samples the run asks for.
 */
export function loadsEstimate(key: number): LoadsEstimate {
  const database = ESTIMATE_MS.project + DATABASE_MS;
  const bursts = burstsEstimateMs();
  const clock = clockEstimateMs(key);
  return {
    setup: ESTIMATE_MS.setup,
    database,
    bursts,
    clock,
    total: ESTIMATE_MS.setup + database + bursts + clock,
  };
}

/** When a part of part 3b's job must be done by: its share of the budget, as `deadlineFor` gives the screens'. */
export function loadsDeadlineFor(
  part: LoadsPart,
  startedAt: number,
  budgetMs: number,
  estimate: LoadsEstimate,
): number {
  let reach = estimate.setup;
  for (const one of LOADS_PARTS) {
    reach += estimate[one];
    if (one === part) break;
  }
  return startedAt + budgetMs * (reach / estimate.total);
}

/** A part's deadline in this run, from its start and budget; null for a spec run on its own. */
export function loadsDeadline(
  part: LoadsPart,
  env: {
    MEASURE_STARTED_AT?: number;
    MEASURE_BUDGET_MINUTES: number;
    MEASURE_SAMPLES: number;
  },
): number | null {
  return env.MEASURE_STARTED_AT === undefined
    ? null
    : loadsDeadlineFor(
        part,
        env.MEASURE_STARTED_AT,
        env.MEASURE_BUDGET_MINUTES * 60_000,
        loadsEstimate(env.MEASURE_SAMPLES),
      );
}
