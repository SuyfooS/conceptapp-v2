-- Analytics A1a (20261208000200_insights.sql): the module, on everywhere
-- since A1c (20261208000300_insights_on.sql), its key, and its four reads. What each answers for a fixed week of business A
-- (local days in its own time zone, a list opened at 23:30 on one day and one
-- at 00:30 on the next; an entry over midnight split in two; unpaid breaks
-- out, paid ones in; cancelled lists and entries left out; nothing of
-- business B), and to whom: the owner, a manager by default, a worker given
-- the key and the area's own, the ConceptApp team viewing as a manager; never
-- a worker, a worker given the key alone, the accountant, a manager who left,
-- another business's owner, a view as a worker, or anon; a manager once the
-- owner switches managers off; nobody with the module off; the lists' reads
-- with lists off while the hours stay. A window backwards or past 93 days is
-- refused. Fixed ids (ab1…) and numbers of its own (97250114xxxx), so nothing
-- here meets the seed or another test.
begin;
select plan(43);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ab100000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ab100000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.l(n integer) returns uuid language sql as $$
  select ('ab100000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.e(n integer) returns uuid language sql as $$
  select ('ab100000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

------------------------------------------------------------------------------
-- The module and its key

select is_empty(
  $$select t.key from public.templates t
    where (t.definition #>> '{modules,insights,enabled}')::boolean is distinct from true$$,
  'every template switches analytics on (A1c)'
);

select is_empty(
  $$select b.id from public.businesses b
    where not exists (
      select 1 from public.business_modules bm
      where bm.business_id = b.id and bm.module_key = 'insights' and bm.enabled
    )$$,
  'every business has its row, on'
);

select results_eq(
  $$select area, default_roles::text, by_owner, requires, settable
    from public.permission_keys where key = 'insights.view'$$,
  $$values ('insights'::text, '{manager}'::text, false, null::text, true)$$,
  'insights.view: its own area, managers by default, settable per role, given by no owner alone'
);

select ok(
  not ('insights.view' = any (private.accountant_perms())),
  'accountants never hold it'
);

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a manager, 3 a worker, 4 a worker given insights.view
-- alone, 5 its accountant, 6 a manager who left, 7 a worker given
-- insights.view and lists.manage. 8 owns B. 9 is on the ConceptApp team,
-- viewing A as a manager; 10 too, viewing A as a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250114' || lpad(n::text, 4, '0')
from generate_series(1, 10) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'ins-a', 'Insights A'),
  (pg_temp.b(2), 'ins-b', 'Insights B');

insert into public.business_modules (business_id, module_key, enabled, settings)
select b, m::public.module_key, true, '{}'
from unnest(array[pg_temp.b(1), pg_temp.b(2)]) as b
cross join unnest(array['insights', 'lists', 'time_clock']) as m;

insert into public.memberships (business_id, user_id, role, perms, active, left_at)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(2), 'manager', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{insights.view}', true, null),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(6), 'manager', '{}', false, now()),
  (pg_temp.b(1), pg_temp.p(7), 'worker', '{insights.view,lists.manage}', true, null),
  (pg_temp.b(2), pg_temp.p(8), 'owner', '{}', true, null);

insert into public.platform_staff (user_id, role)
values (pg_temp.p(9), 'onboarder'), (pg_temp.p(10), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(9), pg_temp.b(1), 'manager'), (pg_temp.p(10), pg_temp.b(1), 'worker');

-- The week of 7 February 2027 in Israel (UTC+2). Lists, by when they opened:
--   1  Sun 08:00  an order, finished on time: Tomatoes 5 (5 given), Onions 3, Salt (nothing asked)
--   2  Sun 23:30  an order, finished late: Tomatoes 2
--   3  Mon 00:30  an order, missed: Onions 4
--   4  Sun 09:00  an order, cancelled: Tomatoes 100
--   5  Mon 07:00  a checklist, finished late
--   6  Tue 07:00  a checklist, still open
--   7  Sun 08:00  B's order: Tomatoes 50
insert into public.lists (
  id, business_id, name, origin, recipient_kind, recipient_role, asks_quantities,
  opens_at, due_at, status, late_at, finished_at, closed_at
)
values
  (pg_temp.l(1), pg_temp.b(1), 'Kitchen order', 'sent', 'role', 'worker', true,
    '2027-02-07 06:00+00', '2027-02-07 08:00+00', 'finished', null, '2027-02-07 07:00+00', null),
  (pg_temp.l(2), pg_temp.b(1), 'Kitchen order', 'sent', 'role', 'worker', true,
    '2027-02-07 21:30+00', '2027-02-07 22:00+00', 'finished', '2027-02-07 22:15+00',
    '2027-02-07 22:40+00', null),
  (pg_temp.l(3), pg_temp.b(1), 'Kitchen order', 'sent', 'role', 'worker', true,
    '2027-02-07 22:30+00', '2027-02-08 01:00+00', 'missed', '2027-02-08 01:15+00', null,
    '2027-02-08 06:00+00'),
  (pg_temp.l(4), pg_temp.b(1), 'Kitchen order', 'sent', 'role', 'worker', true,
    '2027-02-07 07:00+00', null, 'cancelled', null, null, '2027-02-07 07:05+00'),
  (pg_temp.l(5), pg_temp.b(1), 'Opening checklist', 'sent', 'role', 'worker', false,
    '2027-02-08 05:00+00', '2027-02-08 06:00+00', 'finished', '2027-02-08 06:15+00',
    '2027-02-08 07:00+00', null),
  (pg_temp.l(6), pg_temp.b(1), 'Opening checklist', 'sent', 'role', 'worker', false,
    '2027-02-09 05:00+00', null, 'open', null, null, null),
  (pg_temp.l(7), pg_temp.b(2), 'Kitchen order', 'sent', 'role', 'worker', true,
    '2027-02-07 06:00+00', null, 'open', null, null, null);

-- Units (20261208000700_list_units.sql): Tomatoes in kg wherever counted (the
-- cancelled list's crates and B's are not), Onions in kg once and once without,
-- Lemons in kg once and once in crates.
insert into public.list_items (
  list_id, business_id, position, kind, label, unit, requested, given, done, done_at
)
values
  (pg_temp.l(1), pg_temp.b(1), 1, 'check', 'Tomatoes', 'kg', 5, 5, true, '2027-02-07 06:30+00'),
  (pg_temp.l(1), pg_temp.b(1), 2, 'check', 'Onions', 'kg', 3, null, false, null),
  (pg_temp.l(1), pg_temp.b(1), 3, 'check', 'Salt', null, null, null, false, null),
  (pg_temp.l(2), pg_temp.b(1), 1, 'check', 'Tomatoes', 'kg', 2, null, false, null),
  (pg_temp.l(2), pg_temp.b(1), 2, 'check', 'Lemons', 'kg', 1, null, false, null),
  (pg_temp.l(3), pg_temp.b(1), 1, 'check', 'Onions', null, 4, null, false, null),
  (pg_temp.l(3), pg_temp.b(1), 2, 'check', 'Lemons', 'crates', 1, null, false, null),
  (pg_temp.l(4), pg_temp.b(1), 1, 'check', 'Tomatoes', 'crates', 100, null, false, null),
  (pg_temp.l(7), pg_temp.b(2), 1, 'check', 'Tomatoes', 'crates', 50, null, false, null);

-- Hours:
--   1  the worker, Sun 08:00–16:00, an unpaid half hour, a paid quarter and an
--      unpaid break removed: 450 minutes
--   2  the manager, Sun 22:00 to Mon 04:00, an unpaid half hour over midnight:
--      105 on Sunday, 225 on Monday
--   3  the worker given the key, Tue, cancelled
--   4  B's owner, Sun
insert into public.time_entries (
  id, business_id, user_id, clock_in, clock_out, in_proof, out_proof, cancelled_at, cancel_reason
)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2027-02-07 06:00+00', '2027-02-07 14:00+00',
    'off', 'off', null, null),
  (pg_temp.e(2), pg_temp.b(1), pg_temp.p(2), '2027-02-07 20:00+00', '2027-02-08 02:00+00',
    'off', 'off', null, null),
  (pg_temp.e(3), pg_temp.b(1), pg_temp.p(4), '2027-02-09 06:00+00', '2027-02-09 14:00+00',
    'off', 'off', '2027-02-09 15:00+00', 'Not worked'),
  (pg_temp.e(4), pg_temp.b(2), pg_temp.p(8), '2027-02-07 06:00+00', '2027-02-07 14:00+00',
    'off', 'off', null, null);

insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2027-02-07 10:00+00', '2027-02-07 10:30+00', true),
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2027-02-07 12:00+00', '2027-02-07 12:15+00', false),
  (pg_temp.e(2), pg_temp.b(1), pg_temp.p(2), '2027-02-07 21:45+00', '2027-02-07 22:15+00', true);
insert into public.time_breaks (
  entry_id, business_id, user_id, started_at, ended_at, unpaid, removed_at
)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2027-02-07 11:00+00', '2027-02-07 11:20+00', true,
    '2027-02-07 15:00+00');

------------------------------------------------------------------------------
-- What the owner reads

select pg_temp.sign_in(pg_temp.p(1));

select results_eq(
  $$select day, list, name, lists, lines, quantity
    from jsonb_to_recordset(public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13'))
      as x (day date, list text, name text, lists integer, lines integer, quantity integer)$$,
  $$values
    ('2027-02-07'::date, 'name:Kitchen order'::text, 'Kitchen order'::text, 2, 4, 11),
    ('2027-02-08'::date, 'name:Kitchen order', 'Kitchen order', 1, 2, 5)$$,
  'orders per local day and list: 23:30 stays on Sunday, 00:30 is Monday; lines that asked nothing, the cancelled list, checklists and B left out'
);

select results_eq(
  $$select item_key, label, list_name, times, requested, given
    from public.insights_list_items(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  $$values
    ('label:Onions'::text, 'Onions'::text, 'Kitchen order'::text, 2, 7, 0),
    ('label:Tomatoes', 'Tomatoes', 'Kitchen order', 2, 7, 5),
    ('label:Lemons', 'Lemons', 'Kitchen order', 2, 2, 0)$$,
  'the items asked most, by times, then the sum, then the label'
);
select results_eq(
  $$select item_key, unit
    from public.insights_list_items(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  $$values ('label:Onions'::text, null::text), ('label:Tomatoes', 'kg'), ('label:Lemons', null)$$,
  'an item says its unit only when every line counted had that one, the same one (20261208000700_list_units.sql)'
);

select results_eq(
  $$select day, list, "onTime", late, missed, open
    from jsonb_to_recordset(public.insights_list_status(pg_temp.b(1), '2027-02-07', '2027-02-13'))
      as x (day date, list text, "onTime" integer, late integer, missed integer, open integer)$$,
  $$values
    ('2027-02-07'::date, 'name:Kitchen order'::text, 1, 1, 0, 0),
    ('2027-02-08'::date, 'name:Kitchen order', 0, 0, 1, 0),
    ('2027-02-08'::date, 'name:Opening checklist', 0, 1, 0, 0),
    ('2027-02-09'::date, 'name:Opening checklist', 0, 0, 0, 1)$$,
  'lists on time, late, missed and open, per local day and list, the cancelled one left out'
);

select results_eq(
  $$select day, minutes, people
    from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  $$values
    ('2027-02-07'::date, 555, 2),
    ('2027-02-08'::date, 225, 1),
    ('2027-02-09'::date, 0, 0)$$,
  'minutes per local day, split at midnight, unpaid breaks out, paid and removed ones in, the cancelled entry and B left out, every day of the window'
);

select is(
  jsonb_array_length(public.insights_list_orders(pg_temp.b(1), '2027-02-08', '2027-02-08')),
  1,
  'one day alone is a window'
);

select is(
  public.insights_list_orders(pg_temp.b(1), '2027-02-11', '2027-02-11'),
  '[]'::jsonb,
  'a day with no orders is an empty array'
);

select lives_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-01-01', '2027-04-03')$$,
  '93 days is the longest window'
);

select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-01-01', '2027-04-04')$$,
  '22023', null, 'and 94 days is refused'
);

select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-13', '2027-02-07')$$,
  '22023', null, 'so is a window that runs backwards'
);

select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(2), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the owner of A reads nothing of B'
);

reset role;

------------------------------------------------------------------------------
-- Who else reads

select pg_temp.sign_in(pg_temp.p(2));
select is(
  jsonb_array_length(public.insights_list_status(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  4,
  'a manager reads the lists by default'
);
select is(
  (select sum(minutes)::integer from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')),
  780,
  'and the hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(7));
select is(
  jsonb_array_length(public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  2,
  'a worker given the key and the lists'' own reads the lists'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'but not the hours, without the key that shows everyone''s'
);
reset role;

select pg_temp.sign_in(pg_temp.p(9));
select is(
  (select count(*)::integer from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')),
  3,
  'the team, viewing as a manager, reads the hours'
);
select is(
  (select count(*)::integer from public.insights_list_items(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  3,
  'and the lists'
);
reset role;

select pg_temp.sign_in(pg_temp.p(3));
select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'a worker reads no orders'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(4));
select throws_ok(
  $$select * from public.insights_list_status(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'a worker given the key alone reads no lists'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(5));
select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the accountant reads no orders'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(6));
select throws_ok(
  $$select * from public.insights_list_items(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'a manager who left reads nothing'
);
reset role;

select pg_temp.sign_in(pg_temp.p(8));
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'another business''s owner reads nothing'
);
reset role;

select pg_temp.sign_in(pg_temp.p(10));
select throws_ok(
  $$select * from public.insights_list_status(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the team, viewing as a worker, reads nothing'
);
reset role;

select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'anon may not call it'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor the hours'
);
reset role;

------------------------------------------------------------------------------
-- As the owner's switch and the modules move it

select public.set_role_permission(pg_temp.p(1), pg_temp.b(1), 'manager', 'insights.view', false);

select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'managers switched off: a manager reads no orders'
);
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(9));
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'nor does the team viewing as a manager'
);
reset role;

select pg_temp.sign_in(pg_temp.p(1));
select is(
  (select count(*)::integer from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')),
  3,
  'the owner still reads'
);
reset role;

select public.set_role_permission(pg_temp.p(1), pg_temp.b(1), 'manager', 'insights.view', true);
select pg_temp.sign_in(pg_temp.p(2));
select is(
  jsonb_array_length(public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  2,
  'switched back on, a manager reads again'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'lists';
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  $$select * from public.insights_list_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'lists off: no orders'
);
select throws_ok(
  $$select * from public.insights_list_status(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor lists on time'
);
select is(
  (select count(*)::integer from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')),
  3,
  'the hours stay'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'insights';
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2027-02-07', '2027-02-09')$$,
  '42501', null, 'analytics off: not even the owner reads'
);
reset role;

------------------------------------------------------------------------------
-- How they run

select is(
  (
    select count(*)::integer from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'insights_list_orders', 'insights_list_items', 'insights_list_status', 'insights_hours'
      )
      and p.prosecdef
      and p.provolatile = 's'
      and exists (
        select 1 from unnest(p.proconfig) as c (setting)
        where c.setting in ('search_path=""', 'search_path=')
      )
  ),
  4,
  'each read runs as its owner, stable, with an empty search path'
);

select ok(
  has_function_privilege('authenticated', 'public.insights_hours(uuid, date, date, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.insights_hours(uuid, date, date, uuid)', 'execute'),
  'signed-in callers may call it, anon may not'
);

select * from finish();
rollback;
