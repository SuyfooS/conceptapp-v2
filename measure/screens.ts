import type { Ready } from "./collect";
import type { Width } from "./result";
import { PREFIX } from "./scale/ids";

/**
 * The measured screens: their paths, and what each waits for before it is
 * ready (the plan's 2.2). Part 1b has /clock/pay alone; part 2 adds the
 * rest, each with the write it makes when it opens and how that is put back.
 *
 * /clock/pay writes `payroll.view` when it opens, once a day per person
 * (`NoteView`, app/(app)/clock/pay/note-view.tsx): the first load of the
 * day writes it and the rest find it written. Its request is part of the
 * load, as a person's would be.
 */

export const payPath = (month: string) => `/clock/pay?month=${month}`;

/**
 * Ready when the last person's row is visible and hydrated, in the shape
 * this width draws (app/(app)/clock/pay/pay-view.tsx): the phone's rows
 * open the person's month (`/clock/pay/<id>?month=`), the tablet's choose
 * them beside the list (`&person=<id>`), the desktop's table has a row
 * each. The seed's ids all start with the prefix, so nobody else's row is
 * taken for one, and only the width's own shape is looked through. The
 * month's hero, with its total, comes in the same streamed part.
 */
export function payReady(width: Width): Ready {
  const selector = {
    phone: `a[href^="/clock/pay/${PREFIX}"]`,
    tablet: `a[href*="&person=${PREFIX}"]`,
    desktop: "table tbody tr",
  }[width];
  return { selector, min: 1 };
}
