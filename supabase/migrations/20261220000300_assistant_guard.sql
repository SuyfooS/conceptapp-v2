-- The AI assistant's guards (AI1b, from its security review): what a question
-- may cost and how often one may be asked, decided in the database so that
-- questions sent at the same moment can't all pass a check made before any of
-- them is counted, and what a person's own turn may hold, so a history
-- written straight from a browser can't make a question cost more.
--
-- 1. public.assistant_begin(actor, business, cap): the server's, before each
--    question. One at a time per business (an advisory lock): refuses
--    "busy" while the person has a question on its way (two minutes at most),
--    "rate" past 30 questions in an hour, and "budget" once the month's spend
--    plus what the questions on their way may still cost (5 cents each, more
--    than one question has cost so far) reaches the cap. Else it counts the
--    question as on its way and returns its id.
-- 2. public.assistant_end(actor, ask): the question done, whatever came of it.
-- 3. private.assistant_put_message, for the person's own turns: a question of
--    at most 2,000 characters (the composer's limit), tools' results of at most
--    12,100 characters each, at most 16 blocks, and at most 400 messages a
--    conversation.

create table private.assistant_asks (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index assistant_asks_person on private.assistant_asks (user_id, started_at desc);
create index assistant_asks_open on private.assistant_asks (business_id)
  where finished_at is null;
alter table private.assistant_asks enable row level security;
revoke all on private.assistant_asks from public, anon, authenticated, service_role;

create function public.assistant_begin(actor uuid, business uuid, cap bigint)
returns table (outcome text, ask bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserve constant bigint := 50000;
  spent bigint;
  on_way integer;
  made bigint;
begin
  if actor is null or business is null or cap is null or cap < 0 then
    raise exception 'An actor, a business and a cap' using errcode = '22023';
  end if;
  if not private.assistant_member(business, actor) then
    raise exception 'Not allowed to use the assistant here' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('assistant_asks:' || business::text, 0));
  -- A question left on its way (the server stopped halfway) counts for two
  -- minutes, the most one may take; a day of them is all that is kept.
  update private.assistant_asks a set finished_at = a.started_at + interval '2 minutes'
  where a.business_id = business and a.finished_at is null
    and a.started_at < now() - interval '2 minutes';
  delete from private.assistant_asks a
  where a.user_id = actor and a.started_at < now() - interval '1 day';

  if exists (
    select 1 from private.assistant_asks a
    where a.user_id = actor and a.business_id = business and a.finished_at is null
  ) then
    return query select 'busy'::text, null::bigint;
    return;
  end if;
  if (
    select count(*) from private.assistant_asks a
    where a.user_id = actor and a.started_at > now() - interval '1 hour'
  ) >= 30 then
    return query select 'rate'::text, null::bigint;
    return;
  end if;
  select coalesce(sum(u.cost_micros), 0) into spent
  from public.assistant_usage u
  where u.business_id = business
    and u.month = date_trunc('month', now() at time zone 'UTC')::date;
  select count(*) into on_way
  from private.assistant_asks a
  where a.business_id = business and a.finished_at is null;
  if spent + on_way * reserve >= cap then
    return query select 'budget'::text, null::bigint;
    return;
  end if;
  insert into private.assistant_asks (business_id, user_id)
  values (business, actor)
  returning id into made;
  return query select 'ok'::text, made;
end;
$$;

create function public.assistant_end(actor uuid, ask bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.assistant_asks a set finished_at = now()
  where a.id = ask and a.user_id = actor and a.finished_at is null
$$;

revoke execute on function public.assistant_begin(uuid, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.assistant_begin(uuid, uuid, bigint) to service_role;
revoke execute on function public.assistant_end(uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.assistant_end(uuid, bigint) to service_role;

-- The person's own turns, within what the app sends.
create or replace function private.assistant_put_message(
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
  if role = 'user' and (
    jsonb_array_length(content) > 16
    or exists (
      select 1 from jsonb_array_elements(content) as b (block)
      where jsonb_typeof(b.block) <> 'object'
        or b.block ->> 'type' is null
        or b.block ->> 'type' not in ('text', 'tool_result')
        or (b.block ->> 'type' = 'text'
          and char_length(coalesce(b.block ->> 'text', '')) > 2000)
        or (b.block ->> 'type' = 'tool_result'
          and char_length(coalesce(b.block ->> 'content', '')) > 12100)
    )
  ) then
    raise exception 'A question of at most 2,000 characters, results of at most 12,100'
      using errcode = '54000';
  end if;
  if (
    select count(*) from public.assistant_messages m where m.conversation_id = conversation
  ) >= 400 then
    raise exception 'At most 400 messages a conversation' using errcode = '54000', hint = 'full';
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
