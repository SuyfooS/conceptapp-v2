-- Analytics A2 (20261208000500_insights_coverage.sql): the schedule's read.
-- What it answers for a fixed week of business A: the shifts of a published
-- week only (not those of a week never published, of the week before, or of
-- business B), found from a window's day six days into their week, the
-- places filled counted at most what a shift needs, the shifts left short;
-- people away by day, a removed record and someone who has left left out,
-- and none with the clock off; swaps by the day of their shift's brief (its
-- shift deleted or not), a cancelled one left out, one still undecided when
-- its shift began counted apart from those waiting. And to whom: the owner,
-- a manager by default, a worker given the key and schedule.edit, the
-- ConceptApp team viewing as a manager; never a worker, a worker given
-- either key alone, a manager or a view as one once the owner takes
-- schedule.edit from managers, the accountant, another business's owner, a
-- view as a worker, anon, the server's own role, or anyone with the schedule
-- off. Fixed ids (ab2…) and numbers of its own (97250115xxxx), so nothing
-- here meets the seed or another test.
begin;
select plan(22);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ab200000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ab200000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.w(n integer) returns uuid language sql as $$
  select ('ab200000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.s(n integer) returns uuid language sql as $$
  select ('ab200000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a manager, 3 a worker, 4 a worker given insights.view
-- alone, 5 its accountant, 6 a worker given insights.view and schedule.edit,
-- 8 a worker, 11 a worker given schedule.edit alone, 12 a worker who left on
-- 10 February. 7 owns B. 9 is on the ConceptApp team, viewing A as a
-- manager; 10 too, viewing A as a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250115' || lpad(n::text, 4, '0')
from generate_series(1, 12) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'cov-a', 'Coverage A'),
  (pg_temp.b(2), 'cov-b', 'Coverage B');

insert into public.business_modules (business_id, module_key, enabled, settings)
select b, m::public.module_key, true, '{}'
from unnest(array[pg_temp.b(1), pg_temp.b(2)]) as b
cross join unnest(array['insights', 'scheduling', 'time_clock']) as m;

insert into public.memberships (business_id, user_id, role, perms, active, left_at)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(2), 'manager', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{insights.view}', true, null),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(6), 'worker', '{insights.view,schedule.edit}', true, null),
  (pg_temp.b(1), pg_temp.p(8), 'worker', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(11), 'worker', '{schedule.edit}', true, null),
  (pg_temp.b(1), pg_temp.p(12), 'worker', '{}', false, '2027-02-10 00:00+00'),
  (pg_temp.b(2), pg_temp.p(7), 'owner', '{}', true, null);

insert into public.platform_staff (user_id, role)
values (pg_temp.p(9), 'onboarder'), (pg_temp.p(10), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(9), pg_temp.b(1), 'manager'), (pg_temp.p(10), pg_temp.b(1), 'worker');

-- Weeks: 1 A's of 7 February 2027, published; 2 A's next, never published;
-- 3 A's before, published; 4 B's of 7 February, published.
insert into public.schedule_weeks (id, business_id, starts_on, availability_due_at, schedule_published_at)
values
  (pg_temp.w(1), pg_temp.b(1), '2027-02-07', '2027-02-04 16:00+00', '2027-02-05 10:00+00'),
  (pg_temp.w(2), pg_temp.b(1), '2027-02-14', '2027-02-11 16:00+00', null),
  (pg_temp.w(3), pg_temp.b(1), '2027-01-31', '2027-01-28 16:00+00', '2027-01-29 10:00+00'),
  (pg_temp.w(4), pg_temp.b(2), '2027-02-07', '2027-02-04 16:00+00', '2027-02-05 10:00+00');

-- Shifts, with who is on them:
--   1  Sun 7   morning, needs 2: 3 and 8          filled 2
--   2  Sun 7   evening, needs 2: 6                filled 1, short
--   3  Mon 8   needs 1: 3 and 8                   filled 1 (one more than it needs)
--   4  Tue 9   needs 3: nobody                    filled 0, short
--   5  Sun 14  (week 2, never published), needs 2
--   6  Sat 6   (week 3, before the window), needs 1
--   7  Sun 7   B's, needs 5
--   8  Sat 13  needs 1: 6                         filled 1
insert into public.schedule_shifts (id, business_id, week_id, day, pattern_key, name, starts_at, ends_at, needed)
values
  (pg_temp.s(1), pg_temp.b(1), pg_temp.w(1), '2027-02-07', 'morning', 'Morning', '08:00', '16:00', 2),
  (pg_temp.s(2), pg_temp.b(1), pg_temp.w(1), '2027-02-07', 'evening', 'Evening', '16:00', '23:00', 2),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.w(1), '2027-02-08', 'morning', 'Morning', '08:00', '16:00', 1),
  (pg_temp.s(4), pg_temp.b(1), pg_temp.w(1), '2027-02-09', 'morning', 'Morning', '08:00', '16:00', 3),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.w(2), '2027-02-14', 'morning', 'Morning', '08:00', '16:00', 2),
  (pg_temp.s(6), pg_temp.b(1), pg_temp.w(3), '2027-02-06', 'morning', 'Morning', '08:00', '16:00', 1),
  (pg_temp.s(7), pg_temp.b(2), pg_temp.w(4), '2027-02-07', 'morning', 'Morning', '08:00', '16:00', 5),
  (pg_temp.s(8), pg_temp.b(1), pg_temp.w(1), '2027-02-13', 'morning', 'Morning', '08:00', '16:00', 1);

insert into public.shift_assignments (shift_id, business_id, user_id)
values
  (pg_temp.s(1), pg_temp.b(1), pg_temp.p(3)),
  (pg_temp.s(1), pg_temp.b(1), pg_temp.p(8)),
  (pg_temp.s(2), pg_temp.b(1), pg_temp.p(6)),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.p(3)),
  (pg_temp.s(3), pg_temp.b(1), pg_temp.p(8)),
  (pg_temp.s(5), pg_temp.b(1), pg_temp.p(3)),
  (pg_temp.s(6), pg_temp.b(1), pg_temp.p(8)),
  (pg_temp.s(7), pg_temp.b(2), pg_temp.p(7)),
  (pg_temp.s(8), pg_temp.b(1), pg_temp.p(6));

-- Away: 3 on vacation Sat 6 to Mon 8; 8 sick on Mon 8; 6 on reserve duty Tue
-- 9, removed; 12 on vacation Tue 9, and has since left, so as
-- public.team_away nobody sees it; B's owner on Sun 7.
insert into public.absences (business_id, user_id, kind, from_day, to_day, removed_at)
values
  (pg_temp.b(1), pg_temp.p(3), 'vacation', '2027-02-06', '2027-02-08', null),
  (pg_temp.b(1), pg_temp.p(8), 'sick', '2027-02-08', '2027-02-08', null),
  (pg_temp.b(1), pg_temp.p(6), 'reserve', '2027-02-09', '2027-02-09', '2027-02-08 12:00+00'),
  (pg_temp.b(1), pg_temp.p(12), 'vacation', '2027-02-09', '2027-02-09', null),
  (pg_temp.b(2), pg_temp.p(7), 'other', '2027-02-07', '2027-02-07', null);

-- Swaps, each with its shift's brief:
--   shift 1  3 asked, 6 took it, approved
--   shift 1  8 asked, 2 took it, declined
--   shift 2  6 asked, still open
--   shift 3  8 asked, 2 took it, waiting for a decision
--   shift 4  nobody is on it; a request withdrawn is left out all the same
--   shift 7  B's owner asked, open
--   a Wed 10 shift since deleted: 8 asked, 2 took it, declined; counted by
--            its brief's day
insert into public.shift_swaps (
  business_id, shift_id, requested_by, status, taken_by, taken_at, decided_at,
  cancelled_because, shift, created_at
)
values
  (pg_temp.b(1), pg_temp.s(1), pg_temp.p(3), 'approved', pg_temp.p(6), '2027-02-05 12:00+00',
    '2027-02-05 13:00+00', null, private.shift_brief(pg_temp.s(1)), '2027-02-05 11:00+00'),
  (pg_temp.b(1), pg_temp.s(1), pg_temp.p(8), 'declined', pg_temp.p(2), '2027-02-05 12:00+00',
    '2027-02-05 13:00+00', null, private.shift_brief(pg_temp.s(1)), '2027-02-05 11:00+00'),
  (pg_temp.b(1), pg_temp.s(2), pg_temp.p(6), 'open', null, null,
    null, null, private.shift_brief(pg_temp.s(2)), '2027-02-05 11:00+00'),
  (pg_temp.b(1), pg_temp.s(3), pg_temp.p(8), 'taken', pg_temp.p(2), '2027-02-06 12:00+00',
    null, null, private.shift_brief(pg_temp.s(3)), '2027-02-06 11:00+00'),
  (pg_temp.b(1), pg_temp.s(4), pg_temp.p(3), 'cancelled', null, null,
    null, 'withdrawn', private.shift_brief(pg_temp.s(4)), '2027-02-06 11:00+00'),
  (pg_temp.b(2), pg_temp.s(7), pg_temp.p(7), 'open', null, null,
    null, null, private.shift_brief(pg_temp.s(7)), '2027-02-05 11:00+00'),
  (pg_temp.b(1), null, pg_temp.p(8), 'declined', pg_temp.p(2), '2027-02-06 12:00+00',
    '2027-02-06 13:00+00', null,
    jsonb_build_object('day', '2027-02-10', 'name', 'Morning', 'start', '08:00', 'end', '16:00'),
    '2027-02-06 11:00+00');

------------------------------------------------------------------------------
-- What the owner reads

select pg_temp.sign_in(pg_temp.p(1));

-- Read on 1 February, before any of these shifts began.
select results_eq(
  $$select day, shifts, needed, filled, short, away, swaps_asked, swaps_approved,
      swaps_waiting, swaps_lapsed
    from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13', '2027-02-01 00:00+00')$$,
  $$values
    ('2027-02-07'::date, 2, 4, 3, 1, 1, 3, 1, 1, 0),
    ('2027-02-08'::date, 1, 1, 1, 0, 2, 1, 0, 1, 0),
    ('2027-02-09'::date, 1, 3, 0, 1, 0, 0, 0, 0, 0),
    ('2027-02-10'::date, 0, 0, 0, 0, 0, 1, 0, 0, 0),
    ('2027-02-11'::date, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ('2027-02-12'::date, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ('2027-02-13'::date, 1, 1, 1, 0, 0, 0, 0, 0, 0)$$,
  'every day of the week: published shifts only, a place counted once up to what a shift needs, away and swaps by day; the cancelled swap, the removed absence, the one of someone who left, the week never published, the week before and B left out'
);

-- On Sunday at 17:00 (15:00 UTC), Sunday's evening shift has begun and
-- Monday's hasn't.
select results_eq(
  $$select day, swaps_waiting, swaps_lapsed
    from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-08', '2027-02-07 15:00+00')$$,
  $$values ('2027-02-07'::date, 0, 1), ('2027-02-08'::date, 1, 0)$$,
  'a request whose shift began undecided no longer waits: nobody can decide it now'
);

select results_eq(
  $$select day, needed from public.insights_coverage(pg_temp.b(1), '2027-02-09', '2027-02-10')$$,
  $$values ('2027-02-09'::date, 3), ('2027-02-10'::date, 0)$$,
  'a window that starts mid-week still finds that week''s shifts'
);

select results_eq(
  $$select day, needed from public.insights_coverage(pg_temp.b(1), '2027-02-13', '2027-02-14')$$,
  $$values ('2027-02-13'::date, 1), ('2027-02-14'::date, 0)$$,
  'even on its last day, and the next week, never published, has none'
);

select lives_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-01-01', '2027-04-03')$$,
  '93 days is the longest window'
);

select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-01-01', '2027-04-04')$$,
  '22023', null, 'and 94 days is refused'
);

select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-13', '2027-02-07')$$,
  '22023', null, 'so is a window that runs backwards'
);

select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(2), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the owner of A reads nothing of B'
);

reset role;

------------------------------------------------------------------------------
-- Who else reads

select pg_temp.sign_in(pg_temp.p(7));
select results_eq(
  $$select sum(needed)::integer, sum(filled)::integer, sum(away)::integer, sum(swaps_asked)::integer
    from public.insights_coverage(pg_temp.b(2), '2027-02-07', '2027-02-13')$$,
  $$values (5, 1, 1, 1)$$,
  'B''s owner reads B''s own, and none of A''s'
);
reset role;

select pg_temp.sign_in(pg_temp.p(2));
select is(
  (select sum(needed)::integer from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  9,
  'a manager reads the schedule by default'
);
reset role;

select pg_temp.sign_in(pg_temp.p(6));
select is(
  (select sum(filled)::integer from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  5,
  'so does a worker given the key and the schedule''s own'
);
reset role;

select pg_temp.sign_in(pg_temp.p(11));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'but not a worker given the schedule''s key alone, without analytics'
);
reset role;

select pg_temp.sign_in(pg_temp.p(9));
select is(
  (select count(*)::integer from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')),
  7,
  'and the team, viewing as a manager'
);
reset role;

select pg_temp.sign_in(pg_temp.p(10));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'but not viewing as a worker'
);
reset role;

-- The owner takes building the schedule from managers, as the roles screen
-- does; analytics stays theirs.
insert into public.role_permissions (business_id, role, perm, allowed)
values (pg_temp.b(1), 'manager', 'schedule.edit', false);
select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'once managers no longer build the schedule, a manager reads none of it'
);
reset role;
select pg_temp.sign_in(pg_temp.p(9));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor does the team, viewing as one'
);
reset role;

select pg_temp.sign_in(pg_temp.p(3));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'a worker reads nothing'
);
reset role;

select pg_temp.sign_in(pg_temp.p(4));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor a worker given the key alone, without the one that shows every shift'
);
reset role;

select pg_temp.sign_in(pg_temp.p(5));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor the accountant'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'time_clock';
select pg_temp.sign_in(pg_temp.p(1));
select results_eq(
  $$select sum(needed)::integer, sum(away)::integer
    from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  $$values (9, 0)$$,
  'the clock off: the shifts stay, nobody is counted away'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'scheduling';
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  $$select * from public.insights_coverage(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the schedule off: not even the owner reads it'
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
    where n.nspname = 'public' and p.proname = 'insights_coverage'
  )
  and has_function_privilege('authenticated',
    'public.insights_coverage(uuid, date, date, timestamptz)', 'execute')
  and not has_function_privilege('anon',
    'public.insights_coverage(uuid, date, date, timestamptz)', 'execute')
  and not has_function_privilege('service_role',
    'public.insights_coverage(uuid, date, date, timestamptz)', 'execute'),
  'it runs as its owner, stable, with an empty search path; signed-in callers may call it, anon and the server''s own role may not'
);

select * from finish();
rollback;
