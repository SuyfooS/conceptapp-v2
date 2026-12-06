import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { compile } from "tailwindcss";
import { beforeAll, describe, expect, it } from "vitest";

/*
 * Tailwind's class scanner reads the app's own files, not its docs and tests
 * (app/globals.css, the `@source not` lines). Before, every .md plan, the log
 * and a test's expected strings were scanned too, and 43 classes no
 * screen draws (`table-row`, the row strings packages/ui/row-classes.test.ts
 * keeps from 70c3d93, `truncate`) were built into every page's CSS.
 *
 * This holds the list, and that no file a page can be drawn from is left out:
 * the folders and patterns left out reach only docs, tests, the repo's
 * tooling, the measuring run and the database's SQL.
 */

const ROOT = process.cwd();

/** What app/globals.css leaves out, relative to the repository's root. */
const EXCLUDED = [
  "docs",
  "e2e",
  "measure",
  "tooling",
  "supabase",
  "**/*.md",
  "**/*.test.ts",
  "**/*.test.tsx",
];

/** Where a page's classes come from. */
const RUNTIME = ["app", "packages", "modules", "i18n", "messages", "public"];

let negated: { base: string; pattern: string }[] = [];
let added: { base: string; pattern: string }[] = [];

/** Every file in the repository, from the root, without dependencies or builds. */
const FILES = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .map((path) => path.split("\\").join("/"))
  .filter(
    (path) =>
      !/(^|\/)(node_modules|\.next|\.git)(\/|$)/.test(path) &&
      /\.[a-z]+$/.test(path),
  );

/** Whether a left-out source (a folder, or a `**\/*.<ext>` pattern) holds `path`. */
function leavesOut(entry: string, path: string): boolean {
  if (entry.startsWith("**/*")) return path.endsWith(entry.slice(4));
  return path.startsWith(`${entry}/`);
}

beforeAll(async () => {
  const compiler = await compile(readFileSync("app/globals.css", "utf8"), {
    base: resolve(ROOT, "app"),
    loadStylesheet: async (id, base) => {
      if (id !== "tailwindcss") throw new Error(`Unexpected import ${id}`);
      const path = "node_modules/tailwindcss/index.css";
      return { path, base, content: readFileSync(path, "utf8") };
    },
  });
  negated = compiler.sources.filter((source) => source.negated);
  added = compiler.sources.filter((source) => !source.negated);
});

/** A left-out source as one path from the root, the way EXCLUDED reads. */
function asPath({ base, pattern }: { base: string; pattern: string }): string {
  // With "/" on Windows too, where `relative` writes "\".
  const path = relative(ROOT, resolve(base, pattern)).split("\\").join("/");
  return path.replace(/\/\*\*\/\*$/, "");
}

describe("the class scanner", () => {
  it("leaves out exactly the docs, tests and tooling", () => {
    expect(negated.map(asPath).sort()).toEqual([...EXCLUDED].sort());
    expect(added).toEqual([]);
  });

  it("still reads every file a page can be drawn from", () => {
    const hidden = FILES.filter((path) => {
      const top = path.split("/")[0] ?? "";
      if (!RUNTIME.includes(top) || /\.(test\.tsx?|md)$/.test(path))
        return false;
      return negated.some((source) => leavesOut(asPath(source), path));
    });
    expect(hidden).toEqual([]);
  });

  it("leaves out no folder a page imports from", () => {
    const imports = FILES.filter(
      (file) =>
        /^(app|packages|modules|i18n)\//.test(file) &&
        /\.tsx?$/.test(file) &&
        !/\.test\.tsx?$/.test(file),
    ).flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return [
        ...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g),
      ].map((match) => {
        const spec = match[1] ?? "";
        if (spec.startsWith("@/")) return spec.slice(2);
        if (spec.startsWith(".")) {
          return relative(ROOT, resolve(file, "..", spec));
        }
        return "";
      });
    });
    const folders = EXCLUDED.filter((entry) => !entry.includes("*"));
    const reached = imports.filter((path) =>
      folders.some(
        (folder) => path === folder || path.startsWith(`${folder}/`),
      ),
    );
    expect(reached).toEqual([]);
  });
});
