import {
  demoRegisterDays,
  demoRegisterPayments,
  forgetDemoRegisterDay,
  giveDemoRegister,
  resetDemoRegister,
  setDemoModuleSettings,
} from "./db";
import {
  enterAs,
  expectCleanPage,
  literal,
  loadRestaurantWords,
  main,
  NOA,
  rt,
  SHIRAN,
} from "./orders-parts";
import { setDemoModule } from "./sms";
import { expect, type Page, test } from "./test";

// The register on its real storage (R2), at the demo restaurant, where a test
// switches it on and puts it back off: who gets it, a phone told to use a
// tablet, a bill paid in two ways with an answer lost on the way and written
// once, an order kept for later and paid, a refund, and the day closed and
// opened again. The restaurant reads its template's words ("ישיבה במקום").

type Words = Parameters<typeof rt>[0];
const w = (key: string) => rt(`app.register.${key}` as Words);

const press = (page: Page, name: string | RegExp, exact = false) =>
  page.getByRole("button", { name, exact }).filter({ visible: true }).first();
const starts = (words: string) => new RegExp(`^${literal(words)}`);
const sheet = (page: Page) => page.getByRole("dialog");
const row = (page: Page, text: string) =>
  page
    .getByRole("row", { name: new RegExp(literal(text)) })
    .getByRole("button")
    .first();
const addItem = (page: Page, name: string) =>
  page
    .getByRole("region", { name: w("sale.items") })
    .getByRole("button", { name: new RegExp(literal(name)) })
    .first()
    .click();

test.beforeAll(loadRestaurantWords);
test.beforeEach(async () => {
  await resetDemoRegister();
  await setDemoModule("register", true);
});
test.afterEach(resetDemoRegister);

async function openRegister(page: Page) {
  await page.goto("/register");
  await expect(press(page, w("kinds.here"), true)).toBeVisible();
}

test("the register is for whoever was given it", async ({ page }, info) => {
  await enterAs(page, "worker");
  await page.goto("/register");
  await expect(press(page, w("kinds.here"), true)).toHaveCount(0);
  await giveDemoRegister(NOA);
  await page.goto("/register");
  if (info.project.name === "phone") {
    await expect(
      page.getByText(w("small.title")).filter({ visible: true }),
    ).toBeVisible();
    await expectCleanPage(page);
    return;
  }
  await expect(press(page, w("kinds.here"), true)).toBeVisible();
  // Whoever sells without running it closes no day.
  await expect(press(page, w("reports.title"), true)).toHaveCount(0);
  await expectCleanPage(page);
});

test("a bill is paid in two ways, and an answer lost is written once", async ({
  page,
}, info) => {
  test.skip(info.project.name === "phone", "the register is for a wide screen");
  await enterAs(page, "manager");
  await main(page)
    .getByRole("link", {
      name: new RegExp(literal(rt("modules.register.name"))),
    })
    .first()
    .click();
  await press(page, w("kinds.pickup"), true).click();
  await addItem(page, "לימונדה");
  await addItem(page, "לימונדה");
  await press(page, w("bill.pay")).click();
  await sheet(page).getByLabel(w("name.label")).fill("דנה");
  await page.keyboard.press("Enter");
  await press(page, starts(w("split.shares.2"))).click();
  await press(page, starts(w("tiles.card"))).click();
  // The server writes the payment and its answer never comes back.
  await page.route(
    "**/register-write",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await press(page, w("terminal.approved")).click();
  await expect(page.getByText(w("failures.offline"))).toBeVisible();
  await press(page, w("terminal.approved")).click();
  await expect(page.getByText(w("pay.left")).first()).toBeVisible();
  await expectCleanPage(page);
  await press(page, starts(w("tiles.cash"))).click();
  await press(page, /200/).click();
  await press(page, /^קיבלתי,/).click();
  await expect(page.getByText(/184\.00/).first()).toBeVisible();
  await press(page, w("pay.finish")).click();
  expect(await demoRegisterPayments()).toEqual([
    { method: "card", kind: "payment", agorot: 1600 },
    { method: "cash", kind: "payment", agorot: 1600 },
  ]);
});

test("a part whose answer was lost isn't taken again another way", async ({
  page,
}, info) => {
  test.skip(info.project.name === "phone", "the register is for a wide screen");
  await enterAs(page, "manager");
  await openRegister(page);
  await press(page, w("kinds.pickup"), true).click();
  await addItem(page, "לימונדה");
  await press(page, w("bill.pay")).click();
  await sheet(page).getByLabel(w("name.label")).fill("רות");
  await page.keyboard.press("Enter");
  await press(page, starts(w("split.shares.2"))).click();
  await press(page, starts(w("tiles.cash"))).click();
  await page.route(
    "**/register-write",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await press(page, w("cash.exact")).click();
  await expect(page.getByText(w("failures.offline"))).toBeVisible();
  await press(page, w("pay.backToWays")).click();
  await press(page, starts(w("tiles.card"))).click();
  // Before the card is charged: the cash is there already.
  await expect(page.getByText(w("failures.changed"))).toBeVisible();
  expect(await demoRegisterPayments()).toEqual([
    { method: "cash", kind: "payment", agorot: 800 },
  ]);
});

test("an order kept for later is paid, refunded, and the day closed and opened", async ({
  page,
}, info) => {
  test.skip(info.project.name === "phone", "the register is for a wide screen");
  await setDemoModuleSettings("register", { openingCash: 300 });
  await enterAs(page, "manager");
  await openRegister(page);
  await press(page, w("kinds.here"), true).click();
  // An item with choices, which no department has to prepare here.
  await addItem(page, "סלט ירוק");
  await sheet(page)
    .getByRole("button", { name: /^הוספה/ })
    .click();
  await press(page, w("bill.later")).click();
  await sheet(page).getByLabel(w("name.label")).fill("יעל");
  await sheet(page)
    .getByRole("button", { name: w("name.later") })
    .click();
  await row(page, "יעל").click();
  await sheet(page)
    .getByRole("button", { name: w("bill.pay") })
    .click();
  await press(page, starts(w("tiles.app"))).click();
  await press(page, w("terminal.arrived")).click();
  await expect(page.getByText(w("pay.done"))).toBeVisible();
  await press(page, w("pay.finish")).click();

  await press(page, starts(w("orders.title"))).click();
  await press(page, w("orders.filters.all"), true).click();
  await expectCleanPage(page);
  await row(page, "יעל").click();
  await press(page, w("refund.start")).click();
  await sheet(page).getByText(w("refund.reasons.mistake")).click();
  await sheet(page)
    .getByRole("button", { name: /36\.00/ })
    .click();
  await expect(sheet(page)).toHaveCount(0);
  await expect
    .poll(demoRegisterPayments)
    .toContainEqual({ method: "app", kind: "refund", agorot: -3600 });

  await press(page, starts(w("reports.title"))).click();
  await press(page, w("actions.closeText")).click();
  await sheet(page).getByLabel(w("day.counted")).fill("300");
  await sheet(page)
    .getByRole("button", { name: w("day.close"), exact: true })
    .click();
  await expect(page.getByText(w("day.closedSaid"))).toBeVisible();
  await press(page, w("undo"), true).click();
  await expect(press(page, w("actions.closeText"))).toBeVisible();
});

test.describe("a day nobody closed", () => {
  // The question itself is read here, so the test answers it.
  test.use({ confirm: "ask" });

  test("the drawer's opening cash is counted, and a day nobody closed is closed", async ({
    page,
  }, info) => {
    test.skip(
      info.project.name === "phone",
      "the register is for a wide screen",
    );
    await setDemoModuleSettings("register", { openingCash: 300 });
    await forgetDemoRegisterDay(SHIRAN);
    await enterAs(page, "manager");
    await openRegister(page);
    await expectCleanPage(page);
    await press(page, w("home.opening")).click();
    await sheet(page).getByLabel(w("dayOpening.label")).fill("250.5");
    await page.keyboard.press("Enter");
    // The screen under a sheet is out of reach until the sheet has gone, so
    // what is no longer on it counts only then.
    await expect(sheet(page)).toHaveCount(0);
    await expect(press(page, w("home.opening"))).toHaveCount(0);
    await press(page, w("home.yesterdayOpen")).click();
    await expect(sheet(page).getByText(/345\.00/)).toBeVisible();
    await expectCleanPage(page);
    await sheet(page).getByLabel(w("day.counted")).fill("340");
    await sheet(page)
      .getByRole("button", { name: w("day.closePast") })
      .click();
    // It can't be opened again, so it asks once, with the gap.
    const sure = page.getByRole("alertdialog");
    await expect(sure).toContainText("5.00");
    await sure.getByRole("button", { name: w("day.closePast") }).click();
    await expect
      .poll(async () => [...(await demoRegisterDays())])
      .toEqual([
        { opening: 30000, counted: 34000 },
        { opening: 25050, counted: null },
      ]);
    await expect(sheet(page)).toHaveCount(0);
    await expect(press(page, w("home.yesterdayOpen"))).toHaveCount(0);
    // It can be changed until the day closes.
    await press(page, starts(w("reports.title"))).click();
    await expect(press(page, starts(w("dayOpening.title")))).toContainText(
      "250.50",
    );
  });
});
