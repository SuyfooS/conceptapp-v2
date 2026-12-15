import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import { expect, test } from "./test";

// The second press for what is critical (Orel, 14 December 2026), on the
// gallery's twin: asked in a card in the middle of the screen, the focus on
// the way out first, Escape and the way out leaving everything as it was,
// and the focus back on what opened it. Answered here, not by the page's
// own "yes".
test.use({ confirm: "ask" });

const c = he.design.confirm;

test("asks once in the middle of the screen, and leaving it changes nothing", async ({
  page,
}) => {
  await page.goto("/design");
  const open = page
    .locator("[data-gallery-confirm]")
    .getByRole("button", { name: c.danger.open, exact: true });
  await open.scrollIntoViewIfNeeded();
  await open.click();

  const dialog = page.getByRole("alertdialog", { name: c.danger.title });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(c.danger.body);
  // A held Enter or a second tap never confirms: the way out has the focus.
  await expect(dialog.getByRole("button", { name: c.no })).toBeFocused();
  const axe = await new AxeBuilder({ page })
    .include("[data-confirm-dialog]")
    .analyze();
  expect(axe.violations).toEqual([]);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(c.answer.no, { exact: true })).toBeVisible();
  await expect(open).toBeFocused();

  await open.click();
  await dialog.getByRole("button", { name: c.no }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(c.answer.no, { exact: true })).toBeVisible();
});

test("goes on once confirmed", async ({ page }) => {
  await page.goto("/design");
  const open = page
    .locator("[data-gallery-confirm]")
    .getByRole("button", { name: c.accent.open, exact: true });
  await open.scrollIntoViewIfNeeded();
  await open.click();
  const dialog = page.getByRole("alertdialog", { name: c.accent.title });
  await dialog.getByRole("button", { name: c.accent.yes }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(c.answer.yes, { exact: true })).toBeVisible();
});
