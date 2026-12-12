import { beforeEach, describe, expect, it, vi } from "vitest";

// Today's chat part and the frame's count on the Chat tab share one read of
// the person's chats (fix F6): `currentChatRows`, once per request, and no
// `chat_version`, which only the chat screens' sync needs. With the
// database stood in for, and React's `cache` stood in for by one that
// remembers per request as the server's does (in vitest `cache` calls
// straight through, so without the stand-in nothing here would be proved).

vi.mock("server-only", () => ({}));

const scope = vi.hoisted(() => {
  let memo = new Map<unknown, Map<string, unknown>>();
  return {
    reset: () => {
      memo = new Map();
    },
    cache:
      <A extends unknown[], R>(fn: (...args: A) => R) =>
      (...args: A): R => {
        const byFn = memo.get(fn) ?? new Map<string, unknown>();
        memo.set(fn, byFn);
        const key = JSON.stringify(args);
        if (!byFn.has(key)) byFn.set(key, fn(...args));
        return byFn.get(key) as R;
      },
  };
});
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: scope.cache,
}));

const mocks = vi.hoisted(() => ({
  chatAccess: vi.fn(),
  chatVersion: vi.fn(),
  getChatInbox: vi.fn(),
  getChatDirectory: vi.fn(),
  getWaitingAnnouncements: vi.fn(),
}));
vi.mock("@db/chat", () => ({
  chatNoticeSeen: vi.fn(),
  chatVersion: mocks.chatVersion,
  getChatDirectory: mocks.getChatDirectory,
  getChatInbox: mocks.getChatInbox,
  getWaitingAnnouncements: mocks.getWaitingAnnouncements,
}));
vi.mock("@db/chat-files", () => ({
  chatFilesAllowed: vi.fn(),
  getConversationPdfs: vi.fn(),
  getConversationPictures: vi.fn(),
}));
vi.mock("@db/departments", () => ({ getDepartments: vi.fn() }));
vi.mock("./chat-access", () => ({ chatAccess: mocks.chatAccess }));
vi.mock("../modules", () => ({ currentModuleSettings: vi.fn() }));
vi.mock("../wording", () => ({ translator: vi.fn() }));

const { currentChatHome, currentChatInbox, currentChatRows } = await import(
  "./chat"
);

const CAFE = "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa";
const NOA = "33333333-3333-4333-a333-333333333333";
const DANA = "44444444-4444-4444-a444-444444444444";
const KITCHEN = "55555555-5555-4555-a555-555555555555";
const TEAM = "66666666-6666-4666-a666-666666666666";
const GROUP = "77777777-7777-4777-a777-777777777777";

const row = (conversation: string, unread: number, department?: string) => ({
  conversation,
  kind: department ? "department" : "team",
  department: department ?? null,
  otherPerson: null,
  lastAt: null,
  lastAuthor: null,
  lastKind: null,
  lastPreview: null,
  lastFileKind: null,
  lastFileName: null,
  unread,
  muted: false,
  closed: false,
  pinnedWaiting: 0,
});

const announcement = (id: string, authorId: string) => ({
  id,
  authorId,
  body: "המטבח נסגר מוקדם היום",
  createdAt: "2026-12-08T07:00:00.000Z",
});

beforeEach(() => {
  scope.reset();
  vi.clearAllMocks();
  mocks.chatAccess.mockResolvedValue({
    businessId: CAFE,
    userId: NOA,
    timeZone: "Asia/Jerusalem",
    viewing: false,
  });
  mocks.chatVersion.mockResolvedValue("v1");
  mocks.getChatInbox.mockResolvedValue([
    row(TEAM, 3),
    row(GROUP, 0, KITCHEN),
    row("88888888-8888-4888-a888-888888888888", 1),
  ]);
  mocks.getChatDirectory.mockResolvedValue({
    departments: new Map([[KITCHEN, "מטבח"]]),
    members: new Map([[DANA, { name: "דנה" }]]),
  });
  mocks.getWaitingAnnouncements.mockResolvedValue([
    {
      conversation: GROUP,
      message: announcement("99999999-9999-4999-a999-999999999991", DANA),
    },
    {
      conversation: TEAM,
      message: announcement("99999999-9999-4999-a999-999999999992", NOA),
    },
  ]);
});

describe("Today's chat part", () => {
  it("shares the frame's one read of the chats and reads no version", async () => {
    // The frame's count, Today's part, and the frame again: one request.
    const frame = currentChatRows(CAFE);
    const home = await currentChatHome();
    await Promise.all([frame, currentChatRows(CAFE)]);

    expect(mocks.getChatInbox).toHaveBeenCalledTimes(1);
    expect(mocks.getChatInbox).toHaveBeenCalledWith(CAFE);
    expect(mocks.chatVersion).not.toHaveBeenCalled();
    expect(home?.chatsWithNew).toBe(2);
  });

  it("draws the same part as before from those rows", async () => {
    expect(await currentChatHome()).toEqual({
      business: CAFE,
      timeZone: "Asia/Jerusalem",
      now: expect.any(String),
      chatsWithNew: 2,
      waiting: [
        {
          id: "99999999-9999-4999-a999-999999999991",
          conversation: GROUP,
          group: "מטבח",
          author: "דנה",
          body: "המטבח נסגר מוקדם היום",
          createdAt: "2026-12-08T07:00:00.000Z",
        },
        {
          id: "99999999-9999-4999-a999-999999999992",
          conversation: TEAM,
          group: null,
          author: null,
          body: "המטבח נסגר מוקדם היום",
          createdAt: "2026-12-08T07:00:00.000Z",
        },
      ],
    });
  });

  it("counts nothing new on a project before chat ('notYet')", async () => {
    mocks.getChatInbox.mockResolvedValue("notYet");
    expect((await currentChatHome())?.chatsWithNew).toBe(0);
  });

  it("reads nothing while viewing as someone, or for someone without chat", async () => {
    mocks.chatAccess.mockResolvedValue({
      businessId: CAFE,
      userId: NOA,
      timeZone: "Asia/Jerusalem",
      viewing: true,
    });
    expect(await currentChatHome()).toBeNull();
    scope.reset();
    mocks.chatAccess.mockResolvedValue(null);
    expect(await currentChatHome()).toBeNull();
    expect(mocks.getChatInbox).not.toHaveBeenCalled();
  });
});

describe("the chat screens", () => {
  it("still read the version before the list", async () => {
    const order: string[] = [];
    mocks.chatVersion.mockImplementation(async () => {
      order.push("version");
      return "v1";
    });
    mocks.getChatInbox.mockImplementation(async () => {
      order.push("inbox");
      return [row(TEAM, 1)];
    });
    expect(await currentChatInbox(CAFE)).toEqual({
      version: "v1",
      rows: [row(TEAM, 1)],
    });
    expect(order).toEqual(["version", "inbox"]);
  });
});
