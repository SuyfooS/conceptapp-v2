import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import {
  ANSWER_MAX_TOKENS,
  ASSISTANT_MODEL,
  type AssistantModel,
  type Block,
  type ModelStop,
} from "@domain/assistant";
import { standInModel } from "./stand-in";

/**
 * The model behind the assistant: Claude Haiku 5.5 through Anthropic's SDK
 * once `ANTHROPIC_API_KEY` is set (Orel's, in Vercel only), or null while it
 * isn't, and the panel says the assistant isn't connected yet. A test run
 * that sets `ASSISTANT_STAND_IN=on` gets a stand-in that answers from a
 * script, never off Vercel's own machines: no deployment can answer with it.
 */
export function assistantModel(): AssistantModel | null {
  const key = process.env.ANTHROPIC_API_KEY;
  if (key) return claudeModel(new Anthropic({ apiKey: key, maxRetries: 2 }));
  return standInOn() ? standInModel : null;
}

function standInOn(): boolean {
  return process.env.ASSISTANT_STAND_IN === "on" && !process.env.VERCEL_ENV;
}

/**
 * Whether there is a model to answer: the button shows only then, so no
 * business meets an assistant that can't answer yet.
 */
export function assistantConnected(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY) || standInOn();
}

function stopOf(reason: string | null): ModelStop {
  if (reason === "tool_use") return "tool_use";
  if (reason === "max_tokens") return "max_tokens";
  if (reason === "refusal") return "refusal";
  return "end";
}

/** The answer's text and tool calls, as the conversation keeps them. */
function keptBlocks(content: Anthropic.ContentBlock[]): Block[] {
  return content.flatMap((block): Block[] => {
    if (block.type === "text")
      return block.text ? [{ type: "text", text: block.text }] : [];
    if (block.type === "tool_use") {
      const input =
        block.input &&
        typeof block.input === "object" &&
        !Array.isArray(block.input)
          ? (block.input as Record<string, unknown>)
          : {};
      return [{ type: "tool_use", id: block.id, name: block.name, input }];
    }
    return [];
  });
}

/**
 * One call, cached in two places: the tools with the fixed rules, the same
 * for every business, and then the business's own part with its memory,
 * the same for each of its questions that day. Thinking is off and effort
 * low: short answers over a few reads, at the lowest cost.
 */
export function claudeModel(client: Anthropic): AssistantModel {
  return {
    async call({ system, tools, messages, final }) {
      const offered = tools.map((tool, i) => ({
        name: tool.name,
        description: tool.description,
        input_schema: {
          ...tool.input_schema,
          required: [...tool.input_schema.required],
        },
        ...(i === tools.length - 1
          ? { cache_control: { type: "ephemeral" as const } }
          : {}),
      }));
      const response = await client.messages.create({
        model: ASSISTANT_MODEL,
        max_tokens: ANSWER_MAX_TOKENS,
        thinking: { type: "disabled" },
        output_config: { effort: "low" },
        system: [
          {
            type: "text",
            text: system.rules,
            cache_control: { type: "ephemeral" },
          },
          {
            type: "text",
            text: `${system.context}\n\n${system.memory}`,
            cache_control: { type: "ephemeral" },
          },
        ],
        ...(offered.length > 0
          ? {
              tools: offered,
              tool_choice: final
                ? { type: "none" as const }
                : { type: "auto" as const },
            }
          : {}),
        messages: messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      });
      return {
        content: keptBlocks(response.content),
        stop: stopOf(response.stop_reason),
        usage: {
          input: response.usage.input_tokens,
          output: response.usage.output_tokens,
          cacheRead: response.usage.cache_read_input_tokens ?? 0,
          cacheWrite: response.usage.cache_creation_input_tokens ?? 0,
        },
      };
    },
  };
}
