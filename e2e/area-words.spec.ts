import he from "../messages/he.json" with { type: "json" };
import { expect, type Page, test } from "./test";

/*
 * Each screen gets only the messages it uses (fix F8): the frame sends its
 * few words, and each area's layout its own, which a soft navigation brings
 * with the area. Through the app's own links, from home, across the areas
 * and back with the browser's back button, never loading a page anew: each
 * screen is shown, no text on it reads as a key, and the net (e2e/test.ts)
 * hears no word missing. A screen with no link on the way is reached as a
 * link would reach it, through Next's own router.
 */

const e = he.auth.enter;
type DoorPerson = "owner" | "worker";

/** A text that reads as a key of the messages: what next-intl draws for a word it lacks. */
const KEY_PATH =
  /\b(app|admin|modules|ui|auth|station|errors|days|banks)\.[A-Za-z]+(\.[A-Za-z]+)+/;

/** In through the door, as one of the demo restaurant's people. */
async function enterAs(page: Page, key: DoorPerson) {
  await page.goto("/enter");
  await page
    .getByRole("region", { name: e.businesses.restaurant.name })
    .getByRole("button", { name: new RegExp(e.people[key].name) })
    .click();
  await expect(page).toHaveURL(/\/home$/);
  // Gone on a page loaded anew: every move below is a soft one.
  await page.evaluate(() => {
    (window as unknown as { areaWalk: boolean }).areaWalk = true;
  });
}

/** What every loading screen says, in a status, until its screen is drawn. */
const LOADING = new RegExp(`^\\s*${he.app.loading}\\s*$`);

/**
 * The screen itself is drawn, in words, and still the same page load: not
 * its loading screen (every loading.tsx says `app.loading` in a status,
 * and passes for a screen otherwise), nor the app's not-found screen.
 */
async function shown(page: Page, path: string) {
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(
    page.getByRole("status").filter({ hasText: LOADING }),
    `${path} still loading`,
  ).toHaveCount(0, { timeout: 20_000 });
  const main = page.getByRole("main").filter({ visible: true }).first();
  await expect(main.getByRole("heading", { level: 1 }).first()).toBeAttached();
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.notFound.title }),
    `${path} is not found`,
  ).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await expect(main).toBeVisible();
  await expect(main).not.toHaveText(/^\s*$/);
  const text = (await main.allInnerTexts()).join("\n");
  expect(KEY_PATH.exec(text)?.[0], `a key drawn on ${path}`).toBeUndefined();
  expect(
    await page.evaluate(
      () => (window as unknown as { areaWalk?: boolean }).areaWalk === true,
    ),
    `${path} was reached without loading the page anew`,
  ).toBe(true);
}

/** Through a link on the screen to `path`, or as one would go, by the router. */
async function go(page: Page, path: string) {
  const link = page.locator(`a[href="${path}"]`).filter({ visible: true });
  if ((await link.count()) > 0) {
    await link.first().click();
  } else {
    await page.evaluate((href) => {
      (
        window as unknown as { next: { router: { push(href: string): void } } }
      ).next.router.push(href);
    }, path);
  }
  await shown(page, path);
}

/** The first link on the screen whose path matches, and through it. */
async function goToFirst(page: Page, pattern: RegExp) {
  const links = page
    .getByRole("main")
    .locator("a[href]")
    .filter({ visible: true });
  let href: string | undefined;
  await expect
    .poll(
      async () => {
        const hrefs = await links.evaluateAll((all) =>
          all.map((a) => a.getAttribute("href") ?? ""),
        );
        href = hrefs.find((h) => pattern.test(h));
        return href;
      },
      { message: `a link matching ${pattern}`, timeout: 15_000 },
    )
    .toBeDefined();
  await go(page, href as string);
  return href as string;
}

/** The app's tabs, in the navigation this width shows. */
async function tabs(page: Page): Promise<string[]> {
  const hrefs = await page
    .getByRole("navigation", { name: he.ui.appShell.mainNav })
    .filter({ visible: true })
    .first()
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return hrefs.filter((h) => h.startsWith("/") && h !== "/home");
}

/** Back through the browser's history, each screen shown again in its words. */
async function back(page: Page, visited: string[]) {
  for (const path of visited.slice(0, -1).reverse().slice(0, 4)) {
    await page.goBack();
    await shown(page, path);
  }
}

test("every area speaks its own words, across soft navigations: the owner", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await enterAs(page, "owner");
  await shown(page, "/home");
  const visited = ["/home"];
  const tabList = await tabs(page);
  expect(tabList.length).toBeGreaterThanOrEqual(3);
  for (const tab of tabList) {
    await go(page, tab);
    visited.push(tab);
  }
  for (const path of ["/schedule", "/schedule/build", "/clock", "/team"]) {
    await go(page, path);
    visited.push(path);
  }
  visited.push(await goToFirst(page, /^\/team\/[0-9a-f-]{36}$/));
  await go(page, "/chat");
  visited.push("/chat");
  visited.push(
    await goToFirst(page, /^\/chat\/(?!documents|announcements|with)[^/?#]+$/),
  );
  for (const path of ["/chat/documents", "/lists", "/me", "/notifications"]) {
    await go(page, path);
    visited.push(path);
  }
  await go(page, "/manage");
  visited.push("/manage");
  visited.push(await goToFirst(page, /^\/manage\/[a-z_-]+$/));
  await back(page, visited);
});

test("every area speaks its own words, across soft navigations: a worker", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await enterAs(page, "worker");
  await shown(page, "/home");
  const visited = ["/home"];
  const tabList = await tabs(page);
  expect(tabList.length).toBeGreaterThanOrEqual(2);
  for (const tab of tabList) {
    await go(page, tab);
    visited.push(tab);
  }
  for (const path of [
    "/schedule",
    "/clock",
    "/chat",
    "/chat/documents",
    "/lists",
    "/me",
    "/notifications",
  ]) {
    await go(page, path);
    visited.push(path);
  }
  await back(page, visited);
});
