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
--            otherwise (no answer, a timeout, a redirect or another error
--            status: the cron routes answer 202, and a call redirected on
--            the way never reaches them), how many answered well, and when
--            the last of each came, so the card can tell trouble that is
--            over (a good answer after it) from trouble still on. pg_net
--            keeps no address with an answer, and in this project the only
--            calls are the jobs' own (private.notifications_tick,
--            list_photos_tick, chat_tick and the reminders', all to
--            app_url's /cron/*) and private.check_site_call's (below, to
--            /cron/notifications), so a 401 is the app's cron route refusing
--            the secret: cron_secret in Vault differs from CRON_SECRET in
--            Vercel, or Vercel lacks it (without cron_secret in Vault
--            nothing calls). Never a body, a header or a message.
--   vault    whether vault.decrypted_secrets holds app_url and cron_secret,
--            each not blank: the two values every tick reads before it
--            calls, and returns without calling when one is missing, its run
--            still "succeeded" and nothing in pg_net. Two booleans, never a
--            value.
--
-- private.check_site_call() makes one such call now, for the platform
-- admin's check after B5 and B7 (docs/production.md): the jobs call the site
-- only while something is due, so a project with nothing due keeps no answer
-- and the card can't say whether the secret is right. It posts to app_url's
-- /cron/notifications with the Vault values, as the minute job does (that
-- route sends only what is already due), and answers pg_net's request id; it
-- refuses when Vault lacks either value. Only the owner may run it, from the
-- SQL editor.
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
-- tests read net.http_request_queue as it), and Vault as the ticks, which
-- this same owner runs, read it. Each of the jobs, the calls and Vault is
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
  -- Not named vault: that is the schema read below.
  secrets jsonb;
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

  -- 3. The answers pg_net still keeps: the 401s first, and the last good
  -- answer, which says whether the trouble is over.
  begin
    if to_regclass('net._http_response') is null then
      calls := null;
    else
      with answers as (
        select h.created,
          coalesce(h.status_code = 401, false) as refused,
          coalesce(h.status_code between 200 and 299, false)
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
        'answered', count(*) filter (where a.answered),
        'last_answered_at', max(a.created) filter (where a.answered)
      )
      into calls
      from answers a;
    end if;
  exception
    when insufficient_privilege or undefined_table or undefined_column
      or invalid_schema_name then
      calls := null;
  end;

  -- 4. Whether Vault holds the two values the ticks call with: booleans
  -- only. Any failure to read it (no Vault, a privilege, a key it can't
  -- decrypt with) makes this part null, never the whole card.
  begin
    select jsonb_build_object(
      'app_url', exists (
        select 1 from vault.decrypted_secrets v
        where v.name = 'app_url' and coalesce(btrim(v.decrypted_secret), '') <> ''
      ),
      'cron_secret', exists (
        select 1 from vault.decrypted_secrets v
        where v.name = 'cron_secret' and coalesce(btrim(v.decrypted_secret), '') <> ''
      )
    )
    into secrets;
  exception
    when others then
      secrets := null;
  end;

  return jsonb_build_object(
    'at', seen_at,
    'errors', errors,
    'jobs', jobs,
    'calls', calls,
    'vault', secrets
  );
end;
$$;

comment on function public.admin_health(timestamptz) is
  'The console''s card for errors and the database''s jobs (closing the pilot, PR 14), for platform admins only (42501 otherwise): the error log''s counts in the last 24 hours and 7 days by place (a route''s pattern and kind, the 20 seen most recently) and its overflow rows'' counts; each pg_cron job''s schedule, whether it is on, its last success and last failure in 7 days and its failures; what pg_net still keeps of the answers to the jobs'' calls (401s, other failures, good answers, the last of each, since when); and whether Vault holds app_url and cron_secret. Counts, times and booleans only: never a message, a command, a body, a secret or a person. The jobs, the calls or Vault are null when they can''t be read.';

-- One call to the site now, as the minute job makes it, for the check after
-- B5 and B7 (docs/production.md): `select private.check_site_call();` in the
-- SQL editor, then the card a minute later.
create function private.check_site_call()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  cron_key text;
begin
  select v.decrypted_secret into app_url
  from vault.decrypted_secrets v where v.name = 'app_url';
  select v.decrypted_secret into cron_key
  from vault.decrypted_secrets v where v.name = 'cron_secret';
  if coalesce(btrim(app_url), '') = '' then
    raise exception 'Vault has no app_url'
      using hint = 'docs/production.md, B5';
  end if;
  if coalesce(btrim(cron_key), '') = '' then
    raise exception 'Vault has no cron_secret'
      using hint = 'docs/production.md, B5';
  end if;
  return net.http_post(
    url := rtrim(app_url, '/') || '/cron/notifications',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_key,
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 5000
  );
end;
$$;

comment on function private.check_site_call() is
  'One call to app_url''s /cron/notifications with the Vault values, as private.notifications_tick makes it (closing the pilot, PR 14): the platform admin''s check after B5 and B7 (docs/production.md), since the jobs call the site only while something is due. Answers pg_net''s request id; refuses when Vault lacks app_url or cron_secret. The console''s card shows the answer within a minute. Owner only.';

------------------------------------------------------------------------------
-- Who may call what

-- The console's, under the person's own session, as admin_business and
-- admin_storage; the function itself refuses anyone but a platform admin.
revoke execute on function public.admin_health(timestamptz) from public, anon;
grant execute on function public.admin_health(timestamptz) to authenticated;

-- The owner's alone, from the SQL editor: no session calls the site.
revoke execute on function private.check_site_call()
  from public, anon, authenticated, service_role;
