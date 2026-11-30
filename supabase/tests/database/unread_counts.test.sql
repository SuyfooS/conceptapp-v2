-- The unread lines counted in the database (20261130000200_unread_counts.sql,
-- the measuring plan's fix F2): public.unread_counts() answers the caller's
-- unread lines by business and kind, every one of them however many, under
-- the notifications' read policy's rule asked once a group of lines. First,
-- for everyone in the database (the seed's people too), what it counts
-- against what they read of the table under RLS, grouped the same way,
-- before and after the changes below. Then what that means, for the record:
-- exact past the 200 lines the app used to read, per kind; someone in two
-- businesses, each counted apart; nothing of another person's lines or of a
-- business they are not in; nothing read, settled or removed, for a
-- permission taken away, below a rank they were lowered from, of a module
-- off, of a business they left, only view, or whose notifications are off;
-- the rule asked once a group, not once a line; and who may call it. And
-- the read policy is still, word for word, the rule the function copies.
-- Fixed ids (f2f2…), so nothing here depends on the seed's lines.
begin;
select plan(18);

-- A and B: notifications on; C: notifications off.
-- 1 owner A, 2 manager A (clock.edit and team.view of their own), 3 worker
-- A, 4 lead A (a worker with clock.edit, taken away below), 5 worker A who
-- leaves, 6 manager B and A's accountant (one staff a login, any number as
-- an accountant), 7 owner B, 8 worker C, 9 on ConceptApp's team viewing A
-- as a manager, 10 in no business, 11 manager A, lowered to worker below.
insert into auth.users (id, aud, role, phone)
select
  ('f2f20000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250090' || lpad(n::text, 4, '0')
from generate_series(1, 11) as n;

create temporary table people (label text primary key, id uuid not null) on commit drop;
insert into people
select label, ('f2f20000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
from (values
  (1, 'owner'), (2, 'manager'), (3, 'worker'), (4, 'lead'), (5, 'left'),
  (6, 'in two'), (7, 'owner B'), (8, 'worker C'), (9, 'viewer'),
  (10, 'nobody'), (11, 'lowered')
) as v (n, label);
grant select on people to authenticated;

insert into public.businesses (id, slug, name)
values
  ('f2f20000-0000-4000-b000-00000000000a', 'urc-a', 'Unread Counts A'),
  ('f2f20000-0000-4000-b000-00000000000b', 'urc-b', 'Unread Counts B'),
  ('f2f20000-0000-4000-b000-00000000000c', 'urc-c', 'Unread Counts C');

create function pg_temp.p(name text) returns uuid language sql as $$
  select p.id from people p where p.label = name
$$;

create function pg_temp.b(name text) returns uuid language sql as $$
  select ('f2f20000-0000-4000-b000-00000000000' || name)::uuid
$$;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b('a'), pg_temp.p('owner'), 'owner', '{}', true),
  (pg_temp.b('a'), pg_temp.p('manager'), 'manager', '{clock.edit,team.view}', true),
  (pg_temp.b('a'), pg_temp.p('worker'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('lead'), 'worker', '{clock.edit}', true),
  (pg_temp.b('a'), pg_temp.p('left'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('in two'), 'accountant', '{}', true),
  (pg_temp.b('a'), pg_temp.p('lowered'), 'manager', '{}', true),
  (pg_temp.b('b'), pg_temp.p('owner B'), 'owner', '{}', true),
  (pg_temp.b('b'), pg_temp.p('in two'), 'manager', '{}', true),
  (pg_temp.b('c'), pg_temp.p('worker C'), 'worker', '{}', true);

insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b('a'), 'notifications', true, '{}'),
  (pg_temp.b('a'), 'time_clock', true, '{}'),
  (pg_temp.b('a'), 'scheduling', true, '{"weekStartsOn": 0}'),
  (pg_temp.b('b'), 'notifications', true, '{}'),
  (pg_temp.b('c'), 'notifications', false, '{}')
on conflict (business_id, module_key)
  do update set enabled = excluded.enabled, settings = excluded.settings;
-- Lists are off in A: a line about them is hidden.
delete from public.business_modules
where business_id = pg_temp.b('a') and module_key = 'lists';

insert into public.platform_staff (user_id, role)
values (pg_temp.p('viewer'), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role, started_at, expires_at)
values (pg_temp.p('viewer'), pg_temp.b('a'), 'manager', now(), now() + interval '2 hours');

-- Only the lines written here, in these three businesses.
delete from public.notifications
where business_id in (pg_temp.b('a'), pg_temp.b('b'), pg_temp.b('c'));

-- `n` lines of a kind for a person, each about a thing of its own
-- (`<kind>:<person>:<i>:<read>`), read or not.
create function pg_temp.lines(
  business text,
  person text,
  what text,
  n integer,
  audience public.member_role default 'worker',
  perm text default null,
  module public.module_key default null,
  read boolean default false
) returns void language sql as $$
  insert into public.notifications (
    business_id, user_id, kind, audience_role, audience_perm, source_module,
    dedupe_key, read_at
  )
  select pg_temp.b(business), pg_temp.p(person), what, audience, perm, module,
    what || ':' || person || ':' || i || ':' || read::text,
    case when read then now() end
  from generate_series(1, n) as i
$$;

-- The manager at 300 people: 600 hours waiting for them, 300 who joined,
-- 120 of those read, a chat's lines, and lines about lists, which are off.
select pg_temp.lines('a', 'manager', 'clock.confirm', 600,
  audience => 'manager', perm => 'clock.edit', module => 'time_clock');
select pg_temp.lines('a', 'manager', 'team.joined', 300,
  audience => 'manager', perm => 'team.view');
select pg_temp.lines('a', 'manager', 'team.joined', 120,
  audience => 'manager', perm => 'team.view', read => true);
select pg_temp.lines('a', 'manager', 'chat.direct', 40);
select pg_temp.lines('a', 'manager', 'lists.sent', 15, module => 'lists');
-- A worker: 250 of their weeks, ten read; and lines for those who edit the
-- clock and for managers, which aren't theirs to read. And lines for
-- workers who hold clock.edit, which they don't: a line with a permission
-- is for those who hold it whatever their rank (the policy's case, never
-- "the rank or the permission").
select pg_temp.lines('a', 'worker', 'schedule.published', 250, module => 'scheduling');
select pg_temp.lines('a', 'worker', 'schedule.published', 10, module => 'scheduling', read => true);
select pg_temp.lines('a', 'worker', 'clock.confirm', 30,
  audience => 'manager', perm => 'clock.edit', module => 'time_clock');
select pg_temp.lines('a', 'worker', 'team.joined', 20, audience => 'manager');
select pg_temp.lines('a', 'worker', 'clock.corrected', 7,
  audience => 'worker', perm => 'clock.edit', module => 'time_clock');
-- A lead with clock.edit of their own, which is taken away below.
select pg_temp.lines('a', 'lead', 'clock.confirm', 210,
  audience => 'manager', perm => 'clock.edit', module => 'time_clock');
select pg_temp.lines('a', 'lead', 'schedule.published', 5, module => 'scheduling');
-- One who leaves.
select pg_temp.lines('a', 'left', 'schedule.published', 50, module => 'scheduling');
-- In two businesses: past 200 in each.
select pg_temp.lines('a', 'in two', 'pay.month_due', 205, module => 'time_clock');
select pg_temp.lines('b', 'in two', 'team.joined', 230, audience => 'manager');
-- The owners, B's with lines in A, where it is nobody.
select pg_temp.lines('a', 'owner', 'team.joined', 3, audience => 'manager', perm => 'team.view');
select pg_temp.lines('a', 'owner', 'documents.received', 2);
select pg_temp.lines('b', 'owner B', 'team.joined', 7, audience => 'manager');
select pg_temp.lines('a', 'owner B', 'documents.received', 4);
-- Notifications off in C; a view of A, never a member.
select pg_temp.lines('c', 'worker C', 'schedule.published', 12);
select pg_temp.lines('a', 'viewer', 'team.joined', 9);
-- A manager, lowered to worker below.
select pg_temp.lines('a', 'lowered', 'team.joined', 60, audience => 'manager');
select pg_temp.lines('a', 'lowered', 'documents.received', 3);

-- Then the one who leaves, leaves.
update public.memberships set active = false
where business_id = pg_temp.b('a') and user_id = pg_temp.p('left');

------------------------------------------------------------------------------
-- What everyone counts, against what they read

create temporary table seen (
  phase text, viewer uuid, how text, business_id uuid, kind text, n integer
) on commit drop;
grant insert, select on seen to authenticated;

-- As `who`, signed in: the function's counts, and the unread lines they
-- read of the table under RLS, grouped the same way.
create function pg_temp.look(who uuid, at_phase text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into seen
  select at_phase, who, 'counted', c.business_id, c.kind, c.unread
  from public.unread_counts() c;
  insert into seen
  select at_phase, who, 'read', l.business_id, l.kind, count(*)::integer
  from public.notifications l
  where l.read_at is null
  group by l.business_id, l.kind;
  perform set_config('role', 'postgres', true);
end;
$f$;

-- What the function counts for `who` now, as one line of text.
create function pg_temp.counts(who text) returns text language plpgsql as $f$
declare
  answer text;
  person uuid := pg_temp.p(who);
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', person, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select coalesce(string_agg(
      upper(right(c.business_id::text, 1)) || ' ' || c.kind || ' ' || c.unread,
      ', ' order by c.business_id, c.kind collate "C"), '')
    into answer
  from public.unread_counts() c;
  perform set_config('role', 'postgres', true);
  return answer;
end;
$f$;

-- The lines each phase counted apart from what was read, either way.
create function pg_temp.differ(at_phase text) returns integer language sql as $$
  select count(*)::integer from (
    (select viewer, business_id, kind, n from seen where phase = at_phase and how = 'counted'
     except all
     select viewer, business_id, kind, n from seen where phase = at_phase and how = 'read')
    union all
    (select viewer, business_id, kind, n from seen where phase = at_phase and how = 'read'
     except all
     select viewer, business_id, kind, n from seen where phase = at_phase and how = 'counted')
  ) as differ
$$;

select pg_temp.look(u.id, 'before') from auth.users u;

select is(
  pg_temp.differ('before'),
  0,
  'everyone, the seed''s people too, counts exactly the unread lines they read under RLS, by business and kind'
);

select is(
  (select count(distinct s.viewer)::integer || ' people, ' || sum(s.n) || ' lines'
   from seen s
   where s.phase = 'before' and s.how = 'counted'
     and s.viewer in (select p.id from people p)),
  '7 people, 1915 lines',
  'and the people here counted real lines, past 200 for most of them'
);

------------------------------------------------------------------------------
-- What that means

select is(
  pg_temp.counts('manager'),
  'A chat.direct 40, A clock.confirm 600, A team.joined 300',
  'a manager counts every unread line past 200, per kind, none read and none about a module off'
);

select is(
  pg_temp.counts('worker'),
  'A schedule.published 250',
  'a worker counts their own, and none of the lines for those who edit the clock or for managers'
);

select is(
  pg_temp.counts('lead'),
  'A clock.confirm 210, A schedule.published 5',
  'a worker holding clock.edit of their own counts the hours waiting for them'
);

select is(
  pg_temp.counts('in two'),
  'A pay.month_due 205, B team.joined 230',
  'someone in two businesses counts each apart, past 200 in each'
);

select is(
  pg_temp.counts('owner') || '|' || pg_temp.counts('owner B'),
  'A documents.received 2, A team.joined 3|B team.joined 7',
  'an owner counts their own lines alone: none of another person''s, none in a business they are not in'
);

select is(
  pg_temp.counts('left') || '|' || pg_temp.counts('worker C') || '|'
    || pg_temp.counts('viewer') || '|' || pg_temp.counts('nobody'),
  '|||',
  'one who left, one where notifications are off, a view and someone in no business count nothing'
);

select is(
  pg_temp.counts('lowered'),
  'A documents.received 3, A team.joined 60',
  'a manager counts the lines for managers'
);

-- The rule is asked once a group of lines, not once a line: the manager's
-- 955 unread lines are four groups. track_functions is set with SET, which
-- Supabase lets postgres run for it (as the CI database job's own reads
-- do), where a set_config() of it is refused; skipped only where even SET
-- is.
create function pg_temp.helper_calls(who text) returns integer language plpgsql as $f$
declare
  before_calls bigint;
  after_calls bigint;
begin
  begin
    set local track_functions = 'all';
  exception when insufficient_privilege then
    -- pg_prove's summary names no skip; a warning reaches CI's log.
    raise warning 'unread_counts.test.sql: track_functions may not be set here, so the test of the rule asked once a group is skipped';
    return null;
  end;
  select coalesce(sum(f.calls), 0) into before_calls
  from pg_stat_xact_user_functions f
  where f.schemaname = 'private';
  perform pg_temp.counts(who);
  select coalesce(sum(f.calls), 0) into after_calls
  from pg_stat_xact_user_functions f
  where f.schemaname = 'private';
  return (after_calls - before_calls)::integer;
end;
$f$;

create temporary table calls on commit drop as
select pg_temp.helper_calls('manager') as n;

select case
  when (select n from calls) is null
    then skip('track_functions may not be set by this role', 1)
  else ok(
    (select n from calls) between 1 and 100,
    'the manager''s 955 lines ask the rule''s helpers ' || (select n from calls)
      || ' times, once a group (once a line would be over 2,000)')
end;

set local role anon;
select throws_ok(
  $$select * from public.unread_counts()$$,
  '42501', null, 'anon may not count anyone''s lines'
);
reset role;

select ok(
  has_function_privilege('authenticated', 'public.unread_counts()', 'execute')
  and not has_function_privilege('anon', 'public.unread_counts()', 'execute')
  and not has_function_privilege('service_role', 'public.unread_counts()', 'execute')
  and (
    select p.proacl is not null
      and not exists (
        select 1 from aclexplode(p.proacl) as a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
    from pg_proc p
    where p.oid = 'public.unread_counts()'::regprocedure
  ),
  'only someone signed in may call it: not anon, the secret key or PUBLIC'
);

select ok(
  (select p.prosecdef and p.provolatile = 's'
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
   from pg_proc p
   where p.oid = 'public.unread_counts()'::regprocedure),
  'it runs as its owner, stable, with an empty search path'
);

-- What the function copies of the read policy, word for word: if the
-- policy changes at all, this fails until the function is reviewed with it
-- (20261130000200_unread_counts.sql). A policy made here of the function's
-- rule, on the same table, so Postgres writes both its own way; dropped
-- right after.
create policy "the rule unread_counts copies" on public.notifications
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and (
      case
        when audience_perm is null then private.has_role(business_id, audience_role)
        else private.has_perm(business_id, audience_perm)
      end
    )
    and private.module_enabled(business_id, 'notifications')
    and (source_module is null or private.module_enabled(business_id, source_module))
  );

select is(
  (select string_agg(p.permissive || ' ' || p.roles::text || ' ' || p.qual, ' | ')
   from pg_policies p
   where p.schemaname = 'public' and p.tablename = 'notifications'
     and p.cmd in ('SELECT', 'ALL')
     and p.policyname <> 'the rule unread_counts copies'),
  (select p.permissive || ' ' || p.roles::text || ' ' || p.qual
   from pg_policies p
   where p.schemaname = 'public' and p.tablename = 'notifications'
     and p.policyname = 'the rule unread_counts copies'),
  'the notifications are read by one policy, word for word the rule the function asks once a group'
);

drop policy "the rule unread_counts copies" on public.notifications;

------------------------------------------------------------------------------
-- Then things change

-- The lead's clock.edit is taken away; the manager is lowered to worker.
update public.memberships set perms = '{}'
where business_id = pg_temp.b('a') and user_id = pg_temp.p('lead');
update public.memberships set role = 'worker'
where business_id = pg_temp.b('a') and user_id = pg_temp.p('lowered');

select is(
  pg_temp.counts('lead') || '|' || pg_temp.counts('lowered'),
  'A schedule.published 5|A documents.received 3',
  'a permission taken away, or a rank lowered from, takes its lines out of the count'
);

-- The manager reads 100 of the hours waiting, and one more is confirmed by
-- someone else (settled for everyone); 50 of the worker's old lines are
-- removed, as the cleaning job does. Each picked by its own key as written
-- above, as text: never a part of a key cast, since Postgres may test that
-- before whose the line is, on lines this test didn't write (the seed's
-- `schedule:<week>` has no third part).
select public.read_notifications(
  pg_temp.p('manager'), pg_temp.b('a'),
  array(
    select l.id from public.notifications l
    where l.user_id = pg_temp.p('manager')
      and l.dedupe_key in (
        select 'clock.confirm:manager:' || i || ':false'
        from generate_series(1, 100) as i)
  )
);
select private.resolve_notifications(pg_temp.b('a'), 'clock.confirm:manager:500:false');
delete from public.notifications l
where l.user_id = pg_temp.p('worker')
  and l.dedupe_key in (
    select 'schedule.published:worker:' || i || ':false'
    from generate_series(1, 50) as i);

select is(
  pg_temp.counts('manager') || '|' || pg_temp.counts('worker'),
  'A chat.direct 40, A clock.confirm 499, A team.joined 300|A schedule.published 200',
  'lines read, settled or removed are no longer counted'
);

-- The time clock is switched off in A.
update public.business_modules set enabled = false
where business_id = pg_temp.b('a') and module_key = 'time_clock';

select is(
  pg_temp.counts('manager') || '|' || pg_temp.counts('in two'),
  'A chat.direct 40, A team.joined 300|B team.joined 230',
  'a module switched off takes its lines out of the count, in that business only'
);

select pg_temp.look(u.id, 'after') from auth.users u;

select is(
  pg_temp.differ('after'),
  0,
  'and after all that, everyone still counts exactly the unread lines they read under RLS'
);

select * from finish();
rollback;
