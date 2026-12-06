import AxeBuilder from "@axe-core/playwright";
import he from "../messages/he.json" with { type: "json" };
import { inviteToDemo, removeDemoInvites } from "./db";
import { flightOf, timesIn } from "./flight";
import { signIn } from "./session";
import { heT } from "./t";
import { expect, type Page, test } from "./test";

// Seeded in supabase/seed.sql. Neither number signs in in sign-in.spec.ts,
// the spec just before this one: the auth server refuses a second code to
// the same number within its resend wait (`[auth.sms] max_frequency`).
const OWNER = { local: "050-000-0001", e164: "+972500000001" };
const WORKER = { local: "050-000-0004", e164: "+972500000004" };

// Two invites nobody has claimed: one still open, one past its date.
const OPEN = { name: "מיכל ממתינה", phone: "+972500000901", role: "worker" };
const EXPIRED = { name: "עמית פג", phone: "+972500000902", role: "manager" };

const tt = he.app.team;

// Seeded in supabase/seed.sql: the demo restaurant's worker Noa, whom no test
// here changes (not the viewer, whose own id the page's frame may carry).
const NOA = { id: "00000000-0000-4000-a000-000000000003", name: "נועה כהן" };

/** React's errors as the console says them: a hydration that didn't match. */
const REACT_ERROR = /Minified React error #4(18|19|21|22|23|25)|hydrat/i;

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

test.beforeEach(async () => {
  await inviteToDemo({ ...OPEN, role: "worker" });
  await inviteToDemo({ ...EXPIRED, role: "manager", expiresInDays: -1 });
});

test.afterEach(async () => {
  await removeDemoInvites([OPEN.phone, EXPIRED.phone]);
});

test("the owner sees the team and who has not joined yet", async ({
  page,
}, testInfo) => {
  await signIn(page, OWNER);

  // Today says an invite is waiting before the team screen is opened. The
  // row's name starts with the title: chat's row says "the whole team" too.
  const teamRow = page.getByRole("main").getByRole("link", {
    name: new RegExp(`^${tt.title}`),
  });
  await expect(teamRow).toContainText("הזמנה אחת ממתינה");
  await teamRow.click();
  await expect(page).toHaveURL(/\/team$/);
  await expect(
    page.getByRole("heading", { level: 1, name: tt.title }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText("הזמנה אחת ממתינה");

  const desktop = testInfo.project.name === "desktop";
  if (desktop) {
    // The full picture: everyone in one table, with their status.
    const table = page.getByRole("table", { name: tt.everyone });
    await expect(table).toBeVisible();
    const row = (name: string) =>
      table
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name }) });
    await expect(row("אורי הדגמה")).toContainText(tt.roles.owner);
    await expect(row("אורי הדגמה")).toContainText(tt.state.member);
    await expect(row(OPEN.name)).toContainText(tt.state.open);
    await expect(row(OPEN.name)).toContainText("050-000-0901");
    await expect(row(EXPIRED.name)).toContainText(tt.state.expired);
    await expect(row(EXPIRED.name)).toContainText(tt.roles.manager);
  } else {
    // Members and invites as two lists (stacked on phones, side by side
    // on tablets).
    const members = page.getByRole("list", { name: tt.members.title });
    const invites = page.getByRole("list", { name: tt.invites.title });
    await expect(members).toBeVisible();
    await expect(invites).toBeVisible();
    await expect(members).toContainText("אורי הדגמה");
    await expect(members).toContainText("שירן הדגמה");
    await expect(members).not.toContainText(OPEN.name);
    const items = invites.getByRole("listitem");
    // Open invites come before expired ones.
    await expect(items.nth(0)).toContainText(OPEN.name);
    await expect(items.nth(0)).toContainText(tt.state.open);
    await expect(items.nth(1)).toContainText(EXPIRED.name);
    await expect(items.nth(1)).toContainText(tt.state.expired);
  }
  await expect(page.getByRole("main")).toContainText("להזמנה אחת פג התוקף");
  await expectCleanPage(page);
  await page.screenshot({
    path: testInfo.outputPath("team.png"),
    fullPage: true,
  });
});

// Everyone drawn in the browser from one compact copy of the team (the
// heavy pages, step 4): Noa, and the open invite, are each in the page's
// flight once, in the copy, where the trees of the phone's and the tablet's
// lists and of the desktop's table carried each id and number again; the
// invite's number once, in E.164, and its display form not at all, as the
// browser writes it now. None of the rows' class strings travel either (the
// table's cell, PersonRow's link: neither in any other part of this page).
// The width's own shape leads to Noa's page. Drawn in the browser as on the
// server: no error of the page's and none of React's in the console, which
// `expectCleanPage` doesn't hear (axe and the overflow only).
test("the team sends each person and invite once, as one copy", async ({
  page,
}, testInfo) => {
  await signIn(page, OWNER);
  const heard = { page: [] as string[], console: [] as string[] };
  page.on("pageerror", (error) => {
    heard.page.push(error.message);
  });
  page.on("console", (message) => {
    if (message.type() === "error") heard.console.push(message.text());
  });
  const response = await page.goto("/team");
  const html = (await response?.text()) ?? "";
  await expect(
    page.getByRole("heading", { level: 1, name: tt.title }),
  ).toBeVisible();
  // The open invite's id, as its delete names it in the page.
  const openId = await page
    .locator(
      `main [aria-label="${heT("app.team.cancel.label", { name: OPEN.name })}"]`,
    )
    .first()
    .getAttribute("data-invite-cancel");
  expect(openId).toBeTruthy();
  const flight = flightOf(html);
  expect(flight).toContain(NOA.name);
  expect(timesIn(flight, NOA.id)).toBe(1);
  expect(timesIn(flight, openId ?? "")).toBe(1);
  expect(timesIn(flight, OPEN.phone)).toBe(1);
  expect(timesIn(flight, "050-000-0901")).toBe(0);
  expect(flight).not.toContain("px-5 py-3 border-line border-t");
  expect(flight).not.toContain("person-row-link");
  await expectCleanPage(page);
  expect(heard.page).toEqual([]);
  expect(heard.console.filter((text) => REACT_ERROR.test(text))).toEqual([]);

  // The width's own shape leads to Noa's page: the lists on a phone and a
  // tablet, the table on a desktop.
  const main = page.getByRole("main");
  const shape =
    testInfo.project.name === "desktop"
      ? main.getByRole("table", { name: tt.everyone })
      : main.getByRole("list", { name: tt.members.title });
  await shape.getByRole("link", { name: new RegExp(NOA.name) }).click();
  await expect(page).toHaveURL(new RegExp(`/team/${NOA.id}$`));
});

test("a worker has no team screen", async ({ page }) => {
  await signIn(page, WORKER);
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: new RegExp(`^${tt.title}`) }),
  ).toHaveCount(0);
  await page.goto("/team");
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.notFound.title }),
  ).toBeVisible();
  await page.goto("/team/invite");
  await expect(
    page.getByRole("heading", { level: 1, name: he.app.notFound.title }),
  ).toBeVisible();
});
