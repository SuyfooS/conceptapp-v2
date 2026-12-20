import type Anthropic from "@anthropic-ai/sdk";
import { toolsFor } from "@domain/assistant";
import { describe, expect, it, vi } from "vitest";

// The real model's call with Anthropic's client stood in for: what goes out
// (Haiku 5.5, thinking off, the two cached parts, no tool on the last round)
// and what is kept of what comes back (text and tool calls only).

vi.mock("server-only", () => ({}));

const { claudeModel, assistantModel } = await import("./model");

function fakeClient(response: unknown) {
  const create = vi.fn(async (_: unknown) => response);
  return {
    client: { messages: { create } } as unknown as Anthropic,
    create,
  };
}

function sentOf(create: ReturnType<typeof fakeClient>["create"]) {
  return (create.mock.calls[0]?.[0] ?? {}) as Record<string, unknown>;
}

const system = { rules: "rules", context: "context", memory: "<memory>" };
const messages = [
  { role: "user" as const, content: [{ type: "text" as const, text: "hi" }] },
];

describe("claudeModel", () => {
  it("asks Haiku 5.5, caching the rules with the tools and the business's part", async () => {
    const { client, create } = fakeClient({
      content: [
        { type: "thinking", thinking: "", signature: "x" },
        { type: "text", text: "Hello", citations: null },
        { type: "tool_use", id: "t1", name: "hours_worked", input: { a: 1 } },
      ],
      stop_reason: "tool_use",
      usage: {
        input_tokens: 10,
        output_tokens: 5,
        cache_read_input_tokens: 2000,
        cache_creation_input_tokens: null,
      },
    });
    const turn = await claudeModel(client).call({
      system,
      tools: toolsFor(["insights", "time_clock"], true),
      messages,
      final: false,
    });
    const request = sentOf(create);
    expect(request.model).toBe("claude-haiku-5-5");
    expect(request.thinking).toEqual({ type: "disabled" });
    expect(request.tool_choice).toEqual({ type: "auto" });
    expect(request.system).toEqual([
      { type: "text", text: "rules", cache_control: { type: "ephemeral" } },
      {
        type: "text",
        text: "context\n\n<memory>",
        cache_control: { type: "ephemeral" },
      },
    ]);
    const tools = request.tools as { name: string; cache_control?: unknown }[];
    expect(tools.map((t) => t.name)).toEqual(["hours_worked", "remember"]);
    expect(tools[0]?.cache_control).toBeUndefined();
    expect(tools[1]?.cache_control).toEqual({ type: "ephemeral" });
    expect(turn).toEqual({
      content: [
        { type: "text", text: "Hello" },
        { type: "tool_use", id: "t1", name: "hours_worked", input: { a: 1 } },
      ],
      stop: "tool_use",
      usage: { input: 10, output: 5, cacheRead: 2000, cacheWrite: 0 },
    });
  });

  it("offers no tool on the last round, and none at all when there are none", async () => {
    const answer = {
      content: [{ type: "text", text: "ok" }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    const last = fakeClient(answer);
    await claudeModel(last.client).call({
      system,
      tools: toolsFor(["insights", "time_clock"], false),
      messages,
      final: true,
    });
    expect(sentOf(last.create).tool_choice).toEqual({
      type: "none",
    });
    const bare = fakeClient(answer);
    const turn = await claudeModel(bare.client).call({
      system,
      tools: [],
      messages,
      final: false,
    });
    const request = sentOf(bare.create);
    expect(request.tools).toBeUndefined();
    expect(request.tool_choice).toBeUndefined();
    expect(turn.stop).toBe("end");
  });

  it("reads a refusal and a cut answer", async () => {
    for (const [reason, stop] of [
      ["refusal", "refusal"],
      ["max_tokens", "max_tokens"],
      ["pause_turn", "end"],
    ] as const) {
      const { client } = fakeClient({
        content: [],
        stop_reason: reason,
        usage: { input_tokens: 1, output_tokens: 0 },
      });
      expect(
        (
          await claudeModel(client).call({
            system,
            tools: [],
            messages,
            final: false,
          })
        ).stop,
      ).toBe(stop);
    }
  });
});

describe("assistantModel", () => {
  it("has none without the key, and the stand-in only off Vercel", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ASSISTANT_STAND_IN", "");
    expect(assistantModel()).toBeNull();
    vi.stubEnv("ASSISTANT_STAND_IN", "on");
    vi.stubEnv("VERCEL_ENV", "");
    expect(assistantModel()).not.toBeNull();
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(assistantModel()).toBeNull();
    vi.stubEnv("VERCEL_ENV", "production");
    expect(assistantModel()).toBeNull();
    vi.unstubAllEnvs();
  });

  it("uses the real model once the key is set", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-not-a-key");
    vi.stubEnv("ASSISTANT_STAND_IN", "on");
    const model = assistantModel();
    expect(model).not.toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("assistantConnected", () => {
  it("is false until the key is set, and the stand-in counts only off Vercel", async () => {
    const { assistantConnected } = await import("./model");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ASSISTANT_STAND_IN", "");
    expect(assistantConnected()).toBe(false);
    vi.stubEnv("ASSISTANT_STAND_IN", "on");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(assistantConnected()).toBe(false);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-not-a-key");
    expect(assistantConnected()).toBe(true);
    vi.unstubAllEnvs();
  });
});
