import type { BrowserContext, TestInfo } from "@playwright/test";

/*
 * A word missing in the browser fails the test that heard it (fix F8). Each
 * screen sends the browser only the words its own parts read, so a part that
 * asks for one its screen doesn't carry draws its key path ("app.team.title")
 * in its place. next-intl doesn't throw for it: it logs a console error with
 * use-intl's code, `MISSING_MESSAGE` (or `INSUFFICIENT_PATH`, a namespace
 * asked for as a word), in the build and in development alike. Every page of
 * a test's own context is heard (e2e/test.ts), and so is every context a spec
 * opens a page in itself (`secondPage` and the specs', held to it by
 * tooling/turnstile-stand-in.test.ts).
 */

const MISSING = /\b(MISSING_MESSAGE|INSUFFICIENT_PATH)\b/;

const heard = new WeakMap<TestInfo, string[]>();

/** Listens to every page of `context` for a word missing, kept for the test. */
export function hearWords(context: BrowserContext, testInfo: TestInfo): void {
  context.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (!MISSING.test(text)) return;
    const line = text.split("\n")[0] ?? text;
    const list = heard.get(testInfo) ?? [];
    list.push(`${message.location().url}: ${line}`);
    heard.set(testInfo, list);
  });
}

/** What the test's pages said was missing, in the order heard. */
export function wordsHeard(testInfo: TestInfo): readonly string[] {
  return heard.get(testInfo) ?? [];
}
