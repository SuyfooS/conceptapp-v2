-- The console's card for errors and the database's jobs
-- (20261128001100_console_health.sql; closing the pilot, PR 14).
-- public.admin_health answers platform admins alone: anon may not call it,
-- and someone signed in who is not a platform admin (an onboarder too) is
-- refused. Its answer is counts and times only: the error log by place in 24
-- hours and 7 days, each share (the server's, the browser's) counted and
-- listed apart, the server's 20 newest places first and then the browser's
-- 5, however new the browser's, and each share's overflow rows apart; each
-- pg_cron job's last success and failure in 7 days; what
-- pg_net keeps of the answers, the 401s apart, with the last good answer;
-- and whether Vault holds app_url and cron_secret, never their values. Never
-- a message. private.check_site_call, the owner's one call to the site, is
-- no one else's. The fixtures sit around a moment ten years ahead
-- (pg_temp.t()), so nothing the jobs or the browser tests wrote at real time
-- is counted. Fixed ids (c4ea1700…) and numbers (050-077-xxxx) of its own.
-- pg_net's answers and Vault's values are written as the database's owner
-- when this database lets it; where it doesn't, those checks are skipped and
-- say so. The empty window's calls must answer wherever the function's
-- owner may read pg_net's answers, and are skipped only where it may not.
begin;
select plan(45);

-- 1 a platform admin, 2 an onboarder, 3 an owner of a business who is not
-- on the team.
insert into auth.users (id, aud, role, phone)
select ('c4ea1700-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250077' || lpad(n::text, 4, '0')
from generate_series(1, 3) n;

insert into public.platform_staff (user_id, role)
values
  ('c4ea1700-0000-4000-a000-000000000001', 'platform_admin'),
  ('c4ea1700-0000-4000-a000-000000000002', 'onboarder');

insert into public.businesses (id, slug, name)
values ('c4ea1700-0000-4000-b000-000000000001', 'health-test', 'Health test');
insert into public.memberships (business_id, user_id, role)
values ('c4ea1700-0000-4000-b000-000000000001', 'c4ea1700-0000-4000-a000-000000000003', 'owner');

create function pg_temp.sign_in(n integer) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', ('c4ea1700-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
    'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- The moment every window ends at.
create function pg_temp.t() returns timestamptz language sql immutable as $$
  select '2036-11-28 12:00:00+00'::timestamptz
$$;

-- The card as a platform admin reads it at `at_time`, kept for the checks.
create function pg_temp.read_as_admin(at_time timestamptz) returns jsonb
language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(1);
  answer := public.admin_health(at_time);
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
  return answer;
end;
$$;

------------------------------------------------------------------------------
-- Who may call it

select ok(
  not has_function_privilege('anon', 'public.admin_health(timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.admin_health(timestamptz)', 'execute')
  and (
    select p.proacl is not null
      and not exists (
        select 1 from aclexplode(p.proacl) as a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
    from pg_proc p
    where p.oid = 'public.admin_health(timestamptz)'::regprocedure
  ),
  'someone signed in may call the card; anon and PUBLIC may not'
);
select ok(
  (select p.prosecdef
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
   from pg_proc p
   where p.oid = 'public.admin_health(timestamptz)'::regprocedure),
  'it runs as its owner with an empty search path'
);

set local role anon;
select throws_ok(
  $$select public.admin_health()$$,
  '42501', null, 'anon may not read the card'
);
reset role;

select pg_temp.sign_in(3);
select throws_ok(
  $$select public.admin_health()$$,
  '42501', 'Platform admins only',
  'an owner of a business may not read it'
);
reset role;

select pg_temp.sign_in(2);
select throws_ok(
  $$select public.admin_health()$$,
  '42501', 'Platform admins only',
  'nor may an onboarder: the card is a platform admin''s'
);
reset role;
select set_config('request.jwt.claims', '', true);

------------------------------------------------------------------------------
-- With nothing in its windows

select set_config('health.empty', pg_temp.read_as_admin(pg_temp.t())::text, true);

select is(
  (select array_agg(k order by k) from jsonb_object_keys(current_setting('health.empty')::jsonb) k),
  array['at', 'calls', 'errors', 'jobs', 'vault'],
  'a platform admin reads the card: the moment, the errors, the jobs, the calls and Vault'
);
select is(
  (current_setting('health.empty')::jsonb ->> 'at')::timestamptz,
  pg_temp.t(),
  'read at the moment asked for'
);
select is(
  current_setting('health.empty')::jsonb -> 'errors',
  jsonb_build_object('day', 0, 'week', 0,
    'overflow', jsonb_build_object(
      'server', jsonb_build_object('day', 0, 'week', 0),
      'browser', jsonb_build_object('day', 0, 'week', 0)),
    'shares', jsonb_build_object(
      'server', jsonb_build_object('day', 0, 'week', 0, 'places', 0),
      'browser', jsonb_build_object('day', 0, 'week', 0, 'places', 0)),
    'rows', '[]'::jsonb),
  'no errors in the windows: every count 0, each share''s and its overflow''s too, and no place'
);
-- Whether the function's owner may read pg_net's answers here: then the
-- calls part must answer, every count 0, and null is a failure; it is
-- skipped only where the owner may not read them.
select set_config('health.calls_readable',
  (case when to_regclass('net._http_response') is null then false
   else (
     select has_schema_privilege(pg_catalog.pg_get_userbyid(p.proowner), 'net', 'usage')
       and has_table_privilege(pg_catalog.pg_get_userbyid(p.proowner),
         'net._http_response', 'select')
     from pg_proc p
     where p.oid = 'public.admin_health(timestamptz)'::regprocedure)
   end)::text,
  true);
select case when current_setting('health.calls_readable') = 'true' then
  is(
    current_setting('health.empty')::jsonb -> 'calls',
    jsonb_build_object(
      'since', null, 'unauthorized', 0, 'last_unauthorized_at', null,
      'failed', 0, 'last_failed_at', null, 'answered', 0, 'last_answered_at', null),
    'with no answer from pg_net it still answers: nothing since, every count 0'
  )
else skip('the function''s owner can''t read net._http_response here, so the calls are null', 1) end;
select is(
  current_setting('health.empty')::jsonb -> 'vault',
  jsonb_build_object(
    'app_url', exists (
      select 1 from vault.decrypted_secrets v
      where v.name = 'app_url' and coalesce(btrim(v.decrypted_secret), '') <> ''),
    'cron_secret', exists (
      select 1 from vault.decrypted_secrets v
      where v.name = 'cron_secret' and coalesce(btrim(v.decrypted_secret), '') <> '')),
  'Vault as two booleans: whether app_url and cron_secret are there (neither, here and in CI)'
);
select is(
  (select array_agg(j ->> 'name' order by j ->> 'name')
   from jsonb_array_elements(current_setting('health.empty')::jsonb -> 'jobs') j
   where j ->> 'name' in ('notifications', 'notifications-clean', 'payroll', 'lists',
     'list-photos', 'chat', 'order-taking', 'audit-guard', 'app-errors', 'register')),
  array['app-errors', 'audit-guard', 'chat', 'list-photos', 'lists', 'notifications',
    'notifications-clean', 'order-taking', 'payroll', 'register'],
  'every job the migrations schedule is there by its name'
);
select is(
  (select count(*)::integer
   from jsonb_array_elements(current_setting('health.empty')::jsonb -> 'jobs') j
   where j ->> 'name' in ('notifications', 'notifications-clean', 'payroll', 'lists',
     'list-photos', 'chat', 'order-taking', 'audit-guard', 'app-errors', 'register')
     and not (j ->> 'active')::boolean),
  10,
  'all ten off here, as supabase/seed.sql switches them'
);
select is(
  (select j - 'active'
   from jsonb_array_elements(current_setting('health.empty')::jsonb -> 'jobs') j
   where j ->> 'name' = 'app-errors'),
  jsonb_build_object('name', 'app-errors', 'schedule', '29 4 * * *',
    'last_success_at', null, 'last_failure_at', null, 'failures', 0),
  'a job with no run in the week: its schedule, no success, no failure'
);

------------------------------------------------------------------------------
-- The errors

-- Around t(): the clock screen failed five times in the last day in two
-- hours (two messages) and four more three days ago; one of its actions
-- once; a cron route seven times five days ago; the home screen last seen
-- exactly 24 hours before (the week, not the day); the team screen eight
-- days ago and the profile exactly 7 days before (neither); a screen after
-- the moment (not yet); two hours' overflow rows of the server's share, 11
-- in the day and 6 two days before; and two of the browser's share, 4 in
-- the day and 5 two days and five hours before.
insert into private.app_errors
  (in_hour, fingerprint, kind, route_path, message, digest, release, count, first_at, last_at)
select date_trunc('hour', f.last_at), encode(sha256(convert_to(f.n::text, 'UTF8')), 'hex'),
  f.kind, f.route_path, f.message, '777', 'abcdef1', f.times, f.last_at, f.last_at
from (values
  (1, 'render', '/(app)/clock/page', 'Clock failed for Dana the manager', 3, pg_temp.t() - interval '30 minutes'),
  (2, 'render', '/(app)/clock/page', 'Another message', 2, pg_temp.t() - interval '2 hours 50 minutes'),
  (3, 'render', '/(app)/clock/page', 'Clock failed for Dana the manager', 4, pg_temp.t() - interval '3 days'),
  (4, 'action', '/(app)/clock/page', 'Punch failed', 1, pg_temp.t() - interval '1 hour 50 minutes'),
  (5, 'route', '/cron/notifications/route', 'Fetch failed', 7, pg_temp.t() - interval '5 days'),
  (6, 'render', '/(app)/home/page', 'Home failed', 2, pg_temp.t() - interval '24 hours'),
  (7, 'render', '/(app)/team/page', 'Team failed', 50, pg_temp.t() - interval '8 days'),
  (8, 'render', '/(app)/me/page', 'Profile failed', 5, pg_temp.t() - interval '7 days'),
  (9, 'render', '/(app)/later/page', 'Later failed', 9, pg_temp.t() + interval '1 minute')
) as f (n, kind, route_path, message, times, last_at);
insert into private.app_errors
  (in_hour, fingerprint, kind, route_path, message, count, first_at, last_at)
values
  (date_trunc('hour', pg_temp.t() - interval '3 hours 10 minutes'), 'overflow', 'overflow', '-', '',
    11, pg_temp.t() - interval '3 hours 50 minutes', pg_temp.t() - interval '3 hours 10 minutes'),
  (date_trunc('hour', pg_temp.t() - interval '2 days'), 'overflow', 'overflow', '-', '',
    6, pg_temp.t() - interval '2 days', pg_temp.t() - interval '2 days'),
  (date_trunc('hour', pg_temp.t() - interval '1 hour 10 minutes'), 'browser-overflow',
    'browser-overflow', '-', '',
    4, pg_temp.t() - interval '1 hour 40 minutes', pg_temp.t() - interval '1 hour 10 minutes'),
  (date_trunc('hour', pg_temp.t() - interval '2 days 5 hours'), 'browser-overflow',
    'browser-overflow', '-', '',
    5, pg_temp.t() - interval '2 days 5 hours', pg_temp.t() - interval '2 days 5 hours');

select set_config('health.errors', pg_temp.read_as_admin(pg_temp.t())::text, true);

select is(
  (current_setting('health.errors')::jsonb -> 'errors') - 'rows',
  jsonb_build_object('day', 21, 'week', 45,
    'overflow', jsonb_build_object(
      'server', jsonb_build_object('day', 11, 'week', 17),
      'browser', jsonb_build_object('day', 4, 'week', 9)),
    'shares', jsonb_build_object(
      'server', jsonb_build_object('day', 17, 'week', 36, 'places', 4),
      'browser', jsonb_build_object('day', 4, 'week', 9, 'places', 0))),
  'the day counts 21 (6 by place, 11 past the server''s cap and 4 past the browser''s), the week 45, the server''s 17 and 36 in four places and the browser''s 4 and 9 in none: each share''s overflow apart, and neither a place'
);
select is(
  (select jsonb_agg(r - 'last_at' order by o)
   from jsonb_array_elements(current_setting('health.errors')::jsonb -> 'errors' -> 'rows')
     with ordinality as x (r, o)),
  jsonb_build_array(
    jsonb_build_object('route_path', '/(app)/clock/page', 'kind', 'render', 'share', 'server', 'day', 5, 'week', 9),
    jsonb_build_object('route_path', '/(app)/clock/page', 'kind', 'action', 'share', 'server', 'day', 1, 'week', 1),
    jsonb_build_object('route_path', '/(app)/home/page', 'kind', 'render', 'share', 'server', 'day', 0, 'week', 2),
    jsonb_build_object('route_path', '/cron/notifications/route', 'kind', 'route', 'share', 'server', 'day', 0, 'week', 7)
  ),
  'by place and kind, the one seen last first, each with its share, its day and its week'
);
select is(
  (current_setting('health.errors')::jsonb -> 'errors' -> 'rows' -> 0 ->> 'last_at')::timestamptz,
  pg_temp.t() - interval '30 minutes',
  'a place says when it was last seen'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(current_setting('health.errors')::jsonb -> 'errors' -> 'rows') r,
     jsonb_object_keys(r) k),
  array['day', 'kind', 'last_at', 'route_path', 'share', 'week'],
  'a place is its route, its kind and share, its counts and when: no message, digest or release'
);
select ok(
  strpos(current_setting('health.errors'), 'Dana') = 0
  and strpos(current_setting('health.errors'), 'Another message') = 0
  and strpos(current_setting('health.errors'), 'Punch failed') = 0
  and strpos(current_setting('health.errors'), 'abcdef1') = 0,
  'no message text and no release anywhere in the answer'
);
select is(
  ((pg_temp.read_as_admin(pg_temp.t() - interval '3 days') -> 'errors') - 'rows'),
  jsonb_build_object('day', 4, 'week', 66,
    'overflow', jsonb_build_object(
      'server', jsonb_build_object('day', 0, 'week', 0),
      'browser', jsonb_build_object('day', 0, 'week', 0)),
    'shares', jsonb_build_object(
      'server', jsonb_build_object('day', 4, 'week', 66, 'places', 4),
      'browser', jsonb_build_object('day', 0, 'week', 0, 'places', 0))),
  'a moment three days earlier counts what was seen in its own windows: the clock''s 4 in its day, and in its week the cron route''s 7, the team''s 50 and the profile''s 5'
);

-- Past 20 places of the server's, the 20 seen last, and the rest counted;
-- and a flood from the browser, eight places each seen three times and
-- each newer than every place of the server's (PR 13's /errors, anyone's
-- to post to): its newest five are listed after the server's 20, and it
-- takes none of their rows.
insert into private.app_errors
  (in_hour, fingerprint, kind, route_path, message, count, first_at, last_at)
select date_trunc('hour', pg_temp.t() + interval '1 year' - n * interval '1 minute'),
  encode(sha256(convert_to('many-' || n, 'UTF8')), 'hex'),
  'render', '/(app)/many/' || n || '/page', '', 1,
  pg_temp.t() + interval '1 year' - n * interval '1 minute',
  pg_temp.t() + interval '1 year' - n * interval '1 minute'
from generate_series(1, 23) n;
insert into private.app_errors
  (in_hour, fingerprint, kind, route_path, message, count, first_at, last_at)
select date_trunc('hour', pg_temp.t() + interval '1 year' - n * interval '1 second'),
  encode(sha256(convert_to('flood-' || n, 'UTF8')), 'hex'),
  case when n % 2 = 0 then 'browser' else 'browser-uncaught' end,
  '/flood-' || n, '', 3,
  pg_temp.t() + interval '1 year' - n * interval '1 second',
  pg_temp.t() + interval '1 year' - n * interval '1 second'
from generate_series(1, 8) n;

select set_config('health.many',
  pg_temp.read_as_admin(pg_temp.t() + interval '1 year')::text, true);
select is(
  (current_setting('health.many')::jsonb -> 'errors') - 'rows' - 'overflow',
  jsonb_build_object('day', 47, 'week', 47,
    'shares', jsonb_build_object(
      'server', jsonb_build_object('day', 23, 'week', 23, 'places', 23),
      'browser', jsonb_build_object('day', 24, 'week', 24, 'places', 8))),
  'every place is counted, and each share''s errors and places apart'
);
select is(
  jsonb_array_length(current_setting('health.many')::jsonb -> 'errors' -> 'rows'),
  25,
  'but only 25 are listed'
);
select is(
  (select array_agg(r ->> 'share' order by o)
   from jsonb_array_elements(current_setting('health.many')::jsonb -> 'errors' -> 'rows')
     with ordinality as x (r, o)),
  array_fill('server'::text, array[20]) || array_fill('browser'::text, array[5]),
  'the server''s 20 first, then the browser''s 5, though every one of the browser''s is newer'
);
select is(
  (select array[
     (current_setting('health.many')::jsonb -> 'errors' -> 'rows' -> 0 ->> 'route_path'),
     (current_setting('health.many')::jsonb -> 'errors' -> 'rows' -> 19 ->> 'route_path'),
     (current_setting('health.many')::jsonb -> 'errors' -> 'rows' -> 20 ->> 'route_path'),
     (current_setting('health.many')::jsonb -> 'errors' -> 'rows' -> 24 ->> 'route_path')
   ]),
  array['/(app)/many/1/page', '/(app)/many/20/page', '/flood-1', '/flood-5'],
  'each share''s seen last, newest first'
);
select is(
  (select count(*)::integer
   from jsonb_array_elements(current_setting('health.many')::jsonb -> 'errors' -> 'rows') r
   where (r ->> 'kind' ~ '^browser(-|$)') <> (r ->> 'share' = 'browser')),
  0,
  'a place''s share is its kind''s, as the write tells them'
);

------------------------------------------------------------------------------
-- The jobs

-- app-errors: a success a day and two hours before, a failure two hours
-- before, then a success an hour before; payroll: a success the day before,
-- then a failure half an hour before; chat: a run still going, a failure
-- eight days before (outside) and a failure after the moment (not yet).
-- Each as the role the jobs belong to, as pg_cron writes them.
insert into cron.job_run_details
  (jobid, runid, job_pid, database, username, command, status, return_message,
   start_time, end_time)
select j.jobid, 9740000000 + f.n, 1, current_database(), j.username, j.command,
  f.status, f.message, f.started, f.started + interval '1 second'
from (values
  (1, 'app-errors', 'succeeded', '1 row', pg_temp.t() - interval '26 hours'),
  (2, 'app-errors', 'failed', 'ERROR: Key (phone)=(+972500770001) already exists', pg_temp.t() - interval '2 hours'),
  (3, 'app-errors', 'succeeded', '1 row', pg_temp.t() - interval '1 hour'),
  (4, 'payroll', 'succeeded', '1 row', pg_temp.t() - interval '1 day'),
  (5, 'payroll', 'failed', 'ERROR: boom', pg_temp.t() - interval '30 minutes'),
  (6, 'chat', 'running', null, pg_temp.t() - interval '1 minute'),
  (7, 'chat', 'failed', 'ERROR: old', pg_temp.t() - interval '8 days'),
  (8, 'chat', 'failed', 'ERROR: later', pg_temp.t() + interval '1 minute')
) as f (n, job, status, message, started)
join cron.job j on j.jobname = f.job;

select set_config('health.jobs', pg_temp.read_as_admin(pg_temp.t())::text, true);

create function pg_temp.job(job text) returns jsonb language sql stable as $$
  select j - 'active' - 'schedule'
  from jsonb_array_elements(current_setting('health.jobs')::jsonb -> 'jobs') j
  where j ->> 'name' = job
$$;

select is(
  pg_temp.job('app-errors'),
  jsonb_build_object('name', 'app-errors',
    'last_success_at', pg_temp.t() - interval '1 hour' + interval '1 second',
    'last_failure_at', pg_temp.t() - interval '2 hours' + interval '1 second',
    'failures', 1),
  'a job that failed and ran well since: its last success after its last failure'
);
select is(
  pg_temp.job('payroll'),
  jsonb_build_object('name', 'payroll',
    'last_success_at', pg_temp.t() - interval '1 day' + interval '1 second',
    'last_failure_at', pg_temp.t() - interval '30 minutes' + interval '1 second',
    'failures', 1),
  'a job whose last run failed: its failure after its success'
);
select is(
  pg_temp.job('chat'),
  jsonb_build_object('name', 'chat', 'last_success_at', null, 'last_failure_at', null,
    'failures', 0),
  'a run still going counts as neither, and a failure outside the week or after the moment not at all'
);
select ok(
  strpos(current_setting('health.jobs'), 'Key (phone)') = 0
  and strpos(current_setting('health.jobs'), '972500770001') = 0
  and strpos(current_setting('health.jobs'), 'private.app_errors_tick') = 0,
  'never a run''s message or a job''s command'
);
select is(
  (select array_agg(distinct k order by k)
   from jsonb_array_elements(current_setting('health.jobs')::jsonb -> 'jobs') j,
     jsonb_object_keys(j) k),
  array['active', 'failures', 'last_failure_at', 'last_success_at', 'name', 'schedule'],
  'a job is its name, its schedule, on or off, its last success and failure, and a count'
);

------------------------------------------------------------------------------
-- What pg_net keeps of the answers

-- Around t(): two 401s (the last 20 minutes before), a 404, a timeout, an
-- answer with no status but an error and a redirect (it never reached the
-- route), three 202s (the last 5 minutes before), a 401 eight days before
-- (outside) and one after the moment (not yet). Written as the database's
-- owner where this database lets it.
select set_config('health.calls_fixture', 'no', true);
do $$
begin
  insert into net._http_response (id, status_code, content_type, headers, content,
    timed_out, error_msg, created)
  values
    (9740000001, 401, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '3 hours'),
    (9740000002, 401, null, '{}'::jsonb, 'secret body', false, null, pg_temp.t() - interval '20 minutes'),
    (9740000003, 404, 'text/html', '{}'::jsonb, '<html>not here</html>', false, null, pg_temp.t() - interval '2 hours'),
    (9740000004, null, null, null, null, true, 'Timeout of 5000 ms reached', pg_temp.t() - interval '50 minutes'),
    (9740000005, null, null, null, null, false, 'Couldn''t resolve host name', pg_temp.t() - interval '40 minutes'),
    (9740000006, 202, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '4 hours'),
    (9740000007, 202, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '10 minutes'),
    (9740000008, 202, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '5 minutes'),
    (9740000009, 401, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '8 days'),
    (9740000010, 401, null, '{}'::jsonb, null, false, null, pg_temp.t() + interval '1 minute'),
    (9740000011, 308, null, '{}'::jsonb, null, false, null, pg_temp.t() - interval '30 minutes');
  perform set_config('health.calls_fixture', 'yes', true);
exception
  -- A privilege this database doesn't give, or a pg_net of another shape.
  when others then
    raise notice 'pg_net''s answers took no fixture rows here (%): %', sqlstate, sqlerrm;
end;
$$;

select set_config('health.calls', pg_temp.read_as_admin(pg_temp.t())::text, true);

select case when current_setting('health.calls_fixture') = 'yes' then
  is(
    current_setting('health.calls')::jsonb -> 'calls',
    jsonb_build_object(
      'since', pg_temp.t() - interval '4 hours',
      'unauthorized', 2,
      'last_unauthorized_at', pg_temp.t() - interval '20 minutes',
      'failed', 4,
      'last_failed_at', pg_temp.t() - interval '30 minutes',
      'answered', 3,
      'last_answered_at', pg_temp.t() - interval '5 minutes'),
    'the 401s apart, then what failed otherwise (an error status, a timeout, no answer, a redirect), then the good answers and the last of them, since the oldest kept'
  )
else skip('pg_net''s answers took no fixture rows here', 1) end;
select case when current_setting('health.calls_fixture') = 'yes' then
  ok(
    strpos(current_setting('health.calls'), 'secret body') = 0
      and strpos(current_setting('health.calls'), 'not here') = 0
      and strpos(current_setting('health.calls'), 'Timeout of') = 0,
    'never a body or an error''s words'
  )
else skip('pg_net''s answers took no fixture rows here', 1) end;
select case when current_setting('health.calls_fixture') = 'yes' then
  is(
    (pg_temp.read_as_admin(pg_temp.t() - interval '7 days' + interval '1 hour') -> 'calls')
      ->> 'unauthorized',
    '1',
    'a moment a week earlier counts the 401 of then'
  )
else skip('pg_net''s answers took no fixture rows here', 1) end;

------------------------------------------------------------------------------
-- Vault, and the owner's one call to the site

select ok(
  not has_function_privilege('anon', 'private.check_site_call()', 'execute')
  and not has_function_privilege('authenticated', 'private.check_site_call()', 'execute')
  and not has_function_privilege('service_role', 'private.check_site_call()', 'execute')
  and (
    select p.proacl is not null
      and not exists (
        select 1 from aclexplode(p.proacl) as a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
    from pg_proc p
    where p.oid = 'private.check_site_call()'::regprocedure
  ),
  'only the owner calls the site by hand: no session, the server''s neither'
);

-- Neither value is in Vault here (nor in CI).
select set_config('health.vault_had',
  (select count(*)::text from vault.decrypted_secrets v
   where v.name in ('app_url', 'cron_secret')
     and coalesce(btrim(v.decrypted_secret), '') <> ''),
  true);
select case when current_setting('health.vault_had') = '0' then
  throws_ok(
    $$select private.check_site_call()$$,
    'P0001', 'Vault has no app_url',
    'without the values in Vault it calls nothing, and says which is missing'
  )
else skip('Vault already holds a value here', 1) end;

do $$
begin
  perform vault.create_secret('http://127.0.0.1:9', 'app_url');
  perform vault.create_secret('a-test-secret-that-never-leaves', 'cron_secret');
exception when others then
  raise notice 'Vault took no secret here: %', sqlerrm;
end;
$$;
select set_config('health.vault_both',
  (select (count(*) = 2)::text from vault.decrypted_secrets v
   where v.name in ('app_url', 'cron_secret')
     and coalesce(btrim(v.decrypted_secret), '') <> ''),
  true);
select set_config('health.with_vault', pg_temp.read_as_admin(pg_temp.t())::text, true);

select case when current_setting('health.vault_both') = 'true' then
  is(
    current_setting('health.with_vault')::jsonb -> 'vault',
    jsonb_build_object('app_url', true, 'cron_secret', true),
    'with both in Vault, both are there'
  )
else skip('Vault took no secret here', 1) end;
select ok(
  strpos(current_setting('health.with_vault'), 'never-leaves') = 0
  and strpos(current_setting('health.with_vault'), '127.0.0.1') = 0,
  'never a value from Vault in the answer'
);

select set_config('health.call_id', '0', true);
do $$
begin
  if current_setting('health.vault_both') = 'true' then
    perform set_config('health.call_id', private.check_site_call()::text, true);
  end if;
end;
$$;
select case when current_setting('health.vault_both') = 'true' then
  is(
    (select count(*)::integer from net.http_request_queue q
     where q.id = current_setting('health.call_id')::bigint
       and q.url like '%/cron/notifications'
       and q.headers ->> 'Authorization' like 'Bearer %'),
    1,
    'with both, it asks pg_net for one call to the site''s /cron/notifications with the secret'
  )
else skip('Vault took no secret here', 1) end;

------------------------------------------------------------------------------
-- The answer read with the person's own session changes nothing

select is(
  (select count(*)::integer from private.app_errors e
   where e.route_path like '/(app)/many/%'),
  23,
  'reading the card writes nothing'
);
select is(
  (select count(*)::integer from cron.job_run_details r
   where r.runid between 9740000001 and 9740000008),
  8,
  'nor touches the jobs'' history'
);

------------------------------------------------------------------------------
-- The card on a function the server calls

select is(
  (select p.provolatile::text from pg_proc p
   where p.oid = 'public.admin_health(timestamptz)'::regprocedure),
  's',
  'stable: it only reads'
);
select is(
  (select pg_catalog.pg_get_function_identity_arguments(p.oid) from pg_proc p
   where p.oid = 'public.admin_health(timestamptz)'::regprocedure),
  'at_time timestamp with time zone',
  'one argument, the moment, with now as its default'
);
select is(
  (select pg_catalog.pg_get_function_result(p.oid) from pg_proc p
   where p.oid = 'public.admin_health(timestamptz)'::regprocedure),
  'jsonb',
  'it answers one value, not rows'
);
select ok(
  obj_description('public.admin_health(timestamptz)'::regprocedure, 'pg_proc')
    like '%platform admins only%',
  'and says who it is for'
);

-- The default moment is now: a platform admin's plain call answers.
select pg_temp.sign_in(1);
select lives_ok(
  $$select public.admin_health()$$,
  'a platform admin''s call with no moment answers'
);
reset role;
select set_config('request.jwt.claims', '', true);

-- An error the server writes now is on the card at once, the newest.
set local role service_role;
select public.note_app_error('render', '/(app)/health-now/page', 'Now', null, null, now());
reset role;
select is(
  (pg_temp.read_as_admin(now()) -> 'errors' -> 'rows' -> 0) - 'last_at' - 'week',
  jsonb_build_object('route_path', '/(app)/health-now/page', 'kind', 'render',
    'share', 'server', 'day', 1),
  'an error written now counts in the day, first'
);

select * from finish();
rollback;
