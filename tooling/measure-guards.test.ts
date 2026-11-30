import { existsSync, readdirSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";
import { inPart, PART_PROJECTS, PARTS } from "../measure/part";
import {
  blocks,
  jobs,
  readRepoFile,
  stepName,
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

/**
 * The files Node runs by itself, their types stripped (the counter, the
 * outbound recorder, and part 2b's reader of the database's log, which the
 * workflow runs): no tsconfig alias and no relative import reaches them.
 */
const NODE_RUN = [
  "measure/supabase-counter.ts",
  "measure/outbound.ts",
  "measure/database-log.ts",
];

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

  it("counts the budget from the run's start, set once beside the run id, which no workflow sets", () => {
    const config = readRepoFile("measure/playwright.config.ts");
    const first =
      /^if \(!process\.env\.MEASURE_RUN_ID\) \{\n([\s\S]*?)^\}$/m.exec(
        config,
      )?.[1] ?? "";
    expect(first).toMatch(/^ {2}process\.env\.MEASURE_RUN_ID = /m);
    // Without it no width has a deadline, and no screen is ever left out.
    expect(first).toMatch(
      /^ {2}process\.env\.MEASURE_STARTED_AT = String\(Date\.now\(\)\);$/m,
    );
    // A workflow that set the run id would skip that block, its start too.
    expect(
      withoutComments(readRepoFile(".github/workflows/measure.yml")),
    ).not.toMatch(/MEASURE_(RUN_ID|STARTED_AT)/);
  });

  it("serves the build with nothing for notifications on the phone, whatever .env.local holds", () => {
    const config = readRepoFile("measure/playwright.config.ts");
    const app = config.slice(config.indexOf('name: "app",'));
    expect(app).toContain("env: {");
    // Set and empty: Next never overrides a variable already set, and the
    // app takes "" as unset (packages/db/push/env.ts).
    for (const name of [
      "VAPID_PUBLIC_KEY",
      "VAPID_PRIVATE_KEY",
      "VAPID_SUBJECT",
      "CRON_SECRET",
      "PUSH_TEST_ORIGIN",
    ]) {
      expect(app, name).toMatch(new RegExp(`^ {8}${name}: "",$`, "m"));
    }
  });

  it("moves .env.local aside on a machine before the build, and back after the clean", () => {
    const doc = readRepoFile("docs/measure.md");
    const local = doc.slice(doc.indexOf("### איך מריצים אותה במחשב עם Docker"));
    const block = /```\n([^`]*?\npnpm build\n[^`]*?)```/.exec(local)?.[1] ?? "";
    const lines = block.split("\n");
    const aside = lines.indexOf("Rename-Item .env.local .env.local.measure");
    const back = lines.indexOf("Rename-Item .env.local.measure .env.local");
    expect(aside).toBeGreaterThanOrEqual(0);
    expect(aside).toBeLessThan(lines.indexOf("pnpm build"));
    expect(back).toBeGreaterThan(lines.indexOf("pnpm measure:clean"));
  });

  it("is built with telemetry off on a machine too, as docs/measure.md tells it", () => {
    const doc = readRepoFile("docs/measure.md");
    const local = doc.slice(doc.indexOf("### איך מריצים אותה במחשב עם Docker"));
    const block = /```\n([^`]*?\npnpm build\n[^`]*?)```/.exec(local)?.[1] ?? "";
    const lines = block.split("\n");
    const build = lines.indexOf("pnpm build");
    expect(build).toBeGreaterThan(0);
    for (const setting of [
      '$env:NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:3101"',
      '$env:DEMO_DOOR="off"',
      '$env:NEXT_TELEMETRY_DISABLED="1"',
    ]) {
      const at = lines.indexOf(setting);
      expect(at, setting).toBeGreaterThanOrEqual(0);
      expect(at, setting).toBeLessThan(build);
    }
  });

  it("Node runs the counter, the recorder and the database's log reader as they are, so they import nothing local", () => {
    for (const file of NODE_RUN) {
      const source = readRepoFile(file);
      const specifiers = [
        ...source.matchAll(/\bfrom\s+["']([^"']+)["']/g),
        // A side-effect import, and a dynamic one by its literal.
        ...source.matchAll(/\bimport\s*["']([^"']+)["']/g),
        ...source.matchAll(/\bimport\s*\(\s*["'`]([^"'`]+)["'`]/g),
      ].map((match) => match[1] ?? "");
      expect(specifiers.length, file).toBeGreaterThan(0);
      expect(
        specifiers.filter((s) => !s.startsWith("node:")),
        file,
      ).toEqual([]);
      // A dynamic import of anything but a `node:` literal, or a require.
      expect(source, file).not.toMatch(/\bimport\s*\(\s*(?!["'`]node:)/);
      expect(source, file).not.toMatch(/\brequire\s*\(/);
    }
  });

  it("Node can strip their types: no enum, namespace or parameter property", () => {
    // What `node --experimental-strip-types` does to a file, without running it.
    const { stripTypeScriptTypes } = nodeModule as unknown as {
      stripTypeScriptTypes?: (code: string) => string;
    };
    expect(typeof stripTypeScriptTypes).toBe("function");
    for (const file of NODE_RUN) {
      expect(
        () => stripTypeScriptTypes?.(readRepoFile(file)),
        file,
      ).not.toThrow();
    }
    // And it refuses what it can't strip, so the check above means something.
    expect(() =>
      stripTypeScriptTypes?.("enum Side { Server, Browser }\n"),
    ).toThrow();
  });
});

type Project = {
  name: string;
  testMatch: string;
  teardown: string | null;
  dependencies: string[] | null;
};

/** The run's projects as measure/playwright.config.ts writes them, one `{ name: "…", … }` each. */
function projectsOf(config: string): Project[] {
  const list =
    /^ {2}projects: \[\n([\s\S]*?)^ {2}\](?:\.filter\([^\n]*\))?,$/m.exec(
      config,
    )?.[1] ?? "";
  return [...list.matchAll(/^ {4}\{\n([\s\S]*?)^ {4}\},$/gm)].map((match) => {
    const body = match[1] ?? "";
    const dependencies = /dependencies: \[([^\]]*)\]/.exec(body)?.[1];
    return {
      name: /name: "([^"]+)"/.exec(body)?.[1] ?? "",
      testMatch: /testMatch: \/(.+)\/,$/m.exec(body)?.[1] ?? "",
      teardown: /teardown: "([^"]+)"/.exec(body)?.[1] ?? null,
      dependencies:
        dependencies === undefined
          ? null
          : dependencies
              .split(",")
              .map((name) => name.trim().replace(/"/g, ""))
              .filter(Boolean),
    };
  });
}

describe("the never-send checks run last and fail the run (measure/never-send.measure.ts)", () => {
  const projects = projectsOf(readRepoFile("measure/playwright.config.ts"));
  const project = (name: string) => projects.find((p) => p.name === name);

  it("reads every project the config has, however it is written", () => {
    const config = readRepoFile("measure/playwright.config.ts");
    const list =
      /^ {2}projects: \[\n([\s\S]*?)^ {2}\](?:\.filter\([^\n]*\))?,$/m.exec(
        config,
      )?.[1] ?? "";
    // A project on one line would escape the parser: counted by its name.
    expect([...list.matchAll(/\bname: "/g)]).toHaveLength(projects.length);
    expect(
      projectsOf(`  projects: [\n    { name: "x", use: phone },\n  ],`),
    ).toEqual([]);
  });

  it("measures each width on setup alone, so a width that fails never skips the others", () => {
    for (const name of ["phone", "tablet", "desktop"]) {
      expect(project(name)?.dependencies, name).toEqual(["setup"]);
      // Both specs of the screens, and neither setup's nor never-send's:
      // a spec no width took would leave its screens off the page unsaid.
      const match = new RegExp(project(name)?.testMatch ?? "^$");
      for (const spec of ["pay.measure.ts", "screens.measure.ts"]) {
        expect(match.test(spec), `${name}: ${spec}`).toBe(true);
      }
      for (const spec of ["setup.measure.ts", "never-send.measure.ts"]) {
        expect(match.test(spec), `${name}: ${spec}`).toBe(false);
      }
    }
    // The writes change what the screens read: after every width, by the
    // one worker's order (listed after them, as the next test pins), and on
    // setup alone, so a screen that fails on the desktop never skips them.
    expect(project("writes")?.dependencies).toEqual(["setup"]);
    // Part 3b's three, each on setup alone and its own spec only, the
    // clock's punches last: they are what the other two would read.
    for (const [name, spec] of [
      ["database", "db.measure.ts"],
      ["bursts", "burst.measure.ts"],
      ["clock", "clock.measure.ts"],
    ] as const) {
      expect(project(name)?.dependencies, name).toEqual(["setup"]);
      const match = new RegExp(project(name)?.testMatch ?? "^$");
      expect(match.test(spec), name).toBe(true);
      for (const other of [
        "setup.measure.ts",
        "never-send.measure.ts",
        "pay.measure.ts",
        "screens.measure.ts",
        "writes.measure.ts",
        "db.measure.ts",
        "burst.measure.ts",
        "clock.measure.ts",
      ].filter((one) => one !== spec)) {
        expect(match.test(other), `${name}: ${other}`).toBe(false);
      }
    }
    const at = (name: string) => projects.findIndex((p) => p.name === name);
    expect(at("database")).toBeLessThan(at("bursts"));
    expect(at("bursts")).toBeLessThan(at("clock"));
    expect(projects.findIndex((p) => p.name === "writes")).toBeGreaterThan(
      projects.findIndex((p) => p.name === "desktop"),
    );
    // One worker takes the widths' tests in turn, in the config's order.
    const config = readRepoFile("measure/playwright.config.ts");
    expect(config).toMatch(/^ {2}workers: 1,$/m);
    expect(config).toMatch(/^ {2}fullyParallel: false,$/m);
    // And a `--workers` flag, which overrides the config's, fails every
    // worker at run time: an automatic worker fixture, whatever its tests use.
    const fixtures = readRepoFile("measure/test.ts");
    expect(fixtures).toMatch(
      /oneWorker: \[\n(\s*\/\/.*\n)*\s*async \(\{\}, use, workerInfo\) => \{\n\s*oneLoadAtATime\(workerInfo\.config\.workers\);\n\s*await use\(undefined\);\n\s*\},\n\s*\{ scope: "worker", auto: true \},\n\s*\],/,
    );
  });

  it("are setup's teardown, so they run after every other project, after a failure too", () => {
    expect(projects.map((p) => p.name)).toEqual([
      "setup",
      "phone",
      "tablet",
      "desktop",
      "writes",
      "database",
      "bursts",
      "clock",
      "never-send",
    ]);
    // Each part's job runs its own (./part.ts), setup and its teardown in
    // both, in the config's order, and every project is in one of them.
    const config = readRepoFile("measure/playwright.config.ts");
    expect(config).toContain(
      "].filter((project) => inPart(project.name, part)),",
    );
    expect(config).toContain("const part = partOf(process.env.MEASURE_PART);");
    for (const part of PARTS) {
      const names = projects
        .map((p) => p.name)
        .filter((name) => inPart(name, part));
      expect(names, part).toEqual([...PART_PROJECTS[part]]);
      expect(names[0], part).toBe("setup");
      expect(names.at(-1), part).toBe("never-send");
    }
    for (const one of projects) {
      expect(
        PARTS.some((part) => inPart(one.name, part)),
        one.name,
      ).toBe(true);
    }
    expect(project("setup")).toMatchObject({
      teardown: "never-send",
      dependencies: null,
    });
    // A teardown with no dependencies of its own: with some, or as setup's
    // no longer, it would run in the first phase beside setup, before any
    // screen's load wrote a finding.
    expect(project("never-send")).toMatchObject({
      testMatch: "never-send\\.measure\\.ts$",
      teardown: null,
      dependencies: null,
    });
    // Playwright runs the teardown once every project depending on setup is done.
    for (const one of projects) {
      if (one.name === "setup" || one.name === "never-send") continue;
      expect(one.dependencies, one.name).toContain("setup");
      expect(one.teardown, one.name).toBeNull();
      expect(new RegExp(one.testMatch).test("never-send.measure.ts")).toBe(
        false,
      );
    }
  });

  it("check SMS, push, the server's outbound, every load's findings and the guards, and fail on any", () => {
    const spec = readRepoFile("measure/never-send.measure.ts");
    // The guard here, under a name of its own, so the page never lists
    // setup's guard twice; the rest are neverSendChecks' (measure/run.ts),
    // whose verdicts run.test.ts holds.
    expect(spec).toMatch(/check\(\s*"guardEnd",/);
    expect(spec).not.toMatch(/check\(\s*"guard",/);
    expect(spec).toMatch(
      /checks\.push\(\s*\.\.\.neverSendChecks\(\{\s*run,\s*start,\s*sms,\s*push,\s*outbound,\s*findings: readFindings\(run\),?\s*\}\),?\s*\);/,
    );
    const run = readRepoFile("measure/run.ts");
    for (const name of ["sms", "push", "outbound", "loads"]) {
      expect(run, name).toMatch(new RegExp(`check\\(\\s*"${name}",`));
    }
    // The last thing it does: every check that failed fails the test.
    expect(spec).toMatch(
      /expect\(\s*checks\.filter\(\(c\) => !c\.ok\)[\s\S]*?\)\.toEqual\(\[\]\);\n\}\);\n$/,
    );
    expect(spec).not.toMatch(/test\.(skip|fixme|only|fail)\b/);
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
      // None of its own: `if: always()` would run it for every label, on
      // sizes nobody checked.
      expect(job.body, job.key).not.toMatch(/^ {4}if:/m);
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
    // Nor the checkout's token, left in .git/config for the job.
    const checkouts = all.flatMap((job) =>
      steps(job.body).filter((step) => step.includes("actions/checkout")),
    );
    expect(checkouts.length).toBeGreaterThan(0);
    for (const checkout of checkouts) {
      expect(checkout).toMatch(/^ {10}persist-credentials: false$/m);
    }
  });

  it("turns nothing on that could reach a phone: no push keys, no cron secret, no push origin, no hiring-file key", () => {
    expect(text).not.toMatch(
      /VAPID|CRON_SECRET|PUSH_TEST_ORIGIN|EMPLOYEE_DATA_KEKS|vapid-keys|employee-data-key/,
    );
  });

  it("builds against the counter with the demo door closed, seeds, measures and cleans whenever the stack came up, in that order", () => {
    expect(text).toContain(
      'echo "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101" >> "$GITHUB_ENV"',
    );
    expect(text).toMatch(/^ {6}DEMO_DOOR: "off"$/m);
    expect(text).toMatch(/^ {6}NEXT_TELEMETRY_DISABLED: "1"$/m);
    const measure = steps(all.find((job) => job.key === "measure")?.body ?? "");
    const at = (id: string) =>
      measure.findIndex((step) =>
        new RegExp(`^( {6}- | {8})id: ${id}$`, "m").test(step),
      );
    const order = [
      "install",
      "stack",
      "keys",
      "build",
      "seed",
      "measure",
      "clean",
    ].map(at);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const summary = measure.findIndex(
      (step) => stepName(step) === "The summary",
    );
    const uploads = measure
      .map((step, index) =>
        step.includes("actions/upload-artifact") ? index : -1,
      )
      .filter((index) => index >= 0);
    expect(summary).toBeGreaterThan(at("clean"));
    expect(uploads.length).toBeGreaterThan(0);
    for (const upload of uploads) expect(upload).toBeGreaterThan(summary);
    const runs = measure.map((step) => /run: (.+)$/m.exec(step)?.[1]);
    expect(
      ["build", "seed", "measure", "clean"].map((id) => runs[at(id)]),
    ).toEqual([
      "pnpm build",
      "pnpm measure:seed",
      "pnpm measure",
      "pnpm measure:clean",
    ]);
    // Without the stack (or the install before it) the clean could only
    // fail, with nothing seeded, and the page would blame the removal.
    expect(measure[at("clean")]).toMatch(
      /^ {8}if: always\(\) && steps\.stack\.outcome == 'success'$/m,
    );
  });

  it("uploads the run's results, never Playwright's traces or a session", () => {
    const uploads = steps(
      all.find((job) => job.key === "measure")?.body ?? "",
    ).filter((step) => step.includes("actions/upload-artifact"));
    /** An upload's `path:`, inline or a block of lines under it. */
    const pathsOf = (upload: string) => {
      const inline = /^ {10}path: (?!\|)(.+)$/m.exec(upload)?.[1];
      if (inline) return [inline.trim()];
      const block = /^ {10}path: \|\n((?: {12}.+\n)+)/m.exec(upload)?.[1] ?? "";
      return block
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
    };
    // Exactly these, so no folder of the run (out/test-results, run.json,
    // never-send-start.json, a session) rides along with them.
    // The baseline candidate and the database log's masked counts too
    // (part 2b), never the raw log, which stays in the runner's temp.
    expect(uploads.map(pathsOf)).toEqual([
      [
        "measure/out/result.json",
        "measure/out/summary.md",
        "measure/out/baseline.json",
        "measure/out/seed-*.json",
        "measure/out/server.log",
        "measure/out/counter.jsonl",
        "measure/out/outbound.jsonl",
        "measure/out/findings.jsonl",
        "measure/out/database-log.txt",
        "measure/out/screens/",
      ],
      ["measure/out/screens/"],
    ]);
    for (const upload of uploads) {
      expect(upload).not.toMatch(/test-results|run\.json|never-send-start/);
      expect(upload).toMatch(/retention-days: 30/);
    }
    // A size's two jobs (./measure/part.ts) upload under names of their
    // own, the screens' as before and part 3b's with "-clock".
    expect(uploads[0]).toMatch(
      /^ {10}name: measure-\$\{\{ matrix\.people \}\}\$\{\{ matrix\.artifact \}\}$/m,
    );
    const job = all.find((one) => one.key === "measure")?.body ?? "";
    expect(job).toMatch(
      /^ {10}- part: screens\n(?: {12}.+\n)*? {12}artifact: ""\n/m,
    );
    expect(job).toMatch(
      /^ {10}- part: clock\n(?: {12}.+\n)*? {12}artifact: "-clock"\n/m,
    );
  });

  it("reads the database's own errors after the measuring, prints only their masked counts, and never fails the job on them", () => {
    const measure = steps(all.find((job) => job.key === "measure")?.body ?? "");
    const at = (id: string) =>
      measure.findIndex((step) =>
        new RegExp(`^( {6}- | {8})id: ${id}$`, "m").test(step),
      );
    const dblog = measure[at("dblog")] ?? "";
    expect(at("dblog")).toBeGreaterThan(at("measure"));
    expect(at("dblog")).toBeLessThan(at("clean"));
    expect(dblog).toMatch(
      /^ {8}if: always\(\) && steps\.stack\.outcome == 'success'$/m,
    );
    expect(dblog).toMatch(/^ {8}continue-on-error: true$/m);
    // From when the measuring began, set by a step just before it.
    const since = measure.findIndex((step) =>
      step.includes(
        'echo "MEASURE_LOG_SINCE=$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$GITHUB_ENV"',
      ),
    );
    expect(since).toBe(at("measure") - 1);
    expect(dblog).toContain('docker logs --since "$MEASURE_LOG_SINCE"');
    // The raw log goes to the runner's temp, through the masking reader,
    // and is deleted: never printed, never uploaded.
    expect(dblog).toContain('log="$RUNNER_TEMP/database.log"');
    // From when the measuring began, so the container's start, the seed
    // and the migrations before it are never counted as the measuring's.
    const node = `node --experimental-strip-types measure/database-log.ts "$read" measure/out/counter.jsonl measure/out "\${MEASURE_LOG_SINCE:-}"`;
    expect(dblog).toContain(`${node}\n`);
    // Deleted after the reader has read it.
    expect(dblog.indexOf('rm -f "$log"')).toBeGreaterThan(dblog.indexOf(node));
    expect(dblog).not.toMatch(/\bcat "\$log"|\becho "\$\(|tee/);
    // The summary prints the masked counts in its log and their line on the page.
    const summary =
      measure.find((step) => stepName(step) === "The summary") ?? "";
    expect(summary).toContain("cat measure/out/database-log.txt");
    expect(summary).toContain(
      'cat measure/out/database-log.he.md; } >> "$GITHUB_STEP_SUMMARY"',
    );
  });

  it("makes the test business again with its first moment after the measuring, and says so on the page", () => {
    const measure = steps(all.find((job) => job.key === "measure")?.body ?? "");
    const at = (id: string) =>
      measure.findIndex((step) =>
        new RegExp(`^( {6}- | {8})id: ${id}$`, "m").test(step),
      );
    const again = measure[at("again")] ?? "";
    expect(at("again")).toBeGreaterThan(at("measure"));
    expect(at("again")).toBeLessThan(at("clean"));
    expect(again).toMatch(
      /^ {8}if: always\(\) && steps\.seed\.outcome == 'success'$/m,
    );
    expect(again).toMatch(/^ {10}MEASURE_SEED_AGAIN: "1"$/m);
    expect(again).toMatch(/^ {8}run: pnpm measure:seed$/m);
    // A hard check: it may fail the job.
    expect(again).not.toMatch(/continue-on-error/);
    const summary =
      measure.find((step) => stepName(step) === "The summary") ?? "";
    expect(summary).toContain(`AGAIN: \${{ steps.again.outcome }}`);
    expect(summary).toContain("נבנה שוב אחרי המדידה, עם אותו רגע");
    expect(summary).toContain("הבנייה השנייה של עסק הבדיקה");
    // seed.run.ts reads it, and writes the comparison beside the first seed.
    const seed = readRepoFile("measure/scale/seed.run.ts");
    expect(seed).toContain("seedsAgain(process.env)");
    expect(seed).toContain(["seed-$", "{people}-again.json"].join(""));
  });

  it("measures the commit it names: the pull request's own, not its merge with main", () => {
    const measure = all.find((job) => job.key === "measure")?.body ?? "";
    const commit = /^ {6}MEASURE_COMMIT: (.+)$/m.exec(measure)?.[1];
    expect(commit).toBe(
      `\${{ github.event.pull_request.head.sha || github.sha }}`,
    );
    const checkout =
      steps(measure).find((step) => step.includes("actions/checkout")) ?? "";
    expect(checkout).toMatch(
      new RegExp(`^ {10}ref: ${literally(commit)}$`, "m"),
    );
  });

  it("links the screenshots from the job's page: an upload of their own, its address at the end", () => {
    const measure = steps(all.find((job) => job.key === "measure")?.body ?? "");
    const screens =
      measure.find((step) => /^ {6}- id: screens$/m.test(step)) ?? "";
    expect(screens).toContain("actions/upload-artifact");
    expect(screens).toMatch(/^ {8}if: always\(\)$/m);
    expect(screens).toMatch(
      /^ {10}name: measure-\$\{\{ matrix\.people \}\}\$\{\{ matrix\.artifact \}\}-screens$/m,
    );
    expect(screens).toMatch(/^ {10}path: measure\/out\/screens\/$/m);
    const link = measure.at(-1) ?? "";
    // The job's last step, so the link is at the end of the page, where
    // the reporter's lines point (measure/words.ts, shotsApart).
    expect(link).toMatch(
      /^ {8}if: always\(\) && steps\.screens\.outputs\.artifact-url != ''$/m,
    );
    expect(link).toContain(`URL: \${{ steps.screens.outputs.artifact-url }}`);
    expect(link).toContain('>> "$GITHUB_STEP_SUMMARY"');
    expect(link).toMatch(/[א-ת]/);
    expect(measure.indexOf(link)).toBeGreaterThan(measure.indexOf(screens));
  });

  it("writes the page in Hebrew when the run stopped before its reporter wrote one: which step, and what to do", () => {
    const job = all.find((one) => one.key === "measure")?.body ?? "";
    const summary =
      steps(job).find((step) => stepName(step) === "The summary") ?? "";
    expect(summary).toMatch(/^ {8}if: always\(\)$/m);
    for (const id of [
      "install",
      "stack",
      "keys",
      "build",
      "seed",
      "measure",
      "clean",
    ]) {
      expect(job, id).toMatch(new RegExp(`^( {6}- | {8})id: ${id}$`, "m"));
      expect(summary, id).toContain(`\${{ steps.${id}.outcome }}`);
    }
    // The clean, a hard check that runs after the reporter: a line of its
    // own on either page, after the stop page's `fi`.
    const clean = steps(job).find((step) =>
      step.includes("run: pnpm measure:clean"),
    );
    expect(clean).toMatch(/^ {8}id: clean$/m);
    expect(summary).toMatch(
      /^ {10}fi\n {10}if \[ "\$CLEAN" = "failure" \] \|\| \[ "\$CLEAN" = "cancelled" \]; then\n[\s\S]*הורדת עסק הבדיקה בסוף ההרצה נכשלה[\s\S]*tee -a "\$GITHUB_STEP_SUMMARY"\n {10}fi$/m,
    );
    expect(summary).not.toMatch(/exit 0/);
    // The reporter's page, in the log too: the job's page shows it only to
    // people signed in.
    expect(summary).toMatch(
      /^ {10}if \[ -f measure\/out\/summary\.md \]; then\n {12}echo "The summary is above[^\n]*"\n {12}cat measure\/out\/summary\.md\n {10}else$/m,
    );
    expect(summary).toContain('tee -a "$GITHUB_STEP_SUMMARY"');
    expect(summary).toContain("ההרצה נעצרה לפני שנכתב הדף");
    // The stop that is no fault, and when to run again.
    expect(summary).toContain("במוצאי שבת מ-22:00 עד 02:00");
    expect(summary).toContain("מורידים את התווית measure ומוסיפים אותה מחדש");
    // Every line it writes to the page is Hebrew.
    const written = [...summary.matchAll(/^\s*echo "(.+)"$/gm)]
      .map((m) => m[1] ?? "")
      .filter((line) => !line.startsWith("The summary is above"));
    expect(written.length).toBeGreaterThan(0);
    for (const line of written) expect(line).toMatch(/[א-ת]/);
  });
});

/** A string as a regular expression matches it, literally. */
function literally(text: string | undefined): string {
  return (text ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
