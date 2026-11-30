import { devices } from "@playwright/test";

/**
 * The run's three devices, at the browser tests' widths (390, 820, 1440):
 * the projects' `use` in playwright.config.ts, and the phone a worker
 * punches with in part 3b's clock project, whose own device is the
 * station's desktop.
 */

export const PHONE = {
  ...devices["Pixel 7"],
  viewport: { width: 390, height: 844 },
};

export const TABLET = {
  ...devices["Desktop Chrome"],
  viewport: { width: 820, height: 1180 },
};

export const DESKTOP = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1440, height: 900 },
};
