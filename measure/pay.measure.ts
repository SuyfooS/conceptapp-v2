import { mkdirSync } from "node:fs";
import { measureLoad, messagesFirstKey, PHONE_THROTTLE } from "./collect";
import type { Load } from "./result";
import { outPath, readRunEnv } from "./run-env";
import { payPath, payReady } from "./screens";
import { deviceOf, findingsTo, record, test, widthOf } from "./test";

/**
 * "שעות לשכר" (/clock/pay) at 300 (docs/measure.md; the plan's 2.2, screen
 * 1): this month, which reads last month's closed window too, and last
 * month itself, closed in setup; as the accountant, at the project's width.
 * The warm samples first, the first one photographed; on the phone three
 * more at 4× CPU and slow 4G. Each load's hard failures are kept as soon as
 * it ends, so a sample that fails leaves the ones before it on record, and
 * the last project fails the run on them. The numbers are recorded once
 * every sample of a width is in: a width cut short gets no verdict from
 * fewer samples.
 */

const THROTTLED = 3;

for (const variant of ["this", "last"] as const) {
  test(`/clock/pay, ${variant === "this" ? "this month" : "last month, closed"}, as the accountant`, async ({
    browser,
    run,
    viewers,
    bench,
  }, testInfo) => {
    test.setTimeout(30 * 60_000);
    const state = viewers.accountant;
    if (!state) throw new Error("The accountant did not sign in");
    const month = variant === "this" ? run.thisMonth : run.lastMonth;
    const path = payPath(month);
    const width = widthOf(testInfo);
    const device = deviceOf(testInfo);
    const ready = payReady(width);
    const firstKey = messagesFirstKey();
    const screen = `pay.${variant}`;
    const shot = `screens/${screen}-${width}.png`;
    mkdirSync(outPath("screens"), { recursive: true });

    const warm = readRunEnv(process.env).MEASURE_SAMPLES;
    const samples: Load[] = [];
    for (let i = 1; i <= warm; i += 1) {
      samples.push(
        await measureLoad({
          browser,
          device,
          state,
          path,
          ready,
          kind: "warm",
          sample: i,
          firstKey,
          findingsTo: findingsTo(testInfo, run.run),
          screenshot: i === 1 ? outPath(shot) : null,
        }),
      );
    }
    if (width === "phone") {
      for (let i = 1; i <= THROTTLED; i += 1) {
        samples.push(
          await measureLoad({
            browser,
            device,
            state,
            path,
            ready,
            kind: "throttled",
            sample: warm + i,
            firstKey,
            findingsTo: findingsTo(testInfo, run.run),
            throttle: PHONE_THROTTLE,
          }),
        );
      }
    }

    await record(testInfo, {
      kind: "screen",
      screen,
      path,
      viewer: "accountant",
      width,
      pixels: device.viewport?.width ?? 0,
      benchmark: bench,
      samples,
      screenshot: shot,
    });
  });
}
