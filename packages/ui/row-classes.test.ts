import { readFileSync } from "node:fs";
import { avatarHue } from "@domain/people";
import { ChevronRight } from "lucide-react";
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { compile } from "tailwindcss";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Avatar, AvatarStack } from "./avatar";
import { Badge } from "./badge";
import { DataTable, type DataTableProps } from "./data-table";
import { ListRow, type ListRowProps } from "./list-row";
import { PersonAvatar, PersonRow, type PersonRowProps } from "./person-row";
import { RowChevron } from "./row-chevron";

/*
 * The heavy pages, step 1 (docs/agent/plans/heavy-rows-plan.md): the styles
 * every row repeated are classes of app/globals.css's components layer,
 * written once, and nothing on screen changes. So:
 * - each class compiles, through Tailwind's own compiler, to exactly the
 *   declarations of the utilities it took out of its component (REPLACED, as
 *   they were at 70c3d93), variants and pseudo-elements included, plus what
 *   lucide wrote as attributes and the avatar's inline gradient (WRITTEN);
 * - the components layer comes before the utilities in the stylesheet as
 *   built, so a caller's utility wins;
 * - every class a row draws is defined: ours in the components layer, the
 *   rest as Tailwind's utilities, and no class of ours is also a utility
 *   (`table-row` and `table-cell` are);
 * - the rows draw the same elements as before, the chevron with lucide's path;
 * - each state gives each element its own classes (the hairline, the bar, the
 *   press, the avatar's size, the badge's tone), so with REPLACED each state
 *   is tied to the utilities it drew at 70c3d93;
 * - five elements stay under a size budget (a link ListRow, a PersonRow
 *   link, each Badge tone, an Avatar, a DataTable row), so the long strings
 *   don't creep back.
 * The browser's computed styles on the /design twins are compared outside the
 * unit tests (the plan's section 5), at rest and under reduced motion: the
 * transitions and the hover, press and focus states are proven here only.
 */

vi.mock("next/link", async () => {
  const { createElement: element } = await import("react");
  return {
    default: ({
      children,
      href,
      onNavigate: _onNavigate,
      ...rest
    }: Record<string, unknown>) =>
      element("a", { href, ...rest }, children as never),
  };
});

/** What each class took out of its component, as it was at 70c3d93. */
const REPLACED: Record<string, string> = {
  "row-line":
    "not-first:before:absolute not-first:before:end-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-[''] not-first:before:start-4",
  "row-line-lead":
    "not-first:before:absolute not-first:before:end-0 not-first:before:top-0 not-first:before:h-px not-first:before:bg-line not-first:before:content-[''] not-first:before:start-[68px]",
  "list-row":
    "relative flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-start",
  "row-press":
    "transition-colors duration-150 ease-calm hover:bg-surface-2 active:bg-surface-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
  "row-focus":
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
  "row-current":
    "after:absolute after:inset-y-2 after:start-0 after:w-1 after:rounded-full after:bg-accent after:content-['']",
  "row-current-wide":
    "md:after:absolute md:after:inset-y-2 md:after:start-0 md:after:w-1 md:after:rounded-full md:after:bg-accent md:after:content-['']",
  "row-leading":
    "flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-2 font-medium text-ink-2 text-sm",
  "row-text": "flex min-w-0 flex-1 flex-col",
  "row-title": "font-medium text-ink",
  "row-sub": "text-ink-2 text-sm",
  "row-chevron": "size-5 shrink-0 text-ink-2 rtl:-scale-x-100",
  "person-row": "relative flex min-h-16 flex-col justify-center gap-2.5",
  "person-row-link": "flex min-h-16 items-center gap-3 px-4 py-2.5",
  badge:
    "inline-flex min-h-[26px] items-center gap-1.5 rounded-full px-2.5 font-semibold text-sm",
  "badge-neutral": "bg-surface-2 text-ink-2",
  "badge-accent":
    "bg-accent-soft text-ink before:size-1.5 before:rounded-full before:bg-accent before:content-['']",
  "badge-success":
    "bg-success-soft text-success before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
  "badge-warning":
    "bg-warning-soft text-warning before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
  "badge-danger":
    "bg-danger-soft text-danger before:size-1.5 before:shrink-0 before:rounded-full before:bg-current before:content-['']",
  avatar:
    "relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-bold text-white",
  "avatar-sm": "size-8 text-[11px]",
  "avatar-md": "size-10 text-sm",
  "avatar-xl": "size-24 text-2xl",
  "avatar-face":
    "relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2 text-ink-2",
  "table-tr": "border-line border-t",
  "table-tr-pick":
    "transition-colors duration-150 ease-calm hover:bg-surface-2",
  // A cell start-aligned; an end-aligned one adds the utility `text-end`,
  // which wins over the components layer as it did over `text-start`.
  "table-head":
    "px-4 py-3 align-middle text-start bg-surface font-medium text-ink-2 text-sm",
  "table-first":
    "px-4 py-3 align-middle text-start sticky start-0 h-11 bg-surface font-medium text-ink",
  "table-first-pick": "group-hover:bg-surface-2",
  "table-td": "px-4 py-3 align-middle text-start text-ink",
  "table-pick":
    "flex min-h-11 w-full items-center text-start focus-visible:outline-2 focus-visible:outline-accent",
};

/** What a class writes beyond its utilities. */
const WRITTEN: Record<string, Record<string, string>> = {
  // lucide's attributes on its <svg>.
  "row-chevron": {
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "2",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  },
  // The inline style each avatar carried, its hue now a custom property.
  avatar: {
    background:
      "linear-gradient(160deg, oklch(0.62 0.1 var(--avatar-hue)), oklch(0.45 0.1 var(--avatar-hue)))",
  },
};

// --- The stylesheet, compiled by Tailwind as the build does ---------------

const GLOBALS = readFileSync("app/globals.css", "utf8");

/** A class name as a selector writes it (CSS.escape, for ASCII names). */
function escapeClass(name: string): string {
  return name.replace(/[^\w-]/g, (c) => `\\${c}`);
}

/** Matches `.name` in a selector, and not a longer name it starts. */
function classPattern(name: string): RegExp {
  const escaped = escapeClass(name).replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  return new RegExp(`\\.${escaped}(?![\\w-]|\\\\)`, "g");
}

type Declaration = {
  layer: string | null;
  /** The at-rules around it, outside in, layers left out. */
  at: string[];
  selector: string;
  property: string;
  value: string;
};

/** A value as written, its spaces collapsed, none inside brackets' edges. */
function tidy(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/\(\s/g, "(")
    .replace(/\s\)/g, ")")
    .trim();
}

/** A nested selector inside `parent`, as CSS nesting resolves it. */
function nest(parent: string, child: string): string {
  if (!parent) return child;
  return child.includes("&")
    ? child.replaceAll("&", parent)
    : `${parent} ${child}`;
}

/**
 * Every declaration of a stylesheet, its nesting resolved: what Tailwind's
 * output is made of (rules, nested rules and at-rules, no stray braces in
 * strings that matter here).
 */
function declarations(css: string): Declaration[] {
  const found: Declaration[] = [];
  let i = 0;
  const read = (layer: string | null, at: string[], selector: string) => {
    let buffer = "";
    const flush = () => {
      const text = buffer.trim();
      buffer = "";
      if (!text || text.startsWith("@")) return;
      const colon = text.indexOf(":");
      if (colon < 0) return;
      found.push({
        layer,
        at,
        selector,
        property: text.slice(0, colon).trim(),
        value: tidy(text.slice(colon + 1)),
      });
    };
    while (i < css.length) {
      const c = css[i] as string;
      if (c === "/" && css[i + 1] === "*") {
        i = css.indexOf("*/", i + 2) + 2;
      } else if (c === "\\") {
        // An escaped character, as in `.content-\[\'\'\]`.
        buffer += css.slice(i, i + 2);
        i += 2;
      } else if (c === '"' || c === "'") {
        let end = i + 1;
        while (end < css.length && css[end] !== c) {
          end += css[end] === "\\" ? 2 : 1;
        }
        buffer += css.slice(i, end + 1);
        i = end + 1;
      } else if (c === "{") {
        const prelude = tidy(buffer);
        buffer = "";
        i += 1;
        if (prelude.startsWith("@layer")) {
          read(prelude.slice("@layer".length).trim(), at, selector);
        } else if (prelude.startsWith("@")) {
          read(layer, [...at, prelude], selector);
        } else {
          read(layer, at, nest(selector, prelude));
        }
      } else if (c === "}") {
        flush();
        i += 1;
        return;
      } else if (c === ";") {
        flush();
        i += 1;
      } else {
        buffer += c;
        i += 1;
      }
    }
    flush();
  };
  read(null, [], "");
  return found;
}

/**
 * What the declarations that name `.name` in their selector set, by where
 * (at-rules and the selector, the class as `&`): the last one of a property
 * wins, as in the cascade within one layer.
 */
function effect(
  all: Declaration[],
  layer: string,
  names: string[],
): Record<string, Record<string, string>> {
  const result: Record<string, Record<string, string>> = {};
  for (const one of all) {
    if (one.layer !== layer) continue;
    const name = names.find((n) => classPattern(n).test(one.selector));
    if (name === undefined) continue;
    const where = [...one.at, one.selector.replace(classPattern(name), "&")]
      .join(" ")
      .trim();
    result[where] = { ...result[where], [one.property]: one.value };
  }
  return result;
}

/** The class names the components layer defines, in order. */
function componentClasses(): string[] {
  const at = GLOBALS.indexOf("@layer components {");
  expect(at, "a components layer in app/globals.css").toBeGreaterThan(0);
  let depth = 0;
  let end = at;
  for (let i = GLOBALS.indexOf("{", at); i < GLOBALS.length; i += 1) {
    if (GLOBALS[i] === "{") depth += 1;
    if (GLOBALS[i] === "}") depth -= 1;
    if (depth === 0) {
      end = i;
      break;
    }
  }
  const body = GLOBALS.slice(at, end).replace(/\/\*[\s\S]*?\*\//g, "");
  return [...body.matchAll(/^\s*\.([\w-]+)\s*\{/gm)].map((m) => m[1] ?? "");
}

/**
 * The cascade layers in the order they are first named, by a statement or a
 * block alike: the order that decides which layer wins.
 */
function layerOrder(css: string): string[] {
  const order: string[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of text.matchAll(/@layer\s+([^{;]*)[{;]/g)) {
    for (const name of (m[1] ?? "").split(",")) {
      const one = name.trim();
      if (one && !order.includes(one)) order.push(one);
    }
  }
  return order;
}

/** A stylesheet compiled by Tailwind as the build does. */
async function compileCss(css: string) {
  return compile(css, {
    base: "app",
    loadStylesheet: async (id, base) => {
      if (id !== "tailwindcss") throw new Error(`Unexpected import ${id}`);
      const path = "node_modules/tailwindcss/index.css";
      return { path, base, content: readFileSync(path, "utf8") };
    },
  });
}

let built: (candidates: string[]) => string;

beforeAll(async () => {
  const compiler = await compileCss(GLOBALS);
  built = (candidates) => compiler.build(candidates);
});

// --- What the rows draw -----------------------------------------------------

/** Every state of every changed component, as the server draws it. */
function drawings(): Record<string, string> {
  const draw = (node: ReactElement) => renderToString(node);
  const row = (props: ListRowProps) => draw(createElement(ListRow, props));
  const person = (props: PersonRowProps) =>
    draw(createElement("ul", null, createElement(PersonRow, props)));
  const table = (props: Partial<DataTableProps>) =>
    draw(
      createElement(DataTable, {
        caption: "People",
        columns: [
          { key: "name", label: "Name" },
          { key: "hours", label: "Hours", align: "end", numeric: true },
          { key: "role", label: "Role" },
        ],
        rows: [
          {
            key: "a",
            cells: { name: "Noa Cohen", hours: "8:00", role: "Manager" },
          },
          { key: "b", cells: { name: "Dan Levi", hours: "6:30" } },
        ],
        ...props,
      }),
    );
  return {
    linkRow: row({
      href: "/team/a",
      title: "Noa Cohen",
      subtitle: "Manager",
      leading: "NC",
      trailing: "8:00",
      current: true,
    }),
    wideRow: row({ href: "/team/a", title: "Noa", current: "wide" }),
    buttonRow: row({ onClick: () => {}, title: "Noa", busy: true }),
    disabledRow: row({ onClick: () => {}, title: "Noa", disabled: true }),
    waitingRow: row({
      submit: true,
      title: "Noa",
      disabled: "focusable",
      leading: "NC",
    }),
    plainRow: row({ title: "Noa", subtitle: "Manager", leading: "NC" }),
    personLink: person({
      name: "Noa Cohen",
      href: "/team/a",
      title: "Noa Cohen",
      subtitle: "Manager",
      trailing: "8:00",
      below: "action",
    }),
    personPlain: person({ name: null, title: "Somebody", below: "action" }),
    avatars: draw(
      createElement(
        "div",
        null,
        ...(["sm", "md", "xl"] as const).flatMap((size) => [
          createElement(Avatar, { key: `a${size}`, name: "Noa Cohen", size }),
          createElement(PersonAvatar, { key: `f${size}`, name: null, size }),
        ]),
        createElement(AvatarStack, {
          key: "stack",
          people: [{ name: "Noa Cohen" }, { name: "Dan Levi" }],
        }),
      ),
    ),
    badges: draw(
      createElement(
        "div",
        null,
        createElement(Badge, { key: "none" }, "1"),
        ...(["neutral", "accent", "success", "warning", "danger"] as const).map(
          (tone) => createElement(Badge, { key: tone, tone }, "2"),
        ),
      ),
    ),
    pickTable: table({
      onSelect: () => {},
      selected: "a",
      rowHint: "Opens the month",
    }),
    chooseTable: table({ onSelect: () => {} }),
    readTable: table({}),
    controlsTable: table({ controls: true }),
  };
}

/** The class names in some HTML. */
function classesIn(html: string): string[] {
  return [
    ...new Set(
      [...html.matchAll(/\sclass="([^"]*)"/g)].flatMap((m) =>
        (m[1] ?? "").replaceAll("&amp;", "&").split(/\s+/).filter(Boolean),
      ),
    ),
  ];
}

/** The tags in some HTML, in order. */
function tagsIn(html: string): string[] {
  return [...html.matchAll(/<([a-z]+)[\s>]/g)].map((m) => m[1] ?? "");
}

/** Each element that has a class in some HTML, in order: "tag: classes". */
function classListsIn(html: string): string[] {
  return [...html.matchAll(/<([a-z]+)[^>]*?\sclass="([^"]*)"/g)].map(
    (m) => `${m[1]}: ${(m[2] ?? "").replaceAll("&amp;", "&")}`,
  );
}

describe("each row's styles, written once", () => {
  it("are the classes of the components layer, each once", () => {
    const ours = componentClasses();
    expect(ours.length).toBe(new Set(ours).size);
    expect([...ours].sort()).toEqual(Object.keys(REPLACED).sort());
  });

  it("come before the utilities in the stylesheet as built", async () => {
    // So a utility a caller passes beats every state of these classes, their
    // hover, press, focus, hairline and tablet states too, which it used to
    // lose to, and a cell's `text-end` beats its class's `text-start`
    // (README, "Classes drawn once per row"). The first layer named wins,
    // whether by a statement or a block.
    const rival = (css: string) =>
      layerOrder(css).filter((n) => n === "components" || n === "utilities");
    expect(rival(built([]))).toEqual(["components", "utilities"]);
    // A statement or a block before the import would flip it, and is caught.
    for (const before of [
      "@layer theme, base, utilities, components;",
      "@layer utilities {\n  .x { color: red; }\n}",
    ]) {
      const flipped = await compileCss(`${before}\n${GLOBALS}`);
      expect(rival(flipped.build([])), before).toEqual([
        "utilities",
        "components",
      ]);
    }
  });

  it("each compile to exactly the utilities they replaced", () => {
    const utilities = Object.values(REPLACED).flatMap((s) => s.split(" "));
    const all = declarations(built(utilities));
    for (const [name, replaced] of Object.entries(REPLACED)) {
      const expected = effect(all, "utilities", replaced.split(" "));
      expect(Object.keys(expected).length, name).toBeGreaterThan(0);
      if (WRITTEN[name]) {
        expected["&"] = { ...expected["&"], ...WRITTEN[name] };
      }
      expect(effect(all, "components", [name]), name).toEqual(expected);
    }
  });

  it("keep the variants' selectors: the hairline, the bars, the press, the mirror", () => {
    const all = declarations(built([]));
    const where = (name: string) =>
      Object.keys(effect(all, "components", [name])).sort();
    expect(where("row-line")).toEqual(["&:not(:first-child)::before"]);
    expect(where("row-current")).toEqual(["&::after"]);
    expect(where("row-current-wide")).toEqual([
      "@media (width >= 48rem) &::after",
    ]);
    expect(where("row-press")).toEqual([
      "&",
      "&:active",
      "&:focus-visible",
      "@media (hover: hover) &:hover",
      // The fills are mixed with the accent's hue, where a browser can.
      "@media (hover: hover) @supports (color: color-mix(in lab, red, red)) &:hover",
      "@supports (color: color-mix(in lab, red, red)) &:active",
      "@supports (color: color-mix(in lab, red, red)) &:focus-visible",
    ]);
    expect(where("row-chevron")).toEqual(["&", "&:dir(rtl)"]);
    expect(where("table-first-pick")).toEqual([
      "@media (hover: hover) :is(:where(.group):hover &)",
      "@media (hover: hover) @supports (color: color-mix(in lab, red, red)) :is(:where(.group):hover &)",
    ]);
  });

  it("draw what lucide's chevron and the avatar's inline style drew", () => {
    const lucide = renderToString(createElement(ChevronRight));
    for (const [property, value] of Object.entries(
      WRITTEN["row-chevron"] ?? {},
    )) {
      expect(lucide).toContain(` ${property}="${value}"`);
    }
    const hue = avatarHue("Noa Cohen");
    expect(
      WRITTEN.avatar?.background?.replaceAll("var(--avatar-hue)", `${hue}`),
    ).toBe(
      `linear-gradient(160deg, oklch(0.62 0.1 ${hue}), oklch(0.45 0.1 ${hue}))`,
    );
  });

  it("are no utility of Tailwind's own", () => {
    const ours = Object.keys(REPLACED);
    const all = declarations(built(ours));
    expect(
      ours.filter(
        (name) => Object.keys(effect(all, "utilities", [name])).length > 0,
      ),
    ).toEqual([]);
    // As `table-row` and `table-cell`, the plan's names, would be.
    const display = declarations(built(["table-row", "table-cell"]));
    for (const name of ["table-row", "table-cell"]) {
      expect(effect(display, "utilities", [name]), name).toEqual({
        "&": { display: name },
      });
    }
  });
});

describe("the rows", () => {
  it("draw only classes that are defined: ours in the components layer, the rest Tailwind's", () => {
    const ours = new Set(Object.keys(REPLACED));
    const drawn = [...new Set(Object.values(drawings()).flatMap(classesIn))];
    // Marks with no rule of their own: Tailwind's `group`, which
    // `table-first-pick`'s hover reads, and lucide's on the neutral face's
    // icon, the one lucide icon left in these components.
    const marks = drawn.filter(
      (name) => name === "group" || name.startsWith("lucide"),
    );
    expect(marks).toEqual([
      "lucide",
      "lucide-user-round",
      "lucide-user-2",
      "group",
    ]);
    const all = declarations(built(drawn));
    expect(
      drawn.filter(
        (name) =>
          !marks.includes(name) &&
          Object.keys(
            effect(all, ours.has(name) ? "components" : "utilities", [name]),
          ).length === 0,
      ),
    ).toEqual([]);
    // Every class of ours is drawn by some state.
    expect([...ours].filter((name) => !drawn.includes(name))).toEqual([]);
  });

  it("draw the same elements as before, the chevron lucide's path", () => {
    const drawn = drawings();
    expect(tagsIn(drawn.linkRow ?? "")).toEqual([
      "a",
      "span",
      "span",
      "span",
      "span",
      "span",
      "svg",
      "path",
    ]);
    expect(tagsIn(drawn.personLink ?? "")).toEqual([
      "ul",
      "li",
      "a",
      "span",
      "span",
      "span",
      "span",
      "span",
      "svg",
      "path",
      "div",
    ]);
    const lucide = renderToString(createElement(ChevronRight));
    const path = (html: string) => html.match(/<path d="([^"]*)"/)?.[1];
    expect(path(renderToString(createElement(RowChevron)))).toBe(path(lucide));
    expect(renderToString(createElement(RowChevron))).toBe(
      `<svg viewBox="0 0 24 24" aria-hidden="true" class="row-chevron"><path d="${path(lucide)}"></path></svg>`,
    );
    // The leading circle's icon keeps its size as a utility, which a size the
    // icon carries still loses to.
    expect(drawn.linkRow).toContain(
      '<span class="row-leading [&amp;_svg]:size-5">',
    );
  });

  it("give each state its own classes: the hairline, the bar, the press, the size, the tone", () => {
    // Each element of each state, with the classes it carries. Checked once
    // against 70c3d93: each list, its classes of ours put back as their
    // utilities (REPLACED) and merged as `cn` does, was the old element's
    // classes, but for lucide's marks on the chevron, which no rule reads.
    // With "each compile to exactly the utilities they replaced", that ties
    // every state to what it drew: a hairline from the text or after a
    // circle, the bar everywhere or from the tablet, an avatar's size, a
    // badge's tone.
    const drawn = drawings();
    const lists = (key: string) => classListsIn(drawn[key] ?? "");
    expect(lists("linkRow")).toEqual([
      "a: list-row row-line-lead row-current row-press",
      "span: row-leading [&_svg]:size-5",
      "span: row-text",
      "span: row-title",
      "span: row-sub",
      "span: shrink-0",
      "svg: row-chevron",
    ]);
    expect(lists("wideRow")).toEqual([
      "a: list-row row-line row-current-wide row-press",
      "span: row-text",
      "span: row-title",
      "svg: row-chevron",
    ]);
    expect(lists("buttonRow")).toEqual([
      "button: list-row row-line row-press",
      "span: row-text",
      "span: row-title",
      "svg: row-chevron",
    ]);
    expect(lists("disabledRow")).toEqual([
      "button: list-row row-line opacity-50",
      "span: row-text",
      "span: row-title",
      "svg: row-chevron",
    ]);
    expect(lists("waitingRow")).toEqual([
      "button: list-row row-line-lead opacity-50 row-focus",
      "span: row-leading [&_svg]:size-5",
      "span: row-text",
      "span: row-title",
      "svg: row-chevron",
    ]);
    expect(lists("plainRow")).toEqual([
      "div: list-row row-line-lead",
      "span: row-leading [&_svg]:size-5",
      "span: row-text",
      "span: row-title",
      "span: row-sub",
    ]);
    expect(lists("personLink")).toEqual([
      "li: person-row row-line-lead p-0",
      "a: person-row-link row-press",
      "span: avatar avatar-md",
      "span: row-text",
      "span: row-title",
      "span: row-sub",
      "span: shrink-0",
      "svg: row-chevron",
      "div: pe-4 ps-[68px] pb-2.5",
    ]);
    expect(lists("personPlain")).toEqual([
      "li: person-row row-line-lead px-4 py-2.5",
      "div: flex items-center gap-3",
      "span: avatar-face size-10 [&_svg]:size-5",
      "svg: lucide lucide-user-round lucide-user-2",
      "span: row-text",
      "span: row-title",
      "div: ps-[52px]",
    ]);
    const face = "svg: lucide lucide-user-round lucide-user-2";
    expect(lists("avatars")).toEqual([
      "span: avatar avatar-sm",
      "span: avatar-face size-8 [&_svg]:size-4",
      face,
      "span: avatar avatar-md",
      "span: avatar-face size-10 [&_svg]:size-5",
      face,
      "span: avatar avatar-xl",
      "span: avatar-face size-24 [&_svg]:size-10",
      face,
      "span: flex",
      "span: avatar avatar-sm shadow-[0_0_0_2px_var(--surface)]",
      "span: avatar avatar-sm shadow-[0_0_0_2px_var(--surface)] -ms-[7px]",
    ]);
    expect(lists("badges")).toEqual([
      "span: badge badge-neutral",
      "span: badge badge-neutral",
      "span: badge badge-accent",
      "span: badge badge-success",
      "span: badge badge-warning",
      "span: badge badge-danger",
    ]);
    const head = [
      "table: w-full border-collapse",
      "caption: sr-only",
      "th: table-head sticky start-0 z-10",
      "th: table-head text-end",
      "th: table-head",
    ];
    expect(lists("pickTable")).toEqual([
      "div: overflow-x-auto",
      ...head,
      "tr: group table-tr table-tr-pick",
      "th: table-first table-first-pick row-current",
      "button: table-pick",
      "td: table-td text-end",
      "span: tabular-nums",
      "td: table-td",
      "tr: group table-tr table-tr-pick",
      "th: table-first table-first-pick",
      "button: table-pick",
      "td: table-td text-end",
      "span: tabular-nums",
      "td: table-td",
    ]);
    // Read-only: no hover and no chosen row (its wrapper is the one the
    // keyboard scrolls, which this change left alone).
    expect(lists("readTable").slice(1)).toEqual([
      ...head,
      "tr: group table-tr",
      "th: table-first",
      "td: table-td text-end",
      "span: tabular-nums",
      "td: table-td",
      "tr: group table-tr",
      "th: table-first",
      "td: table-td text-end",
      "span: tabular-nums",
      "td: table-td",
    ]);
  });

  it("give the avatar its hue alone, and the gradient to its class", () => {
    const html = renderToString(createElement(Avatar, { name: "Noa Cohen" }));
    expect(html).toBe(
      `<span aria-hidden="true" class="avatar avatar-md" style="--avatar-hue:${avatarHue("Noa Cohen")}">NC</span>`,
    );
  });

  it("start-align a cell by its class, and end-align it by the utility", () => {
    const html = drawings().pickTable ?? "";
    expect(html).toContain(
      '<th scope="col" class="table-head sticky start-0 z-10">',
    );
    expect(html).toContain('<th scope="col" class="table-head text-end">');
    expect(html).toContain('<td class="table-td text-end">');
    expect(html).toContain('<td class="table-td">');
    expect(html).toContain(
      '<th scope="row" class="table-first table-first-pick row-current">',
    );
    expect(html).toContain('<tr class="group table-tr table-tr-pick">');
    expect(drawings().readTable).toContain('<tr class="group table-tr">');
  });

  it("stay under their size budgets", () => {
    // In characters of HTML, for the same words. At 70c3d93: 1,104 for the
    // link row, 1,249 for the person's, 134 to 239 for a badge, 245 for an
    // avatar and 563 for a table's row.
    const html = (node: ReactElement) => renderToString(node).length;
    expect(
      html(
        createElement(ListRow, {
          href: "/team/a",
          title: "Noa Cohen",
          subtitle: "Manager",
          leading: "NC",
          trailing: "8:00",
        }),
      ),
    ).toBeLessThanOrEqual(400);
    expect(
      html(
        createElement(PersonRow, {
          name: "Noa Cohen",
          href: "/team/a",
          title: "Noa Cohen",
          subtitle: "Manager",
          trailing: "8:00",
        }),
      ),
    ).toBeLessThanOrEqual(470);
    for (const tone of [
      "neutral",
      "accent",
      "success",
      "warning",
      "danger",
    ] as const) {
      expect(
        html(createElement(Badge, { tone }, "2")),
        tone,
      ).toBeLessThanOrEqual(60);
    }
    expect(
      html(createElement(Avatar, { name: "Noa Cohen" })),
    ).toBeLessThanOrEqual(100);
    const table = drawings().chooseTable ?? "";
    const row = table.match(/<tr class="group[\s\S]*?<\/tr>/)?.[0] ?? "";
    expect(row).toContain("Noa Cohen");
    expect(row.length).toBeLessThanOrEqual(320);
  });
});
