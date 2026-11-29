import { measureRefresh, measureScreen } from "./screen-run";
import { OTHER_SCREENS } from "./screens";
import { test } from "./test";

/**
 * The plan's screens 2 to 20 at the project's width, and /schedule/swaps
 * once on the desktop, then the other viewers' /me (docs/measure.md; the
 * plan's 2.2), in its order, one test each, as ./screens.ts declares them:
 * the viewer, the ready element, the server actions it sends once up, the
 * one interaction, what it writes when it opens and how that is put back,
 * and its samples. A screen not measured at this width passes with
 * nothing; one the width's time would not hold is skipped, and the page
 * says so. Last, on the desktop alone, the shift change: Today as the
 * shift lead with the session due for refresh (part 2b).
 */

for (const spec of OTHER_SCREENS) {
  test(`${spec.key}, as the ${spec.viewer}`, async ({
    browser,
    run,
    viewers,
    bench,
  }, testInfo) => {
    await measureScreen(spec, { browser, run, viewers, bench }, testInfo);
  });
}

test("a shift change: Today as the shift lead, the session due for refresh", async ({
  browser,
  run,
}, testInfo) => {
  await measureRefresh({ browser, run }, testInfo);
});
