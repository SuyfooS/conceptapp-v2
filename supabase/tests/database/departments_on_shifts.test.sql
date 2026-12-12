-- Departments D1a (20261209000100_departments_on_shifts.sql): a placement on a
-- shift is for its shift pattern's department, else its position's, else
-- none; a department archived counts as none; a writer that names one keeps
-- it; another position looks again, unless the write names one; a shift given
-- another pattern looks again; the settings changing a department move the
-- placements from today on and leave the past; both keep a department a
-- writer chose. Hours are for the department of the person's published shift
-- at their start (from two hours before it until it ends, over midnight too,
-- the nearest start first, only where the placement has one), else the
-- person's only live department, else none; a writer that names one keeps
-- it; with the schedule off, no shift counts. A department of another business is refused. The helpers are
-- nobody's to call. The templates' positions name their usual departments,
-- each one the template has. Fixed ids (ad1…) and numbers of its own
-- (97250118xxxx), so nothing here meets the seed or another test.
begin;
select plan(18);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.d(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.e(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.w(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-e000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.s(n integer) returns uuid language sql as $$
  select ('ad100000-0000-4000-f000-' || lpad(n::text, 12, '0'))::uuid
$$;

-- A placement's department, by its key.
create function pg_temp.placed(shift integer, person integer) returns text language sql as $$
  select d.key
  from public.shift_assignments a
  left join public.departments d on d.id = a.department_id
  where a.shift_id = pg_temp.s(shift) and a.user_id = pg_temp.p(person)
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a worker in the kitchen, 3 a worker in the kitchen and
-- on the floor, 4 a worker in no department, 6 a worker in the floor and in
-- an archived department. 5 owns B.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250118' || lpad(n::text, 4, '0')
from generate_series(1, 6) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'dep-shifts-a', 'Departments A'),
  (pg_temp.b(2), 'dep-shifts-b', 'Departments B');

-- A's positions: the cook in the kitchen, the waiter on the floor, the runner
-- in the archived department, the lead in none. Its morning shift is the
-- bar's, its evening shift no department's.
insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b(1), 'scheduling', true, $json$
  {
    "positions": [
      { "key": "cook", "name": "Cook", "department": "kitchen" },
      { "key": "waiter", "name": "Waiter", "department": "floor" },
      { "key": "runner", "name": "Runner", "department": "old" },
      { "key": "lead", "name": "Lead" }
    ],
    "shifts": [
      { "key": "morning", "name": "Morning", "days": [0, 1, 2, 3, 4], "start": "08:00", "end": "16:00", "needed": 2, "department": "bar" },
      { "key": "evening", "name": "Evening", "days": [0, 1, 2, 3, 4], "start": "16:00", "end": "23:00", "needed": 2 }
    ]
  }
  $json$::jsonb),
  (pg_temp.b(1), 'time_clock', true, '{}'),
  (pg_temp.b(2), 'scheduling', true, '{}'),
  (pg_temp.b(2), 'time_clock', true, '{}');

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true),
  (pg_temp.b(1), pg_temp.p(2), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(6), 'worker', '{}', true),
  (pg_temp.b(2), pg_temp.p(5), 'owner', '{}', true);

insert into public.departments (id, business_id, key, name, archived_at)
values
  (pg_temp.d(1), pg_temp.b(1), 'kitchen', 'Kitchen', null),
  (pg_temp.d(2), pg_temp.b(1), 'floor', 'Floor', null),
  (pg_temp.d(3), pg_temp.b(1), 'bar', 'Bar', null),
  (pg_temp.d(4), pg_temp.b(1), 'old', 'Old', '2026-01-01 00:00+00'),
  (pg_temp.d(5), pg_temp.b(2), 'kitchen', 'Kitchen', null);

insert into public.department_members (department_id, business_id, user_id)
values
  (pg_temp.d(1), pg_temp.b(1), pg_temp.p(2)),
  (pg_temp.d(1), pg_temp.b(1), pg_temp.p(3)),
  (pg_temp.d(2), pg_temp.b(1), pg_temp.p(3)),
  (pg_temp.d(2), pg_temp.b(1), pg_temp.p(6)),
  (pg_temp.d(4), pg_temp.b(1), pg_temp.p(6));

-- Weeks: 1 from Sunday 1 March 2026, published; 2 the week after, never
-- published; 3 from Sunday 7 June 2099, published, still to come.
insert into public.schedule_weeks (id, business_id, starts_on, availability_due_at, schedule_published_at)
values
  (pg_temp.w(1), pg_temp.b(1), '2026-03-01', '2026-02-26 16:00+00', '2026-02-27 10:00+00'),
  (pg_temp.w(2), pg_temp.b(1), '2026-03-08', '2026-03-05 16:00+00', null),
  (pg_temp.w(3), pg_temp.b(1), '2099-06-07', '2099-06-04 16:00+00', '2099-06-05 10:00+00');

-- Shifts, in Israel's clock (two hours ahead in March 2026):
--   1  Sun 1 March, evening, 16:00–23:00
--   2  Mon 2 March, morning, 08:00–16:00 (the bar's)
--   3  Tue 3 March, no pattern, 08:00–16:00
--   4  Sun 8 March, evening, in the week never published
--   5  Sun 7 June 2099, evening, still to come
--   6  Wed 4 March, evening, 22:00 to 02:00
--   7  Thu 5 March, evening, for the changes
--   8  Sat 7 March, morning, 08:00–12:00 (the bar's)
--   9  Sat 7 March, no pattern, 09:00–13:00
--  10  Sat 7 March, no pattern, 14:00–18:00
--  11  Sat 7 March, evening, 15:00–20:00
insert into public.schedule_shifts (id, business_id, week_id, day, pattern_key, name, starts_at, ends_at, needed)
values
  (pg_temp.s(1), pg_temp.b(1), pg_temp.w(1), '2026-03-01', 'evening', 'Evening', '16:00', '23:00', 3),
  (pg_temp.s(2), pg_temp.b(1), pg_temp.w(1), '2026-03-02', 'morning', 'Morning', '08:00', '16:00', 2),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.w(1), '2026-03-03', null, 'Extra', '08:00', '16:00', 3),
  (pg_temp.s(4), pg_temp.b(1), pg_temp.w(2), '2026-03-08', 'evening', 'Evening', '16:00', '23:00', 2),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.w(3), '2099-06-07', 'evening', 'Evening', '16:00', '23:00', 3),
  (pg_temp.s(6), pg_temp.b(1), pg_temp.w(1), '2026-03-04', 'evening', 'Late', '22:00', '02:00', 1),
  (pg_temp.s(7), pg_temp.b(1), pg_temp.w(1), '2026-03-05', 'evening', 'Evening', '16:00', '23:00', 1),
  (pg_temp.s(8), pg_temp.b(1), pg_temp.w(1), '2026-03-07', 'morning', 'Morning', '08:00', '12:00', 1),
  (pg_temp.s(9), pg_temp.b(1), pg_temp.w(1), '2026-03-07', null, 'Extra', '09:00', '13:00', 1),
  (pg_temp.s(10), pg_temp.b(1), pg_temp.w(1), '2026-03-07', null, 'Extra', '14:00', '18:00', 1),
  (pg_temp.s(11), pg_temp.b(1), pg_temp.w(1), '2026-03-07', 'evening', 'Evening', '15:00', '20:00', 1);

insert into public.shift_assignments (shift_id, business_id, user_id, position_key, department_id)
values
  (pg_temp.s(1), pg_temp.b(1), pg_temp.p(2), 'cook', null),
  (pg_temp.s(1), pg_temp.b(1), pg_temp.p(3), 'waiter', null),
  (pg_temp.s(1), pg_temp.b(1), pg_temp.p(6), 'runner', pg_temp.d(1)),
  (pg_temp.s(2), pg_temp.b(1), pg_temp.p(2), 'cook', null),
  (pg_temp.s(2), pg_temp.b(1), pg_temp.p(4), null, null),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.p(4), null, null),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.p(6), 'runner', null),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.p(3), 'cook', pg_temp.d(2)),
  (pg_temp.s(4), pg_temp.b(1), pg_temp.p(4), 'cook', null),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.p(2), 'cook', null),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.p(3), 'waiter', null),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.p(6), 'cook', pg_temp.d(3)),
  (pg_temp.s(6), pg_temp.b(1), pg_temp.p(4), 'cook', null),
  (pg_temp.s(7), pg_temp.b(1), pg_temp.p(4), 'cook', null),
  (pg_temp.s(8), pg_temp.b(1), pg_temp.p(3), 'cook', null),
  (pg_temp.s(9), pg_temp.b(1), pg_temp.p(3), 'waiter', null),
  (pg_temp.s(10), pg_temp.b(1), pg_temp.p(3), 'lead', null),
  (pg_temp.s(11), pg_temp.b(1), pg_temp.p(3), 'cook', null);

------------------------------------------------------------------------------
-- Placements

select results_eq(
  $$
    select s.n, a.user_id = pg_temp.p(2) as two, pg_temp.placed(s.n, p.n)
    from generate_series(1, 7) as s (n)
    cross join generate_series(1, 6) as p (n)
    join public.shift_assignments a on a.shift_id = pg_temp.s(s.n) and a.user_id = pg_temp.p(p.n)
    order by s.n, p.n
  $$,
  $$
    values
      (1, true, 'kitchen'), (1, false, 'floor'), (1, false, 'kitchen'),
      (2, true, 'bar'), (2, false, 'bar'),
      (3, false, 'floor'), (3, false, null), (3, false, null),
      (4, false, 'kitchen'),
      (5, true, 'kitchen'), (5, false, 'floor'), (5, false, 'bar'),
      (6, false, 'kitchen'),
      (7, false, 'kitchen')
  $$,
  'a placement is for its pattern''s department, else its position''s, else none, and keeps one it names'
);

update public.shift_assignments set position_key = 'waiter'
where shift_id = pg_temp.s(7) and user_id = pg_temp.p(4);
select is(pg_temp.placed(7, 4), 'floor', 'another position looks again');

update public.shift_assignments set position_key = 'cook', department_id = pg_temp.d(3)
where shift_id = pg_temp.s(7) and user_id = pg_temp.p(4);
select is(pg_temp.placed(7, 4), 'bar', 'unless the same write names a department');

update public.schedule_shifts set pattern_key = 'morning' where id = pg_temp.s(1);
select results_eq(
  $$ select pg_temp.placed(1, 2), pg_temp.placed(1, 3), pg_temp.placed(1, 6) $$,
  $$ values ('bar', 'bar', 'kitchen') $$,
  'a shift given another pattern looks again, but for a department a writer chose'
);
update public.schedule_shifts set pattern_key = 'evening' where id = pg_temp.s(1);
select results_eq(
  $$ select pg_temp.placed(1, 2), pg_temp.placed(1, 3), pg_temp.placed(1, 6) $$,
  $$ values ('kitchen', 'floor', 'kitchen') $$,
  'and again when it gets its pattern back'
);

-- The cook moves to the floor: the shift to come follows, the past ones keep
-- the kitchen, and the cook to come that a writer put in the bar stays there.
update public.business_modules
set settings = jsonb_set(settings, '{positions,0,department}', '"floor"')
where business_id = pg_temp.b(1) and module_key = 'scheduling';
select results_eq(
  $$ select pg_temp.placed(5, 2), pg_temp.placed(5, 3), pg_temp.placed(1, 2), pg_temp.placed(4, 4), pg_temp.placed(5, 6) $$,
  $$ values ('floor', 'floor', 'kitchen', 'kitchen', 'bar') $$,
  'the settings moving a department move the placements to come, not the past nor one a writer chose'
);
update public.business_modules
set settings = jsonb_set(settings, '{positions,0,department}', '"kitchen"')
where business_id = pg_temp.b(1) and module_key = 'scheduling';

------------------------------------------------------------------------------
-- Hours

-- Entries, in Israel's clock:
--   1  2, Sun 1 March from 15:10, fifty minutes before the evening (cook)
--   2  2, Mon 2 March from 07:50, the bar's morning
--   3  3, Sun 1 March from 13:30, two hours and a half before the evening
--   4  3, Sun 1 March from 15:30 (waiter)
--   5  4, Tue 3 March from 08:05, on the shift with no department
--   6  6, Tue 3 March from 08:00, the runner of an archived department
--   7  4, Sun 8 March from 16:00, on the week never published
--   8  3, Tue 3 March from 08:00, the placement that named the floor
--   9  2, Wed 4 March from 12:00, naming the bar
--  10  4, Thu 5 March at 00:30, inside the late shift that began at 22:00
--  11  5, B's owner, Sun 1 March from 16:00
insert into public.time_entries (id, business_id, user_id, clock_in, clock_out, in_proof, out_proof, department_id)
values
  (pg_temp.e(1), pg_temp.b(1), pg_temp.p(2), '2026-03-01 13:10+00', '2026-03-01 21:00+00', 'off', 'off', null),
  (pg_temp.e(2), pg_temp.b(1), pg_temp.p(2), '2026-03-02 05:50+00', '2026-03-02 14:00+00', 'off', 'off', null),
  (pg_temp.e(3), pg_temp.b(1), pg_temp.p(3), '2026-03-01 11:30+00', '2026-03-01 12:30+00', 'off', 'off', null),
  (pg_temp.e(4), pg_temp.b(1), pg_temp.p(3), '2026-03-01 13:30+00', '2026-03-01 21:00+00', 'off', 'off', null),
  (pg_temp.e(5), pg_temp.b(1), pg_temp.p(4), '2026-03-03 06:05+00', '2026-03-03 14:00+00', 'off', 'off', null),
  (pg_temp.e(6), pg_temp.b(1), pg_temp.p(6), '2026-03-03 06:00+00', '2026-03-03 14:00+00', 'off', 'off', null),
  (pg_temp.e(7), pg_temp.b(1), pg_temp.p(4), '2026-03-08 14:00+00', '2026-03-08 21:00+00', 'off', 'off', null),
  (pg_temp.e(8), pg_temp.b(1), pg_temp.p(3), '2026-03-03 06:00+00', '2026-03-03 14:00+00', 'off', 'off', null),
  (pg_temp.e(9), pg_temp.b(1), pg_temp.p(2), '2026-03-04 10:00+00', '2026-03-04 12:00+00', 'off', 'off', pg_temp.d(3)),
  (pg_temp.e(10), pg_temp.b(1), pg_temp.p(4), '2026-03-04 22:30+00', '2026-03-05 00:00+00', 'off', 'off', null),
  (pg_temp.e(11), pg_temp.b(2), pg_temp.p(5), '2026-03-01 14:00+00', '2026-03-01 20:00+00', 'off', 'off', null);

select results_eq(
  $$
    select n, d.key
    from generate_series(1, 11) as n
    join public.time_entries e on e.id = pg_temp.e(n)
    left join public.departments d on d.id = e.department_id
    order by n
  $$,
  $$
    values
      (1, 'kitchen'), (2, 'bar'), (3, null), (4, 'floor'), (5, null), (6, 'floor'),
      (7, null), (8, 'floor'), (9, 'bar'), (10, 'kitchen'), (11, null)
  $$,
  'hours are for the shift''s department, else the person''s only one, else none'
);

-- The person's only department, when no shift is theirs: the kitchen worker
-- on a day without one.
insert into public.time_entries (id, business_id, user_id, clock_in, clock_out, in_proof, out_proof)
values (pg_temp.e(12), pg_temp.b(1), pg_temp.p(2), '2026-03-06 07:00+00', '2026-03-06 09:00+00', 'off', 'off');
select is(
  (select d.key from public.time_entries e join public.departments d on d.id = e.department_id
   where e.id = pg_temp.e(12)),
  'kitchen',
  'with no shift, the person''s only department'
);

-- Two shifts in reach on Saturday 7 March: at 08:50 the bar's morning began
-- at 08:00 and the floor's extra starts at 09:00, so the floor's, the nearer
-- start. At 13:55 the nearest start is 14:00, a shift with no department, so
-- the evening's at 15:00 in the kitchen: the person is in two departments, so
-- without it there would be none.
select results_eq(
  $$
    select d.key
    from unnest(array['2026-03-07 06:50+00', '2026-03-07 11:55+00']::timestamptz[])
      with ordinality as t (at_time, n)
    left join public.departments d
      on d.id = private.hours_department(pg_temp.b(1), pg_temp.p(3), t.at_time)
    order by t.n
  $$,
  $$ values ('floor'), ('kitchen') $$,
  'the nearest start first, among the shifts that have a department'
);

-- With the schedule off, no shift counts: half an hour before the evening of
-- Thursday 5 March, which a writer put in the bar, for someone in no
-- department.
select is(
  private.hours_department(pg_temp.b(1), pg_temp.p(4), '2026-03-05 13:30+00'),
  pg_temp.d(3),
  'with the schedule on, that shift''s'
);
update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'scheduling';
insert into public.time_entries (id, business_id, user_id, clock_in, clock_out, in_proof, out_proof)
values (pg_temp.e(13), pg_temp.b(1), pg_temp.p(4), '2026-03-05 13:30+00', '2026-03-05 20:00+00', 'off', 'off');
select is(
  (select e.department_id from public.time_entries e where e.id = pg_temp.e(13)),
  null,
  'with the schedule off, no shift counts'
);
update public.business_modules set enabled = true
where business_id = pg_temp.b(1) and module_key = 'scheduling';

------------------------------------------------------------------------------
-- Another business's department

set constraints all immediate;
select throws_ok(
  $$ update public.shift_assignments set department_id = pg_temp.d(5)
     where shift_id = pg_temp.s(2) and user_id = pg_temp.p(4) $$,
  '23503', null,
  'a placement is never for another business''s department'
);
select throws_ok(
  $$ update public.time_entries set department_id = pg_temp.d(5) where id = pg_temp.e(5) $$,
  '23503', null,
  'nor are hours'
);
set constraints all deferred;

------------------------------------------------------------------------------
-- The helpers

select is(
  (
    select array_agg(f || ' ' || r order by f, r)
    from unnest(array[
      'private.staffing_department(uuid, jsonb, text, text)',
      'private.placement_department(uuid, uuid, text)',
      'private.set_placement_department()',
      'private.follow_shift_pattern()',
      'private.follow_staffing_departments()',
      'private.hours_department(uuid, uuid, timestamptz)',
      'private.set_hours_department()'
    ]) as f
    cross join unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_function_privilege(r, f, 'execute')
  ),
  null,
  'the helpers are nobody''s to call'
);

------------------------------------------------------------------------------
-- The templates

create function pg_temp.positions(template text) returns table (key text, department text)
language sql as $$
  select p.value ->> 'key', p.value ->> 'department'
  from public.templates t
  cross join jsonb_array_elements(t.definition #> '{modules,scheduling,settings,positions}') as p (value)
  where t.key = template
  order by 1
$$;

select results_eq(
  $$ select * from pg_temp.positions('restaurant') $$,
  $$ values ('bartender', 'bar'), ('cook', 'kitchen'), ('host', 'floor'), ('waiter', 'floor') $$,
  'the restaurant''s positions name their departments'
);
select results_eq(
  $$ select * from pg_temp.positions('cafe-bar') $$,
  $$ values ('barista', 'coffee'), ('bartender', 'bar'), ('cook', 'kitchen'), ('waiter', null) $$,
  'the café''s, its waiters in none'
);
select results_eq(
  $$ select * from pg_temp.positions('retail') $$,
  $$ values ('cashier', 'checkout'), ('lead', null), ('sales', 'floor'), ('stock', 'stock') $$,
  'the shop''s, its shift lead in none'
);
select is(
  (
    select count(*)::integer
    from public.templates t
    cross join jsonb_array_elements(
      coalesce(t.definition #> '{modules,scheduling,settings,positions}', '[]'::jsonb)
      || coalesce(t.definition #> '{modules,scheduling,settings,shifts}', '[]'::jsonb)
    ) as p (value)
    where p.value ? 'department'
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(t.definition -> 'departments', '[]'::jsonb)) as d (value)
        where d.value ->> 'key' = p.value ->> 'department'
      )
  ),
  0,
  'each department a template''s positions or shifts name is one it has'
);

select * from finish();
rollback;
