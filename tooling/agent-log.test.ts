import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { describe, expect, it } from "vitest";

// The agent's log stays under 1 MiB (HANDOFF, "Things that bite"). Past it
// Biome warns in every `pnpm lint:fix`, and GitHub called #322 CONFLICTING
// though it merged clean, so no `pull_request` workflow ran at all: no CI, no
// `measure` label. #326 moved the oldest entries out by hand once it was past.
// This test says so while there is still room for a few more entries, so the
// move is an ordinary PR, not a stalled one. The files the entries moved to
// stay under the limit too, LOG.md's header links every one of them, and the
// brief's catch-up still points there.

const root = join(__dirname, "..");
const LOG = "docs/agent/LOG.md";
const ARCHIVE = "docs/agent/log";
const BRIEF = "docs/AGENT.md";

/** Biome's default `files.maxSize`, and where GitHub stopped merging #322's diff. */
const MIB = 1024 * 1024;
/** LOG.md fails here, a few entries before the cliff. */
const LOG_LIMIT = MIB - 64 * 1024;

const MOVE_THEM =
  "Move the oldest entries, word for word, to docs/agent/log/<dates>.md (each under 1 MiB), and link the new file from LOG.md's header.";

function bytes(path: string): number {
  return statSync(join(root, path)).size;
}

function archived(): string[] {
  return readdirSync(join(root, ARCHIVE))
    .filter((name) => name.endsWith(".md"))
    .sort();
}

/** The `log/…` links in LOG.md's lines before its first entry. */
function headerLinks(): string[] {
  const text = readFileSync(join(root, LOG), "utf8");
  const header = text.split(/^## /m)[0] ?? "";
  return [...header.matchAll(/\]\((log\/[^)\s]+\.md)\)/g)].map(
    (match) => match[1] as string,
  );
}

describe("the agent's log", () => {
  it(`keeps LOG.md under ${LOG_LIMIT} bytes, with room before 1 MiB`, () => {
    const size = bytes(LOG);
    expect(size, `${LOG} is ${size} bytes. ${MOVE_THEM}`).toBeLessThan(
      LOG_LIMIT,
    );
  });

  it("keeps every file of old entries under 1 MiB", () => {
    const files = archived();
    expect(files.length).toBeGreaterThan(0);
    for (const name of files) {
      const path = posix.join(ARCHIVE, name);
      const size = bytes(path);
      expect(size, `${path} is ${size} bytes: split it by date.`).toBeLessThan(
        MIB,
      );
    }
  });

  it("links every file of old entries from LOG.md's header, and each link leads to one", () => {
    const links = headerLinks();
    for (const link of links) {
      expect(existsSync(join(root, "docs/agent", link)), link).toBe(true);
    }
    const linked = new Set(links.map((link) => posix.basename(link)));
    for (const name of archived()) {
      expect(
        linked.has(name),
        `${ARCHIVE}/${name} is not linked from ${LOG}'s header`,
      ).toBe(true);
    }
  });

  it("is where the brief's catch-up sends a run for the older entries", () => {
    const brief = readFileSync(join(root, BRIEF), "utf8");
    const catchUp = brief
      .split("1. **Catch up.**")[1]
      ?.split("2. **Sync.**")[0];
    expect(catchUp, "the brief's catch-up step").toBeDefined();
    expect(catchUp).toContain(LOG);
    expect(catchUp).toContain(`${ARCHIVE}/`);
  });
});

describe("the header's links", () => {
  it("are read from the lines before the first entry only", () => {
    const links = headerLinks();
    expect(links.length).toBe(archived().length);
    expect(links.every((link) => link.startsWith("log/"))).toBe(true);
  });
});
