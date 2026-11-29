import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * The app's own words the harness presses and reads, from messages/he.json:
 * read as data, so measure/ imports nothing of the app, and checked here,
 * so a renamed key fails at the start of a run, not in the middle of one.
 */

const AppWords = z.object({
  app: z.object({
    pay: z.object({
      title: z.string(),
      close: z.object({ action: z.string(), done: z.string() }),
      reopen: z.object({ action: z.string() }),
    }),
    clock: z.object({
      code: z.object({ qrLabel: z.string() }),
      station: z.object({
        lock: z.object({
          open: z.string(),
          title: z.string(),
          name: z.string(),
          submit: z.string(),
        }),
      }),
    }),
  }),
});

export type AppWords = z.infer<typeof AppWords>;

/** messages/he.json, or its English twin for the report's English line. */
export function appWords(lang: "he" | "en" = "he"): AppWords {
  return AppWords.parse(
    JSON.parse(
      readFileSync(join(__dirname, "..", "messages", `${lang}.json`), "utf8"),
    ),
  );
}

/** A month in words, as the pay screen writes it: "אוקטובר 2026". */
export function monthWords(month: string): string {
  return new Intl.DateTimeFormat("he", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-15T12:00:00Z`));
}
