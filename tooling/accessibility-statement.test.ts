import {
  isCalendarDay,
  STATEMENT_REVIEWED,
  standardClaimsIn,
} from "@domain/accessibility-statement";
import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import he from "../messages/he.json";

/*
 * The accessibility statement's words (closing the pilot, PR 24), in both
 * languages: none of them claims a standard, a level or full accessibility
 * (`STANDARD_CLAIMS` in @domain/accessibility-statement), not even to deny
 * one, until a lawyer says what the law asks; the day it was last reviewed
 * and the ways to reach ConceptApp's team are there. The page drawing them,
 * the date and the contact on it, is app/(public)/accessibility/page.test.ts.
 */

type Tree = { [key: string]: string | Tree };

/** Every leaf as [dotted key, value]. */
function leaves(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[`${prefix}${key}`, value] as [string, string]]
      : leaves(value, `${prefix}${key}.`),
  );
}

const LANGUAGES = [
  ["he", he],
  ["en", en],
] as const;

/** Every sentence the statement and its row on the profile show. */
function statementWords(messages: typeof he): [string, string][] {
  return [
    ...leaves(messages.accessibility as Tree, "accessibility."),
    ...leaves(messages.app.me.accessibility as Tree, "app.me.accessibility."),
    // The team's hours, shown beside its WhatsApp: the help sheet's own.
    ["app.me.help.team.hours", messages.app.me.help.team.hours],
  ];
}

describe("the accessibility statement's words", () => {
  for (const [language, messages] of LANGUAGES) {
    it(`claim no standard, no level and no full accessibility (${language})`, () => {
      const words = statementWords(messages);
      expect(words.length).toBeGreaterThan(20);
      for (const [key, sentence] of words) {
        expect(standardClaimsIn(sentence), key).toEqual([]);
      }
    });

    it(`say when it was last reviewed, and how to reach the team (${language})`, () => {
      const s = messages.accessibility;
      expect(s.reviewed).toContain("{date}");
      // WhatsApp to the number where the site names one, held left to right.
      expect(s.contact.whatsapp).toContain("<ltr>{number}</ltr>");
      expect(s.contact.message.trim()).not.toBe("");
      // From the app, whoever works in a business; with no number, owners.
      expect(s.contact.inApp).toContain(messages.app.me.help.row);
      expect(s.contact.inApp).toContain("ConceptApp");
      expect(s.contact.noNumber).toContain("ConceptApp");
      // What it says it hasn't done: a real screen reader, issues 106 and 105.
      expect(s.notYet.screenReader).toContain("VoiceOver");
      expect(s.notYet.screenReader).toContain("TalkBack");
      expect(s.notYet.swipe).toContain(messages.ui.undoRow.undo);
      expect(s.notYet.months.trim()).not.toBe("");
    });
  }

  it("say it in plain words: no exclamation mark", () => {
    for (const [, messages] of LANGUAGES) {
      for (const [key, sentence] of statementWords(messages)) {
        expect(sentence, key).not.toContain("!");
      }
    }
  });
});

describe("the day it was last reviewed", () => {
  it("is a day of the calendar, and not one still to come", () => {
    expect(isCalendarDay(STATEMENT_REVIEWED)).toBe(true);
    // Today in Israel, where the review is dated, as YYYY-MM-DD.
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
    }).format(new Date());
    expect(isCalendarDay(today)).toBe(true);
    expect(STATEMENT_REVIEWED <= today, today).toBe(true);
  });
});
