-- The hour's share by source (20261128001100_console_health.sql, section 1;
-- closing the pilot, PR 14, from PR 13's review). public.note_app_error
-- takes at most 80 new rows an hour of the browser's kinds (`browser` and
-- `browser-uncaught`, which POST /errors writes, PR 13) and 200 of every
-- other kind (the server's), each share under a lock of its own an hour and
-- with an overflow row of its own. So a full browser share still lets a new
-- server error in with its route and message, the 81st browser error goes
-- to the hour's browser-overflow row, and a full server share still lets a
-- new browser error in. The kind browser-overflow is the database's own,
-- and the job app-errors deletes both overflow rows with their hour. The
-- rest of the write (the scrubbing, the fingerprint, the server's cap and
-- lock) is app_errors.test.sql's. Errors are written at fixed hours in the
-- past of this file's own (19 November 2026), so nothing the browser tests
-- wrote at now() is counted.
begin;
select plan(17);

------------------------------------------------------------------------------
-- The write, redefined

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
  'redefined, the write is still the secret key''s alone: not anon, authenticated or PUBLIC'
);
select ok(
  (select p.prosecdef
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
   from pg_proc p
   where p.oid = 'public.note_app_error(text, text, text, text, text, timestamptz)'::regprocedure),
  'and it still runs as its owner with an empty search path'
);
select throws_ok(
  $$select public.note_app_error('browser-overflow', '/x', 'x', null, null, '2026-11-19 08:00+00')$$,
  '22023', null, 'the browser''s overflow row is the database''s own, as the server''s is: its kind is refused'
);

------------------------------------------------------------------------------
-- A full browser share

-- 80 different errors from the browser in one hour, of both its kinds, as
-- /errors writes them (a page's path as a pattern).
do $do$
begin
  for n in 1..80 loop
    perform public.note_app_error(
      case when n % 2 = 0 then 'browser' else 'browser-uncaught' end,
      '/team/:id', 'flood ' || n, null, null,
      '2026-11-19 10:00+00'::timestamptz + n * interval '1 second');
  end loop;
end;
$do$;

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00'),
  80,
  'the browser''s share takes 80 errors of its own an hour, of both its kinds'
);

select public.note_app_error('browser-uncaught', '/team/:id', 'flood 81',
  null, null, '2026-11-19 10:30+00');

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00' and e.kind in ('browser', 'browser-uncaught')),
  80,
  'the 81st makes no row of its own'
);
select is(
  (select row(e.kind, e.route_path, e.message, e.count, e.digest, e.release)::text
   from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00' and e.fingerprint = 'browser-overflow'),
  row('browser-overflow', '-', '', 1, null::text, null::text)::text,
  'the hour''s browser-overflow row counts it, and says nothing of it'
);
select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00' and e.fingerprint = 'overflow'),
  0,
  'and the server''s overflow row has nothing to count'
);

-- A new server error in the same hour, the browser's share full.
select public.note_app_error('render', '/(app)/clock/page',
  'server after the flood 050-1234567', '555', 'abcdef1', '2026-11-19 10:40+00');

select is(
  (select row(e.kind, e.route_path, e.message, e.count, e.digest, e.release)::text
   from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00' and e.kind = 'render'),
  row('render', '/(app)/clock/page', 'server after the flood #', 1, '555', 'abcdef1')::text,
  'a full browser share still lets a new server error in, with its route and its message scrubbed'
);
select is(
  (select e.fingerprint from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00' and e.kind = 'render'),
  encode(sha256(convert_to(
    'render' || chr(10) || '/(app)/clock/page' || chr(10) || 'server after the flood #'
      || chr(10) || 'abcdef1',
    'UTF8')), 'hex'),
  'its fingerprint made as before'
);

-- The same browser error again, its share full.
select public.note_app_error('browser', '/team/:id', 'flood 2',
  null, null, '2026-11-19 10:50+00');
select is(
  (select array[
     (select e.count from private.app_errors e
      where e.in_hour = '2026-11-19 10:00+00' and e.message = 'flood 2'),
     (select e.count from private.app_errors e
      where e.in_hour = '2026-11-19 10:00+00' and e.fingerprint = 'browser-overflow')
   ]),
  array[2, 1],
  'a browser error already there still counts in a full share, and not as overflow'
);

-- An hour with a browser row only: its lock is the browser's, so a flood of
-- them never holds the server's (held to the end of the transaction, as
-- app_errors.test.sql shows for the server's).
select public.note_app_error('browser', '/me', 'locks', null, null, '2026-11-19 12:00+00');
select ok(
  exists (
    select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
      and ((l.classid::bigint << 32) | l.objid::bigint)
        = hashtextextended(
          'app_errors:browser:' || extract(epoch from '2026-11-19 12:00+00'::timestamptz)::bigint::text, 0)
  )
  and not exists (
    select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1
      and ((l.classid::bigint << 32) | l.objid::bigint)
        = hashtextextended(
          'app_errors:' || extract(epoch from '2026-11-19 12:00+00'::timestamptz)::bigint::text, 0)
  ),
  'a new browser row is taken under the browser''s own lock for the hour, never the server''s'
);

------------------------------------------------------------------------------
-- A full server share

do $do$
begin
  for n in 1..200 loop
    perform public.note_app_error('route', '/cron/flood/route', 'distinct ' || n,
      null, null, '2026-11-19 14:00+00'::timestamptz + n * interval '1 second');
  end loop;
end;
$do$;
select public.note_app_error('action', '/(app)/other/page', 'one more',
  null, null, '2026-11-19 14:30+00');

select is(
  (select row(e.kind, e.count)::text from private.app_errors e
   where e.in_hour = '2026-11-19 14:00+00' and e.fingerprint = 'overflow'),
  row('overflow', 1)::text,
  'the server''s 201st goes to its own overflow row, as before'
);

select public.note_app_error('browser-uncaught', '/clock', 'after the server''s flood',
  null, 'abcdef1', '2026-11-19 14:40+00');
select is(
  (select row(e.kind, e.route_path, e.message, e.count, e.release)::text
   from private.app_errors e
   where e.in_hour = '2026-11-19 14:00+00' and e.kind = 'browser-uncaught'),
  row('browser-uncaught', '/clock', 'after the server''s flood', 1, 'abcdef1')::text,
  'a full server share still lets a new browser error in, with its page'
);
select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-19 14:00+00' and e.fingerprint = 'browser-overflow'),
  0,
  'and the browser''s overflow row has nothing to count'
);

------------------------------------------------------------------------------
-- Both full in one hour

-- The 10:00 hour's server share filled too: 250 more different server
-- errors beside the one there.
do $do$
begin
  for n in 1..250 loop
    perform public.note_app_error('render', '/(app)/many/page', 'server ' || n,
      null, null, '2026-11-19 10:00+00'::timestamptz + n * interval '2 seconds');
  end loop;
end;
$do$;

select is(
  (select count(*)::integer from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00'),
  282,
  'an hour keeps at most 282 rows: 200 and 80 of the two shares, and an overflow row each'
);
select is(
  (select array_agg(e.count order by e.fingerprint) from private.app_errors e
   where e.in_hour = '2026-11-19 10:00+00'
     and e.fingerprint in ('browser-overflow', 'overflow')),
  array[1, 51],
  'each overflow row counts only its own share''s rest: the browser''s 1, the server''s 51'
);

------------------------------------------------------------------------------
-- The job

-- Ticking at 2026-12-19 12:30, 30 days back is 2026-11-19 12:30: the 10:00
-- and 12:00 hours go, the 14:00 hour stays.
select private.app_errors_tick('2026-12-19 12:30+00');
select is(
  (select array[
     (select count(*)::integer from private.app_errors e
      where e.in_hour in ('2026-11-19 10:00+00', '2026-11-19 12:00+00')),
     (select count(*)::integer from private.app_errors e
      where e.in_hour = '2026-11-19 14:00+00')
   ]),
  array[0, 202],
  'the job app-errors deletes an hour''s rows, both overflow rows with them, and keeps the later hour''s'
);

select * from finish();
rollback;
