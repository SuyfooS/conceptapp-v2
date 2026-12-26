import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PAGE_ID, pagePathPattern } from "@domain/browser-errors";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { PRIVATE } from "../proxy";
import { sourceFiles } from "./boundaries";

// The error log hears the phone (closing the pilot, PR 13). A report names
// the page by its path made a pattern (`pagePathPattern`), which knows no
// list of routes: it keeps a segment that is a word the app's folders could
// have named and makes the rest `:id`. These hold it to the app's own
// pages: every folder's word comes through as it is, every dynamic segment
// filled as the app's links fill it comes out `:id` (but a module's key,
// which names no one), and a new dynamic segment fails here until someone
// says what fills it. And they hold the wiring: both error screens send,
// every page listens (the root layout, once), the page says the release it
// was built from, and /errors stays out of the proxy.

const root = join(__dirname, "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

const UUID = "0b6f5a3e-2d1c-4f8e-9a7b-6c5d4e3f2a1b";

/**
 * What fills each dynamic segment of a page, as the app's links fill it,
 * and whether the pattern keeps it.
 */
const FILLED: Record<string, { samples: string[]; kept: boolean }> = {
  // /me/past/[business]: a business's id.
  business: { samples: [UUID], kept: false },
  conversation: { samples: [UUID], kept: false },
  // /calendar/[event]: an event's id.
  event: { samples: [UUID], kept: false },
  id: { samples: [UUID], kept: false },
  // /departments/[key] (the departments plan's D2c): a department's key,
  // a word like a module's, which names no one.
  key: { samples: ["kitchen", "storeroom"], kept: true },
  // /manage/[module]: a module's key, which names no one.
  module: { samples: ["scheduling", "time_clock"], kept: true },
  order: { samples: [UUID], kept: false },
  person: { samples: [UUID], kept: false },
  place: { samples: [UUID], kept: false },
  // The console's business, by its address: a word, after `businesses`.
  slug: { samples: ["cafe-noa", "bar-hayam"], kept: false },
  // An invite's secret: 43 characters of base64url, and one with neither a
  // digit nor a capital, which only its length gives away.
  token: {
    samples: [randomBytes(32).toString("base64url"), "q".repeat(43)],
    kept: false,
  },
};

/** Each page's segments, from its file: route groups dropped. */
const pages = sourceFiles("app", root)
  .filter((file) => file.endsWith("/page.tsx"))
  .map((file) =>
    file
      .split("/")
      .slice(1, -1)
      .filter((segment) => !/^\(.+\)$/.test(segment)),
  );

const dynamicName = (segment: string) =>
  /^\[(.+)\]$/.exec(segment)?.[1] ?? null;

describe("a page's path as a pattern", () => {
  it("finds the app's pages", () => {
    const paths = pages.map((segments) => `/${segments.join("/")}`);
    expect(paths.length).toBeGreaterThan(100);
    expect(paths).toContain("/team/[person]");
    expect(paths).toContain("/admin/businesses/[slug]/settings");
    expect(paths).toContain("/join/[token]");
  });

  it("knows what fills every dynamic segment of a page", () => {
    const names = new Set(
      pages.flatMap((segments) =>
        segments.flatMap((segment) => dynamicName(segment) ?? []),
      ),
    );
    for (const name of names) {
      expect(
        FILLED[name],
        `[${name}]: say in FILLED what fills it, and check pagePathPattern makes it ${PAGE_ID}`,
      ).toBeDefined();
    }
  });

  it("keeps every folder's word and makes every id :id", () => {
    for (const segments of pages) {
      const samples = Math.max(
        1,
        ...segments.map(
          (segment) => FILLED[dynamicName(segment) ?? ""]?.samples.length ?? 1,
        ),
      );
      for (let n = 0; n < samples; n += 1) {
        const filled: string[] = [];
        const expected: string[] = [];
        for (const segment of segments) {
          const name = dynamicName(segment);
          const fill = name === null ? undefined : FILLED[name];
          if (fill === undefined) {
            filled.push(segment);
            expected.push(segment);
            continue;
          }
          const sample = fill.samples[n % fill.samples.length] ?? "";
          filled.push(sample);
          expected.push(fill.kept ? sample : PAGE_ID);
        }
        const path = `/${filled.join("/")}`;
        expect(pagePathPattern(path), path).toBe(`/${expected.join("/")}`);
      }
    }
  });

  it("finds a business's address only after businesses", () => {
    for (const segments of pages) {
      segments.forEach((segment, at) => {
        if (segment === "[slug]") expect(segments[at - 1]).toBe("businesses");
      });
    }
  });
});

describe("the reports' wiring", () => {
  it("both error screens send the error they show", () => {
    for (const file of ["app/error.tsx", "app/global-error.tsx"]) {
      const source = read(file);
      expect(source, file).toContain(
        'import { reportBrowserError } from "./error-report";',
      );
      expect(source, file).toContain('reportBrowserError("screen", error);');
    }
  });

  it("every page listens, once, from the root layout, before the page", () => {
    const layout = read("app/layout.tsx");
    expect(layout).toContain(
      'import { ErrorListener } from "./error-listener";',
    );
    const listener = layout.indexOf("<ErrorListener />");
    expect(listener).toBeGreaterThan(layout.indexOf("<body"));
    expect(layout.indexOf("<RootMessages>")).toBeGreaterThan(listener);
    expect(layout.split("<ErrorListener />")).toHaveLength(2);
    expect(read("app/error-listener.tsx")).toContain(
      "listenForUncaughtErrors(window, window.location.origin)",
    );
    // Drawn nowhere else, so no page listens twice.
    const drawers = sourceFiles("app", root).filter(
      (file) => /\.tsx$/.test(file) && read(file).includes("<ErrorListener"),
    );
    expect(drawers).toEqual(["app/layout.tsx"]);
  });

  it("the page says the release it was built from, never undefined", () => {
    // Written into the page by the build (next.config.ts's `env`), read by
    // its literal name so the bundle has it.
    expect(read("next.config.ts")).toContain(
      'BUILD_COMMIT: process.env.VERCEL_GIT_COMMIT_SHA ?? ""',
    );
    expect(typeof nextConfig.env?.BUILD_COMMIT).toBe("string");
    expect(read("app/error-report.ts")).toContain(
      "commit: process.env.BUILD_COMMIT,",
    );
    expect(read("app/errors/route.ts")).not.toContain("VERCEL_GIT_COMMIT_SHA");
  });

  it("/errors is reached signed in and out, without the proxy", () => {
    const proxy = read("proxy.ts");
    expect(PRIVATE.some((path) => "/errors".startsWith(path))).toBe(false);
    expect(proxy).not.toContain('"/errors');
  });
});
