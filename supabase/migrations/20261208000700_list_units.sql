-- Units on what an order asks (A3b of docs/agent/plans/analytics-plan.md).
-- An item that asks a quantity, a check of a list that asks counts, may say
-- what it is counted in, so an order reads "ביקשו 3 חביות", not "3".
--
--   list_template_items  a unit on a check as on a number; a range still on a
--                        number only. A check keeps its unit when its list
--                        stops asking counts, as it keeps its usual count.
--   list_item_fields     the same rule for an item from JSON, a template's
--                        (save_list_template) and a typed list's (send_list).
--                        list_items never checked a unit's kind, and every
--                        list sent or opened from a template already copies
--                        its items' units.
--   insights_list_items  says an item's unit when every time it was asked
--                        used the same one, so the screen can add the amount;
--                        a new last column, so the function is made again.
--   templates            the order items whose hint named what they are
--                        counted in (חביות, בקבוקים, שקיות, חבילות) carry it
--                        as their unit instead, a version up each: the
--                        restaurant and cafe-bar's bar order, retail's floor
--                        order. A business opened before keeps its own items;
--                        a demo gets them at its next reset.
--
-- Nothing else changes: no policy, no key, no grant beyond the read made again.

------------------------------------------------------------------------------
-- 1. A template's items

-- 20261109000600_lists.sql's check, "only numbers have a unit and a range",
-- unnamed there, found by what it says.
do $$
declare
  old_check text;
begin
  select c.conname into strict old_check
  from pg_constraint c
  where c.conrelid = 'public.list_template_items'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%unit IS NULL%';
  execute format('alter table public.list_template_items drop constraint %I', old_check);
end;
$$;

alter table public.list_template_items
  add constraint list_template_items_range_kind_check
    check (kind = 'number' or (min_value is null and max_value is null)),
  add constraint list_template_items_unit_kind_check
    check (kind in ('number', 'check') or unit is null);

------------------------------------------------------------------------------
-- 2. An item from JSON

-- private.list_item_fields of 20261110001500_list_photos.sql, a check taking
-- a unit too: a note and a photo have none, and only a number has a range.
create or replace function private.list_item_fields(
  raw jsonb,
  with_id boolean,
  out item_kind text,
  out item_label text,
  out item_hint text,
  out item_required boolean,
  out item_unit text,
  out item_min numeric,
  out item_max numeric,
  out item_quantity integer
)
language plpgsql
immutable
set search_path = ''
as $$
begin
  if jsonb_typeof(raw) is distinct from 'object' then
    raise exception 'An item must be an object' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(raw) as k (field)
    where k.field not in (
        'kind', 'label', 'hint', 'required', 'unit', 'min', 'max', 'defaultQuantity'
      )
      and not (with_id and k.field = 'id')
  ) then
    raise exception 'An item has a kind, a label, a hint, required, a unit, a range and a usual quantity'
      using errcode = '22023';
  end if;

  item_kind := raw ->> 'kind';
  if item_kind is null or item_kind not in ('check', 'number', 'note', 'photo') then
    raise exception 'An item is a check, a number, a note or a photo' using errcode = '22023';
  end if;
  item_label := private.json_text(raw -> 'label', 120, 'An item''s label');
  if item_label is null then
    raise exception 'An item needs a label' using errcode = '22023';
  end if;
  item_hint := private.json_text(raw -> 'hint', 200, 'An item''s hint');
  item_required := private.json_bool(raw -> 'required', true, 'Required');
  item_unit := private.json_text(raw -> 'unit', 12, 'The unit');
  item_min := private.json_num(raw -> 'min', -100000, 100000, 'The lowest value');
  item_max := private.json_num(raw -> 'max', -100000, 100000, 'The highest value');
  item_quantity := private.json_int(raw -> 'defaultQuantity', 1, 9999, 'The usual quantity');

  if item_kind not in ('number', 'check') and item_unit is not null then
    raise exception 'Only numbers and checks have a unit' using errcode = '22023';
  end if;
  if item_kind <> 'number' and (item_min is not null or item_max is not null) then
    raise exception 'Only numbers have a range' using errcode = '22023';
  end if;
  if item_min > item_max then
    raise exception 'The lowest value is above the highest' using errcode = '22023';
  end if;
  if item_kind <> 'check' and item_quantity is not null then
    raise exception 'Only checks have a usual quantity' using errcode = '22023';
  end if;
end;
$$;

-- Its grants as its first migration set them.
revoke execute on function private.list_item_fields(jsonb, boolean)
  from public, anon, authenticated;

------------------------------------------------------------------------------
-- 3. The items asked most, with their unit

-- public.insights_list_items of 20261208000200_insights.sql, with `unit` last:
-- the item's unit when every line counted had the same one, null when one
-- had none or another, so an amount is never added across units.
drop function public.insights_list_items(uuid, date, date);

create function public.insights_list_items(business uuid, start_day date, end_day date)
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

revoke execute on function public.insights_list_items(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_list_items(uuid, date, date) to authenticated;

------------------------------------------------------------------------------
-- 4. The templates' orders

-- In every list that asks counts, a check whose hint is only what it is
-- counted in takes it as its unit, and loses the hint.
update public.templates t
set version = t.version + 1,
  definition = jsonb_set(
    t.definition, '{listTemplates}',
    (
      select jsonb_agg(
        case
          when (lt.value ->> 'asksQuantities')::boolean is true then
            jsonb_set(lt.value, '{items}', (
              select jsonb_agg(
                case
                  when item.value ->> 'kind' = 'check'
                    and item.value ->> 'hint' in ('חביות', 'בקבוקים', 'שקיות', 'חבילות')
                    and not item.value ? 'unit'
                  then (item.value - 'hint')
                    || jsonb_build_object('unit', item.value ->> 'hint')
                  else item.value
                end
                order by item.ordinality
              )
              from jsonb_array_elements(lt.value -> 'items')
                with ordinality as item (value, ordinality)
            ))
          else lt.value
        end
        order by lt.ordinality
      )
      from jsonb_array_elements(t.definition -> 'listTemplates')
        with ordinality as lt (value, ordinality)
    )
  )
where jsonb_typeof(t.definition -> 'listTemplates') = 'array'
  and exists (
    select 1
    from jsonb_array_elements(t.definition -> 'listTemplates') as lt (value),
      jsonb_array_elements(lt.value -> 'items') as item (value)
    where (lt.value ->> 'asksQuantities')::boolean is true
      and item.value ->> 'kind' = 'check'
      and item.value ->> 'hint' in ('חביות', 'בקבוקים', 'שקיות', 'חבילות')
      and not item.value ? 'unit'
  );
