import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import {
  STATEMENT_PATH,
  STATEMENT_REVIEWED,
} from "../packages/domain/accessibility-statement";
import { heT } from "./t";
import { expect, type Page, test } from "./test";

// The accessibility statement at /accessibility (closing the pilot, PR 24),
// the first public page: the same for someone signed out and someone signed
// in, who reaches it from the profile's row, and the proxy sends neither
// anywhere else. One main heading, the day it was last reviewed, what was
// checked and what isn't done yet, and how to reach ConceptApp's team. Its
// WhatsApp comes only where the deployment names its number
// (`SUPPORT_WHATSAPP`), which CI's e2e doesn't: these tests read the same
// setting the server does and expect either (the page's unit test draws
// both). Checked with axe at 390, 820 and 1440, in light and dark, and at
// 320 wide on the phone.

const s = he.accessibility;
const door = he.auth.enter;

/**
 * ConceptApp's WhatsApp on the server under test, as `parseSupportWhatsapp`
 * (packages/db/env.ts) reads it: E.164 or none. The tests and the server run
 * with the same settings (CI writes them for the whole job).
 */
const SUPPORT = (() => {
  const raw = (process.env.SUPPORT_WHATSAPP ?? "").trim();
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : null;
})();

const main = (page: Page) => page.getByRole("main");

/** "לאפליקציה": above the title, and after the last part. */
const wayBack = (page: Page) =>
  main(page).getByRole("link", { name: s.back, exact: true });

/**
 * The way back on top, in sight as the page opens, before any scrolling:
 * the app from the home screen has no back button, and the statement is long.
 */
async function expectWayBackOnTop(page: Page) {
  await expect(wayBack(page)).toHaveCount(2);
  await expect(wayBack(page).first()).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

/** The review's day, as the page writes it in Hebrew. */
const REVIEWED_ON = new Intl.DateTimeFormat("he", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date(`${STATEMENT_REVIEWED}T12:00:00Z`));

async function expectCleanPage(page: Page) {
  // Metadata streams in after the body (see new-business.spec.ts).
  await expect(page).toHaveTitle(`${s.metaTitle} · ConceptApp`);
  // Safari on iPhone leaves the support number as text (page.tsx).
  await expect(page.locator('meta[name="format-detection"]')).toHaveAttribute(
    "content",
    "telephone=no",
  );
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

/** The statement as anyone reads it, signed in or not. */
async function expectStatement(page: Page) {
  await expect(page).toHaveURL(new RegExp(`${STATEMENT_PATH}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(
    page.getByRole("heading", { level: 1, name: s.title }),
  ).toBeVisible();
  // ConceptApp speaks here: its logo, named.
  await expect(
    main(page).getByRole("img", { name: he.auth.brand }),
  ).toBeVisible();
  await expect(main(page)).toContainText(
    heT("accessibility.reviewed", { date: REVIEWED_ON }),
  );
  for (const part of [s.checked, s.notYet, s.contact]) {
    await expect(page.getByRole("region", { name: part.title })).toBeVisible();
  }
  await expect(
    page.getByRole("region", { name: s.checked.title }),
  ).toContainText(s.checked.screens);
  const notYet = page.getByRole("region", { name: s.notYet.title });
  await expect(notYet).toContainText(s.notYet.screenReader);
  await expect(notYet).toContainText(s.notYet.swipe);
  await expect(notYet).toContainText(s.notYet.months);

  const contact = page.getByRole("region", { name: s.contact.title });
  await expect(contact).toContainText(s.contact.inApp);
  const whatsapp = contact.getByRole("link", { name: s.contact.write });
  if (SUPPORT) {
    await expect(whatsapp).toHaveAttribute(
      "href",
      new RegExp(`^https://wa\\.me/${SUPPORT.slice(1)}\\?text=`),
    );
    await expect(contact).not.toContainText(s.contact.noNumber);
  } else {
    await expect(whatsapp).toHaveCount(0);
    await expect(page.locator('a[href*="wa.me"]')).toHaveCount(0);
    await expect(contact).toContainText(s.contact.noNumber);
  }
  await expectCleanPage(page);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });

    test("the statement opens signed out, and leads on to the door", async ({
      page,
    }) => {
      const answer = await page.goto(STATEMENT_PATH);
      expect(answer?.status()).toBe(200);
      await expectWayBackOnTop(page);
      await expectStatement(page);

      // Back to the app from the top: signed out, that is the door.
      await wayBack(page).first().click();
      await expect(page).toHaveURL(/\/(enter|sign-in)$/);
    });
  });
}

test("the statement reads at 320 wide, nothing past the screen's sides", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "once, on the phone");
  // About what Android draws with its largest display size and font.
  await page.setViewportSize({ width: 320, height: 652 });
  await page.goto(STATEMENT_PATH);
  await expectWayBackOnTop(page);
  await expectStatement(page);
  const outside = await main(page)
    .locator("h1, h2, p, li, a")
    .evaluateAll((all) =>
      all.flatMap((element) => {
        const box = element.getBoundingClientRect();
        const width = document.documentElement.clientWidth;
        return box.width > 0 && (box.left < -1 || box.right > width + 1)
          ? [`<${element.tagName.toLowerCase()}> ${element.textContent}`]
          : [];
      }),
    );
  expect(outside).toEqual([]);
});

test("someone signed in opens it from the profile, and stays on it", async ({
  page,
}) => {
  // In through the demo door, as the demo restaurant's worker.
  await page.goto("/enter");
  await page
    .getByRole("region", { name: door.businesses.restaurant.name })
    .getByRole("button", { name: new RegExp(door.people.worker.name) })
    .click();
  await expect(page).toHaveURL(/\/home$/);

  await page.goto("/me");
  const row = main(page).getByRole("link", {
    name: new RegExp(`^${he.app.me.accessibility.row}`),
  });
  await expect(row).toBeVisible();
  await expect(row).toContainText(he.app.me.accessibility.hint);
  await expect(row).toHaveAttribute("href", STATEMENT_PATH);
  await row.click();
  await expectStatement(page);

  // Opened afresh, signed in: the proxy leaves it where it is.
  await page.reload();
  await expectStatement(page);

  // Back to the app from the end of the page: Today.
  await wayBack(page).last().click();
  await expect(page).toHaveURL(/\/home$/);
});
