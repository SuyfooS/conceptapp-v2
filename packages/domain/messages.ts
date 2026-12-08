import type { MessageTree } from "./wording";

/*
 * The parts of the messages each screen sends to the browser (fix F8): the
 * root, each frame and each area sends only its own part, named in
 * i18n/client-messages.json by its paths, a namespace ("app.team") or one
 * word ("app.signOut"), and each provider lays its part over its parent's.
 */

/** Whether `path` is `under` itself or lies under it. */
function within(path: string, under: string): boolean {
  return path === under || path.startsWith(`${under}.`);
}

/**
 * The parts of a tree at these paths (a namespace, or one word), in the
 * tree's own shape. Each part is the tree's own object, not a copy, so a
 * part sent twice in one answer goes once (Flight keeps one per object).
 * A path not in the tree throws: the map was made from another tree.
 */
export function pickMessages(
  tree: MessageTree,
  paths: readonly string[],
): MessageTree {
  const picked: Record<string, unknown> = {};
  // A path under another goes with it: only the outer one is taken.
  for (const path of outermost(paths)) {
    const keys = path.split(".");
    let from = tree;
    let into = picked;
    for (const [i, key] of keys.entries()) {
      const next = from[key];
      if (next === undefined) throw new Error(`No "${path}" in the messages`);
      if (i === keys.length - 1) {
        into[key] = next;
        break;
      }
      if (typeof next === "string") {
        throw new Error(`"${path}" lies under a word, not a namespace`);
      }
      into[key] ??= {};
      into = into[key] as Record<string, unknown>;
      from = next;
    }
  }
  return picked as MessageTree;
}

/**
 * `own` laid over `parent` at every level, neither changed: a namespace in
 * both is merged, and a word of `own` wins. With nothing of its own,
 * `parent` itself, so a provider over it changes nothing for the parts that
 * read it.
 */
export function mergeMessages(
  parent: MessageTree,
  own: MessageTree,
): MessageTree {
  const keys = Object.keys(own);
  if (keys.length === 0) return parent;
  const merged: Record<string, MessageTree | string> = { ...parent };
  for (const key of keys) {
    const mine = own[key];
    const theirs = parent[key];
    if (mine === undefined) continue;
    merged[key] =
      typeof mine === "object" && typeof theirs === "object"
        ? mergeMessages(theirs, mine)
        : mine;
  }
  return merged;
}

/** The paths none of which lies under another of them, each once, sorted. */
export function outermost(paths: readonly string[]): string[] {
  const unique = [...new Set(paths)].sort();
  return unique.filter(
    (path) => !unique.some((other) => other !== path && within(path, other)),
  );
}

/** The paths not carried already: neither equal to nor under one of `carried`. */
export function notCarried(
  paths: readonly string[],
  carried: readonly string[],
): string[] {
  return paths.filter((path) => !carried.some((c) => within(path, c)));
}
