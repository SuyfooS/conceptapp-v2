-- The error log, server side (20261128001000_app_errors.sql; closing the
-- pilot, PR 12). Only the secret key writes it, through
-- public.note_app_error: anon and authenticated can neither read the table
-- nor write it nor call the function, and service_role only calls it. The
-- same error in the same hour is one row with its count raised, in whatever
-- order its writes come; a new hour, kind, route or release is a row of its
-- own. An hour takes at most 200 new rows, under its lock, then its overflow
-- row counts the rest, and an error already there still counts: the
-- server's share, every kind written here being the server's (the
-- browser's share of 80, its own lock and its own overflow row, PR 14, are
-- app_error_shares.test.sql's). The message and the route are scrubbed again here and cut,
-- and the samples below come out as @domain/app-errors gives them
-- (tooling/app-errors-scrub.test.ts runs the same samples through the
-- TypeScript rules). The job app-errors keeps 30 days, off here
-- (supabase/seed.sql). Errors are written at fixed hours in the past, so
-- nothing the browser tests wrote at now() is counted.
begin;
select plan(87);

------------------------------------------------------------------------------
-- Who may do what

select ok(
  not has_table_privilege('anon', 'private.app_errors',
    'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  and not has_table_privilege('authenticated', 'private.app_errors',
    'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  and not has_table_privilege('service_role', 'private.app_errors',
    'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'),
  'no role has any privilege on the table, the secret key''s included'
);
select ok(
  (select c.relrowsecurity from pg_class c where c.oid = 'private.app_errors'::regclass),
  'and it has row-level security, with no policy'
);
select is(
  (select count(*)::integer from pg_policies p
   where p.schemaname = 'private' and p.tablename = 'app_errors'),
  0,
  'no policy at all'
);
select ok(
  not has_function_privilege('anon',
    'public.note_app_error(text, text, text, text, text, timestamptz)', 'execute')
  and not has_function_privilege('authenticated',
    'public.note_app_error(text, text, text, text, text, timestamptz)', 'execute')
  and has_function_privilege('service_role',
    'public.note_app_error(text, text, text, text, text, timestamptz)', 'execute')
  and (
    select p.proacl is not null
      and not exists (
        select 1 from aclexplode(p.proacl) as a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
    from pg_proc p
    where p.oid = 'public.note_app_error(text, text, text, text, text, timestamptz)'::regprocedure
  ),
  'only service_role may write an error; anon, authenticated and PUBLIC may not'
);
select ok(
  not has_function_privilege('anon', 'private.scrub_error_text(text)', 'execute')
  and not has_function_privilege('authenticated', 'private.scrub_error_text(text)', 'execute')
  and not has_function_privilege('service_role', 'private.scrub_error_text(text)', 'execute')
  and not has_function_privilege('anon', 'private.app_errors_tick(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'private.app_errors_tick(timestamptz)', 'execute')
  and not has_function_privilege('service_role', 'private.app_errors_tick(timestamptz)', 'execute'),
  'the scrubbing and the job are the database''s own'
);
select is(
  (select count(*)::integer
   from pg_proc p
   where p.oid in (
       'public.note_app_error(text, text, text, text, text, timestamptz)'::regprocedure,
       'private.app_errors_tick(timestamptz)'::regprocedure
     )
     and p.prosecdef
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )),
  2,
  'the write and the job run as their owner with an empty search path'
);

-- As anon: nothing.
set local role anon;
select throws_ok(
  $$select public.note_app_error('render', '/(app)/page', 'x')$$,
  '42501', null, 'anon may not write an error'
);
select throws_ok(
  $$select count(*) from private.app_errors$$,
  '42501', null, 'nor read the log'
);
reset role;

-- As someone signed in: nothing.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'e1200000-0000-4000-a000-000000000001', 'role', 'authenticated')::text,
  true
);
set local role authenticated;
select throws_ok(
  $$select public.note_app_error('render', '/(app)/page', 'x')$$,
  '42501', null, 'someone signed in may not write an error'
);
select throws_ok(
  $$select count(*) from private.app_errors$$,
  '42501', null, 'nor read the log'
);
select throws_ok(
  $$insert into private.app_errors (in_hour, fingerprint, kind, route_path, message, first_at, last_at)
    values (now(), 'overflow', 'render', '/', '', now(), now())$$,
  '42501', null, 'nor add a row'
);
select throws_ok(
  $$delete from private.app_errors$$,
  '42501', null, 'nor delete one'
);
select throws_ok(
  $$select private.app_errors_tick(now())$$,
  '42501', null, 'nor run the job'
);
reset role;
select set_config('request.jwt.claims', '', true);

-- With the secret key: the write, and nothing else.
set local role service_role;
select lives_ok(
  $$select public.note_app_error('render', '/(app)/clock/page', 'boom 050-1234567',
    '111', 'abcdef1', '2026-11-20 08:05+00')$$,
  'the secret key writes an error'
);
select throws_ok(
  $$select count(*) from private.app_errors$$,
  '42501', null, 'but reads the log only in the dashboard, as its owner'
);
select throws_ok(
  $$select private.scrub_error_text('x')$$,
  '42501', null, 'and calls nothing else of it'
);
reset role;

------------------------------------------------------------------------------
-- One row per error an hour

-- The same error twice more in the same hour, with another number in it,
-- which the scrubbing takes out, and another digest or none.
select public.note_app_error('render', '/(app)/clock/page', 'boom 052-7654321',
  '222', 'abcdef1', '2026-11-20 08:40+00');
select public.note_app_error('render', '/(app)/clock/page', 'boom +972501234567',
  null, 'ABCDEF1', '2026-11-20 08:59:59+00');

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.route_path = '/(app)/clock/page'),
  1,
  'three of the same error in an hour are one row'
);
select is(
  (select row(e.kind, e.message, e.count, e.digest, e.release, e.first_at, e.last_at)::text
   from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.route_path = '/(app)/clock/page'),
  row('render', 'boom #', 3, '111', 'abcdef1',
    '2026-11-20 08:05+00'::timestamptz, '2026-11-20 08:59:59+00'::timestamptz)::text,
  'with its count raised, the first digest, the release short and lower case, and when it was first and last seen'
);
select is(
  (select e.fingerprint from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.route_path = '/(app)/clock/page'),
  encode(sha256(convert_to(
    'render' || chr(10) || '/(app)/clock/page' || chr(10) || 'boom #' || chr(10) || 'abcdef1',
    'UTF8')), 'hex'),
  'its fingerprint is the hash of its kind, route, scrubbed message and release'
);

-- The next hour, and another kind, route or release in the same hour.
select public.note_app_error('render', '/(app)/clock/page', 'boom 050-1234567',
  null, 'abcdef1', '2026-11-20 09:00+00');
select public.note_app_error('action', '/(app)/clock/page', 'boom 050-1234567',
  null, 'abcdef1', '2026-11-20 08:10+00');
select public.note_app_error('render', '/(app)/me/page', 'boom 050-1234567',
  null, 'abcdef1', '2026-11-20 08:10+00');
select public.note_app_error('render', '/(app)/clock/page', 'boom 050-1234567',
  null, '1234567', '2026-11-20 08:10+00');

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-20 09:00+00' and e.route_path = '/(app)/clock/page'
     and e.count = 1),
  1,
  'the next hour has a row of its own'
);
select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.message = 'boom #'),
  4,
  'another kind, route or release in the same hour is a row of its own'
);
select is(
  (select sum(e.count)::integer from private.app_errors e
   where e.message = 'boom #'
     and e.in_hour in ('2026-11-20 08:00+00', '2026-11-20 09:00+00')),
  7,
  'and every error is counted once'
);

-- Out of order (two servers, or a slow write landing after a later one): an
-- earlier time in the same hour, and a digest the hour's first write lacked.
select public.note_app_error('render', '/(app)/clock/page', 'boom 050-1234567',
  '333', 'abcdef1', '2026-11-20 08:01+00');
select is(
  (select row(e.count, e.digest, e.first_at, e.last_at)::text
   from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.route_path = '/(app)/clock/page'
     and e.kind = 'render' and e.release = 'abcdef1'),
  row(4, '111', '2026-11-20 08:01+00'::timestamptz, '2026-11-20 08:59:59+00'::timestamptz)::text,
  'a write from earlier in the hour that comes late moves first seen back, and leaves last seen and the digest'
);
select public.note_app_error('render', '/(app)/lists/page', 'digest later',
  null, 'abcdef1', '2026-11-20 08:20+00');
select public.note_app_error('render', '/(app)/lists/page', 'digest later',
  '444', 'abcdef1', '2026-11-20 08:30+00');
select is(
  (select row(e.count, e.digest)::text from private.app_errors e
   where e.in_hour = '2026-11-20 08:00+00' and e.message = 'digest later'),
  row(2, '444')::text,
  'and an error first written with no digest takes the next one''s'
);

-- What isn't of its shape.
select public.note_app_error('route', '/cron/x/route', 'shapes',
  'NEXT_REDIRECT;replace;/me;307;', 'local', '2026-11-20 10:00+00');
select is(
  (select row(e.digest, e.release)::text from private.app_errors e
   where e.in_hour = '2026-11-20 10:00+00' and e.message = 'shapes'),
  row(null::text, null::text)::text,
  'a digest or release not of its shape is dropped, and the error kept'
);
select public.note_app_error('route', '', 'no route', null, null, '2026-11-20 10:00+00');
select is(
  (select e.route_path from private.app_errors e
   where e.in_hour = '2026-11-20 10:00+00' and e.message = 'no route'),
  '?',
  'an error with no route is kept under ?'
);
select throws_ok(
  $$select public.note_app_error('Render!', '/x', 'x', null, null, '2026-11-20 10:00+00')$$,
  '22023', null, 'an unknown kind is refused'
);
select throws_ok(
  $$select public.note_app_error('overflow', '/x', 'x', null, null, '2026-11-20 10:00+00')$$,
  '22023', null, 'and so is the overflow row''s, which is the database''s own'
);
select throws_ok(
  $$select public.note_app_error(null, '/x', 'x', null, null, '2026-11-20 10:00+00')$$,
  '22023', null, 'and none'
);

------------------------------------------------------------------------------
-- At most 200 new rows an hour

do $do$
begin
  for n in 1..200 loop
    perform public.note_app_error('route', '/cron/flood/route', 'distinct ' || n,
      null, null, '2026-11-21 10:00+00'::timestamptz + n * interval '1 second');
  end loop;
end;
$do$;

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-21 10:00+00'),
  200,
  'an hour takes 200 errors of its own'
);

select public.note_app_error('route', '/cron/flood/route', 'one more',
  null, null, '2026-11-21 10:30+00');
select public.note_app_error('action', '/(app)/other/page', 'and another',
  null, null, '2026-11-21 10:31+00');

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-21 10:00+00' and e.fingerprint <> 'overflow'),
  200,
  'the 201st and 202nd make no row of their own'
);
select is(
  (select row(e.kind, e.route_path, e.message, e.count, e.digest, e.release)::text
   from private.app_errors e
   where e.in_hour = '2026-11-21 10:00+00' and e.fingerprint = 'overflow'),
  row('overflow', '-', '', 2, null::text, null::text)::text,
  'the hour''s overflow row counts them, and says nothing of them'
);

select public.note_app_error('route', '/cron/flood/route', 'distinct 5',
  null, null, '2026-11-21 10:45+00');
select is(
  (select e.count from private.app_errors e
   where e.in_hour = '2026-11-21 10:00+00' and e.message = 'distinct 5'),
  2,
  'an error already there still counts in a full hour'
);
select is(
  (select e.count from private.app_errors e
   where e.in_hour = '2026-11-21 10:00+00' and e.fingerprint = 'overflow'),
  2,
  'and not as overflow'
);

select public.note_app_error('route', '/cron/flood/route', 'one more',
  null, null, '2026-11-21 11:00+00');
select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-21 11:00+00' and e.message = 'one more'),
  1,
  'the next hour takes new rows again'
);
-- That new row was taken under the hour's lock, held to the end of the
-- transaction, so two writers at once count the hour's rows one after the
-- other (the second session can't be shown here; the lock can).
select ok(
  exists (
    select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
      and ((l.classid::bigint << 32) | l.objid::bigint)
        = hashtextextended(
          'app_errors:' || extract(epoch from '2026-11-21 11:00+00'::timestamptz)::bigint::text, 0)
  ),
  'a new row is taken under the hour''s lock, so two at once can''t pass the cap'
);

------------------------------------------------------------------------------
-- The message and the route, cut and scrubbed here

select public.note_app_error(
  'action',
  '/team/6f1e2d3c-4b5a-4987-a654-3210fedcba98?phone=0501234567',
  'Key (phone)=(+972501234567) and dana@example.com, id 6f1e2d3c-4b5a-4987-a654-3210fedcba98, at /me?x=1 '
    || repeat('שגיאה ', 100),
  null, null, '2026-11-22 08:00+00');

select is(
  (select e.message from private.app_errors e where e.in_hour = '2026-11-22 08:00+00'),
  rtrim(left(
    'Key (phone)=(#) and [email], id [id], at /me?… ' || btrim(repeat('שגיאה ', 100)),
    300)),
  'the message is kept scrubbed, and cut to 300 characters'
);
select ok(
  (select char_length(e.message) <= 300
     and e.message !~ '[0-9]'
     and position('@' in e.message) = 0
     and position('x=1' in e.message) = 0
   from private.app_errors e where e.in_hour = '2026-11-22 08:00+00'),
  'with no digit, no address and no query left in it'
);
select is(
  (select e.route_path from private.app_errors e where e.in_hour = '2026-11-22 08:00+00'),
  '/team/[id]?…',
  'and the route too, should a real address come instead of a pattern'
);

select public.note_app_error('render', '/(app)/' || repeat('a/', 150) || 'page',
  'x', null, null, '2026-11-22 09:00+00');
select is(
  (select char_length(e.route_path) from private.app_errors e
   where e.in_hour = '2026-11-22 09:00+00'),
  200,
  'a route is cut to 200 characters'
);

-- The samples (tooling/app-errors-scrub.test.ts reads these rows, one a
-- line, and checks each against scrubErrorText in @domain/app-errors).
select is(private.scrub_error_text(t.raw), t.scrubbed, 'scrubbed as @domain/app-errors does it: ' || t.n)
from (values
  -- samples:start
  (1, 'Key (phone)=(+972501234567) already exists.', 'Key (phone)=(#) already exists.'),
  (2, '050-123-4567', '#'),
  (3, '+972 50 123 4567', '#'),
  (4, '(050) 123-4567', '(#'),
  (5, U&'050\20131234567', '#'),
  (6, U&'\200F050-1234567\200F', '#'),
  (7, U&'050\00A01234567', '#'),
  (8, 'לא נמצא משתמש עם המספר 050-1234567 בעסק', 'לא נמצא משתמש עם המספר # בעסק'),
  (9, 'Key (email)=(a.b@c.com) already exists.', 'Key (email)=([email]) already exists.'),
  (10, 'נשלח אל dana@example.com היום', 'נשלח אל [email] היום'),
  (11, 'No membership for e1000000-0000-4000-a000-000000000001 in it', 'No membership for [id] in it'),
  (12, 'hash a94a8fe5ccb19ba61c4c0873d391e987982fbbd3', 'hash [token]'),
  (13, 'PostgrestFilterBuilderSomethingRatherLong failed', 'PostgrestFilterBuilderSomethingRatherLong failed'),
  (14, 'connect ECONNREFUSED 10.0.0.12:5432', 'connect ECONNREFUSED [ip]:5432'),
  (15, 'fetch failed: https://abc.supabase.co/rest/v1/profiles?select=*&phone=eq.972501234567 (500)', 'fetch failed: https://abc.supabase.co/rest/v1/profiles?… (500)'),
  (16, 'duplicate key (SQLSTATE 23505) at 08:00:00, next 16.4.6', 'duplicate key (SQLSTATE 23505) at 08:00:00, next 16.4.6'),
  (17, 'your code is 482913', 'your code is #'),
  (18, '4580 1234 5678 9012', '#'),
  (19, '2026-11-28', '#'),
  (20, 'מה קרה? Who knows?', 'מה קרה? Who knows?'),
  (21, U&'  a\000A\0009b   c ', 'a b c'),
  (22, 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0', 'Bearer [token].[token]'),
  (23, '/team/6f1e2d3c-4b5a-4987-a654-3210fedcba98?phone=0501234567', '/team/[id]?…'),
  (24, 'abc1234567def', 'abc#def'),
  (25, 'שָׁלוֹם עוֹלָם', 'שָׁלוֹם עוֹלָם'),
  (26, 'invalid "dana@example.com", try again', 'invalid "[email]", try again'),
  (27, 'from 84.1.2.3 and 1.2.3.4567', 'from [ip] and [ip]7'),
  (28, U&'050\200B1234567 \00AD x', '# x'),
  (29, 'Key (email)=(DANA@EXAMPLE.COM) and 6F1E2D3C-4B5A-4987-A654-3210FEDCBA98', 'Key (email)=([email]) and [id]'),
  (30, 'GET /join?invite=abc&name=דנה', 'GET /join?…'),
  (31, '050    123    4567', '#'),
  (32, U&'050\000A\000A\000A\000A123\000A\000A\000A\000A4567', '#'),
  (33, '050/123/4567', '#'),
  (34, 'נשלח ב-28/11/2026', 'נשלח ב-#'),
  (35, '050,123,4567', '#'),
  (36, '050_123_4567', '#'),
  (37, U&'050\2027123\20274567', '#'),
  (38, U&'050\05BE123\05BE4567', '#'),
  (39, 'a total of 1,234,567 rows', 'a total of # rows')
  -- samples:end
) as t (n, raw, scrubbed)
order by t.n;

select ok(
  (select bool_and(private.scrub_error_text(private.scrub_error_text(t.raw))
      = private.scrub_error_text(t.raw))
   from (values
     ('Key (phone)=(+972501234567) and dana@example.com, at /me?x=1'),
     ('/team/6f1e2d3c-4b5a-4987-a654-3210fedcba98?phone=0501234567'),
     ('Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 from 10.0.0.12'),
     (U&'050    123    4567, 050\000A\000A\000A\000A123\000A\000A4567 and 050/123/4567'),
     (U&'050,123,4567 or 050_123_4567 or 050\05BE123\05BE4567, at 08:00:00')
   ) as t (raw)),
  'scrubbing again changes nothing'
);
select is(
  private.scrub_error_text(repeat('x ', 497) || '050123 4567 and more'),
  btrim(repeat('x ', 497)),
  'only the first thousand characters are read, and a word cut there is dropped'
);
select is(private.scrub_error_text(null), '', 'nothing gives nothing');

------------------------------------------------------------------------------
-- The job: 30 days

-- Ticking at 2027-03-01 12:00, 30 days back is 2027-01-30 12:00 (February
-- 2027 has 28 days): that hour stays, the hour before it goes.
select public.note_app_error('route', '/kept/route', 'old',
  null, null, '2027-03-01 12:00+00'::timestamptz - interval '31 days');
select public.note_app_error('route', '/kept/route', 'just old',
  null, null, '2027-03-01 12:00+00'::timestamptz - interval '30 days 1 minute');
select public.note_app_error('route', '/kept/route', 'just kept',
  null, null, '2027-03-01 12:00+00'::timestamptz - interval '30 days' + interval '30 minutes');
select public.note_app_error('route', '/kept/route', 'recent',
  null, null, '2027-03-01 12:00+00'::timestamptz - interval '29 days');

-- Every row of an hour before that one: this file's earlier ones, and any
-- already there.
select set_config('test.app_errors_old',
  (select count(*)::text from private.app_errors e where e.in_hour < '2027-01-30 12:00+00'),
  true);
select is(
  private.app_errors_tick('2027-03-01 12:00+00'),
  current_setting('test.app_errors_old')::integer,
  'the job deletes every hour more than 30 days back, and says how many'
);
select is(
  (select array_agg(e.message order by e.message) from private.app_errors e
   where e.route_path = '/kept/route'),
  array['just kept', 'recent'],
  'and keeps the last 30 days, the hour 30 days back included'
);

select is(
  (select j.schedule from cron.job j where j.jobname = 'app-errors'),
  '29 4 * * *',
  'the job runs every day at 04:29 UTC'
);
select is(
  (select j.command from cron.job j where j.jobname = 'app-errors'),
  'select private.app_errors_tick()',
  'and runs the tick'
);
select is(
  (select j.active from cron.job j where j.jobname = 'app-errors'),
  false,
  'and stays off here (supabase/seed.sql)'
);

select * from finish();
rollback;
