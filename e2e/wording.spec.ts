import he from "../messages/he.json" with { type: "json" };
import {
  demoWording,
  inviteToDemo,
  removeDemoInvites,
  setDemoWording,
} from "./db";
import { signIn } from "./session";
import { expect, type Page, test } from "./test";

// A business's own sentences (Orel, 7 November 2026): one row replaces a
// sentence wherever it shows, on the server (the tab bar) and in the browser
// (the week board), and clearing it brings the app's back.
const MANAGER = { local: "050-000-0002", e164: "+972500000002" };
const TAB = { key: "modules.scheduling.name", sentence: "המשמרות שלנו" };
const WEEK = { key: "app.shifts.week.this", sentence: "השבוע הזה" };

async function navItems(page: Page): Promise<string[]> {
  const nav = page
    .getByRole("navigation", { name: he.ui.appShell.mainNav })
    .filter({ visible: true });
  await expect(nav).toHaveCount(1);
  // The label alone: an item may also carry a count (unread notifications).
  return (await nav.locator("[data-nav-label]").allInnerTexts()).map((s) =>
    s.trim(),
  );
}

test.afterEach(async () => {
  await setDemoWording(TAB.key, null, he.modules.scheduling.name);
  await setDemoWording(WEEK.key, null, he.app.shifts.week.this);
});

test("a business's own sentence replaces the app's, and clearing it brings it back", async ({
  page,
}, testInfo) => {
  await setDemoWording(TAB.key, TAB.sentence, he.modules.scheduling.name);
  await setDemoWording(WEEK.key, WEEK.sentence, he.app.shifts.week.this);
  await signIn(page, MANAGER);

  expect(await navItems(page)).toContain(TAB.sentence);
  expect(await navItems(page)).not.toContain(he.modules.scheduling.name);
  await page.goto("/schedule");
  await expect(
    page.getByRole("button", { name: WEEK.sentence, exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("wording-schedule.png"),
    fullPage: true,
  });

  await setDemoWording(TAB.key, null, he.modules.scheduling.name);
  await setDemoWording(WEEK.key, null, he.app.shifts.week.this);
  await page.goto("/schedule");
  expect(await navItems(page)).toContain(he.modules.scheduling.name);
  await expect(
    page.getByRole("button", { name: he.app.shifts.week.this, exact: true }),
  ).toBeVisible();
});

test("a server-drawn screen speaks the business's words too", async ({
  page,
}) => {
  const TITLE = { key: "app.team.title", sentence: "הצוות של המסעדה" };
  await setDemoWording(TITLE.key, TITLE.sentence, he.app.team.title);
  try {
    await signIn(page, MANAGER);
    await page.goto("/team");
    await expect(
      page.getByRole("heading", { level: 1, name: TITLE.sentence }),
    ).toBeVisible();
  } finally {
    await setDemoWording(TITLE.key, null, he.app.team.title);
  }
});

// The team, drawn in the browser from one compact copy (the heavy pages,
// step 4), speaks the business's words from both sources, in the shape each
// width shows: a role, made on the server into the copy (`roleLabel`), on a
// worker's row and on an invite's, and an invite's state, which the browser
// draws (its badge, in the lists and in the table's status column). An open
// invite on a number no other spec uses, taken off again afterwards.
test("the team's people speak the business's words, from the server and the browser", async ({
  page,
}, testInfo) => {
  const tt = he.app.team;
  const ROLE = { key: "app.team.roles.worker", sentence: "צוות המטבח" };
  const STATE = { key: "app.team.state.open", sentence: "מחכה לכניסה" };
  const INVITE = {
    name: "הדס מוזמנת",
    phone: "+972500000951",
    role: "worker" as const,
  };
  await inviteToDemo(INVITE);
  await setDemoWording(ROLE.key, ROLE.sentence, tt.roles.worker);
  await setDemoWording(STATE.key, STATE.sentence, tt.state.open);
  try {
    await signIn(page, MANAGER);
    await page.goto("/team");
    const main = page.getByRole("main");
    const desktop = testInfo.project.name === "desktop";
    /** Someone's row in the shape this width shows. */
    const row = (name: string, list: string) =>
      desktop
        ? main
            .getByRole("table", { name: tt.everyone })
            .getByRole("row")
            .filter({ hasText: name })
        : main
            .getByRole("list", { name: list })
            .getByRole("listitem")
            .filter({ hasText: name });
    const invite = row(INVITE.name, tt.invites.title).filter({
      visible: true,
    });
    await expect(invite).toHaveCount(1);
    await expect(invite).toContainText(ROLE.sentence);
    await expect(invite).toContainText(STATE.sentence);
    await expect(invite).not.toContainText(tt.state.open);
    const noa = row("נועה כהן", tt.members.title).filter({ visible: true });
    await expect(noa).toHaveCount(1);
    await expect(noa).toContainText(ROLE.sentence);
    await expect(noa).not.toContainText(tt.roles.worker);
  } finally {
    await setDemoWording(ROLE.key, null, tt.roles.worker);
    await setDemoWording(STATE.key, null, tt.state.open);
    await removeDemoInvites([INVITE.phone]);
  }
});

test("the team replaces a sentence from the console, and can undo it", async ({
  page,
}, testInfo) => {
  const ADMIN = { local: "050-000-0005", e164: "+972500000005" };
  const key = "modules.scheduling.description";
  const w = he.admin.wording;
  const mine = "המשמרות של השבוע במסעדה";
  try {
    await signIn(page, ADMIN, /\/admin$/);
    await page.goto("/admin/businesses/demo-restaurant");
    await page.getByRole("link", { name: new RegExp(w.row) }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: w.title }),
    ).toBeVisible();

    await page.getByLabel(w.search).fill("והזמינות שלך");
    await page
      .getByRole("button", {
        name: new RegExp(he.modules.scheduling.description),
      })
      .click();
    const field = page.getByLabel(w.sheet.field);
    const saveButton = page.getByRole("button", { name: w.sheet.save });
    // Nothing to save until the sentence changes.
    await expect(saveButton).toBeDisabled();
    // A sentence that breaks the app's braces is refused, back in the field.
    await field.fill("{oops");
    await saveButton.click();
    await expect(page.getByRole("dialog")).toContainText(
      w.errors.syntax.slice(0, 20),
    );
    await expect(field).toBeFocused();
    await field.fill(mine);
    await saveButton.click();
    await expect(page.getByText(w.saved).first()).toBeVisible();
    await expect.poll(() => demoWording(key)).toBe(mine);
    const undo = page.getByRole("button", { name: w.undo });
    await expect(undo).toBeFocused();
    await page.screenshot({
      path: testInfo.outputPath("wording-editor.png"),
      fullPage: true,
    });

    await undo.click();
    await expect.poll(() => demoWording(key)).toBeNull();
    await expect(page.getByLabel(w.search)).toBeFocused();
  } finally {
    await setDemoWording(key, null, he.modules.scheduling.description);
  }
});
