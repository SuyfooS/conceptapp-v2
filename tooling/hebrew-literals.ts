import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { sourceFiles } from "./boundaries";

/**
 * User-facing copy lives in messages/he.json and messages/en.json. This finds
 * Hebrew in string literals, template literals and JSX text in code, so a
 * string that skipped the message files fails the build. Comments are not
 * code and are ignored.
 */

const HEBREW = /[֐-׿]/;

/** Folders whose code renders copy. */
const SCANNED = ["app", "packages/ui", "modules"];

/** Files allowed to hold Hebrew, each with the reason. */
export const ALLOWED: Record<string, string> = {
  "app/design/shell/clock/team/data.ts":
    "mock rows for the clock demo; stands in for database data, not UI copy",
  "app/design/shell/clock/pay/data.ts":
    "mock rows for the pay screens' demo; stands in for database data, not UI copy",
  "app/design/shell/data.ts":
    "mock rows for the layout demo; stands in for database data, not UI copy",
  "app/design/shell/team/import/data.ts":
    "mock pastes for the people import's demo (a clinic's, a shop's and a cleaning crew's made-up names and numbers, as people paste them); stands in for what a person pastes, not UI copy",
  "app/design/shell/manage/access/data.ts":
    "mock rows for the demo of who sees pay; stands in for database data, not UI copy",
  "app/design/shell/manage/roles/data.ts":
    "mock rows for the demo of roles and permissions (a role the business named); stands in for database data, not UI copy",
  "app/design/shell/calendar/data.ts":
    "mock rows for the calendar demo (a made-up restaurant's events and people); stands in for database data, not UI copy",
  "app/design/shell/insights/data.ts":
    "mock rows for the analytics demo (a made-up restaurant's lists and items); stands in for database data, not UI copy",
  "app/design/shell/departments/data.ts":
    "mock rows for the department screen demo; stands in for database data, not UI copy",
  "app/design/shell/lists/data.ts":
    "mock rows for the lists demo; stands in for database data, not UI copy",
  "app/design/shell/schedule/build/running/shop.ts":
    "mock rows for the running week's demo (the shop's people, positions and shifts); stands in for database data, not UI copy",
  "app/design/chat/data.ts":
    "mock rows for the chat demo (people, departments, what they wrote); stands in for database data, not UI copy",
  "app/design/chat/documents/data.ts":
    "mock rows for the documents' demo (titles, notes, departments); stands in for database data, not UI copy",
  "app/design/console/data.ts":
    "mock rows for the console demo; stands in for database data, not UI copy",
  "app/design/console/businesses/[slug]/people/import/data.ts":
    "a mock paste for the console's people import demo (a shop's made-up staff, and the owner of another of the console demo's businesses); stands in for what the team pastes, not UI copy",
  "app/design/shell/me/file/data.ts":
    "mock rows for the hiring file's demo (Noa's made-up names and street); stands in for database data, not UI copy",
  "app/design/order-taking/data.ts":
    "mock rows for the waiter mode demo (dishes, choices, departments, people, a pasted menu); stands in for database data, not UI copy",
  "app/global-error-copy.ts":
    "global-error has no provider, and importing the message file there loads it on every page; messages.test.ts keeps the words equal to errors in he.json",
};

export type HebrewLiteral = { line: number; text: string };

export function hebrewLiterals(file: string, source: string): HebrewLiteral[] {
  const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    kind,
  );
  const found: HebrewLiteral[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node) ||
        ts.isJsxText(node)) &&
      HEBREW.test(node.text)
    ) {
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      found.push({ line: line + 1, text: node.text.trim() });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

export function hebrewLiteralViolations(root: string): string[] {
  return SCANNED.filter((dir) => existsSync(join(root, dir)))
    .flatMap((dir) => sourceFiles(dir, root))
    .filter((file) => !/\.test\.tsx?$/.test(file) && !(file in ALLOWED))
    .flatMap((file) =>
      hebrewLiterals(file, readFileSync(join(root, file), "utf8")).map(
        ({ line, text }) => `${file}:${line}: ${text}`,
      ),
    );
}
