import { test as base, expect } from "@playwright/test";
import { standInForTurnstile } from "./captcha";
import { confirmOnScreen } from "./confirm-on-screen";
import { hearWords, wordsHeard } from "./missing-words";

/*
 * Playwright as every spec takes it (Biome has the specs import from here,
 * never from @playwright/test): the same exports, and a `test` whose browser
 * is served the e2e's stand-in for Cloudflare's Turnstile script
 * (e2e/turnstile-stand-in.js, through `standInForTurnstile`). So no spec
 * waits on Cloudflare's network, and a page that draws the "אני לא רובוט"
 * box goes quiet (`networkidle`) as any other. The tests of Cloudflare's own
 * widget load the real script with `test.use({ turnstile: "cloudflare" })`.
 * A context a spec opens a page in itself takes the stand-in with
 * `standInForTurnstile` (`secondPage` does).
 *
 * Every test also fails on a word missing in the browser (fix F8,
 * e2e/missing-words.ts): its own context is heard here, a context a spec
 * opens a page in itself with `hearWords`, and what was heard is checked
 * once the test is over, its contexts closed.
 *
 * A critical press asks once in a card on screen (`@ui/confirm-dialog`,
 * Orel, 14 December 2026). Every test's page answers it "yes" as it shows
 * (`confirmOnScreen`), so a flow that publishes or takes someone off the
 * team goes on as it did; a test of the question itself takes
 * `test.use({ confirm: "ask" })` and answers it. A page a spec opens itself
 * takes `confirmOnScreen` too.
 */
export * from "@playwright/test";
export { confirmOnScreen } from "./confirm-on-screen";

/** The script a test's browser runs for the "אני לא רובוט" check. */
export type TurnstileScript = "stand-in" | "cloudflare";

export const test = base.extend<{
  turnstile: TurnstileScript;
  missingWords: undefined;
  confirm: "yes" | "ask";
}>({
  turnstile: ["stand-in", { option: true }],
  confirm: ["yes", { option: true }],
  page: async ({ page, confirm }, use) => {
    if (confirm === "yes") await confirmOnScreen(page);
    await use(page);
  },
  context: async ({ context, turnstile }, use, testInfo) => {
    if (turnstile === "stand-in") await standInForTurnstile(context);
    hearWords(context, testInfo);
    await use(context);
  },
  // Biome refuses an empty pattern, and Playwright reads a fixture's needs
  // from it: one built-in fixture, not used.
  missingWords: [
    async ({ browserName: _ }, use, testInfo) => {
      await use(undefined);
      expect(wordsHeard(testInfo), "words missing in the browser").toEqual([]);
    },
    { auto: true },
  ],
});
