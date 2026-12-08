import { NextIntlClientProvider, useTranslations } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import he from "@/messages/he.json";
import type { ShiftWords } from "./(app)/schedule/shifts/shift-text";
import { useLeaves } from "./leaves";

/** A word read both ways, side by side, as a screen would draw it. */
function Both() {
  const leaves = useLeaves("app.shifts", ["former", "nobody"]);
  const whole = useTranslations("app.shifts");
  return createElement(
    "p",
    null,
    `${leaves("former")}|${whole("former")}|${leaves("nobody")}|${whole("nobody")}`,
  );
}

const drawn = (locale: "he" | "en", messages: typeof he) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      messages,
      timeZone: "Asia/Jerusalem",
      // biome-ignore lint/correctness/noChildrenProp: createElement in a .ts test, whose props must hold the provider's children
      children: createElement(Both),
    }),
  );

/** Never run: tsc reads these calls in `pnpm check`. */
function useTypeCases(takeWhole: (t: ShiftWords["shifts"]) => void) {
  const team = useLeaves("app.team", ["noName"]);
  team("noName");
  // @ts-expect-error a word of the namespace not named in the list
  team("title");
  // @ts-expect-error not a word of the namespace
  useLeaves("app.team", ["notAWord"]);
  // @ts-expect-error a part of the namespace, not one word
  useLeaves("app.team", ["roles"]);
  // @ts-expect-error a few words can't stand for the whole namespace
  takeWhole(useLeaves("app.shifts", ["former"]));
}

// Fix F8: a screen names the few words it reads of a namespace whose rest it
// doesn't draw, so only those reach the browser. Over the whole tree, as on
// /design and here, the words are the same ones.
describe("useLeaves", () => {
  it("reads what useTranslations reads, in both languages", () => {
    for (const [locale, messages] of [
      ["he", he],
      ["en", en],
    ] as const) {
      const [a, b, c, d] = drawn(locale, messages)
        .replace(/^<p>|<\/p>$/g, "")
        .split("|");
      expect(a).toBe(messages.app.shifts.former);
      expect(b).toBe(a);
      expect(c).toBe(messages.app.shifts.nobody);
      expect(d).toBe(c);
    }
  });

  it("holds its calls to the words it names", () => {
    expect(useTypeCases).toBeTypeOf("function");
  });
});
