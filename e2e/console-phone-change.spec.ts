import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import {
  closePhoneChangeBusiness,
  openPhoneChangeBusiness,
  PHONE_CHANGE_BUSINESS,
  PHONE_CHANGE_NEW,
  PHONE_CHANGE_PEOPLE,
  phoneChangeLines,
  phoneChangeWorkerNumbers,
  phoneChangeWorkerSignIns,
} from "./db";
import { flightOf, timesIn } from "./flight";
import { secondPage, signIn } from "./session";
import { heT } from "./t";
import { expect, type Page, test } from "./test";

// A sign-in number changed from the console (closing the pilot, PR 23; known
// issue 102): the platform admin opens the worker's page from the business's
// people, the new number typed otherwise the second time changes nothing,
// typed the same it is theirs, the profile's too, with one audit line and
// no number in it; the same person then signs in with it, into their own
// business; and the way back puts the old number back, signing out the
// device that signed in with the new one in between. An onboarder gets no
// way there. On a real business of its own (e2e/db.ts), never a demo
// person, with e2e numbers only. Seeded in supabase/seed.sql: the platform
// admin and the onboarder, in no business.
const ADMIN = {
  id: "00000000-0000-4000-a000-000000000005",
  local: "050-000-0005",
  e164: "+972500000005",
};
const ONBOARDER = { local: "050-000-0006", e164: "+972500000006" };
const { worker: WORKER } = PHONE_CHANGE_PEOPLE;
const BUSINESS = `/admin/businesses/${PHONE_CHANGE_BUSINESS.slug}`;
const PERSON = `${BUSINESS}/people/${WORKER.id}`;

const p = he.admin.person;

/** The number as the screens show it, "050-000-6402". */
const shownNumber = (person: { local: string }) => person.local;

/** The page's own content, without the announcer's lines. */
const main = (page: Page) => page.getByRole("main");

async function expectCleanPage(page: Page) {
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

/** The worker's numbers while they are their own, and after the change. */
const OWN = { signsIn: WORKER.e164.slice(1), shown: WORKER.e164 };
const NEW = {
  signsIn: PHONE_CHANGE_NEW.e164.slice(1),
  shown: PHONE_CHANGE_NEW.e164,
};

test.afterEach(async () => {
  await closePhoneChangeBusiness();
});

test("a platform admin changes a worker's number from the console, and puts it back", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  await openPhoneChangeBusiness();
  // The database's clock and the runner's may differ a little.
  const since = new Date(Date.now() - 5_000);
  await signIn(page, ADMIN, /\/admin$/);

  // From the business's people, the worker's row leads to their page.
  await page.goto(BUSINESS);
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(WORKER.name) })
    .filter({ visible: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`${PERSON}$`));
  await expect(
    page.getByRole("heading", { level: 1, name: WORKER.name }),
  ).toBeVisible();
  await expect(
    main(page).getByText(shownNumber(WORKER), { exact: true }),
  ).toBeVisible();
  await expect(main(page).getByText(p.keeps.account)).toBeVisible();
  await expectCleanPage(page);
  await page.screenshot({
    path: testInfo.outputPath("console-phone-change.png"),
    fullPage: true,
  });

  // Typed otherwise the second time: refused on that field, nothing changes.
  const first = page.getByLabel(p.form.phone, { exact: true });
  const again = page.getByLabel(p.form.again, { exact: true });
  const submit = page.getByRole("button", { name: p.form.submit });
  await first.fill(PHONE_CHANGE_NEW.local);
  await again.fill("050-000-6404");
  await submit.click();
  await expect(again).toHaveAttribute("aria-invalid", "true");
  await expect(again).toBeFocused();
  // On the screen, beside the field (the page's announcer says it too).
  await expect(
    main(page).getByText(p.form.errors.again.mismatch),
  ).toBeVisible();
  expect(await phoneChangeWorkerNumbers()).toEqual(OWN);
  await expectCleanPage(page);

  // Typed the same: the number is theirs, the profile's too, logged once
  // with no number.
  await again.fill(PHONE_CHANGE_NEW.local);
  await submit.click();
  const done = page.getByRole("heading", {
    name: heT("admin.person.done.title", { name: WORKER.name }),
  });
  await expect(done).toBeVisible();
  await expect(done).toBeFocused();
  await expect.poll(() => phoneChangeWorkerNumbers()).toEqual(NEW);
  expect(await phoneChangeLines(since)).toEqual([
    {
      actor: ADMIN.id,
      business: null,
      details: { person: WORKER.id, business: PHONE_CHANGE_BUSINESS.id },
    },
  ]);
  // The page read them again: the new number is the one they sign in with
  // (under the title too), the old one only in the way back.
  await expect(
    main(page).getByText(shownNumber(PHONE_CHANGE_NEW), { exact: true }),
  ).toHaveCount(2);
  await expect(
    main(page).getByText(shownNumber(WORKER), { exact: true }),
  ).toHaveCount(1);
  await expectCleanPage(page);
  await page.screenshot({
    path: testInfo.outputPath("console-phone-changed.png"),
    fullPage: true,
  });

  // The same person signs in with the new number, through the usual sign-in,
  // and lands on their own business's Today: the account kept, never a new
  // one (the auth server makes none at sign-in).
  const theirs = await secondPage(browser, testInfo);
  try {
    await signIn(theirs, PHONE_CHANGE_NEW);
  } finally {
    await theirs.context().close();
  }
  expect((await phoneChangeWorkerSignIns()).sessions).toBeGreaterThan(0);

  // The way back: the old number again, the same way. It signs out every
  // device signed in as them, the one that just signed in with the new
  // number too, so no session copied in between lasts.
  await page.getByRole("button", { name: p.done.back }).click();
  await expect.poll(() => phoneChangeWorkerNumbers()).toEqual(OWN);
  expect(await phoneChangeWorkerSignIns()).toEqual({ sessions: 0, tokens: 0 });
  await expect(done).toBeVisible();
  await expect(
    main(page).getByText(shownNumber(WORKER), { exact: true }),
  ).toHaveCount(2);
  await expect.poll(async () => (await phoneChangeLines(since)).length).toBe(2);
});

test("an onboarder has no way to a number's page", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one run is enough");
  await openPhoneChangeBusiness();
  await signIn(page, ONBOARDER, /\/admin$/);
  await page.goto(BUSINESS);
  await expect(
    page.getByText(WORKER.name).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("link", { name: new RegExp(WORKER.name) }),
  ).toHaveCount(0);
  // Its address leads nowhere, as an unknown business's does.
  await page.goto(PERSON);
  await expect(
    page.getByRole("heading", { level: 1, name: he.errors.notFound.title }),
  ).toBeVisible();
  await expect(page.getByLabel(p.form.phone, { exact: true })).toHaveCount(0);
  expect(await phoneChangeWorkerNumbers()).toEqual(OWN);
});

/** React's errors of drawing, hydration's among them. */
const REACT_ERROR = /Minified React error #4(18|19|21|22|23|25)|hydrat/i;

// The business's people drawn in the browser from one compact copy (the
// heavy pages, step 5). On a real business every member leads to their
// own page for the platform admin, so here: the worker's id is in the
// page's flight once, in the copy, after the members' folder, where the
// list's and the table's links carried their whole page; their number
// once, where the two rows' keys carried it, and its display form not at
// all, as the browser writes it now; neither the table's name link's class
// nor the list's link class travels. The page is the same at every width;
// the first test follows the link from each. No error of React's.
test("the console sends a member's page in one copy, not in their rows", async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the same at every width");
  await openPhoneChangeBusiness();
  await signIn(page, ADMIN, /\/admin$/);
  const heard = { page: [] as string[], console: [] as string[] };
  page.on("pageerror", (error) => {
    heard.page.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") heard.console.push(message.text());
  });
  const response = await page.goto(BUSINESS);
  const flight = flightOf((await response?.text()) ?? "");
  expect(timesIn(flight, `"${BUSINESS}/people/"`)).toBe(1);
  expect(timesIn(flight, WORKER.id)).toBe(1);
  expect(timesIn(flight, PERSON)).toBe(0);
  expect(timesIn(flight, WORKER.e164)).toBe(1);
  expect(timesIn(flight, shownNumber(WORKER))).toBe(0);
  expect(
    timesIn(
      flight,
      "-mx-2 flex min-h-11 items-center gap-3 rounded-control px-2",
    ),
  ).toBe(0);
  expect(timesIn(flight, "person-row-link")).toBe(0);
  // The table this width draws leads to their page, from the copy.
  await expect(
    main(page)
      .getByRole("table", { name: he.admin.setup.people.listLabel })
      .getByRole("link", { name: new RegExp(WORKER.name) }),
  ).toHaveAttribute("href", PERSON);
  await expect(
    main(page)
      .getByText(shownNumber(WORKER), { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(heard.page).toEqual([]);
  expect(heard.console.filter((text) => REACT_ERROR.test(text))).toEqual([]);
});
