import "server-only";
import {
  MEMORIES_READ,
  type StoredMessage,
  storedMessageSchema,
  type TokenUsage,
  usageMonth,
} from "@domain/assistant";
import type { Json } from "./database.types";
import { isMissingFunction } from "./missing";
import { createAdminClient } from "./supabase/admin";
import { createClient } from "./supabase/server";

/**
 * The AI assistant's reads and writes (AI1b). What the person does goes
 * under their own session, so the database decides (`private.assistant_user`
 * and its RLS): starting a conversation, adding their question and the
 * tools' results, reading their own conversation and their business's
 * memories, remembering. What the model says and what it cost go through the
 * secret key, with the person named as `actor`, so no browser can write an
 * answer in the model's name or a cost of its own: the route has checked who
 * asks first. Nothing here logs what anyone wrote.
 */

/** The most messages read back of one conversation: its newest. */
const MESSAGES_READ = 200;

/** The person's newest conversation in the business, or null. */
export async function getLatestConversation(
  businessId: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assistant_conversations")
    .select("id")
    .eq("business_id", businessId)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.[0]?.id ?? null;
}

/**
 * One of the person's own conversations in the business, oldest first: its
 * newest `MESSAGES_READ` messages, each as it was kept. Null when it isn't
 * theirs (another person's or business's reads as none, under RLS) or is
 * gone. A message the app can't read back is left out, never sent on.
 */
export async function getConversation(
  businessId: string,
  conversationId: string,
): Promise<StoredMessage[] | null> {
  const supabase = await createClient();
  const own = await supabase
    .from("assistant_conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (own.error) throw own.error;
  if (!own.data) return null;
  const { data, error } = await supabase
    .from("assistant_messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(MESSAGES_READ);
  if (error) throw error;
  return (data ?? []).reverse().flatMap((row) => {
    const message = storedMessageSchema.safeParse(row);
    return message.success ? [message.data] : [];
  });
}

/** Opens a conversation for the person, titled by its first question. */
export async function startConversation(
  businessId: string,
  title: string,
): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("assistant_start", {
    business: businessId,
    title,
  });
  if (error) throw error;
  return data;
}

/** The person's question, or the tools' results, in their own name. */
export async function addOwnMessage(
  conversationId: string,
  message: StoredMessage,
): Promise<void> {
  if (message.role !== "user") throw new Error("only the person's own turn");
  const supabase = await createClient();
  const { error } = await supabase.rpc("assistant_add_message", {
    conversation: conversationId,
    content: message.content as Json,
  });
  if (error) throw error;
}

/** The model's turn, kept by the server for `actor`, whose conversation it is. */
export async function addReply(
  actor: string,
  conversationId: string,
  message: StoredMessage,
): Promise<void> {
  if (message.role !== "assistant") throw new Error("only the model's turn");
  const { error } = await createAdminClient().rpc("assistant_add_reply", {
    actor,
    conversation: conversationId,
    content: message.content as Json,
  });
  if (error) throw error;
}

/**
 * The business's memories, newest first, as many as the assistant reads.
 * Only owners and managers read them (`private.assistant_keeper`): anyone
 * else gets none, so nothing a worker's assistant was told reaches theirs,
 * nor the other way.
 */
export async function getMemories(businessId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("assistant_memories")
    .select("fact")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(MEMORIES_READ);
  if (error) throw error;
  return (data ?? []).map((row) => row.fact);
}

export type Remembered = "kept" | "full" | "closed";

/** Keeps a fact for the business, as the person (a keeper) asked. */
export async function remember(
  businessId: string,
  fact: string,
): Promise<Remembered> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("assistant_remember", {
    business: businessId,
    fact,
  });
  if (!error) return "kept";
  if (error.hint === "full") return "full";
  if (error.code === "42501" || isMissingFunction(error)) return "closed";
  throw error;
}

/** What the business spent this month, in millionths of a dollar. */
export async function monthSpent(
  businessId: string,
  at = new Date(),
): Promise<number> {
  const { data, error } = await createAdminClient()
    .from("assistant_usage")
    .select("cost_micros")
    .eq("business_id", businessId)
    .eq("month", usageMonth(at))
    .maybeSingle();
  if (error) throw error;
  return data?.cost_micros ?? 0;
}

/** Counts one call to the model against the business's month. */
export async function recordUsage(
  businessId: string,
  usage: TokenUsage,
  cost: number,
): Promise<void> {
  const { error } = await createAdminClient().rpc("assistant_record_usage", {
    business: businessId,
    input_tokens: usage.input + usage.cacheWrite,
    output_tokens: usage.output,
    cache_read_tokens: usage.cacheRead,
    cost_micros: cost,
  });
  if (error) throw error;
}

export type QuestionStart =
  | { outcome: "ok"; ask: number }
  | { outcome: "busy" | "rate" | "budget" };

/**
 * Begins a question for `actor`, in the database and one at a time per
 * business (`public.assistant_begin`): "busy" while they have one on its
 * way, "rate" past 30 in an hour, "budget" once the month's spend and what
 * the questions on their way may still cost reach `cap`.
 */
export async function beginQuestion(
  actor: string,
  businessId: string,
  cap: number,
): Promise<QuestionStart> {
  // bounded: the function returns one row
  const { data, error } = await createAdminClient().rpc("assistant_begin", {
    actor,
    business: businessId,
    cap,
  });
  if (error) throw error;
  const row = data?.[0];
  if (row?.outcome === "ok" && typeof row.ask === "number") {
    return { outcome: "ok", ask: row.ask };
  }
  if (row?.outcome === "busy" || row?.outcome === "rate") {
    return { outcome: row.outcome };
  }
  if (row?.outcome === "budget") return { outcome: "budget" };
  throw new Error("assistant_begin answered in a shape the app doesn't read");
}

/** The question done, whatever came of it. */
export async function endQuestion(actor: string, ask: number): Promise<void> {
  const { error } = await createAdminClient().rpc("assistant_end", {
    actor,
    ask,
  });
  if (error) throw error;
}
