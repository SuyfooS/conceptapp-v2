import { readdirSync } from "node:fs";
import { join, posix } from "node:path";
import { pickMessages } from "@domain/messages";
import { editableKeys, type MessageTree, mergeWording } from "@domain/wording";
import {
  type AbstractIntlMessages,
  NextIntlClientProvider,
  useMessages,
} from "next-intl";
import { createElement, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  chainOf,
  type MessagesAt,
  messagesAt,
  messagesForRoute,
  pathsAt,
} from "@/i18n/client-messages";
import en from "@/messages/en.json";
import he from "@/messages/he.json";
import { WordingProvider } from "./(app)/wording-provider";
import { MoreMessages } from "./more-messages";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getMessages: async () => he }));
const { AllMessages, ClientMessages, RootMessages } = await import(
  "./client-messages"
);

/*
 * Each screen gets only the messages it uses (fix F8). What the browser has
 * under each route, folded as its providers fold it: the root's words, then
 * each frame's and area's laid over them, with a business's sentences on
 * the app's. No area loses a word of its frame, and the business's
 * sentences reach every area's words.
 */

const TREE = he as MessageTree;

/** Every route folder under app/ that draws a screen, the gallery aside: "" is the root. */
function routeFolders(dir = ""): string[] {
  const here = readdirSync(join(__dirname, dir), { withFileTypes: true });
  const own = here.some(
    (entry) =>
      entry.isFile() &&
      /^(page|loading|error|not-found)\.tsx?$/.test(entry.name),
  )
    ? [dir]
    : [];
  return [
    ...own,
    ...here
      .filter((entry) => entry.isDirectory())
      .map((entry) => posix.join(dir, entry.name))
      .filter((path) => path !== "design")
      .flatMap((path) => routeFolders(path)),
  ];
}

/** A business that replaced every sentence it may. */
const W = Object.fromEntries(
  editableKeys(TREE).map((key) => [key, `[${key}]`]),
);

/** Prints the words the part under the providers has. */
function Words() {
  return JSON.stringify(useMessages());
}

/** The providers a route folder's chain draws, in order, around `Words`. */
function folded(folder: string, wording?: typeof W): MessageTree {
  let node: ReactNode = createElement(Words);
  for (const at of [...chainOf(folder)].reverse()) {
    if (at === "") break;
    if (at === "(app)" && wording) {
      node = createElement(
        WordingProvider,
        { overrides: wording } as Parameters<typeof WordingProvider>[0],
        node,
      );
    }
    node = createElement(
      MoreMessages,
      { messages: messagesAt(TREE, at) as AbstractIntlMessages } as Parameters<
        typeof MoreMessages
      >[0],
      node,
    );
  }
  const html = renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      {
        locale: "he",
        timeZone: "Asia/Jerusalem",
        messages: messagesAt(TREE, "") as AbstractIntlMessages,
      } as unknown as Parameters<typeof NextIntlClientProvider>[0],
      node,
    ),
  );
  return JSON.parse(
    html
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&"),
  );
}

/** The paths a route folder's chain sends. */
const pathsOf = (folder: string) =>
  chainOf(folder).flatMap((at: MessagesAt) => pathsAt(at));

const inApp = (folder: string) =>
  folder === "(app)" || folder.startsWith("(app)/");

describe("each route's words, as its providers fold them (fix F8)", () => {
  const folders = routeFolders();

  it("finds the routes", () => {
    expect(folders).toContain("");
    expect(folders).toContain("(app)/team");
    expect(folders).toContain("(admin)/admin");
    expect(folders.length).toBeGreaterThan(80);
  });

  it.each(folders)(
    "%s: the chain's words, with the business's on the app's",
    (folder) => {
      const wording = inApp(folder) ? W : undefined;
      const expected = pickMessages(
        wording ? mergeWording(TREE, wording) : TREE,
        pathsOf(folder),
      );
      const drawn = folded(folder, wording);
      expect(drawn).toEqual(expected);
      // What the unit tests draw with is what the providers give.
      expect(messagesForRoute(folder, TREE, wording)).toEqual(expected);
    },
  );

  it("the root sends only what a screen's error draws", () => {
    expect(pathsAt("")).toEqual(["errors"]);
    expect(folded("")).toEqual({ errors: he.errors });
  });

  it("folds English the same way", () => {
    expect(messagesForRoute("(app)/me/file", en as MessageTree)).toEqual(
      pickMessages(en as MessageTree, pathsOf("(app)/me/file")),
    );
  });
});

describe("the server's providers", () => {
  /** The element a server provider returns, and the words it hands on. */
  async function handed(element: Promise<ReactNode>) {
    const drawn = await element;
    if (!isValidElement<{ messages: unknown }>(drawn)) {
      throw new Error("Not an element");
    }
    return { type: drawn.type, messages: drawn.props.messages };
  }

  it("RootMessages hands the root's words to next-intl, with the config's locale", async () => {
    const root = await handed(RootMessages({ children: null }));
    expect(root.type).toBe(NextIntlClientProvider);
    expect(root.messages).toEqual({ errors: he.errors });
  });

  it("ClientMessages hands an area's own words to MoreMessages", async () => {
    const area = await handed(
      ClientMessages({ at: "(app)/team", children: null }),
    );
    expect(area.type).toBe(MoreMessages);
    expect(area.messages).toEqual(messagesAt(TREE, "(app)/team"));
    expect(Object.keys(area.messages as object)).not.toContain("errors");
  });

  it("AllMessages hands the gallery every word", async () => {
    const all = await handed(AllMessages({ children: null }));
    expect(all.type).toBe(NextIntlClientProvider);
    expect(all.messages).toBe(he);
  });
});
