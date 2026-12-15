import type { Page } from "@playwright/test";

declare global {
  interface Window {
    /** The kind of the page's last press, kept for `confirmOnScreen`. */
    __lastPress?: string;
  }
}

/**
 * Answers every critical press's question (`@ui/confirm-dialog`) "yes" as it
 * shows on `page`, so a flow that publishes or takes someone off the team
 * goes on as it did before the question (Orel, 14 December 2026).
 */
export async function confirmOnScreen(page: Page) {
  await page.addInitScript(() => {
    addEventListener(
      "pointerdown",
      (event) => {
        window.__lastPress = event.pointerType;
      },
      { capture: true },
    );
  });
  await page.addLocatorHandler(
    page.locator("[data-confirm-dialog]"),
    async (dialog) => {
      // In the way the question was reached: with the keyboard when it
      // opened from a key (its first focus shows), else with the same kind
      // of press that opened it, a tap or a click, so what comes next (an
      // undo held while the keyboard or a finger is on it) reads the flow
      // as it was.
      const yes = dialog.locator("[data-confirm-yes]");
      const { byKeyboard, press } = await dialog.evaluate((card) => ({
        byKeyboard: Boolean(card.querySelector(":focus-visible")),
        press: window.__lastPress ?? null,
      }));
      if (byKeyboard) await yes.press("Enter");
      else if (press === "touch") await yes.tap();
      else await yes.click();
    },
  );
}
