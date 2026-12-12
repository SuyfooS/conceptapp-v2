-- Departments D1a: the schedule and the clock know the department
-- (docs/agent/plans/departments-plan.md, sections 3 and 10).
--
-- A business's departments (20261109000600_lists.sql) so far reached its
-- lists, its chat groups and its prep screens, never its schedule or its
-- hours. Now:
--
--   * A placement on a shift (shift_assignments.department_id) is for a
--     department: its shift pattern's, where the scheduling settings give the
--     pattern one ("shifts": [{ "key", ..., "department": "kitchen" }]), else
--     its position's ("positions": [{ "key", "name", "department" }]), else
--     none. The pattern comes first: in a cleaning company or a clinic the
--     same position works in several departments, and a business without
--     positions places people with none. A writer that names a department
--     keeps it; a new position looks again. Set by a trigger before each
--     insert, so every writer is covered (the builder, a running week, a
--     swap, the demo's past shifts) without changing any of them.
--   * When the scheduling settings change a pattern's or a position's
--     department, the placements from today on that still hold what the
--     settings gave them follow; one a writer chose keeps it, and those of
--     days gone keep what they were for. A shift given another pattern looks
--     again the same way. Archiving a department moves no placement already
--     made: a reader takes an archived department as one that was.
--   * A punch (time_entries.department_id) is for the department of the
--     person's own shift at its start: a published shift of theirs that
--     starts at most two hours later or is under way, the nearest start
--     first, where that placement has a department. Else the person's only
--     department, else none ("לא משויך"). Set by a trigger before each insert,
--     so every way hours get in is covered (punching, a station, a manager's
--     added hours, the demo's history). A writer that names one keeps it.
--     A correction changes nothing here.
--   * The templates' positions get their usual departments: the restaurant's
--     waiter and host the floor, bartender the bar, cook the kitchen; the
--     café's barista its coffee bar, bartender the bar, cook the kitchen
--     (its waiters work the whole place, so none); the shop's cashier the
--     checkout, sales the floor, stock the stock room (its shift lead none).
--     The general template has no positions. Their shift patterns cross
--     departments, so none of them names one.
--   * Each business made from one of those templates gets the same, on the
--     positions it still has under those keys and only towards a department
--     it still has, and then every placement it has, past ones too, is set
--     from that. Past punches stay without a department: guessing them would
--     rewrite hours already paid.
--
-- Both references are composite and checked at commit, as every other
-- reference to a department is: a department is archived, never deleted, and
-- a business going (the demo reset) takes them and these rows together.
-- packages/db/database.types.ts gains the two columns.

------------------------------------------------------------------------------
-- 1. The columns

alter table public.shift_assignments
  add column department_id uuid,
  add foreign key (department_id, business_id)
    references public.departments (id, business_id) deferrable initially deferred;

create index shift_assignments_department_idx
  on public.shift_assignments (department_id, business_id);

comment on column public.shift_assignments.department_id is
  'The department this placement is for: its shift pattern''s, else its position''s; null for none.';

alter table public.time_entries
  add column department_id uuid,
  add foreign key (department_id, business_id)
    references public.departments (id, business_id) deferrable initially deferred;

create index time_entries_department_idx
  on public.time_entries (department_id, business_id);

comment on column public.time_entries.department_id is
  'The department these hours are for, set at the start: the shift''s, else the person''s only one; null for none.';

------------------------------------------------------------------------------
-- 2. A placement's department

-- The live department the scheduling settings `staffing` give a placement
-- on a shift of this pattern in this position: the pattern's, else the
-- position's. A key the business has no live department under counts as
-- none, and the position's is looked at next. Taking the settings as an
-- argument lets a change compare what the old ones gave with the new.
create function private.staffing_department(business uuid, staffing jsonb, pattern text, held text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select d.id
      from jsonb_array_elements(
        case when jsonb_typeof(staffing -> 'shifts') = 'array'
          then staffing -> 'shifts' else '[]'::jsonb end
      ) as p (value)
      join public.departments d
        on d.business_id = business
        and d.key = p.value ->> 'department'
        and d.archived_at is null
      where p.value ->> 'key' = pattern
        and jsonb_typeof(p.value -> 'department') = 'string'
      limit 1
    ),
    (
      select d.id
      from jsonb_array_elements(
        case when jsonb_typeof(staffing -> 'positions') = 'array'
          then staffing -> 'positions' else '[]'::jsonb end
      ) as p (value)
      join public.departments d
        on d.business_id = business
        and d.key = p.value ->> 'department'
        and d.archived_at is null
      where p.value ->> 'key' = held
        and jsonb_typeof(p.value -> 'department') = 'string'
      limit 1
    )
  )
$$;

-- The live department a placement on this shift in this position is for,
-- from the scheduling settings as they are now.
create function private.placement_department(business uuid, shift uuid, held text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.staffing_department(s.business_id, m.settings, s.pattern_key, held)
  from public.schedule_shifts s
  left join public.business_modules m
    on m.business_id = s.business_id and m.module_key = 'scheduling'::public.module_key
  where s.id = shift and s.business_id = business
$$;

-- Before a placement is written: one that names a department keeps it, one
-- given another position looks again, unless the same write names one.
create function private.set_placement_department()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.department_id is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.position_key is not distinct from old.position_key
    or new.department_id is distinct from old.department_id
  ) then
    return new;
  end if;
  new.department_id := private.placement_department(new.business_id, new.shift_id, new.position_key);
  return new;
end;
$$;

create trigger shift_assignments_department
  before insert or update of position_key on public.shift_assignments
  for each row execute function private.set_placement_department();

comment on trigger shift_assignments_department on public.shift_assignments is
  'Sets the placement''s department from its shift pattern, else its position (private.placement_department).';

-- A shift given another pattern: its placements that hold what the old
-- pattern gave them take what the new one gives; one a writer chose keeps it.
create function private.follow_shift_pattern()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.shift_assignments a
  set department_id = x.department
  from (
    select a2.shift_id, a2.user_id, a2.department_id as held_now,
      private.staffing_department(a2.business_id, m.settings, old.pattern_key, a2.position_key) as given,
      private.staffing_department(a2.business_id, m.settings, new.pattern_key, a2.position_key) as department
    from public.shift_assignments a2
    left join public.business_modules m
      on m.business_id = a2.business_id and m.module_key = 'scheduling'::public.module_key
    where a2.shift_id = new.id
  ) x
  where a.shift_id = x.shift_id
    and a.user_id = x.user_id
    and x.held_now is not distinct from x.given
    and x.department is distinct from x.given;
  return null;
end;
$$;

create trigger schedule_shifts_department
  after update of pattern_key on public.schedule_shifts
  for each row
  when (old.pattern_key is distinct from new.pattern_key)
  execute function private.follow_shift_pattern();

-- The scheduling settings giving a pattern or a position another department:
-- the placements from the business's today on that hold what the old
-- settings gave them take what the new ones give; one a writer chose keeps
-- it, and those before today keep theirs. The weeks from today's on are
-- taken first, for share and in the order a week's save takes them
-- (20261115000600_running_week_edge.sql), so a save beside this waits for it
-- rather than deadlocking with it.
create function private.follow_staffing_departments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  local_today date;
begin
  select (now() at time zone b.timezone)::date into local_today
  from public.businesses b
  where b.id = new.business_id;

  perform 1
  from public.schedule_weeks w
  where w.business_id = new.business_id
    and w.starts_on >= local_today - 6
  order by w.starts_on
  for share;

  update public.shift_assignments a
  set department_id = x.department
  from (
    select a2.shift_id, a2.user_id, a2.department_id as held_now,
      private.staffing_department(a2.business_id, old.settings, s.pattern_key, a2.position_key) as given,
      private.staffing_department(a2.business_id, new.settings, s.pattern_key, a2.position_key) as department
    from public.shift_assignments a2
    join public.schedule_shifts s on s.id = a2.shift_id
    where a2.business_id = new.business_id
      and s.day >= local_today
  ) x
  where a.shift_id = x.shift_id
    and a.user_id = x.user_id
    and x.held_now is not distinct from x.given
    and x.department is distinct from x.given;
  return null;
end;
$$;

create trigger business_modules_staffing_departments
  after update of settings on public.business_modules
  for each row
  when (
    new.module_key = 'scheduling'::public.module_key
    and (
      old.settings -> 'shifts' is distinct from new.settings -> 'shifts'
      or old.settings -> 'positions' is distinct from new.settings -> 'positions'
    )
  )
  execute function private.follow_staffing_departments();

------------------------------------------------------------------------------
-- 3. A punch's department

-- The department hours starting at this time are for: the person's own
-- published shift that starts at most two hours later or is under way, the
-- nearest start first, where that placement has a department; else the
-- person's only live department; else none.
create function private.hours_department(business uuid, person uuid, at_time timestamptz)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select a.department_id
      from public.businesses b
      join public.shift_assignments a on a.business_id = b.id and a.user_id = person
      join public.schedule_shifts s on s.id = a.shift_id
      join public.schedule_weeks w on w.id = s.week_id
      cross join lateral (
        select (s.day + s.starts_at) at time zone b.timezone as at_start,
          (s.day + (case when s.ends_at <= s.starts_at then 1 else 0 end) + s.ends_at)
            at time zone b.timezone as at_end
      ) times
      where b.id = business
        and w.schedule_published_at is not null
        and private.module_enabled(business, 'scheduling'::public.module_key)
        and s.day between (at_time at time zone b.timezone)::date - 1
          and (at_time at time zone b.timezone)::date + 1
        and at_time >= times.at_start - interval '2 hours'
        and at_time < times.at_end
        and a.department_id is not null
      order by abs(extract(epoch from at_time - times.at_start)), times.at_start
      limit 1
    ),
    (
      select (array_agg(m.department_id))[1]
      from public.department_members m
      join public.departments d on d.id = m.department_id and d.archived_at is null
      where m.business_id = business and m.user_id = person
      having count(*) = 1
    )
  )
$$;

create function private.set_hours_department()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.department_id is null then
    new.department_id := private.hours_department(new.business_id, new.user_id, new.clock_in);
  end if;
  return new;
end;
$$;

create trigger time_entries_department
  before insert on public.time_entries
  for each row execute function private.set_hours_department();

comment on trigger time_entries_department on public.time_entries is
  'Sets the hours'' department at their start: the shift''s, else the person''s only one (private.hours_department).';

revoke execute on function private.staffing_department(uuid, jsonb, text, text)
  from public, anon, authenticated, service_role;
revoke execute on function private.placement_department(uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke execute on function private.set_placement_department()
  from public, anon, authenticated, service_role;
revoke execute on function private.follow_shift_pattern()
  from public, anon, authenticated, service_role;
revoke execute on function private.follow_staffing_departments()
  from public, anon, authenticated, service_role;
revoke execute on function private.hours_department(uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function private.set_hours_department()
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 4. The templates' positions, and the businesses made from them

create temporary table d1_position_departments (
  template text not null,
  position_key text not null,
  department text not null,
  primary key (template, position_key)
);

insert into d1_position_departments (template, position_key, department)
values
  ('restaurant', 'waiter', 'floor'),
  ('restaurant', 'host', 'floor'),
  ('restaurant', 'bartender', 'bar'),
  ('restaurant', 'cook', 'kitchen'),
  ('cafe-bar', 'barista', 'coffee'),
  ('cafe-bar', 'bartender', 'bar'),
  ('cafe-bar', 'cook', 'kitchen'),
  ('retail', 'cashier', 'checkout'),
  ('retail', 'sales', 'floor'),
  ('retail', 'stock', 'stock');

-- Only towards a department the template has.
update public.templates t
set version = t.version + 1,
  definition = jsonb_set(
    t.definition,
    '{modules,scheduling,settings,positions}',
    (
      select jsonb_agg(
        case when m.department is null then p.value
          else p.value || jsonb_build_object('department', m.department) end
        order by p.ord
      )
      from jsonb_array_elements(t.definition #> '{modules,scheduling,settings,positions}')
        with ordinality as p (value, ord)
      left join d1_position_departments m
        on m.template = t.key
        and m.position_key = p.value ->> 'key'
        and exists (
          select 1
          from jsonb_array_elements(
            case when jsonb_typeof(t.definition -> 'departments') = 'array'
              then t.definition -> 'departments' else '[]'::jsonb end
          ) as dep (value)
          where dep.value ->> 'key' = m.department
        )
    )
  )
where jsonb_typeof(t.definition #> '{modules,scheduling,settings,positions}') = 'array'
  and jsonb_array_length(t.definition #> '{modules,scheduling,settings,positions}') > 0
  and exists (select 1 from d1_position_departments m where m.template = t.key);

-- A business's own positions: one that has no department yet, under a key its
-- template maps, towards a live department of the business under that key.
-- The settings' trigger sets the placements from today on; the rest below.
update public.business_modules bm
set settings = jsonb_set(
  bm.settings,
  '{positions}',
  (
    select jsonb_agg(
      case when p.value ? 'department' or d.key is null then p.value
        else p.value || jsonb_build_object('department', d.key) end
      order by p.ord
    )
    from jsonb_array_elements(bm.settings -> 'positions') with ordinality as p (value, ord)
    left join d1_position_departments m
      on m.template = b.template_key and m.position_key = p.value ->> 'key'
    left join public.departments d
      on d.business_id = bm.business_id and d.key = m.department and d.archived_at is null
  )
)
from public.businesses b
where b.id = bm.business_id
  and bm.module_key = 'scheduling'::public.module_key
  and jsonb_typeof(bm.settings -> 'positions') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(bm.settings -> 'positions') as p (value)
    join d1_position_departments m
      on m.template = b.template_key and m.position_key = p.value ->> 'key'
    join public.departments d
      on d.business_id = bm.business_id and d.key = m.department and d.archived_at is null
    where not p.value ? 'department'
  );

drop table d1_position_departments;

-- Every placement, past ones too, from the settings as they are now: those
-- the settings' trigger above didn't already set.
update public.shift_assignments a
set department_id = x.department
from (
  select a2.shift_id, a2.user_id,
    private.placement_department(a2.business_id, a2.shift_id, a2.position_key) as department
  from public.shift_assignments a2
  where a2.department_id is null
) x
where a.shift_id = x.shift_id
  and a.user_id = x.user_id
  and a.department_id is null
  and x.department is not null;
