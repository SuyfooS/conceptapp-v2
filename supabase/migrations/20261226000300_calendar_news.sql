-- The events calendar's news (docs/agent/plans/calendar-plan.md): a line to
-- those an event is for when its time changes or it is deleted, always, and
-- when it is added, if whoever adds it asks (public.tell_calendar_event).
-- Before this an event only reminded, so whoever had its reminder already
-- could come at the old hour.
--
--   lines     a person has one line of an event's news
--             ('calendar:<id>:news': added, moved) and one of its deletion
--             ('calendar:<id>:cancelled': cancelled, restored), each told
--             again in place. What is no longer so is settled first, for
--             whoever made the change too, so no phone hears the old hour.
--   who       private.calendar_told, but for whoever did it; of a move,
--             only those it was already for. Never of an event a person
--             keeps to themselves, nor of one with no time ahead.
--   ended     moved to the past, or a series ended early: cancelled.
--   undo      a deletion's push waits a minute. Undone, the news before it
--             is as it was, a line of the deletion nobody read and no phone
--             got goes, and the rest are told the event is back.
--
-- In a trigger, so 20261226000200_calendar.sql's writes stay as they are.
-- Replaced, its newest body plus the four kinds:
-- private.notification_kind_groups.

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
    ('calendar.added', 'calendar'),
    ('calendar.moved', 'calendar'),
    ('calendar.cancelled', 'calendar'),
    ('calendar.restored', 'calendar'),
    ('push.test', null::text)
$$
;


-- The next time an event begins, from now on, by its business's clock: null
-- when it has none.
create function private.calendar_next(e public.calendar_events)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select min(d.day)
  from public.businesses b
  cross join lateral (
    select greatest(e.starts_on, (now() at time zone b.timezone)::date) as first
  ) f
  cross join lateral private.calendar_days(
    e.starts_on, e.repeats, e.repeats_until, f.first, f.first + 400
  ) as d (day)
  where b.id = e.business_id
    and (e.starts_at is null or (d.day + e.starts_at) at time zone b.timezone > now())
$$;

revoke execute on function private.calendar_next(public.calendar_events)
  from public, anon, authenticated;

create function private.notify_calendar(
  e public.calendar_events, what text, people uuid[], again boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  day date := private.calendar_next(e);
begin
  if day is null or e.audience = 'me' then
    return;
  end if;
  perform private.notify(
    e.business_id, people, what,
    jsonb_build_object(
      'event', e.id, 'title', e.title, 'on', day,
      'at', to_char(e.starts_at, 'HH24:MI'), 'repeats', e.repeats
    ),
    (select auth.uid()), 'calendar'::public.module_key, 'worker'::public.member_role,
    'calendar:' || e.id::text
      || case when what in ('calendar.cancelled', 'calendar.restored') then ':cancelled' else ':news' end,
    realert => again,
    -- At least a quarter of an hour, so one cancelled as it begins is told.
    push_until => greatest(
      now() + interval '15 minutes',
      (select (day + coalesce(e.starts_at, time '23:59')) at time zone b.timezone
       from public.businesses b where b.id = e.business_id)
    ),
    holders_of => private.calendar_line_perm(e.audience)
  );
end;
$$;

revoke execute on function private.notify_calendar(public.calendar_events, text, uuid[], boolean)
  from public, anon, authenticated;

-- An event's open news, settled as of `at_time`, but for `keep`.
create function private.settle_calendar_news(
  e public.calendar_events, at_time timestamptz, keep uuid[] default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications n
  set resolved_at = at_time,
    read_at = coalesce(n.read_at, at_time),
    push_state = case when n.push_state = 'queued' then 'skipped' else n.push_state end
  where n.business_id = e.business_id
    and n.dedupe_key in ('calendar:' || e.id::text || ':news', 'calendar:' || e.id::text || ':cancelled')
    and n.resolved_at is null
    and n.user_id <> all (keep)
$$;

revoke execute on function private.settle_calendar_news(public.calendar_events, timestamptz, uuid[])
  from public, anon, authenticated;

create function private.calendar_news()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  news text := 'calendar:' || new.id::text || ':news';
  gone text := 'calendar:' || new.id::text || ':cancelled';
  told uuid[];
  had uuid[];
  was public.calendar_events := old;
begin
  if old.removed_at is null and new.removed_at is not null then
    perform private.settle_calendar_news(new, new.removed_at);
    perform private.notify_calendar(old, 'calendar.cancelled', private.calendar_told(old));
    update public.notifications n
    set push_after = greatest(n.push_after, now() + interval '1 minute')
    where n.business_id = new.business_id and n.dedupe_key = gone
      and n.kind = 'calendar.cancelled' and n.push_state = 'queued';
    return null;
  end if;

  if old.removed_at is not null then
    if new.removed_at is null then
      -- The news the deletion settled, as it was.
      update public.notifications n
      set resolved_at = null,
        read_at = nullif(n.read_at, old.removed_at),
        push_state = case
          when n.push_state = 'skipped' and n.read_at = old.removed_at
            and n.push_after is not null and n.push_before > now()
          then 'queued' else n.push_state
        end
      where n.business_id = new.business_id and n.dedupe_key = news
        and n.resolved_at = old.removed_at;
      delete from public.notifications n
      where n.business_id = new.business_id and n.dedupe_key = gone
        and n.kind = 'calendar.cancelled'
        and n.read_at is null and n.push_state not in ('sending', 'sent');
      select coalesce(array_agg(n.user_id), '{}'::uuid[]) into told
      from public.notifications n
      where n.business_id = new.business_id and n.dedupe_key = gone
        and n.kind = 'calendar.cancelled' and n.resolved_at is null;
      perform private.notify_calendar(new, 'calendar.restored', told);
    end if;
    return null;
  end if;

  -- Whoever it is no longer for: their news of it is over. The rest read its
  -- name as it is now.
  told := case when new.audience = 'me' then '{}'::uuid[] else private.calendar_told(new) end;
  perform private.settle_calendar_news(new, now(), told);
  update public.notifications n
  set params = jsonb_set(n.params, '{title}', to_jsonb(new.title)),
    audience_perm = private.calendar_line_perm(new.audience)
  where n.business_id = new.business_id and n.dedupe_key in (news, gone)
    and n.resolved_at is null;

  if old.audience = 'me' or new.audience = 'me' then
    return null;
  end if;
  had := private.calendar_told(old);
  select coalesce(array_agg(p.person), '{}'::uuid[]) into told
  from unnest(told) as p (person)
  where p.person = any (had);
  if private.calendar_next(new) is null then
    if private.calendar_next(old) is not null then
      perform private.settle_calendar_news(new, now());
      -- The time it had, by its name and to whom it is now.
      was.title := new.title;
      was.audience := new.audience;
      perform private.notify_calendar(was, 'calendar.cancelled', told);
    end if;
  elsif (old.starts_on, old.starts_at, old.repeats)
    is distinct from (new.starts_on, new.starts_at, new.repeats)
  then
    perform private.settle_calendar_news(new, now());
    perform private.notify_calendar(new, 'calendar.moved', told);
  end if;
  return null;
end;
$$;

revoke execute on function private.calendar_news() from public, anon, authenticated;

create trigger calendar_events_news
  after update on public.calendar_events
  for each row execute function private.calendar_news();

-- "להודיע על האירוע": tells those an event is for that it was added, once,
-- for whoever added it, as they add it.
create function public.tell_calendar_event(event uuid)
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
    raise exception 'Not allowed to tell of this event' using errcode = '42501';
  end if;
  -- The business before its event, as the other writes take them.
  perform 1 from public.businesses b where b.id = business for no key update;
  select * into e from public.calendar_events c
  where c.id = event and c.removed_at is null
    and c.created_by = (select auth.uid())
    and c.created_at > now() - interval '10 minutes'
  for share;
  if not found or e.audience = 'me' or not private.changes_calendar_event(e) then
    raise exception 'Not allowed to tell of this event' using errcode = '42501';
  end if;
  perform private.notify_calendar(e, 'calendar.added', private.calendar_told(e), again => false);
end;
$$;

revoke execute on function public.tell_calendar_event(uuid) from public, anon;
grant execute on function public.tell_calendar_event(uuid) to authenticated;
