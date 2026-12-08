-- Analytics A4c (docs/agent/plans/analytics-plan.md, section 3.3): the
-- clock's busy hours, for a business that doesn't take orders at the tables,
-- or someone who doesn't run them. One more read, as those before it
-- (20261208000200_insights.sql, 20261208000800_insights_orders.sql):
--
--   insights_clock_busy  for a window of local days, one JSON object:
--                          busy  per weekday (0 Sunday) and hour of the
--                                business's clock with anyone at work: the
--                                minutes worked in it and how many such
--                                hours the window has had by now, so the
--                                screen can say how many people were at work
--                                there on average
--
-- What counts is what insights_hours counts, split by the hour instead of
-- by the day: each entry not cancelled, less its unpaid breaks not removed;
-- an open one runs to now, at most 24 hours. Days and hours are the
-- business's clock, as insights_hours splits its days at local midnight;
-- the screen moves the hours after midnight of a business open at night to
-- the evening before (busyGrid in @domain/insights). Around a change of the
-- clocks an hour may count an hour off.
--
-- Who reads it: as insights_hours, private.insights_window with the time
-- clock and clock.edit, which already shows every entry one by one; else
-- 42501. A window backwards or past 93 days: 22023.
--
-- Counts only: no person, no money. No table, policy or index changes: the
-- entries by time_entries_business_clock_in_idx from 24 hours before the
-- window, as insights_hours reads them, their breaks by
-- time_breaks_entry_id_idx. Each entry is cut into the hours it spans
-- (about a shift's hours each), rather than every hour of the window met
-- with every entry. One JSON object, as insights_orders: at most 168 cells,
-- with room beside them.

create function public.insights_clock_busy(business uuid, start_day date, end_day date)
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
  result jsonb;
begin
  with entries as (
    select e.id,
      e.clock_in,
      least(coalesce(e.clock_out, at_now), e.clock_in + interval '24 hours') as clock_out
    from public.time_entries e
    where e.business_id = business
      and e.clock_in >= (start_day::timestamp at time zone tz) - interval '24 hours'
      and e.clock_in < (end_day + 1)::timestamp at time zone tz
      and e.cancelled_at is null
  ),
  -- Each entry by the hours of the clock it spans, within the window.
  pieces as (
    select en.id as entry_id,
      h.local_hour,
      greatest(en.clock_in, h.local_hour at time zone tz) as starts,
      least(en.clock_out, (h.local_hour + interval '1 hour') at time zone tz) as ends
    from entries en
    cross join lateral generate_series(
      date_trunc('hour', en.clock_in at time zone tz),
      en.clock_out at time zone tz,
      interval '1 hour'
    ) as h (local_hour)
    where h.local_hour >= start_day::timestamp
      and h.local_hour < (end_day + 1)::timestamp
  ),
  worked as (
    select pc.local_hour,
      extract(epoch from pc.ends - pc.starts)
        - coalesce((
          select sum(greatest(
            extract(epoch from
              least(coalesce(br.ended_at, at_now), pc.ends) - greatest(br.started_at, pc.starts)
            ),
            0
          ))
          from public.time_breaks br
          where br.entry_id = pc.entry_id
            and br.unpaid
            and br.removed_at is null
            and br.started_at < pc.ends
            and coalesce(br.ended_at, at_now) > pc.starts
        ), 0) as secs
    from pieces pc
    where pc.ends > pc.starts
  ),
  cells as (
    select extract(dow from w.local_hour)::integer as weekday,
      extract(hour from w.local_hour)::integer as hour,
      round(sum(w.secs) / 60)::integer as minutes
    from worked w
    group by 1, 2
  ),
  -- How many of each weekday's hour the window has had by now: a week has
  -- one Friday 20:00, a month four or five, the week so far none still to
  -- come.
  hours_had as (
    select extract(dow from s.local_hour)::integer as weekday,
      extract(hour from s.local_hour)::integer as hour,
      count(*)::integer as hours
    from generate_series(
      start_day::timestamp,
      (end_day + 1)::timestamp - interval '1 hour',
      interval '1 hour'
    ) as s (local_hour)
    where s.local_hour at time zone tz < at_now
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

-- Signed-in callers alone, as the other reads.
revoke execute on function public.insights_clock_busy(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_clock_busy(uuid, date, date)
  to authenticated;
