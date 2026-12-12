-- Analytics A5a: the department filter, the database alone
-- (docs/agent/plans/analytics-plan.md, A5; docs/agent/plans/departments-plan.md, 6).
--
-- Departments D1a (20261209000100_departments_on_shifts.sql) gave each punch
-- and each placement its department. Now the analytics reads that can say
-- one take it, and the screen's filter (A5b) can ask:
--
--   * insights_hours and insights_clock_busy take of_department: only the
--     hours whose punch is for it. Hours for no department ("לא משויך") are
--     the business's alone.
--   * insights_list_orders and insights_list_items take it: the orders the
--     department asked of another and those asked of it (from_department,
--     recipient_department), so its columns still stand by the department
--     that asked.
--   * insights_list_status takes it: the lists the department holds
--     (recipient_department). An order it sent is the other one's to do.
--   * The schedule's coverage (insights_coverage) and order taking's
--     (insights_orders) keep the business's numbers: a shift asks for people
--     across departments, and a round goes to the whole place. The screen
--     says so beside them when a department is chosen.
--   * A department that isn't the business's is refused (22023), after the
--     window's own checks, so a caller without the key learns nothing of
--     which departments exist. An archived one reads its past.
--   * The same people read them as before (private.insights_window): the
--     owner and whoever holds insights.view with the area's own key, all of
--     whom see every punch and every list one by one already. A cell of
--     fewer than three people is hidden only when someone reads a
--     department's numbers without that key, the department manager of D3;
--     until then there is no such reader.
--
-- Each read is dropped and made again with the argument last and defaulted,
-- so a caller that doesn't name it (the screen before A5b) gets what it got.
--
-- The hosted demo's past hours (A1d, 20261208000400_demo_history.sql) are
-- written before its past shifts (A2b), so their punches found no shift and
-- took the person's only department, or none. After the reset writes the
-- past shifts, every hour of the demo without a department takes the one
-- D1a's rule gives it now (private.hours_department): its shift's, else the
-- person's only one. A swapped shift's punch is the one who took it, whose
-- placement it is. Demos already reset get the same here, once.
--
-- packages/db/database.types.ts gains the argument on each read.

------------------------------------------------------------------------------
-- 1. Whose department it is

-- Refuses (22023) a department that isn't the business's; null passes.
create function private.insights_department(business uuid, department uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if department is not null and not exists (
    select 1 from public.departments d
    where d.id = department and d.business_id = business
  ) then
    raise exception 'Not a department of this business'
      using errcode = '22023', hint = 'department';
  end if;
end;
$$;

-- Called only from inside the reads, which run as their owner.
revoke execute on function private.insights_department(uuid, uuid)
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 2. The reads

drop function public.insights_list_orders(uuid, date, date);
drop function public.insights_list_items(uuid, date, date);
drop function public.insights_list_status(uuid, date, date);
drop function public.insights_hours(uuid, date, date);
drop function public.insights_clock_busy(uuid, date, date);

-- From 20261208000200_insights.sql, with the department.
create function public.insights_list_orders(
  business uuid,
  start_day date,
  end_day date,
  of_department uuid default null
)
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
  perform private.insights_department(business, of_department);
  with picked as (
    select l.id,
      (l.opens_at at time zone tz)::date as day,
      coalesce(l.template_id::text, 'name:' || l.name) as list_key,
      coalesce(t.name, l.name) as list_name
    from public.lists l
    left join public.list_templates t
      on t.id = l.template_id and t.business_id = l.business_id
    where l.business_id = business
      and (of_department is null or of_department in (l.from_department, l.recipient_department))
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

-- From 20261208000700_list_units.sql, with the department.
create function public.insights_list_items(
  business uuid,
  start_day date,
  end_day date,
  of_department uuid default null
)
returns table (
  item_key text,
  label text,
  hint text,
  list_name text,
  times integer,
  requested integer,
  given integer,
  unit text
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
  perform private.insights_department(business, of_department);
  return query
  select coalesce(i.template_item_id::text, 'label:' || i.label),
    max(i.label),
    max(i.hint),
    max(coalesce(t.name, l.name)),
    count(*)::integer,
    sum(i.requested)::integer,
    coalesce(sum(i.given), 0)::integer,
    case when count(i.unit) = count(*) and min(i.unit) = max(i.unit) then min(i.unit) end
  from public.lists l
  join public.list_items i
    on i.list_id = l.id and i.business_id = business
  left join public.list_templates t
    on t.id = l.template_id and t.business_id = l.business_id
  where l.business_id = business
    and (of_department is null or of_department in (l.from_department, l.recipient_department))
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

-- From 20261208000200_insights.sql, with the department.
create function public.insights_list_status(
  business uuid,
  start_day date,
  end_day date,
  of_department uuid default null
)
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
  perform private.insights_department(business, of_department);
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
      and (of_department is null or l.recipient_department = of_department)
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

-- From 20261208000200_insights.sql, with the department.
create function public.insights_hours(
  business uuid,
  start_day date,
  end_day date,
  of_department uuid default null
)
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
  perform private.insights_department(business, of_department);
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
      and (of_department is null or e.department_id = of_department)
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

-- From 20261208000900_insights_clock_busy.sql, with the department.
create function public.insights_clock_busy(
  business uuid,
  start_day date,
  end_day date,
  of_department uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz constant text :=
    private.insights_window(business, 'time_clock', 'clock.edit', start_day, end_day);
  at_now constant timestamptz := now();
  -- The window in absolute time: from its first local midnight to its last
  -- or, before then, the end of the last hour that has ended.
  window_from constant timestamptz := start_day::timestamp at time zone tz;
  window_upto constant timestamptz := least(
    (end_day + 1)::timestamp at time zone tz,
    date_bin(interval '1 hour', at_now, window_from)
  );
  result jsonb;
begin
  perform private.insights_department(business, of_department);
  with entries as (
    select e.id,
      e.clock_in,
      least(coalesce(e.clock_out, at_now), e.clock_in + interval '24 hours') as clock_out
    from public.time_entries e
    where e.business_id = business
      and (of_department is null or e.department_id = of_department)
      and e.clock_in >= window_from - interval '24 hours'
      and e.clock_in < window_upto
      and e.cancelled_at is null
  ),
  -- Each entry by the hours it spans inside the window.
  pieces as (
    select h.slot,
      extract(epoch from
        least(en.clock_out, h.slot + interval '1 hour') - greatest(en.clock_in, h.slot)
      ) as secs
    from entries en
    cross join lateral generate_series(
      date_bin(interval '1 hour', en.clock_in, window_from),
      en.clock_out,
      interval '1 hour'
    ) as h (slot)
    where h.slot >= window_from
      and h.slot < window_upto
  ),
  -- The unpaid breaks not removed, each kept inside its entry (an open one
  -- to now), cut by the hour the same way.
  paused as (
    select h.slot,
      extract(epoch from
        least(bk.ends, h.slot + interval '1 hour') - greatest(bk.starts, h.slot)
      ) as secs
    from (
      select greatest(br.started_at, en.clock_in) as starts,
        least(coalesce(br.ended_at, at_now), en.clock_out) as ends
      from entries en
      join public.time_breaks br on br.entry_id = en.id
      where br.unpaid
        and br.removed_at is null
    ) bk
    cross join lateral generate_series(
      date_bin(interval '1 hour', bk.starts, window_from),
      bk.ends,
      interval '1 hour'
    ) as h (slot)
    where bk.ends > bk.starts
      and h.slot >= window_from
      and h.slot < window_upto
  ),
  worked as (
    select pc.slot, pc.secs from pieces pc where pc.secs > 0
    union all
    select pa.slot, -pa.secs from paused pa where pa.secs > 0
  ),
  cells as (
    select extract(dow from w.slot at time zone tz)::integer as weekday,
      extract(hour from w.slot at time zone tz)::integer as hour,
      round(sum(w.secs) / 60)::integer as minutes
    from worked w
    group by 1, 2
  ),
  -- How many of each weekday's hour the window has had by now: a week has
  -- one Friday 20:00, a month four or five, the week so far none still to
  -- come or under way.
  hours_had as (
    select extract(dow from s.slot at time zone tz)::integer as weekday,
      extract(hour from s.slot at time zone tz)::integer as hour,
      count(*)::integer as hours
    from generate_series(window_from, window_upto - interval '1 hour', interval '1 hour') as s (slot)
    group by 1, 2
  )
  select jsonb_build_object(
    'busy',
    coalesce(jsonb_agg(
      jsonb_build_object(
        'weekday', c.weekday, 'hour', c.hour, 'minutes', c.minutes, 'hours', h.hours
      )
      order by c.weekday, c.hour
    ), '[]'::jsonb)
  )
  into result
  from cells c
  join hours_had h
    on h.weekday = c.weekday
    and h.hour = c.hour
  where c.minutes > 0;
  return result;
end;
$$;

revoke execute on function public.insights_list_orders(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.insights_list_orders(uuid, date, date, uuid) to authenticated;
revoke execute on function public.insights_list_items(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.insights_list_items(uuid, date, date, uuid) to authenticated;
revoke execute on function public.insights_list_status(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.insights_list_status(uuid, date, date, uuid) to authenticated;
revoke execute on function public.insights_hours(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.insights_hours(uuid, date, date, uuid) to authenticated;
revoke execute on function public.insights_clock_busy(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function public.insights_clock_busy(uuid, date, date, uuid) to authenticated;

------------------------------------------------------------------------------
-- 3. The demo's past hours

-- Every hour of a demo business written by its last reset takes the
-- department its start gives it now (D1a's rule): its shift's, else the
-- person's only one, else the one it has. The reset writes the hours before
-- the past shifts, so at insert they took the person's only department or
-- none, whatever shift they were; a punch handed to the one who took a swap
-- kept the asker's. Hours after the reset, a visitor's, keep what their
-- punch gave them. Nothing else of the entry changes, so no trigger
-- runs and nothing is logged.
create function private.seed_demo_hours_departments(business uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.time_entries e
  set department_id = coalesce(
    private.hours_department(e.business_id, e.user_id, e.clock_in),
    e.department_id
  )
  from private.demo_businesses d
  where d.business_id = business
    and e.business_id = business
    and (d.reset_at is null or e.clock_in <= d.reset_at);
$$;

revoke execute on function private.seed_demo_hours_departments(uuid)
  from public, anon, authenticated, service_role;

-- From 20261208001000_demo_past_orders.sql, with the hours' departments after the past shifts.
create or replace function public.reset_demo_business(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
end;
$$;

-- Once for the demos already reset. Each business is locked first, as a
-- reset locks it, so a visitor's reset meanwhile waits for it or it waits
-- for the reset, never both.
do $$
declare
  demo uuid;
begin
  for demo in select d.business_id from private.demo_businesses d order by d.business_id
  loop
    perform 1 from public.businesses b where b.id = demo for no key update;
    perform private.seed_demo_hours_departments(demo);
  end loop;
end;
$$;
