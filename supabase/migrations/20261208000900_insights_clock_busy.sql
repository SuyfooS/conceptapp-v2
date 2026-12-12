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
-- an open one runs to now, at most 24 hours. The hours are absolute hours
-- from the window's first local midnight, each named by the business's
-- clock, so the hour that happens twice when the clocks go back is two
-- hours with all their minutes, and the one skipped when they go forward
-- none. An hour counts once it has ended: the hour under way would read as
-- fewer people than are there. The screen moves the hours after midnight of
-- a business open at night to the evening before (busyGrid in
-- @domain/insights).
--
-- Who reads it: as insights_hours, private.insights_window with the time
-- clock and clock.edit, which already shows every entry one by one; else
-- 42501. A window backwards or past 93 days: 22023.
--
-- Counts only: no person, no money. No table, policy or index changes: the
-- entries by time_entries_business_clock_in_idx from 24 hours before the
-- window, as insights_hours reads them, and their breaks joined once by
-- entry. Each entry and each break is cut into the hours it spans (about a
-- shift's hours each), rather than every hour of the window met with every
-- entry, and the breaks' minutes come off by the hour. One JSON object, as
-- insights_orders: at most 168 cells, with room beside them.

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
  -- The window in absolute time: from its first local midnight to its last
  -- or, before then, the end of the last hour that has ended.
  window_from constant timestamptz := start_day::timestamp at time zone tz;
  window_upto constant timestamptz := least(
    (end_day + 1)::timestamp at time zone tz,
    date_bin(interval '1 hour', at_now, window_from)
  );
  result jsonb;
begin
  with entries as (
    select e.id,
      e.clock_in,
      least(coalesce(e.clock_out, at_now), e.clock_in + interval '24 hours') as clock_out
    from public.time_entries e
    where e.business_id = business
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

-- Signed-in callers alone, as the other reads.
revoke execute on function public.insights_clock_busy(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_clock_busy(uuid, date, date)
  to authenticated;
