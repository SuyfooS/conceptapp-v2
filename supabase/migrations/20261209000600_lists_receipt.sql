-- Departments D2a (docs/agent/plans/departments-plan.md, 4): "התקבל" on
-- orders between departments, the database alone. The department that asked
-- confirms what came: an amount for each item, which starts at what was given.
-- A difference is kept, never refused: the screen says it in words (D2b).
--
-- An order template turns it on (confirm_receipt), off by default, and only
-- an order: a list that asks how many and goes from a department to another.
-- Each list takes its template's switch when it is sent, as it takes
-- asks_quantities, so a change to the template leaves lists already sent as
-- they were. No global template turns it on: a business switches it on for
-- its own orders, from the list editor (D2b).
--
-- Who confirms: whoever sent the order or a member of the department that
-- asked, while their role sees the lists, or a list manager. Only once the
-- other department finished it; again later to correct the count, each time
-- in the activity log (lists.receive). It tells nobody. Opening the list
-- again forgets its receipt, as it forgets its finish.

------------------------------------------------------------------------------
-- 1. Where it is kept

alter table public.list_templates
  add column confirm_receipt boolean not null default false,
  add constraint list_templates_receipt_on_orders
    check (not confirm_receipt or (asks_quantities and from_department is not null));

comment on column public.list_templates.confirm_receipt is
  'The department that asked confirms what came ("התקבל"): orders only.';

alter table public.lists
  add column confirms_receipt boolean not null default false,
  add column received_at timestamptz,
  add column received_by uuid references public.profiles (id) on delete set null,
  add constraint lists_receipt_on_orders
    check (not confirms_receipt or (asks_quantities and from_department is not null)),
  add constraint lists_received_when_finished
    check (received_at is null or (confirms_receipt and status = 'finished')),
  add constraint lists_received_by_when_received
    check (received_by is null or received_at is not null);

create index lists_received_by_idx on public.lists (received_by);

comment on column public.lists.confirms_receipt is
  'Its template''s confirm_receipt, as it was when the list was sent.';
comment on column public.lists.received_at is
  'When the department that asked last confirmed what came.';

alter table public.list_items
  add column received integer check (received between 0 and 9999),
  add constraint list_items_received_on_checks check (kind = 'check' or received is null);

comment on column public.list_items.received is
  'How many came, as the department that asked counted them; starts at given.';

------------------------------------------------------------------------------
-- 2. A list takes its template's switch

create function private.list_takes_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.template_id is not null then
    new.confirms_receipt := coalesce(
      (select t.confirm_receipt from public.list_templates t
       where t.id = new.template_id and t.business_id = new.business_id),
      false
    ) and new.asks_quantities and new.from_department is not null;
  end if;
  return new;
end;
$$;

revoke execute on function private.list_takes_receipt() from public, anon, authenticated;

create trigger lists_take_receipt before insert on public.lists
  for each row execute function private.list_takes_receipt();

------------------------------------------------------------------------------
-- 3. Opened again, it forgets its receipt

-- reopen_list (and anything else that takes a list out of finished) leaves
-- it open; what came is counted again after the next finish.
create function private.list_forgets_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.received_at is not null then
    update public.list_items i
    set received = null
    where i.list_id = old.id and i.received is not null;
    new.received_at := null;
    new.received_by := null;
  end if;
  return new;
end;
$$;

revoke execute on function private.list_forgets_receipt() from public, anon, authenticated;

create trigger lists_forget_receipt
  before update of status on public.lists
  for each row
  when (old.status = 'finished' and new.status is distinct from 'finished')
  execute function private.list_forgets_receipt();

------------------------------------------------------------------------------
-- 4. Confirming what came

-- came: an object of item ids (each once, in any case) and how many came of
-- each, whole numbers from 0 to 9999, for the order's items that ask how many.
-- An item left out keeps its earlier count, or at the first receipt takes
-- what was given (nothing, if nothing was). Returns how many items came short
-- and how many came over; the log keeps each item's count, so opening the list
-- again (which forgets the receipt) loses nothing. Refused with a hint the app
-- reads: hidden (the role doesn't see the lists), no_receipt (the order
-- doesn't ask), not_finished (opened again meanwhile, or never finished).
create function public.receive_list(
  actor uuid,
  list uuid,
  came jsonb default '{}'::jsonb,
  at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.lists%rowtype;
  business uuid;
  counted jsonb := coalesce(came, '{}'::jsonb);
  again boolean;
  came_short integer;
  came_over integer;
begin
  -- Someone outside the business learns nothing, and holds no lock.
  select x.business_id into business from public.lists x where x.id = list;
  if business is null or not exists (
    select 1 from public.memberships m
    where m.business_id = business and m.user_id = actor and m.active
  ) then
    raise exception 'Unknown list' using errcode = 'P0002';
  end if;
  select x.* into l from public.lists x where x.id = list for update;
  if not found then
    raise exception 'Unknown list' using errcode = 'P0002';
  end if;
  perform private.lists_on(l.business_id);
  if not private.holds_perm(l.business_id, actor, 'lists.view') then
    raise exception 'The lists are hidden from this role'
      using errcode = '42501', hint = 'hidden';
  end if;
  if not (
    private.can_manage_lists(l.business_id, actor)
    or l.sent_by = actor
    or (l.from_department is not null and private.in_department(l.from_department, actor))
  ) then
    raise exception 'Only the department that asked confirms what came'
      using errcode = '42501';
  end if;
  if not l.confirms_receipt then
    raise exception 'This order doesn''t ask to confirm what came'
      using errcode = '55000', hint = 'no_receipt';
  end if;
  if l.status <> 'finished' then
    raise exception 'Only a finished order is received'
      using errcode = '55000', hint = 'not_finished';
  end if;

  if jsonb_typeof(counted) is distinct from 'object' then
    raise exception 'What came is an object of items and amounts' using errcode = '22023';
  end if;
  if (select count(distinct lower(c.item)) <> count(*) from jsonb_each(counted) as c (item, amount)) then
    raise exception 'An item is counted once' using errcode = '22023';
  end if;
  counted := (
    select coalesce(jsonb_object_agg(lower(c.item), c.amount), '{}'::jsonb)
    from jsonb_each(counted) as c (item, amount)
  );
  if exists (
    select 1
    from jsonb_each(counted) as c (item, amount)
    where case
      when c.item ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then not exists (
          select 1 from public.list_items i
          where i.id = c.item::uuid and i.list_id = l.id and i.kind = 'check'
        )
      else true
    end
  ) then
    raise exception 'Not an item of this order' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_each(counted) as c (item, amount)
    where case
      when jsonb_typeof(c.amount) = 'number'
        then (c.amount #>> '{}'::text[])::numeric
            <> trunc((c.amount #>> '{}'::text[])::numeric)
          or (c.amount #>> '{}'::text[])::numeric not between 0 and 9999
      else true
    end
  ) then
    raise exception 'An amount is a whole number from 0 to 9999' using errcode = '22023';
  end if;

  again := l.received_at is not null;

  update public.list_items i
  set received = case
      when counted ? i.id::text then (counted ->> i.id::text)::numeric::integer
      else coalesce(i.received, i.given)
    end
  where i.list_id = l.id and i.kind = 'check';

  select (count(*) filter (where i.received < i.given))::integer,
    (count(*) filter (where i.received > coalesce(i.given, 0)))::integer
  into came_short, came_over
  from public.list_items i
  where i.list_id = l.id and i.kind = 'check';

  update public.lists x
  set received_at = at_time, received_by = actor
  where x.id = l.id;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    l.business_id, actor, 'lists.receive',
    jsonb_build_object(
      'list', l.id,
      'name', l.name,
      'from_department', l.from_department,
      'department', l.recipient_department,
      'short', came_short,
      'over', came_over,
      'again', again,
      'items', (
        select coalesce(jsonb_agg(
          jsonb_build_object('item', i.id, 'label', i.label, 'unit', i.unit,
            'given', i.given, 'received', i.received)
          order by i.position), '[]'::jsonb)
        from public.list_items i
        where i.list_id = l.id and i.kind = 'check'
      )
    )
  );

  return jsonb_build_object('short', came_short, 'over', came_over);
end;
$$;

revoke execute on function public.receive_list(uuid, uuid, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.receive_list(uuid, uuid, jsonb, timestamptz) to service_role;

------------------------------------------------------------------------------
-- 5. The editor saves the switch

-- save_list_template of 20261115001900_named_roles_lists.sql, which takes
-- confirmReceipt beside asksQuantities: refused on anything but an order;
-- left out, a saved template keeps its own; a template that stops being an
-- order stops confirming.
create or replace function public.save_list_template(
  actor uuid,
  business uuid,
  template jsonb,
  seen_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text;
  existing public.list_templates%rowtype;
  tid uuid;
  new_version integer;
  is_new boolean;
  new_name text;
  new_note text;
  rk text;
  rd uuid;
  rs text;
  rr public.member_role;
  rn uuid;
  asking uuid;
  asks boolean;
  confirm boolean;
  wanted_items jsonb;
  wanted_schedules jsonb;
  entry jsonb;
  place integer;
  entry_id uuid;
  f record;
  s record;
  kept uuid[] := '{}'::uuid[];
  item_count integer;
  schedule_count integer;
begin
  if not (
    private.can_manage_lists(business, actor)
    or exists (select 1 from public.platform_staff ps where ps.user_id = actor)
  ) then
    raise exception 'List managers and the team only' using errcode = '42501';
  end if;
  select b.timezone into tz from public.businesses b where b.id = business;
  if not found then
    raise exception 'Unknown business' using errcode = 'P0002';
  end if;
  perform private.lists_on(business);

  if jsonb_typeof(template) is distinct from 'object' then
    raise exception 'A template must be an object' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(template) as k (field)
    where k.field not in (
      'id', 'name', 'note', 'recipient', 'fromDepartment', 'asksQuantities', 'confirmReceipt',
      'items', 'schedules'
    )
  ) then
    raise exception 'A template has a name, a note, a recipient, an asking department, items and schedules'
      using errcode = '22023';
  end if;

  new_name := private.json_text(template -> 'name', 60, 'The name');
  if new_name is null then
    raise exception 'A template needs a name' using errcode = '22023';
  end if;
  new_note := private.json_text(template -> 'note', 300, 'The note');

  if coalesce(jsonb_typeof(template -> 'recipient'), 'null') <> 'null' then
    select r.to_kind, r.to_department, r.to_shift, r.to_role, r.to_named
    into rk, rd, rs, rr, rn
    from private.list_recipient(
      business, template -> 'recipient', array['department', 'shift', 'role']
    ) as r;
  end if;

  asking := private.json_uuid(template -> 'fromDepartment', 'The department that asks');
  if asking is not null then
    if not exists (
      select 1 from public.departments d
      where d.id = asking and d.business_id = business and d.archived_at is null
    ) then
      raise exception 'Not a department of this business' using errcode = '22023';
    end if;
    if rk is distinct from 'department' or rd = asking then
      raise exception 'An order goes from its department to another one'
        using errcode = '22023';
    end if;
  end if;
  asks := private.json_bool(template -> 'asksQuantities', false, 'Asks for quantities');
  -- "התקבל": only an order, which asks how many and goes from a department.
  -- Left out, a saved template keeps its own, and a new one starts without.
  confirm := private.json_bool(template -> 'confirmReceipt', null::boolean, 'Confirms receipt');
  if confirm and (asking is null or not asks) then
    raise exception 'Only an order that asks how many confirms what came'
      using errcode = '22023';
  end if;

  wanted_items := template -> 'items';
  if jsonb_typeof(wanted_items) is distinct from 'array' then
    raise exception 'A template has from 1 to 60 items' using errcode = '22023';
  end if;
  if jsonb_array_length(wanted_items) not between 1 and 60 then
    raise exception 'A template has from 1 to 60 items' using errcode = '22023';
  end if;
  wanted_schedules := coalesce(template -> 'schedules', '[]'::jsonb);
  if jsonb_typeof(wanted_schedules) = 'null' then
    wanted_schedules := '[]'::jsonb;
  end if;
  if jsonb_typeof(wanted_schedules) <> 'array' then
    raise exception 'A template has at most 7 schedules' using errcode = '22023';
  end if;
  if jsonb_array_length(wanted_schedules) > 7 then
    raise exception 'A template has at most 7 schedules' using errcode = '22023';
  end if;

  tid := private.json_uuid(template -> 'id', 'The template''s id');
  if tid is null then
    -- Under the business's lock, so two saves at once can't pass the cap.
    perform 1 from public.businesses b where b.id = business for no key update;
    if (
      select count(*) from public.list_templates t
      where t.business_id = business and t.archived_at is null
    ) >= 100 then
      raise exception 'A business keeps at most 100 lists' using errcode = '22023';
    end if;
    insert into public.list_templates (
      business_id, name, note, recipient_kind, recipient_department, recipient_shift,
      recipient_role, recipient_named_role, from_department, asks_quantities, confirm_receipt,
      position, created_by, updated_by
    )
    values (
      business, new_name, new_note, rk, rd, rs, rr, rn, asking, asks, coalesce(confirm, false),
      (
        select coalesce(max(t.position) + 1, 0)
        from public.list_templates t
        where t.business_id = business
      )::smallint,
      actor, actor
    )
    returning id, version into tid, new_version;
    is_new := true;
  else
    select t.* into existing
    from public.list_templates t
    where t.id = tid and t.business_id = business
    for update;
    if not found then
      raise exception 'Unknown template' using errcode = 'P0002';
    end if;
    if existing.archived_at is not null then
      raise exception 'The template was removed' using errcode = '55000';
    end if;
    if seen_version is not null and seen_version <> existing.version then
      raise exception 'The template changed since it was read' using errcode = '40001';
    end if;
    new_version := existing.version + 1;
    update public.list_templates t
    set name = new_name,
      note = new_note,
      recipient_kind = rk,
      recipient_department = rd,
      recipient_shift = rs,
      recipient_role = rr,
      recipient_named_role = rn,
      from_department = asking,
      asks_quantities = asks,
      confirm_receipt = coalesce(confirm, existing.confirm_receipt)
        and asking is not null and asks,
      version = new_version,
      updated_by = actor
    where t.id = tid;
    is_new := false;
  end if;

  for entry, place in
    select e.value, e.ordinality::integer
    from jsonb_array_elements(wanted_items) with ordinality as e (value, ordinality)
  loop
    select * into f from private.list_item_fields(entry, true);
    entry_id := private.json_uuid(entry -> 'id', 'An item''s id');
    if entry_id = any (kept) then
      raise exception 'An item is there twice' using errcode = '22023';
    end if;
    if entry_id is null then
      insert into public.list_template_items (
        template_id, business_id, position, kind, label, hint, required, unit,
        min_value, max_value, default_quantity
      )
      values (
        tid, business, (place - 1)::smallint, f.item_kind, f.item_label, f.item_hint,
        f.item_required, f.item_unit, f.item_min, f.item_max, f.item_quantity
      )
      returning id into entry_id;
    else
      update public.list_template_items i
      set position = (place - 1)::smallint,
        kind = f.item_kind,
        label = f.item_label,
        hint = f.item_hint,
        required = f.item_required,
        unit = f.item_unit,
        min_value = f.item_min,
        max_value = f.item_max,
        default_quantity = f.item_quantity
      where i.id = entry_id and i.template_id = tid;
      if not found then
        raise exception 'Not an item of this template' using errcode = '22023';
      end if;
    end if;
    kept := kept || entry_id;
  end loop;
  delete from public.list_template_items i
  where i.template_id = tid and i.id <> all (kept);
  item_count := cardinality(kept);

  kept := '{}'::uuid[];
  for entry, place in
    select e.value, e.ordinality::integer
    from jsonb_array_elements(wanted_schedules) with ordinality as e (value, ordinality)
  loop
    select * into s from private.list_schedule_fields(business, entry);
    entry_id := private.json_uuid(entry -> 'id', 'A schedule''s id');
    if entry_id = any (kept) then
      raise exception 'A schedule is there twice' using errcode = '22023';
    end if;
    if entry_id is null then
      insert into public.list_schedules (
        template_id, business_id, position, days, anchor, shift_key, opens_offset,
        due_offset, recipient_kind, recipient_user, recipient_department,
        recipient_shift, recipient_role, recipient_named_role, active, starts_on
      )
      values (
        tid, business, (place - 1)::smallint, s.at_days, s.at_anchor, s.at_shift,
        s.at_opens, s.at_due, s.for_kind, s.for_user, s.for_department, s.for_shift,
        s.for_role, s.for_named, s.is_active, (now() at time zone tz)::date
      )
      returning id into entry_id;
    else
      -- Edited in place, keeping its id, so the day's list never opens twice.
      update public.list_schedules ls
      set position = (place - 1)::smallint,
        days = s.at_days,
        anchor = s.at_anchor,
        shift_key = s.at_shift,
        opens_offset = s.at_opens,
        due_offset = s.at_due,
        recipient_kind = s.for_kind,
        recipient_user = s.for_user,
        recipient_department = s.for_department,
        recipient_shift = s.for_shift,
        recipient_role = s.for_role,
        recipient_named_role = s.for_named,
        active = s.is_active,
        -- Other days or hours, or on again: it counts from now.
        opens_from = case
          when not (ls.days @> s.at_days and ls.days <@ s.at_days)
            or ls.anchor is distinct from s.at_anchor
            or ls.shift_key is distinct from s.at_shift
            or ls.opens_offset <> s.at_opens
            or ls.due_offset <> s.at_due
            or (not ls.active and s.is_active)
            then now()
          else ls.opens_from
        end
      where ls.id = entry_id and ls.template_id = tid;
      if not found then
        raise exception 'Not a schedule of this template' using errcode = '22023';
      end if;
    end if;
    kept := kept || entry_id;
  end loop;
  delete from public.list_schedules ls
  where ls.template_id = tid and ls.id <> all (kept);
  schedule_count := cardinality(kept);

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    business, actor, 'lists.template.save',
    jsonb_build_object(
      'template', tid,
      'name', new_name,
      'created', is_new,
      'items', item_count,
      'schedules', schedule_count
    )
  );

  return jsonb_build_object('id', tid, 'version', new_version);
end;
$$;
