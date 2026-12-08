-- Analytics A2 (docs/agent/plans/analytics-plan.md, section 4): the schedule's
-- card. One more read, as the four of A1a (20261208000200_insights.sql) are:
--
--   insights_coverage  per local day of the window, every day included (at
--                      most 93 rows): the shifts of published weeks, the
--                      people they need, the places filled (a shift counts at
--                      most what it needs), and the shifts left short; the
--                      shift swaps asked for that day's shifts, approved, and
--                      still waiting; and the days people were away.
--
-- Who reads it: private.insights_window with the schedule and its key
-- schedule.edit, which already shows every shift and who is on it, one by
-- one, in the builder: insights.view and schedule.edit there (a view session
-- as a role holding both included), analytics and the schedule on; else
-- 42501. A window backwards or past 93 days: 22023.
--
-- What it says of each part, and why no more:
--   shifts     those of weeks published at least once, as the schedule
--              stands now (the builder edits a published week in place, and
--              its saved changes are what its editors see).
--   swaps      every request but a cancelled one, by the day of the shift it
--              asked about (its own brief, `shift`, kept when the shift
--              goes): asked, approved, and waiting (open, or taken and not
--              yet decided). The rest were declined. Members read every swap
--              of their business already.
--   away       how many people were away each day (a live record of
--              public.absences covering it), with the time clock on, as
--              public.team_away gives its holders who is away and when.
--              Never the kind: that stays with whoever edits the clock and
--              pay holders (20261127000700_absences.sql).
--
-- Counts only: no user ids, no names, no money. No table, policy or index
-- changes: the weeks are read by (business_id, starts_on), their shifts by
-- week_id, the absences by absences_days_idx and the swaps by
-- shift_swaps_business_id_idx, bounded by the window's end (a swap is asked
-- before its shift starts).

create function public.insights_coverage(business uuid, start_day date, end_day date)
returns table (
  day date,
  shifts integer,
  needed integer,
  filled integer,
  short integer,
  away integer,
  swaps_asked integer,
  swaps_approved integer,
  swaps_waiting integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  tz constant text :=
    private.insights_window(business, 'scheduling', 'schedule.edit', start_day, end_day);
  clock_on constant boolean := private.module_enabled(business, 'time_clock');
begin
  return query
  with days as (
    select d.midnight::date as day
    from generate_series(start_day::timestamp, end_day::timestamp, interval '1 day')
      as d (midnight)
  ),
  each_shift as (
    select s.day,
      s.needed,
      least(count(a.user_id), s.needed) as filled
    from public.schedule_weeks w
    join public.schedule_shifts s
      on s.week_id = w.id
      and s.business_id = w.business_id
    left join public.shift_assignments a
      on a.shift_id = s.id
      and a.business_id = s.business_id
    where w.business_id = business
      and w.schedule_published_at is not null
      and w.starts_on between start_day - 6 and end_day
      and s.day between start_day and end_day
    group by s.id, s.day, s.needed
  ),
  shifts_per_day as (
    select es.day,
      count(*) as shifts,
      sum(es.needed) as needed,
      sum(es.filled) as filled,
      count(*) filter (where es.filled < es.needed) as short
    from each_shift es
    group by es.day
  ),
  away_per_day as (
    select d.day, count(*) as away
    from days d
    join public.absences ab
      on ab.business_id = business
      and ab.removed_at is null
      and ab.from_day <= d.day
      and ab.to_day >= d.day
    where clock_on
    group by d.day
  ),
  swaps_per_day as (
    select (sw.shift ->> 'day')::date as day,
      count(*) as asked,
      count(*) filter (where sw.status = 'approved') as approved,
      count(*) filter (where sw.status in ('open', 'taken')) as waiting
    from public.shift_swaps sw
    where sw.business_id = business
      and sw.created_at < (end_day + 1)::timestamp at time zone tz
      and sw.status <> 'cancelled'
      and (sw.shift ->> 'day')::date between start_day and end_day
    group by 1
  )
  select d.day,
    coalesce(s.shifts, 0)::integer,
    coalesce(s.needed, 0)::integer,
    coalesce(s.filled, 0)::integer,
    coalesce(s.short, 0)::integer,
    coalesce(a.away, 0)::integer,
    coalesce(sw.asked, 0)::integer,
    coalesce(sw.approved, 0)::integer,
    coalesce(sw.waiting, 0)::integer
  from days d
  left join shifts_per_day s on s.day = d.day
  left join away_per_day a on a.day = d.day
  left join swaps_per_day sw on sw.day = d.day
  order by d.day;
end;
$$;

-- Signed-in callers alone, as the other reads.
revoke execute on function public.insights_coverage(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_coverage(uuid, date, date) to authenticated;
