/**
 * The accessibility statement at /accessibility (closing the pilot, PR 24):
 * what was checked, what is known not to be done yet, the day it was last
 * reviewed, and how to reach ConceptApp's team. Until a lawyer says what the
 * law asks of the app, it claims no compliance with anything: its words never
 * name a standard or a level of one, never say the app meets a rule, and
 * never call it fully accessible, not even to say it isn't
 * (`STANDARD_CLAIMS`; tooling/accessibility-statement.test.ts reads every
 * sentence of it, in Hebrew and in English).
 */

/**
 * Where it is: public, outside the app's frame, the same signed in or out
 * (outside proxy.ts's matcher), and linked from the profile.
 */
export const STATEMENT_PATH = "/accessibility";

/**
 * The day the statement was last reviewed against the app, as an ISO date.
 * A new review is a new date here, by PR, with what it found in the words.
 */
export const STATEMENT_REVIEWED = "2026-11-28";

/**
 * What the statement never says, in either language. A phrase with a Hebrew
 * letter is found anywhere, a word's prefixes included ("בתקן", "שעומדת");
 * any other only where no letter goes on from its letters and no digit from
 * its digits ("AA" but not "Isaac", "fully" but not "carefully", "508" but
 * not "15080"), so "WCAG2.1" and "IS5568" are found and each English form is
 * listed. Hebrew's final letters stay as they are written, so "תקן" isn't
 * "התקנה": every form a final letter changes is listed ("תקני", "מוסמכת",
 * "תואמות", "לכולם"). English "meets" is listed only as "meets the", since a
 * new worker meets their first screens. A few ordinary Hebrew words that hold
 * a phrase are read past first (`ORDINARY`).
 */
export const STANDARD_CLAIMS = [
  // A standard, a regulation or guidelines, named.
  "תקן",
  "תקנים",
  "תקני",
  "תקנות",
  'ת"י',
  "5568",
  "הנחיות",
  "wcag",
  "standard",
  "standards",
  "regulation",
  "regulations",
  "guideline",
  "guidelines",
  "508",
  "301 549",
  "ada",
  // A level of one.
  "aa",
  "aaa",
  "level a",
  "רמה a",
  "רמת a",
  // Meeting a rule, or being approved for it.
  "עומד",
  "תואם",
  "תואמת",
  "תואמים",
  "תואמות",
  "תאימות",
  "דרישות",
  "בהתאם ל",
  "מאושר",
  "מוסמך",
  "מוסמכת",
  "מוסמכים",
  "מוסמכות",
  "הונגש",
  "מונגש",
  "compliant",
  "compliance",
  "complies",
  "comply",
  "conform",
  "conforms",
  "conformance",
  "conformant",
  "adhere",
  "adheres",
  "adherence",
  "in line with",
  "meets the",
  "meet the",
  "requirements",
  "accordance",
  "approved",
  "certified",
  "certification",
  // Accessible in full, or to everyone.
  "לחלוטין",
  "במלואה",
  "במלואו",
  "באופן מלא",
  "נגישות מלאה",
  "לגמרי",
  "נגישה לכל",
  "נגיש לכל",
  "נגישים לכל",
  "נגישה לכולם",
  "נגיש לכולם",
  "נגישים לכולם",
  "fully",
  "full accessibility",
  "completely",
  "entirely",
  "in full",
  "accessible to all",
  "accessible to everyone",
  "100%",
] as const;

const HEBREW = /[֐-׿]/;

/**
 * Text as the phrases are matched: one kind of quote (two apostrophes are
 * one double quote), lower case, a dash read as a space ("EN-301-549"), and
 * one space.
 */
function plain(text: string): string {
  return text
    .replace(/[״“”„]/g, '"')
    .replace(/[׳‘’]/g, "'")
    .replace(/''/g, '"')
    .toLowerCase()
    .replace(/[-‐‑‒–—―־]/g, " ")
    .replace(/\s+/g, " ");
}

/**
 * Ordinary Hebrew words that hold a phrase's letters, read as a space before
 * the phrases are matched (in plain text): "fix" in the future ("נתקן",
 * "יתקן", "תתקן", "אתקן") and the present ("מתקן", "מתקנים"), and "לתקן"
 * only with its object ("לתקן את", "לתקן אותו"), since alone it is also "to
 * the standard"; "suitable" ("מתאימות"); and "at your service" ("עומד
 * לרשותכם"). "מתקן" and "מתקנים" are read as "fix" though they may also be
 * "from a standard"; "מתקנות" stays a claim, as "from the regulations".
 */
const ORDINARY =
  /[אנית]תקן|מתקן|מתקנים|לתקן (?:את|אות[והםן])(?![א-ת])|מתאימות|עומד(?:ת|ים|ות)? לרשות/g;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * What may not stand beside a Latin phrase's first or last character: a
 * letter beside a letter, a digit beside a digit, nothing beside anything
 * else ("%").
 */
function edge(character: string, side: "before" | "after"): string {
  let kind = "";
  if (/[a-z]/.test(character)) kind = "[a-z]";
  else if (/\d/.test(character)) kind = "\\d";
  if (kind === "") return "";
  return side === "before" ? `(?<!${kind})` : `(?!${kind})`;
}

/** Whether `text` (already plain) has `phrase` as the statement's rule finds it. */
function has(text: string, phrase: string): boolean {
  const wanted = plain(phrase);
  if (HEBREW.test(wanted)) return text.includes(wanted);
  const first = edge(wanted.charAt(0), "before");
  const last = edge(wanted.charAt(wanted.length - 1), "after");
  return new RegExp(`${first}${escaped(wanted)}${last}`).test(text);
}

/** The phrases of `STANDARD_CLAIMS` that `text` uses, in the list's order. */
export function standardClaimsIn(text: string): string[] {
  const shown = plain(text).replace(ORDINARY, " ");
  return STANDARD_CLAIMS.filter((phrase) => has(shown, phrase));
}

/**
 * Whether `date` is a day of the calendar written as `YYYY-MM-DD` (not
 * 2026-02-30), as `STATEMENT_REVIEWED` must be.
 */
export function isCalendarDay(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(date);
}
