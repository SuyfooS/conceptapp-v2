-- The team group's sync asks who moderates once (fix F13 of the measuring
-- plan's numbering, found by the 300 measuring and not on its first list).
--
-- A chat screen asks /chat-sync every few seconds while it is open, and each
-- time the route reads the conversation's stamp for the reader
-- (`public.chat_stamp`, 20261111000500_chat_files.sql), the newest moment of
-- what they see there. At 300 people one poll of the team group took about a
-- second, and 50 people polling every 4 seconds filled PostgREST's pool:
-- requests waited past its timeout and came back 504.
--
--   the cause    the stamp's `me` was a subquery with no FROM of its own, so
--                Postgres pulled it up and copied
--                `private.chat_moderates(business, reader)` to where it was
--                read: inside the OR on every confirmation of the group that
--                isn't the reader's own. That is six nested helpers a
--                confirmation and a seventh call, `private.accountant_perms()`,
--                immutable and so folded (and called) each time `holds_perm`'s
--                body is planned again: seven calls a confirmation, for a
--                worker and a moderator alike (13 and seven a confirmation in
--                the CI database job at 30: 839 and 825). The team group's
--                confirmations grow with its people and with every
--                announcement (about 4,400 at 300, about 31,000 calls a poll).
--   the fix      the same stamp in two parts, with `me` a materialized CTE
--                so it is asked once (a CTE read once would be inlined and
--                pulled up the same way; `public.chat_inbox` keeps its own
--                with `offset 0`): the newest of the reader's own
--                confirmations there, and the newest of everyone's on the
--                announcements whose readers they see, decided per
--                announcement (all of them for a moderator, their own while
--                they still read it for an author) before any confirmation
--                is joined. The newest of the two sets together is the
--                greater of their newest, and `greatest` skips a set with
--                none, so every reader's stamp is what it was.
--   one read     a quiet poll read the list's version, the stamp and the
--                conversation's newest page as three requests, each its own
--                connection from the pool. `public.chat_sync` answers the
--                three at once, in one request and one snapshot: it calls
--                `public.chat_version`, `public.chat_stamp` and
--                `public.chat_page` as they are, as the caller (security
--                invoker), so it can read nothing they don't.
--
-- The stamp: same signature, rows and grants; `create or replace` keeps the
-- function's privileges (authenticated, not anon). Still security definer
-- with an empty search_path, still gated by `private.chat_reads_from` and the
-- business. No policy, table or helper changed, and chat_version, chat_page
-- and chat_inbox are left as they are. supabase/tests/database/
-- chat_sync_once.test.sql holds it: every person's stamp of every
-- conversation against the old body written out, before and after changes,
-- who moderates asked once for the reader (and again in chat_reads_from's
-- gate), not once a confirmation, and chat_sync's answer against the three
-- it calls.

create or replace function public.chat_stamp(business uuid, conversation uuid)
returns table (kind text, changed timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- Asked once: MATERIALIZED, since a CTE named once is inlined and pulled
  -- up like the subquery it replaces.
  with me as materialized (
    select (select auth.uid()) as reader,
      private.chat_moderates(business, (select auth.uid())) as moderates
  )
  select c.kind,
    greatest(
      c.changed_at,
      -- The reader's own confirmations there (chat_acks_user_idx).
      (
        select max(a.recorded_at)
        from public.chat_acks a
        join public.chat_messages m
          on m.id = a.message_id and m.business_id = a.business_id
        where a.business_id = c.business_id
          and a.user_id = me.reader
          and m.conversation_id = c.id
          and m.kind = 'announcement'
      ),
      -- Everyone's, on the announcements whose readers they see (all for a
      -- moderator, their own while they read them for an author), decided
      -- per announcement before any confirmation is joined.
      (
        select max(a.recorded_at)
        from public.chat_messages m
        join public.chat_acks a
          on a.message_id = m.id and a.business_id = m.business_id
        where m.conversation_id = c.id
          and m.business_id = c.business_id
          and m.kind = 'announcement'
          and (
            me.moderates
            or (m.author_id = me.reader and private.reads_chat_message(m.id, me.reader))
          )
      )
    )
  from me
  join public.chat_conversations c on c.id = conversation and c.business_id = business
  where private.chat_reads_from(c.id, me.reader) is not null
$$;

comment on function public.chat_stamp(uuid, uuid) is
  'The conversation''s kind and stamp for the caller (/chat-sync''s `cv`): when anything they see there last changed, a confirmation only when they see who confirmed (their own, any for a moderator, their own announcement''s while they read it). Nothing for a conversation they don''t read. Who moderates is asked once for the reader, not once a confirmation (chat_reads_from asks it again; 20261130000300_chat_sync_once.sql).';

------------------------------------------------------------------------------
-- A sync's chat reads in one request

-- The list's version, the conversation's stamp (null when the caller doesn't
-- read it) and its page after a cursor (chat_page's rows, newest first, as
-- PostgREST writes them), each the function's own answer, unchanged.
create function public.chat_sync(
  business uuid,
  conversation uuid,
  after_at timestamptz default null,
  after_id uuid default null,
  page_limit integer default 50
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'version', public.chat_version(business),
    'stamp', (
      select jsonb_build_object('kind', s.kind, 'changed', s.changed)
      from public.chat_stamp(business, conversation) s
    ),
    'page', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc)
      from public.chat_page(business, conversation,
        after_at => after_at, after_id => after_id, page_limit => page_limit) p
    ), '[]'::jsonb)
  )
$$;

comment on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer) is
  'One /chat-sync read: the caller''s chat_version, the conversation''s chat_stamp (null when they don''t read it) and chat_page''s rows, newest first, in one request and one snapshot. Security invoker: it reads only what the three give the caller.';

revoke execute on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer)
  from public, anon, service_role;
grant execute on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer)
  to authenticated;
