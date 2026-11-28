import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import { CONSOLE_JOBS } from "../packages/domain/console-health";
import { forgetConsoleErrors, noteConsoleError } from "./db";
import { signIn } from "./session";
import { heT } from "./t";
import { expect, type Page, test } from "./test";

// Seeded in supabase/seed.sql: two people on the ConceptApp team (in no
// business) and the demo restaurant's shift manager. Numbers no other spec
// signs in with, so the auth server's resend wait never trips.
const ADMIN = { local: "050-000-0005", e164: "+972500000005" };
const ONBOARDER = { local: "050-000-0006", e164: "+972500000006" };
const MANAGER = { local: "050-000-0002", e164: "+972500000002" };

const a = he.admin;

/**
 * The business list shows the demo restaurant in the shape for this width:
 * once, beside the storage card, which names each business with its space.
 */
async function expectDemoRestaurant(page: Page) {
  await expect(
    page.getByRole("heading", { level: 1, name: a.businesses.title }),
  ).toBeVisible();
  // The innermost section holding its title: the card itself.
  const storage = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: a.storage.title, exact: true }),
    })
    .last();
  await expect(storage).toBeVisible();
  const named = (where: Page | typeof storage) =>
    where.getByText("מסעדת הדגמה", { exact: true }).filter({ visible: true });
  const inStorage = await named(storage).count();
  await expect(named(page)).toHaveCount(1 + inStorage);
  await expect(
    page.getByText(a.businesses.templates.restaurant).filter({ visible: true }),
  ).not.toHaveCount(0);
}

/**
 * The storage card gives the demo restaurant's documents beside its chat
 * files (bigger teams): a line under its name on a phone and a tablet, a
 * cell of its row on a desktop, beside 50 MB, the seed's space for them.
 */
async function expectRestaurantDocuments(page: Page, desktop: boolean) {
  const storage = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: a.storage.title, exact: true }),
    })
    .last();
  if (desktop) {
    await expect(
      storage.getByRole("columnheader", { name: a.storage.documentsColumn }),
    ).toBeVisible();
    await expect(
      storage
        .getByRole("row", { name: /מסעדת הדגמה/ })
        .getByRole("cell")
        .filter({ hasText: /מתוך 50 מגה/ })
        .filter({ visible: true }),
    ).toHaveCount(1);
  } else {
    await expect(
      storage
        .locator("div")
        .filter({ hasText: "מסעדת הדגמה" })
        .filter({ hasText: /מסמכים: .* מתוך 50 מגה/ })
        .filter({ visible: true })
        .last(),
    ).toBeVisible();
  }
}

/** The card for errors and the database's jobs (closing the pilot, PR 14). */
function healthCard(page: Page) {
  // The innermost section holding its title: the card itself.
  return page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: a.health.title, exact: true }),
    })
    .last();
}

/**
 * A platform admin's card: the place this test wrote three errors at, the
 * newest, with its three in the day and the week (a row of the list on a
 * phone and a tablet, of the table on a desktop); the server's day's
 * errors said first; and every job the migrations make, off here as the seed switches
 * them, said first too, in the warning colour.
 */
async function expectHealthCard(page: Page, desktop: boolean, address: string) {
  const h = a.health;
  const card = healthCard(page);
  await expect(card).toBeVisible();
  for (const title of [h.errors.title, h.jobs.title, h.calls.title]) {
    await expect(
      card.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  }
  if (desktop) {
    const row = card
      .getByRole("row")
      .filter({ hasText: address })
      .filter({ visible: true });
    await expect(row).toHaveCount(1);
    await expect(row.getByRole("rowheader")).toHaveText(address);
    await expect(row.getByRole("cell").nth(0)).toHaveText(
      h.errors.kinds.render,
    );
    await expect(row.getByRole("cell").nth(1)).toHaveText("3");
    await expect(row.getByRole("cell").nth(2)).toHaveText("3");
  } else {
    await expect(
      card
        .locator("div")
        .filter({ hasText: address })
        .filter({ hasText: h.errors.kinds.render })
        .filter({
          hasText: heT.markup("admin.health.errors.counts", {
            day: 3,
            week: 3,
            ltr: (chunks: string) => chunks,
          }),
        })
        .filter({ visible: true })
        .last(),
    ).toBeVisible();
  }
  // The server's day, in an alert of its own: errors from the browser that
  // another spec left in the log (PR 13's e2e/errors.spec.ts) have theirs.
  const alerts = card.getByRole("listitem");
  await expect(
    alerts.filter({ hasText: /בשרת ב-24 השעות האחרונות/ }),
  ).toHaveCount(1);
  await expect(
    alerts.filter({
      hasText: heT("admin.health.alerts.jobsOff", {
        count: CONSOLE_JOBS.length,
      }),
    }),
  ).toHaveCount(1);
  for (const job of CONSOLE_JOBS) {
    await expect(
      card.getByText(h.jobs.names[job], { exact: true }).filter({
        visible: true,
      }),
      job,
    ).toHaveCount(1);
  }
  await expect(
    card
      .getByText(h.jobs.states.off, { exact: true })
      .filter({ visible: true }),
  ).toHaveCount(CONSOLE_JOBS.length);
  // Counts and times: never a message (this one's is "e2e").
  await expect(card.getByText("e2e", { exact: true })).toHaveCount(0);
}

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/enter$/);
});

test("a platform admin lands in the console and sees every business", async ({
  page,
}, testInfo) => {
  // A place of this width's own, so the three widths never count each
  // other's errors when they run together.
  const route = `/(app)/e2e-health-${testInfo.project.name}/page`;
  await forgetConsoleErrors(route);
  await noteConsoleError(route, 3);
  try {
    // Home sends the team to the console: they are in no business.
    await signIn(page, ADMIN, /\/admin$/);
    await expectDemoRestaurant(page);
    const desktop = testInfo.project.name === "desktop";
    await expectRestaurantDocuments(page, desktop);
    await expectHealthCard(
      page,
      desktop,
      `/e2e-health-${testInfo.project.name}`,
    );
  } finally {
    await forgetConsoleErrors(route);
  }
  await expect(
    page
      .getByRole("navigation", { name: he.ui.appShell.mainNav })
      .filter({ visible: true })
      .getByRole("link", { name: a.nav.businesses }),
  ).toHaveAttribute("aria-current", "page");

  await page.screenshot({
    path: testInfo.outputPath("admin-businesses.png"),
    fullPage: true,
  });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // The console has its own way out, and it closes the session.
  await page.getByRole("button", { name: a.account.signOut }).click();
  await expect(page).toHaveURL(/\/enter$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/enter$/);
});

test("an onboarder sees the business list too", async ({ page }) => {
  await signIn(page, ONBOARDER, /\/admin$/);
  await expectDemoRestaurant(page);
  // The errors and the jobs are a platform admin's (public.admin_health
  // refuses an onboarder too).
  await expect(
    page.getByRole("heading", { name: a.health.title, exact: true }),
  ).toHaveCount(0);
});

test("a business manager has no access to the console", async ({ page }) => {
  await signIn(page, MANAGER);
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { level: 1, name: a.noAccess.title }),
  ).toBeVisible();
  await expect(page.getByText("מסעדת הדגמה")).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  await page.getByRole("link", { name: a.noAccess.home }).click();
  await expect(page).toHaveURL(/\/home$/);
});
