import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";
import {
  blocks,
  jobs,
  readRepoFile,
  steps,
  topLevel,
  withoutComments,
} from "./workflows";

/**
 * The test business of a few hundred people (measure/, docs/measure.md)
 * stays where it is made: on the local stack, by measure/'s own scripts.
 * Its ids, fictional numbers and the import's block of Israeli numbers
 * appear nowhere the app, the demo, the migrations or the browser tests
 * read; nothing that reaches a hosted project mentions measure/; the
 * browser tests never pick up a measuring file; and the never-send
 * settings the database job can't see (no auth server runs there) stay as
 * they are.
 */

const root = join(__dirname, "..");

/** The seed's patterns, built from pieces so this file doesn't match itself. */
const PREFIX = ["5ca1e", "300"].join("");
const FICTIONAL = new RegExp(
  ["\\+12(0[1-9]|1[0-2])", "555", "01\\d\\d"].join(""),
);
const IMPORT_BLOCK = new RegExp(
  ["(\\+9725|05)0-?000-?", "6[1-3]\\d\\d"].join(""),
);

const TEXT = /\.(ts|tsx|mts|mjs|js|sql|json|ya?ml|toml|md|sh|css|html)$/;

function files(dir: string): string[] {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      if (entry.name === "node_modules" || entry.name === ".next") return [];
      const path = posix.join(dir, entry.name);
      if (entry.isDirectory()) return files(path);
      return TEXT.test(entry.name) ? [path] : [];
    },
  );
}

/**
 * The root's own code and config (next.config.ts, proxy.ts,
 * playwright.config.ts, package.json, vercel.json…), but the docs that may
 * describe the test business and the lockfile pnpm writes.
 */
const NOT_CODE = new Set([
  "README.md",
  "CLAUDE.md",
  "AGENTS.md",
  "pnpm-lock.yaml",
]);
const rootFiles = readdirSync(root, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() &&
      (TEXT.test(entry.name) || entry.name === ".env.example") &&
      !NOT_CODE.has(entry.name),
  )
  .map((entry) => entry.name);

/** Everything but measure/ itself, the docs that describe it, and this file. */
const elsewhere = [
  ...rootFiles,
  ...[
    "app",
    "packages",
    "modules",
    "e2e",
    "supabase",
    "tooling",
    ".github",
    "public",
    "i18n",
    "messages",
  ].flatMap(files),
].filter((file) => file !== "tooling/measure-guards.test.ts");

describe("the test business stays in measure/", () => {
  it("reads the root's code and config with the folders, the docs aside", () => {
    expect(elsewhere).toEqual(
      expect.arrayContaining([
        "playwright.config.ts",
        "next.config.ts",
        "proxy.ts",
        "package.json",
        "vercel.json",
        "biome.json",
        "tsconfig.json",
        "vitest.config.mts",
        "vitest.db.config.mts",
        ".env.example",
        "app/layout.tsx",
      ]),
    );
    for (const doc of NOT_CODE) expect(elsewhere).not.toContain(doc);
  });

  it("its ids and numbers appear nowhere else", () => {
    const found = elsewhere.flatMap((file) => {
      const text = readFileSync(join(root, file), "utf8");
      return [
        text.includes(PREFIX) ? `${file}: the seed's id prefix` : "",
        FICTIONAL.test(text) ? `${file}: a fictional +1 555-01xx number` : "",
        IMPORT_BLOCK.test(text)
          ? `${file}: the import's block 050-000-61xx to 63xx`
          : "",
      ].filter(Boolean);
    });
    expect(found).toEqual([]);
  });

  it("nothing that reaches a hosted project mentions measure/", () => {
    const hosted = [
      ...files("supabase"),
      ...[
        ".github/workflows/migrate-dev.yml",
        ".github/workflows/migrate-prod.yml",
      ],
    ];
    const found = hosted.filter((file) =>
      /\bmeasure\//.test(readFileSync(join(root, file), "utf8")),
    );
    expect(found).toEqual([]);
  });

  it("CI's workflow never names it: its database job runs the test as one of `pnpm test:db`", () => {
    expect(
      withoutComments(readRepoFile(".github/workflows/ci.yml")),
    ).not.toMatch(/measure/i);
  });

  it("the browser tests never pick up a measuring file", () => {
    expect(
      files("e2e").filter((file) => /\.(measure|run)\.ts$/.test(file)),
    ).toEqual([]);
    expect(readRepoFile("playwright.config.ts")).toMatch(/testDir: "e2e"/);
    const seed = readRepoFile("measure/seed.config.ts");
    expect(seed).not.toMatch(/webServer|baseURL/);
    const scripts = JSON.parse(readRepoFile("package.json")).scripts as Record<
      string,
      string
    >;
    expect(scripts["measure:seed"]).toBe(
      "playwright test --config measure/seed.config.ts --project seed",
    );
    expect(scripts["measure:clean"]).toBe(
      "playwright test --config measure/seed.config.ts --project clean",
    );
    expect(scripts.measure).toBe(
      "playwright test --config measure/playwright.config.ts",
    );
  });

  it("the measuring run has a Playwright config of its own, which keeps no trace", () => {
    const config = readRepoFile("measure/playwright.config.ts");
    expect(config).toMatch(/testDir: "\."/);
    expect(config).toMatch(/testMatch: \/\\\.measure\\\.ts\$\//);
    // No path of the browser tests in it.
    expect(config).not.toMatch(/["'][^"'\n]*e2e[^"'\n]*["']/);
    // Traces and videos keep the sessions' cookies; the artifact is public.
    expect(config).toMatch(/trace: "off"/);
    expect(config).toMatch(/video: "off"/);
    // The recorder rides in the build's own process, the demo door closed.
    expect(config).toContain(
      "--experimental-strip-types --import ./measure/outbound.ts",
    );
    expect(config).toMatch(/DEMO_DOOR: "off"/);
    expect(config).toMatch(/NEXT_TELEMETRY_DISABLED: "1"/);
  });

  it("Node runs the counter and the recorder as they are, so they import nothing local", () => {
    for (const file of ["measure/supabase-counter.ts", "measure/outbound.ts"]) {
      const specifiers = [
        ...readRepoFile(file).matchAll(/\bfrom\s+["']([^"']+)["']/g),
      ].map((match) => match[1] ?? "");
      expect(specifiers.length, file).toBeGreaterThan(0);
      expect(
        specifiers.filter((s) => !s.startsWith("node:")),
        file,
      ).toEqual([]);
    }
  });
});

/** The keys of one `[section]` of config.toml. */
function section(toml: string, name: string): Record<string, string> {
  const lines = toml.split("\n");
  const start = lines.findIndex((line) => line.trim() === `[${name}]`);
  const values: Record<string, string> = {};
  if (start < 0) return values;
  for (const line of lines.slice(start + 1)) {
    if (line.trim().startsWith("[")) break;
    const match = /^\s*([a-z_]+)\s*=\s*(.+?)\s*$/.exec(line);
    if (match?.[1] && match[2]) values[match[1]] = match[2];
  }
  return values;
}

describe("the never-send settings the database job can't see", () => {
  const toml = readRepoFile("supabase/config.toml");

  it("nobody can sign up, so the auth server texts nobody new", () => {
    expect(section(toml, "auth").enable_signup).toBe("false");
  });

  it("every code goes to dev.sms_codes, never to a phone", () => {
    expect(section(toml, "auth.hook.send_sms")).toMatchObject({
      enabled: "true",
      uri: '"pg-functions://postgres/dev/send_sms"',
    });
  });
});

describe("the measuring workflow (.github/workflows/measure.yml)", () => {
  const text = withoutComments(readRepoFile(".github/workflows/measure.yml"));
  const triggers = blocks(topLevel(text, "on"), 2);
  const all = jobs(text);

  it("starts only from the label `measure` on a pull request, or by hand", () => {
    expect(triggers.map((t) => t.key)).toEqual([
      "pull_request",
      "workflow_dispatch",
    ]);
    // Labelled only: a push to the pull request never runs it again.
    expect(triggers[0]?.body).toMatch(/^ {4}types: \[labeled\]$/m);
    expect(triggers[0]?.body.trim().split("\n")).toHaveLength(2);
    expect(text).not.toMatch(
      /^\s*(push|schedule|pull_request_target|workflow_run|issue_comment|release):/m,
    );
    // Another label's run, which does nothing, never cancels a measuring one.
    expect(topLevel(text, "concurrency")).toContain(
      "github.event_name == 'workflow_dispatch' || github.event.label.name == 'measure'",
    );
    // The first job decides, every other one waits for it.
    const [first, ...rest] = all;
    expect(first?.body).toContain(
      "if: github.event_name == 'workflow_dispatch' || github.event.label.name == 'measure'",
    );
    for (const job of rest) {
      expect(job.body, job.key).toMatch(
        new RegExp(`^ {4}needs: ${first?.key}$`, "m"),
      );
    }
  });

  it("reads the code and nothing more, holds no secret, and pins every action", () => {
    expect(topLevel(text, "permissions").trim()).toBe(
      "permissions:\n  contents: read",
    );
    expect(text).not.toMatch(/^\s{4}permissions:/m);
    expect(text).not.toMatch(/secrets\.|github\.token|GITHUB_TOKEN/);
    for (const uses of text.matchAll(/uses: (\S+)/g)) {
      expect(uses[1], uses[0]).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  it("turns nothing on that could reach a phone: no push keys, no cron secret, no push origin, no hiring-file key", () => {
    expect(text).not.toMatch(
      /VAPID|CRON_SECRET|PUSH_TEST_ORIGIN|EMPLOYEE_DATA_KEKS|vapid-keys|employee-data-key/,
    );
  });

  it("builds against the counter with the demo door closed, seeds, measures and always cleans", () => {
    expect(text).toContain(
      'echo "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101" >> "$GITHUB_ENV"',
    );
    expect(text).toMatch(/^ {6}DEMO_DOOR: "off"$/m);
    expect(text).toMatch(/^ {6}NEXT_TELEMETRY_DISABLED: "1"$/m);
    const measure = all.find((job) => job.key === "measure")?.body ?? "";
    const runs = steps(measure).map((step) => /run: (.+)$/m.exec(step)?.[1]);
    expect(runs).toEqual(
      expect.arrayContaining([
        "pnpm build",
        "pnpm measure:seed",
        "pnpm measure",
        "pnpm measure:clean",
      ]),
    );
    const clean = steps(measure).find((step) =>
      step.includes("run: pnpm measure:clean"),
    );
    expect(clean).toMatch(/if: always\(\)/);
  });

  it("uploads the run's results, never Playwright's traces or a session", () => {
    const upload =
      steps(all.find((job) => job.key === "measure")?.body ?? "").find((step) =>
        step.includes("actions/upload-artifact"),
      ) ?? "";
    expect(upload).toContain("measure/out/result.json");
    expect(upload).toContain("measure/out/summary.md");
    expect(upload).not.toMatch(/test-results|run\.json|never-send-start/);
    expect(upload).toMatch(/retention-days: 30/);
  });
});
