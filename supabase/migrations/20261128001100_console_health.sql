-- Closing the pilot, PR 14 (the plan of 27 November 2026, section 1, C): the
-- console's card for errors and the database's jobs, on /admin. Today a wrong
-- cron_secret makes the jobs that call the app do nothing, and no screen says
-- so; the error log of PR 12 (20261128001000_app_errors.sql) is read only in
-- the dashboard's SQL editor. One function, for platform admins alone, that
-- answers counts and times and nothing else:
--
--   errors   from private.app_errors: how many errors in the last 24 hours
--            and the last 7 days, in all and for each share (section 1, the
--            server's and the browser's) with how many places it had, and
--            each share's places (a route's pattern and the kind) seen most
--            recently, apart: the server's 20 listed first, then the
--            browser's 5, each with both counts and when it was last seen,
--            so a flood from the browser never takes a server place's row;
--            and what each share's overflow rows counted (the server's
--            errors past its 200 different ones in an hour, the browser's
--            past its 80, kept without their place), each apart. Never a
--            message, a digest or a release: the messages are scrubbed (PR 12), but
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
--
-- The hour's share by source (section 1, from PR 13's review). PR 13 adds
-- `POST /errors`, unauthenticated, which writes the browser's errors through
-- public.note_app_error with the kinds `browser` and `browser-uncaught`
-- (@domain/browser-errors). PR 12's write took 200 new rows an hour across
-- every kind, so a script posting 200 different messages an hour to
-- /errors (it can send the site's own Origin) filled the hour, and every
-- new server error of that hour went to the overflow row, with no route
-- and no message: the flood hid the server's own errors. Here the write is
-- redefined (the same signature, owner, security definer, empty search path
-- and grants) so each source has its own share of an hour's new rows:
--
--   browser  a kind that is `browser` or starts with `browser-` (the two
--            /errors writes): 80 new rows an hour; past them the hour's
--            `browser-overflow` row (its fingerprint and kind, route `-`,
--            no message) counts the rest.
--   server   every other kind (render, route, action, proxy, server, from
--            instrumentation.ts): 200 new rows an hour and PR 12's
--            `overflow` row, as before.
--
-- Each share is counted under a lock of its own an hour (the server's key is
-- PR 12's, `app_errors:<hour>`; the browser's `app_errors:browser:<hour>`),
-- so a full browser share never takes a server row's place nor holds its
-- lock. At most 282 rows an hour. The kind `browser-overflow` is the
-- database's own, refused as `overflow` is, and the table's fingerprint
-- check takes it beside `overflow`. Everything else is PR 12's:
-- the scrubbing, the fingerprint, the same error's count raised in a full
-- hour, the refusals. The job app-errors deletes by the hour, both overflow
-- rows with the rest.

------------------------------------------------------------------------------
-- 1. The hour's share by source

-- The browser's overflow row, beside the server's.
alter table private.app_errors
  drop constraint app_errors_fingerprint_check,
  add constraint app_errors_fingerprint_check
    check (fingerprint ~ '^([0-9a-f]{64}|overflow|browser-overflow)$');

comment on table private.app_errors is
  'The error log (closing the pilot, PR 12, and the browser''s since PR 13): one row per error an hour, its kind, the route''s pattern, its message cut to 300 characters and scrubbed of anything that says who, the first digest, the release (short commit) and how many times. Never a query string, a body, a header, a user or a business. Written only by public.note_app_error (service_role), each source with its share of an hour (PR 14): at most 200 new rows of the server''s kinds and the overflow row counting the rest, at most 80 of the browser''s (browser, browser-*) and the browser-overflow row counting theirs; kept 30 days (the job app-errors). No privilege for anyone: read in the dashboard''s SQL editor and, as counts, by public.admin_health.';

create or replace function public.note_app_error(
  kind text,
  route_path text,
  message text,
  digest text default null,
  release text default null,
  at_time timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- New rows an hour for each share; past its own, the share's overflow row
  -- counts the rest.
  server_rows constant integer := 200;
  browser_rows constant integer := 80;
  given_kind text := lower(btrim(coalesce(note_app_error.kind, '')));
  given_route text;
  given_message text;
  given_digest text := nullif(btrim(coalesce(note_app_error.digest, '')), '');
  given_release text := lower(nullif(btrim(coalesce(note_app_error.release, '')), ''));
  seen_at timestamptz := coalesce(note_app_error.at_time, now());
  this_hour timestamptz;
  this_print text;
  -- The browser's share (a kind from /errors) or the server's, its cap and
  -- its overflow row.
  from_browser boolean;
  share_rows integer;
  share_overflow text;
  rows_now integer;
begin
  if given_kind !~ '^[a-z][a-z-]{1,23}$'
    or given_kind in ('overflow', 'browser-overflow') then
    raise exception 'Unknown kind of error' using errcode = '22023';
  end if;
  from_browser := given_kind ~ '^browser(-|$)';
  share_rows := case when from_browser then browser_rows else server_rows end;
  share_overflow := case when from_browser then 'browser-overflow' else 'overflow' end;

  given_route := rtrim(left(private.scrub_error_text(note_app_error.route_path), 200));
  if given_route = '' then
    given_route := '?';
  end if;
  given_message := rtrim(left(private.scrub_error_text(note_app_error.message), 300));
  if given_digest !~ '^[A-Za-z0-9_-]{1,64}$' then
    given_digest := null;
  end if;
  if given_release !~ '^[0-9a-f]{7,40}$' then
    given_release := null;
  end if;

  this_hour := date_trunc('hour', seen_at, 'UTC');
  this_print := encode(sha256(convert_to(
    given_kind || chr(10) || given_route || chr(10) || given_message || chr(10)
      || coalesce(given_release, ''),
    'UTF8')), 'hex');

  -- The same error in the same hour: its count goes up.
  update private.app_errors e
  set count = least(e.count, 2147483646) + 1,
    first_at = least(e.first_at, seen_at),
    last_at = greatest(e.last_at, seen_at),
    digest = coalesce(e.digest, given_digest)
  where e.in_hour = this_hour and e.fingerprint = this_print;
  if found then
    return;
  end if;

  -- A new row: the share's new rows this hour are taken in turn, under its
  -- own lock (the server's key is PR 12's), so its cap holds for two at
  -- once, and the first of the same error is looked for again.
  perform pg_advisory_xact_lock(hashtextextended(
    'app_errors:' || (case when from_browser then 'browser:' else '' end)
      || extract(epoch from this_hour)::bigint::text,
    0));

  update private.app_errors e
  set count = least(e.count, 2147483646) + 1,
    first_at = least(e.first_at, seen_at),
    last_at = greatest(e.last_at, seen_at),
    digest = coalesce(e.digest, given_digest)
  where e.in_hour = this_hour and e.fingerprint = this_print;
  if found then
    return;
  end if;

  -- The share's own rows this hour: neither overflow row, nor the other
  -- share's.
  select count(*)::integer into rows_now
  from private.app_errors e
  where e.in_hour = this_hour
    and (e.kind ~ '^browser(-|$)') = from_browser
    and e.fingerprint not in ('overflow', 'browser-overflow');

  if rows_now >= share_rows then
    insert into private.app_errors as e
      (in_hour, fingerprint, kind, route_path, message, first_at, last_at)
    values (this_hour, share_overflow, share_overflow, '-', '', seen_at, seen_at)
    on conflict on constraint app_errors_once_an_hour do update
    set count = least(e.count, 2147483646) + 1,
      first_at = least(e.first_at, excluded.first_at),
      last_at = greatest(e.last_at, excluded.last_at);
    return;
  end if;

  -- Nobody else writes the share's rows this hour while the lock is held;
  -- the conflict clause is only so the count is never lost.
  insert into private.app_errors as e
    (in_hour, fingerprint, kind, route_path, message, digest, release, first_at, last_at)
  values (
    this_hour, this_print, given_kind, given_route, given_message, given_digest,
    given_release, seen_at, seen_at
  )
  on conflict on constraint app_errors_once_an_hour do update
  set count = least(e.count, 2147483646) + 1,
    first_at = least(e.first_at, excluded.first_at),
    last_at = greatest(e.last_at, excluded.last_at),
    digest = coalesce(e.digest, excluded.digest);
end;
$$;

comment on function public.note_app_error(text, text, text, text, text, timestamptz) is
  'Writes one error to the log (private.app_errors; closing the pilot, PR 12, the browser''s since PR 13): its kind, the route''s pattern and its message, each scrubbed again (private.scrub_error_text) and cut to 200 and 300 characters, the digest and the release when of their shape. One row per error an hour, its count raised. Each source has its share of an hour''s new rows, under a lock of its own (PR 14): the browser''s kinds (browser, browser-*) 80, then the hour''s browser-overflow row counts the rest; every other kind 200, then the overflow row. 22023 for an unknown kind, overflow and browser-overflow included. service_role only (@db/app-errors, from instrumentation.ts and /errors).';

-- The secret key's alone (@db/app-errors), as PR 12 gave it.
revoke execute on function public.note_app_error(text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.note_app_error(text, text, text, text, text, timestamptz)
  to service_role;

------------------------------------------------------------------------------
-- 2. The card

create function public.admin_health(at_time timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- The most places listed of each share; the rest are counted.
  server_places_shown constant integer := 20;
  browser_places_shown constant integer := 5;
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

  -- 1. The errors: counts by place, each share's apart (the server's first,
  -- each share's newest first), and each share's overflow apart.
  with seen as (
    select e.route_path, e.kind, e.count::bigint as times, e.last_at,
      -- The share it is of, by its kind, as note_app_error tells it
      -- (section 1): browser-overflow's row is the browser's.
      case when e.kind ~ '^browser(-|$)' then 'browser' else 'server' end as share,
      -- The share whose overflow row it is (section 1); null for a place.
      case e.fingerprint
        when 'overflow' then 'server'
        when 'browser-overflow' then 'browser'
      end as overflow,
      e.last_at > seen_at - interval '24 hours' as in_day
    from private.app_errors e
    where e.last_at > seen_at - interval '7 days' and e.last_at <= seen_at
  ),
  places as (
    select s.route_path, s.kind, s.share,
      coalesce(sum(s.times) filter (where s.in_day), 0)::bigint as day_count,
      sum(s.times)::bigint as week_count,
      max(s.last_at) as last_at
    from seen s
    where s.overflow is null
    group by s.route_path, s.kind, s.share
  ),
  -- Each share's places numbered apart, the newest first, so the browser's,
  -- however many and however new, never take the server's rows.
  newest as (
    select p.route_path, p.kind, p.share, p.day_count, p.week_count, p.last_at,
      row_number() over (
        partition by p.share
        order by p.last_at desc, p.week_count desc, p.route_path, p.kind
      ) as place_number
    from places p
  )
  select jsonb_build_object(
    'day', (select coalesce(sum(s.times) filter (where s.in_day), 0) from seen s),
    'week', (select coalesce(sum(s.times), 0) from seen s),
    'overflow', (
      select jsonb_build_object(
        'server', jsonb_build_object(
          'day', coalesce(sum(s.times) filter (where s.overflow = 'server' and s.in_day), 0),
          'week', coalesce(sum(s.times) filter (where s.overflow = 'server'), 0)),
        'browser', jsonb_build_object(
          'day', coalesce(sum(s.times) filter (where s.overflow = 'browser' and s.in_day), 0),
          'week', coalesce(sum(s.times) filter (where s.overflow = 'browser'), 0)))
      from seen s),
    -- Each share's errors (its overflow row's included) and its places.
    'shares', (
      select jsonb_build_object(
        'server', jsonb_build_object(
          'day', coalesce(sum(s.times) filter (where s.share = 'server' and s.in_day), 0),
          'week', coalesce(sum(s.times) filter (where s.share = 'server'), 0),
          'places', (select count(*) from places p where p.share = 'server')),
        'browser', jsonb_build_object(
          'day', coalesce(sum(s.times) filter (where s.share = 'browser' and s.in_day), 0),
          'week', coalesce(sum(s.times) filter (where s.share = 'browser'), 0),
          'places', (select count(*) from places p where p.share = 'browser')))
      from seen s),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'route_path', n.route_path,
          'kind', n.kind,
          'share', n.share,
          'day', n.day_count,
          'week', n.week_count,
          'last_at', n.last_at
        ) order by n.share = 'browser', n.place_number)
      from newest n
      where n.place_number <= case n.share
        when 'server' then server_places_shown
        else browser_places_shown
      end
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
  'The console''s card for errors and the database''s jobs (closing the pilot, PR 14), for platform admins only (42501 otherwise): the error log''s counts in the last 24 hours and 7 days, in all and for each share, the server''s and the browser''s, with its places, by place (a route''s pattern and kind: the server''s 20 seen most recently, then the browser''s 5) and the overflow rows'' counts of each share apart; each pg_cron job''s schedule, whether it is on, its last success and last failure in 7 days and its failures; what pg_net still keeps of the answers to the jobs'' calls (401s, other failures, good answers, the last of each, since when); and whether Vault holds app_url and cron_secret. Counts, times and booleans only: never a message, a command, a body, a secret or a person. The jobs, the calls or Vault are null when they can''t be read.';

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
