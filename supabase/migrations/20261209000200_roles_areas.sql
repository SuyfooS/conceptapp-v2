-- Roles R13a (docs/agent/plans/roles-depth-plan.md, 3.1): every module area
-- but the clock can go down to none, closed in the database. Nothing changes
-- for anyone yet: each new key is held by default by every role that reads
-- the area today, and the roles screen offers none only from R13b on.
--
--   * Four keys, one an area's view: scheduling.view, lists.view, chat.use,
--     order_taking.view. Settable, managers and workers by default, owners
--     always, accountants never (they are off the staff and read none of it
--     today). Each area's edit, and lists.fix (a switch at view), requires its
--     view, so a role whose view goes off loses the rest with it
--     (private.role_holds follows requires). The clock keeps view as its
--     least until the lawyer answers on recording hours (Orel, 15 November
--     2026; the plan's default 1).
--   * A key given to one person now holds only while they hold the first key
--     of its chain, its area's view (the security review of the plan): a
--     personal schedule.edit no longer writes while the schedule is hidden.
--     The rest of the chain still doesn't bind it, as before (a worker given
--     announcing announces without moderating). Only clock.payroll and
--     people.files are given to one person from the app today, and neither
--     requires anything, so nobody's access changes.
--   * The reads: each area's read policies for the staff add the area's view
--     (private.businesses_holding, asked once a query, a view session as a
--     role included); the builders', the list runners' and the pay holders'
--     branches already ask keys that now require it. The reads that skip RLS
--     ask it too: order taking's (private.order_access, which order_floor,
--     order_mine, order_detail, order_till and order_favourites call; and
--     order_menu, order_prep and order_mode), the lists' holders
--     (private.holds_list: filling, the tab's count, my_open_lists, and
--     private.list_holders: who a list's lines go to) and chat's one gate
--     (private.chat_reads_from: its policies, chat_inbox, chat_page,
--     chat_version and the file route), with private.chat_members (who a
--     message tells) and private.direct_chat (both people hold chat). A swap
--     is never offered to, taken by or approved for someone whose schedule
--     is hidden (private.check_can_take, hint 'hidden').
--   * New lines of the schedule, the lists and order taking go only to those
--     who hold the module's view (private.notify); chat's through
--     private.chat_members. Lines already written stay: they say what
--     happened while the person could see it, and the notifications' read
--     policy and public.unread_counts are unchanged.
--   * Left as they are: official documents (a person whose chat is hidden
--     still gets their papers: private.chat_staff is unchanged), the
--     departments and who is in them (the lists, chat and order taking all
--     read them), the module settings, and the clock.
--
-- Every function is replaced from its latest version with only the change
-- named above it, in place with the same signature, so its grants stay.

------------------------------------------------------------------------------
-- 1. The keys

-- The manifests declare the same (modules/permissions.db.test.ts keeps the
-- two equal).
insert into public.permission_keys (key, module_key, area, default_roles, by_owner, requires, settable)
values
  ('scheduling.view', 'scheduling', 'scheduling', '{manager,worker}'::public.member_role[], false, null, true),
  ('lists.view', 'lists', 'lists', '{manager,worker}'::public.member_role[], false, null, true),
  ('chat.use', 'chat', 'chat', '{manager,worker}'::public.member_role[], false, null, true),
  ('order_taking.view', 'order_taking', 'order_taking', '{manager,worker}'::public.member_role[], false, null, true);

update public.permission_keys k
set requires = x.view
from (
  values
    ('schedule.edit', 'scheduling.view'),
    ('lists.manage', 'lists.view'),
    ('lists.fix', 'lists.view'),
    ('chat.moderate', 'chat.use'),
    ('order_taking.edit', 'order_taking.view')
) as x (key, view)
where k.key = x.key and k.requires is null;

------------------------------------------------------------------------------
-- 2. A key given to one person needs its area's view

-- 20261115001500_named_roles.sql's, with a key given to the person held only
-- while they hold the key its chain of requires ends at (scheduling.view
-- for schedule.publish, team.view for team.edit), and nothing more of the
-- chain, as before. A key that requires nothing needs nothing.
create or replace function private.holds_perm(business uuid, person uuid, perm_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships m
    where m.business_id = business
      and m.user_id = person
      and m.active
      and (
        m.role = 'owner'
        or (m.role = 'accountant' and perm_key = any (private.accountant_perms()))
        or (
          private.is_staff_role(m.role)
          and (
            (
              perm_key = any (m.perms)
              and not exists (
                with recursive chain (need) as (
                  select k.requires
                  from public.permission_keys k
                  where k.key = perm_key and k.requires is not null
                  union
                  select k.requires
                  from chain c
                  join public.permission_keys k on k.key = c.need
                  where k.requires is not null
                )
                select 1
                from chain c
                join public.permission_keys r on r.key = c.need and r.requires is null
                where not private.holds_perm(business, person, r.key)
              )
            )
            or (
              private.role_gives(m.business_id, m.role, perm_key, m.named_role)
              and not exists (
                select 1
                from public.permission_keys k
                where k.key = perm_key
                  and k.requires is not null
                  and not private.holds_perm(business, person, k.requires)
              )
            )
          )
        )
      )
  )
$$;

------------------------------------------------------------------------------
-- 3. The schedule

alter policy "members read their business's weeks" on public.schedule_weeks
  using (
    private.module_enabled(business_id, 'scheduling')
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and business_id in (select private.businesses_holding('scheduling.view'))
  );

alter policy "people read their own availability" on public.availability_submissions
  using (
    user_id = (select auth.uid())
    and private.module_enabled(business_id, 'scheduling')
    and private.is_staff_member(business_id)
    and business_id in (select private.businesses_holding('scheduling.view'))
  );

alter policy "members read published shifts" on public.schedule_shifts
  using (
    private.module_enabled(business_id, 'scheduling')
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and private.week_published(week_id)
    and business_id in (select private.businesses_holding('scheduling.view'))
  );

alter policy "members read published assignments" on public.shift_assignments
  using (
    private.module_enabled(business_id, 'scheduling')
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and private.shift_published(shift_id)
    and business_id in (select private.businesses_holding('scheduling.view'))
  );

alter policy "members read their business's swaps" on public.shift_swaps
  using (
    private.module_enabled(business_id, 'scheduling')
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and business_id in (select private.businesses_holding('scheduling.view'))
  );

-- 20261110000300_payroll_access.sql's, with the schedule's view: who may
-- work a shift in place of someone else sees the schedule.
create or replace function private.check_can_take(shift uuid, person uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.schedule_shifts%rowtype;
begin
  select * into s from public.schedule_shifts where id = shift;

  if not exists (
    select 1 from public.memberships m
    where m.business_id = s.business_id and m.user_id = person and m.active
  ) then
    raise exception 'Only active members of the business can take a shift'
      using errcode = '42501';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.business_id = s.business_id and m.user_id = person
      and not private.is_staff_role(m.role)
  ) then
    raise exception 'An accountant is not on the staff' using errcode = '42501';
  end if;

  if not private.holds_perm(s.business_id, person, 'scheduling.view') then
    raise exception 'The schedule is hidden from their role'
      using errcode = '42501', hint = 'hidden';
  end if;

  if exists (
    select 1 from public.shift_assignments a
    where a.shift_id = shift and a.user_id = person
  ) then
    raise exception 'Already on this shift' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.shift_assignments a
    join public.schedule_shifts o on o.id = a.shift_id
    where a.user_id = person
      and o.business_id = s.business_id
      and o.id <> shift
      and private.shift_span(o.id) && private.shift_span(shift)
  ) then
    raise exception 'Works another shift at the same time' using errcode = '22023';
  end if;
end;
$$;

------------------------------------------------------------------------------
-- 4. The lists

-- 20261115001200_roles_lists.sql's, with the lists' view over the live
-- templates the staff read (running the lists requires it already).
alter policy "members read their business's list templates" on public.list_templates
  using (
    private.module_enabled(business_id, 'lists')
    and (
      (archived_at is null
        and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
        and business_id in (select private.businesses_holding('lists.view')))
      or business_id in (select private.businesses_holding('lists.manage'))
    )
  );

-- 20261115001200_roles_lists.sql's, with the lists' view over the whole
-- read, once a query. private.sees_list stays as it was: its other caller,
-- public.set_member_role, settles a person's list lines by the role they
-- leave.
alter policy "people read the lists they see" on public.lists
  using (
    private.module_enabled(business_id, 'lists')
    and business_id in (select private.businesses_holding('lists.view'))
    and (
      business_id in (select private.businesses_holding('lists.manage'))
      or private.sees_list(id, (select auth.uid()))
    )
  );

-- 20261115001900_named_roles_lists.sql's, with the lists' view: a list to a
-- department, a role or a person is held only by those of them who see the
-- lists.
create or replace function private.holds_list(list uuid, person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.lists l
    join public.memberships m
      on m.business_id = l.business_id and m.user_id = person and m.active
      and private.is_staff_role(m.role)
      and private.holds_perm(l.business_id, person, 'lists.view')
    where l.id = list
      and case l.recipient_kind
        when 'department' then exists (
          select 1 from public.department_members dm
          where dm.department_id = l.recipient_department and dm.user_id = person
        )
        -- A role the business named: those who hold it; the role itself:
        -- everyone in it, those in a role named on it among them.
        when 'role' then m.role = l.recipient_role
          and (l.recipient_named_role is null or m.named_role = l.recipient_named_role)
        else exists (
          select 1 from public.list_people p
          where p.list_id = l.id and p.user_id = person
        )
      end
  )
$$;

-- 20261115001900_named_roles_lists.sql's, the same way as private.holds_list.
create or replace function private.list_holders(list uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  -- Those the list reaches first (`offset 0` keeps them apart), then the
  -- lists' view of each of them alone.
  select coalesce(array_agg(h.user_id order by h.user_id), '{}'::uuid[])
  from (
    select l.business_id, m.user_id
    from public.lists l
    join public.memberships m
      on m.business_id = l.business_id and m.active and private.is_staff_role(m.role)
    where l.id = list
      and case l.recipient_kind
        when 'department' then exists (
          select 1 from public.department_members dm
          where dm.department_id = l.recipient_department and dm.user_id = m.user_id
        )
        -- As private.holds_list: a named role's holders, or the whole role.
        when 'role' then m.role = l.recipient_role
          and (l.recipient_named_role is null or m.named_role = l.recipient_named_role)
        else exists (
          select 1 from public.list_people p
          where p.list_id = l.id and p.user_id = m.user_id
        )
      end
    offset 0
  ) h
  where private.holds_perm(h.business_id, h.user_id, 'lists.view')
$$;

------------------------------------------------------------------------------
-- 5. Chat

-- 20261111000200_chat.sql's, with chat.use: nothing for someone whose chat
-- is hidden, in any conversation.
create or replace function private.chat_reads_from(conversation uuid, person uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select case c.kind
    when 'direct' then
      case
        when person in (c.person_a, c.person_b) and private.chat_staff(c.business_id, person)
        then '-infinity'::timestamptz
      end
    when 'team' then (
      select case
        when private.chat_moderates(c.business_id, person)
          or not private.chat_history_from_joining()
        then '-infinity'::timestamptz
        else m.staff_since
      end
      from public.memberships m
      where m.business_id = c.business_id
        and m.user_id = person
        and m.active
        and private.is_staff_role(m.role)
    )
    when 'department' then
      case
        when private.chat_moderates(c.business_id, person) then '-infinity'::timestamptz
        else (
          select case
            when private.chat_history_from_joining()
            then greatest(dm.added_at, m.staff_since)
            else '-infinity'::timestamptz
          end
          from public.department_members dm
          join public.departments d on d.id = dm.department_id and d.archived_at is null
          join public.memberships m
            on m.business_id = dm.business_id and m.user_id = dm.user_id
            and m.active and private.is_staff_role(m.role)
          where dm.department_id = c.department_id and dm.user_id = person
        )
      end
  end
  from public.chat_conversations c
  where c.id = conversation
    and private.module_enabled(c.business_id, 'chat'::public.module_key)
    and private.holds_perm(c.business_id, person, 'chat.use')
$$;

-- 20261111000200_chat.sql's, with chat.use: a new message tells only those
-- who read it.
create or replace function private.chat_members(conversation uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  -- The conversation's people first (`offset 0` keeps them apart: a private
  -- chat's two, not the whole staff), then chat.use of each of them alone.
  select coalesce(array_agg(h.user_id order by h.user_id), '{}'::uuid[])
  from (
    select c.business_id, m.user_id
    from public.chat_conversations c
    join public.memberships m
      on m.business_id = c.business_id and m.active and private.is_staff_role(m.role)
    where c.id = conversation
      and case c.kind
        when 'direct' then m.user_id in (c.person_a, c.person_b)
        when 'team' then true
        when 'department' then private.in_department(c.department_id, m.user_id)
          or private.chat_moderates(c.business_id, m.user_id)
        else false
      end
    offset 0
  ) h
  where private.holds_perm(h.business_id, h.user_id, 'chat.use')
$$;

-- 20261111000200_chat.sql's, with chat.use for both people: nobody whose
-- chat is hidden starts a private chat or is written to in one.
create or replace function private.direct_chat(business uuid, actor uuid, partner uuid)
returns public.chat_conversations
language plpgsql
security definer
set search_path = ''
as $$
declare
  conv public.chat_conversations%rowtype;
begin
  if partner is null or partner = actor or not private.chat_staff(business, partner)
    or not private.holds_perm(business, partner, 'chat.use')
    or not private.holds_perm(business, actor, 'chat.use')
  then
    raise exception 'Someone else on the staff' using errcode = '42501';
  end if;

  insert into public.chat_conversations (business_id, kind, person_a, person_b)
  values (business, 'direct', least(actor, partner), greatest(actor, partner))
  on conflict (business_id, person_a, person_b) where kind = 'direct' do nothing;

  select x.* into conv
  from public.chat_conversations x
  where x.business_id = business
    and x.kind = 'direct'
    and x.person_a = least(actor, partner)
    and x.person_b = greatest(actor, partner)
  for update;
  return conv;
end;
$$;

------------------------------------------------------------------------------
-- 6. Taking orders

alter policy "the staff read the places while taking orders is on" on public.order_places
  using (
    private.order_taking_on(business_id)
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and business_id in (select private.businesses_holding('order_taking.view'))
  );

alter policy "the staff read the menu's categories while taking orders is on" on public.menu_categories
  using (
    private.order_taking_on(business_id)
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and business_id in (select private.businesses_holding('order_taking.view'))
  );

alter policy "the staff read the menu's items while taking orders is on" on public.menu_items
  using (
    private.order_taking_on(business_id)
    and (private.is_staff_member(business_id) or private.is_viewing_staff(business_id))
    and business_id in (select private.businesses_holding('order_taking.view'))
  );

-- 20261120000300_order_taking_orders.sql's, with order_taking.view first.
create or replace function private.order_access(business uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  reader uuid := (select auth.uid());
  refusal text;
begin
  if not private.order_taking_on(business)
    or business not in (select private.businesses_holding('order_taking.view'))
  then
    raise exception 'Unknown orders' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.memberships m
    where m.business_id = business
      and m.user_id = reader
      and m.active
      and private.is_staff_role(m.role)
  ) then
    if private.runs_orders(business, reader) then
      return 'runs';
    end if;
    refusal := private.order_taker_refusal(business, reader, now());
    if refusal = 'not_taker' then
      raise exception 'Unknown orders' using errcode = 'P0002';
    end if;
    if refusal is not null then
      raise exception 'Orders are read during a shift' using errcode = '42501', hint = refusal;
    end if;
    return 'takes';
  end if;
  if private.is_viewing_staff(business) then
    if exists (
      select 1 from private.viewed_perms() v
      where v.business_id = business and v.perm = 'order_taking.edit'
    ) then
      return 'view_runs';
    end if;
    return 'view';
  end if;
  raise exception 'Unknown orders' using errcode = 'P0002';
end;
$$;

-- 20261117000500_order_taking_menu.sql's, with order_taking.view.
create or replace function public.order_menu(business uuid, known_version bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_version bigint;
begin
  if not (
    private.order_taking_on(business)
    and (private.is_staff_member(business) or private.is_viewing_staff(business))
    and business in (select private.businesses_holding('order_taking.view'))
  ) then
    raise exception 'Unknown menu' using errcode = 'P0002';
  end if;

  select v.version into current_version
  from private.menu_versions v
  where v.business_id = business;
  current_version := coalesce(current_version, 0);
  if known_version = current_version then
    return null;
  end if;

  return jsonb_build_object(
    'version', current_version,
    'categories', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', c.id, 'name', c.name, 'department', c.department_id)
        order by c.position, c.created_at, c.id
      ), '[]'::jsonb)
      from public.menu_categories c
      where c.business_id = business and c.archived_at is null
    ),
    'items', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', i.id,
          'category', i.category_id,
          'name', i.name,
          'description', i.description,
          'priceAgorot', i.price_agorot,
          'department', i.department_id,
          -- As private.line_route has it, in the same query.
          'route', d.id,
          'available', i.available,
          'optionGroups', i.option_groups,
          'version', i.version
        )
        order by c.position, c.created_at, c.id, i.position, i.created_at, i.id
      ), '[]'::jsonb)
      from public.menu_items i
      join public.menu_categories c on c.id = i.category_id and c.business_id = i.business_id
      left join public.departments d
        on d.id = coalesce(i.department_id, c.department_id)
        and d.business_id = i.business_id
        and d.archived_at is null
      where i.business_id = business
        and i.archived_at is null
        and c.archived_at is null
    ),
    'places', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', p.id, 'name', p.name)
        order by p.position, p.created_at, p.id
      ), '[]'::jsonb)
      from public.order_places p
      where p.business_id = business and p.archived_at is null
    )
  );
end;
$$;

-- 20261120000300_order_taking_orders.sql's, with order_taking.view first.
create or replace function public.order_prep(business uuid, known_version bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  reader uuid := (select auth.uid());
  on_staff boolean;
  every_department boolean := false;
  own uuid[];
  current_version bigint;
  today date;
begin
  if not private.order_taking_on(business)
    or business not in (select private.businesses_holding('order_taking.view'))
  then
    raise exception 'Unknown orders' using errcode = 'P0002';
  end if;
  on_staff := exists (
    select 1 from public.memberships m
    where m.business_id = business
      and m.user_id = reader
      and m.active
      and private.is_staff_role(m.role)
  );
  if on_staff then
    select coalesce(array_agg(d.id order by d.position, d.key), '{}'::uuid[]) into own
    from public.departments d
    where d.business_id = business
      and d.archived_at is null
      and private.in_department(d.id, reader);
    every_department := private.runs_orders(business, reader);
    if cardinality(own) = 0 and not every_department then
      raise exception 'Unknown orders' using errcode = 'P0002';
    end if;
  elsif private.is_viewing_staff(business) then
    own := '{}'::uuid[];
    every_department := true;
  else
    raise exception 'Unknown orders' using errcode = 'P0002';
  end if;

  -- Seen by someone of its department.
  if on_staff and exists (
    select 1
    from public.order_tickets t
    join public.orders o on o.id = t.order_id and o.business_id = t.business_id
    where t.business_id = business
      and t.status = 'new'
      and t.kitchen_seen_at is null
      and o.status = 'open'
      and t.department_id = any (own)
  ) then
    perform 1 from public.businesses b where b.id = business for no key update;
    update public.order_tickets t
    set kitchen_seen_at = now()
    from public.orders o
    where o.id = t.order_id
      and o.business_id = t.business_id
      and t.business_id = business
      and t.status = 'new'
      and t.kitchen_seen_at is null
      and o.status = 'open'
      and t.department_id = any (own);
    perform private.bump_order_version(business);
  end if;

  select v.version into current_version
  from private.order_versions v
  where v.business_id = business;
  current_version := coalesce(current_version, 0);
  if known_version = current_version then
    return null;
  end if;
  today := private.order_business_day(business, now());

  return jsonb_build_object(
    'version', current_version,
    'now', now(),
    'departments', case
      when every_department then (
        select coalesce(jsonb_agg(d.id order by d.position, d.key), '[]'::jsonb)
        from public.departments d
        where d.business_id = business and d.archived_at is null
      )
      else to_jsonb(own)
    end,
    'tickets', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'order', o.id,
          'department', t.department_id,
          'placeName', p.name,
          'takeaway', o.takeaway_no,
          'status', t.status,
          'sentAt', r.sent_at,
          'firedAt', t.fired_at,
          'readyAt', t.ready_at,
          'sentBy', case when o.day = today then r.sent_by end,
          'lines', (
            select coalesce(jsonb_agg(
              jsonb_build_object(
                'id', l.id,
                'name', l.name,
                'choices', (
                  select coalesce(jsonb_agg(c.value -> 'optionName' order by c.n), '[]'::jsonb)
                  from jsonb_array_elements(l.choices) with ordinality as c (value, n)
                ),
                'quantity', l.quantity,
                'note', l.note,
                'allergy', l.allergy,
                'state', case
                  when l.taken_back_at is not null then 'takenBack'
                  when l.cancelled_at is not null then 'cancelled'
                  else 'live'
                end
              )
              order by l.position, l.id
            ), '[]'::jsonb)
            from public.order_lines l
            where l.ticket_id = t.id and l.business_id = t.business_id
          )
        )
        order by coalesce(t.fired_at, r.sent_at), t.id
      ), '[]'::jsonb)
      from public.order_tickets t
      join public.order_rounds r on r.id = t.round_id and r.business_id = t.business_id
      join public.orders o on o.id = t.order_id and o.business_id = t.business_id
      left join public.order_places p on p.id = o.place_id and p.business_id = o.business_id
      where t.business_id = business
        and o.status = 'open'
        and (every_department or t.department_id = any (own))
        and (
          t.status = 'new'
          or (t.status = 'ready' and t.ready_at > now() - interval '5 minutes')
          or (
            t.status = 'held'
            and exists (
              select 1 from public.order_lines l
              where l.ticket_id = t.id and l.taken_back_at is null and l.cancelled_at is null
            )
          )
        )
    )
  );
end;
$$;

-- 20261125000100_order_taking_notifications.sql's, with order_taking.view
-- first: no mode for someone whose orders are hidden.
create or replace function public.order_mode(business uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  reader uuid := (select auth.uid());
  is_viewing boolean := false;
  reads_all boolean;
  taker_refusal text;
  own uuid[];
  current_version bigint;
  today date;
begin
  if not private.order_taking_on(business)
    or business not in (select private.businesses_holding('order_taking.view'))
  then
    return null;
  end if;
  if exists (
    select 1 from public.memberships m
    where m.business_id = business
      and m.user_id = reader
      and m.active
      and private.is_staff_role(m.role)
  ) then
    reads_all := private.runs_orders(business, reader);
    taker_refusal := private.order_taker_refusal(business, reader, now());
  elsif private.is_viewing_staff(business) then
    is_viewing := true;
    reads_all := exists (
      select 1 from private.viewed_perms() v
      where v.business_id = business and v.perm = 'order_taking.edit'
    );
  else
    return null;
  end if;

  select coalesce(array_agg(d.id order by d.position, d.key), '{}'::uuid[]) into own
  from public.departments d
  where d.business_id = business
    and d.archived_at is null
    and (is_viewing or reads_all or private.in_department(d.id, reader))
    -- As private.line_route has it: the item's own department, else its
    -- category's; d is live.
    and exists (
      select 1
      from public.menu_items i
      join public.menu_categories c on c.id = i.category_id and c.business_id = i.business_id
      where i.business_id = business
        and i.archived_at is null
        and c.archived_at is null
        and coalesce(i.department_id, c.department_id) = d.id
    );

  select v.version into current_version
  from private.order_versions v
  where v.business_id = business;
  today := private.order_business_day(business, now());

  return jsonb_build_object(
    'version', coalesce(current_version, 0),
    'takes', is_viewing or taker_refusal is distinct from 'not_taker',
    'runs', reads_all,
    'viewing', is_viewing,
    'clock', case
      when not is_viewing and taker_refusal in ('clock', 'stale_shift') then taker_refusal
    end,
    'departments', to_jsonb(own),
    'ready', case
      when is_viewing then 0
      else (
        select count(*)
        from public.order_tickets t
        join public.order_rounds r on r.id = t.round_id and r.business_id = t.business_id
        join public.orders o on o.id = t.order_id and o.business_id = t.business_id
        where t.business_id = business
          and r.sent_by = reader
          and t.status = 'ready'
          and o.status = 'open'
          and private.order_business_day(business, r.sent_at) = today
          and exists (
            select 1 from public.order_lines l
            where l.ticket_id = t.id and l.taken_back_at is null and l.cancelled_at is null
          )
      )
    end,
    'making', case
      when is_viewing then 0
      else (
        select count(*)
        from public.order_tickets t
        join public.order_rounds r on r.id = t.round_id and r.business_id = t.business_id
        join public.orders o on o.id = t.order_id and o.business_id = t.business_id
        where t.business_id = business
          and r.sent_by = reader
          and t.status = 'new'
          and o.status = 'open'
          and private.order_business_day(business, r.sent_at) = today
          and exists (
            select 1 from public.order_lines l
            where l.ticket_id = t.id and l.taken_back_at is null and l.cancelled_at is null
          )
      )
    end,
    'waiting', (
      select coalesce(jsonb_agg(
        jsonb_build_object('department', w.department_id, 'count', w.tickets)
        order by w.place_of, w.key_of
      ), '[]'::jsonb)
      from (
        select d.id as department_id, d.position as place_of, d.key as key_of,
          count(*) as tickets
        from public.order_tickets t
        join public.orders o on o.id = t.order_id and o.business_id = t.business_id
        join public.departments d on d.id = t.department_id and d.business_id = t.business_id
        where t.business_id = business
          and t.status = 'new'
          and o.status = 'open'
          and t.department_id = any (own)
          and exists (
            select 1 from public.order_lines l
            where l.ticket_id = t.id and l.taken_back_at is null and l.cancelled_at is null
          )
        group by d.id, d.position, d.key
      ) w
    ),
    'soldOut', (
      select count(*)
      from public.menu_items i
      join public.menu_categories c on c.id = i.category_id and c.business_id = i.business_id
      where i.business_id = business
        and i.archived_at is null
        and c.archived_at is null
        and not i.available
    ),
    'screens', (
      select coalesce(jsonb_agg(d.id order by d.position, d.key), '[]'::jsonb)
      from public.departments d
      where d.business_id = business
        and d.archived_at is null
        and exists (
          select 1 from public.clock_stations s
          where s.business_id = business
            and s.shows = 'prep'
            and s.stopped_at is null
            and (s.department_id is null or s.department_id = d.id)
        )
    )
  );
end;
$$;

------------------------------------------------------------------------------
-- 7. Who is told

-- 20261125000100_order_taking_notifications.sql's, with each module's view:
-- a line of the schedule, the lists or order taking goes only to those who
-- see it. Chat's lines name their people through private.chat_members.
create or replace function private.notify(
  business uuid,
  recipients uuid[],
  what text,
  facts jsonb default '{}'::jsonb,
  actor uuid default null,
  about public.module_key default null,
  audience public.member_role default 'worker',
  dedupe text default null,
  realert boolean default true,
  push_until timestamptz default null,
  at_time timestamptz default now(),
  leave_out uuid[] default '{}'::uuid[],
  holders_of text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
  push_at timestamptz;
  written integer := 0;
begin
  if not private.module_enabled(business, 'notifications') then
    return 0;
  end if;

  for person in
    select distinct m.user_id
    from public.memberships m
    where m.business_id = business
      and m.active
      and m.user_id = any (coalesce(recipients, '{}'::uuid[]))
      and m.user_id is distinct from actor
      and m.user_id <> all (coalesce(array_remove(leave_out, null), '{}'::uuid[]))
      and (
        case
          when holders_of is null
            then private.role_rank(m.role) >= private.role_rank(audience)
          else private.holds_perm(business, m.user_id, holders_of)
        end
      )
      and (about is null or about not in ('scheduling', 'lists', 'order_taking')
        or private.is_staff_role(m.role))
      -- A role's own change reaches them even when it took the area away:
      -- that is its news (`private.notify_role_change` writes it after the
      -- rule).
      and (
        what = 'role.changed'
        or case about
          when 'scheduling' then private.holds_perm(business, m.user_id, 'scheduling.view')
          when 'lists' then private.holds_perm(business, m.user_id, 'lists.view')
          when 'order_taking' then private.holds_perm(business, m.user_id, 'order_taking.view')
          else true
        end
      )
  loop
    push_at := private.push_plan(business, person, what, at_time);

    insert into public.notifications (
      business_id, user_id, kind, source_module, audience_role, audience_perm,
      params, actor_id, dedupe_key, created_at, push_state, push_after,
      push_before
    )
    values (
      business, person, what, about, audience, holders_of,
      coalesce(facts, '{}'::jsonb),
      actor, dedupe, at_time,
      case when push_at is null then 'none' else 'queued' end, push_at, push_until
    )
    on conflict (user_id, business_id, dedupe_key) where dedupe_key is not null
    do update set
      kind = excluded.kind,
      params = excluded.params,
      actor_id = excluded.actor_id,
      source_module = excluded.source_module,
      audience_role = excluded.audience_role,
      audience_perm = excluded.audience_perm,
      created_at = excluded.created_at,
      read_at = null,
      resolved_at = null,
      push_state = excluded.push_state,
      push_after = excluded.push_after,
      push_before = excluded.push_before,
      push_attempts = 0,
      pushed_at = null
    where realert;

    if found then
      written := written + 1;
    end if;
  end loop;

  return written;
end;
$$;

------------------------------------------------------------------------------
-- 8. The writes that skip RLS (after the security review)
--
-- Every write of the four areas asks the same view as their reads.
-- Order taking: who takes orders (`private.order_taker_refusal`, so sending
-- a round, taking a line back, firing, moving, serving, closing and the rest
-- that ask `require_taker` or `require_taker_or_runs`), who prepares in a
-- department (`private.prepares_in`: a ticket ready) and who marks an item
-- sold out by their department (`public.set_menu_item_available`), each
-- copied from its latest version with that one check; running the menu
-- (order_taking.edit) requires the view already. The schedule, the lists:
-- a trigger on the one table each write goes through, so no writer is
-- missed: a person's availability (42501, hint 'hidden'), a swap they ask
-- for, a list they send (`sent_by`; the openings from templates have none)
-- and a list they cancel (`closed_by` on the way to 'cancelled', which only
-- `public.cancel_list` writes). Whoever runs the schedule or the lists holds
-- the view by what their keys require, so only the branches by a person's
-- own shift, request, list or department meet these.

create or replace function private.order_taker_refusal(business uuid, person uuid, at_time timestamptz)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.is_active_owner(business, person) then
    return null;
  end if;
  if not exists (
      select 1 from public.memberships m
      where m.business_id = business
        and m.user_id = person
        and m.active
        and private.is_staff_role(m.role)
    )
    or not (
      private.in_taker_department(business, person)
      or private.runs_orders(business, person)
    )
    or not private.holds_perm(business, person, 'order_taking.view')
  then
    return 'not_taker';
  end if;
  if not private.module_enabled(business, 'time_clock'::public.module_key)
    or not private.order_clock_rule(business)
    or private.on_the_clock(business, person, at_time)
  then
    return null;
  end if;
  if exists (
    select 1
    from public.time_entries e
    where e.business_id = business
      and e.user_id = person
      and e.cancelled_at is null
      and e.clock_out is null
      and e.clock_in <= at_time - interval '16 hours'
  ) then
    return 'stale_shift';
  end if;
  return 'clock';
end;
$$;

create or replace function private.prepares_in(business uuid, person uuid, department uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.runs_orders(business, person)
    or (
      exists (
        select 1 from public.memberships m
        where m.business_id = business
          and m.user_id = person
          and m.active
          and private.is_staff_role(m.role)
      )
      and exists (
        select 1 from public.departments d
        where d.id = department and d.business_id = business
      )
      and private.in_department(department, person)
      and private.holds_perm(business, person, 'order_taking.view')
    )
$$;

create or replace function public.set_menu_item_available(
  actor uuid,
  business uuid,
  item uuid,
  is_available boolean,
  at_time timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role public.member_role;
  was public.menu_items%rowtype;
begin
  select m.role into actor_role
  from public.memberships m
  where m.business_id = business and m.user_id = actor and m.active;
  if not found then
    raise exception 'Unknown item' using errcode = 'P0002';
  end if;
  if not private.order_taking_on(business) then
    raise exception 'Taking orders is off for this business'
      using errcode = '42501', hint = 'off';
  end if;
  select i.* into was
  from public.menu_items i
  where i.id = item and i.business_id = business
  for update;
  if not found then
    raise exception 'Unknown item' using errcode = 'P0002';
  end if;
  if not (
    private.runs_orders(business, actor)
    or (
      private.is_staff_role(actor_role)
      and private.in_department(private.line_route(was.id), actor)
      and private.holds_perm(business, actor, 'order_taking.view')
    )
  ) then
    raise exception 'Those who run the menu and the item''s department only'
      using errcode = '42501';
  end if;
  if was.archived_at is not null then
    raise exception 'A removed item is restored first' using errcode = '55000', hint = 'archived';
  end if;
  if is_available is null then
    raise exception 'Sold out or not' using errcode = '22023';
  end if;
  if was.available = is_available then
    return;
  end if;

  update public.menu_items i
  set available = is_available,
    available_changed_at = at_time,
    available_by = actor,
    available_station = null
  where i.id = was.id;
  perform private.bump_menu_version(business);
end;
$$;

create function private.refuse_hidden_schedule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
begin
  -- Each table's own column, read only on its own table.
  if tg_table_name = 'shift_swaps' then
    person := new.requested_by;
  else
    person := new.user_id;
  end if;
  if not private.holds_perm(new.business_id, person, 'scheduling.view') then
    raise exception 'The schedule is hidden from their role'
      using errcode = '42501', hint = 'hidden';
  end if;
  return new;
end;
$$;

revoke execute on function private.refuse_hidden_schedule() from public, anon, authenticated;

-- After availability_staff_only (triggers fire by name): an accountant is
-- still refused as off the staff.
create trigger availability_with_schedule_view before insert on public.availability_submissions
  for each row execute function private.refuse_hidden_schedule();
create trigger shift_swaps_with_schedule_view before insert on public.shift_swaps
  for each row execute function private.refuse_hidden_schedule();

create function private.refuse_hidden_lists()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid := case tg_op when 'INSERT' then new.sent_by else new.closed_by end;
begin
  if person is not null
    and not private.holds_perm(new.business_id, person, 'lists.view')
  then
    raise exception 'The lists are hidden from their role'
      using errcode = '42501', hint = 'hidden';
  end if;
  return new;
end;
$$;

revoke execute on function private.refuse_hidden_lists() from public, anon, authenticated;

create trigger lists_sender_sees_lists before insert on public.lists
  for each row execute function private.refuse_hidden_lists();
create trigger lists_canceller_sees_lists
  before update of status on public.lists
  for each row
  when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
  execute function private.refuse_hidden_lists();
