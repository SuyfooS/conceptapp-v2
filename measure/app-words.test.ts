import { describe, expect, it } from "vitest";
import { appWords, monthWords } from "./app-words";
import { fill } from "./words";

/**
 * The app's words the harness presses and reads, checked in `pnpm check`,
 * so a key renamed in messages/*.json fails here and not only on the next
 * run with the label `measure`.
 */
describe("the app's words the harness reads", () => {
  it("read in both languages, every key the harness presses", () => {
    for (const lang of ["he", "en"] as const) {
      const words = appWords(lang);
      for (const text of [
        words.app.pay.title,
        words.app.pay.close.action,
        words.app.pay.close.done,
        words.app.pay.reopen.action,
        words.app.clock.code.qrLabel,
        words.app.clock.station.lock.open,
        words.app.clock.station.lock.title,
        words.app.clock.station.lock.name,
        words.app.clock.station.lock.submit,
      ]) {
        expect(text.length, lang).toBeGreaterThan(0);
      }
    }
  });

  it("write the month as the pay screen does, inside the words it shows after a close", () => {
    expect(monthWords("2026-10")).toBe("אוקטובר 2026");
    const done = appWords().app.pay.close.done;
    expect(done).toContain("{month}");
    expect(fill(done, { month: monthWords("2026-10") })).toContain(
      "אוקטובר 2026",
    );
  });
});
