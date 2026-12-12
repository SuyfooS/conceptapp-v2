import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import { isolateName } from "../packages/domain/bidi";
import {
  closeInsightsBusiness,
  INSIGHTS_LISTS,
  INSIGHTS_PEOPLE,
  INSIGHTS_WEEK,
  insightsNextWeek,
  openInsightsBusiness,
} from "./db";
import { secondPage, signIn } from "./session";
import { heT } from "./t";
import { expect, type Locator, type Page, test } from "./test";

// Analytics on the real screen (A1d; docs/agent/plans/analytics-plan.md):
// the owner opens it from Today and reads a past week of a business of its
// own, whose lists and hours the spec made (e2e/db.ts), in words, charts and
// tables at every screen size; the hours are the ones the clock's team screen
// counts for the same people. A manager sees it by default, a worker neither
// the row nor the page (Orel, 8 December 2026).

const OWNER = INSIGHTS_PEOPLE.owner;
const MANAGER = INSIGHTS_PEOPLE.manager;
const WORKER = INSIGHTS_PEOPLE.worker;
const { bar, kitchen, cleaning } = INSIGHTS_LISTS;

const t = he.app.insights;
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const plain = { ltr: (chunks: string) => chunks };

const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name }).filter({ visible: true });

/** What is on the screen now: each screen size has its own shapes. */
const shown = (scope: Page | Locator, text: string | RegExp) =>
  scope.getByText(text).filter({ visible: true }).first();

/** Today's row to analytics, which only a key holder has. */
const todayRow = (page: Page) =>
  page.getByRole("main").getByRole("link", {
    name: new RegExp(`^${literal(he.modules.insights.name)}`),
  });

const card = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

/** A card's table: beside its chart on a computer, behind its button below. */
async function tableOf(region: Locator, caption: string) {
  const table = region
    .getByRole("table", { name: caption })
    .filter({ visible: true });
  if ((await table.count()) === 0) {
    await region
      .getByRole("button", { name: t.orders.table })
      .filter({ visible: true })
      .click();
  }
  await expect(table).toBeVisible();
  return table;
}

/** The minutes in every `h:mm` a text holds, summed. */
function minutesIn(texts: readonly string[]): number {
  return texts.reduce((sum, text) => {
    const match = /(\d+):(\d{2})/.exec(text);
    return match ? sum + Number(match[1]) * 60 + Number(match[2]) : sum;
  }, 0);
}

async function expectCleanPage(page: Page) {
  // Metadata streams in after the body (see new-business.spec.ts).
  await expect(page).toHaveTitle(/ConceptApp$/);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.flatMap((v) =>
      v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} ${n.failureSummary}`),
    ),
  ).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test.beforeEach(async () => {
  await openInsightsBusiness();
});

test.afterEach(async () => {
  await closeInsightsBusiness();
});

test("the owner opens analytics from Today and reads a past week, whose hours are the clock's", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page, OWNER);
  await todayRow(page).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/insights$/);
  await expect(title(page, t.title)).toBeVisible();
  // This week has nothing yet: the hero says so, and how hours get there.
  await expect(shown(page, t.hero.empty)).toBeVisible();
  await expect(shown(page, t.hero.emptyHint)).toBeVisible();
  // Next week's shift nobody has yet is worth checking, and the row leads to
  // filling it (A3).
  const nextWeek = card(page, t.check.title).getByRole("link", {
    name: heT("app.insights.check.nextWeek", { count: 1 }),
  });
  await expect(nextWeek).toBeVisible();
  await expect(nextWeek).toHaveAttribute(
    "href",
    `/schedule/build?week=${await insightsNextWeek()}`,
  );

  // The week of the lists and the hours.
  await page.goto(`/insights?period=week&at=${INSIGHTS_WEEK.start}`);
  await expect(
    shown(
      page,
      heT.markup("app.insights.range.week", {
        from: "1.11",
        to: "7.11",
        ...plain,
      }),
    ),
  ).toBeVisible();

  // The hero: 15:45 hours, two people on Sunday and one on Monday.
  await expect(
    shown(page, heT.markup("app.insights.hero.hours", { hours: 16, ...plain })),
  ).toBeVisible();
  await expect(
    shown(page, heT("app.insights.hero.hoursCaption", { span: "pastWeek" })),
  ).toBeVisible();
  await expect(
    shown(page, heT("app.insights.hero.people", { count: 2 })),
  ).toBeVisible();

  const sunday = heT("app.insights.dayName", { day: "יום ראשון" });

  // What was asked for: a line counts once, a quantity of nothing not at all.
  const orders = card(page, t.orders.title);
  await expect(
    shown(
      orders,
      heT("app.insights.orders.summary", {
        count: 4,
        busiest: heT("app.insights.orders.busiest", { day: sunday }),
      }),
    ),
  ).toBeVisible();
  const ordersTable = await tableOf(orders, t.orders.tableCaption);
  await expect(
    ordersTable.getByRole("columnheader", { name: bar.name }),
  ).toBeVisible();
  await expect(
    ordersTable.getByRole("columnheader", { name: kitchen.name }),
  ).toBeVisible();
  // The list typed when sending asked for no quantity: not an order.
  await expect(
    ordersTable.getByRole("columnheader", { name: cleaning.name }),
  ).toHaveCount(0);
  // Sunday: two lines of the bar's, one of the kitchen's; Tuesday: one.
  const ordersRow = (day: string) =>
    ordersTable
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: day }) });
  await expect(ordersRow("יום ראשון").getByRole("cell")).toHaveText([
    "2",
    "1",
    "3",
  ]);
  await expect(ordersRow("יום שלישי").getByRole("cell")).toHaveText([
    "1",
    "0",
    "1",
  ]);

  // The items asked for most, by how many times.
  const items = card(page, t.items.title).getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText(bar.lemons);
  await expect(items.nth(0)).toContainText(
    heT("app.insights.items.times", { count: 2 }),
  );
  await expect(items.nth(1)).toContainText(kitchen.onions);
  await expect(items.nth(2)).toContainText(bar.ice);
  // Counted in bags every time (A3b): the amount, in them.
  await expect(items.nth(2)).toContainText(
    heT("app.insights.items.fromAmount", {
      list: isolateName(bar.name),
      requested: 3,
      unit: bar.iceUnit,
    }),
  );
  await expect(items.nth(1)).toContainText(
    heT("app.insights.items.from", { list: kitchen.name }),
  );

  // Lists on time: two of four, one late, one missed, each list's own line.
  const status = card(page, t.lists.title);
  await expect(
    shown(
      status,
      heT.markup("app.insights.lists.share", { share: 50, ...plain }),
    ),
  ).toBeVisible();
  const row = (name: string, onTime: number, ended: number) =>
    expect(
      status.getByRole("listitem").filter({ hasText: name }),
    ).toContainText(heT("app.insights.lists.row", { onTime, ended }));
  await row(bar.name, 1, 2);
  await row(kitchen.name, 0, 1);
  await row(cleaning.name, 1, 1);

  // The hours, day by day.
  const hours = card(page, t.hours.title);
  await expect(
    shown(
      hours,
      heT("app.insights.hours.summary", {
        count: 16,
        busiest: heT("app.insights.hours.busiest", { day: sunday }),
      }),
    ),
  ).toBeVisible();
  const hoursTable = await tableOf(hours, t.hours.tableCaption);
  const hoursRow = (day: string) =>
    hoursTable
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: day }) });
  await expect(hoursRow("יום ראשון").getByRole("cell")).toHaveText([
    "11:45",
    "2",
  ]);
  await expect(hoursRow("יום שני").getByRole("cell")).toHaveText(["4:00", "1"]);
  const weekMinutes = minutesIn(
    await hoursTable.getByRole("row").allInnerTexts(),
  );
  expect(weekMinutes).toBe(15 * 60 + 45);

  // The schedule (A2): three of five places filled, two shifts short, and no
  // day named, as Monday and Tuesday were each one short; the swap asked,
  // declined.
  await expect(
    shown(page, heT("app.insights.hero.filled", { filled: 3, needed: 5 })),
  ).toBeVisible();
  const schedule = card(page, t.schedule.title);
  await expect(
    shown(
      schedule,
      [
        heT("app.insights.schedule.summary", { filled: 3, needed: 5 }),
        heT("app.insights.schedule.short", { count: 2 }),
      ].join(" "),
    ),
  ).toBeVisible();
  const scheduleTable = await tableOf(
    schedule,
    heT("app.insights.schedule.tableCaption", { away: "yes" }),
  );
  const scheduleRow = (day: string) =>
    scheduleTable
      .getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: day }) });
  // Needed, filled, open, shifts short, days away.
  await expect(scheduleRow("יום ראשון").getByRole("cell")).toHaveText([
    "2",
    "2",
    "0",
    "0",
    "0",
  ]);
  await expect(scheduleRow("יום שני").getByRole("cell")).toHaveText([
    "2",
    "1",
    "1",
    "1",
    "0",
  ]);
  await expect(scheduleRow("יום שלישי").getByRole("cell")).toHaveText([
    "1",
    "0",
    "1",
    "1",
    "0",
  ]);
  await expect(
    shown(
      schedule,
      heT("app.insights.schedule.swapsOne", { state: "declined" }),
    ),
  ).toBeVisible();
  await expectCleanPage(page);
  await page.screenshot({
    path: testInfo.outputPath("insights-week.png"),
    fullPage: true,
  });

  // The clock's team screen counts the same hours for the month, which has
  // nothing else: the worker's and the manager's add up to the week's.
  await page.goto(`/clock/team?month=${INSIGHTS_WEEK.month}`);
  // A person's hours: in their row's link on a phone and a tablet, in the
  // table's row beside it on a computer.
  const hoursOf = (id: string) => {
    const link = page.locator(`a[href^="/clock/team/${id}"]`);
    return page
      .getByRole("main")
      .locator("tr")
      .filter({ has: link })
      .or(link)
      .filter({ visible: true })
      .first()
      .locator("[dir=ltr]");
  };
  await expect(hoursOf(WORKER.id)).toHaveText("11:30");
  await expect(hoursOf(MANAGER.id)).toHaveText("4:15");
  const teamMinutes = minutesIn([
    ...(await hoursOf(WORKER.id).allInnerTexts()),
    ...(await hoursOf(MANAGER.id).allInnerTexts()),
  ]);
  expect(teamMinutes).toBe(weekMinutes);

  // The month: the same hours, said of that month.
  await page.goto(`/insights?period=month&at=${INSIGHTS_WEEK.start}`);
  await expect(
    shown(page, heT.markup("app.insights.hero.hours", { hours: 16, ...plain })),
  ).toBeVisible();
  await expect(
    shown(page, heT("app.insights.hero.hoursCaption", { span: "pastMonth" })),
  ).toBeVisible();
  await expectCleanPage(page);
});

// A5b: the business's departments (the retail template's) in the menu
// beside the period. The spec's hours were punched for none of them, so a
// department has none of the 16; the whole business brings them back.
test("the owner reads one department, then the whole business again", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page, OWNER);
  await page.goto(`/insights?period=month&at=${INSIGHTS_WEEK.start}`);
  const hours = shown(
    page,
    heT.markup("app.insights.hero.hours", { hours: 16, ...plain }),
  );
  await expect(hours).toBeVisible();
  const menu = (name: string) =>
    page.getByRole("button", { name: `${t.department.label}: ${name}` });
  await menu(t.department.all).click();
  const first = page.getByRole("menuitemradio").nth(1);
  const name = (await first.textContent())?.trim() ?? "";
  await first.click();
  await expect(page).toHaveURL(/[?&]department=/);
  await expect(page).toHaveURL(/[?&]period=month/);
  await expect(
    shown(page, heT("app.insights.department.subtitle", { shown: "both" })),
  ).toBeVisible();
  await expect(
    shown(page, heT("app.insights.department.hero", { department: name })),
  ).toBeVisible();
  await expect(menu(name)).toBeVisible();
  await expect(hours).not.toBeVisible();
  await expectCleanPage(page);

  await menu(name).click();
  await page.getByRole("menuitemradio", { name: t.department.all }).click();
  await expect(page).not.toHaveURL(/department=/);
  await expect(hours).toBeVisible();
  await expect(menu(t.department.all)).toBeVisible();
});

test("a manager sees analytics by default, and a worker has neither the row nor the page", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const worker = await secondPage(browser, testInfo);
  try {
    await signIn(page, MANAGER);
    await expect(
      todayRow(page).filter({ visible: true }).first(),
    ).toBeVisible();
    await page.goto("/insights");
    await expect(title(page, t.title)).toBeVisible();

    await signIn(worker, WORKER);
    // Today drawn, with its rows and without this one.
    await expect(
      worker.getByRole("heading", { level: 1 }).filter({ visible: true }),
    ).toBeVisible();
    await expect(todayRow(worker)).toHaveCount(0);
    await worker.goto("/insights");
    await expect(title(worker, he.app.notFound.title)).toBeVisible();
  } finally {
    await worker.context().close();
  }
});
