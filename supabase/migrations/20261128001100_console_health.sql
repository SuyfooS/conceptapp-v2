-- Closing the pilot, PR 14 (the plan of 27 November 2026, section 1, C): the
-- console's card for errors and the database's jobs, on /admin. Today a wrong
-- cron_secret makes the jobs that call the app do nothing, and no screen says
-- so; the error log of PR 12 (20261128001000_app_errors.sql) is read only in
-- the dashboard's SQL editor. One function, for platform admins alone, that
-- answers counts and times and nothing else:
--
--   errors   from private.app_errors: how many errors in the last 24 hours
--            and the last 7 days, and the 20 places (a route's pattern and
--            the kind) seen most recently, each with both counts and when it
--            was last seen; how many places there were in all, and what the
--            hours' overflow rows counted (the errors past 200 different
--            ones in an hour, kept without their place). Never a message,
--            a digest or a release: the messages are scrubbed (PR 12), but
--            the card is for counts, and the messages stay in the SQL
--            editor (docs/production.md, B11). A row counts in a window when
--            it was last seen inside it, its whole hour's count with it, so
--            an edge hour may count a little more than the window.
--   jobs     from cron.job and cron.job_run_details: every job with its
--            schedule, whether it is on, its last success and its last
--            failure in the last 7 days (what notifications-clean keeps of
--            the history), and how many runs failed. Never a run's command
--            or return message, which may quote a row.
--   calls    from net._http_response: what pg_net still keeps of the answers
--            to the database's calls (6 hours unless pg_net.ttl says
--            otherwise): since when, how many answered 401, how many failed
--            otherwise (no answer, a timeout, another error status), how many
--            answered well, and when the last of each came. pg_net keeps no
--            address with an answer, and in this project the only calls are
--            the jobs' own (private.notifications_tick, list_photos_tick,
--            chat_tick and the reminders', all to app_url's /cron/*), so a
--            401 is the app's cron route refusing the secret: cron_secret in
--            Vault and CRON_SECRET in Vercel differ, or one is missing.
--            Never a body, a header or a message.
--
-- Read as the function's owner, the role that runs the migrations (postgres
-- on the hosted projects, through Migrate, and locally): private.app_errors
-- is its own (no privilege for anyone else, PR 12); Supabase gives it select
-- on cron.job and every privilege on cron.job_run_details (its pg_cron
-- setup; the jobs' cleaning already deletes from it as this owner,
-- private.clean_notifications), and pg_cron's own row-level security there
-- (username = current_user) still shows it every job the migrations
-- scheduled, since they were scheduled as this same role. pg_net's tables
-- are readable by it as the dashboard's SQL editor reads them (the pgTAP
-- tests read net.http_request_queue as it). Each of the jobs and the calls is
-- read in its own block: a table that isn't there (pg_net off), a column
-- another version lacks, or a privilege a project doesn't give answers null
-- for that part, and the card says it couldn't read it; the rest still
-- answers.
--
-- Platform admins only (42501 otherwise, onboarders too): the errors and the
-- jobs are the running of the site, which the platform admin fixes (Vault,
-- Vercel), not the setting up of businesses. @domain/platform's
-- `health.read` says the same in the app. `at_time` is now unless a test
-- gives another moment; every window ends there.

create function public.admin_health(at_time timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- The most places listed; the rest are counted.
  places_shown constant integer := 20;
  seen_at timestamptz := coalesce(admin_health.at_time, now());
  errors jsonb;
  jobs jsonb;
  calls jsonb;
begin
  if not exists (
    select 1 from public.platform_staff s
    where s.user_id = (select auth.uid()) and s.role = 'platform_admin'
  ) then
    raise exception 'Platform admins only' using errcode = '42501';
  end if;

  -- 1. The errors: counts by place, the newest first.
  with seen as (
    select e.route_path, e.kind, e.count::bigint as times, e.last_at,
      e.fingerprint = 'overflow' as overflow,
      e.last_at > seen_at - interval '24 hours' as in_day
    from private.app_errors e
    where e.last_at > seen_at - interval '7 days' and e.last_at <= seen_at
  ),
  places as (
    select s.route_path, s.kind,
      coalesce(sum(s.times) filter (where s.in_day), 0)::bigint as day_count,
      sum(s.times)::bigint as week_count,
      max(s.last_at) as last_at
    from seen s
    where not s.overflow
    group by s.route_path, s.kind
  ),
  newest as (
    select p.route_path, p.kind, p.day_count, p.week_count, p.last_at
    from places p
    order by p.last_at desc, p.week_count desc, p.route_path, p.kind
    limit places_shown
  )
  select jsonb_build_object(
    'day', (select coalesce(sum(s.times) filter (where s.in_day), 0) from seen s),
    'week', (select coalesce(sum(s.times), 0) from seen s),
    'overflow_day', (select coalesce(sum(s.times) filter (where s.in_day), 0)
      from seen s where s.overflow),
    'overflow_week', (select coalesce(sum(s.times), 0) from seen s where s.overflow),
    'places', (select count(*) from places),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'route_path', n.route_path,
          'kind', n.kind,
          'day', n.day_count,
          'week', n.week_count,
          'last_at', n.last_at
        ) order by n.last_at desc, n.week_count desc, n.route_path, n.kind)
      from newest n
    ), '[]'::jsonb)
  )
  into errors;

  -- 2. The jobs: each one's last success and last failure in the week.
  begin
    with runs as (
      select r.jobid,
        max(coalesce(r.end_time, r.start_time)) filter (where r.status = 'succeeded')
          as last_success_at,
        max(coalesce(r.end_time, r.start_time)) filter (where r.status = 'failed')
          as last_failure_at,
        count(*) filter (where r.status = 'failed') as failures
      from cron.job_run_details r
      where r.start_time > seen_at - interval '7 days' and r.start_time <= seen_at
      group by r.jobid
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(j.jobname, ''),
        'schedule', j.schedule,
        'active', j.active,
        'last_success_at', u.last_success_at,
        'last_failure_at', u.last_failure_at,
        'failures', coalesce(u.failures, 0)
      ) order by j.jobname nulls last, j.jobid), '[]'::jsonb)
    into jobs
    from cron.job j
    left join runs u on u.jobid = j.jobid;
  exception
    when insufficient_privilege or undefined_table or undefined_column
      or invalid_schema_name then
      jobs := null;
  end;

  -- 3. The answers pg_net still keeps: the 401s first.
  begin
    if to_regclass('net._http_response') is null then
      calls := null;
    else
      with answers as (
        select h.created,
          coalesce(h.status_code = 401, false) as refused,
          coalesce(h.status_code between 200 and 399, false)
            and not coalesce(h.timed_out, false)
            and h.error_msg is null as answered
        from net._http_response h
        where h.created > seen_at - interval '7 days' and h.created <= seen_at
      )
      select jsonb_build_object(
        'since', min(a.created),
        'unauthorized', count(*) filter (where a.refused),
        'last_unauthorized_at', max(a.created) filter (where a.refused),
        'failed', count(*) filter (where not a.refused and not a.answered),
        'last_failed_at', max(a.created) filter (where not a.refused and not a.answered),
        'answered', count(*) filter (where a.answered)
      )
      into calls
      from answers a;
    end if;
  exception
    when insufficient_privilege or undefined_table or undefined_column
      or invalid_schema_name then
      calls := null;
  end;

  return jsonb_build_object(
    'at', seen_at,
    'errors', errors,
    'jobs', jobs,
    'calls', calls
  );
end;
$$;

comment on function public.admin_health(timestamptz) is
  'The console''s card for errors and the database''s jobs (closing the pilot, PR 14), for platform admins only (42501 otherwise): the error log''s counts in the last 24 hours and 7 days by place (a route''s pattern and kind, the 20 seen most recently) and its overflow rows'' counts; each pg_cron job''s schedule, whether it is on, its last success and last failure in 7 days and its failures; and what pg_net still keeps of the answers to the jobs'' calls (401s, other failures, good answers, since when). Counts and times only: never a message, a command, a body or a person. The jobs or the calls are null when they can''t be read.';

------------------------------------------------------------------------------
-- Who may call what

-- The console's, under the person's own session, as admin_business and
-- admin_storage; the function itself refuses anyone but a platform admin.
revoke execute on function public.admin_health(timestamptz) from public, anon;
grant execute on function public.admin_health(timestamptz) to authenticated;
