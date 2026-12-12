-- Analytics A5a (20261209000700_insights_departments.sql): the insights reads
-- for one department. In business A, Sunday 1 February 2026 (Israel, two
-- hours ahead): the kitchen's hours and the bar's, and hours for no
-- department; an order the kitchen asked of the bar, one the bar asked of
-- the storeroom, a checklist the kitchen holds and one with no department.
-- Each read with no department gives the business's numbers as before; with
-- the kitchen, only what is the kitchen's; with B's department, or one that
-- isn't anybody's, a refusal; and the window's own checks come first. And the
-- demo's past hours: each takes its shift's department, else the person's
-- only one, else keeps its own.
-- Fixed ids (a5a…) and numbers of its own (97250124xxxx).
begin;
select plan(19);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('a5a00000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('a5a00000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.d(n integer) returns uuid language sql as $$
  select ('a5a00000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.l(n integer) returns uuid language sql as $$
  select ('a5a00000-0000-4000-e000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 and 3 workers, 4 a worker given insights.view alone.
-- 8 owns B.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250124' || lpad(n::text, 4, '0')
from generate_series(1, 8) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'dep-ins-a', 'Departments A'),
  (pg_temp.b(2), 'dep-ins-b', 'Departments B');

insert into public.business_modules (business_id, module_key, enabled, settings)
select b, m::public.module_key, true, '{}'
from unnest(array[pg_temp.b(1), pg_temp.b(2)]) as b
cross join unnest(array['insights', 'lists', 'time_clock']) as m;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true),
  (pg_temp.b(1), pg_temp.p(2), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{insights.view}', true),
  (pg_temp.b(2), pg_temp.p(8), 'owner', '{}', true);

-- A's kitchen (1), bar (2) and storeroom (3), the storeroom archived once
-- its order is in; B's floor (4).
insert into public.departments (id, business_id, key, name, archived_at)
values
  (pg_temp.d(1), pg_temp.b(1), 'kitchen', 'Kitchen', null),
  (pg_temp.d(2), pg_temp.b(1), 'bar', 'Bar', null),
  (pg_temp.d(3), pg_temp.b(1), 'storeroom', 'Storeroom', null),
  (pg_temp.d(4), pg_temp.b(2), 'floor', 'Floor', null);

-- Hours on Sunday 1 February 2026: worker 2 in the kitchen 08:00–12:00,
-- worker 3 at the bar 09:00–11:00, worker 2 again for no department
-- 13:00–14:00.
insert into public.time_entries (
  business_id, user_id, clock_in, clock_out, in_proof, out_proof, department_id
)
values
  (pg_temp.b(1), pg_temp.p(2), '2026-02-01 06:00+00', '2026-02-01 10:00+00', 'off', 'off',
    pg_temp.d(1)),
  (pg_temp.b(1), pg_temp.p(3), '2026-02-01 07:00+00', '2026-02-01 09:00+00', 'off', 'off',
    pg_temp.d(2)),
  (pg_temp.b(1), pg_temp.p(2), '2026-02-01 11:00+00', '2026-02-01 12:00+00', 'off', 'off',
    null);

-- Lists that Sunday: 1 the kitchen asked the bar for lemons (2), 2 the bar
-- asked the storeroom for ice (5), 3 the kitchen's checklist, finished, 4 a
-- checklist for the workers, open.
insert into public.lists (
  id, business_id, name, origin, recipient_kind, recipient_department, recipient_role,
  from_department, asks_quantities, opens_at, status, finished_at
)
values
  (pg_temp.l(1), pg_temp.b(1), 'Kitchen to bar', 'sent', 'department', pg_temp.d(2), null,
    pg_temp.d(1), true, '2026-02-01 06:00+00', 'finished', '2026-02-01 07:00+00'),
  (pg_temp.l(2), pg_temp.b(1), 'Bar to storeroom', 'sent', 'department', pg_temp.d(3), null,
    pg_temp.d(2), true, '2026-02-01 06:00+00', 'finished', '2026-02-01 07:00+00'),
  (pg_temp.l(3), pg_temp.b(1), 'Kitchen opening', 'sent', 'department', pg_temp.d(1), null,
    null, false, '2026-02-01 05:00+00', 'finished', '2026-02-01 06:00+00'),
  (pg_temp.l(4), pg_temp.b(1), 'Floor opening', 'sent', 'role', null, 'worker',
    null, false, '2026-02-01 05:00+00', 'open', null);

insert into public.list_items (list_id, business_id, position, kind, label, requested)
values
  (pg_temp.l(1), pg_temp.b(1), 1, 'check', 'Lemons', 2),
  (pg_temp.l(2), pg_temp.b(1), 1, 'check', 'Ice', 5);

update public.departments set archived_at = now() where id = pg_temp.d(3);

------------------------------------------------------------------------------
-- The owner

select pg_temp.sign_in(pg_temp.p(1));

select results_eq(
  $$select minutes, people from public.insights_hours(pg_temp.b(1), '2026-02-01', '2026-02-01')$$,
  $$values (420, 2)$$,
  'with no department, the business''s hours: the kitchen''s, the bar''s and those for none'
);

select results_eq(
  $$select minutes, people
    from public.insights_hours(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(1))$$,
  $$values (240, 1)$$,
  'with the kitchen, its hours alone: not the bar''s, not those for no department'
);

select is(
  (
    select sum(x.minutes)::integer
    from jsonb_to_recordset(
      public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(2)) -> 'busy'
    ) as x (weekday integer, hour integer, minutes integer, hours integer)
  ),
  120,
  'when people are at work, for the bar: its two hours alone'
);

select results_eq(
  $$select name from jsonb_to_recordset(
      public.insights_list_orders(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(1))
    ) as x (day date, list text, name text, lists integer, lines integer, quantity integer)$$,
  $$values ('Kitchen to bar'::text)$$,
  'the kitchen''s orders: what it asked of the bar, not the bar''s order to the storeroom'
);

select results_eq(
  $$select name from jsonb_to_recordset(
      public.insights_list_orders(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(2))
    ) as x (day date, list text, name text, lists integer, lines integer, quantity integer)
    order by name$$,
  $$values ('Bar to storeroom'::text), ('Kitchen to bar')$$,
  'the bar''s orders: what it asked and what was asked of it'
);

select results_eq(
  $$select label, requested
    from public.insights_list_items(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(3))$$,
  $$values ('Ice'::text, 5)$$,
  'an archived department reads its past: the ice asked of the storeroom'
);

select results_eq(
  $$select name from jsonb_to_recordset(
      public.insights_list_status(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(1))
    ) as x (day date, list text, name text, "onTime" integer, late integer, missed integer,
      open integer)$$,
  $$values ('Kitchen opening'::text)$$,
  'the kitchen''s lists done or not: those it holds, not its order the bar holds'
);

select is(
  jsonb_array_length(public.insights_list_status(pg_temp.b(1), '2026-02-01', '2026-02-01')),
  4,
  'with no department, every list of the day'
);

select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(4))$$,
  '22023',
  null,
  'another business''s department is refused'
);

select throws_ok(
  $$select public.insights_list_orders(pg_temp.b(1), '2026-02-01', '2026-02-01', gen_random_uuid())$$,
  '22023',
  null,
  'a department that is nobody''s is refused'
);

select throws_ok(
  $$select public.insights_list_items(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(4))$$,
  '22023',
  null,
  'the items refuse another business''s department too'
);

select throws_ok(
  $$select public.insights_list_status(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(4))$$,
  '22023',
  null,
  'the lists done or not refuse it too'
);

select throws_ok(
  $$select * from public.insights_clock_busy(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(4))$$,
  '22023',
  null,
  'when people are at work refuses it too'
);

------------------------------------------------------------------------------
-- Who may ask

select pg_temp.sign_in(pg_temp.p(4));
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2026-02-01', '2026-02-01', gen_random_uuid())$$,
  '42501',
  null,
  'a worker given insights.view alone is refused before the department is looked at'
);

select pg_temp.sign_in(pg_temp.p(8));
select throws_ok(
  $$select * from public.insights_hours(pg_temp.b(1), '2026-02-01', '2026-02-01', pg_temp.d(1))$$,
  '42501',
  null,
  'another business''s owner is refused, the department named or not'
);

reset role;

------------------------------------------------------------------------------
-- How they run

-- Every function of those names, so a copy left with three arguments (a call
-- without the department would then be ambiguous) fails it too.
select is(
  (
    select array[
      count(*),
      count(*) filter (
        where p.pronargs = 4
          and p.pronargdefaults = 1
          and p.prosecdef
          and has_function_privilege('authenticated', p.oid, 'execute')
          and not has_function_privilege('anon', p.oid, 'execute')
      )
    ]::integer[]
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'insights_list_orders', 'insights_list_items', 'insights_list_status', 'insights_hours',
        'insights_clock_busy'
      )
  ),
  array[5, 5],
  'each read takes the department last, defaulted, runs as its owner, for signed-in callers alone; none is left with three arguments'
);

select ok(
  not has_function_privilege('authenticated', 'private.insights_department(uuid, uuid)', 'execute')
    and not has_function_privilege('service_role', 'private.insights_department(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'private.seed_demo_hours_departments(uuid)', 'execute')
    and not has_function_privilege('service_role', 'private.seed_demo_hours_departments(uuid)', 'execute'),
  'the department''s check and the demo''s backfill run only inside the reads and the reset'
);

------------------------------------------------------------------------------
-- The demo's past hours

-- A demo business, written as the reset writes it: worker 2 is in the
-- kitchen alone, and their last hour took the kitchen at insert, as the
-- person's only department; but that hour was a bar shift (13:00–14:00 in
-- Israel, published), which the reset writes after the hours. Worker 3 has
-- no department and no shift, so the bar their hour has stays.
insert into private.demo_businesses (business_id, definition)
values (pg_temp.b(1), '{}');
insert into public.department_members (department_id, business_id, user_id)
values (pg_temp.d(1), pg_temp.b(1), pg_temp.p(2));
update public.time_entries set department_id = pg_temp.d(1)
where business_id = pg_temp.b(1) and clock_in = '2026-02-01 11:00+00';
insert into public.business_modules (business_id, module_key, enabled, settings)
values (pg_temp.b(1), 'scheduling', true, '{}');
insert into public.schedule_weeks (id, business_id, starts_on, availability_due_at, schedule_published_at)
values (pg_temp.d(10), pg_temp.b(1), '2026-02-01', '2026-01-29 16:00+00', '2026-01-30 10:00+00');
insert into public.schedule_shifts (id, business_id, week_id, day, pattern_key, name, starts_at, ends_at, needed)
values (pg_temp.d(11), pg_temp.b(1), pg_temp.d(10), '2026-02-01', null, 'Bar', '13:00', '14:00', 1);
insert into public.shift_assignments (shift_id, business_id, user_id, position_key, department_id)
values (pg_temp.d(11), pg_temp.b(1), pg_temp.p(2), null, pg_temp.d(2));
select private.seed_demo_hours_departments(pg_temp.b(1));

select results_eq(
  $$select e.department_id from public.time_entries e
    where e.business_id = pg_temp.b(1) order by e.clock_in$$,
  $$values (pg_temp.d(1)), (pg_temp.d(2)), (pg_temp.d(2))$$,
  'a demo''s hours take their shift''s department, even where the person''s only one was given them; one with neither keeps its own'
);

-- A business not a demo keeps its hours as they were written, even where the
-- person has one department only: B's owner punched for none, then joined
-- the floor.
insert into public.time_entries (
  business_id, user_id, clock_in, clock_out, in_proof, out_proof, department_id
)
values
  (pg_temp.b(2), pg_temp.p(8), '2026-02-01 06:00+00', '2026-02-01 07:00+00', 'off', 'off',
    null);
insert into public.department_members (department_id, business_id, user_id)
values (pg_temp.d(4), pg_temp.b(2), pg_temp.p(8));
select private.seed_demo_hours_departments(pg_temp.b(2));

select is(
  (select e.department_id from public.time_entries e where e.business_id = pg_temp.b(2)),
  null::uuid,
  'the backfill leaves the hours of a business that is not a demo alone'
);

select * from finish();
rollback;
