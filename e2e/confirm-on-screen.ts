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
      // In the way the question was reached: with the keyboard when it
      // opened from a key (its first focus shows), else with a press, so
      // what comes next (an undo held while the keyboard is on it) reads
      // the flow as it was. A press is a tap on a touch screen, since a held
      // undo reads which kind of press came last.
      const yes = dialog.locator("[data-confirm-yes]");
      const { byKeyboard, touch } = await dialog.evaluate((card) => ({
        byKeyboard: Boolean(card.querySelector(":focus-visible")),
        touch: navigator.maxTouchPoints > 0,
      }));
      if (byKeyboard) await yes.press("Enter");
      else if (touch) await yes.tap();
      else await yes.click();
    },
  );
}
