-- The team group's sync asks who moderates once
-- (20261130000300_chat_sync_once.sql, fix F13 of the measuring plan's
-- numbering): public.chat_stamp asks private.chat_moderates once for the
-- reader (and again in chat_reads_from's gate), not once a confirmation of
-- the group, and every reader's stamp of every conversation is what the
-- old body gave. The old body (20261111000500_chat_files.sql's) is written out below, word for word,
-- and asked as the table's owner with the viewer's claims, against the new
-- one as the viewer: for everyone here, every conversation of three
-- businesses and every one of the three businesses asked with it, after the
-- fixtures, after someone else confirms, and after an announcement is
-- unpinned and pinned again, one removed, someone leaving, an author leaving
-- and coming back, and chat switched off in a business. Then what that
-- means: a worker's stamp stays when someone else confirms, the author's, a
-- moderator's and the confirmer's own move; nobody reads a stamp of another
-- business, an accountant, a view and someone in no business none at all,
-- and with chat off nobody. And the helpers asked a few times a stamp,
-- where the old body asked them for every confirmation. And public.chat_sync,
-- the sync's three chat reads in one: for everyone, every conversation and
-- three cursors, exactly what chat_version, chat_stamp and chat_page give,
-- as its caller. Fixed ids (f13f…), so nothing here depends on the seed;
-- the times are explicit, before now.
begin;
select plan(21);

-- A: chat on. 1 owner, 2 manager (moderates by default), 3 a worker given
-- chat.announce of their own (an author who doesn't moderate), 4 a worker
-- who confirms (and has a private chat with 9), 5 a worker who confirms
-- nothing, 6 a worker who joined after the first announcements, 7 a worker
-- who confirmed and left, 8 a worker in the kitchen, 9 a worker in a private
-- chat with 4, 10 A's accountant and a worker in B (one staff a login, as
-- memberships_one_staff_idx allows), 11 on ConceptApp's team viewing A.
-- B: chat on, its managers denied chat.moderate by a role row after its
-- manager and then its owner announced, the last confirmation on the
-- owner's: 12 owner, 13 manager, 14 worker. C: chat switched off
-- after its owner announced: 15 owner, 16 worker. 17 in no business.
-- 18-57: forty workers of A who confirm.
insert into auth.users (id, aud, role, phone)
select
  ('f13f0000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250113' || lpad(n::text, 4, '0')
from generate_series(1, 57) as n;

create temporary table people (label text primary key, id uuid not null) on commit drop;
insert into people
select label, ('f13f0000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
from (values
  (1, 'owner A'), (2, 'manager A'), (3, 'author A'), (4, 'worker A'),
  (5, 'quiet A'), (6, 'late A'), (7, 'left A'), (8, 'kitchen A'),
  (9, 'direct A'), (10, 'in two'), (11, 'viewer'), (12, 'owner B'),
  (13, 'manager B'), (14, 'worker B'), (15, 'owner C'), (16, 'worker C'),
  (17, 'nobody')
) as v (n, label)
union all
select 'filler ' || i, ('f13f0000-0000-4000-a000-' || lpad((17 + i)::text, 12, '0'))::uuid
from generate_series(1, 40) as i;
grant select on people to authenticated;

insert into public.businesses (id, slug, name)
values
  ('f13f0000-0000-4000-b000-00000000000a', 'cso-a', 'Chat Sync Once A'),
  ('f13f0000-0000-4000-b000-00000000000b', 'cso-b', 'Chat Sync Once B'),
  ('f13f0000-0000-4000-b000-00000000000c', 'cso-c', 'Chat Sync Once C');

create function pg_temp.p(name text) returns uuid language sql as $$
  select p.id from people p where p.label = name
$$;

create function pg_temp.b(name text) returns uuid language sql as $$
  select ('f13f0000-0000-4000-b000-00000000000' || name)::uuid
$$;

insert into public.memberships (business_id, user_id, role, perms, active, created_at)
values
  (pg_temp.b('a'), pg_temp.p('owner A'), 'owner', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('manager A'), 'manager', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('author A'), 'worker', '{chat.announce}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('worker A'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('quiet A'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('late A'), 'worker', '{}', true, '2026-11-05 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('left A'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('kitchen A'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('direct A'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('a'), pg_temp.p('in two'), 'accountant', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('b'), pg_temp.p('owner B'), 'owner', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('b'), pg_temp.p('manager B'), 'manager', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('b'), pg_temp.p('worker B'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('b'), pg_temp.p('in two'), 'worker', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('c'), pg_temp.p('owner C'), 'owner', '{}', true, '2026-11-01 08:00+00'),
  (pg_temp.b('c'), pg_temp.p('worker C'), 'worker', '{}', true, '2026-11-01 08:00+00');
insert into public.memberships (business_id, user_id, role, perms, active, created_at)
select pg_temp.b('a'), p.id, 'worker', '{}', true, '2026-11-01 08:00+00'
from people p
where p.label like 'filler %';

insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b('a'), 'chat', true, '{}'),
  (pg_temp.b('b'), 'chat', true, '{}'),
  (pg_temp.b('c'), 'chat', true, '{}');

insert into public.departments (id, business_id, key, name, position)
values ('f13f0000-0000-4000-d000-000000000001', pg_temp.b('a'), 'kitchen', 'Kitchen', 0);
insert into public.department_members (department_id, business_id, user_id, added_at)
values ('f13f0000-0000-4000-d000-000000000001', pg_temp.b('a'), pg_temp.p('kitchen A'),
  '2026-11-01 08:00+00');

insert into public.platform_staff (user_id, role) values (pg_temp.p('viewer'), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p('viewer'), pg_temp.b('a'), 'manager');

-- The conversations, by name, with their business.
create temporary table chats (label text primary key, id uuid not null, business text not null)
  on commit drop;
grant select on chats to authenticated;
insert into chats
select 'team ' || upper(x.b), c.id, x.b
from (values ('a'), ('b'), ('c')) as x (b)
join public.chat_conversations c on c.business_id = pg_temp.b(x.b) and c.kind = 'team';
insert into chats
select 'kitchen A', c.id, 'a' from public.chat_conversations c
where c.department_id = 'f13f0000-0000-4000-d000-000000000001';

create function pg_temp.chat(name text) returns uuid language sql as $$
  select c.id from chats c where c.label = name
$$;

-- Sends as `actor` in `business`, and keeps the message's id under `saved`.
create temporary table sent (label text primary key, id uuid not null) on commit drop;
create function pg_temp.send(saved text, actor text, business text, words text,
  at_time timestamptz, in_chat text default null, to_person text default null,
  announce boolean default false) returns uuid language sql as $$
  insert into sent
  select saved, (public.send_chat_message(pg_temp.p(actor), pg_temp.b(business),
    gen_random_uuid(), words, pg_temp.chat(in_chat), pg_temp.p(to_person), announce,
    at_time) ->> 'message')::uuid;
  select s.id from sent s where s.label = saved
$$;
create function pg_temp.m(name text) returns uuid language sql as $$
  select s.id from sent s where s.label = name
$$;
create function pg_temp.confirm(who text, saved text, at_time timestamptz) returns void
language sql as $$
  select public.confirm_announcement(pg_temp.p(who), pg_temp.m(saved), at_time)
$$;

-- A's team group: three announcements (the author's unpinned by them, so
-- someone who came later never reads it), ten words and one more at the
-- tenth's moment (so a cursor on the lower id of the two leaves the other
-- on the page by its id alone), and two the last of them 5 seconds apart.
-- The kitchen's announcement, a private chat, B's announcements by its
-- manager and then its owner, C's by its owner.
select pg_temp.send('ann 1', 'manager A', 'a', 'Inventory on Sunday', '2026-11-02 09:00+00',
  'team A', announce => true);
select pg_temp.send('ann K', 'manager A', 'a', 'New knives', '2026-11-02 10:00+00',
  'kitchen A', announce => true);
select pg_temp.send('kitchen words', 'kitchen A', 'a', 'Thanks', '2026-11-02 11:00+00',
  'kitchen A');
select pg_temp.send('ann 2', 'author A', 'a', 'The new menu is up', '2026-11-03 09:00+00',
  'team A', announce => true);
select public.pin_announcement(pg_temp.p('author A'), pg_temp.m('ann 2'), false,
  '2026-11-03 10:00+00');
select pg_temp.send('words ' || i, 'filler ' || i, 'a', 'Hello ' || i,
  timestamptz '2026-11-04 08:00+00' + i * interval '1 minute', 'team A')
from generate_series(1, 10) as i;
select pg_temp.send('words 10 twin', 'filler 11', 'a', 'Hello again',
  (select m.created_at from public.chat_messages m where m.id = pg_temp.m('words 10')),
  'team A');
select pg_temp.send('dm 1', 'worker A', 'a', 'Can you swap Friday?', '2026-11-04 10:00+00',
  to_person => 'direct A');
select pg_temp.send('dm 2', 'direct A', 'a', 'Yes', '2026-11-04 10:01+00',
  to_person => 'worker A');
insert into chats
select 'direct A', m.conversation_id, 'a' from public.chat_messages m where m.id = pg_temp.m('dm 1');
select pg_temp.send('ann 3', 'owner A', 'a', 'Closed on the holiday', '2026-11-06 09:00+00',
  'team A', announce => true);
select pg_temp.send('last 1', 'worker A', 'a', 'See you', '2026-11-07 12:00:00+00', 'team A');
select pg_temp.send('last 2', 'quiet A', 'a', 'Bye', '2026-11-07 12:00:05+00', 'team A');
select pg_temp.send('ann B', 'manager B', 'b', 'Staff meeting', '2026-11-02 09:00+00',
  'team B', announce => true);
select pg_temp.send('words B', 'worker B', 'b', 'Coming', '2026-11-02 10:00+00', 'team B');
select pg_temp.send('ann B2', 'owner B', 'b', 'New aprons', '2026-11-02 11:00+00',
  'team B', announce => true);
select pg_temp.send('ann C', 'owner C', 'c', 'Welcome', '2026-11-02 09:00+00',
  'team C', announce => true);

-- Who confirms, in this order (each confirmation's time is the clock's):
-- the author and the worker early, then the author's announcement by 39 of
-- the forty, then the rest by all forty, so a worker's stamp, the author's
-- and a moderator's are three moments. Then the one who confirmed leaves.
select pg_temp.confirm('author A', 'ann 1', '2026-11-08 08:00+00');
select pg_temp.confirm('author A', 'ann 3', '2026-11-08 08:00+00');
select pg_temp.confirm('worker A', x, '2026-11-08 08:05+00')
from unnest(array['ann 1', 'ann 2', 'ann 3']) as x;
select pg_temp.confirm('left A', x, '2026-11-08 08:06+00')
from unnest(array['ann 1', 'ann 2']) as x;
select pg_temp.confirm('late A', x, '2026-11-08 08:07+00')
from unnest(array['ann 1', 'ann 3']) as x;
select pg_temp.confirm('owner A', 'ann 2', '2026-11-08 08:08+00');
select pg_temp.confirm('manager A', x, '2026-11-08 08:09+00')
from unnest(array['ann 2', 'ann 3']) as x;
select pg_temp.confirm('kitchen A', 'ann K', '2026-11-08 08:10+00');
select pg_temp.confirm('filler ' || i, 'ann 2', '2026-11-08 09:00+00')
from generate_series(1, 39) as i;
select pg_temp.confirm('filler ' || i, x, '2026-11-08 10:00+00')
from generate_series(1, 40) as i
cross join unnest(array['ann 1', 'ann 3']) as x;
update public.memberships set active = false
where business_id = pg_temp.b('a') and user_id = pg_temp.p('left A');

-- In B the owner's announcement is confirmed last, so a stamp that sees it
-- is later than one that sees only the manager's.
select pg_temp.confirm(x, 'ann B', '2026-11-08 08:00+00')
from unnest(array['worker B', 'in two', 'owner B']) as x;
select pg_temp.confirm('in two', 'ann B2', '2026-11-08 08:01+00');
insert into public.role_permissions (business_id, role, perm, allowed)
values (pg_temp.b('b'), 'manager', 'chat.moderate', false);

select pg_temp.confirm('worker C', 'ann C', '2026-11-08 08:00+00');
update public.business_modules set enabled = false
where business_id = pg_temp.b('c') and module_key = 'chat';

------------------------------------------------------------------------------
-- The old body, word for word (20261111000500_chat_files.sql), asked as the
-- table's owner with the viewer's claims: what every stamp was.

create function pg_temp.stamp_before(business uuid, conversation uuid)
returns table (kind text, changed timestamptz)
language sql
stable
set search_path = ''
as $$
  select c.kind,
    greatest(
      c.changed_at,
      (
        select max(a.recorded_at)
        from public.chat_messages m
        join public.chat_acks a on a.message_id = m.id and a.business_id = m.business_id
        where m.conversation_id = c.id
          and m.business_id = c.business_id
          and m.kind = 'announcement'
          and (
            a.user_id = me.reader
            or me.moderates
            or (m.author_id = me.reader and private.reads_chat_message(m.id, me.reader))
          )
      )
    )
  from (
    select (select auth.uid()) as reader,
      private.chat_moderates(business, (select auth.uid())) as moderates
  ) me
  join public.chat_conversations c on c.id = conversation and c.business_id = business
  where private.chat_reads_from(c.id, me.reader) is not null
$$;

-- Everyone, and no claims at all.
create temporary table viewers on commit drop as
select p.label, p.id from people p
union all
select 'no claims', null::uuid;
grant select on viewers to authenticated;

-- Each viewer's stamp of each conversation asked with each business: by the
-- old body as postgres, and as themselves.
create temporary table stamps (
  round integer, viewer text, business text, chat text, how text,
  kind text, changed timestamptz
) on commit drop;
grant insert, select on stamps to authenticated;

create function pg_temp.look(round_no integer) returns void language plpgsql as $f$
declare
  who record;
  conv record;
  biz record;
begin
  for who in select v.label, v.id from viewers v order by v.label loop
    perform set_config('request.jwt.claims',
      case when who.id is null then ''
        else json_build_object('sub', who.id, 'role', 'authenticated')::text end,
      true);
    for conv in select c.label, c.id from chats c order by c.label loop
      for biz in select x.label, pg_temp.b(x.label) as id
        from (values ('a'), ('b'), ('c')) as x (label) loop
        insert into stamps
        select round_no, who.label, biz.label, conv.label, 'old', s.kind, s.changed
        from pg_temp.stamp_before(biz.id, conv.id) s;
        perform set_config('role', 'authenticated', true);
        insert into stamps
        select round_no, who.label, biz.label, conv.label, 'new', s.kind, s.changed
        from public.chat_stamp(biz.id, conv.id) s;
        perform set_config('role', 'postgres', true);
      end loop;
    end loop;
  end loop;
end;
$f$;

-- How many stamps of a round differ between the two, either way.
create function pg_temp.differ(round_no integer) returns integer language sql as $$
  select count(*)::integer from (
    (select viewer, business, chat, kind, changed from stamps
     where round = round_no and how = 'old'
     except all
     select viewer, business, chat, kind, changed from stamps
     where round = round_no and how = 'new')
    union all
    (select viewer, business, chat, kind, changed from stamps
     where round = round_no and how = 'new'
     except all
     select viewer, business, chat, kind, changed from stamps
     where round = round_no and how = 'old')
  ) as d
$$;

-- One viewer's new stamp of a conversation, asked with its own business.
create function pg_temp.stamp_at(round_no integer, who text, conv text default 'team A')
returns timestamptz language sql as $$
  select s.changed from stamps s
  join chats c on c.label = s.chat and c.business = s.business
  where s.round = round_no and s.how = 'new' and s.viewer = who and s.chat = conv
$$;

-- How many new stamps of a round these viewers read of these conversations.
create function pg_temp.read_by(round_no integer, who text[], convs text[])
returns integer language sql as $$
  select count(*)::integer from stamps s
  where s.round = round_no and s.how = 'new' and s.viewer = any (who) and s.chat = any (convs)
$$;

select pg_temp.look(1);

select is(pg_temp.differ(1), 0,
  'every stamp of every conversation, for everyone, is what the old body gave');

select ok(
  (select count(*) from stamps where round = 1 and how = 'new') >= 50
  and (select count(distinct s.changed) from stamps s
       where s.round = 1 and s.how = 'new' and s.chat = 'team A' and s.business = 'a'
         and s.viewer in ('worker A', 'author A', 'manager A')) = 3,
  'and the stamps compared are real ones: a worker''s, the author''s and a moderator''s of the team''s group are three moments'
);

-- Moderating the manager would see the owner's announcement's later
-- confirmation too, so this tells the denial from none.
select is(
  (pg_temp.stamp_at(1, 'manager B', 'team B') = (
    select max(a.recorded_at) from public.chat_acks a
    where a.message_id = pg_temp.m('ann B')))::text
    || '|' || (pg_temp.stamp_at(1, 'manager B', 'team B') < (
      select a.recorded_at from public.chat_acks a
      where a.message_id = pg_temp.m('ann B2')))::text
    || '|' || (pg_temp.stamp_at(1, 'owner B', 'team B') = (
      select a.recorded_at from public.chat_acks a
      where a.message_id = pg_temp.m('ann B2')))::text
    || '|' || (pg_temp.stamp_at(1, 'worker B', 'team B') = (
      select a.recorded_at from public.chat_acks a
      where a.message_id = pg_temp.m('ann B') and a.user_id = pg_temp.p('worker B')))::text
    || '|' || private.chat_moderates(pg_temp.b('b'), pg_temp.p('manager B'))::text
    || '|' || private.chat_moderates(pg_temp.b('b'), pg_temp.p('owner B'))::text,
  'true|true|true|true|false|true',
  'in B, its manager, denied moderating, sees who confirms their own announcement and not the owner''s later one, which the owner sees, and a worker only their own confirmation'
);

------------------------------------------------------------------------------
-- Nobody reads a stamp that isn't theirs

select is(
  pg_temp.read_by(1, array['owner B', 'manager B', 'worker B'],
    array['team A', 'kitchen A', 'direct A']),
  0,
  'B''s people read no stamp of A''s conversations'
);
select is(
  pg_temp.read_by(1, array(select p.label from people p
      where p.label like '% A' or p.label like 'filler %'),
    array['team B', 'team C']),
  0,
  'nor A''s people of B''s or C''s'
);
select is(
  pg_temp.read_by(1, array['in two'], array['team A', 'kitchen A', 'direct A'])::text
    || '|' || pg_temp.read_by(1, array['in two'], array['team B'])::text,
  '0|1',
  'A''s accountant reads none of A''s, and as B''s worker B''s team group'
);
select is(
  pg_temp.read_by(1, array['viewer'], array(select c.label from chats c)),
  0,
  'a view of A reads no stamp at all'
);
select is(
  pg_temp.read_by(1, array(select v.label from viewers v), array['team C']),
  0,
  'with chat off in C, nobody reads its stamp, its owner neither'
);
select is(
  pg_temp.read_by(1, array['nobody', 'no claims'], array(select c.label from chats c)),
  0,
  'someone in no business, and no claims at all, read none'
);
select is(
  (select count(*)::integer from stamps s
   join chats c on c.label = s.chat
   where s.round = 1 and s.how = 'new' and s.business <> c.business),
  0,
  'and a conversation asked with another business answers nothing'
);

------------------------------------------------------------------------------
-- Who moderates asked once for the reader (and again in chat_reads_from's
-- gate), not once a confirmation: the private helpers' calls of one stamp
-- of A's team group, as a worker and as a manager, against the old body's
-- for the same worker. track_functions is set with SET, which Supabase lets
-- postgres run (a set_config() of it is refused); skipped only where even
-- SET is, with a warning that reaches CI's log.

create function pg_temp.helper_calls(who text, by_old_body boolean) returns integer
language plpgsql as $f$
declare
  before_calls bigint;
  after_calls bigint;
begin
  begin
    set local track_functions = 'all';
  exception when insufficient_privilege then
    raise warning 'chat_sync_once.test.sql: track_functions may not be set here, so the test of who moderates asked once for the reader, not once a confirmation, is skipped';
    return null;
  end;
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.p(who), 'role', 'authenticated')::text, true);
  select coalesce(sum(f.calls), 0) into before_calls
  from pg_stat_xact_user_functions f
  where f.schemaname = 'private';
  if by_old_body then
    perform 1 from pg_temp.stamp_before(pg_temp.b('a'), pg_temp.chat('team A'));
  else
    perform set_config('role', 'authenticated', true);
    perform 1 from public.chat_stamp(pg_temp.b('a'), pg_temp.chat('team A'));
    perform set_config('role', 'postgres', true);
  end if;
  select coalesce(sum(f.calls), 0) into after_calls
  from pg_stat_xact_user_functions f
  where f.schemaname = 'private';
  return (after_calls - before_calls)::integer;
end;
$f$;

create temporary table calls on commit drop as
select pg_temp.helper_calls('filler 1', false) as worker,
  pg_temp.helper_calls('manager A', false) as manager,
  pg_temp.helper_calls('filler 1', true) as before_fix,
  (select count(*)::integer from public.chat_acks a
   join public.chat_messages m on m.id = a.message_id
   where m.conversation_id = pg_temp.chat('team A')
     and a.user_id <> pg_temp.p('filler 1')) as others;

select case
  when (select worker from calls) is null
    then skip('track_functions may not be set by this role', 1)
  else ok(
    (select c.worker <= 40 and c.manager <= 40 and c.others >= 80 and c.before_fix > 80
     from calls c),
    'one stamp of the team''s group asks the helpers ' || (select worker from calls)
      || ' times as a worker and ' || (select manager from calls)
      || ' as a manager, at most 40, where the old body asked them '
      || (select before_fix from calls) || ' times for the same worker ('
      || (select others from calls) || ' confirmations not theirs)')
end;

select ok(
  (select p.prosecdef and p.provolatile = 's'
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
     and strpos(p.prosrc, 'with me as materialized') > 0
   from pg_proc p
   where p.oid = 'public.chat_stamp(uuid, uuid)'::regprocedure)
  and has_function_privilege('authenticated', 'public.chat_stamp(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.chat_stamp(uuid, uuid)', 'execute'),
  'chat_stamp still runs as its owner, stable, with an empty search path and who moderates materialized, for the signed-in only'
);

set local role anon;
select throws_ok(
  $$select * from public.chat_stamp('f13f0000-0000-4000-b000-00000000000a', null)$$,
  '42501', null, 'anon may not read a stamp'
);
reset role;

------------------------------------------------------------------------------
-- The sync's three chat reads in one (public.chat_sync): for every viewer,
-- every conversation asked with its business and three cursors (none, after
-- its fifth newest message, and the look 10 seconds before its newest),
-- exactly the three functions' own answers, as the viewer. In A's team group
-- the fifth newest is the lower id of two messages of one moment, so a page
-- after it holds the other only when the cursor's id is passed on.

create temporary table syncs (
  viewer text, chat text, cursor_name text, got jsonb, expected jsonb
) on commit drop;
grant insert, select on syncs to authenticated;

create function pg_temp.sync_look() returns void language plpgsql as $f$
declare
  who record;
  conv record;
  cur record;
begin
  for who in select v.label, v.id from viewers v order by v.label loop
    perform set_config('request.jwt.claims',
      case when who.id is null then ''
        else json_build_object('sub', who.id, 'role', 'authenticated')::text end,
      true);
    for conv in
      select c.label, c.id, pg_temp.b(c.business) as business from chats c order by c.label
    loop
      for cur in
        select 'none' as cursor_name, null::timestamptz as from_at, null::uuid as from_id
        union all
        select 'after', x.created_at, x.id from (
          select m.created_at, m.id from public.chat_messages m
          where m.conversation_id = conv.id
          order by m.created_at desc, m.id desc
          offset 4 limit 1
        ) as x
        union all
        select 'look', max(m.created_at) - interval '10 seconds', null::uuid
        from public.chat_messages m
        where m.conversation_id = conv.id
      loop
        perform set_config('role', 'authenticated', true);
        insert into syncs
        select who.label, conv.label, cur.cursor_name,
          public.chat_sync(conv.business, conv.id,
            after_at => cur.from_at, after_id => cur.from_id, page_limit => 50),
          jsonb_build_object(
            'version', public.chat_version(conv.business),
            'stamp', (
              select jsonb_build_object('kind', s.kind, 'changed', s.changed)
              from public.chat_stamp(conv.business, conv.id) s
            ),
            'page', coalesce((
              select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc)
              from public.chat_page(conv.business, conv.id,
                after_at => cur.from_at, after_id => cur.from_id, page_limit => 50) p
            ), '[]'::jsonb)
          );
        perform set_config('role', 'postgres', true);
      end loop;
    end loop;
  end loop;
end;
$f$;

select pg_temp.sync_look();

select is(
  (select count(*)::integer from syncs where got is distinct from expected),
  0,
  'chat_sync answers every viewer, of every conversation and cursor, exactly the version, the stamp and the page the three functions give'
);

select ok(
  (select count(*) from syncs where jsonb_array_length(got -> 'page') > 0) > 0
  and (select count(*) from syncs where got -> 'stamp' = 'null'::jsonb) > 0
  and (select count(*) from syncs where got -> 'stamp' <> 'null'::jsonb) > 0
  and (select count(distinct jsonb_array_length(s.got -> 'page')) from syncs s
       where s.viewer = 'manager A' and s.chat = 'team A') = 3
  and (select jsonb_array_length(s.got -> 'page') from syncs s
       where s.viewer = 'manager A' and s.chat = 'team A' and s.cursor_name = 'look') = 2
  and (select jsonb_array_length(s.got -> 'page') from syncs s
       where s.viewer = 'manager A' and s.chat = 'team A' and s.cursor_name = 'after') = 4
  and (select count(*) from syncs s
       cross join jsonb_array_elements(s.got -> 'page') as e (row_json)
       where s.viewer = 'manager A' and s.chat = 'team A' and s.cursor_name = 'after'
         and (e.row_json ->> 'created_at')::timestamptz = (
           select m.created_at from public.chat_messages m
           where m.id = pg_temp.m('words 10'))) = 1
  and (select s.got -> 'stamp' ->> 'changed' from syncs s
       where s.viewer = 'manager A' and s.chat = 'team A' and s.cursor_name = 'none')
    = to_jsonb(pg_temp.stamp_at(1, 'manager A')) #>> '{}',
  'and the answers are real ones: pages with messages and without, stamps and none, the team''s group''s three cursors three pages, the look its last two, the one after its cursor four with the other message of the cursor''s moment, its stamp the one above'
);

select ok(
  (select not p.prosecdef and p.provolatile = 's'
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
     and not exists (
       select 1 from aclexplode(p.proacl) as a
       where a.grantee = 0 and a.privilege_type = 'EXECUTE'
     )
   from pg_proc p
   where p.oid = 'public.chat_sync(uuid, uuid, timestamptz, uuid, integer)'::regprocedure)
  and has_function_privilege('authenticated',
    'public.chat_sync(uuid, uuid, timestamptz, uuid, integer)', 'execute')
  and not has_function_privilege('anon',
    'public.chat_sync(uuid, uuid, timestamptz, uuid, integer)', 'execute')
  and not has_function_privilege('service_role',
    'public.chat_sync(uuid, uuid, timestamptz, uuid, integer)', 'execute'),
  'chat_sync runs as its caller, stable, with an empty search path, for the signed-in only: not anon, the secret key or PUBLIC'
);


------------------------------------------------------------------------------
-- Someone else confirms: only those who see who confirmed see it move

select pg_temp.confirm('filler 40', 'ann 2', '2026-11-09 07:00+00');
select pg_temp.look(2);

select is(
  pg_temp.stamp_at(2, 'worker A')::text || '|' || pg_temp.stamp_at(2, 'quiet A')::text
    || '|' || pg_temp.stamp_at(2, 'kitchen A')::text,
  pg_temp.stamp_at(1, 'worker A')::text || '|' || pg_temp.stamp_at(1, 'quiet A')::text
    || '|' || pg_temp.stamp_at(1, 'kitchen A')::text,
  'a worker''s stamp of the team''s group stays when someone else confirms'
);

create temporary table newest_ack on commit drop as
select a.recorded_at from public.chat_acks a
where a.message_id = pg_temp.m('ann 2') and a.user_id = pg_temp.p('filler 40');

select is(
  (pg_temp.stamp_at(2, 'author A') = (select recorded_at from newest_ack))::text
    || '|' || (pg_temp.stamp_at(2, 'manager A') = (select recorded_at from newest_ack))::text
    || '|' || (pg_temp.stamp_at(2, 'owner A') = (select recorded_at from newest_ack))::text
    || '|' || (pg_temp.stamp_at(2, 'filler 40') = (select recorded_at from newest_ack))::text,
  'true|true|true|true',
  'the announcement''s author''s, the moderators'' and the confirmer''s own move to it'
);

select is(pg_temp.differ(2), 0,
  'and every stamp is still what the old body gives');

------------------------------------------------------------------------------
-- Then things change: an announcement unpinned and pinned again, one
-- removed, a worker leaving, the author leaving and coming back (from now,
-- reading their unpinned announcement no more), chat off in B; then the one
-- who confirmed nothing confirms two

select public.pin_announcement(pg_temp.p('manager A'), pg_temp.m('ann 1'), false,
  '2026-11-09 08:00+00');
select public.pin_announcement(pg_temp.p('manager A'), pg_temp.m('ann 1'), true,
  '2026-11-09 08:01+00');
select public.remove_chat_message(pg_temp.p('manager A'), pg_temp.m('ann 3'),
  '2026-11-09 08:02+00');
update public.memberships set active = false
where business_id = pg_temp.b('a') and user_id = pg_temp.p('worker A');
update public.memberships set active = false
where business_id = pg_temp.b('a') and user_id = pg_temp.p('author A');
update public.memberships set active = true
where business_id = pg_temp.b('a') and user_id = pg_temp.p('author A');
update public.business_modules set enabled = false
where business_id = pg_temp.b('b') and module_key = 'chat';
select pg_temp.confirm('quiet A', 'ann 1', '2026-11-09 09:00+00');
select pg_temp.confirm('quiet A', 'ann 2', '2026-11-09 09:01+00');
select pg_temp.look(3);

select is(
  (pg_temp.stamp_at(3, 'author A')
     = (select c.changed_at from public.chat_conversations c where c.id = pg_temp.chat('team A')))::text
    || '|' || (pg_temp.stamp_at(3, 'manager A') = (
      select a.recorded_at from public.chat_acks a
      where a.message_id = pg_temp.m('ann 2') and a.user_id = pg_temp.p('quiet A')))::text
    || '|' || (pg_temp.stamp_at(3, 'worker A') is null)::text
    || '|' || pg_temp.read_by(3, array(select v.label from viewers v), array['team B'])::text,
  'true|true|true|0',
  'back from leaving, the author no longer sees who confirms the announcement they no longer read, a moderator does, one who left reads none, and with chat off in B nobody reads its stamp'
);

select is(pg_temp.differ(3), 0,
  'and after all that, every stamp is still what the old body gives');

select * from finish();
rollback;
