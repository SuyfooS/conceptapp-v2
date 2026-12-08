import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { notCarried, outermost, pickMessages } from "@domain/messages";
import type { MessageTree } from "@domain/wording";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import he from "../messages/he.json";
import { sourceFiles } from "./boundaries";
import {
  type Ask,
  chainIn,
  clientMessagesAt,
  ROOT,
  walkClientMessages,
} from "./client-messages";

vi.mock("server-only", () => ({}));
const { FILE_NAMESPACES } = await import("@/app/(app)/me/file/file-messages");

/*
 * Each screen gets only the messages it uses (fix F8). The browser's words
 * come from the root, each frame and each area layout, each sending its own
 * part of the messages, named in i18n/client-messages.json, which the
 * walker (tooling/client-messages.ts) writes from the code. These rules
 * hold the walker to the code it can read, and the providers to where the
 * walker expects them. Each says what to do when it fails.
 */

const MAP = "i18n/client-messages.json";
const walk = walkClientMessages(ROOT, {
  scan: ["app", "packages", "modules", "i18n"],
});
const written: Record<string, string[]> = existsSync(join(ROOT, MAP))
  ? JSON.parse(readFileSync(join(ROOT, MAP), "utf8"))
  : {};

const read = (file: string) => readFileSync(join(ROOT, file), "utf8");
const parse = (file: string) =>
  ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
const isTest = (file: string) => /\.test\.tsx?$/.test(file);
const where = (ask: Pick<Ask, "file" | "line">) => `${ask.file}:${ask.line}`;
const code = (files: string[]) =>
  files.filter((file) => /\.(tsx?|mts)$/.test(file) && !file.endsWith(".d.ts"));

/** The value at a path of a tree, if there is one. */
function at(tree: unknown, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[key]
          : undefined,
      tree,
    );
}

/** The browser's asks under a boundary, by path, with who asks. */
function askersOf(boundary: string, path: string): string[] {
  return walk.routes
    .filter((route) => route.boundary === boundary)
    .flatMap((route) => route.asks)
    .filter((ask) => ask.path === path || ask.path.startsWith(`${path}.`))
    .map(where)
    .filter((line, i, all) => all.indexOf(line) === i);
}

/** The named imports of a file, from one module, as their own names. */
function importedFrom(file: string, modules: readonly string[]): string[] {
  const names: string[] = [];
  for (const statement of parse(file).statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !modules.includes(statement.moduleSpecifier.text) ||
      statement.importClause?.isTypeOnly
    ) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        if (!element.isTypeOnly) {
          names.push(
            `${statement.moduleSpecifier.text}:${(element.propertyName ?? element.name).text}`,
          );
        }
      }
    }
  }
  return names;
}

/** Every JSX tag a file draws, with its attributes' names. */
function tagsIn(file: string): { tag: string; attributes: string[] }[] {
  const sf = parse(file);
  const tags: { tag: string; attributes: string[] }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      tags.push({
        tag: node.tagName.getText(sf),
        attributes: node.attributes.properties.flatMap((p) =>
          ts.isJsxAttribute(p) ? [p.name.getText(sf)] : [],
        ),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return tags;
}

const isClient = (file: string) =>
  /^\s*(\/\/[^\n]*\n\s*)*["']use client["']/.test(read(file));

describe("each screen's words, from the code (fix F8)", () => {
  it("R1: the map is fresh", async () => {
    const changed = Object.keys({ ...walk.map, ...written })
      .filter(
        (key) =>
          JSON.stringify(walk.map[key] ?? null) !==
          JSON.stringify(written[key] ?? null),
      )
      .map((key) =>
        [
          `"${key}": ${JSON.stringify(written[key] ?? null)} → ${JSON.stringify(walk.map[key] ?? null)}`,
          ...(walk.map[key] ?? []).map(
            (path) => `  ${path}: ${askersOf(key, path).join(", ")}`,
          ),
        ].join("\n"),
      );
    await expect(
      `${JSON.stringify(walk.map, null, 2)}\n`,
      `The browser's code asks for other words than ${MAP} sends. Run \`pnpm messages:map\`, and read the change:\n${changed.join("\n")}`,
    ).toMatchFileSnapshot(`../${MAP}`);
  });

  it("R2: a translator names its namespace, and useLeaves its words", () => {
    const refused = walk.refused
      .filter((refusal) =>
        /^(useTranslations|useLeaves|next-intl|use-intl)/.test(refusal.why),
      )
      .map((refusal) => `${where(refusal)}: ${refusal.why}`);
    expect(
      refused,
      "Name the part of the messages each translator reads, a literal namespace (useTranslations) or literal words (useLeaves): the map is read from the code.",
    ).toEqual([]);
    // useLeaves's words are words of he.json.
    const notWords = walk.routes
      .flatMap((route) => route.asks)
      .filter((ask) => ask.via === "useLeaves")
      .filter((ask) => typeof at(he, ask.path) !== "string")
      .map((ask) => `${where(ask)}: ${ask.path}`);
    expect(notWords).toEqual([]);
  });

  it("R2: every refusal of the walker is one R2 or R5 reads", () => {
    // A new kind of refusal the rules don't filter for would pass unseen.
    const KNOWN =
      /^(useTranslations|useLeaves|next-intl|use-intl|require|an import\(\))/;
    const fixture = walkClientMessages(
      join(ROOT, "tooling/fixtures/client-messages"),
      { skip: [] },
    );
    const unknown = [...walk.refused, ...fixture.refused]
      .filter((refusal) => !KNOWN.test(refusal.why))
      .map((refusal) => `${where(refusal)}: ${refusal.why}`);
    expect(unknown).toEqual([]);
  });

  it("R2: app/leaves.ts alone wraps useTranslations, and only its own first parameter", () => {
    const file = "app/leaves.ts";
    const sf = parse(file);
    const fromNextIntl = sf.statements.filter(
      (s) =>
        ts.isImportDeclaration(s) &&
        ts.isStringLiteral(s.moduleSpecifier) &&
        s.moduleSpecifier.text.startsWith("next-intl"),
    );
    expect(fromNextIntl).toHaveLength(1);
    const calls: ts.CallExpression[] = [];
    const visit = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "useTranslations"
      ) {
        calls.push(node);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    expect(calls).toHaveLength(1);
    const call = calls[0];
    const owner =
      call?.parent && ts.findAncestor(call, ts.isFunctionDeclaration);
    expect(owner?.name?.text).toBe("useLeaves");
    const first = owner?.parameters[0]?.name;
    expect(call?.arguments).toHaveLength(1);
    expect(call?.arguments[0]?.getText(sf)).toBe(first?.getText(sf));
  });

  it("R3: no translator in the browser stands on a whole part of the tree", () => {
    const WHOLE = new Set(["app", "admin", "modules", "ui", "design"]);
    // Each reads `modules` through the module on screen, by its key.
    const ALLOWED: Record<string, string> = {
      "app/(app)/manage/settings-form.tsx":
        "draws any module's settings, its words by the module's key (`t.has`)",
      "app/(admin)/admin/businesses/[slug]/settings/business-settings-view.tsx":
        "the console's settings of any module, by the module's key",
      "app/(app)/manage/roles/roles-view.tsx":
        "names every area by its module's name, read from `modules` by the module's key; a follow-up may send the names from the server",
    };
    for (const file of Object.keys(ALLOWED)) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    const whole = walk.routes
      .flatMap((route) => route.asks)
      .filter((ask) => WHOLE.has(ask.path) && !ALLOWED[ask.file])
      .map((ask) => `${where(ask)}: ${ask.path}`);
    expect(
      [...new Set(whole)],
      'Name the part this translator reads (useTranslations("app.team")), or a few words with useLeaves.',
    ).toEqual([]);
  });

  it("R4: the providers' plumbing stays in known files", () => {
    const ALLOWED = new Set([
      "app/client-messages.tsx",
      "app/more-messages.tsx",
      "app/(app)/wording-provider.tsx",
      "app/(app)/wording.ts",
      "app/(app)/me/file/file-frame.tsx",
      "i18n/request.ts",
      // Server-only: a translator over one probe sentence, for the wording screen's checks.
      "app/(admin)/admin/businesses/[slug]/wording/formats.ts",
    ]);
    const files = code(
      ["app", "packages", "modules", "i18n"].flatMap((dir) =>
        sourceFiles(dir, ROOT),
      ),
    ).filter((file) => !isTest(file));
    const plumbing = files.flatMap((file) =>
      importedFrom(file, ["next-intl", "next-intl/server"])
        .filter((name) =>
          [
            "next-intl:NextIntlClientProvider",
            "next-intl:useMessages",
            "next-intl:createTranslator",
            "next-intl:IntlProvider",
            "next-intl/server:getMessages",
          ].includes(name),
        )
        .filter(() => !ALLOWED.has(file) && !file.startsWith("app/design/"))
        .map((name) => `${file}: ${name}`),
    );
    expect(
      plumbing,
      "Words reach the browser through the layouts' ClientMessages only (app/client-messages.tsx).",
    ).toEqual([]);
    // A server provider with no messages would send the whole tree again.
    const whole = files
      .filter((file) => file.endsWith("x") && !isClient(file))
      .filter((file) =>
        tagsIn(file).some(
          (tag) =>
            tag.tag === "NextIntlClientProvider" &&
            !tag.attributes.includes("messages"),
        ),
      );
    expect(whole).toEqual([]);
    // The map is the server's, and no messages file goes to the browser.
    const browser = walk.browserFiles.filter(
      (file) =>
        file.startsWith("i18n/") ||
        /from\s+["'][^"']*(client-messages\.json|messages\/(he|en)\.json)["']/.test(
          read(file).replace(/import\s+type\s[^;]*;/g, ""),
        ),
    );
    expect(browser).toEqual([]);
  });

  it("R5: the walker follows every import", () => {
    // next-intl's plugin loads it, and it takes the locale's file by name.
    const COMPUTED_ALLOWED = new Set(["i18n/request.ts"]);
    expect(
      walk.unresolved.map((u) => `${u.file}:${u.line}: ${u.spec}`),
    ).toEqual([]);
    const refused = walk.refused
      .filter((refusal) => /^(require|an import\(\))/.test(refusal.why))
      .filter((refusal) => !COMPUTED_ALLOWED.has(refusal.file))
      .map((refusal) => `${where(refusal)}: ${refusal.why}`);
    expect(
      refused,
      "Import a module by its name: the walker can't follow a computed one.",
    ).toEqual([]);
  });

  it("R6: the routes are of the shapes the walker knows", () => {
    const odd = readdirAll("app").filter((path) => {
      const name = posix.basename(path);
      return (
        /^(template|default|global-not-found|forbidden|unauthorized)\.(tsx?|jsx?|mjs)$/.test(
          name,
        ) ||
        // A route file in JavaScript: the walker reads TypeScript only.
        /^(page|layout|loading|error|not-found|global-error)\.(jsx?|mjs)$/.test(
          name,
        ) ||
        /^@/.test(name) ||
        /^\(\.{1,3}\)/.test(name)
      );
    });
    expect(
      odd,
      "A route file of another kind, a parallel or an intercepting route: teach the walker first (tooling/client-messages.ts).",
    ).toEqual([]);
  });

  it("R7: every boundary is a layout that draws its words around all it returns", () => {
    const problems: string[] = [];
    for (const [key, file] of Object.entries(walk.boundaries)) {
      if (key === "") continue;
      if (file !== `app/${key}/layout.tsx`) {
        problems.push(
          `${file} draws <ClientMessages at="${key}">: its own folder is the key`,
        );
      }
      problems.push(...returnsOnly(file, "ClientMessages", key));
    }
    // No other file draws the providers.
    for (const file of code(sourceFiles("app", ROOT)).filter(
      (f) => !isTest(f),
    )) {
      const tags = tagsIn(file).map((tag) => tag.tag);
      if (
        tags.includes("ClientMessages") &&
        !Object.values(walk.boundaries).includes(file)
      ) {
        problems.push(
          `${file} draws ClientMessages, and isn't a boundary's layout`,
        );
      }
      if (tags.includes("MoreMessages") && file !== "app/client-messages.tsx") {
        problems.push(`${file} draws MoreMessages`);
      }
      if (tags.includes("AllMessages") && file !== "app/design/layout.tsx") {
        problems.push(`${file} draws AllMessages`);
      }
      if (tags.includes("RootMessages") && file !== "app/layout.tsx") {
        problems.push(`${file} draws RootMessages`);
      }
    }
    expect(read("app/layout.tsx")).toContain(
      "<RootMessages>{children}</RootMessages>",
    );
    expect(clientMessagesAt(ROOT, "app/layout.tsx")).toBeNull();
    for (const [key, list] of Object.entries(walk.map)) {
      if (list.length === 0)
        problems.push(`"${key}" sends no word: drop its layout`);
    }
    for (const route of walk.routes) {
      if (
        (route.kind === "page" || route.kind === "layout") &&
        isClient(route.file)
      ) {
        problems.push(`${route.file} is a browser file`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("R8: the frames carry only what they draw themselves", () => {
    // Its folder is the frame's only child: a layout there would carry the
    // same words on every console page.
    const ALLOWED: Record<string, string> = {
      "app/(admin)/admin/page.tsx":
        "the console's home draws SignOutForm, which reads app.orders.outbox and app.orders.place (about 2.7 KB); (admin)/admin is the console frame's only folder",
    };
    for (const file of Object.keys(ALLOWED)) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
    const problems: string[] = [];
    for (const frame of ["", "(app)", "(admin)"]) {
      const own = walk.routes.filter(
        (route) =>
          route.boundary === frame &&
          route.folder === frame &&
          route.kind !== "page",
      );
      const carried = outermost(
        own.flatMap((route) => route.asks.map((ask) => ask.path)),
      );
      for (const route of walk.routes) {
        if (route.boundary !== frame || own.includes(route)) continue;
        if (ALLOWED[route.file]) continue;
        const more = notCarried(
          outermost(route.asks.map((ask) => ask.path)),
          carried,
        );
        if (more.length === 0) continue;
        const below = route.folder
          .slice(frame === "" ? 0 : frame.length + 1)
          .split("/")[0];
        const folder = frame === "" ? below : `${frame}/${below}`;
        const siblings = readdirSync(join(ROOT, "app", frame), {
          withFileTypes: true,
        }).filter((entry) => entry.isDirectory());
        problems.push(
          siblings.length === 1
            ? `${route.file} asks for ${more.join(", ")}, beyond its frame, and app/${folder} is the frame's only folder: allow it here with its reason`
            : `${route.file} asks for ${more.join(", ")}, beyond its frame: give app/${folder} a layout, \`<ClientMessages at="${folder}">{children}</ClientMessages>\``,
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it("R9: every path of the map is in both languages, the same kind", () => {
    const wrong = Object.values(walk.map)
      .flat()
      .filter((path) => {
        const mine = at(he, path);
        const theirs = at(en, path);
        return mine === undefined || typeof mine !== typeof theirs;
      });
    expect(wrong).toEqual([]);
  });

  it("R10: the global error screen asks for no word", () => {
    // It draws outside every provider.
    expect(walk.asksFrom("app/global-error.tsx").map(where)).toEqual([]);
  });

  it("R11: no route carries more than 128 KB of words a copy", () => {
    const keys = Object.keys(walk.map);
    const heavy = walk.routes
      .map((route) => ({
        file: route.file,
        bytes: chainIn(keys, route.folder).reduce(
          (sum, key) =>
            sum +
            Buffer.byteLength(
              JSON.stringify(
                pickMessages(he as MessageTree, walk.map[key] ?? []),
              ),
            ),
          0,
        ),
      }))
      .filter((route) => route.bytes > 128 * 1024)
      .map((route) => `${route.file}: ${Math.round(route.bytes / 1024)} KB`);
    expect(heavy).toEqual([]);
  });

  it("R12: the walker reads its own small app as it should", () => {
    const fixture = join(ROOT, "tooling/fixtures/client-messages");
    const small = walkClientMessages(fixture, { skip: [] });
    expect(small.map).toEqual({
      "": ["errors"],
      a: [
        "alias",
        "lazy",
        "leafy.one",
        "leafy.two",
        "loading",
        "notFound",
        "reexported",
        "renamed",
        "shared",
      ],
      c: ["shared"],
    });
    expect(
      small.refused.map((refusal) => `${refusal.file}: ${refusal.why}`).sort(),
    ).toEqual([
      "app/words.ts: useTranslations without one literal namespace: name the part it reads",
      "parts/computed.tsx: useTranslations without one literal namespace: name the part it reads",
      "parts/intl-barrel.ts: next-intl re-exported: import it where it is used",
      "parts/leaves-barrel.ts: useLeaves re-exported: import it from app/leaves.ts where it is used",
      "parts/leaves-kept.tsx: useLeaves used other than called",
      "parts/leaves-whole.tsx: useLeaves imported whole (import * as): import it by name",
    ]);
    expect(small.unresolved.map((u) => `${u.file}: ${u.spec}`)).toEqual([
      "app/c/page.tsx: ../../parts/old",
      "app/c/page.tsx: ../../parts/legacy",
    ]);
    expect(small.browserFiles).not.toContain("parts/typed.tsx");
    expect(small.browserFiles).not.toContain("parts/action-part.tsx");
  });

  it("R13: the hiring file's area sends the hiring file's own list", () => {
    expect(walk.map["(app)/me/file"]).toEqual([...FILE_NAMESPACES].sort());
  });
});

/** Every file and folder under a folder, from the root. */
function readdirAll(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = posix.join(dir, entry.name);
      return entry.isDirectory() ? [path, ...readdirAll(path)] : [path];
    },
  );
}

/**
 * Whether a file's default export returns `<tag at="key">` at the root of
 * every return; what's wrong, if not.
 */
function returnsOnly(file: string, tag: string, key: string): string[] {
  const sf = parse(file);
  let fn: ts.FunctionLikeDeclaration | undefined;
  for (const statement of sf.statements) {
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    ) {
      fn = statement;
    }
  }
  if (!fn?.body) return [`${file}: no default export function`];
  const returns: ts.Expression[] = [];
  const body = fn.body;
  const visit = (node: ts.Node) => {
    if (node !== body && ts.isFunctionLike(node)) return;
    if (ts.isReturnStatement(node) && node.expression) {
      returns.push(node.expression);
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  if (returns.length === 0) return [`${file}: returns nothing`];
  return returns.flatMap((expression) => {
    let inner = expression;
    while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
    const opening = ts.isJsxElement(inner)
      ? inner.openingElement
      : ts.isJsxSelfClosingElement(inner)
        ? inner
        : null;
    const ok =
      opening?.tagName.getText(sf) === tag &&
      opening.attributes.properties.some(
        (p) =>
          ts.isJsxAttribute(p) &&
          p.name.getText(sf) === "at" &&
          p.initializer !== undefined &&
          ts.isStringLiteral(p.initializer) &&
          p.initializer.text === key,
      );
    return ok
      ? []
      : [
          `${file}:${sf.getLineAndCharacterOfPosition(expression.getStart(sf)).line + 1}: returns other than <${tag} at="${key}">`,
        ];
  });
}
