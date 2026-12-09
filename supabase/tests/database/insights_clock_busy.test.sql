-- Analytics A4c (20261208000900_insights_clock_busy.sql): the clock's busy
-- hours. What it answers for business A in February 2026 (a past month, since
-- an hour counts only once it has ended): per weekday and local hour, the
-- minutes worked and how many such hours the window had; an entry split by
-- the hour and over midnight, unpaid breaks out (one across the hour, one
-- open, kept inside its entry), paid and removed ones in, the cancelled
-- entry and B left out, an open entry at most 24 hours, the evening before
-- the window read for its hours inside it, two weeks added up by weekday,
-- the night the clocks go back with its hour twice, the hour under way left
-- out, nobody named. And to whom: the owner, a manager by default, a
-- worker given the key and clock.edit, the ConceptApp team viewing as a
-- manager; never a worker given either key alone, a worker, the accountant,
-- another business's owner, a view as a worker, or anyone with the clock
-- off. Fixed ids (ab5…) and numbers of its own (97250117xxxx), so nothing
-- here meets the seed or another test.
begin;
select plan(22);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ab500000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ab500000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.e(n integer) returns uuid language sql as $$
  select ('ab500000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a manager, 3 a worker, 4 another worker, 5 its
-- accountant, 6 a worker given insights.view and clock.edit, 7 a worker
-- given clock.edit alone, 11 a worker given insights.view alone. 8 owns B.
-- 9 is on the ConceptApp team, viewing A as a manager; 10 too, viewing A as
-- a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250117' || lpad(n::text, 4, '0')
from generate_series(1, 11) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'clk-a', 'Clock A'),
  (pg_temp.b(2), 'clk-b', 'Clock B');

insert into public.business_modules (business_id, module_key, enabled, settings)
select b, m::public.module_key, true, '{}'
from unnest(array[pg_temp.b(1), pg_temp.b(2)]) as b
cross join unnest(array['insights', 'time_clock']) as m;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true),
  (pg_temp.b(1), pg_temp.p(2), 'manager', '{}', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', '{}', true),
  (pg_temp.b(1), pg_temp.p(6), 'worker', '{insights.view,clock.edit}', true),
  (pg_temp.b(1), pg_temp.p(7), 'worker', '{clock.edit}', true),
  (pg_temp.b(1), pg_temp.p(11), 'worker', '{insights.view}', true),
  (pg_temp.b(2), pg_temp.p(8), 'owner', '{}', true);

insert into public.platform_staff (user_id, role)
values (pg_temp.p(9), 'onboarder'), (pg_temp.p(10), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(9), pg_temp.b(1), 'manager'), (pg_temp.p(10), pg_temp.b(1), 'worker');

-- Entries, in Israel's clock (two hours ahead in February; Sunday 1 February
-- 2026 starts the first week):
--   1  the worker, Sun 1 08:00–12:00: an unpaid half hour at 10:45, across
--      11:00, a paid quarter at 11:30 and an unpaid break at 09:00 removed
--   2  the manager, Sun 1 09:30–11:00
--   3  the other worker, Sun 1 22:00 to Mon 2 02:00
--   4  the other worker, Tue 3 08:00–12:00, cancelled
--   5  B's owner, Sun 1 08:00–12:00
--   6  the worker, Sun 8 08:00–09:00, the week after
--   7  the worker, Fri 13 from 22:00, never clocked out, an unpaid break
--      from Sat 14 20:30 never ended
--   8  the other worker, the night the clocks go back: Sun 25 October 01:30
--      summer time to 04:00 winter time, three hours and a half
--   9  the other worker, from two hours before the hour under way, open
insert into public.time_entries (
  id, business_id, user_id, clock_in, clock_out, in_proof, out_proof, cancelled_at, cancel_reason
)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2026-02-01 06:00+00', '2026-02-01 10:00+00',
    'off', 'off', null, null),
  (pg_temp.e(2), pg_temp.b(1), pg_temp.p(2), '2026-02-01 07:30+00', '2026-02-01 09:00+00',
    'off', 'off', null, null),
  (pg_temp.e(3), pg_temp.b(1), pg_temp.p(4), '2026-02-01 20:00+00', '2026-02-02 00:00+00',
    'off', 'off', null, null),
  (pg_temp.e(4), pg_temp.b(1), pg_temp.p(4), '2026-02-03 06:00+00', '2026-02-03 10:00+00',
    'off', 'off', '2026-02-03 11:00+00', 'Not worked'),
  (pg_temp.e(5), pg_temp.b(2), pg_temp.p(8), '2026-02-01 06:00+00', '2026-02-01 10:00+00',
    'off', 'off', null, null),
  (pg_temp.e(6), pg_temp.b(1), pg_temp.p(3), '2026-02-08 06:00+00', '2026-02-08 07:00+00',
    'off', 'off', null, null),
  (pg_temp.e(7), pg_temp.b(1), pg_temp.p(3), '2026-02-13 20:00+00', null,
    'off', null, null, null),
  (pg_temp.e(8), pg_temp.b(1), pg_temp.p(4), '2026-10-24 22:30+00', '2026-10-25 02:00+00',
    'off', 'off', null, null),
  (pg_temp.e(9), pg_temp.b(1), pg_temp.p(4), date_trunc('hour', now()) - interval '2 hours', null,
    'off', null, null, null);

insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2026-02-01 08:45+00', '2026-02-01 09:15+00', true),
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2026-02-01 09:30+00', '2026-02-01 09:45+00', false),
  (pg_temp.e(7), pg_temp.b(1), pg_temp.p(3), '2026-02-14 18:30+00', null, true);
insert into public.time_breaks (
  entry_id, business_id, user_id, started_at, ended_at, unpaid, removed_at
)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(3), '2026-02-01 07:00+00', '2026-02-01 07:10+00', true,
    '2026-02-01 12:00+00');

------------------------------------------------------------------------------
-- What the owner reads

select pg_temp.sign_in(pg_temp.p(1));

select results_eq(
  $$select weekday, hour, minutes, hours
    from jsonb_to_recordset(public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07') -> 'busy')
      as x (weekday integer, hour integer, minutes integer, hours integer)$$,
  $$values (0, 8, 60, 1), (0, 9, 90, 1), (0, 10, 105, 1), (0, 11, 45, 1), (0, 22, 60, 1),
    (0, 23, 60, 1), (1, 0, 60, 1), (1, 1, 60, 1)$$,
  'per weekday and local hour, in order: entries split by the hour and over midnight, the unpaid half hour out of the two hours it crosses, the paid quarter and the removed break in, the cancelled entry, the week after and B left out; each hour had once'
);

select results_eq(
  $$select weekday, hour, minutes, hours
    from jsonb_to_recordset(public.insights_clock_busy(pg_temp.b(1), '2026-02-02', '2026-02-08') -> 'busy')
      as x (weekday integer, hour integer, minutes integer, hours integer)$$,
  $$values (0, 8, 60, 1), (1, 0, 60, 1), (1, 1, 60, 1)$$,
  'a window from Monday: the night begun on Sunday counts its hours after midnight, not those before'
);

select set_eq(
  $$select weekday, hour, minutes, hours
    from jsonb_to_recordset(public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-14') -> 'busy')
      as x (weekday integer, hour integer, minutes integer, hours integer)$$,
  $$select * from (values (0, 8, 120, 2), (0, 9, 90, 2), (0, 10, 105, 2), (0, 11, 45, 2),
      (0, 22, 60, 2), (0, 23, 60, 2), (1, 0, 60, 2), (1, 1, 60, 2), (5, 22, 60, 2), (5, 23, 60, 2),
      (6, 20, 30, 2))
      as v (weekday, hour, minutes, hours)
    union all
    select 6, h, 60, 2 from generate_series(0, 19) as h$$,
  'two weeks: the Sundays added up, each hour had twice; the entry never clocked out counts 24 hours, to 22:00 on Saturday, less its break never ended from 20:30 to there'
);

select results_eq(
  $$select weekday, hour, minutes, hours
    from jsonb_to_recordset(public.insights_clock_busy(pg_temp.b(1), '2026-10-25', '2026-10-25') -> 'busy')
      as x (weekday integer, hour integer, minutes integer, hours integer)$$,
  $$values (0, 1, 90, 2), (0, 2, 60, 1), (0, 3, 60, 1)$$,
  'the night the clocks go back: 01:00 happens twice and counts twice, with all its minutes, the three hours and a half insights_hours counts'
);

select results_eq(
  $$select minutes, hours
    from jsonb_to_recordset(public.insights_clock_busy(
      pg_temp.b(1),
      (now() at time zone 'Asia/Jerusalem')::date - 1,
      (now() at time zone 'Asia/Jerusalem')::date
    ) -> 'busy')
      as x (weekday integer, hour integer, minutes integer, hours integer)$$,
  $$values (60, 1), (60, 1)$$,
  'the hour under way waits until it ends: an entry open since two hours before it counts those two alone'
);

select is(
  public.insights_clock_busy(pg_temp.b(1), '2026-02-03', '2026-02-03'),
  '{"busy": []}'::jsonb,
  'a day with only a cancelled entry gives an empty list'
);

select ok(
  position(pg_temp.p(3)::text in public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-14')::text) = 0
    and position(pg_temp.p(2)::text in public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-14')::text) = 0,
  'nothing says who worked'
);

select lives_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-01-01', '2026-04-03')$$,
  '93 days is the longest window'
);

select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-01-01', '2026-04-04')$$,
  '22023', null, 'and 94 days is refused'
);

select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-07', '2026-02-01')$$,
  '22023', null, 'so is a window that runs backwards'
);

select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(2), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'the owner of A reads nothing of B'
);

reset role;

------------------------------------------------------------------------------
-- Who else reads

select pg_temp.sign_in(pg_temp.p(8));
select results_eq(
  $$select weekday, hour, minutes
    from jsonb_to_recordset(public.insights_clock_busy(pg_temp.b(2), '2026-02-01', '2026-02-07') -> 'busy')
      as x (weekday integer, hour integer, minutes integer)$$,
  $$values (0, 8, 60), (0, 9, 60), (0, 10, 60), (0, 11, 60)$$,
  'B''s owner reads B''s own, and none of A''s'
);
reset role;

select pg_temp.sign_in(pg_temp.p(2));
select is(
  jsonb_array_length(public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07') -> 'busy'),
  8,
  'a manager reads it by default'
);
reset role;

select pg_temp.sign_in(pg_temp.p(6));
select is(
  jsonb_array_length(public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07') -> 'busy'),
  8,
  'so does a worker given the key and the clock''s'
);
reset role;

select pg_temp.sign_in(pg_temp.p(7));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'but not a worker given the clock''s alone'
);
reset role;

select pg_temp.sign_in(pg_temp.p(11));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'nor a worker given analytics alone'
);
reset role;

select pg_temp.sign_in(pg_temp.p(3));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'nor a worker who worked these hours'
);
reset role;

select pg_temp.sign_in(pg_temp.p(5));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'nor the accountant'
);
reset role;

select pg_temp.sign_in(pg_temp.p(9));
select is(
  jsonb_array_length(public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07') -> 'busy'),
  8,
  'the team reads it viewing as a manager'
);
reset role;

select pg_temp.sign_in(pg_temp.p(10));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'but not viewing as a worker'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'time_clock';
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  $$select public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-07')$$,
  '42501', null, 'the clock off: not even the owner reads it'
);
reset role;

------------------------------------------------------------------------------
-- How it runs

select ok(
  (
    select p.prosecdef
      and p.provolatile = 's'
      and exists (
        select 1 from unnest(p.proconfig) as c (setting)
        where c.setting in ('search_path=""', 'search_path=')
      )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'insights_clock_busy'
  )
  and has_function_privilege('authenticated', 'public.insights_clock_busy(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.insights_clock_busy(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.insights_clock_busy(uuid, date, date, uuid)', 'execute'),
  'it runs as its owner, stable, with an empty search path; signed-in callers may call it, anon and the server''s own role may not'
);

select * from finish();
rollback;
