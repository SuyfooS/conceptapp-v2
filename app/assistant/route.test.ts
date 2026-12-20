import type {
  AssistantModel,
  ModelRequest,
  ModelTurn,
} from "@domain/assistant";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The assistant's route with the database, the session and the model stood
// in for (AI1b): who may ask, the key missing, the month's cap, a new
// conversation and one carried on, every turn kept in the right name and
// every call counted, the tools each person is offered, and a failure that
// answers in words instead of throwing.

vi.mock("server-only", () => ({}));

const BUSINESS = "10000000-0000-4000-b000-000000000001";
const PERSON = "00000000-0000-4000-a000-000000000012";
const CONVERSATION = "40000000-0000-4000-a000-000000000001";

const mocks = vi.hoisted(() => ({
  getCurrentMember: vi.fn(),
  assistantModel: vi.fn(),
  runTool: vi.fn(),
  getLatestConversation: vi.fn(),
  getConversation: vi.fn(),
  startConversation: vi.fn(),
  addOwnMessage: vi.fn(),
  addReply: vi.fn(),
  getMemories: vi.fn(),
  monthSpent: vi.fn(),
  recordUsage: vi.fn(),
  beginQuestion: vi.fn(),
  endQuestion: vi.fn(),
}));
vi.mock("@/app/origin", () => ({ sameOriginRequest: async () => true }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "he" }));
vi.mock("@db/session", () => ({ getCurrentMember: mocks.getCurrentMember }));
vi.mock("./model", () => ({ assistantModel: mocks.assistantModel }));
vi.mock("./tools", () => ({ runTool: mocks.runTool }));
vi.mock("@db/assistant", () => ({
  getLatestConversation: mocks.getLatestConversation,
  getConversation: mocks.getConversation,
  startConversation: mocks.startConversation,
  addOwnMessage: mocks.addOwnMessage,
  addReply: mocks.addReply,
  getMemories: mocks.getMemories,
  monthSpent: mocks.monthSpent,
  recordUsage: mocks.recordUsage,
  beginQuestion: mocks.beginQuestion,
  endQuestion: mocks.endQuestion,
}));

const { GET, POST } = await import("./route");

const usage = { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 };

function member(options: {
  role?: string;
  perms?: string[];
  modules?: string[];
  viewing?: boolean;
  budget?: unknown;
}) {
  const modules = options.modules ?? ["assistant", "insights", "time_clock"];
  return {
    userId: PERSON,
    viewing: options.viewing ? { id: "v" } : null,
    membership: {
      role: options.role ?? "manager",
      perms: options.perms ?? ["assistant.use", "manage.edit", "insights.view"],
      business: {
        id: BUSINESS,
        name: "Demo",
        place: { timeZone: "Asia/Jerusalem", shabbatCity: null },
        modules: modules.map((key) => ({
          key,
          enabled: true,
          settings:
            key === "assistant"
              ? { monthlyBudgetUsd: options.budget ?? 10 }
              : {},
        })),
      },
    },
  };
}

/** A model that answers from a script, and keeps what it was sent. */
function scripted(turns: ModelTurn[]) {
  const sent: ModelRequest[] = [];
  const model: AssistantModel = {
    async call(request) {
      sent.push({ ...request, messages: [...request.messages] });
      const next = turns.shift();
      if (!next) throw new Error("the script ran out");
      return next;
    },
  };
  mocks.assistantModel.mockReturnValue(model);
  return sent;
}

function ask(body: unknown) {
  return POST(
    new Request("http://localhost/assistant", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getCurrentMember.mockResolvedValue(member({}));
  mocks.monthSpent.mockResolvedValue(0);
  mocks.getMemories.mockResolvedValue(["Closed on Saturdays"]);
  mocks.startConversation.mockResolvedValue(CONVERSATION);
  mocks.getConversation.mockResolvedValue([]);
  mocks.getLatestConversation.mockResolvedValue(null);
  mocks.beginQuestion.mockResolvedValue({ outcome: "ok", ask: 7 });
  mocks.endQuestion.mockResolvedValue(undefined);
});

describe("who may ask", () => {
  it("answers 401 signed out", async () => {
    mocks.getCurrentMember.mockResolvedValue(null);
    expect((await ask({ conversation: null, text: "hi" })).status).toBe(401);
  });

  it("answers 404 with the module off, without the key, or while viewing", async () => {
    for (const options of [
      { modules: ["insights"] },
      { role: "worker", perms: [] },
      { viewing: true },
    ]) {
      mocks.getCurrentMember.mockResolvedValue(member(options));
      expect((await ask({ conversation: null, text: "hi" })).status).toBe(404);
      expect(
        (await GET(new Request("http://localhost/assistant"))).status,
      ).toBe(404);
    }
    expect(mocks.startConversation).not.toHaveBeenCalled();
  });

  it("lets a worker the business gave the key ask, without memories or remembering", async () => {
    mocks.getCurrentMember.mockResolvedValue(
      member({ role: "worker", perms: ["assistant.use", "insights.view"] }),
    );
    const sent = scripted([
      { content: [{ type: "text", text: "Hi" }], stop: "end", usage },
    ]);
    const answer = await (await ask({ conversation: null, text: "hi" })).json();
    expect(answer).toEqual({
      ok: true,
      conversation: CONVERSATION,
      text: "Hi",
    });
    expect(mocks.getMemories).not.toHaveBeenCalled();
    expect(sent[0]?.system.memory).toContain("(nothing yet)");
    expect(sent[0]?.tools.map((t) => t.name)).toEqual(["hours_worked"]);
  });

  it("refuses a question that isn't one", async () => {
    expect((await ask({ conversation: null, text: "" })).status).toBe(400);
    expect((await ask({ text: "hi" })).status).toBe(400);
    expect(
      (await ask({ conversation: null, text: "x".repeat(2001) })).status,
    ).toBe(400);
  });
});

describe("before the model", () => {
  it("says it isn't connected while the key is missing, and keeps nothing", async () => {
    mocks.assistantModel.mockReturnValue(null);
    const answer = await (await ask({ conversation: null, text: "hi" })).json();
    expect(answer).toEqual({
      ok: false,
      reason: "offline",
      conversation: null,
    });
    expect(mocks.startConversation).not.toHaveBeenCalled();
    expect(mocks.addOwnMessage).not.toHaveBeenCalled();
  });

  it("begins in the database with the team's cap, and says why it can't", async () => {
    scripted([]);
    mocks.getCurrentMember.mockResolvedValue(member({ budget: 5 }));
    for (const outcome of ["budget", "busy", "rate"] as const) {
      mocks.beginQuestion.mockResolvedValueOnce({ outcome });
      const answer = await (
        await ask({ conversation: null, text: "hi" })
      ).json();
      expect(answer).toEqual({
        ok: false,
        reason: outcome,
        conversation: null,
      });
    }
    expect(mocks.beginQuestion).toHaveBeenCalledWith(
      PERSON,
      BUSINESS,
      5_000_000,
    );
    expect(mocks.addOwnMessage).not.toHaveBeenCalled();
    expect(mocks.endQuestion).not.toHaveBeenCalled();
  });

  it("reads a cap that isn't a choice as 10 dollars", async () => {
    scripted([{ content: [{ type: "text", text: "ok" }], stop: "end", usage }]);
    mocks.getCurrentMember.mockResolvedValue(member({ budget: 1000 }));
    expect(
      (await (await ask({ conversation: null, text: "hi" })).json()).ok,
    ).toBe(true);
    expect(mocks.beginQuestion).toHaveBeenCalledWith(
      PERSON,
      BUSINESS,
      10_000_000,
    );
  });

  it("refuses a body past 16 KB before reading it", async () => {
    const response = await POST(
      new Request("http://localhost/assistant", {
        method: "POST",
        headers: { "content-length": "20000" },
        body: "x",
      }),
    );
    expect(response.status).toBe(413);
    expect(mocks.getCurrentMember).not.toHaveBeenCalled();
  });

  it("reads nothing a stranger sends", async () => {
    mocks.getCurrentMember.mockResolvedValue(null);
    expect((await ask({ conversation: null, text: "" })).status).toBe(401);
  });
});

describe("a question", () => {
  it("opens a conversation, keeps each turn in its own name and counts each call", async () => {
    const sent = scripted([
      {
        content: [
          {
            type: "tool_use",
            id: "t1",
            name: "hours_worked",
            input: { start_day: "2026-12-14", end_day: "2026-12-20" },
          },
        ],
        stop: "tool_use",
        usage,
      },
      { content: [{ type: "text", text: "40 hours" }], stop: "end", usage },
    ]);
    mocks.runTool.mockResolvedValue({ content: "[]", isError: false });
    const answer = await (
      await ask({ conversation: null, text: "  how many hours\nthis week? " })
    ).json();
    expect(answer).toEqual({
      ok: true,
      conversation: CONVERSATION,
      text: "40 hours",
    });
    expect(mocks.startConversation).toHaveBeenCalledWith(
      BUSINESS,
      "how many hours this week?",
    );
    expect(mocks.runTool).toHaveBeenCalledWith(BUSINESS, "hours_worked", {
      start_day: "2026-12-14",
      end_day: "2026-12-20",
    });
    // The question and the tool's result in the person's name; the model's
    // two turns by the server, for them.
    expect(mocks.addOwnMessage).toHaveBeenCalledTimes(2);
    expect(mocks.addReply).toHaveBeenCalledTimes(2);
    expect(mocks.addReply.mock.calls[0]?.[0]).toBe(PERSON);
    expect(mocks.recordUsage).toHaveBeenCalledTimes(2);
    expect(mocks.recordUsage).toHaveBeenCalledWith(BUSINESS, usage, 150);
    // Ended in the database, as it began.
    expect(mocks.endQuestion).toHaveBeenCalledWith(PERSON, 7);
    // The rules fixed, the business's part and its memory apart.
    expect(sent[0]?.system.context).toContain("Business: Demo");
    expect(sent[0]?.system.context).toContain("Answer in: Hebrew");
    expect(sent[0]?.system.memory).toContain("Closed on Saturdays");
    expect(sent[0]?.tools.map((t) => t.name)).toEqual([
      "hours_worked",
      "remember",
    ]);
  });

  it("carries on a conversation of theirs, mended where it was cut", async () => {
    mocks.getConversation.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "a" }] },
      {
        role: "assistant",
        content: [
          { type: "tool_use", id: "lost", name: "hours_worked", input: {} },
        ],
      },
    ]);
    const sent = scripted([
      { content: [{ type: "text", text: "b" }], stop: "end", usage },
    ]);
    const answer = await (
      await ask({ conversation: CONVERSATION, text: "again" })
    ).json();
    expect(answer.ok).toBe(true);
    expect(mocks.startConversation).not.toHaveBeenCalled();
    // The question left without its answer gives way to the new one.
    expect(sent[0]?.messages).toEqual([
      { role: "user", content: [{ type: "text", text: "again" }] },
    ]);
  });

  it("answers 404 for a conversation that isn't theirs", async () => {
    scripted([]);
    mocks.getConversation.mockResolvedValue(null);
    expect((await ask({ conversation: CONVERSATION, text: "hi" })).status).toBe(
      404,
    );
    expect(mocks.addOwnMessage).not.toHaveBeenCalled();
  });

  it("answers in words when the model fails, never throwing", async () => {
    mocks.assistantModel.mockReturnValue({
      call: async () => {
        throw Object.assign(new Error("overloaded"), { code: "529" });
      },
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const answer = await (
      await ask({ conversation: null, text: "secret words" })
    ).json();
    expect(answer).toEqual({
      ok: false,
      reason: "failed",
      conversation: CONVERSATION,
    });
    // Only the code is logged, never what was asked.
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret words");
    error.mockRestore();
  });
});

describe("opening the panel", () => {
  it("shows the newest conversation's questions and answers, and the state", async () => {
    mocks.assistantModel.mockReturnValue(null);
    mocks.getLatestConversation.mockResolvedValue(CONVERSATION);
    mocks.getConversation.mockResolvedValue([
      { role: "user", content: [{ type: "text", text: "a" }] },
      { role: "assistant", content: [{ type: "text", text: "b" }] },
    ]);
    mocks.monthSpent.mockResolvedValue(20_000_000);
    const state = await (
      await GET(new Request("http://localhost/assistant"))
    ).json();
    expect(state).toEqual({
      conversation: CONVERSATION,
      turns: [
        { role: "user", text: "a" },
        { role: "assistant", text: "b" },
      ],
      ready: false,
      overBudget: true,
    });
  });
});
