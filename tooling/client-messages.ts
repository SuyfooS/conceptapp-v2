import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix, relative, sep } from "node:path";
import { notCarried, outermost } from "@domain/messages";
import ts from "typescript";

/*
 * The walker behind i18n/client-messages.json (fix F8: each screen gets
 * only the messages it uses). From each route file under app/ it follows
 * the imports TypeScript resolves, and in the code that runs in the browser
 * (from a "use client" file down) it reads which namespaces next-intl's
 * `useTranslations` asks for, and which words `useLeaves` names. Each
 * route file belongs to the nearest boundary at or above its folder: a
 * layout that draws `<ClientMessages at="…">`, or the root. Each boundary's
 * list is what its route files ask for, less what the boundaries above it
 * carry. tooling/client-messages.test.ts compares the result with the file
 * (R1) and holds the rules the walker needs to be right (R2-R13).
 */

/** A route file's kind, as Next names the file. */
const ROUTE_FILES = /^(page|layout|loading|error|not-found)\.(tsx|ts)$/;

/** Files the browser never reads code from: followed, nothing to walk. */
const ASSETS = /\.(css|scss|svg|png|jpe?g|gif|webp|ico|woff2?|txt|md)$/;

/** Where an ask was made, and by which call. */
export type Ask = {
  path: string;
  file: string;
  line: number;
  via: "useTranslations" | "useLeaves";
};

/** Something the walker would not read: the rules refuse it. */
export type Refusal = { file: string; line: number; why: string };

/** What one file says, read once. */
type Facts = {
  client: boolean;
  server: boolean;
  /** Value imports, `export … from`, side-effect imports, literal `import()`. */
  imports: { spec: string; line: number }[];
  /** Its translators' namespaces and its named words. */
  asks: Ask[];
  refused: Refusal[];
};

export type Route = {
  /** The file, from the repo's root, with forward slashes. */
  file: string;
  /** Its folder under app/, "" for app itself. */
  folder: string;
  kind: "page" | "layout" | "loading" | "error" | "not-found";
  boundary: string;
  /** What its browser code asks for, each with the file that asks. */
  asks: Ask[];
};

export type Walk = {
  /** Each boundary's own list: the map. */
  map: Record<string, string[]>;
  /** Each boundary's layout (the root's is app/layout.tsx). */
  boundaries: Record<string, string>;
  routes: Route[];
  /** Local imports TypeScript could not resolve. */
  unresolved: { file: string; spec: string; line: number }[];
  refused: Refusal[];
  /** Files reached as browser code, from any route file. */
  browserFiles: string[];
  /** What the browser code under any file asks for (app/global-error.tsx's, R10). */
  asksFrom: (file: string) => Ask[];
};

export type WalkOptions = {
  /** The app's folder, from the root. */
  app?: string;
  /** Folders under the app not walked: the design gallery keeps every word. */
  skip?: readonly string[];
  /** The one file allowed to wrap `useTranslations` (useLeaves's own). */
  leaves?: string;
  /**
   * Folders whose every file is also read, browser code or not: what they
   * refuse and the imports they can't resolve are reported too (R2, R5).
   */
  scan?: readonly string[];
};

const slash = (path: string) => path.split(sep).join("/");

/** Every file under a folder, from the root. */
function filesUnder(root: string, dir: string): string[] {
  const full = join(root, dir);
  if (!existsSync(full)) return [];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(root, path);
    return [path];
  });
}

/** The line a node starts on, from 1. */
function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

/** The directives at the top of a file. */
function directives(sf: ts.SourceFile): Set<string> {
  const found = new Set<string>();
  for (const statement of sf.statements) {
    if (
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression)
    ) {
      found.add(statement.expression.text);
    } else break;
  }
  return found;
}

/** A string the code spells out: a literal, or a template with nothing in it. */
function literal(node: ts.Node | undefined): string | null {
  if (!node) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

export function walkClientMessages(
  root: string,
  options: WalkOptions = {},
): Walk {
  const app = options.app ?? "app";
  const skip = (options.skip ?? [`${app}/design`]).map((s) => `${s}/`);
  const leavesFile = options.leaves ?? `${app}/leaves.ts`;

  const config = ts.readConfigFile(
    join(root, "tsconfig.json"),
    ts.sys.readFile,
  );
  const compiler = ts.parseJsonConfigFileContent(
    config.config,
    ts.sys,
    root,
  ).options;
  // The aliases a local import may start with ("@/", "@ui/"…), from tsconfig.
  const aliases = Object.keys(compiler.paths ?? {}).map((key) =>
    key.replace(/\*$/, ""),
  );
  const isLocal = (spec: string) =>
    spec.startsWith(".") || aliases.some((alias) => spec.startsWith(alias));

  const unresolved: Walk["unresolved"] = [];
  const resolved = new Map<string, string | null>();
  /** A local file an import leads to, from the root; null when it leads out. */
  function resolve(from: string, spec: string, line: number): string | null {
    const key = `${from}\n${spec}`;
    const known = resolved.get(key);
    if (known !== undefined) return known;
    let to: string | null = null;
    if (isLocal(spec) && !ASSETS.test(spec)) {
      const module = ts.resolveModuleName(
        spec,
        join(root, from),
        compiler,
        ts.sys,
      ).resolvedModule;
      const file = module
        ? slash(relative(root, module.resolvedFileName))
        : null;
      if (!file || file.startsWith("..")) {
        unresolved.push({ file: from, spec, line });
      } else if (
        /\.(jsx?|mjs|cjs)$|\.d\.[mc]?ts$/.test(file) &&
        !module?.isExternalLibraryImport &&
        !file.includes("node_modules/")
      ) {
        // A JavaScript file of the app's own, or the typings beside one
        // (TypeScript takes `legacy.d.ts` over `legacy.js`, the bundler the
        // reverse): the walker reads TypeScript only, so it can't say what
        // words it asks for.
        unresolved.push({ file: from, spec, line });
      } else if (
        !module?.isExternalLibraryImport &&
        !file.includes("node_modules/") &&
        /\.(tsx?|mts)$/.test(file) &&
        !file.endsWith(".d.ts")
      ) {
        to = file;
      }
    }
    resolved.set(key, to);
    return to;
  }

  const facts = new Map<string, Facts>();
  function factsOf(file: string): Facts {
    const known = facts.get(file);
    if (known) return known;
    const source = readFileSync(join(root, file), "utf8");
    const sf = ts.createSourceFile(
      file,
      source,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const found = directives(sf);
    const result: Facts = {
      client: found.has("use client"),
      server: found.has("use server"),
      imports: [],
      asks: [],
      refused: [],
    };
    const refuse = (node: ts.Node, why: string) =>
      result.refused.push({ file, line: lineOf(sf, node), why });
    // The names next-intl's useTranslations and useLeaves go by here.
    const translators = new Set<string>();
    const leaves = new Set<string>();
    const ownLeaves = file === leavesFile;

    for (const statement of sf.statements) {
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier)
      ) {
        const spec = statement.moduleSpecifier.text;
        const clause = statement.importClause;
        if (spec === "use-intl" || spec.startsWith("use-intl/")) {
          refuse(statement, "use-intl is read through next-intl only");
        }
        const named =
          clause?.namedBindings && ts.isNamedImports(clause.namedBindings)
            ? clause.namedBindings.elements
            : [];
        if (spec === "next-intl" && !clause?.isTypeOnly) {
          if (
            clause?.namedBindings &&
            ts.isNamespaceImport(clause.namedBindings)
          ) {
            refuse(statement, "next-intl imported whole (import * as)");
          }
          for (const element of named) {
            const name = (element.propertyName ?? element.name).text;
            if (name === "useTranslations" && !element.isTypeOnly) {
              translators.add(element.name.text);
            }
          }
        }
        const typeOnly =
          clause?.isTypeOnly ||
          (clause !== undefined &&
            !clause.name &&
            named.length > 0 &&
            named.every((element) => element.isTypeOnly));
        if (!typeOnly) {
          result.imports.push({ spec, line: lineOf(sf, statement) });
          if (isLocal(spec)) {
            const to = resolve(file, spec, lineOf(sf, statement));
            if (to === leavesFile) {
              if (
                clause?.namedBindings &&
                ts.isNamespaceImport(clause.namedBindings)
              ) {
                refuse(
                  statement,
                  "useLeaves imported whole (import * as): import it by name",
                );
              }
              for (const element of named) {
                if (
                  (element.propertyName ?? element.name).text === "useLeaves"
                ) {
                  leaves.add(element.name.text);
                }
              }
            }
          }
        }
      } else if (
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        !statement.isTypeOnly
      ) {
        const spec = statement.moduleSpecifier.text;
        const clause = statement.exportClause;
        const values =
          clause && ts.isNamedExports(clause)
            ? clause.elements.filter((element) => !element.isTypeOnly)
            : null; // export * or export * as
        if (values === null || values.length > 0) {
          // A hook passed on under another module's name reads words the
          // walker can't see: import it where it is used.
          if (
            spec === "next-intl" ||
            spec.startsWith("next-intl/") ||
            spec === "use-intl" ||
            spec.startsWith("use-intl/")
          ) {
            refuse(
              statement,
              `${spec.split("/")[0]} re-exported: import it where it is used`,
            );
          } else if (
            isLocal(spec) &&
            resolve(file, spec, lineOf(sf, statement)) === leavesFile &&
            (values === null ||
              values.some(
                (element) =>
                  (element.propertyName ?? element.name).text === "useLeaves",
              ))
          ) {
            refuse(
              statement,
              "useLeaves re-exported: import it from app/leaves.ts where it is used",
            );
          }
        }
        result.imports.push({ spec, line: lineOf(sf, statement) });
      }
    }

    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (callee.kind === ts.SyntaxKind.ImportKeyword) {
          const spec = literal(node.arguments[0]);
          if (spec === null)
            refuse(node, "an import() whose module is computed");
          else result.imports.push({ spec, line: lineOf(sf, node) });
        } else if (ts.isIdentifier(callee) && callee.text === "require") {
          refuse(node, "require() in place of an import");
        } else if (ts.isIdentifier(callee) && translators.has(callee.text)) {
          if (ownLeaves) {
            // useLeaves's own translator: its callers name the words.
          } else {
            const namespace = literal(node.arguments[0]);
            if (node.arguments.length !== 1 || !namespace) {
              refuse(
                node,
                "useTranslations without one literal namespace: name the part it reads",
              );
            } else {
              result.asks.push({
                path: namespace,
                file,
                line: lineOf(sf, node),
                via: "useTranslations",
              });
            }
          }
        } else if (ts.isIdentifier(callee) && leaves.has(callee.text)) {
          const namespace = literal(node.arguments[0]);
          const list = node.arguments[1];
          const words =
            list && ts.isArrayLiteralExpression(list)
              ? list.elements.map((element) => literal(element))
              : null;
          if (
            !namespace ||
            !words ||
            words.length === 0 ||
            words.some((word) => !word)
          ) {
            refuse(node, "useLeaves without a literal namespace and words");
          } else {
            for (const word of words) {
              result.asks.push({
                path: `${namespace}.${word}`,
                file,
                line: lineOf(sf, node),
                via: "useLeaves",
              });
            }
          }
        }
      } else if (
        ts.isIdentifier(node) &&
        (translators.has(node.text) || leaves.has(node.text))
      ) {
        // The name used other than called: passed, kept or exported again,
        // it reads words the walker can't see. In leaves.ts too: there the
        // translator may only be called.
        const parent = node.parent;
        const called =
          ts.isCallExpression(parent) && parent.expression === node;
        const imported =
          ts.isImportSpecifier(parent) || ts.isImportClause(parent);
        const typed = ts.isTypeQueryNode(parent);
        if (!called && !imported && !typed) {
          refuse(
            node,
            `${translators.has(node.text) ? "useTranslations" : "useLeaves"} used other than called`,
          );
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
    facts.set(file, result);
    return result;
  }

  // Boundaries: the root, and every layout that draws ClientMessages.
  const files = filesUnder(root, app);
  const walked = files.filter((file) => !skip.some((s) => file.startsWith(s)));
  const boundaries: Record<string, string> = { "": `${app}/layout.tsx` };
  for (const file of walked) {
    if (!/\/layout\.tsx$/.test(file)) continue;
    const at = clientMessagesAt(root, file);
    if (at !== null) boundaries[at] = file;
  }
  const folderOf = (file: string) => {
    const folder = posix.dirname(file);
    return folder === app ? "" : folder.slice(app.length + 1);
  };
  const boundaryOf = (folder: string) => {
    let at = folder;
    for (;;) {
      if (boundaries[at] !== undefined) return at;
      if (at === "") return "";
      const up = posix.dirname(at);
      at = up === "." ? "" : up;
    }
  };

  /** Everything the browser code under a file asks for. */
  const browserFiles = new Set<string>();
  function asksFrom(start: string): Ask[] {
    const asks: Ask[] = [];
    const seen = new Set<string>();
    const stack: { file: string; client: boolean }[] = [
      { file: start, client: false },
    ];
    while (stack.length > 0) {
      const next = stack.pop();
      if (!next) break;
      const read = factsOf(next.file);
      // A server action's file: the browser gets references, not its code.
      if (read.server) continue;
      const client = next.client || read.client;
      const key = `${next.file}\n${client}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (client) {
        browserFiles.add(next.file);
        asks.push(...read.asks);
      }
      for (const { spec, line } of read.imports) {
        const to = resolve(next.file, spec, line);
        if (to) stack.push({ file: to, client });
      }
    }
    return asks;
  }

  const routes: Route[] = walked
    .filter((file) => ROUTE_FILES.test(posix.basename(file)))
    .map((file) => {
      const folder = folderOf(file);
      return {
        file,
        folder,
        kind: posix.basename(file).replace(/\.tsx?$/, "") as Route["kind"],
        boundary: boundaryOf(folder),
        asks: asksFrom(file),
      };
    });

  // Each boundary's list: what its routes ask for, less what is above it.
  const map: Record<string, string[]> = {};
  const order = Object.keys(boundaries).sort(
    (a, b) => depth(a) - depth(b) || a.localeCompare(b),
  );
  for (const at of order) {
    const asked = routes
      .filter((route) => route.boundary === at)
      .flatMap((route) => route.asks.map((ask) => ask.path));
    const carried = order
      .filter((above) => above !== at && isAbove(above, at))
      .flatMap((above) => map[above] ?? []);
    map[at] = notCarried(outermost(asked), carried);
  }

  // Every file of the scanned folders, read and its imports resolved.
  for (const folder of options.scan ?? []) {
    for (const file of filesUnder(root, folder)) {
      if (!/\.(tsx?|mts)$/.test(file) || file.endsWith(".d.ts")) continue;
      for (const { spec, line } of factsOf(file).imports) {
        resolve(file, spec, line);
      }
    }
  }
  const refused = [...facts.values()].flatMap((read) => read.refused);
  return {
    map: Object.fromEntries(order.map((at) => [at, map[at] ?? []])),
    boundaries,
    routes,
    unresolved,
    refused,
    browserFiles: [...browserFiles].sort(),
    asksFrom,
  };
}

/** How deep a boundary sits: the root 0. */
function depth(at: string): number {
  return at === "" ? 0 : at.split("/").length;
}

/** Whether boundary `above` is `at` or one of its ancestors. */
export function isAbove(above: string, at: string): boolean {
  return above === "" || at === above || at.startsWith(`${above}/`);
}

/**
 * The `at` of the `<ClientMessages>` a layout draws, null if it draws none.
 * Only a string literal counts: the map's keys are folders.
 */
export function clientMessagesAt(root: string, file: string): string | null {
  const source = readFileSync(join(root, file), "utf8");
  if (!source.includes("ClientMessages")) return null;
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let at: string | null = null;
  function visit(node: ts.Node) {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      node.tagName.getText(sf) === "ClientMessages"
    ) {
      for (const property of node.attributes.properties) {
        if (
          ts.isJsxAttribute(property) &&
          property.name.getText(sf) === "at" &&
          property.initializer &&
          ts.isStringLiteral(property.initializer)
        ) {
          at = property.initializer.text;
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return at;
}

/** The chain of boundaries a route folder sits under, root first. */
export function chainIn(
  boundaries: readonly string[],
  folder: string,
): string[] {
  return boundaries
    .filter((at) => isAbove(at, folder))
    .sort((a, b) => depth(a) - depth(b));
}

/** The repo's root, from this file. */
export const ROOT = join(dirname(__filename), "..");
