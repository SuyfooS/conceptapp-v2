import { chatCursor } from "@domain/chat";
import { syncWindowStart } from "@domain/chat-sync";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The chat sync with the database stood in for. A poll reads the chats once
// (`readChatSync`: the list's version, the conversation's stamp and its page
// in one request, the measuring's fix F13), and a quiet one answers 204 with
// nothing more read. The look again at a conversation (`r=1`): who confirmed
// a pinned announcement is counted for the moderators as the database says
// they are (`public.my_permissions`, through `getOwnPlace`'s `permissions`,
// which a business's denial for managers reaches), never from the role alone
// but for an owner; and a private chat, which has no announcements, never
// asks what they hold.

vi.mock("server-only", () => ({}));

const BUSINESS = "10000000-0000-4000-b000-000000000001";
const PERSON = "00000000-0000-4000-a000-000000000012";
const CONVERSATION = "40000000-0000-4000-a000-000000000001";
const VERSION = "0123456789abcdef0123456789abcdef";
const STAMP = "2026-11-15T08:00:00.123456+00:00";

const mocks = vi.hoisted(() => ({
  getOwnPlace: vi.fn(),
  permissions: vi.fn(),
  readChatSync: vi.fn(),
  chatVersion: vi.fn(),
  getConversationStamp: vi.fn(),
  getMessages: vi.fn(),
  getChatList: vi.fn(),
  getChatAuthors: vi.fn(),
  withOwnDrafts: vi.fn(),
  getMarkedMessages: vi.fn(),
  getPinnedState: vi.fn(),
}));
vi.mock("@/app/origin", () => ({ sameOriginRequest: async () => true }));
vi.mock("@db/session", () => ({ getOwnPlace: mocks.getOwnPlace }));
vi.mock("@db/chat", () => ({
  CHAT_PAGE_SIZE: 50,
  chatSeen: async () => null,
  chatVersion: mocks.chatVersion,
  getChatAuthors: mocks.getChatAuthors,
  getChatList: mocks.getChatList,
  getConversationStamp: mocks.getConversationStamp,
  getMarkedMessages: mocks.getMarkedMessages,
  getMessages: mocks.getMessages,
  getMessagesById: async () => [],
  getPinnedState: mocks.getPinnedState,
  readChatSync: mocks.readChatSync,
  withOwnDrafts: mocks.withOwnDrafts,
}));

const { GET } = await import("./route");
const { permissions: catalogue } = await import("@modules/registry");

/** Someone on the staff in role `role`, whom the database says holds `held`. */
function signedIn(role: string, held: string[]) {
  mocks.permissions.mockResolvedValue(held);
  mocks.getOwnPlace.mockResolvedValue({
    userId: PERSON,
    viewing: false,
    place: {
      businessId: BUSINESS,
      role,
      permissions: mocks.permissions,
      enabled: ["chat"],
    },
  });
}

/** A message of the conversation as `@db/chat` reads it. */
function message(id: string, createdAt: string) {
  return {
    id,
    authorId: PERSON,
    kind: "text" as const,
    body: "Hello",
    fileKind: null,
    fileName: null,
    fileSize: null,
    fileGone: false,
    fileSrc: null,
    thumbSrc: null,
    pinned: false,
    createdAt,
    removed: false,
    removedBy: null,
    draft: null,
  };
}

/** The conversation's newest message on screen, the poll's cursor. */
const NEWEST = message("50000000-0000-4000-a000-000000000001", STAMP);
const CURSOR = { at: NEWEST.createdAt, id: NEWEST.id };

/** The database's answer to one poll's chat read. */
function reads(
  over: Partial<{
    version: string | null;
    stamp: { kind: "team" | "direct"; changed: string } | null;
    page: ReturnType<typeof message>[];
  }> = {},
) {
  mocks.readChatSync.mockResolvedValue({
    version: VERSION,
    stamp: { kind: "team", changed: STAMP },
    page: [NEWEST],
    ...over,
  });
}

/** A poll as the screen asks it. */
const poll = (search: string) =>
  GET(new Request(`http://localhost:3000/chat-sync?${search}`));

/** The cursor as the screen sends it in the address. */
const AFTER = encodeURIComponent(chatCursor(CURSOR));

/** The burst's poll: the version, the conversation, its cursor and how many it holds in the look before it. */
const QUIET = `v=${VERSION}&c=${CONVERSATION}&after=${AFTER}&n=1`;

/** The screen looking again at the conversation, a group or a private chat. */
function lookAgain(kind: "team" | "direct") {
  reads({ stamp: { kind, changed: "2026-11-15T08:00:00+00:00" }, page: [] });
  return poll(`v=${VERSION}&c=${CONVERSATION}&m=00000000&r=1`);
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getPinnedState.mockResolvedValue([]);
  mocks.getMarkedMessages.mockResolvedValue([]);
  mocks.getChatList.mockResolvedValue([]);
  mocks.getChatAuthors.mockResolvedValue([]);
  mocks.withOwnDrafts.mockImplementation(
    async (messages: unknown[]) => messages,
  );
});

describe("the chat sync's reads", () => {
  it("answers a quiet poll 204 from one read of the chats, with nothing else read", async () => {
    signedIn("worker", []);
    reads();
    const out = await poll(QUIET);
    expect(out.status).toBe(204);
    expect(mocks.readChatSync).toHaveBeenCalledTimes(1);
    expect(mocks.readChatSync).toHaveBeenCalledWith({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: syncWindowStart(CURSOR.at),
    });
    for (const one of [
      mocks.chatVersion,
      mocks.getConversationStamp,
      mocks.getMessages,
      mocks.getChatList,
      mocks.getChatAuthors,
      mocks.withOwnDrafts,
      mocks.permissions,
    ]) {
      expect(one).not.toHaveBeenCalled();
    }
  });

  it("and with the screen's marks and the stamp unmoved, reads none of them again", async () => {
    signedIn("manager", ["chat.moderate"]);
    reads();
    const out = await poll(
      `${QUIET}&m=00000000&from=${AFTER}&cv=${encodeURIComponent(STAMP)}`,
    );
    expect(out.status).toBe(204);
    expect(mocks.readChatSync).toHaveBeenCalledTimes(1);
    expect(mocks.getMarkedMessages).not.toHaveBeenCalled();
    expect(mocks.getPinnedState).not.toHaveBeenCalled();
  });

  it("answers 404 for a conversation they don't read, and while chat isn't there", async () => {
    signedIn("worker", []);
    reads({ stamp: null, page: [] });
    expect((await poll(QUIET)).status).toBe(404);
    reads({ version: null });
    expect((await poll(QUIET)).status).toBe(404);
  });

  it("brings the list when its version moved, and what came after the cursor with a new one", async () => {
    signedIn("worker", []);
    const moved = "fedcba9876543210fedcba9876543210";
    reads({ version: moved });
    const list = await poll(QUIET);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      inbox: { version: moved, rows: [] },
      open: { conversation: CONVERSATION },
    });
    expect(mocks.getChatList).toHaveBeenCalledWith(BUSINESS);

    const later = message(
      "50000000-0000-4000-a000-000000000002",
      "2026-11-15T08:00:01.5+00:00",
    );
    reads({ page: [later, NEWEST] });
    const out = await poll(QUIET);
    expect(out.status).toBe(200);
    const answer = await out.json();
    expect(answer.inbox).toBeUndefined();
    expect(answer.open.messages.map((one: { id: string }) => one.id)).toEqual([
      NEWEST.id,
      later.id,
    ]);
    expect(answer.open.cursor).toBe(
      chatCursor({ at: later.createdAt, id: later.id }),
    );
    expect(answer.open.changed).toBe(STAMP);
  });

  it("reads the version alone with no conversation on screen", async () => {
    signedIn("worker", []);
    reads({ stamp: null, page: [] });
    expect((await poll(`v=${VERSION}`)).status).toBe(204);
    expect(mocks.readChatSync).toHaveBeenCalledWith({
      businessId: BUSINESS,
      conversationId: null,
      after: null,
      since: null,
    });
  });

  it("asks after the cursor alone when the screen doesn't say how many it holds before it", async () => {
    signedIn("worker", []);
    reads({ page: [] });
    await poll(`v=${VERSION}&c=${CONVERSATION}&after=${AFTER}`);
    expect(mocks.readChatSync).toHaveBeenCalledWith({
      businessId: BUSINESS,
      conversationId: CONVERSATION,
      after: CURSOR,
      since: null,
    });
  });
});

describe("the chat sync's look again", () => {
  it("counts readers for a manager the database says moderates", async () => {
    signedIn("manager", ["chat.announce", "chat.moderate"]);
    expect((await lookAgain("team")).status).toBe(200);
    expect(mocks.permissions).toHaveBeenCalledTimes(1);
    expect(mocks.permissions).toHaveBeenCalledWith(catalogue);
    expect(mocks.getPinnedState).toHaveBeenCalledWith(
      BUSINESS,
      CONVERSATION,
      PERSON,
      true,
    );
  });

  it("and not for a manager the business denied moderating, nor a worker", async () => {
    signedIn("manager", ["chat.announce", "chat.send_documents"]);
    await lookAgain("team");
    expect(mocks.getPinnedState).toHaveBeenLastCalledWith(
      BUSINESS,
      CONVERSATION,
      PERSON,
      false,
    );
    signedIn("worker", []);
    await lookAgain("team");
    expect(mocks.getPinnedState).toHaveBeenLastCalledWith(
      BUSINESS,
      CONVERSATION,
      PERSON,
      false,
    );
  });

  it("while an owner moderates always", async () => {
    signedIn("owner", []);
    await lookAgain("team");
    expect(mocks.getPinnedState).toHaveBeenCalledWith(
      BUSINESS,
      CONVERSATION,
      PERSON,
      true,
    );
  });

  it("never asks what they hold in a private chat", async () => {
    signedIn("manager", ["chat.moderate"]);
    expect((await lookAgain("direct")).status).toBe(200);
    expect(mocks.permissions).not.toHaveBeenCalled();
    expect(mocks.getPinnedState).not.toHaveBeenCalled();
  });
});

describe("the chat sync's session", () => {
  it("is signed out only when nobody is, and fails, to be asked again, when it couldn't be read now", async () => {
    mocks.getOwnPlace.mockResolvedValue(null);
    expect((await lookAgain("team")).status).toBe(401);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getOwnPlace.mockRejectedValue(
      Object.assign(new Error("fetch failed"), {
        name: "AuthRetryableFetchError",
      }),
    );
    const out = await lookAgain("team");
    expect(out.status).toBe(500);
    expect(mocks.readChatSync).not.toHaveBeenCalled();
    expect(mocks.getConversationStamp).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
