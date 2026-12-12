import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * The app's own words the harness presses and reads, from messages/he.json:
 * read as data, so measure/ imports nothing of the app, and checked here,
 * so a renamed key fails at the start of a run, not in the middle of one.
 */

const text = z.string().min(1);

const AppWords = z.object({
  app: z.object({
    pay: z.object({
      title: text,
      close: z.object({ action: text, done: text }),
      reopen: z.object({ action: text }),
    }),
    clock: z.object({
      code: z.object({ qrLabel: text }),
      station: z.object({
        lock: z.object({
          open: text,
          title: text,
          name: text,
          submit: text,
        }),
      }),
      // The circle's names that scan a code, never those that punch at once.
      circle: z.object({ scanIn: text, scanOut: text }),
      // Part 3b's punch: the scan aiming, the code read and sending, the
      // entry recorded on the scan's line, and the clock's toast after it.
      scan: z.object({ aim: text, sending: text, readIn: text }),
      done: z.object({ in: text }),
      // An entry's approval on /clock/team ("אישור השעות של {name}"): part 3a.
      // The hours waiting, and shifts to fix, as Today's clock row says
      // them (F6).
      team: z.object({
        confirm: z.object({ approveLabel: text, title: text }),
        overdue: z.object({ title: text }),
      }),
    }),
    // The builder's shift card, named "משמרת {name}, יום {day} {date}",
    // and its people as a screen reader hears them.
    build: z.object({
      shift: text,
      people: text,
      // Part 3a's writes: the dock's two buttons, what the toast says after
      // each, a published week's wait for "ביטול", a person off a shift, the
      // week's gaps on the week switch ("בחירת שבוע"), and the copy and the
      // fill with their buttons; the shift's sheet closes with "סגירה".
      submit: text,
      close: text,
      saved: text,
      published: text,
      publish: text,
      publishChanges: text,
      hold: z.object({ waiting: text }),
      remove: text,
      gaps: text,
      pickWeek: text,
      openPlaces: text,
      copy: z.object({
        action: text,
        submit: text,
        replace: z.object({ label: text }),
      }),
      fill: z.object({ action: text, submit: text }),
    }),
    availability: z.object({
      weekdays: z.object({
        sun: text,
        mon: text,
        tue: text,
        wed: text,
        thu: text,
        fri: text,
        sat: text,
      }),
    }),
    shifts: z.object({ week: z.object({ next: text }) }),
    chat: z.object({
      conversation: z.object({ older: text, placeholder: text, send: text }),
      announcement: z.object({ readBy: text }),
      // The group's members' heading, a document's recipients' heading, and
      // the line under the audience that says how many it goes to.
      details: z.object({ members: text }),
      documents: z.object({
        page: z.object({ recipients: text }),
        send: z.object({
          toEveryone: text,
          count: text,
          toPerson: text,
          submitPeople: text,
        }),
      }),
    }),
    // The bell on Today, as its name says its count.
    notifications: z.object({ bellCount: text, bellCountMore: text }),
    manage: z.object({
      departments: z.object({ peopleWhere: text, inDepartment: text }),
    }),
    lists: z.object({
      send: z.object({
        kinds: z.object({ role: text, shift: text }),
        roles: z.object({ worker: text }),
        // A shift's choice: "{day} · {start}–{end} · {count} אנשים", and
        // the line when there is none.
        shiftHint: text,
        noShifts: text,
        submit: z.object({ role: text }),
      }),
    }),
    // The import of a list on /team/import (part 3a): the field, the press,
    // and its done card's title and way back; and the press under the
    // team's first 40 members, which says how many more (the heavy pages,
    // step 4).
    team: z.object({
      members: z.object({ showRest: text }),
      import: z.object({
        paste: z.object({ label: text }),
        submit: text,
        done: z.object({ title: text, remove: text, removed: text }),
      }),
    }),
  }),
  // The Home tab's count, as a screen reader hears it.
  ui: z.object({ appShell: z.object({ needsAction: text }) }),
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

/**
 * The text of a message after its last tag, as a name a press looks for:
 * "<ltr>{count}</ltr> מתוך <ltr>{total}</ltr> אישרו שקראו" is "אישרו שקראו".
 */
export function tailOf(message: string): string {
  const at = message.lastIndexOf(">");
  return (at < 0 ? message : message.slice(at + 1)).trim();
}

/** The text of a message up to its first placeholder or tag, as e2e/build-screen.ts reads it. */
export function headOf(message: string): string {
  return message.split(/[<{]/)[0] ?? message;
}
