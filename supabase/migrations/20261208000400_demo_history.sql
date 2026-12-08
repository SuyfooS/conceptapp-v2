-- Analytics A1d: past weeks in the hosted demos (docs/agent/plans/analytics-plan.md,
-- A1d; the plan's default 8, "the demo gets eight weeks of example history").
--
-- The analytics screen reads what the lists and the clock keep, and a demo's
-- reset leaves only today's example lists and last month's hours, so its
-- charts would be nearly empty. A demo whose definition says "history": true
-- now gets, last in its reset:
--
--   * The lists of the eight weeks before this one and of this week, up to
--     the day before yesterday: every time of a template that opens at an
--     hour of the day (list_schedules anchored to the day) and goes to a
--     department or a role, on its days, but never on Saturday nor on a
--     Friday from 14:00; and every order that asks quantities, on Sundays,
--     Tuesdays and Thursdays at 11:00, from a person of the department that
--     asks to the department it goes to. Most finished on time, some late, a
--     few missed, by a hash of the template's key, the time and the day, so
--     every reset draws the same pattern; each finished one with its items
--     done by someone it goes to, the orders' amounts around their usual
--     quantity. A template with a required photo is left out (no picture to
--     show).
--   * Hours on the same days, but for last calendar month, which the pay
--     seed fills (private.seed_demo_hours): the definition's managers and
--     workers on Sunday to Thursday, one weekday off each as there and an odd
--     day more, coming between 08:00 and 09:00 and leaving between 16:00 and
--     18:00, with the half-hour break at 13:00 the pay seed gives; Friday
--     mornings for workers where the definition's hours say fridays. Never
--     over an entry the person already has.
--
-- Written straight into the tables: no log rows, so no notifications and
-- nothing sent to anyone. No list is open, and none was due in the last day
-- and a half, so no tick, reminder or fix window reaches one. A failure is a
-- warning and the reset goes on. The local seed's demos have no flag (their
-- numbers are pinned by the browser tests and pgTAP: tooling/demo-profiles.test.ts),
-- so nothing changes there.
--
-- New:      private.seed_demo_history(business).
-- Replaced: public.reset_demo_business, 20261126000200_employee_files.sql's,
--           calling it last. The same signature, so its grants stay.
-- Data:     the hosted demos' definitions get the flag, as
--           supabase/hosted-demo.sql now writes it.

------------------------------------------------------------------------------
-- 1. The history

create function private.seed_demo_history(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  def jsonb;
  tz text;
  today date;
  week_starts integer;
  first_day date;
  last_day date;
  paid_first date;
  paid_last date;
  breaks_unpaid boolean;
  plan record;
  finisher uuid;
  asker uuid;
  late timestamptz;
  finished timestamptz;
  missed timestamptz;
  made uuid;
begin
  select d.definition into def
  from private.demo_businesses d
  where d.business_id = business;
  if not coalesce((def ->> 'history')::boolean, false) then
    return;
  end if;

  select b.timezone into tz from public.businesses b where b.id = business;
  if tz is null then
    return;
  end if;
  today := (now() at time zone tz)::date;
  select (m.settings ->> 'weekStartsOn')::integer into week_starts
  from public.business_modules m
  where m.business_id = business and m.module_key = 'scheduling';
  week_starts := coalesce(week_starts, 0);
  -- The eight weeks before this one, from the business's first day of the
  -- week, to the day before yesterday.
  first_day := today - ((extract(dow from today)::integer - week_starts + 7) % 7) - 56;
  last_day := today - 2;
  -- Last calendar month, whose hours the pay seed writes.
  paid_last := date_trunc('month', today::timestamp)::date - 1;
  paid_first := date_trunc('month', paid_last::timestamp)::date;

  if private.module_enabled(business, 'lists'::public.module_key) then
    begin
      for plan in
        with days as (
          select g::date as day, extract(dow from g)::integer as weekday
          from generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') as g
        ),
        usable as (
          select t.*
          from public.list_templates t
          where t.business_id = business
            and t.archived_at is null
            and not exists (
              select 1 from public.list_template_items ti
              where ti.template_id = t.id and ti.kind = 'photo' and ti.required
            )
        ),
        timed as (
          select t.id as template_id, t.name, t.note, false as asks,
            coalesce(t.key, t.id::text) || ':' || ls.position || ':' || x.day as seed,
            ls.id as schedule_id, x.day, 'scheduled'::text as origin,
            ls.recipient_kind, ls.recipient_department, ls.recipient_role,
            ls.recipient_named_role, null::uuid as from_department,
            (x.day + make_interval(mins => ls.opens_offset)) at time zone tz as opens_at,
            (x.day + make_interval(mins => ls.due_offset)) at time zone tz as due_at
          from public.list_schedules ls
          join usable t on t.id = ls.template_id
          join days x on x.weekday = any (ls.days)
          where ls.business_id = business
            and ls.active
            and ls.anchor = 'day'
            and ls.recipient_kind in ('department', 'role')
            and x.weekday <> 6
            and not (x.weekday = 5 and ls.opens_offset >= 840)
        ),
        asked as (
          select t.id, t.name, t.note, true,
            coalesce(t.key, t.id::text) || ':order:' || x.day,
            null::uuid, x.day, 'sent'::text,
            'department'::text, t.recipient_department, null::public.member_role,
            null::uuid, t.from_department,
            (x.day + '11:00'::time) at time zone tz,
            (x.day + '13:00'::time) at time zone tz
          from usable t
          join days x on x.weekday in (0, 2, 4)
          where t.asks_quantities
            and t.from_department is not null
            and t.recipient_kind = 'department'
            and exists (
              select 1 from public.departments d
              where d.id = t.from_department and d.archived_at is null
            )
        )
        select p.*, abs(hashtext(p.seed)::bigint) % 100 as h
        from (select * from timed union all select * from asked) as p
        where p.due_at <= now() - interval '36 hours'
          and not exists (
            select 1 from public.lists l
            where l.schedule_id = p.schedule_id and l.occurs_on = p.day
          )
        order by p.opens_at, p.seed
      loop
        -- Someone it goes to finishes it: a person of the department, or of
        -- the role, the business's own staff; the order's asker is someone of
        -- the department that asks.
        select m.user_id into finisher
        from public.memberships m
        where m.business_id = business
          and m.active
          and private.is_staff_role(m.role)
          and (
            (plan.recipient_kind = 'department' and exists (
              select 1 from public.department_members dm
              where dm.department_id = plan.recipient_department and dm.user_id = m.user_id
            ))
            or (plan.recipient_kind = 'role' and m.role = plan.recipient_role)
          )
        order by abs(hashtext(m.user_id::text || plan.seed)::bigint)
        limit 1;
        if finisher is null then
          -- Nobody there: someone who manages the lists finishes it.
          select m.user_id into finisher
          from public.memberships m
          where m.business_id = business
            and m.active
            and private.can_manage_lists(business, m.user_id)
          order by m.user_id
          limit 1;
        end if;
        asker := null;
        if plan.asks then
          select m.user_id into asker
          from public.department_members dm
          join public.memberships m
            on m.business_id = dm.business_id and m.user_id = dm.user_id and m.active
          where dm.department_id = plan.from_department
            and private.is_staff_role(m.role)
          order by (m.role = 'worker') desc, abs(hashtext(m.user_id::text || plan.seed)::bigint)
          limit 1;
        end if;

        -- On time, late or missed.
        late := null;
        finished := null;
        missed := null;
        if plan.h < 80 then
          finished := plan.opens_at
            + (plan.due_at - plan.opens_at) * (0.25 + (plan.h % 50) / 100.0);
        elsif plan.h < 92 then
          late := plan.due_at;
          finished := plan.due_at + make_interval(mins => (15 + plan.h % 45)::integer);
        else
          late := plan.due_at;
          missed := plan.due_at + interval '3 hours';
        end if;

        insert into public.lists (
          business_id, template_id, schedule_id, occurs_on, name, note, origin,
          status, recipient_kind, recipient_department, recipient_role,
          recipient_named_role, from_department, asks_quantities, sent_by,
          opens_at, due_at, late_at, finished_at, finished_by, closed_at,
          created_at, updated_at
        )
        values (
          business, plan.template_id, plan.schedule_id,
          case when plan.origin = 'scheduled' then plan.day end,
          plan.name, plan.note, plan.origin,
          case when finished is not null then 'finished' else 'missed' end,
          plan.recipient_kind, plan.recipient_department, plan.recipient_role,
          plan.recipient_named_role, plan.from_department, plan.asks, asker,
          plan.opens_at, plan.due_at, late, finished,
          case when finished is not null then finisher end, missed,
          plan.opens_at, coalesce(finished, missed)
        )
        returning id into made;

        -- Its items, as sent: an order's amounts around the usual quantity,
        -- now and then none; done when it finished.
        insert into public.list_items (
          list_id, business_id, template_item_id, position, kind, label, hint,
          required, unit, min_value, max_value, requested, checked, reading,
          answer, given, done, done_by, done_at
        )
        select made, business, ti.id, ti.position, ti.kind, ti.label, ti.hint,
          ti.required, ti.unit, ti.min_value, ti.max_value,
          q.requested,
          case when ti.kind = 'check' and finished is not null and not plan.asks
            then true end,
          case when ti.kind = 'number' and finished is not null then
            case
              when ti.min_value is not null and ti.max_value is not null then
                round(ti.min_value + (ti.max_value - ti.min_value) * (q.h % 100) / 100.0, 1)
              when ti.max_value is not null then ti.max_value - q.h % 5
              when ti.min_value is not null then ti.min_value + q.h % 5
              else 5 + q.h % 20
            end
          end,
          case when ti.kind = 'note' and finished is not null then 'תקין' end,
          case when ti.kind = 'check' and finished is not null and plan.asks
            then q.requested end,
          finished is not null and ti.kind <> 'photo',
          case when finished is not null and ti.kind <> 'photo' then finisher end,
          case when finished is not null and ti.kind <> 'photo'
            then finished - interval '1 minute' end
        from public.list_template_items ti
        cross join lateral (
          select abs(hashtext(plan.seed || ':' || ti.position)::bigint) as h
        ) as hashed
        cross join lateral (
          select hashed.h,
            case when plan.asks and ti.kind = 'check' then
              case when hashed.h % 4 = 0 then 0
                else greatest(
                  1,
                  round(coalesce(ti.default_quantity, 1) * (0.5 + (hashed.h % 100) / 100.0))
                )::integer
              end
            end as requested
        ) as q
        where ti.template_id = plan.template_id
        order by ti.position;
      end loop;
    exception when others then
      raise warning 'The demo''s past lists were not written: %', sqlerrm;
    end;
  end if;

  if private.module_enabled(business, 'time_clock'::public.module_key) then
    begin
      select coalesce((m.settings ->> 'unpaidBreaks')::boolean, false) into breaks_unpaid
      from public.business_modules m
      where m.business_id = business and m.module_key = 'time_clock';

      with staff as (
        select m.user_id, m.role, row_number() over (order by p.ordinality) as place
        from jsonb_array_elements(
          case when jsonb_typeof(def -> 'people') = 'array' then def -> 'people' else '[]'::jsonb end
        ) with ordinality as p (value, ordinality)
        join public.memberships m
          on m.business_id = business and m.user_id::text = p.value ->> 'user_id' and m.active
        where m.role in ('manager', 'worker')
      ),
      days as (
        select g::date as day, extract(dow from g)::integer as weekday
        from generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') as g
        where g::date not between paid_first and paid_last
      ),
      worked as (
        select s.user_id, x.day, x.weekday,
          abs(hashtext(s.place || ':' || x.day)::bigint) as h
        from staff s
        cross join days x
        where (x.weekday between 0 and 4 and x.weekday <> (s.place - 1) % 5)
          or (x.weekday = 5 and s.role = 'worker'
            and coalesce((def #>> '{hours,fridays}')::boolean, false))
      ),
      shifts as (
        select w.user_id,
          (w.day + '08:00'::time + make_interval(mins => (w.h % 5)::integer * 15))
            at time zone tz as starts,
          case when w.weekday = 5
            then (w.day + '13:00'::time + make_interval(mins => (w.h / 5 % 7)::integer * 15))
            else (w.day + '16:00'::time + make_interval(mins => (w.h / 5 % 9)::integer * 15))
          end at time zone tz as ends,
          w.day
        from worked w
        where w.h % 100 >= 6
      ),
      made as (
        insert into public.time_entries (
          business_id, user_id, clock_in, clock_out, source, in_proof, out_proof
        )
        select business, s.user_id, s.starts, s.ends,
          'punch'::public.time_entry_source, 'off', 'off'
        from shifts s
        where not exists (
          select 1 from public.time_entries e
          where e.user_id = s.user_id
            and e.cancelled_at is null
            and e.clock_in < s.ends
            and coalesce(e.clock_out, 'infinity'::timestamptz) > s.starts
        )
        order by s.day, s.user_id
        returning id, user_id, clock_in, clock_out
      )
      -- The pay seed's break, where the shift runs past it.
      insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
      select e.id, business, e.user_id,
        ((e.clock_in at time zone tz)::date + '13:00'::time) at time zone tz,
        ((e.clock_in at time zone tz)::date + '13:30'::time) at time zone tz,
        breaks_unpaid
      from made e
      where (e.clock_out at time zone tz)::time > '14:00'::time;
    exception when others then
      raise warning 'The demo''s past hours were not written: %', sqlerrm;
    end;
  end if;
end;
$$;

revoke execute on function private.seed_demo_history(uuid)
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 2. The reset: 20261126000200_employee_files.sql's, with the history last.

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
end;
$$;

------------------------------------------------------------------------------
-- 3. The hosted demos say so (supabase/hosted-demo.sql writes the same); the
-- next reset writes their history. Nothing locally: these ids are only there.

update private.demo_businesses d
set definition = d.definition || '{"history": true}'::jsonb
where d.business_id in (
  '10000000-0000-4000-b000-000000000001',
  '10000000-0000-4000-b000-000000000002'
);
