-- The events calendar (20261226000200_calendar.sql): who sees each event and
-- who changes it, never across businesses; the days one that repeats falls
-- on; removing and bringing back; what the log keeps; and the reminders,
-- once each, to those who see the event. Ids ca100000-… and numbers
-- 97250171xxxx of its own.
begin;
select plan(77);
set local timezone = 'UTC';

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ca100000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ca100000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- In A: 1 its owner, 2 a manager, 3 and 4 workers, 5 its accountant, 6 left.
-- 7 owns B, 8 works there. 9 owns C, a demo. 10 is on the ConceptApp team.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250171' || lpad(n::text, 4, '0')
from generate_series(1, 10) as n;
insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'calendar-a', 'Calendar A'),
  (pg_temp.b(2), 'calendar-b', 'Calendar B'),
  (pg_temp.b(3), 'calendar-c', 'Calendar C');
insert into public.business_modules (business_id, module_key, enabled)
select b.id, k.key::public.module_key, true
from public.businesses b
cross join (values ('calendar'), ('notifications')) as k (key)
where b.slug like 'calendar-%';
insert into private.demo_businesses (business_id, definition)
values (pg_temp.b(3), '{"slug": "calendar-c"}');
insert into public.memberships (business_id, user_id, role, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', true),
  (pg_temp.b(1), pg_temp.p(2), 'manager', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', true),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', true),
  (pg_temp.b(1), pg_temp.p(6), 'worker', false),
  (pg_temp.b(2), pg_temp.p(7), 'owner', true),
  (pg_temp.b(2), pg_temp.p(8), 'worker', true),
  (pg_temp.b(3), pg_temp.p(9), 'owner', true);
insert into public.platform_staff (user_id, role) values (pg_temp.p(10), 'platform_admin');
insert into public.view_sessions (staff_id, business_id, role, expires_at)
values (pg_temp.p(10), pg_temp.b(1), 'owner', now() + interval '1 hour');

create temp table made (name text primary key, id uuid);
grant all on made to public;

-- An event on 2 March 2027, by the caller.
create function pg_temp.add(
  name text, audience text, people uuid[] default '{}', at time default '10:00',
  remind integer[] default '{}', business uuid default pg_temp.b(1)
) returns uuid language sql as $$
  insert into made
  select name, public.save_calendar_event(
    business, null, name, '2027-03-02', '2027-03-02', at, null, audience,
    people => people, remind_before => remind
  )
  returning id
$$;
create function pg_temp.id_of(which text) returns uuid language sql as $$
  select m.id from made m where m.name = which
$$;
-- The caller's calendar in March 2027, by title.
create function pg_temp.sees(business uuid default pg_temp.b(1)) returns text[] language sql as $$
  select coalesce(array_agg(r.title order by r.title), '{}')
  from public.calendar_range(business, '2027-03-01', '2027-03-31') r
$$;

------------------------------------------------------------------------------
-- The door

select ok(
  not has_table_privilege('anon', 'public.calendar_events', 'select')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'insert')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'update')
  and not has_table_privilege('authenticated', 'public.calendar_events', 'delete'),
  'the table is read under the policy and written through the functions alone'
);
select ok(
  not has_function_privilege('anon', 'public.calendar_range(uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'public.remove_calendar_event(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.restore_calendar_event(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.run_calendar_reminders(timestamptz, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.settle_calendar_event(uuid, uuid[], boolean)', 'execute'),
  'nobody signed out reaches it, and the minute job is the database''s'
);

------------------------------------------------------------------------------
-- Who adds, who sees

select pg_temp.sign_in(pg_temp.p(1));
select lives_ok($$select pg_temp.add('team', 'team')$$, 'the owner adds one for the team');
select lives_ok($$select pg_temp.add('managers', 'managers')$$, 'and one for the managers');
select lives_ok(
  $$select pg_temp.add('people', 'people', array[pg_temp.p(3), pg_temp.p(6), pg_temp.p(8)])$$,
  'and one for a worker'
);
select lives_ok($$select pg_temp.add('owner''s own', 'me')$$, 'and one of their own');
select is(
  (select people from public.calendar_events where id = pg_temp.id_of('people')),
  array[pg_temp.p(3)],
  'someone who left, or is in another business, is never named'
);
select throws_ok(
  $$select pg_temp.add('nobody', 'people', array[pg_temp.p(6)])$$,
  '22023', null, 'and naming only them is refused'
);
select is(
  pg_temp.sees(), '{managers,"owner''s own",people,team}'::text[], 'the owner sees them all'
);

select pg_temp.sign_in(pg_temp.p(2));
select is(pg_temp.sees(), '{managers,people,team}'::text[], 'a manager all but the owner''s own');
select lives_ok($$select pg_temp.add('manager''s own', 'me')$$, 'and keeps one too');

select pg_temp.sign_in(pg_temp.p(3));
select is(pg_temp.sees(), '{people,team}'::text[], 'a worker the team''s and the one naming them');
select lives_ok($$select pg_temp.add('worker''s own', 'me')$$, 'a worker keeps their own');
select throws_ok($$select pg_temp.add('no', 'team')$$, '42501', null, 'but adds none for the team');
select throws_ok(
  $$select pg_temp.add('no', 'people', array[pg_temp.p(3)])$$, '42501', null, 'nor for people'
);
select throws_ok(
  format('select public.remove_calendar_event(%L)', pg_temp.id_of('team')),
  '42501', null, 'nor removes one of the team''s'
);

select pg_temp.sign_in(pg_temp.p(4));
select is(pg_temp.sees(), '{team}'::text[], 'another worker the team''s alone');

select pg_temp.sign_in(pg_temp.p(5));
select is(pg_temp.sees(), '{}'::text[], 'an accountant nothing');
select throws_ok($$select pg_temp.add('no', 'me')$$, '42501', null, 'and adds nothing');

select pg_temp.sign_in(pg_temp.p(7));
select is(pg_temp.sees(), '{}'::text[], 'another business''s owner nothing');
select throws_ok($$select pg_temp.add('no', 'me')$$, '42501', null, 'and adds nothing here');
select throws_ok(
  format('select public.save_calendar_event(%L, %L, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''team'')',
    pg_temp.b(2), pg_temp.id_of('team')),
  'P0002', null, 'nor saves this one''s event as their own business''s'
);

select pg_temp.sign_in(pg_temp.p(10));
select is(
  pg_temp.sees(), '{managers,people,team}'::text[],
  'a view as the owner sees the business''s, and nobody''s own'
);
select throws_ok($$select pg_temp.add('no', 'team')$$, '42501', null, 'and writes nothing');
select throws_ok(
  format('select public.remove_calendar_event(%L)', pg_temp.id_of('team')),
  '42501', null, 'nor removes'
);
reset role;

------------------------------------------------------------------------------
-- Changing one

select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  format('select public.save_calendar_event(%L, %L, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''team'')',
    pg_temp.b(1), pg_temp.id_of('worker''s own')),
  'P0002', null, 'the owner doesn''t reach a worker''s own'
);
select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  format('select public.save_calendar_event(%L, %L, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''me'')',
    pg_temp.b(1), pg_temp.id_of('team')),
  '22023', null, 'a manager can''t take the owner''s event to themselves'
);
select throws_ok(
  format('select public.save_calendar_event(%L, %L, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''team'', seen => ''2020-01-01'')',
    pg_temp.b(1), pg_temp.id_of('team')),
  '55000', null, 'an old screen never writes over a newer change'
);
select lives_ok(
  format('select public.save_calendar_event(%L, %L, ''team'', ''2027-03-02'', ''2027-03-02'', ''11:00'', ''12:00'', ''team'', seen => %L)',
    pg_temp.b(1), pg_temp.id_of('team'),
    (select updated_at from public.calendar_events where id = pg_temp.id_of('team'))),
  'a manager changes the team''s from what is there now'
);
select is(
  (select starts_at from public.calendar_events where id = pg_temp.id_of('team')),
  '11:00'::time, 'and it is changed'
);

-- What can't be saved.
select throws_ok(
  format('select public.save_calendar_event(%L, null, %L, ''2027-03-02'', ''2027-03-02'', null, null, ''team'')', pg_temp.b(1), '  '),
  '23514', null, 'no name'
);
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-01'', null, null, ''team'')', pg_temp.b(1)),
  '23514', null, 'ending before it starts'
);
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-03'', ''10:00'', null, ''team'')', pg_temp.b(1)),
  '23514', null, 'a time over several days'
);
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-09'', null, null, ''team'', repeats => ''weekly'')', pg_temp.b(1)),
  '23514', null, 'every week over more than a week'
);
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''team'', remind_before => array[30])', pg_temp.b(1)),
  '23514', null, 'half an hour before a whole day'
);
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-02'', ''10:00'', null, ''team'', remind_before => array[7])', pg_temp.b(1)),
  '23514', null, 'a reminder the app doesn''t offer'
);

------------------------------------------------------------------------------
-- The days one that repeats falls on
reset role;
select results_eq(
  $$select * from private.calendar_days('2026-01-31', 'monthly', null, '2026-02-01', '2026-05-31')$$,
  array['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']::date[],
  'monthly from the 31st, a shorter month''s last day'
);
select results_eq(
  $$select * from private.calendar_days('2024-02-29', 'yearly', null, '2025-01-01', '2028-12-31')$$,
  array['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']::date[],
  'yearly from 29 February'
);
select results_eq(
  $$select * from private.calendar_days('2026-12-15', 'weekly', '2027-01-05', '2026-01-01', '2027-12-31')$$,
  array['2026-12-15', '2026-12-22', '2026-12-29', '2027-01-05']::date[],
  'weekly, never before it starts nor after it ends'
);
select is_empty(
  $$select * from private.calendar_days('2026-12-15', 'yearly', null, '2026-01-01', '2026-12-14')$$,
  'nothing before the first'
);
select pg_temp.sign_in(pg_temp.p(1));
insert into made
select 'fair', public.save_calendar_event(
  pg_temp.b(1), null, 'fair', '2027-04-29', '2027-05-02', null, null, 'team'
);
select is(
  (select r.on_day || ' ' || r.last_day
   from public.calendar_range(pg_temp.b(1), '2027-05-01', '2027-05-31') r where r.title = 'fair'),
  '2027-04-29 2027-05-02', 'one of several days shows in the month it ends in'
);
select throws_ok(
  format('select * from public.calendar_range(%L, ''2027-01-01'', ''2027-12-31'')', pg_temp.b(1)),
  '22023', null, 'at most 62 days at once'
);

------------------------------------------------------------------------------
-- Removing, and bringing back

select lives_ok(
  format('select public.remove_calendar_event(%L)', pg_temp.id_of('managers')), 'the owner removes one'
);
select ok(not 'managers' = any (pg_temp.sees()), 'and it is gone');
select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  format('select public.restore_calendar_event(%L)', pg_temp.id_of('managers')),
  '42501', null, 'only whoever removed it brings it back'
);
select pg_temp.sign_in(pg_temp.p(1));
select lives_ok(
  format('select public.restore_calendar_event(%L)', pg_temp.id_of('managers')), 'which they do'
);
select ok('managers' = any (pg_temp.sees()), 'and it is back');
select public.remove_calendar_event(pg_temp.id_of('managers'));
reset role;
update public.calendar_events set removed_at = now() - interval '11 minutes'
where id = pg_temp.id_of('managers');
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  format('select public.restore_calendar_event(%L)', pg_temp.id_of('managers')),
  '55000', null, 'within 10 minutes'
);
reset role;
update public.calendar_events set removed_at = now() - interval '2 days'
where id = pg_temp.id_of('managers');

------------------------------------------------------------------------------
-- The log

select is(
  (select array_agg(distinct l.details ->> 'title' order by l.details ->> 'title')
   from public.audit_log l where l.business_id = pg_temp.b(1) and l.action like 'calendar.%'),
  '{fair,managers,people,team}'::text[],
  'the log keeps the business''s events, and never one a person keeps to themselves'
);
select is(private.log_perm('calendar.add'), 'calendar.edit', 'read by whoever edits the calendar');

------------------------------------------------------------------------------
-- Reminders: 2 March 2027 at 10:00 in Israel is 08:00 UTC

select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.add('r team', 'team', remind => array[60, 1440]);
select pg_temp.add('r managers', 'managers', remind => array[0]);
select pg_temp.add('r people', 'people', array[pg_temp.p(4)], remind => array[0]);
select pg_temp.add('r own', 'me', remind => array[0]);
select pg_temp.add('r day', 'people', array[pg_temp.p(3)], at => null, remind => array[0]);
select pg_temp.sign_in(pg_temp.p(9));
select pg_temp.add('r demo', 'team', remind => array[0], business => pg_temp.b(3));
reset role;
select private.run_calendar_reminders('2027-01-01 00:00+00', pg_temp.b(1));
select is(
  (select count(*)::integer from public.calendar_events where id = pg_temp.id_of('managers')),
  0, 'a day later the minute job deletes what was removed'
);

-- Who has a line about it, by their number.
create function pg_temp.told(which text) returns integer[] language sql as $$
  select coalesce(array_agg(right(n.user_id::text, 2)::integer order by n.user_id), '{}')
  from public.notifications n
  where n.kind = 'calendar.reminder' and n.params ->> 'title' = which
$$;

select is(private.run_calendar_reminders('2027-03-01 07:59+00', pg_temp.b(1)), 0, 'nothing before its time');
select is(private.run_calendar_reminders('2027-03-01 08:00+00', pg_temp.b(1)), 4, 'a day before, the team hears');
select is(pg_temp.told('r team'), '{1,2,3,4}'::integer[], 'its maker too, never the accountant or who left');
select is(private.run_calendar_reminders('2027-03-01 08:01+00', pg_temp.b(1)), 0, 'once');
select is(private.run_calendar_reminders('2027-03-02 07:00+00', pg_temp.b(1)), 5,
  'an hour before again, and 09:00 for the one of a whole day');
select is(pg_temp.told('r day'), '{3}'::integer[], 'to the one it names');
select is(private.run_calendar_reminders('2027-03-02 08:59+00', pg_temp.b(1)), 4, 'missed runs tell up to an hour late');
select is(
  pg_temp.told('r managers') || pg_temp.told('r people') || pg_temp.told('r own'),
  '{1,2,4,1}'::integer[], 'the managers, the one named, and its maker alone'
);
select is(
  (select n.params from public.notifications n
   where n.user_id = pg_temp.p(4) and n.params ->> 'title' = 'r people'),
  jsonb_build_object('event', pg_temp.id_of('r people'), 'title', 'r people', 'on', '2027-03-02', 'at', '10:00'),
  'a line says what and when'
);
select private.run_calendar_reminders('2027-03-02 08:00+00');
select is(pg_temp.told('r demo'), '{}'::integer[], 'a demo business gets none');

select pg_temp.sign_in(pg_temp.p(1));
select public.remove_calendar_event(pg_temp.id_of('r team'));
reset role;
select ok(
  (select bool_and(n.resolved_at is not null) from public.notifications n
   where n.params ->> 'title' = 'r team' and n.kind = 'calendar.reminder')
  and (select bool_and(n.resolved_at is null) from public.notifications n
   where n.params ->> 'title' = 'r managers'),
  'removing one settles its lines, and no other''s'
);

select pg_temp.sign_in(pg_temp.p(1));
select public.restore_calendar_event(pg_temp.id_of('r team'));
reset role;
select ok(
  (select bool_and(n.resolved_at is null and n.read_at is null) from public.notifications n
   where n.params ->> 'title' = 'r team'),
  'bringing it back brings its lines back, unread'
);

-- A change keeps the lines of whoever it is still for, and tells again when
-- it moves. The save as the owner, of an event of 2 March at 10:00.
create function pg_temp.change(
  which text, to_title text, to_audience text, to_people uuid[] default '{}', at time default '10:00'
) returns uuid language sql as $$
  select public.save_calendar_event(
    pg_temp.b(1), pg_temp.id_of(which), to_title, '2027-03-02', '2027-03-02', at, null,
    to_audience, people => to_people, remind_before => array[60]
  )
$$;
create function pg_temp.open_lines(which text) returns integer[] language sql as $$
  select coalesce(array_agg(right(n.user_id::text, 2)::integer order by n.user_id), '{}')
  from public.notifications n
  where n.kind = 'calendar.reminder' and n.resolved_at is null
    and n.params ->> 'event' = pg_temp.id_of(which)::text
$$;
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.add('c', 'team', remind => array[60]);
reset role;
select private.run_calendar_reminders('2027-03-02 07:00+00', pg_temp.b(1));
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.change('c', 'c renamed', 'team');
reset role;
select is(pg_temp.open_lines('c'), '{1,2,3,4}'::integer[], 'a new name settles nobody''s line');
select is(pg_temp.told('c renamed'), '{1,2,3,4}'::integer[], 'and is put in it');
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.change('c', 'c renamed', 'managers');
reset role;
select is(pg_temp.open_lines('c'), '{1,2}'::integer[], 'for the managers alone, the rest''s are settled');
update public.memberships set role = 'worker'
where business_id = pg_temp.b(1) and user_id = pg_temp.p(2);
select pg_temp.sign_in(pg_temp.p(2));
select is(
  (select count(*)::integer from public.notifications
   where params ->> 'title' = 'c renamed'),
  0, 'and a manager no longer one doesn''t read theirs'
);
reset role;
update public.memberships set role = 'manager'
where business_id = pg_temp.b(1) and user_id = pg_temp.p(2);
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.change('c', 'c renamed', 'managers', at => '10:30');
reset role;
select is(pg_temp.open_lines('c'), '{}'::integer[], 'moved, every line is settled');
select is(
  private.run_calendar_reminders('2027-03-02 07:30+00', pg_temp.b(1)), 2, 'and they are told again'
);

-- The clocks go forward on 26 March 2027 at 02:00: 03:00 is 00:00 UTC.
select pg_temp.sign_in(pg_temp.p(1));
insert into made
select 'spring', public.save_calendar_event(
  pg_temp.b(1), null, 'spring', '2027-03-26', '2027-03-26', '03:00', null, 'me',
  remind_before => array[30, 1440]
);
reset role;
select is(private.run_calendar_reminders('2027-03-25 01:00+00', pg_temp.b(1)), 1,
  'a day before 03:00 is 03:00, across the clock change');
select is(private.run_calendar_reminders('2027-03-25 23:29+00', pg_temp.b(1)), 0,
  'half an hour before is not an hour early');
select is(private.run_calendar_reminders('2027-03-25 23:30+00', pg_temp.b(1)), 1,
  'nor after it began');

-- One person's own never fill the business's calendar.
insert into public.calendar_events (business_id, title, starts_on, ends_on, audience, created_by)
select pg_temp.b(1), 'fill', '2026-01-01', '2026-01-01', 'me', pg_temp.p(3)
from generate_series(1, 499);
select pg_temp.sign_in(pg_temp.p(3));
select throws_ok($$select pg_temp.add('no', 'me')$$, '54000', null, 'a person keeps 500 of their own');
select pg_temp.sign_in(pg_temp.p(1));
select lives_ok($$select pg_temp.add('room', 'team')$$, 'and the business still has room');
select throws_ok(
  format('select public.save_calendar_event(%L, null, ''x'', ''2027-03-02'', ''2027-03-02'', null, null, ''team'', repeats => ''weekly'', repeats_until => ''infinity'')', pg_temp.b(1)),
  '23514', null, 'and nothing repeats until forever'
);
reset role;

------------------------------------------------------------------------------
-- The view taken away, and the module off

insert into public.role_permissions (business_id, role, perm, allowed)
values (pg_temp.b(1), 'worker', 'calendar.view', false);
select pg_temp.sign_in(pg_temp.p(3));
select is(pg_temp.sees(), '{}'::text[], 'a role without the view sees none, its own included');
reset role;
update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'calendar';
select pg_temp.sign_in(pg_temp.p(1));
select is(pg_temp.sees(), '{}'::text[], 'with the module off, not even the owner');

reset role;
select * from finish();
rollback;
