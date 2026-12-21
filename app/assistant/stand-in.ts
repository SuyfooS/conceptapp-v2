import "server-only";
import {
  type AssistantModel,
  answerText,
  type ModelRequest,
  type ModelTurn,
} from "@domain/assistant";
import { addDays } from "@domain/availability";

const usage = { input: 1200, output: 60, cacheRead: 0, cacheWrite: 0 };

function says(text: string): ModelTurn {
  return { content: [{ type: "text", text }], stop: "end", usage };
}

/** Today as the business part of the prompt says it ("Today: 2026-12-20 (…)"). */
function todayOf(request: ModelRequest): string {
  return (
    /Today: (\d{4}-\d{2}-\d{2})/.exec(request.system.context)?.[1] ??
    "2026-01-01"
  );
}

/**
 * A model for tests, answering from a script and in English only (the app's
 * own words stay in messages/*.json): it reads the week's hours when asked
 * about hours ("hours"), remembers what follows "remember:", answers "refuse" with a refusal, and otherwise repeats the
 * question. Never reachable on Vercel (`assistantModel`).
 */
export const standInModel: AssistantModel = {
  async call(request) {
    const last = request.messages.at(-1);
    if (!last) return says("Stand-in: nothing asked.");
    const result = last.content.find((block) => block.type === "tool_result");
    if (result && result.type === "tool_result") {
      const rows = (() => {
        try {
          const value: unknown = JSON.parse(result.content);
          return Array.isArray(value) ? value.length : null;
        } catch {
          return null;
        }
      })();
      return says(
        rows === null
          ? `Stand-in: the tool said ${result.content}`
          : `Stand-in: the tool gave ${rows} rows.`,
      );
    }
    const question = answerText(last.content);
    const offered = (name: string) =>
      !request.final && request.tools.some((tool) => tool.name === name);
    if (question === "refuse") return { content: [], stop: "refusal", usage };
    const fact = /^remember:\s*(.+)$/su.exec(question)?.[1];
    if (fact && offered("remember")) {
      return {
        content: [
          {
            type: "tool_use",
            id: "stand-in-1",
            name: "remember",
            input: { fact },
          },
        ],
        stop: "tool_use",
        usage,
      };
    }
    if (/hours/u.test(question) && offered("hours_worked")) {
      const today = todayOf(request);
      return {
        content: [
          {
            type: "tool_use",
            id: "stand-in-1",
            name: "hours_worked",
            input: { start_day: addDays(today, -6), end_day: today },
          },
        ],
        stop: "tool_use",
        usage,
      };
    }
    return says(`Stand-in answer to: ${question}`);
  },
};
