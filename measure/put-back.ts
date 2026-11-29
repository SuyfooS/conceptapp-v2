import type { Sql } from "postgres";

/**
 * What a screen writes when it opens, put back between samples (the plan's
 * 2.1, ./screens.ts `Opens`): the team group's read mark. Opening the
 * group sends `read_chat` (app/(app)/chat/conversation-screen.tsx,
 * `markRead`), which moves the viewer's `chat_reads` row up to the newest
 * message and, once nothing is left unread, marks their chat line in the
 * bell read. Both go back to what the seed left after every sample, as
 * postgres on the local stack (the measuring run alone: `localDatabase`
 * guards the address), so every sample finds the group as unread as the
 * first did. Nothing else of what the run reads changes.
 */

export type ChatRead = { business: string; conversation: string; user: string };

/** The read mark before the first sample, as the put-back restores it. */
export type ChatReadState = {
  /** Whether the viewer had a `chat_reads` row at all. */
  row: boolean;
  readAt: string | null;
  /** Their chat lines in the bell for this group still unread. */
  unread: string[];
  /** Whether a message from someone else is newer than the mark: the screen then sends its read. */
  behind: boolean;
};

export async function chatReadNow(
  sql: Sql,
  read: ChatRead,
): Promise<ChatReadState> {
  const [mark] = await sql<{ read_at: Date | null }[]>`
    select read_at from public.chat_reads
    where conversation_id = ${read.conversation} and user_id = ${read.user}`;
  const lines = await sql<{ id: string }[]>`
    select id::text from public.notifications
    where user_id = ${read.user}
      and business_id = ${read.business}
      and dedupe_key = ${`chat.${read.conversation}`}
      and read_at is null`;
  const [newest] = await sql<{ at: Date | null }[]>`
    select max(created_at) as at from public.chat_messages
    where conversation_id = ${read.conversation}
      and author_id is distinct from ${read.user}`;
  const readAt = mark?.read_at ?? null;
  const at = newest?.at ?? null;
  return {
    row: mark !== undefined,
    readAt: readAt ? readAt.toISOString() : null,
    unread: lines.map((line) => line.id),
    behind: at !== null && (readAt === null || readAt < at),
  };
}

/** Puts the read mark and the bell's lines back as `state` had them. */
export async function putChatReadBack(
  sql: Sql,
  read: ChatRead,
  state: ChatReadState,
): Promise<void> {
  await sql.begin(async (tx) => {
    if (state.row) {
      await tx`
        update public.chat_reads set read_at = ${state.readAt}::timestamptz
        where conversation_id = ${read.conversation} and user_id = ${read.user}`;
    } else {
      await tx`
        delete from public.chat_reads
        where conversation_id = ${read.conversation} and user_id = ${read.user}`;
    }
    if (state.unread.length > 0) {
      await tx`
        update public.notifications set read_at = null
        where id = any(${tx.array(state.unread)}::uuid[])`;
    }
  });
}
