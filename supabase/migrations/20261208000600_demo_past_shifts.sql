-- Analytics A2b: past shifts in the hosted demos (docs/agent/plans/analytics-plan.md,
-- 3.7: "eight weeks of past lists, punches and shifts").
--
-- A1d (20261208000400_demo_history.sql) gave a demo whose definition says
-- "history": true eight weeks of past lists and hours, but its schedule card
-- (A2, 20261208000500_insights_coverage.sql) stayed empty: the reset
-- publishes no week before this one. Such a demo now gets, after the
-- history, the eight weeks before this one published, from its regular
-- shifts (the scheduling settings' "shifts", on their days):
--
--   * A day asks the team's size at most: where the day's shifts ask more
--     people than the definition's managers and workers, each asks its share
--     of them, rounded, and at least one. The restaurant's three can't fill
--     the seven places of its weekdays, and a week its manager published
--     asked what the team could give.
--   * Each shift is filled in turn from those managers and workers: one shift
--     a day each, never one that runs into another of theirs, and never on a
--     day they are away. About one shift in eight, by a hash of its pattern
--     and day, has one person fewer than it asks, so the card has gaps to
--     show.
--   * Once a week, the first shift of its second day was swapped: the
--     first person on it asked three days before, the next one free took
--     it, and the owner approved, so the shift is theirs.
--
-- Written straight into the tables, as the history is: no log rows, so no
-- notifications and nothing sent to anyone. Each shift's lists count from
-- the reset (opens_lists_from, 20261115000300_running_week.sql), so no list
-- of a shift ever opens for one of these. A week the business already has is
-- left as it is. A failure is a warning and the reset goes on. The local
-- seed's demos have no flag (their numbers are pinned by the browser tests
-- and pgTAP), so nothing changes there.
--
-- New:      private.seed_demo_past_shifts(business) and its helper
--           private.demo_shift_free(business, person, day, starts, ends).
-- Replaced: public.reset_demo_business, 20261208000400_demo_history.sql's,
--           calling it after the history. The same signature, so its grants
--           stay.

------------------------------------------------------------------------------
-- 1. Who is free for a past shift

-- Whether `person` can take a shift of `business` on `on_day` from
-- `from_at` to `to_at`: not away that day, on no other shift that day, and
-- on none that runs into it from the day before or after. (Not `day`: in a
-- SQL function a column of that name would win.)
create function private.demo_shift_free(
  business uuid,
  person uuid,
  on_day date,
  from_at timestamptz,
  to_at timestamptz,
  tz text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
      select 1 from public.absences ab
      where ab.business_id = business
        and ab.user_id = person
        and ab.removed_at is null
        and ab.from_day <= on_day
        and ab.to_day >= on_day
    )
    and not exists (
      select 1
      from public.shift_assignments a
      join public.schedule_shifts o
        on o.id = a.shift_id and o.business_id = a.business_id
      where a.business_id = business
        and a.user_id = person
        and o.day between on_day - 1 and on_day + 1
        and (
          o.day = on_day
          or (
            (o.day + o.starts_at) at time zone tz < to_at
            and (o.day + o.ends_at
              + case when o.ends_at <= o.starts_at then interval '1 day' else interval '0' end)
              at time zone tz > from_at
          )
        )
    )
$$;

revoke execute on function private.demo_shift_free(uuid, uuid, date, timestamptz, timestamptz, text)
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 2. The past weeks

create function private.seed_demo_past_shifts(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  def jsonb;
  tz text;
  sched jsonb;
  week_starts integer;
  today date;
  this_week date;
  week_start date;
  week uuid;
  owner_id uuid;
  staff uuid[];
  team integer;
  positions text[];
  pattern record;
  shift uuid;
  asks integer;
  placed integer;
  next_person integer := 0;
  next_position integer := 0;
  starts timestamptz;
  ends timestamptz;
  asker uuid;
  taker uuid;
  swapped boolean;
begin
  select d.definition into def
  from private.demo_businesses d
  where d.business_id = business;
  if not coalesce((def ->> 'history')::boolean, false)
    or not private.module_enabled(business, 'scheduling'::public.module_key) then
    return;
  end if;

  select b.timezone, m.settings into tz, sched
  from public.businesses b
  join public.business_modules m
    on m.business_id = b.id and m.module_key = 'scheduling'::public.module_key
  where b.id = business;
  if tz is null
    or jsonb_typeof(sched -> 'shifts') is distinct from 'array'
    or jsonb_array_length(sched -> 'shifts') = 0 then
    return;
  end if;

  week_starts := coalesce((sched ->> 'weekStartsOn')::integer, 0);
  today := (now() at time zone tz)::date;
  this_week := today - ((extract(dow from today)::integer - week_starts + 7) % 7);

  select m.user_id into owner_id
  from public.memberships m
  where m.business_id = business and m.active and m.role = 'owner'
  order by m.created_at, m.user_id
  limit 1;

  -- The definition's managers and workers, in its order.
  select coalesce(array_agg(m.user_id order by person.place), '{}'::uuid[])
  into staff
  from jsonb_array_elements(def -> 'people') with ordinality as person (value, place)
  join public.memberships m
    on m.business_id = business
    and m.user_id = (person.value ->> 'user_id')::uuid
    and m.active
    and m.role in ('manager', 'worker');
  team := cardinality(staff);
  if team = 0 then
    return;
  end if;

  select coalesce(array_agg(p.value ->> 'key' order by p.place), '{}'::text[])
  into positions
  from jsonb_array_elements(coalesce(sched -> 'positions', '[]'::jsonb))
    with ordinality as p (value, place);

  begin
    for week_start in
      select this_week - 7 * k from generate_series(8, 1, -1) as k
    loop
      -- Published on the Friday before, as a manager would.
      insert into public.schedule_weeks (
        business_id, starts_on, availability_due_at,
        schedule_saved_at, schedule_published_at
      )
      values (
        business, week_start,
        (week_start - 3 + '12:00'::time) at time zone tz,
        (week_start - 2 + '11:00'::time) at time zone tz,
        (week_start - 2 + '11:00'::time) at time zone tz
      )
      on conflict (business_id, starts_on) do nothing
      returning id into week;
      continue when week is null;
      swapped := false;

      for pattern in
        with each_day as (
          select s.value ->> 'key' as key,
            s.value ->> 'name' as name,
            (s.value ->> 'start')::time as starts_at,
            (s.value ->> 'end')::time as ends_at,
            (s.value ->> 'needed')::integer as needed,
            week_start + ((d.value::integer - week_starts + 7) % 7) as day
          from jsonb_array_elements(sched -> 'shifts') as s (value),
            jsonb_array_elements_text(s.value -> 'days') as d (value)
        )
        select e.*, sum(e.needed) over (partition by e.day) as day_needs
        from each_day e
        order by e.day, e.starts_at, e.key
      loop
        asks := case
          when pattern.day_needs <= team then pattern.needed
          else greatest(1, round(pattern.needed::numeric * team / pattern.day_needs)::integer)
        end;
        starts := (pattern.day + pattern.starts_at) at time zone tz;
        ends := (pattern.day + pattern.ends_at
          + case when pattern.ends_at <= pattern.starts_at then interval '1 day' else interval '0' end)
          at time zone tz;

        insert into public.schedule_shifts (
          business_id, week_id, day, pattern_key, name, starts_at, ends_at,
          needed, opens_lists_from
        )
        values (
          business, week, pattern.day, pattern.key, pattern.name,
          pattern.starts_at, pattern.ends_at, asks, now()
        )
        returning id into shift;

        -- The next ones free, in turn; one fewer now and then.
        insert into public.shift_assignments (shift_id, business_id, user_id, position_key)
        select shift, business, picked.person,
          case when cardinality(positions) = 0 then null
            else positions[(next_position + picked.turn - 1) % cardinality(positions) + 1]
          end
        from (
          select s.person,
            row_number() over (order by ((s.place - 1 - next_person) % team + team) % team)
              as turn
          from unnest(staff) with ordinality as s (person, place)
          where private.demo_shift_free(business, s.person, pattern.day, starts, ends, tz)
          order by turn
          limit asks - (case
            when abs(hashtext(pattern.key || ':' || pattern.day)::bigint) % 8 = 0 then 1
            else 0
          end)
        ) as picked;
        get diagnostics placed = row_count;
        next_person := next_person + placed;
        next_position := next_position + placed;

        -- Once a week, on its second day, the first on it asked to swap, and
        -- the next one free took it.
        if placed > 0 and not swapped and pattern.day = week_start + 1 then
          swapped := true;
          select a.user_id into asker
          from public.shift_assignments a
          join unnest(staff) with ordinality as s (person, place) on s.person = a.user_id
          where a.shift_id = shift
          order by ((s.place - 1 - next_person) % team + team) % team
          limit 1;
          taker := null;
          select s.person into taker
          from unnest(staff) with ordinality as s (person, place)
          where private.demo_shift_free(business, s.person, pattern.day, starts, ends, tz)
          order by ((s.place - 1 - next_person) % team + team) % team
          limit 1;
          if taker is not null then
            update public.shift_assignments a
            set user_id = taker
            where a.shift_id = shift and a.user_id = asker;
            insert into public.shift_swaps (
              business_id, shift_id, requested_by, status, taken_by, taken_at,
              decided_by, decided_at, created_at, shift
            )
            values (
              business, shift, asker, 'approved', taker,
              (pattern.day - 2 + '10:00'::time) at time zone tz,
              owner_id,
              (pattern.day - 2 + '12:00'::time) at time zone tz,
              (pattern.day - 3 + '18:00'::time) at time zone tz,
              private.shift_brief(shift)
            );
          end if;
        end if;
      end loop;
    end loop;
  exception when others then
    raise warning 'The demo''s past shifts were not written: %', sqlerrm;
  end;
end;
$$;

revoke execute on function private.seed_demo_past_shifts(uuid)
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 3. The reset: 20261208000400_demo_history.sql's, with the past shifts last.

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
end;
$$;
