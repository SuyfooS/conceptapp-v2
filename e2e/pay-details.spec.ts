import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import {
  forgetRestaurantWages,
  restaurantActivityActions,
  restaurantPayrollNumber,
  restaurantWagesSince,
  restoreShopPayrollDetails,
  type ShopDetailsRow,
  seededPayMonth,
  setShopPayRole,
  shopActivityDetails,
  shopFirstOfMonth,
  shopPayrollDetails,
  shopStaffWithoutNumber,
} from "./db";
import { heT } from "./t";
import { expect, type Page, type TestInfo, test } from "./test";

// Pay details for everyone, on one screen (closing the pilot, PR 22), in
// the demo shop and the demo restaurant as supabase/seed.sql starts them:
// the shop's Liya without a payroll number, the restaurant's Yoav without a
// wage, and every other one of their staff with both. Every visit names the
// seeded month, as the pay screens open on last month only until the 10th.
// Each test puts back what it saved: a number as it was, a wage forgotten.
// Phone and tablet draw a row a person with its fields under their name; a
// computer draws one table, each field named with the person.
const e = he.auth.enter;
const p = he.app.pay;
const LIYA = { id: "00000000-0000-4000-a000-000000000013", name: "ליה כץ" };
const OMER = "עומר הדגמה";
const MICHAL = "מיכל הדגמה";
const SHIRAN = { id: "00000000-0000-4000-a000-000000000002" };
const NOA = { id: "00000000-0000-4000-a000-000000000003", name: "נועה כהן" };
const YOAV = { id: "00000000-0000-4000-a000-000000000004", name: "יואב לוי" };

/** What a person with no details row has, as the table's defaults. */
const NO_DETAILS: ShopDetailsRow = {
  payroll_number: null,
  rest_day: 6,
  hours_law: "applies",
  youth_until: null,
  compulsory_education: true,
};

/** A rich sentence as its text reads on screen, its `<ltr>` spans dropped. */
const plain = (key: Parameters<typeof heT.markup>[0], values = {}) =>
  heT.markup(key, { ltr: (chunks: string) => chunks, ...values });

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A counted sentence at any count, as `plain` reads it: its form for one,
 * or the other form with any number, whoever other specs left in a demo
 * business.
 */
const anyCount = (key: Parameters<typeof heT.markup>[0], values = {}) =>
  new RegExp(
    [
      literal(plain(key, { ...values, count: 1 })),
      literal(plain(key, { ...values, count: 7 })).replace("7", "\\d+"),
    ].join("|"),
  );

/** A day as the screens write it in full: `2026-11-01` as "1.11.2026". */
const fullDay = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}.${month}.${year}`;
};

/** A month's name as the pay screens write it: "אוקטובר 2026". */
const monthName = (month: string) =>
  new Intl.DateTimeFormat("he", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-15T12:00:00Z`));

/** The first of the month before `first` (`YYYY-MM-01`). */
const monthBefore = (first: string) => {
  const [year = 0, month = 1] = first.split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
};

const notFound = (page: Page) =>
  page.getByRole("heading", { level: 1, name: he.app.notFound.title });
const shown = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();
const title = (page: Page) =>
  page.getByRole("heading", { level: 1, name: p.everyone.title });
const saveButton = (page: Page, count: number) =>
  page.getByRole("button", {
    name: heT("app.pay.everyone.save", { count }),
    exact: true,
  });

/**
 * A person's field at this width: on a computer the table's, named with
 * them; on a phone and a tablet the one under their name, in the group their
 * name names. The other shapes are not drawn, so never found.
 */
function personField(
  page: Page,
  testInfo: TestInfo,
  name: string,
  kind: "number" | "wage",
) {
  if (testInfo.project.name === "desktop") {
    return page.getByRole("textbox", {
      name: heT(
        kind === "number"
          ? "app.pay.everyone.numberOf"
          : "app.pay.everyone.wageOf",
        { name },
      ),
      exact: true,
    });
  }
  return page.getByRole("group", { name, exact: true }).getByRole("textbox", {
    name: kind === "number" ? p.everyone.number : p.everyone.wage,
    exact: true,
  });
}

/** In through the door, as one of the demo's people; Galit in the shop. */
async function enterAs(page: Page, key: keyof typeof e.people) {
  await page.goto("/enter");
  const door =
    key === "accountant"
      ? page.getByRole("region", { name: e.businesses.shop.name })
      : page;
  await door
    .getByRole("button", { name: new RegExp(e.people[key].name) })
    .click();
  await expect(page).toHaveURL(/\/home$/);
}

async function expectCleanPage(page: Page) {
  // Metadata streams in after the body (see new-business.spec.ts).
  await expect(page).toHaveTitle(/ConceptApp$/);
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

test.afterAll(async () => {
  await setShopPayRole("manager", true);
});

test("the accountant types the missing payroll number from the month's card, and undo puts the one before back", async ({
  page,
}, testInfo) => {
  const month = await seededPayMonth();
  const before = (await shopPayrollDetails(LIYA.id)) ?? NO_DETAILS;
  // Liya, and anyone another spec left in the shop.
  const missing = await shopStaffWithoutNumber();
  const since = new Date(Date.now() - 1000);
  try {
    await enterAs(page, "accountant");
    await page.goto(`/clock/pay?month=${month}`);
    await expect(
      shown(page, heT("app.pay.beforePayroll.noNumber", { count: 1 })),
    ).toBeVisible();
    // The month's card leads to where the numbers are typed.
    await page
      .getByRole("link", { name: p.beforePayroll.addNumbers })
      .filter({ visible: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/clock/pay/details\\?month=${month}$`),
    );
    await expect(title(page)).toBeVisible();
    // What is missing, before anything is asked: the one the month's card
    // counted, who worked in it, and anyone else on the team apart, in
    // words that never read as the card's count. Nothing to save yet.
    const worked = heT("app.pay.everyone.noNumberWorked", {
      count: 1,
      month: monthName(month),
    });
    await expect(shown(page, worked)).toBeVisible();
    if (missing > 1) {
      await expect(
        shown(
          page,
          heT("app.pay.everyone.noNumberRest", { count: missing - 1 }),
        ),
      ).toBeVisible();
    }
    await expect(saveButton(page, 0)).toBeDisabled();
    await expectCleanPage(page);
    await page.screenshot({
      path: testInfo.outputPath("pay-details.png"),
      fullPage: true,
    });

    const number = personField(page, testInfo, LIYA.name, "number");
    await expect(number).toHaveValue("");
    // Digits read left to right, the field aligned with the page.
    await expect(number).toHaveAttribute("dir", "ltr");
    await number.fill("105");
    await expect(shown(page, p.everyone.state.changed)).toBeVisible();
    await saveButton(page, 1).click();
    const done = page.getByRole("status").filter({
      hasText: heT("app.pay.everyone.done", { count: 1, name: LIYA.name }),
    });
    await expect(done).toBeVisible();
    // Nothing left to save, and the keyboard still on the dock's press: the
    // way back takes it, named in full.
    const undo = done.getByRole("button", { name: p.everyone.undo });
    await expect(undo).toBeFocused();
    await expect(undo).toHaveAccessibleName(p.everyone.undoFull);

    // Through the person page's save: the number, and the rest as it was,
    // which the log doesn't name.
    await expect
      .poll(() => shopPayrollDetails(LIYA.id))
      .toEqual({ ...before, payroll_number: "105" });
    expect(
      (await shopActivityDetails("payroll.details", since)).map(
        (row) => row.fields,
      ),
    ).toEqual([["payroll_number"]]);
    // The field reads what was saved, nothing is left to save, and the
    // month's file lacks no number any more; the rest of the team's are
    // said in the team's words.
    await expect(number).toHaveValue("105");
    await expect(saveButton(page, 0)).toBeDisabled();
    await expect(page.getByText(worked)).toHaveCount(0);
    if (missing > 1) {
      await expect(
        shown(page, heT("app.pay.everyone.noNumber", { count: missing - 1 })),
      ).toBeVisible();
    }
    await expectCleanPage(page);

    // "ביטול" saves the number before through the same save, and the field
    // it puts back takes the keyboard as its button goes.
    await undo.click();
    await expect(
      page.getByRole("status").filter({ hasText: p.everyone.undone }),
    ).toBeVisible();
    await expect.poll(() => shopPayrollDetails(LIYA.id)).toEqual(before);
    await expect(number).toHaveValue("");
    await expect(number).toBeFocused();
    expect(
      (await shopActivityDetails("payroll.details", since)).map(
        (row) => row.fields,
      ),
    ).toEqual([["payroll_number"], ["payroll_number"]]);
  } finally {
    await restoreShopPayrollDetails(LIYA.id, before);
  }
});

test("the owner sets a wage where none is, and a number already someone's is refused on its own row", async ({
  page,
}, testInfo) => {
  const month = await seededPayMonth("restaurant");
  // A wage typed here starts on the month's first, the first of last month
  // at the earliest (both businesses keep Israel's days).
  const lastMonth = monthBefore(await shopFirstOfMonth());
  const from = `${month}-01` > lastMonth ? `${month}-01` : lastMonth;
  const noaNumber = await restaurantPayrollNumber(NOA.id);
  const taken = await restaurantPayrollNumber(SHIRAN.id);
  expect(taken).not.toBeNull();
  const since = new Date(Date.now() - 1000);
  try {
    await enterAs(page, "owner");
    await page.goto(`/clock/pay?month=${month}`);
    // A row on the month's screen, whatever is missing.
    await page
      .getByRole("link", { name: new RegExp(p.everyone.title) })
      .filter({ visible: true })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/clock/pay/details\\?month=${month}$`),
    );
    await expect(title(page)).toBeVisible();
    await expect(
      shown(page, anyCount("app.pay.everyone.noWage", { date: fullDay(from) })),
    ).toBeVisible();
    await expect(
      shown(page, plain("app.pay.everyone.from", { date: fullDay(from) })),
    ).toBeVisible();
    await expectCleanPage(page);

    // Noa's number typed as Shiran's, and not saved yet.
    const noa = personField(page, testInfo, NOA.name, "number");
    await noa.fill(taken ?? "");
    await expect(saveButton(page, 1)).toBeEnabled();

    // Yoav's wage, saved alone by Enter in its field.
    const wage = personField(page, testInfo, YOAV.name, "wage");
    await expect(wage).toHaveAttribute("dir", "ltr");
    await wage.fill("40");
    await expect(saveButton(page, 2)).toBeEnabled();
    await wage.press("Enter");
    const done = page.getByRole("status").filter({
      hasText: heT("app.pay.everyone.done", { count: 1, name: YOAV.name }),
    });
    await expect(done).toBeVisible();
    // A wage saved stays in the history: no way back here. Its field went
    // with the keyboard on it: the keyboard stays in his row, on his number.
    await expect(done.getByRole("button")).toHaveCount(0);
    await expect(
      personField(page, testInfo, YOAV.name, "number"),
    ).toBeFocused();
    await expect
      .poll(() => restaurantWagesSince(YOAV.id, since))
      .toEqual([{ agorot: 4000, from }]);
    expect(await restaurantActivityActions("wage.set", since)).toBe(1);
    // His wage reads as set, with no field for it; Noa's number is still as
    // typed, and still to save.
    await expect(personField(page, testInfo, YOAV.name, "wage")).toHaveCount(0);
    await expect(
      shown(page, plain("app.pay.wage.perHour", { amount: "40.00 ₪" })),
    ).toBeVisible();
    await expect(noa).toHaveValue(taken ?? "");
    await expect(saveButton(page, 1)).toBeEnabled();

    // The database refuses a number already someone's: said under her
    // field, which takes the keyboard, and nothing of hers changes.
    await saveButton(page, 1).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: heT("app.pay.everyone.failed", { count: 1 }) }),
    ).toBeVisible();
    await expect(noa).toHaveAttribute("aria-invalid", "true");
    await expect(noa).toBeFocused();
    await expect(shown(page, p.details.failure.numberTaken)).toBeVisible();
    expect(await restaurantPayrollNumber(NOA.id)).toBe(noaNumber);
    await expectCleanPage(page);
  } finally {
    await forgetRestaurantWages(YOAV.id, since);
  }
});

test("only who sees pay reaches the screen, and a pay holder never changes their own row or the owner's", async ({
  page,
}, testInfo) => {
  const month = await seededPayMonth();
  try {
    // The shop's managers hold pay access: Omer reads everyone's.
    await enterAs(page, "shopManager");
    await page.goto(`/clock/pay/details?month=${month}`);
    await expect(title(page)).toBeVisible();
    await expect(shown(page, p.details.can.own)).toBeVisible();
    await expect(shown(page, p.details.can.ownerOnly)).toBeVisible();
    // A worker's row is his to change.
    await expect(
      personField(page, testInfo, LIYA.name, "number"),
    ).toBeVisible();
    for (const name of [OMER, MICHAL]) {
      await expect(personField(page, testInfo, name, "number")).toHaveCount(0);
      await expect(personField(page, testInfo, name, "wage")).toHaveCount(0);
    }
    await expectCleanPage(page);

    // Without pay access the screen is not there, and no wage reads.
    await setShopPayRole("manager", false);
    await page.goto(`/clock/pay/details?month=${month}`);
    await expect(notFound(page)).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("38.00");

    // Nor for a worker.
    await page.context().clearCookies();
    await enterAs(page, "shopWorker");
    await page.goto(`/clock/pay/details?month=${month}`);
    await expect(notFound(page)).toBeVisible();
    await expect(page.locator("body")).not.toContainText("38.00");
  } finally {
    await setShopPayRole("manager", true);
  }
});
