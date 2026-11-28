import { describe, expect, it } from "vitest";
import {
  isCalendarDay,
  STANDARD_CLAIMS,
  STATEMENT_REVIEWED,
  standardClaimsIn,
} from "./accessibility-statement";

describe("standardClaimsIn", () => {
  it("finds every phrase on the list in a sentence that uses it", () => {
    for (const phrase of STANDARD_CLAIMS) {
      expect(standardClaimsIn(`יש כאן ${phrase} באמצע.`), phrase).toContain(
        phrase,
      );
      expect(standardClaimsIn(`${phrase}`), phrase).toContain(phrase);
    }
  });

  it("names a standard, a level and a claim, as people write them", () => {
    expect(standardClaimsIn("האתר עומד בתקן הישראלי ת״י 5568.")).toEqual([
      "תקן",
      'ת"י',
      "5568",
      "עומד",
    ]);
    expect(standardClaimsIn("האפליקציה נגישה לחלוטין")).toEqual(["לחלוטין"]);
    expect(standardClaimsIn("תואמת לרמה AA של WCAG 2.1")).toEqual([
      "wcag",
      "aa",
      "רמה a",
      "תואמת",
    ]);
    expect(
      standardClaimsIn("The app is fully accessible and WCAG 2.2 compliant."),
    ).toEqual(["wcag", "compliant", "fully"]);
    expect(standardClaimsIn("It conforms to Section 508.")).toEqual([
      "508",
      "conforms",
    ]);
  });

  it("finds the forms a final letter changes, and the twins of each claim", () => {
    for (const [sentence, claims] of [
      ["לפי תקני הנגישות", ["תקני"]],
      ["האתר תקני", ["תקני"]],
      ["האפליקציה מוסמכת לנגישות", ["מוסמכת"]],
      ["המסכים תואמות להנחיות", ["הנחיות", "תואמות"]],
      ["האפליקציה נגישה לכולם", ["נגישה לכולם"]],
      ["המסכים נגישים לכל אחד", ["נגישים לכל"]],
      ["האפליקציה הונגשה בהתאם לדרישות החוק", ["דרישות", "בהתאם ל", "הונגש"]],
      ["האפליקציה עונה על דרישות הנגישות", ["דרישות"]],
      ["האתר מונגש בהתאם לחוק", ["בהתאם ל", "מונגש"]],
      ["ברמה A", ["רמה a"]],
      [
        "The app meets the accessibility requirements.",
        ["meets the", "requirements"],
      ],
      [
        "The app meets the law's requirements and offers full accessibility to everyone.",
        ["meets the", "requirements", "full accessibility"],
      ],
      [
        "The app is approved and completely accessible.",
        ["approved", "completely"],
      ],
      ["It is entirely accessible, in full.", ["entirely", "in full"]],
      ["Screens accessible to all, and to everyone.", ["accessible to all"]],
      ["Accessible to everyone.", ["accessible to everyone"]],
      ["Made in accordance with the law.", ["accordance"]],
      ["Level A of the guidelines.", ["guidelines", "level a"]],
      ["תאימות מלאה", ["תאימות"]],
      ["האפליקציה בתאימות מלאה להנחיות הנגישות", ["הנחיות", "תאימות"]],
      ["האפליקציה פועלת לפי הנחיות הנגישות", ["הנחיות"]],
      ["It adheres to them.", ["adheres"]],
      [
        "The app adheres to the accessibility guidelines.",
        ["guidelines", "adheres"],
      ],
      ["We adhere to each guideline.", ["guideline", "adhere"]],
      [
        "Built in line with the Israeli guidelines, version 2.1.",
        ["guidelines", "in line with"],
      ],
      ["The app meets accessibility guidelines.", ["guidelines"]],
    ] as const) {
      expect(standardClaimsIn(sentence), sentence).toEqual(claims);
    }
  });

  it("finds a claim written close up to a version or a number", () => {
    for (const [sentence, claims] of [
      ["WCAG2.1", ["wcag"]],
      ["Built to WCAG2.2", ["wcag"]],
      ["IS5568", ["5568"]],
      ["לפי ת״י5568", ['ת"י', "5568"]],
      ["Section508", ["508"]],
      ["EN301 549", ["301 549"]],
      ["AA2.1", ["aa"]],
      ["100%", ["100%"]],
    ] as const) {
      expect(standardClaimsIn(sentence), sentence).toEqual(claims);
    }
  });

  it("finds a Hebrew phrase behind a word's prefixes", () => {
    expect(standardClaimsIn("לפי התקן")).toEqual(["תקן"]);
    expect(standardClaimsIn("אפליקציה שעומדת בדרישות")).toEqual([
      "עומד",
      "דרישות",
    ]);
    expect(standardClaimsIn("ובמלואה")).toEqual(["במלואה"]);
  });

  it("reads one kind of quote, a dash as a space, and one space", () => {
    expect(standardClaimsIn('לפי ת"י')).toEqual(['ת"י']);
    expect(standardClaimsIn("לפי ת״י")).toEqual(['ת"י']);
    expect(standardClaimsIn("לפי ת''י")).toEqual(['ת"י']);
    expect(standardClaimsIn("לפי ת׳׳י")).toEqual(['ת"י']);
    expect(standardClaimsIn("נגישות\n  מלאה")).toEqual(["נגישות מלאה"]);
    expect(standardClaimsIn("EN 301   549")).toEqual(["301 549"]);
    expect(standardClaimsIn("EN-301-549")).toEqual(["301 549"]);
    expect(standardClaimsIn("EN 301–549")).toEqual(["301 549"]);
  });

  it("finds a Latin phrase only where no letter goes on from its letters, and no digit from its digits", () => {
    expect(standardClaimsIn("We checked it carefully.")).toEqual([]);
    expect(standardClaimsIn("Isaac adapts the layout.")).toEqual([]);
    expect(standardClaimsIn("Standardised tests, 15080 pixels.")).toEqual([]);
    expect(standardClaimsIn("Adherent, and 55680 or 25508 of them.")).toEqual(
      [],
    );
    expect(standardClaimsIn("FULLY")).toEqual(["fully"]);
    expect(standardClaimsIn("(AA)")).toEqual(["aa"]);
  });

  it("leaves an honest sentence alone, and an installation is no standard", () => {
    expect(
      standardClaimsIn(
        "עוד לא בדקנו עם קורא מסך אמיתי. התקנת האפליקציה ממסך הבית, וההתקנה שלה.",
      ),
    ).toEqual([]);
    expect(
      standardClaimsIn(
        "We haven't tried a real screen reader yet; what the law asks is being worked on.",
      ),
    ).toEqual([]);
    // "meets" only as "meets the": a new worker still meets their screens.
    expect(
      standardClaimsIn(
        "The screens a new worker meets on their first day, VoiceOver ו-TalkBack.",
      ),
    ).toEqual([]);
  });

  it("reads past Hebrew's ordinary words for fix, suitable and at your service", () => {
    for (const sentence of [
      "עוד צריך לתקן את זה",
      "צריך לתקן אותו, ואחר כך לתקן אותם",
      "אנחנו מתקנים כל מה שנמצא",
      "נתקן את זה בהקדם, והצוות יתקן ויבדוק",
      "מה שתתקן או אתקן, ומי שמתקן",
      "בדרכים מתאימות",
      "הצוות עומד לרשותכם",
      "הצוות של ConceptApp עומדת לרשותך, והם עומדים לרשות כולם",
    ]) {
      expect(standardClaimsIn(sentence), sentence).toEqual([]);
    }
  });

  it("still finds the claim beside them, and 'לתקן' without its object", () => {
    expect(standardClaimsIn("האפליקציה מותאמת לתקן הישראלי")).toEqual(["תקן"]);
    expect(standardClaimsIn("עוד צריך לתקן.")).toEqual(["תקן"]);
    expect(standardClaimsIn("לתקן אתרי האינטרנט")).toEqual(["תקן"]);
    expect(standardClaimsIn("פטורה מתקנות הנגישות")).toEqual(["תקנות"]);
    expect(standardClaimsIn("נתקן את זה, והאפליקציה עומדת בתקן")).toEqual([
      "תקן",
      "עומד",
    ]);
    expect(standardClaimsIn("עומד לרשותכם ועומד בדרישות")).toEqual([
      "עומד",
      "דרישות",
    ]);
    expect(standardClaimsIn("בדיקות מתאימות, בתאימות מלאה")).toEqual([
      "תאימות",
    ]);
  });
});

describe("isCalendarDay", () => {
  it("takes a day of the calendar as YYYY-MM-DD", () => {
    expect(isCalendarDay("2026-11-28")).toBe(true);
    expect(isCalendarDay("2028-02-29")).toBe(true);
  });

  it("refuses a day that isn't, or another shape", () => {
    for (const day of [
      "2026-02-30",
      "2027-02-29",
      "2026-13-01",
      "2026-11-28T00:00:00Z",
      "28.11.2026",
      "2026-1-5",
      "",
    ]) {
      expect(isCalendarDay(day), day).toBe(false);
    }
  });

  it("holds the statement's own date", () => {
    expect(isCalendarDay(STATEMENT_REVIEWED)).toBe(true);
  });
});
