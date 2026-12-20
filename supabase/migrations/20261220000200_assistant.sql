-- The AI assistant ("העוזר"), part 2 of 2 (AI1a of
-- docs/agent/plans/assistant-plan.md; the decisions of 20 December 2026): the
-- module, its key, and what it keeps for each business. The database alone,
-- as analytics' A1a was: the model, the screen and the floating button come
-- in AI1b.
--
--   module      off in every business, the demos included. A paid add-on:
--               only the ConceptApp team switches it on
--               (public.set_module_enabled, unchanged), once a business pays.
--   key         assistant.use, in its own area (none or use): owners always,
--               managers by default, a worker or a named role only when the
--               owner switches it on in the roles screen. Accountants never.
--               Held only as a member: a view session of the ConceptApp team
--               never talks to a business's assistant, since every message
--               costs the business money.
--   tables      assistant_conversations and assistant_messages: one person's
--               own, read by them alone, as a private chat is (never the
--               owner, never the team). assistant_memories: what the
--               assistant keeps about the business, read and written only by
--               those who also edit the management page (owners, managers by
--               default), so nothing kept for an owner reaches a worker and
--               nothing a worker writes reaches an owner's assistant.
--               assistant_actions: what it proposed, the person's explicit yes
--               or no, and how it ended; kept when the conversation is
--               deleted. assistant_usage: tokens and cost per business and
--               month, for the monthly cap and for billing.
--   writes      the person's own, under their session, each asking
--               private.assistant_user first (an active member holding
--               assistant.use, the module on; else 42501): starting and
--               deleting a conversation, what they write, the memories, and
--               the yes or no. The model's own, through the server with the
--               secret key for the person (actor) whose session it checked,
--               as the app's other server writes: its replies, a proposal,
--               claiming an approved one to run (once, within 2 minutes of the
--               yes) and how it ended, and the usage. So a person can't write
--               the model's turns, propose to themselves, or mark an action
--               done that never ran.
--
-- Unchanged: the roles screen's writers (public.set_role_permission and the
-- named roles' own), public.set_module_enabled, and every other module.

------------------------------------------------------------------------------
-- 1. The module: off everywhere

-- A business made from now on gets its row from apply_template, which writes
-- one for every module key (off, as no template names it); every one before,
-- here.
insert into public.business_modules (business_id, module_key, enabled)
select b.id, 'assistant'::public.module_key, false from public.businesses b
on conflict (business_id, module_key) do nothing;

------------------------------------------------------------------------------
-- 2. The area and its key

-- 20261208000200_insights.sql's list, with the assistant.
alter table public.permission_keys
  drop constraint permission_keys_area_check,
  add constraint permission_keys_area_check check (
    area in (
      'scheduling', 'time_clock', 'lists', 'chat', 'order_taking', 'team', 'manage',
      'reservations', 'storefront', 'employee_files', 'insights', 'assistant'
    )
  );

-- modules/assistant/manifest.ts declares the same
-- (modules/permissions.db.test.ts keeps the two equal).
insert into public.permission_keys (key, module_key, area, default_roles, by_owner, requires, settable)
values (
  'assistant.use', 'assistant', 'assistant', '{manager}'::public.member_role[],
  false, null, true
);

------------------------------------------------------------------------------
-- 3. Who talks to it

-- `person` may use this business's assistant: an active member holding
-- assistant.use there (owners always, a role as the roles screen says), with
-- the module on. Never a view session: private.businesses_holding counts one,
-- this doesn't, so the team's view session reaches none of it.
create function private.assistant_member(business uuid, person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select business is not null
    and person is not null
    and private.module_enabled(business, 'assistant')
    and exists (
      select 1 from public.memberships m
      where m.business_id = business
        and m.user_id = person
        and m.active
        and private.holds_perm(m.business_id, m.user_id, 'assistant.use')
    )
$$;

-- The caller, as above.
create function private.assistant_user(business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.assistant_member(business, (select auth.uid()))
$$;

-- The caller uses the assistant there and edits the management page (owners
-- always, managers by default): who reads and writes the business's
-- memories.
create function private.assistant_keeper(business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.assistant_user(business)
    and private.holds_perm(business, (select auth.uid()), 'manage.edit')
$$;

revoke execute on function private.assistant_member(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.assistant_user(uuid) from public, anon;
revoke execute on function private.assistant_keeper(uuid) from public, anon;
grant execute on function private.assistant_user(uuid) to authenticated;
grant execute on function private.assistant_keeper(uuid) to authenticated;

------------------------------------------------------------------------------
-- 4. Conversations and messages: one person's own

create table public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text check (title is null or char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- By person first: the policies below look a conversation up by its person,
-- and a person's list is theirs in one business.
create index assistant_conversations_mine_idx
  on public.assistant_conversations (user_id, business_id, updated_at desc);

-- content holds the content blocks as the Messages API takes them back (text,
-- tool_use, tool_result), so a conversation goes on where it stopped. At most
-- 256 kB a message.
create table public.assistant_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content jsonb not null check (jsonb_typeof(content) = 'array'),
  created_at timestamptz not null default now()
);

create index assistant_messages_conversation_idx
  on public.assistant_messages (conversation_id, id);

alter table public.assistant_conversations enable row level security;
alter table public.assistant_messages enable row level security;

revoke all on public.assistant_conversations from anon, authenticated, service_role;
revoke all on public.assistant_messages from anon, authenticated, service_role;
grant select on public.assistant_conversations to authenticated;
grant select on public.assistant_messages to authenticated;

create policy "assistant_conversations: own, while using the assistant"
  on public.assistant_conversations for select to authenticated
  using (user_id = (select auth.uid()) and private.assistant_user(business_id));

create policy "assistant_messages: of an own conversation"
  on public.assistant_messages for select to authenticated
  using (
    exists (
      select 1 from public.assistant_conversations c
      where c.id = conversation_id
        and c.user_id = (select auth.uid())
        and private.assistant_user(c.business_id)
    )
  );

-- A new conversation of the caller's own in this business.
create function public.assistant_start(business uuid, title text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not private.assistant_user(business) then
    raise exception 'Not allowed to use this business''s assistant' using errcode = '42501';
  end if;
  insert into public.assistant_conversations (business_id, user_id, title)
  values (business, (select auth.uid()), nullif(btrim(title), ''))
  returning id into made;
  return made;
end;
$$;

-- A message: `person`'s conversation, while they use the assistant there,
-- locked so a delete at the same moment refuses rather than breaks.
create function private.assistant_put_message(
  person uuid, conversation uuid, role text, content jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid;
  made bigint;
begin
  select c.business_id into business
  from public.assistant_conversations c
  where c.id = conversation and c.user_id = person
  for update;
  if business is null or not private.assistant_member(business, person) then
    raise exception 'Not allowed to write in this conversation' using errcode = '42501';
  end if;
  if content is null or jsonb_typeof(content) <> 'array' or jsonb_array_length(content) = 0 then
    raise exception 'A message is a non-empty array of blocks' using errcode = '22023';
  end if;
  if pg_column_size(content) > 262144 then
    raise exception 'A message of at most 256 kB' using errcode = '54000';
  end if;
  insert into public.assistant_messages (conversation_id, role, content)
  values (conversation, role, content)
  returning id into made;
  update public.assistant_conversations set updated_at = now() where id = conversation;
  return made;
end;
$$;

revoke execute on function private.assistant_put_message(uuid, uuid, text, jsonb)
  from public, anon, authenticated;

-- What the person wrote, in their own conversation, under their own session.
create function public.assistant_add_message(conversation uuid, content jsonb)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select private.assistant_put_message((select auth.uid()), conversation, 'user', content)
$$;

-- What the model answered, or a tool's result: the server's alone (the
-- secret key), once it has checked the session is `actor`'s. A person can't
-- write the model's turns.
create function public.assistant_add_reply(actor uuid, conversation uuid, content jsonb)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select private.assistant_put_message(actor, conversation, 'assistant', content)
$$;

-- A conversation of the caller's own, gone with its messages. What it did
-- stays (assistant_actions keeps its rows).
create function public.assistant_delete_conversation(conversation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.assistant_conversations c
  where c.id = conversation and c.user_id = (select auth.uid());
  if not found then
    raise exception 'No such conversation of yours' using errcode = '42501';
  end if;
end;
$$;

------------------------------------------------------------------------------
-- 5. Memories: what it keeps about the business

-- Read and written by whoever uses the assistant there and edits the
-- management page (owners always, managers by default), never by a worker
-- given the assistant: so nothing an owner's assistant keeps reaches a worker,
-- and nothing a worker writes reaches an owner's assistant.
create table public.assistant_memories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  fact text not null check (char_length(btrim(fact)) between 1 and 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index assistant_memories_business_idx
  on public.assistant_memories (business_id, created_at desc);

alter table public.assistant_memories enable row level security;
revoke all on public.assistant_memories from anon, authenticated, service_role;
grant select on public.assistant_memories to authenticated;

create policy "assistant_memories: its keepers"
  on public.assistant_memories for select to authenticated
  using (private.assistant_keeper(business_id));

-- At most 200 a business: the assistant reads them all with every
-- conversation, so they stay short and few.
create function public.assistant_remember(business uuid, fact text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not private.assistant_keeper(business) then
    raise exception 'Not allowed to keep this business''s memories' using errcode = '42501';
  end if;
  if fact is null or char_length(btrim(fact)) not between 1 and 500 then
    raise exception 'A fact of 1 to 500 characters' using errcode = '22023';
  end if;
  -- One at a time per business, so two can't both pass the count.
  perform pg_advisory_xact_lock(hashtextextended('assistant_memories:' || business::text, 0));
  if (select count(*) from public.assistant_memories m where m.business_id = business) >= 200 then
    raise exception 'At most 200 memories a business' using errcode = '54000', hint = 'full';
  end if;
  insert into public.assistant_memories (business_id, fact, created_by)
  values (business, btrim(fact), (select auth.uid()))
  returning id into made;
  return made;
end;
$$;

create function public.assistant_forget(memory uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid;
begin
  select m.business_id into business from public.assistant_memories m where m.id = memory;
  if business is null or not private.assistant_keeper(business) then
    raise exception 'Not allowed to remove this memory' using errcode = '42501';
  end if;
  delete from public.assistant_memories where id = memory;
end;
$$;

------------------------------------------------------------------------------
-- 6. Actions: proposed by the server, a yes or a no from the person

-- What the assistant proposed. Only the server writes a proposal (the
-- secret key, for the person whose session it checked); only that person
-- answers it, under their own session, within 15 minutes; then the server
-- claims an approved one within 2 minutes of the yes (running, once), runs it
-- through the app's own server action for its kind under the person's
-- session, and says how it ended. The row is the trail, kept when the
-- conversation is deleted.
create table public.assistant_actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid references public.assistant_conversations (id) on delete set null,
  kind text not null
    check (char_length(kind) <= 64 and kind ~ '^[a-z][a-z_]*\.[a-z][a-z_]*$'),
  summary text not null check (char_length(btrim(summary)) between 1 and 500),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 16384),
  status text not null default 'proposed'
    check (status in ('proposed', 'declined', 'approved', 'running', 'done', 'failed')),
  result jsonb check (result is null or pg_column_size(result) <= 16384),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  decided_at timestamptz,
  finished_at timestamptz
);

create index assistant_actions_mine_idx
  on public.assistant_actions (user_id, business_id, created_at desc);
create index assistant_actions_conversation_idx
  on public.assistant_actions (conversation_id);

alter table public.assistant_actions enable row level security;
revoke all on public.assistant_actions from anon, authenticated, service_role;
grant select on public.assistant_actions to authenticated;

create policy "assistant_actions: own, while using the assistant"
  on public.assistant_actions for select to authenticated
  using (user_id = (select auth.uid()) and private.assistant_user(business_id));

create function public.assistant_propose(
  actor uuid, conversation uuid, kind text, summary text, payload jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid;
  made uuid;
begin
  select c.business_id into business
  from public.assistant_conversations c
  where c.id = conversation and c.user_id = actor;
  if business is null or not private.assistant_member(business, actor) then
    raise exception 'Not allowed in this conversation' using errcode = '42501';
  end if;
  insert into public.assistant_actions (business_id, user_id, conversation_id, kind, summary, payload)
  values (business, actor, conversation, kind, btrim(summary), payload)
  returning id into made;
  return made;
end;
$$;

-- The person's explicit answer, once, while the proposal is fresh. Returns
-- the status it now has; an expired one is refused (22023, hint 'expired')
-- and stays proposed, never runs.
create function public.assistant_decide(action uuid, approve boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_ public.assistant_actions;
  next_ text;
begin
  if approve is null then
    raise exception 'A yes or a no' using errcode = '22023';
  end if;
  select a.* into row_ from public.assistant_actions a
  where a.id = action and a.user_id = (select auth.uid())
  for update;
  if row_.id is null or not private.assistant_user(row_.business_id) then
    raise exception 'Not allowed to answer this' using errcode = '42501';
  end if;
  if row_.status <> 'proposed' then
    raise exception 'Already answered' using errcode = '22023', hint = 'answered';
  end if;
  if row_.expires_at <= now() then
    raise exception 'The proposal expired' using errcode = '22023', hint = 'expired';
  end if;
  next_ := case when approve then 'approved' else 'declined' end;
  update public.assistant_actions set status = next_, decided_at = now() where id = action;
  return next_;
end;
$$;

-- The server takes an approved action to run, once, within 2 minutes of the
-- yes: its kind and payload, or nothing (no row) when it isn't there to run.
create function public.assistant_claim(actor uuid, action uuid)
returns table (kind text, payload jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.assistant_actions a
  set status = 'running'
  where a.id = action
    and a.user_id = actor
    and a.status = 'approved'
    and a.decided_at > now() - interval '2 minutes'
    and private.assistant_member(a.business_id, actor)
  returning a.kind, a.payload;
end;
$$;

-- How a running action ended: done or failed, once.
create function public.assistant_finish(actor uuid, action uuid, ok boolean, result jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if ok is null then
    raise exception 'Done or failed' using errcode = '22023';
  end if;
  update public.assistant_actions a
  set status = case when ok then 'done' else 'failed' end,
      result = assistant_finish.result,
      finished_at = now()
  where a.id = action and a.user_id = actor and a.status = 'running';
  if not found then
    raise exception 'Only a running action finishes' using errcode = '22023';
  end if;
end;
$$;

------------------------------------------------------------------------------
-- 7. Usage: tokens and cost per business and month, the server's alone

-- Months in UTC (the first of the month). cost_micros is millionths of a
-- dollar, as the server priced the call from the model's published rates.
create table public.assistant_usage (
  business_id uuid not null references public.businesses (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  requests integer not null default 0 check (requests >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  cache_read_tokens bigint not null default 0 check (cache_read_tokens >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  updated_at timestamptz not null default now(),
  primary key (business_id, month)
);

alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from anon, authenticated, service_role;
grant select on public.assistant_usage to service_role;

create function public.assistant_record_usage(
  business uuid,
  input_tokens bigint,
  output_tokens bigint,
  cache_read_tokens bigint,
  cost_micros bigint
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if business is null
    or coalesce(input_tokens, -1) < 0 or coalesce(output_tokens, -1) < 0
    or coalesce(cache_read_tokens, -1) < 0 or coalesce(cost_micros, -1) < 0
  then
    raise exception 'Usage is a business and counts of 0 or more' using errcode = '22023';
  end if;
  insert into public.assistant_usage as u (
    business_id, month, requests, input_tokens, output_tokens, cache_read_tokens, cost_micros
  )
  values (
    business, date_trunc('month', now() at time zone 'UTC')::date, 1,
    input_tokens, output_tokens, cache_read_tokens, cost_micros
  )
  on conflict (business_id, month) do update set
    requests = u.requests + 1,
    input_tokens = u.input_tokens + excluded.input_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens,
    cache_read_tokens = u.cache_read_tokens + excluded.cache_read_tokens,
    cost_micros = u.cost_micros + excluded.cost_micros,
    updated_at = now();
end;
$$;

------------------------------------------------------------------------------
-- 8. Grants: the person's own session, or the server's

revoke execute on function public.assistant_start(uuid, text) from public, anon;
revoke execute on function public.assistant_add_message(uuid, jsonb) from public, anon;
revoke execute on function public.assistant_delete_conversation(uuid) from public, anon;
revoke execute on function public.assistant_remember(uuid, text) from public, anon;
revoke execute on function public.assistant_forget(uuid) from public, anon;
revoke execute on function public.assistant_decide(uuid, boolean) from public, anon;
grant execute on function public.assistant_start(uuid, text) to authenticated;
grant execute on function public.assistant_add_message(uuid, jsonb) to authenticated;
grant execute on function public.assistant_delete_conversation(uuid) to authenticated;
grant execute on function public.assistant_remember(uuid, text) to authenticated;
grant execute on function public.assistant_forget(uuid) to authenticated;
grant execute on function public.assistant_decide(uuid, boolean) to authenticated;

revoke execute on function public.assistant_add_reply(uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke execute on function public.assistant_propose(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;
revoke execute on function public.assistant_claim(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.assistant_finish(uuid, uuid, boolean, jsonb)
  from public, anon, authenticated;
revoke execute on function public.assistant_record_usage(uuid, bigint, bigint, bigint, bigint)
  from public, anon, authenticated;
grant execute on function public.assistant_add_reply(uuid, uuid, jsonb) to service_role;
grant execute on function public.assistant_propose(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.assistant_claim(uuid, uuid) to service_role;
grant execute on function public.assistant_finish(uuid, uuid, boolean, jsonb) to service_role;
grant execute on function public.assistant_record_usage(uuid, bigint, bigint, bigint, bigint)
  to service_role;
