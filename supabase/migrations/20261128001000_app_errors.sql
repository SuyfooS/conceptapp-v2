-- Closing the pilot, PR 12 (the plan of 27 November 2026, section 1, C): an
-- error log in our own database, server side, so the team sees which screen
-- fails and how often before a business says so. Today app/error.tsx and
-- app/global-error.tsx only write to the browser's console. The root
-- instrumentation.ts (onRequestError, on the Node.js runtime only) sends
-- every error Next.js catches on the server here, through @db/app-errors,
-- with the secret key; no Sentry, no account and no new package.
--
--   the table   private.app_errors: one row per error an hour. An error is
--               its kind (where Next.js says it happened: render, route,
--               action, proxy), the route's pattern (context.routePath, like
--               /(app)/team/[person]/page, never the address asked for), its
--               message cut to 300 characters and scrubbed, and the release
--               (the deployment's commit, short); its fingerprint is a hash
--               of those four. The row keeps the hour, the first digest
--               Next.js gave it in that hour, when it was first and last
--               seen, and how many times. Never a query string, a body, a
--               header, a user or a business: none is asked for, and the
--               table has no column for one. Not in public, so the Data API
--               never shows it; no policy and no privilege, the secret key's
--               included: it is written only by the function below and read
--               in the dashboard's SQL editor (docs/production.md) until the
--               console's card (PR 14).
--   the write   public.note_app_error(kind, route_path, message, digest,
--               release, at_time): for service_role alone. It cleans the
--               route and the message again with the same rules as
--               @domain/app-errors (private.scrub_error_text: query
--               strings, emails, UUIDs, keys and tokens, IPv4 addresses, and
--               every run of six digits or more, a phone number as it is
--               written among them; a word cut at the thousandth character),
--               cuts them to 200 and 300 characters, drops a digest or
--               release not of their shape, and refuses an unknown kind
--               (22023). The same error in the same hour raises its row's
--               count. A new row an hour is taken only while the hour has
--               fewer than 200 (under a lock per hour, so two at once can't
--               pass it); past that, the hour's one "overflow" row counts
--               the rest. So a flood keeps at most 201 rows an hour.
--   the job     app-errors, daily at 04:29 UTC: private.app_errors_tick
--               deletes the rows of an hour more than 30 days ago. Pure SQL,
--               with no pg_net and no Vault secret. Off locally and in CI
--               (supabase/seed.sql).
--
-- The message is scrubbed twice, in TypeScript and here, as defence in
-- depth: this function takes the secret key's word for nothing it keeps.
-- What no rule can see stays: a name in a message. The app's own messages
-- name nobody.
--
-- Before this reaches a project, the call answers PGRST202, and the server
-- writes nothing for a minute and tries again.

------------------------------------------------------------------------------
-- 1. The table

create table private.app_errors (
  id bigint generated always as identity primary key,
  -- The hour it happened in (UTC), and its fingerprint in that hour.
  in_hour timestamptz not null,
  fingerprint text not null check (fingerprint ~ '^([0-9a-f]{64}|overflow)$'),
  kind text not null check (kind ~ '^[a-z][a-z-]{1,23}$'),
  route_path text not null check (char_length(route_path) between 1 and 200),
  message text not null check (char_length(message) <= 300),
  digest text check (digest ~ '^[A-Za-z0-9_-]{1,64}$'),
  release text check (release ~ '^[0-9a-f]{7,40}$'),
  count integer not null default 1 check (count >= 1),
  first_at timestamptz not null,
  last_at timestamptz not null,
  check (first_at <= last_at),
  constraint app_errors_once_an_hour unique (in_hour, fingerprint)
);

alter table private.app_errors enable row level security;
revoke all on private.app_errors from public, anon, authenticated, service_role;

comment on table private.app_errors is
  'The error log, server side (closing the pilot, PR 12): one row per error an hour, its kind, the route''s pattern, its message cut to 300 characters and scrubbed of anything that says who, the first digest, the release (short commit) and how many times. Never a query string, a body, a header, a user or a business. Written only by public.note_app_error (service_role), at most 200 rows an hour and one overflow row counting the rest; kept 30 days (the job app-errors). No privilege for anyone: read in the dashboard''s SQL editor.';

------------------------------------------------------------------------------
-- 2. The scrubbing

-- The text with nothing in it that says who, as scrubErrorText in
-- @domain/app-errors does it, rule for rule and in the same order: only the
-- first 1000 characters are read, a word cut there dropped; every control
-- character and space of another kind a space, every dash '-' (the maqaf
-- and the hyphenation point too), and what is drawn as nothing (direction
-- marks, zero-width spaces, a soft hyphen) gone, then every run of spaces
-- one, so no number hides behind many spaces or blank lines; then a query
-- string after a path, emails, UUIDs, a run of 24 or more letters, digits,
-- _ and - that has a digit (a key or token), IPv4 addresses, and six digits
-- or more, also with up to three spaces, dots, commas, slashes, dashes,
-- underscores or brackets between them (not a colon, so a time stays), each
-- replaced; trimmed. Not cut. Running it again changes nothing, but for odd
-- shapes (an address with two @), which it cleans further. An IPv6 address,
-- an address written with %40, digits other than 0 to 9, and a number split
-- by another mark (a colon, a middle dot) stay.
create function private.scrub_error_text(raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  s text := coalesce(raw, '');
begin
  if char_length(s) > 1000 then
    s := regexp_replace(left(s, 1000), '[A-Za-z0-9@._%+-]+$', '');
  end if;
  s := regexp_replace(s,
    '[\u0001-\u001f\u007f-\u009f\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]',
    ' ', 'g');
  s := regexp_replace(s, '[\u05be\u2010-\u2015\u2027\u2212]', '-', 'g');
  s := regexp_replace(s,
    '[\u00ad\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]', '', 'g');
  s := regexp_replace(s, '[[:space:]]+', ' ', 'g');
  s := regexp_replace(s, '(/[^[:space:]?"''<>]*)\?[^[:space:]"''<>]*', '\1?…', 'g');
  s := regexp_replace(s,
    '[^[:space:]@<>()"'',;:]+@[^[:space:]@<>()"'',;:]+\.[^[:space:]@<>()"'',;:.]{2,}',
    '[email]', 'g');
  s := regexp_replace(s,
    '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}',
    '[id]', 'g');
  s := regexp_replace(s,
    '(?=[A-Za-z0-9_-]{24})[A-Za-z0-9_-]*[0-9][A-Za-z0-9_-]*', '[token]', 'g');
  s := regexp_replace(s, '[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}', '[ip]', 'g');
  s := regexp_replace(s, '\+?[0-9](?:[ ./(),_-]{0,3}[0-9]){5,}', '#', 'g');
  return btrim(s);
end;
$$;

comment on function private.scrub_error_text(text) is
  'The text with nothing in it that says who, as scrubErrorText in @domain/app-errors: spaces made one first, then query strings, emails, UUIDs, keys and tokens, IPv4 addresses and every run of six digits or more, also with spaces, dots, commas, slashes, dashes, underscores or brackets between them (a phone number as it is written, an ID, an account, a code, a date), replaced; only the first 1000 characters read. Not cut. For public.note_app_error (closing the pilot, PR 12).';

------------------------------------------------------------------------------
-- 3. The write

create function public.note_app_error(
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
  -- New rows an hour; past them, the hour's overflow row counts the rest.
  hourly_rows constant integer := 200;
  given_kind text := lower(btrim(coalesce(note_app_error.kind, '')));
  given_route text;
  given_message text;
  given_digest text := nullif(btrim(coalesce(note_app_error.digest, '')), '');
  given_release text := lower(nullif(btrim(coalesce(note_app_error.release, '')), ''));
  seen_at timestamptz := coalesce(note_app_error.at_time, now());
  this_hour timestamptz;
  this_print text;
  rows_now integer;
begin
  if given_kind !~ '^[a-z][a-z-]{1,23}$' or given_kind = 'overflow' then
    raise exception 'Unknown kind of error' using errcode = '22023';
  end if;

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

  -- A new row: the hour's new rows are taken in turn, so the cap holds for
  -- two at once, and the first of the same error is looked for again.
  perform pg_advisory_xact_lock(
    hashtextextended('app_errors:' || extract(epoch from this_hour)::bigint::text, 0));

  update private.app_errors e
  set count = least(e.count, 2147483646) + 1,
    first_at = least(e.first_at, seen_at),
    last_at = greatest(e.last_at, seen_at),
    digest = coalesce(e.digest, given_digest)
  where e.in_hour = this_hour and e.fingerprint = this_print;
  if found then
    return;
  end if;

  select count(*)::integer into rows_now
  from private.app_errors e
  where e.in_hour = this_hour and e.fingerprint <> 'overflow';

  if rows_now >= hourly_rows then
    insert into private.app_errors as e
      (in_hour, fingerprint, kind, route_path, message, first_at, last_at)
    values (this_hour, 'overflow', 'overflow', '-', '', seen_at, seen_at)
    on conflict on constraint app_errors_once_an_hour do update
    set count = least(e.count, 2147483646) + 1,
      first_at = least(e.first_at, excluded.first_at),
      last_at = greatest(e.last_at, excluded.last_at);
    return;
  end if;

  -- Nobody else writes the hour's rows while the lock is held; the conflict
  -- clause is only so the count is never lost.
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
  'Writes one server error to the log (private.app_errors; closing the pilot, PR 12): its kind, the route''s pattern and its message, each scrubbed again (private.scrub_error_text) and cut to 200 and 300 characters, the digest and the release when of their shape. One row per error an hour, its count raised; at most 200 new rows an hour, then the hour''s overflow row counts the rest. 22023 for an unknown kind. service_role only (@db/app-errors, from instrumentation.ts).';

------------------------------------------------------------------------------
-- 4. The job: 30 days

-- Deletes the rows of an hour more than 30 days before at_time; answers how
-- many went.
create function private.app_errors_tick(at_time timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  gone integer;
begin
  delete from private.app_errors e
  where e.in_hour < app_errors_tick.at_time - interval '30 days';
  get diagnostics gone = row_count;
  return gone;
end;
$$;

comment on function private.app_errors_tick(timestamptz) is
  'The job app-errors (daily at 04:29 UTC): deletes the error log''s rows of an hour more than 30 days ago (closing the pilot, PR 12). Pure SQL.';

select cron.schedule('app-errors', '29 4 * * *', $$select private.app_errors_tick()$$);

------------------------------------------------------------------------------
-- Who may call what

-- The secret key's alone (@db/app-errors).
revoke execute on function public.note_app_error(text, text, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.note_app_error(text, text, text, text, text, timestamptz)
  to service_role;
-- Inside the write, as its owner, and the tests.
revoke execute on function private.scrub_error_text(text)
  from public, anon, authenticated, service_role;
-- The job's, as taking orders': run by the scheduler as the owner, and by
-- the tests.
revoke execute on function private.app_errors_tick(timestamptz)
  from public, anon, authenticated, service_role;
