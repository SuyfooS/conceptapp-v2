import { describe, expect, it } from "vitest";
import { fill, WORDS } from "./words";

/** Every string of a tree of words, by its dotted key. */
function strings(tree: unknown, at = ""): Map<string, string> {
  const found = new Map<string, string>();
  if (typeof tree === "string") {
    found.set(at, tree);
    return found;
  }
  for (const [key, value] of Object.entries(tree as Record<string, unknown>)) {
    for (const [k, v] of strings(value, at ? `${at}.${key}` : key)) {
      found.set(k, v);
    }
  }
  return found;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("the report's words", () => {
  const he = strings(WORDS.he);
  const en = strings(WORDS.en);

  it("have an English twin of every Hebrew key, with the same placeholders", () => {
    expect([...en.keys()].sort()).toEqual([...he.keys()].sort());
    for (const [key, text] of he) {
      expect(placeholders(en.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });

  it("are plain: Hebrew where it should be, and no exclamation marks", () => {
    for (const [key, text] of he) {
      expect(text, key).not.toContain("!");
      // Only placeholders and units: nothing to say in either language.
      if (
        !/^(ms|kb|mb|verdict|lineNoPhone|summary\.(meta|writeLine|writeDone|writeApart|brokenLine)|screens\.pay)$/.test(
          key,
        )
      ) {
        expect(text, key).toMatch(/[א-ת]/);
      }
    }
    for (const [key, text] of en) expect(text, key).not.toContain("!");
  });

  it("name every check and write the run records", () => {
    for (const check of [
      "guard",
      "guardEnd",
      "counter",
      "outboundSelfCheck",
      "months",
      "snapshots",
      "sms",
      "push",
      "outbound",
      "loads",
    ]) {
      expect(WORDS.he.checks, check).toHaveProperty(check);
    }
    for (const write of ["closeMonth", "pairStation"]) {
      expect(WORDS.he.writes, write).toHaveProperty(write);
    }
  });

  it("give setup's guard and never-send's their own words: never-send's says it was checked again at the end", () => {
    expect(WORDS.he.checks.guardEnd).not.toBe(WORDS.he.checks.guard);
    expect(WORDS.he.checks.guardEnd).toContain("שוב בסוף");
    expect(WORDS.en.checks.guardEnd).toContain("again at the end");
  });

  it("fill their placeholders and leave unknown ones as they are", () => {
    expect(fill("{screen}: {verdicts}.", { screen: "א", verdicts: "ב" })).toBe(
      "א: ב.",
    );
    expect(fill("{a} {b}", { a: 1 })).toBe("1 {b}");
  });
});
