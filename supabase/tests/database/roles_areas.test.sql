-- Roles R13a (20261209000200_roles_areas.sql): each module area but the clock
-- has a view of its own, held by managers and workers by default, so nothing
-- changes until a role's is switched off; then that role reads none of the
-- area, by policy and through every read that skips them: the schedule (and
-- takes no swap), the lists (and holds none), chat (and is in no
-- conversation's people and starts no private chat) and taking orders (no
-- menu, no mode), and writes none of them either: takes and prepares no
-- order, marks nothing sold out, sends no availability, asks no swap, sends
-- and cancels no list. New lines of the schedule, the lists and
-- order taking skip them. A key given to one person holds only while they
-- hold its area's view, and the rest of its chain still doesn't bind it. A
-- view as the role reads as the role does. Fixed ids (ae1…) and numbers of
-- its own (97250121xxxx), so nothing here meets the seed or another test.
begin;
select plan(43);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ae100000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b() returns uuid language sql as $$
  select 'ae100000-0000-4000-b000-000000000001'::uuid
$$;
create function pg_temp.id(n integer) returns uuid language sql as $$
  select ('ae100000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- What the signed-in person reads of each area, by policy.
create function pg_temp.reads() returns text language sql as $$
  select concat_ws(' ',
    'weeks', (select count(*) from public.schedule_weeks),
    'shifts', (select count(*) from public.schedule_shifts),
    'placed', (select count(*) from public.shift_assignments),
    'templates', (select count(*) from public.list_templates),
    'lists', (select count(*) from public.lists),
    'chats', (select count(*) from public.chat_conversations),
    'places', (select count(*) from public.order_places),
    'menu', (select count(*) from public.menu_items))
$$;

-- And the rest of what the policies close: swaps, availability, the menu's
-- categories.
create function pg_temp.reads_more() returns text language sql as $$
  select concat_ws(' ',
    'swaps', (select count(*) from public.shift_swaps),
    'availability', (select count(*) from public.availability_submissions),
    'categories', (select count(*) from public.menu_categories))
$$;

create function pg_temp.team_chat() returns uuid language sql as $$
  select c.id from public.chat_conversations c
  where c.business_id = pg_temp.b() and c.kind = 'team'
$$;

------------------------------------------------------------------------------
-- Fixtures

-- 1 the owner, 2 a manager, 3 a worker, 4 a worker in "Quiet" (a worker by
-- another name, every module area's view off), 5 the accountant, 6 in
-- "Quiet" too and given schedule.edit and lists.send of their own, 7 a
-- worker given schedule.publish of their own. 8 and 9 are on the ConceptApp
-- team, viewing as "Quiet" and as a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250121' || lpad(n::text, 4, '0')
from generate_series(1, 9) as n;

insert into public.businesses (id, slug, name)
values (pg_temp.b(), 'roles-areas', 'Roles areas');

insert into public.business_modules (business_id, module_key, enabled, settings)
select pg_temp.b(), m::public.module_key, true, '{}'
from unnest(array['scheduling', 'time_clock', 'lists', 'chat', 'order_taking', 'notifications']) as m;

insert into public.business_roles (id, business_id, base, name)
values (pg_temp.id(1), pg_temp.b(), 'worker', 'Quiet');

insert into public.memberships (business_id, user_id, role, named_role, perms, active)
values
  (pg_temp.b(), pg_temp.p(1), 'owner', null, '{}', true),
  (pg_temp.b(), pg_temp.p(2), 'manager', null, '{}', true),
  (pg_temp.b(), pg_temp.p(3), 'worker', null, '{}', true),
  (pg_temp.b(), pg_temp.p(4), 'worker', pg_temp.id(1), '{}', true),
  (pg_temp.b(), pg_temp.p(5), 'accountant', null, '{}', true),
  (pg_temp.b(), pg_temp.p(6), 'worker', pg_temp.id(1), '{schedule.edit,lists.send}', true),
  (pg_temp.b(), pg_temp.p(7), 'worker', null, '{schedule.publish}', true);

insert into public.role_permissions (business_id, role, named_role, perm, allowed)
select pg_temp.b(), 'worker', pg_temp.id(1), k, false
from unnest(array['scheduling.view', 'lists.view', 'chat.use', 'order_taking.view']) as k;
-- Given fixing closed lists by role, which still needs the lists' view.
insert into public.role_permissions (business_id, role, named_role, perm, allowed)
values (pg_temp.b(), 'worker', pg_temp.id(1), 'lists.fix', true);

insert into public.platform_staff (user_id, role)
values (pg_temp.p(8), 'onboarder'), (pg_temp.p(9), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role, named_role)
values
  (pg_temp.p(8), pg_temp.b(), 'worker', pg_temp.id(1)),
  (pg_temp.p(9), pg_temp.b(), 'worker', null);

-- The kitchen (3, 4 and 6 in it, and its group), a published week with two
-- shifts (3 and 4 on the first), a list template and a list to the workers,
-- a place, and a dish the kitchen makes.
insert into public.departments (id, business_id, key, name)
values (pg_temp.id(2), pg_temp.b(), 'kitchen', 'Kitchen');
insert into public.department_members (department_id, business_id, user_id)
select pg_temp.id(2), pg_temp.b(), pg_temp.p(n) from unnest(array[3, 4, 6]) as n;

insert into public.schedule_weeks (id, business_id, starts_on, availability_due_at, schedule_published_at)
values (pg_temp.id(3), pg_temp.b(), '2099-03-01', '2099-02-26 16:00+00', '2099-02-27 10:00+00');
insert into public.schedule_shifts (id, business_id, week_id, day, pattern_key, name, starts_at, ends_at, needed)
values
  (pg_temp.id(4), pg_temp.b(), pg_temp.id(3), '2099-03-01', null, 'Morning', '08:00', '16:00', 3),
  (pg_temp.id(5), pg_temp.b(), pg_temp.id(3), '2099-03-02', null, 'Morning', '08:00', '16:00', 3);
insert into public.shift_assignments (shift_id, business_id, user_id)
values
  (pg_temp.id(4), pg_temp.b(), pg_temp.p(3)),
  (pg_temp.id(4), pg_temp.b(), pg_temp.p(4));
-- 3's availability for the week, and a swap they asked and took back.
insert into public.availability_submissions (week_id, business_id, user_id)
values (pg_temp.id(3), pg_temp.b(), pg_temp.p(3));
insert into public.shift_swaps (business_id, shift_id, requested_by, status, cancelled_because, shift)
values (pg_temp.b(), pg_temp.id(4), pg_temp.p(3), 'cancelled', 'withdrawn',
  private.shift_brief(pg_temp.id(4)));

insert into public.list_templates (id, business_id, name)
values (pg_temp.id(6), pg_temp.b(), 'Opening');
insert into public.lists (id, business_id, name, origin, recipient_kind, recipient_role, opens_at)
values (pg_temp.id(7), pg_temp.b(), 'Opening', 'sent', 'role', 'worker', '2099-03-01 06:00+00');

insert into public.order_places (id, business_id, name)
values (pg_temp.id(8), pg_temp.b(), 'Table 1');
insert into public.menu_categories (id, business_id, name, department_id)
values (pg_temp.id(9), pg_temp.b(), 'Mains', pg_temp.id(2));
insert into public.menu_items (id, business_id, category_id, name, price_agorot)
values (pg_temp.id(10), pg_temp.b(), pg_temp.id(9), 'Hummus', 3200);
-- The kitchen takes orders too, so 3 and 4 are in a department that does.
update public.business_modules set settings = '{"takerDepartments": ["kitchen"]}'
where business_id = pg_temp.b() and module_key = 'order_taking';

------------------------------------------------------------------------------
-- Who holds the views

select pg_temp.sign_in(pg_temp.p(3));
select ok(
  public.my_permissions(pg_temp.b())
    @> '{scheduling.view,lists.view,chat.use,order_taking.view}'::text[],
  'a worker holds every module area''s view by default'
);
select pg_temp.sign_in(pg_temp.p(4));
select ok(
  not (public.my_permissions(pg_temp.b())
    && '{scheduling.view,lists.view,chat.use,order_taking.view,lists.fix}'::text[]),
  'a role with them off holds none of them, nor a switch at view that requires one'
);
reset role;

select ok(
  not private.holds_perm(pg_temp.b(), pg_temp.p(6), 'schedule.edit')
  and not private.holds_perm(pg_temp.b(), pg_temp.p(6), 'lists.send'),
  'a key given to one person holds nothing in an area they don''t see'
);
select ok(
  private.holds_perm(pg_temp.b(), pg_temp.p(7), 'schedule.publish')
  and not private.holds_perm(pg_temp.b(), pg_temp.p(7), 'schedule.edit'),
  'where they see it, as before, without the rest of its chain'
);
select ok(
  (select bool_and(private.holds_perm(pg_temp.b(), pg_temp.p(1), k))
   from unnest(array['scheduling.view', 'lists.view', 'chat.use', 'order_taking.view']) as k)
  and not private.holds_perm(pg_temp.b(), pg_temp.p(5), 'scheduling.view'),
  'the owner holds them all, the accountant none'
);

------------------------------------------------------------------------------
-- The reads, by policy

select pg_temp.sign_in(pg_temp.p(3));
select is(
  pg_temp.reads(),
  'weeks 1 shifts 2 placed 2 templates 1 lists 1 chats 2 places 1 menu 1',
  'a worker reads every area'
);
select pg_temp.sign_in(pg_temp.p(4));
select is(
  pg_temp.reads(),
  'weeks 0 shifts 0 placed 0 templates 0 lists 0 chats 0 places 0 menu 0',
  'a worker in a role with every module area off reads none of them'
);
select pg_temp.sign_in(pg_temp.p(1));
select is(
  pg_temp.reads(),
  'weeks 1 shifts 2 placed 2 templates 1 lists 1 chats 2 places 1 menu 1',
  'the owner reads them all'
);
select pg_temp.sign_in(pg_temp.p(9));
select is(
  pg_temp.reads(),
  'weeks 1 shifts 2 placed 2 templates 1 lists 0 chats 0 places 1 menu 1',
  'a view as a worker reads what a worker does (no list is to the viewer, and chat reads no view)'
);
select pg_temp.sign_in(pg_temp.p(8));
select is(
  pg_temp.reads(),
  'weeks 0 shifts 0 placed 0 templates 0 lists 0 chats 0 places 0 menu 0',
  'and a view as the role with them off, nothing'
);
reset role;

------------------------------------------------------------------------------
-- The reads that skip the policies

select is(private.chat_reads_from(pg_temp.team_chat(), pg_temp.p(4)), null,
  'chat''s gate lets them into no conversation');
select ok(
  pg_temp.p(3) = any (private.chat_members(pg_temp.team_chat()))
  and pg_temp.p(4) <> all (private.chat_members(pg_temp.team_chat()))
  and pg_temp.p(6) <> all (private.chat_members(pg_temp.team_chat())),
  'nor among those a message tells'
);
select throws_ok(
  $$select private.direct_chat(pg_temp.b(), pg_temp.p(3), pg_temp.p(4))$$,
  '42501', null, 'nobody starts a private chat with them'
);
select throws_ok(
  $$select private.direct_chat(pg_temp.b(), pg_temp.p(4), pg_temp.p(3))$$,
  '42501', null, 'nor they with anyone'
);
select lives_ok(
  $$select private.direct_chat(pg_temp.b(), pg_temp.p(3), pg_temp.p(7))$$,
  'two who use chat do'
);

select ok(
  private.holds_list(pg_temp.id(7), pg_temp.p(3))
  and not private.holds_list(pg_temp.id(7), pg_temp.p(4)),
  'a list to the workers is held by those who see the lists'
);
select ok(
  pg_temp.p(3) = any (private.list_holders(pg_temp.id(7)))
  and pg_temp.p(7) = any (private.list_holders(pg_temp.id(7)))
  and pg_temp.p(4) <> all (private.list_holders(pg_temp.id(7)))
  and pg_temp.p(6) <> all (private.list_holders(pg_temp.id(7))),
  'and its lines go to them alone'
);

select ok(private.can_take(pg_temp.id(5), pg_temp.p(3)), 'a worker may take a shift');
select throws_ok(
  $$select private.check_can_take(pg_temp.id(5), pg_temp.p(4))$$,
  '42501', 'The schedule is hidden from their role',
  'one whose schedule is hidden is never offered one, nor takes or is approved for one'
);

select pg_temp.sign_in(pg_temp.p(3));
select lives_ok($$select public.order_menu(pg_temp.b())$$, 'a worker reads the menu');
select isnt(public.order_mode(pg_temp.b()), null, 'and has the mode');
select pg_temp.sign_in(pg_temp.p(4));
select throws_ok($$select public.order_menu(pg_temp.b())$$, 'P0002', null,
  'one whose orders are hidden reads no menu');
select is(public.order_mode(pg_temp.b()), null, 'and has no mode');
select throws_ok($$select public.order_floor(pg_temp.b())$$, 'P0002', null,
  'nor the floor (private.order_access)');
select throws_ok($$select public.order_prep(pg_temp.b())$$, 'P0002', null,
  'nor the kitchen''s tickets');
reset role;

select pg_temp.sign_in(pg_temp.p(3));
select is(pg_temp.reads_more(), 'swaps 1 availability 1 categories 1',
  'a worker reads the swaps, their availability and the menu''s categories');
select pg_temp.sign_in(pg_temp.p(4));
select is(pg_temp.reads_more(), 'swaps 0 availability 0 categories 0',
  'one whose schedule and orders are hidden reads none of them');
reset role;

------------------------------------------------------------------------------
-- Who is told

select is(
  private.notify(pg_temp.b(), array[pg_temp.p(3), pg_temp.p(4), pg_temp.p(6)],
    'schedule.published', '{}'::jsonb, about => 'scheduling'::public.module_key),
  1,
  'a line of the schedule goes only to those who see it'
);
select is(
  private.notify(pg_temp.b(), array[pg_temp.p(3), pg_temp.p(4), pg_temp.p(6)],
    'roles.test', '{}'::jsonb, about => 'lists'::public.module_key)
  + private.notify(pg_temp.b(), array[pg_temp.p(3), pg_temp.p(4), pg_temp.p(6)],
    'roles.test', '{}'::jsonb, about => 'order_taking'::public.module_key),
  2,
  'so do the lists'' and the orders'''
);
select is(
  private.notify(pg_temp.b(), array[pg_temp.p(3), pg_temp.p(4), pg_temp.p(6)],
    'role.changed', '{}'::jsonb, about => 'scheduling'::public.module_key),
  3,
  'a role''s own change reaches them, the one that hid the area too'
);
select is(
  private.notify(pg_temp.b(), array[pg_temp.p(3), pg_temp.p(4)],
    'roles.test', '{}'::jsonb),
  2,
  'a line of no module to both'
);

------------------------------------------------------------------------------
-- The writes that skip the policies (after the security review)

select ok(
  private.order_taker_refusal(pg_temp.b(), pg_temp.p(4), now()) = 'not_taker'
  and private.order_taker_refusal(pg_temp.b(), pg_temp.p(3), now()) is distinct from 'not_taker',
  'one whose orders are hidden takes none, in a department that does'
);
select ok(
  private.prepares_in(pg_temp.b(), pg_temp.p(3), pg_temp.id(2))
  and not private.prepares_in(pg_temp.b(), pg_temp.p(4), pg_temp.id(2)),
  'nor prepares there: no ticket made ready'
);
select throws_ok(
  $$select public.set_menu_item_available(pg_temp.p(4), pg_temp.b(), pg_temp.id(10), false)$$,
  '42501', null, 'nor marks their department''s dish sold out'
);
select lives_ok(
  $$select public.set_menu_item_available(pg_temp.p(3), pg_temp.b(), pg_temp.id(10), false)$$,
  'as a worker who sees them does'
);

select throws_ok(
  $$select public.submit_availability(pg_temp.p(4), pg_temp.id(3), '[]'::jsonb)$$,
  '42501', 'The schedule is hidden from their role',
  'one whose schedule is hidden sends no availability'
);
select lives_ok(
  $$select public.submit_availability(pg_temp.p(3), pg_temp.id(3), '[]'::jsonb)$$,
  'a worker does'
);
select throws_ok(
  $$select public.request_shift_swap(pg_temp.p(4), pg_temp.id(4))$$,
  '42501', 'The schedule is hidden from their role',
  'nor asks to swap a shift they are on'
);
select lives_ok(
  $$select public.request_shift_swap(pg_temp.p(3), pg_temp.id(4))$$,
  'a worker does'
);

select throws_ok(
  $$insert into public.lists (business_id, name, origin, recipient_kind, recipient_role, opens_at, sent_by)
    values (pg_temp.b(), 'Order', 'sent', 'role', 'worker', '2099-03-01 06:00+00', pg_temp.p(4))$$,
  '42501', 'The lists are hidden from their role',
  'one whose lists are hidden sends none, as their department either'
);
select lives_ok(
  $$insert into public.lists (business_id, name, origin, recipient_kind, recipient_role, opens_at, sent_by)
    values (pg_temp.b(), 'Order', 'sent', 'role', 'worker', '2099-03-01 06:00+00', pg_temp.p(3))$$,
  'the trigger lets one who sees them'
);
select throws_ok(
  $$update public.lists set status = 'cancelled', closed_at = now(), closed_by = pg_temp.p(4)
    where id = pg_temp.id(7)$$,
  '42501', 'The lists are hidden from their role',
  'nor cancels one'
);
select lives_ok(
  $$select public.cancel_list(pg_temp.p(2), pg_temp.id(7))$$,
  'a manager does'
);

select * from finish();
rollback;
