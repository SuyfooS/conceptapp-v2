-- The hours read once (20261130000100_hours_read_once.sql, the measuring
-- plan's fix F4): the policies on time_entries and time_breaks ask their sets
-- once per query, and every viewer reads exactly the rows the old rule gave
-- (20261115001100_roles_clock.sql's: private.module_enabled, then one's own
-- with private.is_member, the clock's editors, private.has_perm for pay and
-- private.viewing_payroll, each with the row's business). The old rule is
-- written out below and asked as the table's owner with the viewer's claims,
-- row by row over the whole table (the seed's hours too), against what the
-- viewer reads under RLS. Then what that means, for the record: an owner,
-- the accountant, a manager, a lead with clock.edit of their own and a
-- worker with pay of their own read their business's hours whole; a worker
-- and one who left their own while a member, and nothing of another's;
-- someone in two businesses, on one's staff and the other's accountant (as
-- memberships_one_staff_idx allows: one staff a login, any number as an
-- accountant), each as its rule says; a business with the clock off
-- nothing; views as an accountant, a manager and the owner the whole
-- business, as a worker nothing, and none once ended or expired; someone in
-- no business nothing. And neither policy names a row's column inside a
-- helper's call any more. Fixed ids (f4f4…), so nothing here depends on
-- the seed.
begin;
select plan(16);

-- A: the clock on; B: the clock on; C: the clock off.
-- 1 owner A, 2 manager A, 3 worker A, 4 worker A with clock.edit of their
-- own, 5 accountant A, 6 worker A who left, 7 worker A and accountant B,
-- 8 owner B, 9 worker C, 10 manager C, 11-16 on ConceptApp's team viewing A
-- as an accountant, a worker, a manager and the owner, then one whose view
-- as an accountant expired and one whose view ended, 17 worker A with pay of
-- their own, 18 in no business.
insert into auth.users (id, aud, role, phone)
select
  ('f4f40000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250081' || lpad(n::text, 4, '0')
from generate_series(1, 18) as n;

create temporary table people (label text primary key, id uuid not null) on commit drop;
insert into people
select label, ('f4f40000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
from (values
  (1, 'owner'), (2, 'manager'), (3, 'worker'), (4, 'lead'), (5, 'accountant'),
  (6, 'left'), (7, 'in two'), (8, 'owner B'), (9, 'worker C'), (10, 'manager C'),
  (11, 'view as accountant'), (12, 'view as worker'), (13, 'view as manager'),
  (14, 'view as owner'), (15, 'view expired'), (16, 'view ended'),
  (17, 'worker with pay'), (18, 'nobody')
) as v (n, label);
grant select on people to authenticated;

insert into public.businesses (id, slug, name)
values
  ('f4f40000-0000-4000-b000-00000000000a', 'hro-a', 'Hours Read Once A'),
  ('f4f40000-0000-4000-b000-00000000000b', 'hro-b', 'Hours Read Once B'),
  ('f4f40000-0000-4000-b000-00000000000c', 'hro-c', 'Hours Read Once C');

create function pg_temp.p(name text) returns uuid language sql as $$
  select p.id from people p where p.label = name
$$;

create function pg_temp.b(name text) returns uuid language sql as $$
  select ('f4f40000-0000-4000-b000-00000000000' || name)::uuid
$$;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b('a'), pg_temp.p('owner'), 'owner', '{}', true),
  (pg_temp.b('a'), pg_temp.p('manager'), 'manager', '{}', true),
  (pg_temp.b('a'), pg_temp.p('worker'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('lead'), 'worker', '{clock.edit}', true),
  (pg_temp.b('a'), pg_temp.p('accountant'), 'accountant', '{}', true),
  (pg_temp.b('a'), pg_temp.p('left'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('in two'), 'worker', '{}', true),
  (pg_temp.b('b'), pg_temp.p('owner B'), 'owner', '{}', true),
  (pg_temp.b('b'), pg_temp.p('in two'), 'accountant', '{}', true),
  (pg_temp.b('c'), pg_temp.p('manager C'), 'manager', '{}', true),
  (pg_temp.b('c'), pg_temp.p('worker C'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('worker with pay'), 'worker', '{clock.payroll}', true);

insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b('a'), 'time_clock', true, '{}'),
  (pg_temp.b('b'), 'time_clock', true, '{}'),
  (pg_temp.b('c'), 'time_clock', true, '{}');

insert into public.platform_staff (user_id, role)
select pg_temp.p(label), 'onboarder'
from unnest(array['view as accountant', 'view as worker', 'view as manager',
  'view as owner', 'view expired', 'view ended']) as label;
insert into public.view_sessions (staff_id, business_id, role, started_at, expires_at, ended_at)
values
  (pg_temp.p('view as accountant'), pg_temp.b('a'), 'accountant', now(), now() + interval '2 hours', null),
  (pg_temp.p('view as worker'), pg_temp.b('a'), 'worker', now(), now() + interval '2 hours', null),
  (pg_temp.p('view as manager'), pg_temp.b('a'), 'manager', now(), now() + interval '2 hours', null),
  (pg_temp.p('view as owner'), pg_temp.b('a'), 'owner', now(), now() + interval '2 hours', null),
  (pg_temp.p('view expired'), pg_temp.b('a'), 'accountant', now() - interval '3 hours', now() - interval '1 hour', null),
  (pg_temp.p('view ended'), pg_temp.b('a'), 'accountant', now() - interval '1 hour', now() + interval '1 hour', now() - interval '1 minute');

-- Two days of hours for everyone on a staff, each day with a break, the
-- second day's still open for the workers but the one who leaves; written
-- while each was a member.
insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
select m.business_id, m.user_id,
  timestamptz '2026-11-01 06:00+00' + d * interval '1 day',
  case when d = 1 and m.role = 'worker' and m.user_id <> pg_temp.p('left') then null
    else timestamptz '2026-11-01 14:00+00' + d * interval '1 day' end,
  'scan',
  case when d = 1 and m.role = 'worker' and m.user_id <> pg_temp.p('left') then null
    else 'scan' end
from public.memberships m
cross join generate_series(0, 1) as d
where m.business_id in (pg_temp.b('a'), pg_temp.b('b'), pg_temp.b('c'))
  and m.role <> 'accountant';
insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
select e.id, e.business_id, e.user_id, e.clock_in + interval '3 hours',
  e.clock_in + interval '3 hours 30 minutes', true
from public.time_entries e
where e.business_id in (pg_temp.b('a'), pg_temp.b('b'), pg_temp.b('c'));

-- Then the one who left leaves, and C switches the clock off.
update public.memberships set active = false
where business_id = pg_temp.b('a') and user_id = pg_temp.p('left');
update public.business_modules set enabled = false
where business_id = pg_temp.b('c') and module_key = 'time_clock';

-- What each viewer reads: by the old rule as the table's owner with their
-- claims, and as themselves under RLS.
create temporary table seen (viewer text, kind text, id uuid, how text) on commit drop;
grant insert, select on seen to authenticated;

create function pg_temp.look(who text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.p(who), 'role', 'authenticated')::text, true);
  insert into seen
  select who, 'entry', e.id, 'old'
  from public.time_entries e
  where private.module_enabled(e.business_id, 'time_clock')
    and (
      (e.user_id = (select auth.uid()) and private.is_member(e.business_id))
      or e.business_id in (select private.businesses_holding('clock.edit'))
      or private.has_perm(e.business_id, 'clock.payroll')
      or private.viewing_payroll(e.business_id)
    );
  insert into seen
  select who, 'break', t.id, 'old'
  from public.time_breaks t
  where private.module_enabled(t.business_id, 'time_clock')
    and (
      (t.user_id = (select auth.uid()) and private.is_member(t.business_id))
      or t.business_id in (select private.businesses_holding('clock.edit'))
      or private.has_perm(t.business_id, 'clock.payroll')
      or private.viewing_payroll(t.business_id)
    );
  perform set_config('role', 'authenticated', true);
  insert into seen select who, 'entry', e.id, 'new' from public.time_entries e;
  insert into seen select who, 'break', t.id, 'new' from public.time_breaks t;
  perform set_config('role', 'postgres', true);
end;
$f$;

select pg_temp.look(label) from people order by label;

-- What a viewer read of one business's rows, as a sorted list of whose.
create function pg_temp.read_of(who text, business text)
returns text language sql as $$
  select coalesce(string_agg(distinct p.label collate "C", ',' order by p.label collate "C"), '')
  from seen s
  join public.time_entries e on e.id = s.id
  join people p on p.id = e.user_id
  where s.viewer = who and s.kind = 'entry' and s.how = 'new'
    and e.business_id = pg_temp.b(business)
$$;

select is(
  (select count(*)::int from (
     (select viewer, kind, id from seen where how = 'old'
      except select viewer, kind, id from seen where how = 'new')
     union all
     (select viewer, kind, id from seen where how = 'new'
      except select viewer, kind, id from seen where how = 'old')
   ) as differ),
  0,
  'every viewer reads exactly the entries and breaks the old rule gave, over the whole table'
);

select ok(
  (select count(*) from seen where how = 'new' and kind = 'entry') > 0
  and (select count(*) from seen where how = 'new' and kind = 'break') > 0,
  'and the rule was asked of real rows, entries and breaks'
);

-- The whole business's hours: everyone on A who ever worked there.
select is(pg_temp.read_of('owner', 'a'), 'in two,lead,left,manager,owner,worker,worker with pay',
  'an owner reads the business''s hours whole, who left included');
select is(pg_temp.read_of('accountant', 'a') || '|' || pg_temp.read_of('worker with pay', 'a'),
  'in two,lead,left,manager,owner,worker,worker with pay|in two,lead,left,manager,owner,worker,worker with pay',
  'the accountant and a worker holding pay read them whole');
select is(pg_temp.read_of('manager', 'a') || '|' || pg_temp.read_of('lead', 'a'),
  'in two,lead,left,manager,owner,worker,worker with pay|in two,lead,left,manager,owner,worker,worker with pay',
  'a manager and a worker holding clock.edit of their own read them whole');
select is(pg_temp.read_of('worker', 'a') || '|' || pg_temp.read_of('worker', 'b'),
  'worker|',
  'a worker reads their own hours only, and nothing of another business');
select is(
  (select count(*)::int from seen where viewer = 'left' and how = 'new'),
  0,
  'someone who left reads nothing, their own hours neither');
-- On A's staff and B's accountant: their own in A, and B's whole through the
-- pay an accountant holds there (B's only hours are its owner's: an
-- accountant never punches).
select is(pg_temp.read_of('in two', 'a') || '|' || pg_temp.read_of('in two', 'b'),
  'in two|owner B',
  'someone in two businesses reads their own in one and, as its accountant, the other whole');
select is(
  (select count(*)::int from seen where viewer in ('manager C', 'worker C') and how = 'new'),
  0,
  'with the clock off, nobody reads its hours, a manager neither');
select is(pg_temp.read_of('owner B', 'a') || '|' || pg_temp.read_of('owner B', 'b'),
  '|owner B',
  'an owner of another business reads nothing of this one');
select is(
  pg_temp.read_of('view as accountant', 'a') || '|' || pg_temp.read_of('view as manager', 'a')
    || '|' || pg_temp.read_of('view as owner', 'a'),
  'in two,lead,left,manager,owner,worker,worker with pay|in two,lead,left,manager,owner,worker,worker with pay|in two,lead,left,manager,owner,worker,worker with pay',
  'a view as an accountant, a manager or the owner reads the business''s hours whole');
select is(
  (select count(*)::int from seen
   where viewer in ('view as worker', 'view expired', 'view ended', 'nobody') and how = 'new'),
  0,
  'a view as a worker, one expired, one ended and someone in no business read nothing');
select is(
  (select count(*)::int from seen s
   join public.time_breaks t on t.id = s.id
   where s.viewer = 'worker' and s.kind = 'break' and s.how = 'new'
     and t.user_id <> pg_temp.p('worker')),
  0,
  'a worker''s breaks are their own too');

-- The rule as Postgres keeps it: no helper is called with a row's column.
select ok(
  (select bool_and(
       p.qual !~ 'private\.\w+\(\s*(time_(entries|breaks)\.)?(business_id|user_id)'
       and strpos(p.qual, 'clock_on_businesses()') > 0
       and strpos(p.qual, 'pay_businesses()') > 0
       and strpos(p.qual, 'member_businesses()') > 0)
     and count(*) = 2
   from pg_policies p
   where (p.schemaname, p.tablename, p.policyname) in (
     ('public', 'time_entries', 'people read their own entries, editors and pay holders all'),
     ('public', 'time_breaks', 'breaks are read like the entries they belong to'))),
  'the hours and breaks ask each set once per query, none with a row''s business or person'
);

select ok(
  has_function_privilege('authenticated', 'private.clock_on_businesses()', 'execute')
  and has_function_privilege('authenticated', 'private.pay_businesses()', 'execute')
  and has_function_privilege('authenticated', 'private.member_businesses()', 'execute')
  and not has_function_privilege('anon', 'private.clock_on_businesses()', 'execute')
  and not has_function_privilege('anon', 'private.pay_businesses()', 'execute')
  and not has_function_privilege('anon', 'private.member_businesses()', 'execute'),
  'the sets run for the signed-in reader only'
);

-- And each answers for its caller alone: someone in two businesses is a
-- member of both, holds pay in B alone (as its accountant), and reads the
-- clock of both.
select set_config('request.jwt.claims',
  json_build_object('sub', pg_temp.p('in two'), 'role', 'authenticated')::text, true);
select is(
  (select string_agg(x::text, ',' order by x::text) from private.member_businesses() as x)
    || '|' || coalesce((select string_agg(x::text, ',') from private.pay_businesses() as x), '')
    || '|' || (select string_agg(x::text, ',' order by x::text) from private.clock_on_businesses() as x),
  'f4f40000-0000-4000-b000-00000000000a,f4f40000-0000-4000-b000-00000000000b|'
    || 'f4f40000-0000-4000-b000-00000000000b|'
    || 'f4f40000-0000-4000-b000-00000000000a,f4f40000-0000-4000-b000-00000000000b',
  'the sets answer for their caller alone'
);

select * from finish();
rollback;
