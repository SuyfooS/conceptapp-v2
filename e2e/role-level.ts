import type { Locator, Page } from "@playwright/test";
import { expect } from "./test";

/*
 * A role's level in an area but the clock (the roles plan's R13: edit, view
 * or none; view or none in analytics), as each screen size draws it on the
 * roles screen: a button for each level in the role's card on a phone and a
 * tablet, a menu in the table's cell on a computer. `label` is the screen's
 * `app.manage.roles.levelLabel` for the area and the role, `word` a level's
 * name (`app.manage.roles.levels`).
 */

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function levelControls(page: Page, label: string) {
  const main = page.getByRole("main");
  return {
    buttons: main.getByRole("group", { name: label }).filter({ visible: true }),
    menu: main
      .getByRole("button", { name: new RegExp(`^${literal(label)}: `) })
      .filter({ visible: true }),
  };
}

/** What a level is chosen with: its button in a card, the menu in the table. */
export function levelControl(page: Page, label: string, word: string): Locator {
  const { buttons, menu } = levelControls(page, label);
  return buttons.getByRole("button", { name: word, exact: true }).or(menu);
}

/** Puts the area at the level `word`, as the screen size offers it. */
export async function chooseLevel(page: Page, label: string, word: string) {
  const { buttons, menu } = levelControls(page, label);
  await expect(buttons.or(menu)).toBeVisible();
  if (await buttons.isVisible()) {
    await buttons.getByRole("button", { name: word, exact: true }).click();
    return;
  }
  await menu.click();
  await page
    .getByRole("menuitemradio", { name: new RegExp(`^${literal(word)}`) })
    .click();
}

/** The area shows the level `word`. */
export async function expectLevel(page: Page, label: string, word: string) {
  const { buttons, menu } = levelControls(page, label);
  await expect(buttons.or(menu)).toBeVisible();
  if (await buttons.isVisible()) {
    await expect(
      buttons.getByRole("button", { name: word, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    return;
  }
  await expect(menu).toHaveAccessibleName(`${label}: ${word}`);
}
