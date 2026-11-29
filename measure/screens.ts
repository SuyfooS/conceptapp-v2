import type { Ready } from "./collect";
import type { Width } from "./result";
import { PREFIX } from "./scale/ids";

/**
 * The measured screens: their paths, and what each waits for before it is
 * ready (the plan's 2.2). Part 1b has /clock/pay alone; part 2 adds the
 * rest, each with the write it makes when it opens and how that is put back.
 *
 * /clock/pay writes `payroll.view` when it opens, once a day per person
 * (`NoteView`, app/(app)/clock/pay/note-view.tsx): its server action is
 * sent from an effect on every mount, and the server writes the first of
 * the day. Each load waits for it to be answered and counts its calls apart
 * from the render's (`actions`, `splitAtAction` in ./collect.ts), as a
 * person's load would make it.
 */

export const payPath = (month: string) => `/clock/pay?month=${month}`;

/**
 * Ready when the last person's row is visible and committed, in the shape
 * this width draws (app/(app)/clock/pay/pay-view.tsx): the phone's rows
 * open the person's month (`/clock/pay/<id>?month=`), the tablet's choose
 * them beside the list (`&person=<id>`), the desktop's table has a row
 * each. The phone's and the tablet's carry the seed's prefix, so nobody
 * else's row is taken for one; the desktop's rows carry no id (each opens a
 * sheet), and the table holds the business's own people alone. Only the
 * width's own shape is looked through. The month's hero, with its total,
 * comes in the same streamed part.
 */
export function payReady(width: Width): Ready {
  const selector = {
    phone: `a[href^="/clock/pay/${PREFIX}"]`,
    tablet: `a[href*="&person=${PREFIX}"]`,
    desktop: "table tbody tr",
  }[width];
  return { selector, min: 1, actions: 1 };
}
