import type { Page } from "@playwright/test";

/**
 * Answers every critical press's question (`@ui/confirm-dialog`) "yes" as it
 * shows on `page`, so a flow that publishes or takes someone off the team
 * goes on as it did before the question (Orel, 14 December 2026).
 */
export async function confirmOnScreen(page: Page) {
  await page.addLocatorHandler(
    page.locator("[data-confirm-dialog]"),
    async (dialog) => {
      // With the keyboard: a flow pressed with it stays a keyboard one, so
      // what comes next (an undo held while it is reached) reads it so.
      await dialog.locator("[data-confirm-yes]").press("Enter");
    },
  );
}
