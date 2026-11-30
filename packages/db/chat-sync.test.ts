import { chatFilePath, chatFileSrc } from "@domain/chat-files";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * What `/chat-sync` reads of the chats on a poll (`readChatSync`, the
 * measuring's fix F13), with the database stood in for: one
 * `rpc("chat_sync")` with the route's cursor or its look before it, a page
 * at most, its answer read through zod into the messages the route sends;
 * the version alone with no conversation; and, while the function is
 * missing on a project (until Migrate), the three reads exactly as before.
 */

type Answer = { data: unknown; error: { code?: string } | null };
type Call = { fn: string; args: unknown; single: boolean };

const db = vi.hoisted(() => ({
  calls: [] as Call[],
  /** Each function's answer; `chat_sync` as the test sets it. */
  functions: {} as Record<string, Answer>,
  tables: [] as string[],
}));

vi.mock("./supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("./supabase/server", () => ({
  createClient: async () => ({
    rpc: (fn: string, args: unknown) => {
      const call: Call = { fn, args, single: false };
      db.calls.push(call);
      const answer = db.functions[fn] ?? { data: null, error: null };
      return Object.assign(Promise.resolve(answer), {
        maybeSingle: () => {
          call.single = true;
          return Promise.resolve(answer);
        },
      });
    },
    from: (table: string) => {
      db.tables.push(table);
      return {};
    },
  }),
}));

const { CHAT_PAGE_SIZE, readChatSync } = await import("./chat");

const BUSINESS = "c1300000-0000-4000-b000-000000000001";
const CONVERSATION = "c1300000-0000-4000-a000-0000000000c1";
const VERSION = "0123456789abcdef0123456789abcdef";
const STAMP = "2026-11-30T10:00:00.123456+00:00";
const CURSOR = {
  at: "2026-11-30T09:59:58.654321+00:00",
  id: "c1300000-0000-4000-a000-000000000011",
};
const SINCE = "2026-11-30T09:59:48.654321Z";

/** A row of chat_page, as chat_sync writes it in its page. */
function row(n: number, over: Record<string, unknown> = {}) {
  return {
    id: `c1300000-0000-4000-a000-${String(n).padStart(12, "0")}`,
    author_id: "c1300000-0000-4000-a000-0000000000a1",
    kind: "text",
    body: `Hello ${n}`,
    file_kind: null,
    file_name: null,
    file_size: null,
    file_removed_at: null,
    file_path: null,
    thumb_path: null,
    pinned: false,
    created_at: `2026-11-30T09:59:5${n}.000001+00:00`,
    removed_at: null,
    removed_by: null,
    ...over,
  };
}

const PICTURE = chatFilePath(BUSINESS, CONVERSATION, "a".repeat(32), "webp");
const THUMB = chatFilePath(
  BUSINESS,
  CONVERSATION,
  "a".repeat(32),
  "webp",
  true,
);

function syncAnswers(data: unknown) {
  db.functions.chat_sync = { data, error: null };
}

beforeEach(() => {
  db.calls = [];
  db.tables = [];
  db.functions = {};
});

describe("readChatSync", () => {
  it("asks the database once, with the look before the cursor, the cursor or neither, a page at most", async () => {
    syncAnswers({
      version: VERSION,
      stamp: { kind: "team", changed: STAMP },
      page: [],
    });
    await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION.toUpperCase(),
      after: CURSOR,
      since: SINCE,
    });
    await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: null,
    });
    await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: null,
      since: null,
    });
    expect(CHAT_PAGE_SIZE).toBe(50);
    expect(db.calls).toEqual([
      {
        fn: "chat_sync",
        args: {
          business: BUSINESS,
          conversation: CONVERSATION,
          after_at: SINCE,
          page_limit: 50,
        },
        single: false,
      },
      {
        fn: "chat_sync",
        args: {
          business: BUSINESS,
          conversation: CONVERSATION,
          after_at: CURSOR.at,
          after_id: CURSOR.id,
          page_limit: 50,
        },
        single: false,
      },
      {
        fn: "chat_sync",
        args: {
          business: BUSINESS,
          conversation: CONVERSATION,
          page_limit: 50,
        },
        single: false,
      },
    ]);
    expect(db.tables).toEqual([]);
  });

  it("reads the version, the stamp and the page as the route sends them", async () => {
    syncAnswers({
      version: VERSION,
      stamp: { kind: "direct", changed: STAMP },
      page: [
        row(2, {
          kind: "announcement",
          pinned: true,
          file_kind: "image",
          file_name: "menu.webp",
          file_size: 1234,
          file_path: PICTURE,
          thumb_path: THUMB,
        }),
        row(1, {
          body: null,
          removed_at: "2026-11-30T09:59:59+00:00",
          removed_by: "c1300000-0000-4000-a000-0000000000a2",
          file_path: PICTURE,
        }),
      ],
    });
    const read = await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: SINCE,
    });
    expect(read.version).toBe(VERSION);
    expect(read.stamp).toEqual({ kind: "direct", changed: STAMP });
    expect(read.page).toEqual([
      {
        id: row(2).id,
        authorId: row(2).author_id,
        kind: "announcement",
        body: "Hello 2",
        fileKind: "image",
        fileName: "menu.webp",
        fileSize: 1234,
        fileGone: false,
        fileSrc: chatFileSrc(PICTURE),
        thumbSrc: chatFileSrc(THUMB),
        pinned: true,
        createdAt: row(2).created_at,
        removed: false,
        removedBy: null,
        draft: null,
      },
      {
        id: row(1).id,
        authorId: row(1).author_id,
        kind: "text",
        body: null,
        fileKind: null,
        fileName: null,
        fileSize: null,
        fileGone: false,
        // A removed message shows no file, whatever its row still says.
        fileSrc: null,
        thumbSrc: null,
        pinned: false,
        createdAt: row(1).created_at,
        removed: true,
        removedBy: "c1300000-0000-4000-a000-0000000000a2",
        draft: null,
      },
    ]);
    expect(read.page[0]?.fileSrc).toBe(`/chat-files/${PICTURE}`);
  });

  it("reads a stamp's kind it doesn't know leniently, and no stamp as none", async () => {
    syncAnswers({
      version: VERSION,
      stamp: { kind: "something new", changed: STAMP },
      page: [],
    });
    const lenient = await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: null,
      since: null,
    });
    expect(lenient.stamp).toEqual({ kind: "team", changed: STAMP });
    syncAnswers({ version: VERSION, stamp: null, page: [] });
    const none = await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: null,
      since: null,
    });
    expect(none).toEqual({ version: VERSION, stamp: null, page: [] });
  });

  it("throws on an answer that isn't one, and on any other error", async () => {
    const ask = () =>
      readChatSync({
        businessId: BUSINESS,
        conversationId: CONVERSATION,
        after: null,
        since: null,
      });
    for (const data of [
      null,
      "a version",
      { version: VERSION, stamp: null },
      { version: null, stamp: null, page: [] },
      { version: VERSION, stamp: { kind: "team" }, page: [] },
      { version: VERSION, stamp: null, page: [{ id: "x" }] },
      {
        version: VERSION,
        stamp: null,
        page: Array.from({ length: CHAT_PAGE_SIZE + 1 }, (_, n) => row(n)),
      },
    ]) {
      syncAnswers(data);
      await expect(ask(), JSON.stringify(data)).rejects.toThrow();
    }
    db.functions.chat_sync = { data: null, error: { code: "57014" } };
    await expect(ask()).rejects.toMatchObject({ code: "57014" });
    // Neither fell back to the reads of before.
    expect(db.calls.every((call) => call.fn === "chat_sync")).toBe(true);
  });

  it("falls back to exactly the three reads of before while the function is missing", async () => {
    db.functions = {
      chat_sync: { data: null, error: { code: "PGRST202" } },
      chat_version: { data: VERSION, error: null },
      chat_stamp: { data: { kind: "team", changed: STAMP }, error: null },
      chat_page: { data: [row(3)], error: null },
    };
    const since = await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: SINCE,
    });
    expect(since.version).toBe(VERSION);
    expect(since.stamp).toEqual({ kind: "team", changed: STAMP });
    expect(since.page.map((message) => message.id)).toEqual([row(3).id]);
    expect(db.calls.slice(1)).toEqual([
      {
        fn: "chat_version",
        args: { business: BUSINESS },
        single: false,
      },
      {
        fn: "chat_stamp",
        args: { business: BUSINESS, conversation: CONVERSATION },
        single: true,
      },
      {
        fn: "chat_page",
        args: {
          business: BUSINESS,
          conversation: CONVERSATION,
          after_at: SINCE,
          page_limit: 50,
        },
        single: false,
      },
    ]);

    db.calls = [];
    db.functions.chat_sync = { data: null, error: { code: "42883" } };
    await readChatSync({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: null,
    });
    expect(db.calls.find((call) => call.fn === "chat_page")?.args).toEqual({
      business: BUSINESS,
      conversation: CONVERSATION,
      after_at: CURSOR.at,
      after_id: CURSOR.id,
      page_limit: 50,
    });
  });

  it("reads the version alone with no conversation, and for one that isn't an id", async () => {
    db.functions.chat_version = { data: VERSION, error: null };
    for (const conversationId of [null, "not an id"]) {
      db.calls = [];
      expect(
        await readChatSync({
          businessId: BUSINESS,
          conversationId,
          after: null,
          since: null,
        }),
      ).toEqual({ version: VERSION, stamp: null, page: [] });
      expect(db.calls).toEqual([
        { fn: "chat_version", args: { business: BUSINESS }, single: false },
      ]);
    }
  });
});
