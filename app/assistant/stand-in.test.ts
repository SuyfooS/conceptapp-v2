import { toolsFor } from "@domain/assistant";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { standInModel } = await import("./stand-in");

const system = {
  rules: "",
  context: "Today: 2026-12-20 (Asia/Jerusalem)",
  memory: "",
};
const ask = (text: string) => [
  { role: "user" as const, content: [{ type: "text" as const, text }] },
];

describe("the stand-in model", () => {
  it("reads the week's hours when asked about hours", async () => {
    const turn = await standInModel.call({
      system,
      tools: toolsFor(["insights", "time_clock"], false),
      messages: ask("hours?"),
      final: false,
    });
    expect(turn.content).toEqual([
      {
        type: "tool_use",
        id: "stand-in-1",
        name: "hours_worked",
        input: { start_day: "2026-12-14", end_day: "2026-12-20" },
      },
    ]);
  });

  it("says how many rows a tool gave", async () => {
    const turn = await standInModel.call({
      system,
      tools: [],
      messages: [
        {
          role: "user",
          content: [
            { type: "tool_result", tool_use_id: "x", content: "[1,2]" },
          ],
        },
      ],
      final: false,
    });
    expect(turn.content).toEqual([
      { type: "text", text: "Stand-in: the tool gave 2 rows." },
    ]);
  });

  it("remembers only where it may, and otherwise repeats", async () => {
    const keeper = await standInModel.call({
      system,
      tools: toolsFor([], true),
      messages: ask("remember: closed on Fridays"),
      final: false,
    });
    expect(keeper.content[0]).toMatchObject({
      name: "remember",
      input: { fact: "closed on Fridays" },
    });
    const other = await standInModel.call({
      system,
      tools: [],
      messages: ask("remember: x"),
      final: false,
    });
    expect(other.content).toEqual([
      { type: "text", text: "Stand-in answer to: remember: x" },
    ]);
  });

  it("refuses when told to", async () => {
    const turn = await standInModel.call({
      system,
      tools: [],
      messages: ask("refuse"),
      final: false,
    });
    expect(turn.stop).toBe("refusal");
  });
});
