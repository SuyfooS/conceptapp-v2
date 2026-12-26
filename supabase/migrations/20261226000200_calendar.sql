-- The events calendar ("יומן אירועים"), part 2 of 2
-- (docs/agent/plans/calendar-plan.md; asked for on 26 December 2026): the
-- business's events, who sees each, and their reminders.
--
--   module      on in every template and business, the demos included. No
--               tab: the bar is full (MAX_MODULE_NAV), so it opens from Today,
--               the side menu and its own address.
--   keys        calendar.view (managers and workers by default) sees the
--               calendar; calendar.edit (managers by default, requires the
--               view) adds and changes the business's events. Owners always,
--               accountants never.
--   events      public.calendar_events: a day and maybe a time, or whole days;
--               once, or every week, month or year. Dates and times are the
--               business's own clock, never instants, so an event at 10:00
--               stays at 10:00 across a clock change. Monthly from the 31st
--               falls on a shorter month's last day.
--   who sees    `audience`: 'team' everyone with calendar.view; 'managers'
--               whoever holds calendar.edit; 'people' the people named, and
--               whoever holds calendar.edit; 'me' its maker alone, never an
--               owner, the ConceptApp team or a view session. Anyone with
--               calendar.view keeps events of their own ('me'); the rest take
--               calendar.edit.
--   writes      under the person's own session, as a member
--               (private.calendar_member: never a view session), each
--               logged but for 'me', which leaves no trace in the log.
--   removing    marks it removed; whoever removed it brings it back within
--               10 minutes, with the reminders it had. A day later the
--               minute job deletes it for good, its words with it.
--   reminders   up to three before each occurrence, written once by the
--               minute job (private.run_calendar_reminders) through
--               private.notify, to those who see the event, so each person's
--               choices and quiet hours apply. A minute job that missed its
--               runs tells up to an hour late, never more. A demo business
--               gets none, as with every reminder. Removing an event settles
--               the lines already written; changing when it is settles those
--               still ahead and tells again if one is due; changing who it is
--               for settles those of whoever it left; a new name is put in.
--
-- Replaced, each its newest body plus only the change named:
-- private.notification_kind_groups and private.notification_groups (the
-- kind and its group `calendar`, last), private.notifications_tick (the
-- calendar's reminders after the others), private.log_perm (calendar.* to
-- calendar.edit), private.settings_perm (the module's own edit),
-- public.hidden_from (calendar.view, so an event names nobody
-- who doesn't see the calendar) and public.reset_demo_business (the samples).

------------------------------------------------------------------------------
-- 1. The module, on

update public.templates t
set version = t.version + 1,
  definition = jsonb_set(
    t.definition, '{modules,calendar}',
    jsonb_build_object('enabled', true, 'settings', '{}'::jsonb)
  )
where (t.definition #>> '{modules,calendar,enabled}')::boolean is distinct from true;

insert into public.business_modules (business_id, module_key, enabled)
select b.id, 'calendar'::public.module_key, true from public.businesses b
on conflict (business_id, module_key) do nothing;

------------------------------------------------------------------------------
-- 2. The area and its keys

-- 20261220000200_assistant.sql's list, with the calendar.
alter table public.permission_keys
  drop constraint permission_keys_area_check,
  add constraint permission_keys_area_check check (
    area in (
      'scheduling', 'time_clock', 'lists', 'chat', 'order_taking', 'team', 'manage',
      'reservations', 'storefront', 'employee_files', 'insights', 'assistant', 'calendar'
    )
  );

-- modules/calendar/manifest.ts declares the same
-- (modules/permissions.db.test.ts keeps the two equal).
insert into public.permission_keys (key, module_key, area, default_roles, by_owner, requires, settable)
values
  ('calendar.view', 'calendar', 'calendar', '{manager,worker}'::public.member_role[], false, null, true),
  ('calendar.edit', 'calendar', 'calendar', '{manager}'::public.member_role[], false, 'calendar.view', true);

------------------------------------------------------------------------------
-- 3. The events

-- The reminders an event may have, in minutes before it: at the time, half
-- an hour, an hour, a day, a week, 30 days (@domain/calendar's
-- REMINDER_CHOICES).
create function private.calendar_reminder_choices()
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select array[0, 30, 60, 1440, 10080, 43200]
$$;

revoke execute on function private.calendar_reminder_choices() from public, anon, authenticated;

create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120 and title = btrim(title)),
  note text check (note is null or char_length(note) between 1 and 1000),
  place text check (place is null or char_length(place) between 1 and 120),
  -- On the business's clock. No starts_at: the whole day, or days.
  starts_on date not null,
  ends_on date not null,
  starts_at time,
  -- At or before starts_at: past midnight, the next day.
  ends_at time,
  repeats text not null default 'none' check (repeats in ('none', 'weekly', 'monthly', 'yearly')),
  repeats_until date,
  audience text not null check (audience in ('team', 'managers', 'people', 'me')),
  -- Who it is for when 'people': the business's staff when it was saved.
  people uuid[] not null default '{}',
  remind_before integer[] not null default '{}',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  constraint calendar_events_days check (
    starts_on between date '2020-01-01' and date '2100-12-31'
    and ends_on - starts_on between 0 and 60
    and (starts_at is null or ends_on = starts_on)
    and (ends_at is null or starts_at is not null)
  ),
  -- An occurrence ends before the next begins.
  constraint calendar_events_repeats check (
    case repeats
      when 'none' then repeats_until is null
      when 'weekly' then ends_on - starts_on < 7
      when 'monthly' then ends_on - starts_on < 28
      else true
    end
    and (repeats_until is null or repeats_until between starts_on and date '2100-12-31')
  ),
  constraint calendar_events_people check (
    (audience = 'people') = (cardinality(people) > 0) and cardinality(people) <= 100
  ),
  constraint calendar_events_reminders check (
    cardinality(remind_before) <= 3
    and remind_before <@ private.calendar_reminder_choices()
    and (starts_at is not null or not remind_before && array[30, 60])
  )
);

create index calendar_events_business_idx
  on public.calendar_events (business_id, starts_on);
-- What the minute job reads.
create index calendar_events_reminders_idx
  on public.calendar_events (business_id)
  where removed_at is null and remind_before <> '{}';
-- What it deletes for good.
create index calendar_events_removed_idx
  on public.calendar_events (removed_at) where removed_at is not null;
create index calendar_events_created_by_idx on public.calendar_events (created_by);
create index calendar_events_removed_by_idx on public.calendar_events (removed_by);

alter table public.calendar_events enable row level security;
revoke all on public.calendar_events from anon, authenticated, service_role;
grant select on public.calendar_events to authenticated;

create policy "calendar_events: whoever each is for"
  on public.calendar_events for select to authenticated
  using (
    removed_at is null
    and private.module_enabled(business_id, 'calendar')
    and business_id in (select private.businesses_holding('calendar.view'))
    and case audience
      when 'team' then true
      when 'me' then created_by = (select auth.uid())
      else business_id in (select private.businesses_holding('calendar.edit'))
        or (audience = 'people' and (select auth.uid()) = any (people))
    end
  );

------------------------------------------------------------------------------
-- 4. When it happens

-- The days an event that starts on `starts_on` begins on, from `from_day` to
-- `to_day`, both included. Monthly and yearly count from the first day each
-- time, so the 31st comes back after a shorter month.
create function private.calendar_days(
  starts_on date, repeats text, repeats_until date, from_day date, to_day date
)
returns setof date
language sql
immutable
set search_path = ''
as $$
  select d.day
  from (
    select starts_on as day where repeats = 'none'
    union all
    select starts_on + 7 * n
    from generate_series(
      greatest(0, (from_day - starts_on) / 7),
      greatest(-1, (to_day - starts_on) / 7)
    ) as n
    where repeats = 'weekly'
    union all
    select (starts_on + make_interval(months => n * step.months))::date
    from (select case repeats when 'monthly' then 1 when 'yearly' then 12 end as months) step
    cross join lateral (
      select (extract(year from from_day) - extract(year from starts_on))::integer * 12
          + (extract(month from from_day) - extract(month from starts_on))::integer as lo,
        (extract(year from to_day) - extract(year from starts_on))::integer * 12
          + (extract(month from to_day) - extract(month from starts_on))::integer as hi
    ) away
    cross join lateral generate_series(
      greatest(0, away.lo / step.months), greatest(-1, away.hi / step.months)
    ) as n
    where step.months is not null
  ) d
  where d.day between from_day and to_day
    and d.day >= starts_on
    and (repeats_until is null or d.day <= repeats_until)
$$;

revoke execute on function private.calendar_days(date, text, date, date, date) from public, anon;
grant execute on function private.calendar_days(date, text, date, date, date) to authenticated;

-- Every occurrence of the business's events that touches the days from
-- `from_day` to `to_day` (at most 62), as the caller may see them (the
-- policy above: the caller's own rights). `on_day` is the occurrence's first day.
create function public.calendar_range(business uuid, from_day date, to_day date)
returns table (
  event_id uuid, on_day date, last_day date, title text, place text,
  starts_at time, ends_at time, repeats text, audience text, reminds boolean
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if from_day is null or to_day is null or to_day < from_day or to_day - from_day > 61 then
    raise exception 'A range of 1 to 62 days' using errcode = '22023';
  end if;
  return query
    select e.id, d.day, d.day + (e.ends_on - e.starts_on), e.title, e.place,
      e.starts_at, e.ends_at, e.repeats, e.audience, cardinality(e.remind_before) > 0
    from public.calendar_events e
    cross join lateral private.calendar_days(
      e.starts_on, e.repeats, e.repeats_until,
      from_day - (e.ends_on - e.starts_on), to_day
    ) as d (day)
    where e.business_id = business
      -- What can't touch these days isn't expanded.
      and e.starts_on <= to_day
      and (e.repeats <> 'none' or e.ends_on >= from_day)
    order by d.day, e.starts_at nulls first, e.title, e.id;
end;
$$;

revoke execute on function public.calendar_range(uuid, date, date) from public, anon;
grant execute on function public.calendar_range(uuid, date, date) to authenticated;

------------------------------------------------------------------------------
-- 5. Writing

-- The caller is an active member of the business who sees its calendar, with
-- the module on. Never a view session (private.businesses_holding counts
-- one; this doesn't).
create function private.calendar_member(business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.module_enabled(business, 'calendar')
    and private.has_perm(business, 'calendar.view')
$$;

revoke execute on function private.calendar_member(uuid) from public, anon, authenticated;

-- The caller may change this event: their own 'me', or any other with
-- calendar.edit.
create function private.changes_calendar_event(e public.calendar_events)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.calendar_member(e.business_id)
    and case e.audience
      when 'me' then coalesce(e.created_by = (select auth.uid()), false)
      else private.has_perm(e.business_id, 'calendar.edit')
    end
$$;

revoke execute on function private.changes_calendar_event(public.calendar_events)
  from public, anon, authenticated;

-- Whom an event's reminders are for: the active people of the business who
-- are in its audience (private.notify then leaves out who doesn't hold the
-- calendar).
create function private.calendar_told(e public.calendar_events)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(m.user_id), '{}'::uuid[])
  from public.memberships m
  where m.business_id = e.business_id
    and m.active
    and case e.audience
      when 'team' then true
      when 'managers' then private.holds_perm(m.business_id, m.user_id, 'calendar.edit')
      when 'people' then m.user_id = any (e.people)
      else m.user_id = e.created_by
    end
$$;

revoke execute on function private.calendar_told(public.calendar_events)
  from public, anon, authenticated;

-- The lines already written about an event, settled: nothing of them goes to
-- a phone any more. `keep` names people whose lines stay. With `ahead`, only
-- lines of today's times and later ones, which let go of their key, so the
-- minute job tells again what is still due.
create function private.settle_calendar_event(
  event uuid, keep uuid[] default '{}', ahead boolean default false
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications n
  set read_at = coalesce(n.read_at, now()),
    resolved_at = now(),
    dedupe_key = case when ahead then null else n.dedupe_key end,
    push_state = case when n.push_state = 'queued' then 'skipped' else n.push_state end
  from public.calendar_events e
  join public.businesses b on b.id = e.business_id
  where e.id = event
    and n.business_id = e.business_id
    and n.kind = 'calendar.reminder'
    and n.dedupe_key like 'calendar:' || event::text || ':%'
    and n.resolved_at is null
    and n.user_id <> all (keep)
    and (not ahead or (n.params ->> 'on')::date >= (now() at time zone b.timezone)::date)
$$;

revoke execute on function private.settle_calendar_event(uuid, uuid[], boolean)
  from public, anon, authenticated;

create index notifications_calendar_open_idx
  on public.notifications (business_id)
  where kind = 'calendar.reminder' and resolved_at is null;

-- A row for the activity log, for all but a person's own ('me').
create function private.log_calendar_event(e public.calendar_events, what text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (business_id, actor_id, action, details)
  select e.business_id, (select auth.uid()), what,
    jsonb_build_object('event', e.id, 'title', e.title, 'on', e.starts_on)
  where e.audience <> 'me'
$$;

revoke execute on function private.log_calendar_event(public.calendar_events, text)
  from public, anon, authenticated;

-- What a line about an event is read with, and its push sent.
create function private.calendar_line_perm(audience text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when audience = 'managers' then 'calendar.edit' else 'calendar.view' end
$$;

revoke execute on function private.calendar_line_perm(text) from public, anon, authenticated;

-- Refuses one event too many: 5,000 of the business's, and 500 a person
-- keeps to themselves, counted apart, since nobody else sees or deletes those.
create function private.calendar_has_room(business uuid, audience text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  own boolean := audience = 'me';
  kept integer;
begin
  select count(*) into kept
  from public.calendar_events e
  where e.business_id = business
    and (e.audience = 'me') = own
    and (not own or e.created_by = (select auth.uid()));
  if kept >= (case when own then 500 else 5000 end) then
    raise exception 'The calendar is full' using errcode = '54000', hint = 'full';
  end if;
end;
$$;

revoke execute on function private.calendar_has_room(uuid, text) from public, anon, authenticated;

-- Adds an event (`event` null) or saves one whole. `seen` is the updated_at
-- the screen was drawn from: an event changed since is refused (55000,
-- 'changed'), so an old screen never writes over a newer change.
-- Refusals: 42501; 22023 with what is wrong as the hint (or the table's own
-- 23514); 54000 'full'; P0002 for one gone.
create function public.save_calendar_event(
  business uuid,
  event uuid,
  title text,
  starts_on date,
  ends_on date,
  starts_at time,
  ends_at time,
  audience text,
  note text default null,
  place text default null,
  repeats text default 'none',
  repeats_until date default null,
  people uuid[] default '{}',
  remind_before integer[] default '{}',
  seen timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  old public.calendar_events%rowtype;
  saved public.calendar_events%rowtype;
  named uuid[] := '{}'::uuid[];
  before integer[];
begin
  if not private.calendar_member(business) then
    raise exception 'Not allowed to use this business''s calendar' using errcode = '42501';
  end if;
  if audience is null or audience not in ('team', 'managers', 'people', 'me') then
    raise exception 'Unknown audience' using errcode = '22023', hint = 'audience';
  end if;
  if audience <> 'me' and not private.has_perm(business, 'calendar.edit') then
    raise exception 'Not allowed to add the business''s events' using errcode = '42501';
  end if;

  if audience = 'people' then
    select coalesce(array_agg(m.user_id order by m.user_id), '{}'::uuid[]) into named
    from public.memberships m
    where m.business_id = business
      and m.active
      and private.is_staff_role(m.role)
      and m.user_id = any (people);
    if cardinality(named) = 0 then
      raise exception 'Nobody on the staff was named' using errcode = '22023', hint = 'people';
    end if;
  end if;
  select coalesce(array_agg(distinct r.minutes order by r.minutes), '{}'::integer[]) into before
  from unnest(remind_before) as r (minutes);

  -- One write at a time per business, so the counts below hold. The business
  -- before its event, as the demo's reset takes them.
  perform 1 from public.businesses b where b.id = business for no key update;

  if event is null then
    perform private.calendar_has_room(business, audience);
    insert into public.calendar_events (
      business_id, title, note, place, starts_on, ends_on, starts_at, ends_at,
      repeats, repeats_until, audience, people, remind_before, created_by
    )
    values (
      business, btrim(title), nullif(btrim(note), ''), nullif(btrim(place), ''),
      starts_on, ends_on, starts_at, ends_at,
      repeats, repeats_until, audience, named, before, me
    )
    returning * into saved;
    perform private.log_calendar_event(saved, 'calendar.add');
    return saved.id;
  end if;

  select * into old
  from public.calendar_events e
  where e.id = event and e.business_id = business and e.removed_at is null
  for update;
  -- Someone else's own is as unknown as one that isn't there.
  if not found or (old.audience = 'me' and old.created_by is distinct from me) then
    raise exception 'No such event' using errcode = 'P0002';
  end if;
  if not private.changes_calendar_event(old) then
    raise exception 'Not allowed to change this event' using errcode = '42501';
  end if;
  if audience = 'me' and old.created_by is distinct from me then
    raise exception 'Only its maker keeps an event to themselves'
      using errcode = '22023', hint = 'audience';
  end if;
  if seen is not null and seen <> old.updated_at then
    raise exception 'The event changed meanwhile' using errcode = '55000', hint = 'changed';
  end if;

  if (audience = 'me') <> (old.audience = 'me') then
    perform private.calendar_has_room(business, audience);
  end if;

  update public.calendar_events e
  set title = btrim(save_calendar_event.title),
    note = nullif(btrim(save_calendar_event.note), ''),
    place = nullif(btrim(save_calendar_event.place), ''),
    starts_on = save_calendar_event.starts_on,
    ends_on = save_calendar_event.ends_on,
    starts_at = save_calendar_event.starts_at,
    ends_at = save_calendar_event.ends_at,
    repeats = save_calendar_event.repeats,
    repeats_until = save_calendar_event.repeats_until,
    audience = save_calendar_event.audience,
    people = named,
    remind_before = before,
    updated_at = clock_timestamp()
  where e.id = event
  returning * into saved;

  if (old.starts_on, old.starts_at, old.repeats, old.repeats_until)
    is distinct from (saved.starts_on, saved.starts_at, saved.repeats, saved.repeats_until)
  then
    perform private.settle_calendar_event(event, ahead => true);
  else
    perform private.settle_calendar_event(event, private.calendar_told(saved), ahead => true);
    update public.notifications n
    set params = jsonb_set(n.params, '{title}', to_jsonb(saved.title)),
      audience_perm = private.calendar_line_perm(saved.audience)
    where n.business_id = business
      and n.kind = 'calendar.reminder'
      and n.resolved_at is null
      and n.dedupe_key like 'calendar:' || event::text || ':%';
  end if;
  -- Taken to oneself, the log says it left the business's calendar.
  if old.audience <> 'me' then
    if saved.audience = 'me' then
      perform private.log_calendar_event(old, 'calendar.remove');
    else
      perform private.log_calendar_event(saved, 'calendar.change');
    end if;
  else
    perform private.log_calendar_event(saved, 'calendar.add');
  end if;
  return event;
end;
$$;

-- Removes an event, every time it repeats. Its remover brings it back
-- within 10 minutes (public.restore_calendar_event).
create function public.remove_calendar_event(event uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid := (select c.business_id from public.calendar_events c where c.id = event);
  e public.calendar_events%rowtype;
begin
  if business is null or not private.calendar_member(business) then
    raise exception 'Not allowed to remove this event' using errcode = '42501';
  end if;
  perform 1 from public.businesses b where b.id = business for no key update;
  select * into e from public.calendar_events c
  where c.id = event and c.removed_at is null
  for update;
  if not found or not private.changes_calendar_event(e) then
    raise exception 'Not allowed to remove this event' using errcode = '42501';
  end if;
  update public.calendar_events c
  set removed_at = now(), removed_by = (select auth.uid())
  where c.id = event;
  perform private.settle_calendar_event(event);
  perform private.log_calendar_event(e, 'calendar.remove');
end;
$$;

create function public.restore_calendar_event(event uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid := (select c.business_id from public.calendar_events c where c.id = event);
  e public.calendar_events%rowtype;
begin
  if business is null or not private.calendar_member(business) then
    raise exception 'Not allowed to bring this event back' using errcode = '42501';
  end if;
  perform 1 from public.businesses b where b.id = business for no key update;
  select * into e from public.calendar_events c where c.id = event for update;
  if not found
    or not private.changes_calendar_event(e)
    or (e.removed_at is not null and e.removed_by is distinct from (select auth.uid()))
  then
    raise exception 'Not allowed to bring this event back' using errcode = '42501';
  end if;
  if e.removed_at is null then
    return;
  end if;
  if e.removed_at < now() - interval '10 minutes' then
    raise exception 'Too late to bring it back' using errcode = '55000', hint = 'too_late';
  end if;
  update public.calendar_events c
  set removed_at = null, removed_by = null, updated_at = clock_timestamp()
  where c.id = event;
  -- The lines the removal settled, as they were: `resolved_at` is its moment.
  update public.notifications n
  set resolved_at = null,
    read_at = nullif(n.read_at, e.removed_at),
    push_state = case
      when n.push_state = 'skipped' and n.read_at = e.removed_at
        and n.push_after is not null and n.push_before > now()
      then 'queued' else n.push_state
    end
  where n.business_id = business
    and n.kind = 'calendar.reminder'
    and n.dedupe_key like 'calendar:' || event::text || ':%'
    and n.resolved_at = e.removed_at;
  perform private.log_calendar_event(e, 'calendar.restore');
end;
$$;

revoke execute on function public.save_calendar_event(
  uuid, uuid, text, date, date, time, time, text, text, text, text, date, uuid[], integer[],
  timestamptz
) from public, anon;
grant execute on function public.save_calendar_event(
  uuid, uuid, text, date, date, time, time, text, text, text, text, date, uuid[], integer[],
  timestamptz
) to authenticated;
revoke execute on function public.remove_calendar_event(uuid) from public, anon;
grant execute on function public.remove_calendar_event(uuid) to authenticated;
revoke execute on function public.restore_calendar_event(uuid) from public, anon;
grant execute on function public.restore_calendar_event(uuid) to authenticated;

------------------------------------------------------------------------------
-- 6. Reminders

-- Each reminder due by `at_time` and within the hour before it, once
-- (its dedupe key: the event, the day, the time and how long before). Counted on the
-- business's clock: a day before 10:00 is 10:00 the day before, across a
-- clock change too. An event of whole days counts from 09:00 on its first
-- (@domain/calendar's ALL_DAY_REMINDER_AT). Returns how many lines it wrote.
create function private.run_calendar_reminders(
  at_time timestamptz default now(),
  for_business uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  due record;
  told uuid[];
  key text;
  written integer := 0;
begin
  delete from public.calendar_events e
  where e.removed_at < now() - interval '1 day'
    and (for_business is null or e.business_id = for_business);

  for due in
    select e.id, e.business_id, e.title, e.starts_at, e.audience, e.updated_at,
      d.day, r.minutes,
      (d.day + coalesce(e.starts_at, time '09:00')) at time zone b.timezone as moment
    from public.calendar_events e
    join public.businesses b on b.id = e.business_id
    cross join lateral unnest(e.remind_before) as r (minutes)
    cross join lateral (
      select (at_time at time zone b.timezone) + make_interval(mins => r.minutes) as target
    ) near
    cross join lateral private.calendar_days(
      e.starts_on, e.repeats, e.repeats_until,
      near.target::date - 1, near.target::date + 1
    ) as d (day)
    cross join lateral (
      -- Minutes are counted back from the moment itself, days on the clock.
      select case
        when r.minutes < 1440
          then (d.day + coalesce(e.starts_at, time '09:00')) at time zone b.timezone
            - make_interval(mins => r.minutes)
        else (d.day + coalesce(e.starts_at, time '09:00') - make_interval(mins => r.minutes))
          at time zone b.timezone
      end as remind_at
    ) w
    where e.removed_at is null
      and e.remind_before <> '{}'
      -- Over long ago, or further than any reminder reaches: not expanded.
      and e.starts_on <= at_time::date + 32
      and (e.repeats <> 'none' or e.starts_on >= at_time::date - 2)
      and (e.repeats_until is null or e.repeats_until >= at_time::date - 2)
      and (for_business is null or e.business_id = for_business)
      and w.remind_at <= at_time
      and w.remind_at > at_time - interval '1 hour'
      and private.module_enabled(e.business_id, 'calendar')
      and private.module_enabled(e.business_id, 'notifications')
      and not exists (
        select 1 from private.demo_businesses demo where demo.business_id = e.business_id
      )
    order by e.business_id, e.id, d.day, r.minutes desc
  loop
    begin
      key := 'calendar:' || due.id::text || ':'
        || to_char(due.day + coalesce(due.starts_at, time '00:00'), 'YYYY-MM-DD"T"HH24:MI')
        || ':' || due.minutes::text;
      -- Held until this commits: a removal or a change under way finishes
      -- first, and one after it settles what this writes.
      select private.calendar_told(e) into told
      from public.calendar_events e
      where e.id = due.id and e.removed_at is null and e.updated_at = due.updated_at
      for share skip locked;
      if not found then
        continue;
      end if;
      told := private.without_line(due.business_id, told, key);
      if cardinality(told) > 0 then
        written := written + private.notify(
          due.business_id, told, 'calendar.reminder'::text,
          jsonb_build_object(
            'event', due.id, 'title', due.title, 'on', due.day,
            'at', to_char(due.starts_at, 'HH24:MI')
          ),
          null::uuid, 'calendar'::public.module_key, 'worker'::public.member_role,
          key,
          realert => false,
          push_until => due.moment
            + case when due.starts_at is null then interval '12 hours' else interval '1 hour' end,
          at_time => at_time,
          holders_of => private.calendar_line_perm(due.audience)
        );
      end if;
    exception when others then
      raise warning 'A calendar reminder of business % did not run: %', due.business_id, sqlerrm;
    end;
  end loop;
  return written;
end;
$$;

revoke execute on function private.run_calendar_reminders(timestamptz, uuid)
  from public, anon, authenticated;

------------------------------------------------------------------------------
-- 7. What the other parts read: the notifications' group, the minute job and
--    the log's area

create or replace function private.notification_kind_groups()
 RETURNS TABLE(kind_key text, group_key text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $$
  values
    ('schedule.published'::text, 'schedule'::text),
    ('schedule.changed', 'schedule'),
    ('schedule.unfilled', 'approvals'),
    ('swap.offered', 'swaps'),
    ('swap.taken', 'swaps'),
    ('swap.waiting', 'approvals'),
    ('swap.cancelled', 'swaps'),
    ('swap.approved', 'swaps'),
    ('swap.declined', 'swaps'),
    ('swap.removed', 'swaps'),
    ('swap.reopened', 'swaps'),
    ('clock.confirm', 'approvals'),
    ('team.joined', 'team'),
    ('availability.due', 'schedule'),
    ('availability.missing', 'approvals'),
    ('clock.open', 'clock'),
    ('clock.overdue', 'approvals'),
    ('lists.sent', 'lists'),
    ('lists.finished', 'lists'),
    ('lists.passed', 'lists'),
    ('lists.due', 'lists'),
    ('lists.late', 'lists'),
    ('lists.late_team', 'lists'),
    ('lists.late_owner', 'lists'),
    ('lists.out_of_range', 'lists'),
    ('access.pay_granted', null::text),
    ('pay.wage_set', null::text),
    ('pay.after_close', null::text),
    ('pay.month_due', null::text),
    ('chat.direct', 'chat'),
    ('chat.group', 'chat'),
    ('chat.announcement', 'chat'),
    ('documents.received', 'documents'),
    ('documents.sent', 'documents'),
    ('documents.to_confirm', 'documents'),
    ('role.changed', null::text),
    ('order.ready', 'orders'),
    ('order.unseen', 'orders'),
    ('calendar.reminder', 'calendar'),
    ('push.test', null::text)
$$
;

create or replace function private.notification_groups()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $$
  select array[
    'schedule', 'swaps', 'clock', 'approvals', 'team', 'lists', 'chat', 'documents',
    'orders', 'calendar'
  ]::text[]
$$
;

create or replace function private.notifications_tick()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  app_url text;
  cron_key text;
begin
  begin
    perform private.run_reminders(now());
  exception when others then
    raise warning 'Reminders did not run: %', sqlerrm;
  end;
  begin
    perform private.run_order_notices(now());
  exception when others then
    raise warning 'Order notices did not run: %', sqlerrm;
  end;
  begin
    perform private.run_calendar_reminders(now());
  exception when others then
    raise warning 'Calendar reminders did not run: %', sqlerrm;
  end;

  if not exists (
      select 1 from public.notifications n
      where n.push_state = 'queued' and n.push_after <= now()
    )
    and not exists (
      select 1
      from public.push_deliveries d
      join public.notifications n on n.id = d.notification_id
      where d.state = 'queued'
        and d.next_at <= now()
        and not private.push_held_in(n.business_id, n.user_id, n.kind, now())
    )
    and not exists (
      select 1 from public.push_deliveries d
      where d.state = 'sending' and d.claimed_at < now() - interval '5 minutes'
    )
  then
    return;
  end if;

  select v.decrypted_secret into app_url
  from vault.decrypted_secrets v where v.name = 'app_url';
  select v.decrypted_secret into cron_key
  from vault.decrypted_secrets v where v.name = 'cron_secret';
  if app_url is null or cron_key is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(app_url, '/') || '/cron/notifications',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || cron_key,
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 5000
  );
end;
$$
;

create or replace function private.log_perm(what text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $$
  select case
    when what ~ '^clock\.' then 'clock.edit'::text
    when what ~ '^(schedule|swap|availability)\.' then 'schedule.edit'::text
    when what ~ '^lists\.' then 'lists.manage'::text
    when what ~ '^(invite|member|team|profile)\.' then 'team.view'::text
    when what ~ '^chat\.' then 'chat.moderate'::text
    when what ~ '^(menu|order)\.' then 'order_taking.edit'::text
    when what ~ '^calendar\.' then 'calendar.edit'::text
    when what ~ '^(module|business|departments|wording|role|permission|view_as)\.'
      then 'manage.view'::text
  end
$$
;

create or replace function private.settings_perm(module public.module_key)
returns text
language sql
stable
set search_path = ''
as $$
  select case module::text
    when 'scheduling' then 'schedule.edit'::text
    when 'time_clock' then 'clock.edit'::text
    when 'lists' then 'lists.manage'::text
    when 'chat' then 'chat.moderate'::text
    when 'order_taking' then 'order_taking.edit'::text
    when 'calendar' then 'calendar.edit'::text
  end
$$;

create or replace function public.hidden_from(business uuid)
returns table (user_id uuid, perm text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, k.key
  from public.memberships m
  cross join public.permission_keys k
  where m.business_id = business
    and m.active
    and m.role <> 'accountant'
    and k.key in (
      'scheduling.view', 'lists.view', 'chat.use', 'order_taking.view', 'calendar.view'
    )
    and (private.is_member(business) or private.is_viewing(business))
    and not private.holds_perm(business, m.user_id, k.key)
  order by m.user_id, k.key
$$;

------------------------------------------------------------------------------
-- 8. The demos' samples

-- A few events around the day a demo starts over, made by its owner: ones
-- that repeat, so the calendar is never empty however long after. For any
-- kind of business. Written straight, with no line and no log row.
create function private.seed_demo_calendar(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  maker uuid;
  today date;
begin
  begin
    select (now() at time zone b.timezone)::date into today
    from public.businesses b where b.id = business;
    select m.user_id into maker
    from public.memberships m
    where m.business_id = business and m.active and m.role = 'owner'
    order by m.user_id
    limit 1;
    insert into public.calendar_events (
      business_id, title, note, place, starts_on, ends_on, starts_at, ends_at,
      repeats, audience, remind_before, created_by
    )
    select business, x.title, x.note, x.place, x.day, x.day, x.starts_at, x.ends_at,
      x.repeats, x.audience, x.remind, maker
    from (
      values
        ('ישיבת צוות', 'עוברים על השבוע שהיה ועל מה שמתוכנן.', 'בעסק', today + 2,
          time '10:00', time '10:45', 'weekly', 'team', array[60]),
        ('ביקור של טכנאי המזגנים', null, null, today + 5,
          time '09:00', time '11:00', 'none', 'team', array[1440]),
        ('תשלום לספקים', null, null, (date_trunc('month', today) + interval '9 days')::date,
          null, null, 'monthly', 'managers', array[1440]),
        ('חידוש ביטוח העסק', 'לבקש הצעות מחיר לפני שמחדשים.', null, today + 24,
          null, null, 'yearly', 'managers', array[10080, 43200])
    ) as x (title, note, place, day, starts_at, ends_at, repeats, audience, remind);
  exception when others then
    raise warning 'The demo''s calendar was not written: %', sqlerrm;
  end;
end;
$$;

revoke execute on function private.seed_demo_calendar(uuid) from public, anon, authenticated;

create or replace function public.reset_demo_business(business uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  def jsonb;
begin
  select d.definition into def
  from private.demo_businesses d
  where d.business_id = business
  for update;
  if not found then
    raise exception 'Not a demo business: %', business using errcode = 'P0002';
  end if;

  -- Lock the business before the purge: a write already under way for it (a
  -- visitor's clock-in, anything that logs) finishes first, so the purge sees
  -- its rows, and a new one waits for the reset. The restrict keys then never
  -- meet a row the purge missed.
  perform 1 from public.businesses b where b.id = business for update;

  perform private.purge_business_records(business);
  delete from public.businesses b where b.id = business;

  insert into public.businesses (id, slug, name, accent, address, shabbat_city)
  values (
    business, def ->> 'slug', def ->> 'name', def ->> 'accent',
    def ->> 'address', def ->> 'shabbat_city'
  );
  perform public.apply_template(business, def ->> 'template');

  insert into public.memberships (business_id, user_id, role)
  select business, person.user_id, person.role
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text)
  join public.profiles p on p.id = person.user_id;

  insert into public.department_members (department_id, business_id, user_id)
  select distinct dep.id, business, person.user_id
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text, departments text[])
  join public.memberships m on m.business_id = business and m.user_id = person.user_id
  cross join lateral unnest(coalesce(person.departments, '{}'::text[])) as wanted (key)
  join public.departments dep
    on dep.business_id = business and dep.key = wanted.key and dep.archived_at is null;

  update public.profiles p
  set full_name = person.name, locale = 'he', avatar_path = null,
    bio = null, cover = null, address_form = null
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text)
  where p.id = person.user_id;

  update private.demo_businesses d
  set reset_at = now()
  where d.business_id = business;

  if coalesce((def ->> 'renews')::boolean, false) then
    perform private.renew_demo_schedule(business);
  end if;

  perform private.seed_demo_lists(business);
  perform private.seed_demo_pay(business);
  perform private.seed_demo_chat(business);
  perform private.seed_demo_order_taking(business);
  perform private.seed_demo_orders(business);
  perform private.seed_demo_files(business);
  perform private.seed_demo_history(business);
  perform private.seed_demo_past_shifts(business);
  perform private.seed_demo_past_orders(business);
  perform private.seed_demo_hours_departments(business);
  perform private.seed_demo_calendar(business);
end;
$$
;

-- The demos as they are now.
select private.seed_demo_calendar(d.business_id)
from private.demo_businesses d
join public.businesses b on b.id = d.business_id;
