import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import {
  assistantMemories,
  assistantUsage,
  closeInsightsBusiness,
  INSIGHTS_PEOPLE,
  openAssistant,
  openInsightsBusiness,
  spendAssistantMonth,
} from "./db";
import { signIn } from "./session";
import { expect, type Page, test } from "./test";

// The AI assistant on the real screens (AI1b), with the stand-in model the
// test server runs (playwright.config.ts): in analytics' business with the
// module switched on, the manager's button opens the panel, a question about
// hours reads the week through the tool and the answer comes back, kept and
// counted; the conversation is there again after a reload, a new chat starts
// empty, a fact is remembered for the business, and the month's cap stops
// questions with its reason. A worker, who holds no `assistant.use`, has no
// button at all. At 390, 820 and 1440.

const t = he.app.assistant;
const MANAGER = INSIGHTS_PEOPLE.manager;
const WORKER = INSIGHTS_PEOPLE.worker;

const button = (page: Page) => page.getByRole("button", { name: t.button });
const panel = (page: Page) => page.getByRole("dialog", { name: t.title });
const field = (page: Page) =>
  panel(page).getByRole("textbox", { name: t.field });

async function expectClean(page: Page) {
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

async function ask(page: Page, text: string) {
  await field(page).fill(text);
  await panel(page).getByRole("button", { name: t.send }).click();
}

test.beforeEach(async () => {
  await openInsightsBusiness();
  await openAssistant();
});

test.afterEach(async () => {
  await closeInsightsBusiness();
});

test("a manager asks about the week's hours, and the conversation is kept and counted", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page, MANAGER);
  await expect(button(page)).toBeVisible();
  await expectClean(page);

  await button(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(
    panel(page).getByRole("heading", { name: t.emptyTitle }),
  ).toBeVisible();
  await expect(panel(page).getByText(t.privacy)).toBeVisible();
  await expect(
    panel(page).getByRole("button", { name: t.suggestions.hours }),
  ).toBeVisible();
  await expectClean(page);

  await ask(page, "hours this week?");
  await expect(panel(page).getByText("hours this week?")).toBeVisible();
  // Seven days read through the tool, under the manager's own session.
  await expect(
    panel(page).getByText("Stand-in: the tool gave 7 rows."),
  ).toBeVisible();
  // Two calls to the model, both counted against the month.
  await expect.poll(async () => (await assistantUsage()).requests).toBe(2);
  expect((await assistantUsage()).cost).toBeGreaterThan(0);
  await expectClean(page);

  // There again after a reload.
  await page.reload();
  await button(page).click();
  await expect(
    panel(page).getByText("Stand-in: the tool gave 7 rows."),
  ).toBeVisible();
  await expect(panel(page).getByText("hours this week?")).toBeVisible();

  // A new chat starts empty; the old one is kept.
  await panel(page).getByRole("button", { name: t.newChat }).click();
  await expect(
    panel(page).getByRole("heading", { name: t.emptyTitle }),
  ).toBeVisible();
  await expect(panel(page).getByText("hours this week?")).toHaveCount(0);

  // A fact, kept for the business.
  await ask(page, "remember: Closed on Saturdays");
  await expect(
    panel(page).getByText("Stand-in: the tool said Kept."),
  ).toBeVisible();
  expect(await assistantMemories()).toEqual(["Closed on Saturdays"]);

  // Closed with Escape, the focus back on the button.
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(button(page)).toBeFocused();
});

test("the month's cap stops questions and says why", async ({ page }) => {
  await spendAssistantMonth(10_000_000);
  await signIn(page, MANAGER);
  await button(page).click();
  // In the field's place (the composer also says it to a screen reader).
  await expect(
    panel(page).locator("span").filter({ hasText: t.budget }),
  ).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await expectClean(page);
});

test("a worker without the assistant has no button", async ({ page }) => {
  await signIn(page, WORKER);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  expect((await page.request.get("/assistant")).status()).toBe(404);
});
