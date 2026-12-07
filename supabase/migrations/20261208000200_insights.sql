-- Analytics ("נתונים"), part 2 of 2 (A1a of docs/agent/plans/analytics-plan.md):
-- the module, its key, and the four reads its first screen will draw. The
-- database alone, as the hiring file's H4 was: the screen comes in A1b.
--
--   module      off in every business, the demos included, until A1b brings
--               the screen and switches it on in every template and business
--               (a screen that only reads, closed to whoever doesn't hold the
--               key). No tab (nav: null in modules/insights/manifest.ts):
--               /insights, from Today and the management page.
--   key         insights.view, in its own area: owners always, managers by
--               default, settable per role on the roles screen (none or view),
--               accountants never (private.accountant_perms unchanged). Orel,
--               8 December 2026.
--   reads       four security-definer functions, each for a window of at most
--               93 local days of the business (its own time zone):
--                 insights_list_orders  per day and list that asks quantities:
--                                       the lists, the lines asked, the sum
--                                       asked (one JSON array)
--                 insights_list_items   the items asked most, at most eight
--                 insights_list_status  per day and list: on time, late, missed,
--                                       still open (one JSON array)
--                 insights_hours        per day: minutes worked as the clock
--                                       recorded them, and how many people
--               Each starts with private.insights_window, which refuses (42501)
--               anyone not holding insights.view there and the key that shows
--               the same rows one by one (lists.manage, clock.edit), a view
--               session as a role holding them included, and a business with
--               either module off; and refuses (22023) a window that runs backwards or past 93
--               days. They return counts only: no user ids, no names, no money.
--
-- Unchanged: the tables they read, their policies, the roles screen's writers
-- (public.set_role_permission and the named roles' own), and
-- private.settings_perm (the module has no settings, so nobody edits them).

------------------------------------------------------------------------------
-- 1. The module: off everywhere

-- A business made from now on gets its row from apply_template, which writes
-- one for every module key (off, as no template names it yet); every one
-- before, here.
insert into public.business_modules (business_id, module_key, enabled)
select b.id, 'insights'::public.module_key, false from public.businesses b
on conflict (business_id, module_key) do nothing;

------------------------------------------------------------------------------
-- 2. The area and its key

-- 20261126000200_employee_files.sql's list, with analytics.
alter table public.permission_keys
  drop constraint permission_keys_area_check,
  add constraint permission_keys_area_check check (
    area in (
      'scheduling', 'time_clock', 'lists', 'chat', 'order_taking', 'team', 'manage',
      'reservations', 'storefront', 'employee_files', 'insights'
    )
  );

-- modules/insights/manifest.ts declares the same
-- (modules/permissions.db.test.ts keeps the two equal).
insert into public.permission_keys (key, module_key, area, default_roles, by_owner, requires, settable)
values (
  'insights.view', 'insights', 'insights', '{manager}'::public.member_role[],
  false, null, true
);

------------------------------------------------------------------------------
------------------------------------------------------------------------------
-- 3. Who reads, and for how long

-- The business's time zone, once the caller may read one card of its
-- analytics for these local days: they hold insights.view there, and the key
-- that already shows them the same rows one by one in the card's own module
-- (the lists: lists.manage, which sees every list; the hours: clock.edit,
-- which sees and corrects everyone's), each as private.businesses_holding
-- answers it (a view session as a role holding it included); and both
-- modules are on. So the screen never shows a count of what its viewer
-- couldn't open themselves.
create function private.insights_window(
  business uuid, area public.module_key, area_key text, start_day date, end_day date
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz text;
begin
  if business is null
    or not exists (
      select 1 from private.businesses_holding('insights.view') as h (id) where h.id = business
    )
    or not exists (
      select 1 from private.businesses_holding(area_key) as h (id) where h.id = business
    )
    or not private.module_enabled(business, 'insights')
    or not private.module_enabled(business, area)
  then
    raise exception 'Not allowed to read this business''s analytics'
      using errcode = '42501';
  end if;
  if start_day is null or end_day is null or end_day < start_day or end_day - start_day > 92 then
    raise exception 'A window of 1 to 93 days, got % to %', start_day, end_day
      using errcode = '22023';
  end if;
  select b.timezone into tz from public.businesses b where b.id = business;
  return tz;
end;
$$;

------------------------------------------------------------------------------
-- 4. Orders: lists that ask quantities

-- Per local day (when the list opened) and list (its template, else its name,
-- for a list typed when sending): how many lists, how many lines asked for
-- something, and the sum asked. Cancelled lists are left out. One JSON array
-- of {day, list, name, lists, lines, quantity}, by day and list: PostgREST
-- cuts a function's rows at 1,000 (docs/measure.md), and 93 days of 20 lists
-- would pass it.
create function public.insights_list_orders(business uuid, start_day date, end_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  tz constant text :=
    private.insights_window(business, 'lists', 'lists.manage', start_day, end_day);
  result jsonb;
begin
  with picked as (
    select l.id,
      (l.opens_at at time zone tz)::date as day,
      coalesce(l.template_id::text, 'name:' || l.name) as list_key,
      coalesce(t.name, l.name) as list_name
    from public.lists l
    left join public.list_templates t
      on t.id = l.template_id and t.business_id = l.business_id
    where l.business_id = business
      and l.opens_at >= start_day::timestamp at time zone tz
      and l.opens_at < (end_day + 1)::timestamp at time zone tz
      and l.asks_quantities
      and l.status <> 'cancelled'
  ),
  counted as (
    select p.day,
      p.list_key,
      max(p.list_name) as list_name,
      count(distinct p.id)::integer as lists,
      (count(i.id) filter (where i.requested > 0))::integer as lines,
      coalesce(sum(i.requested) filter (where i.requested > 0), 0)::integer as quantity
    from picked p
    left join public.list_items i
      on i.list_id = p.id and i.business_id = business
    group by p.day, p.list_key
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', c.day, 'list', c.list_key, 'name', c.list_name,
        'lists', c.lists, 'lines', c.lines, 'quantity', c.quantity
      )
      order by c.day, c.list_key
    ),
    '[]'::jsonb
  )
  into result
  from counted c;
  return result;
end;
$$;

-- The items asked for most in the window: at most eight, by how many times,
-- then by the sum asked. An item is its template's item, else its label.
create function public.insights_list_items(business uuid, start_day date, end_day date)
returns table (
  item_key text,
  label text,
  hint text,
  list_name text,
  times integer,
  requested integer,
  given integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  tz constant text :=
    private.insights_window(business, 'lists', 'lists.manage', start_day, end_day);
begin
  return query
  select coalesce(i.template_item_id::text, 'label:' || i.label),
    max(i.label),
    max(i.hint),
    max(coalesce(t.name, l.name)),
    count(*)::integer,
    sum(i.requested)::integer,
    coalesce(sum(i.given), 0)::integer
  from public.lists l
  join public.list_items i
    on i.list_id = l.id and i.business_id = business
  left join public.list_templates t
    on t.id = l.template_id and t.business_id = l.business_id
  where l.business_id = business
    and l.opens_at >= start_day::timestamp at time zone tz
    and l.opens_at < (end_day + 1)::timestamp at time zone tz
    and l.asks_quantities
    and l.status <> 'cancelled'
    and i.requested > 0
  group by 1
  order by count(*) desc, sum(i.requested) desc, max(i.label)
  limit 8;
end;
$$;

------------------------------------------------------------------------------
-- 5. Lists on time

-- Per local day and list: finished on time (never late), finished late (late
-- before it was finished), missed, and still open. Every list but a cancelled
-- one; a list with no due time is never late. One JSON array of {day, list,
-- name, onTime, late, missed, open}, by day and list, for the same reason as
-- the orders.
create function public.insights_list_status(business uuid, start_day date, end_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  tz constant text :=
    private.insights_window(business, 'lists', 'lists.manage', start_day, end_day);
  result jsonb;
begin
  with counted as (
    select (l.opens_at at time zone tz)::date as day,
      coalesce(l.template_id::text, 'name:' || l.name) as list_key,
      max(coalesce(t.name, l.name)) as list_name,
      (count(*) filter (where l.status = 'finished' and l.late_at is null))::integer as on_time,
      (count(*) filter (where l.status = 'finished' and l.late_at is not null))::integer as late,
      (count(*) filter (where l.status = 'missed'))::integer as missed,
      (count(*) filter (where l.status = 'open'))::integer as still_open
    from public.lists l
    left join public.list_templates t
      on t.id = l.template_id and t.business_id = l.business_id
    where l.business_id = business
      and l.opens_at >= start_day::timestamp at time zone tz
      and l.opens_at < (end_day + 1)::timestamp at time zone tz
      and l.status <> 'cancelled'
    group by 1, 2
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', c.day, 'list', c.list_key, 'name', c.list_name, 'onTime', c.on_time,
        'late', c.late, 'missed', c.missed, 'open', c.still_open
      )
      order by c.day, c.list_key
    ),
    '[]'::jsonb
  )
  into result
  from counted c;
  return result;
end;
$$;

------------------------------------------------------------------------------
-- 6. Hours, as the clock recorded them

-- Per local day of the window, every day included (at most 93 rows): the
-- minutes worked (each entry not cancelled, split at local midnight, less its
-- unpaid breaks not removed; an open one runs to now) and how many people
-- worked. Before payroll's rounding, as the screen says ("לפי השעון"). An open
-- entry counts at most 24 hours, the longest a closed one may be, so the
-- entries are read from 24 hours before the window on, by
-- time_entries_business_clock_in_idx.
create function public.insights_hours(business uuid, start_day date, end_day date)
returns table (day date, minutes integer, people integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  tz constant text :=
    private.insights_window(business, 'time_clock', 'clock.edit', start_day, end_day);
  at_now constant timestamptz := now();
begin
  return query
  with days as (
    select d.midnight::date as day,
      d.midnight at time zone tz as starts,
      (d.midnight + interval '1 day') at time zone tz as ends
    from generate_series(
      start_day::timestamp, end_day::timestamp, interval '1 day'
    ) as d (midnight)
  ),
  bounds as (
    select min(d.starts) as starts, max(d.ends) as ends from days d
  ),
  entries as (
    select e.id,
      e.user_id,
      e.clock_in,
      least(coalesce(e.clock_out, at_now), e.clock_in + interval '24 hours') as clock_out
    from bounds b
    join public.time_entries e
      on e.business_id = business
      and e.clock_in >= b.starts - interval '24 hours'
      and e.clock_in < b.ends
    where e.cancelled_at is null
  ),
  worked as (
    select d.day,
      sum(extract(epoch from least(en.clock_out, d.ends) - greatest(en.clock_in, d.starts))) as secs,
      count(distinct en.user_id) as people
    from days d
    join entries en on en.clock_in < d.ends and en.clock_out > d.starts
    group by d.day
  ),
  paused as (
    select d.day,
      sum(greatest(
        extract(epoch from
          least(coalesce(br.ended_at, at_now), en.clock_out, d.ends)
          - greatest(br.started_at, en.clock_in, d.starts)
        ),
        0
      )) as secs
    from entries en
    join public.time_breaks br
      on br.entry_id = en.id
      and br.unpaid
      and br.removed_at is null
    join days d
      on br.started_at < d.ends
      and coalesce(br.ended_at, at_now) > d.starts
    group by d.day
  )
  select d.day,
    greatest(round((coalesce(w.secs, 0) - coalesce(p.secs, 0)) / 60), 0)::integer,
    coalesce(w.people, 0)::integer
  from days d
  left join worked w on w.day = d.day
  left join paused p on p.day = d.day
  order by d.day;
end;
$$;

------------------------------------------------------------------------------
-- 7. Grants: signed-in callers alone, as public.unread_counts

revoke execute on function private.insights_window(uuid, public.module_key, text, date, date)
  from public, anon, service_role;
grant execute on function private.insights_window(uuid, public.module_key, text, date, date)
  to authenticated;
revoke execute on function public.insights_list_orders(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_list_orders(uuid, date, date) to authenticated;
revoke execute on function public.insights_list_items(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_list_items(uuid, date, date) to authenticated;
revoke execute on function public.insights_list_status(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_list_status(uuid, date, date) to authenticated;
revoke execute on function public.insights_hours(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_hours(uuid, date, date) to authenticated;
