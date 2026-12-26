import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import {
  CALENDAR_PEOPLE,
  closeCalendarBusiness,
  openCalendarBusiness,
  runCalendarReminders,
} from "./db";
import { secondPage, signIn } from "./session";
import { heT, UNDO_NAMED } from "./t";
import { expect, type Page, test } from "./test";

// The events calendar on the real screens: an owner adds an event for the
// team, changes it, deletes it and brings it back; its reminder reaches a
// worker's inbox and leads to it; and what a worker keeps for themselves
// nobody else sees. A business of its own (e2e/db.ts), in March 2027, which
// is far enough from today that no real minute job reminds of it.

const t = he.app.calendar;
const { owner, worker } = CALENDAR_PEOPLE;
const DAY = "2027-03-16";

const title = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });

async function expectCleanPage(page: Page) {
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

test.beforeEach(openCalendarBusiness);
test.afterEach(closeCalendarBusiness);

test("an owner's event for the team is added, reminded, changed, deleted and brought back", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page, owner);
  // Today's row leads to the calendar.
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(`^${he.modules.calendar.name}`) })
    .click();
  await expect(title(page, t.title)).toBeVisible();
  await expectCleanPage(page);

  // A day chosen in the month is the new event's day.
  await page.goto("/calendar?month=2027-03");
  await page.getByRole("button", { name: /16 במרץ/ }).click();
  await expect(page.getByText(t.day.empty)).toBeVisible();
  await page.getByRole("link", { name: t.day.add }).click();
  await expect(title(page, t.form.newTitle)).toBeVisible();
  await expect(page.getByLabel(t.form.date, { exact: true })).toHaveValue(DAY);
  // Without a name it says so at the field, which takes the focus.
  await page.getByRole("button", { name: t.form.add }).click();
  await expect(page.getByText(t.failure.title)).toBeVisible();
  await expect(page.getByLabel(t.form.name)).toBeFocused();
  await expectCleanPage(page);
  await page.getByLabel(t.form.name).fill("ספירת מלאי");
  await page.getByLabel(t.form.place).fill("המחסן");
  await page.getByRole("switch", { name: t.form.tell }).click();
  await page.getByRole("button", { name: t.form.add }).click();
  await expect(title(page, "ספירת מלאי")).toBeVisible();
  await expect(page.getByText("המחסן")).toBeVisible();
  await expectCleanPage(page);

  // An hour before 10:00 in Israel the worker is told, once.
  expect(await runCalendarReminders("2027-03-16T06:59:00Z")).toBe(0);
  expect(await runCalendarReminders("2027-03-16T07:00:00Z")).toBe(2);
  expect(await runCalendarReminders("2027-03-16T07:01:00Z")).toBe(0);
  const other = await secondPage(browser, testInfo);
  await signIn(other, worker);
  await other.goto("/notifications");
  // Told that it was added, too, as the owner asked.
  await expect(
    other
      .getByText(
        heT("app.notifications.kinds.calendar.added.title", {
          title: "ספירת מלאי",
        }),
      )
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await other
    .getByRole("button", {
      name: new RegExp(
        heT("app.notifications.kinds.calendar.reminder.title", {
          title: "ספירת מלאי",
        }),
      ),
    })
    .filter({ visible: true })
    .first()
    .click();
  await expect(title(other, "ספירת מלאי")).toBeVisible();
  // A worker reads it and changes nothing.
  await expect(other.getByRole("link", { name: t.event.edit })).toHaveCount(0);
  await expect(other.getByRole("button", { name: t.event.remove })).toHaveCount(
    0,
  );
  await other.context().close();

  // Changed to repeat every week, it is on the next one too.
  await page.getByRole("link", { name: t.event.edit }).click();
  await page.getByRole("button", { name: new RegExp(t.form.repeats) }).click();
  await page.getByRole("menuitemradio", { name: t.repeats.weekly }).click();
  await page.getByRole("button", { name: t.form.save }).click();
  // Saved: the event's screen is back (the form says the same words).
  await expect(title(page, "ספירת מלאי")).toBeVisible();
  await expect(
    page.getByText(t.repeats.weekly).filter({ visible: true }),
  ).toBeVisible();
  await page.goto("/calendar?day=2027-03-23");
  await page.getByRole("link", { name: /^ספירת מלאי/ }).click();
  await expect(title(page, "ספירת מלאי")).toBeVisible();
  // The month it was opened from is kept, hidden, with the same words.
  await expect(
    page.getByText(/23 במרץ/).filter({ visible: true }),
  ).toBeVisible();

  // Edited from that time, the way back is that time.
  await page.getByRole("link", { name: t.event.edit }).click();
  await expect(title(page, t.form.editTitle)).toBeVisible();
  await page.getByRole("button", { name: t.form.save }).click();
  await expect(page).toHaveURL(/on=2027-03-23/);

  // Deleted with one press, and back with another.
  await page.getByRole("button", { name: t.event.removeAll }).click();
  const undo = page.getByRole("button", { name: UNDO_NAMED });
  await expect(undo).toBeFocused();
  await expectCleanPage(page);
  await undo.click();
  await expect(
    page.getByRole("button", { name: t.event.removeAll }),
  ).toBeVisible();
});

test("each new event starts afresh, on the day chosen for it", async ({
  page,
}) => {
  await signIn(page, owner);
  await page.goto("/calendar?month=2027-03");
  const choose = (day: RegExp) => page.getByRole("button", { name: day });
  const date = page
    .getByLabel(t.form.date, { exact: true })
    .filter({ visible: true });
  const name = page.getByLabel(t.form.name).filter({ visible: true });

  await choose(/16 במרץ/).click();
  await page.getByRole("link", { name: t.add, exact: true }).click();
  await expect(date).toHaveValue(DAY);
  await name.fill("הראשון");
  await page
    .getByRole("switch", { name: t.reminders["1440"], exact: true })
    .click();
  // Nobody chosen: it says so above the people, and the first takes the focus.
  await page.getByText(t.audience.people, { exact: true }).click();
  await page.getByRole("button", { name: t.form.add }).click();
  await expect(page.getByText(t.failure.people)).toBeInViewport();
  await expect(
    page
      .getByRole("switch", { name: worker.name })
      .or(page.getByRole("switch", { name: owner.name }))
      .and(page.locator(":focus")),
  ).toHaveCount(1);
  await page.getByText(t.audience.team, { exact: true }).click();
  await page.getByRole("button", { name: t.form.add }).click();
  await expect(title(page, "הראשון")).toBeVisible();

  // Back on the calendar, another on the same day: nothing of the first's.
  await page
    .getByRole("link", { name: t.title })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("link", { name: t.add, exact: true }).click();
  await expect(date).toHaveValue(DAY);
  await expect(name).toHaveValue("");
  // And on another day, that day.
  await page.goBack();
  await choose(/18 במרץ/).click();
  await page.getByRole("link", { name: t.add, exact: true }).click();
  await expect(date).toHaveValue("2027-03-18");
});

test("a worker's own event is theirs alone", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  await signIn(page, worker);
  await page.goto(`/calendar/new?day=${DAY}`);
  await expect(page.getByText(t.form.onlyMe)).toBeVisible();
  // Nobody is asked who sees it.
  await expect(page.getByText(t.audience.team, { exact: true })).toHaveCount(0);
  await page.getByLabel(t.form.name).fill("תור לרופא");
  await page.getByRole("switch", { name: t.form.allDay }).click();
  await page.getByRole("button", { name: t.form.add }).click();
  await expect(title(page, "תור לרופא")).toBeVisible();
  const address = page.url();

  const other = await secondPage(browser, testInfo);
  await signIn(other, owner);
  await other.goto(`/calendar?day=${DAY}`);
  await expect(other.getByText(t.day.empty)).toBeVisible();
  await other.goto(address);
  await expect(title(other, "תור לרופא")).toHaveCount(0);
  await other.context().close();
});
