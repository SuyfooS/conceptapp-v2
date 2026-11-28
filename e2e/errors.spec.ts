import he from "../messages/he.json" with { type: "json" };
import { loggedErrors } from "./db";
import { expect, type Request, test } from "./test";

// The error log hears the phone (closing the pilot, PR 13), against the
// served build and the local database: a screen that fails in the browser
// (the gallery's, which fails on request) sends one report to /errors, with
// no referrer and nothing of the address but its path, and one more of its
// row lands in private.app_errors as `browser`, written through PR 12's
// writer. The headers are the ones the page gave the request (`headers()`):
// a keepalive request's full ones may never be reported to the browser's
// tools, so its cookie isn't asked here; that it goes with none
// (`credentials: "omit"`), the route's refusals and the listener are unit
// tests (app/error-report.test.ts, app/errors/route.test.ts).

const SCREEN = "/design/screens/error-boundary";
const MESSAGE = "A failure on request, for the design demo";

const timesLogged = async () =>
  (await loggedErrors("browser", SCREEN)).reduce(
    (sum, row) => sum + row.count,
    0,
  );

test("a screen that fails on the phone sends one report, and the log keeps it", async ({
  page,
}) => {
  const before = await timesLogged();
  const reports: Request[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/errors") reports.push(request);
  });

  // A query the report must leave behind.
  await page.goto(`${SCREEN}?phone=0501234567`);
  const answered = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/errors",
  );
  await page.getByRole("button", { name: he.design.errorDemoAction }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: he.errors.title }),
  ).toBeVisible();

  expect((await answered).status()).toBe(204);
  const [report] = reports;
  expect(report?.method()).toBe("POST");
  expect(JSON.parse(report?.postData() ?? "null")).toEqual({
    source: "screen",
    path: SCREEN,
    message: MESSAGE,
    digest: null,
    // CI's build has no commit (next.config.ts's `env`), so no release.
    release: null,
  });
  expect(report?.headers().referer).toBeUndefined();
  expect(report?.postData()).not.toContain("0501234567");

  await expect.poll(timesLogged, { timeout: 10_000 }).toBe(before + 1);
  const rows = await loggedErrors("browser", SCREEN);
  expect(rows.map((row) => row.message)).toContain(MESSAGE);
  // Still the one report, the row written.
  expect(reports).toHaveLength(1);
});
