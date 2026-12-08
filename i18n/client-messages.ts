import { mergeMessages, pickMessages } from "@domain/messages";
import { type MessageTree, mergeWording, type Wording } from "@domain/wording";
import map from "./client-messages.json";

/*
 * Which part of the messages each boundary sends the browser (fix F8: each
 * screen gets only the messages it uses): the root (""), each frame and
 * each area, by its folder under app/. client-messages.json is written by
 * `pnpm messages:map` from the code (tooling/client-messages.ts), and names
 * paths, never words. Read by server files and tests only.
 */

/** A boundary: "" for the root, or a folder under app/ with a layout that sends its words. */
export type MessagesAt = keyof typeof map;

const CLIENT_MESSAGES: Readonly<Record<MessagesAt, readonly string[]>> = map;

/** The boundaries, root first. */
export const BOUNDARIES = Object.keys(CLIENT_MESSAGES) as MessagesAt[];

/** The paths a boundary adds, as the map lists them. */
export function pathsAt(at: MessagesAt): readonly string[] {
  return CLIENT_MESSAGES[at];
}

/** The words a boundary adds to those above it. */
export function messagesAt(all: MessageTree, at: MessagesAt): MessageTree {
  return pickMessages(all, CLIENT_MESSAGES[at]);
}

/** Whether boundary `above` is `at` or one of its ancestors. */
const isAbove = (above: string, at: string) =>
  above === "" || at === above || at.startsWith(`${above}/`);

/** The boundaries a route folder sits under, root first. */
export function chainOf(folder: string): MessagesAt[] {
  return BOUNDARIES.filter((at) => isAbove(at, folder)).sort(
    (a, b) =>
      (a === "" ? 0 : a.split("/").length) -
      (b === "" ? 0 : b.split("/").length),
  );
}

/**
 * What the browser has under a route folder, folded as its providers fold
 * it: the root's words, then each boundary's laid over them. Under the
 * app's frame, a business's sentences (`wording`) go on the frame's words
 * after it (WordingProvider) and on every area's own. For tests.
 */
export function messagesForRoute(
  folder: string,
  all: MessageTree,
  wording?: Wording,
): MessageTree {
  let tree: MessageTree = {};
  for (const at of chainOf(folder)) {
    const inApp = wording !== undefined && isAbove("(app)", at);
    const own = messagesAt(all, at);
    tree = mergeMessages(
      tree,
      inApp && at !== "(app)" ? mergeWording(own, wording) : own,
    );
    if (inApp && at === "(app)") tree = mergeWording(tree, wording);
  }
  return tree;
}
