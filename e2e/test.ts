import { test as base, expect } from "@playwright/test";
import { standInForTurnstile } from "./captcha";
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
 */
export * from "@playwright/test";

/** The script a test's browser runs for the "אני לא רובוט" check. */
export type TurnstileScript = "stand-in" | "cloudflare";

export const test = base.extend<{
  turnstile: TurnstileScript;
  missingWords: undefined;
}>({
  turnstile: ["stand-in", { option: true }],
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
