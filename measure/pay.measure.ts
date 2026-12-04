import { measureScreen } from "./screen-run";
import { PAY_SCREENS } from "./screens";
import { test } from "./test";

/**
 * "שעות לשכר" (/clock/pay) at 300 (docs/measure.md; the plan's 2.2, screen
 * 1): this month, which reads last month's closed window too, as the
 * accountant at every width; last month itself, closed in setup, on the
 * tablet and the desktop; and this month as the owner, on the desktop. One
 * sample a width, the phone's at 4× CPU and slow 4G (./screens.ts,
 * `samplesOf`: a load of tens of seconds at 300, 44 s in part 1b and 51 to
 * 68 s in run 46235220229, is past every band many times over, and the run
 * must fit its 45 minutes). The desktop's press opens the last
 * person's month in its sheet; the tablet's (fix F3) presses the last row
 * of the list and waits until the column beside it names that person. Each load's hard failures are kept as soon
 * as it ends; the numbers are recorded once every sample of a width is in.
 */

for (const spec of PAY_SCREENS) {
  test(`/clock/pay, ${spec.key}, as the ${spec.viewer}`, async ({
    browser,
    run,
    viewers,
    bench,
  }, testInfo) => {
    await measureScreen(spec, { browser, run, viewers, bench }, testInfo);
  });
}
