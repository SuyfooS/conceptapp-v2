-- Demo businesses: the reset puts one back the way it starts (details,
-- template, people and their departments, the role grants and wages it names,
-- nothing else left), a demo business
-- that renews has this week's schedule published from its own shifts, and only
-- the server can do either.
begin;
select plan(53);

insert into auth.users (id, aud, role, phone)
values
  ('6d000000-0000-4000-a000-00000000000a', 'authenticated', 'authenticated', '972500000971'),
  ('6d000000-0000-4000-a000-00000000000b', 'authenticated', 'authenticated', '972500000972'),
  ('6d000000-0000-4000-a000-00000000000c', 'authenticated', 'authenticated', '972500000973'),
  ('6d000000-0000-4000-a000-00000000000d', 'authenticated', 'authenticated', '972500000974');

-- a: owner; b: manager; c, d: workers. The last person has no account, so
-- the reset leaves them out.
insert into private.demo_businesses (business_id, definition)
values ('6d000000-0000-4000-b000-000000000001', $json$
  {
    "slug": "demo-reset-x", "name": "Demo shop X", "accent": "#7c3aed",
    "address": "Demo street 2", "shabbat_city": "haifa",
    "template": "retail", "renews": true,
    "rolePermissions": [{ "role": "manager", "perm": "clock.payroll" }],
    "wages": { "manager": 4500, "worker": 3800 },
    "people": [
      { "user_id": "6d000000-0000-4000-a000-00000000000a", "role": "owner", "name": "Owner A" },
      { "user_id": "6d000000-0000-4000-a000-00000000000b", "role": "manager", "name": "Manager B", "departments": ["floor"] },
      { "user_id": "6d000000-0000-4000-a000-00000000000c", "role": "worker", "name": "Worker C", "departments": ["checkout", "stock", "checkout"] },
      { "user_id": "6d000000-0000-4000-a000-00000000000d", "role": "worker", "name": "Worker D", "departments": ["bakery"] },
      { "user_id": "6d000000-0000-4000-a000-0000000000ff", "role": "worker", "name": "Nobody", "departments": ["floor"] }
    ]
  }
  $json$);

-- Server only.
select ok(
  not has_function_privilege('authenticated', 'public.reset_demo_business(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.reset_demo_business(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.reset_demo_businesses()', 'execute')
  and not has_function_privilege('anon', 'public.reset_demo_businesses()', 'execute')
  and not has_function_privilege('authenticated', 'public.renew_demo_schedules()', 'execute')
  and not has_function_privilege('anon', 'public.renew_demo_schedules()', 'execute')
  and not has_function_privilege('authenticated', 'private.renew_demo_schedule(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.renew_demo_schedule(uuid)', 'execute'),
  'browser roles may not reset or renew'
);
select ok(
  has_function_privilege('service_role', 'public.reset_demo_business(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.reset_demo_businesses()', 'execute')
  and has_function_privilege('service_role', 'public.renew_demo_schedules()', 'execute'),
  'the server may'
);
select ok(
  not has_table_privilege('authenticated', 'private.demo_businesses', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'private.demo_businesses', 'select, insert, update, delete'),
  'browser roles cannot touch how the demo businesses start'
);
set local role authenticated;
select throws_ok(
  $$select public.reset_demo_business('6d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'a signed-in user cannot reset a demo business'
);
reset role;

-- The first reset makes the business.
set local role service_role;
select lives_ok(
  $$select public.reset_demo_business('6d000000-0000-4000-b000-000000000001')$$,
  'the server makes a demo business from how it starts'
);
reset role;

select results_eq(
  $$select slug, name, accent, address, shabbat_city, template_key
    from public.businesses where id = '6d000000-0000-4000-b000-000000000001'$$,
  $$values ('demo-reset-x'::text, 'Demo shop X'::text, '#7c3aed'::text,
    'Demo street 2'::text, 'haifa'::text, 'retail'::text)$$,
  'with its details and its template'
);
select results_eq(
  $$select user_id, role::text from public.memberships
    where business_id = '6d000000-0000-4000-b000-000000000001' and active
    order by user_id$$,
  $$values
    ('6d000000-0000-4000-a000-00000000000a'::uuid, 'owner'::text),
    ('6d000000-0000-4000-a000-00000000000b'::uuid, 'manager'::text),
    ('6d000000-0000-4000-a000-00000000000c'::uuid, 'worker'::text),
    ('6d000000-0000-4000-a000-00000000000d'::uuid, 'worker'::text)$$,
  'and its people, leaving out one with no account'
);
select is(
  (select full_name from public.profiles where id = '6d000000-0000-4000-a000-00000000000a'),
  'Owner A',
  'with their names'
);
select results_eq(
  $$select dm.user_id, d.key from public.department_members dm
    join public.departments d on d.id = dm.department_id
    where dm.business_id = '6d000000-0000-4000-b000-000000000001'
    order by dm.user_id, d.key$$,
  $$values
    ('6d000000-0000-4000-a000-00000000000b'::uuid, 'floor'::text),
    ('6d000000-0000-4000-a000-00000000000c'::uuid, 'checkout'::text),
    ('6d000000-0000-4000-a000-00000000000c'::uuid, 'stock'::text)$$,
  'and their departments, each once, skipping a key the template doesn''t have and someone with no account'
);
select results_eq(
  $$select role::text, perm, granted_by from public.role_permissions
    where business_id = '6d000000-0000-4000-b000-000000000001' and named_role is null$$,
  $$values ('manager'::text, 'clock.payroll'::text, null::uuid)$$,
  'and the pay access its definition gives its managers (20261110000300_payroll_access.sql)'
);
select results_eq(
  $$select user_id, hourly_agorot from public.member_wages
    where business_id = '6d000000-0000-4000-b000-000000000001' order by user_id$$,
  $$values
    ('6d000000-0000-4000-a000-00000000000b'::uuid, 4500),
    ('6d000000-0000-4000-a000-00000000000c'::uuid, 3800),
    ('6d000000-0000-4000-a000-00000000000d'::uuid, 3800)$$,
  'and the wages its definition gives its manager and workers, none for the owner (20261110000500_hourly_wages.sql)'
);

-- The example lists (20261109000700_lists_on.sql): the manager sends the
-- template's opening list to a worker it is for, with two checks done by them,
-- and the next list to its own department, untouched; and (L5,
-- 20261110001400_lists_pass.sql) the template's order, sent by someone of the
-- department that asks, with its first item given where it goes.
select results_eq(
  $$select l.name, l.status, l.recipient_kind, l.sent_by,
      (select string_agg(p.user_id::text, ',') from public.list_people p where p.list_id = l.id),
      (select count(*)::integer from public.list_items i
       where i.list_id = l.id and i.done and i.done_by = '6d000000-0000-4000-a000-00000000000c')
    from public.lists l
    where l.business_id = '6d000000-0000-4000-b000-000000000001'
    order by l.recipient_kind desc, l.from_department is not null$$,
  $$values
    ('פתיחת החנות'::text, 'open'::text, 'person'::text,
     '6d000000-0000-4000-a000-00000000000b'::uuid, '6d000000-0000-4000-a000-00000000000c'::text, 2),
    ('סגירת החנות'::text, 'open'::text, 'department'::text,
     '6d000000-0000-4000-a000-00000000000b'::uuid, null::text, 0),
    ('הזמנה מהמחסן'::text, 'open'::text, 'department'::text,
     '6d000000-0000-4000-a000-00000000000b'::uuid, null::text, 1)$$,
  'the demo starts with three example lists, two of them begun'
);
select is(
  (select d.key from public.lists l
   join public.departments d on d.id = l.recipient_department
   where l.business_id = '6d000000-0000-4000-b000-000000000001' and l.recipient_kind = 'department'
     and l.from_department is null),
  'checkout',
  'the second one with its own department'
);
select is(
  (select f.key || '>' || d.key || '|'
     || (select i.given || '/' || i.requested from public.list_items i
         where i.list_id = l.id order by i.position limit 1)
   from public.lists l
   join public.departments d on d.id = l.recipient_department
   join public.departments f on f.id = l.from_department
   where l.business_id = '6d000000-0000-4000-b000-000000000001'),
  'floor>stock|2/2',
  'and the order goes from the floor to the stock, its first item given as asked'
);

-- It renews: this week is published from the shop's own shifts.
select is(
  (select count(*)::integer from public.schedule_weeks w
   where w.business_id = '6d000000-0000-4000-b000-000000000001'
     and w.schedule_published_at is not null
     and (now() at time zone 'Asia/Jerusalem')::date between w.starts_on and w.starts_on + 6),
  1,
  'this week is published'
);
select is(
  (select count(*)::integer from public.schedule_shifts
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  11,
  'with every shift of the shop''s week'
);
select is(
  (select count(*)::integer from public.shift_assignments
   where business_id = '6d000000-0000-4000-b000-000000000001'
     and user_id = '6d000000-0000-4000-a000-00000000000a'),
  0,
  'the owner fills no shift'
);
select is(
  (select count(*)::integer from (
     select a.user_id, s.day
     from public.shift_assignments a
     join public.schedule_shifts s on s.id = a.shift_id
     where a.business_id = '6d000000-0000-4000-b000-000000000001'
     group by a.user_id, s.day
     having count(*) > 1) twice),
  0,
  'nobody works twice a day'
);
-- Three people: three of the four places each weekday, all three on Friday.
select is(
  (select count(*)::integer from public.shift_assignments
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  18,
  'and the shifts are filled as far as the people go'
);
select is(
  private.renew_demo_schedule('6d000000-0000-4000-b000-000000000001'),
  false,
  'a week already published is left alone'
);

-- A visitor changes things; the reset puts them back.
update public.businesses set name = 'Changed'
where id = '6d000000-0000-4000-b000-000000000001';
update public.business_modules set settings = '{}'
where business_id = '6d000000-0000-4000-b000-000000000001' and module_key = 'scheduling';
insert into public.invites (business_id, phone, role, token_hash)
values ('6d000000-0000-4000-b000-000000000001', '+972500000979', 'worker', 'demo-reset-test');
-- Their wage, details and periods go first: they are kept, and only a purge
-- that names the business deletes one (20261110000500_hourly_wages.sql,
-- 20261110000600_payroll_details.sql). So do their documents and their marks
-- on the demo's (20261111000700_documents.sql).
select set_config('ca.records_purge', '6d000000-0000-4000-b000-000000000001', true);
delete from public.document_recipients
where business_id = '6d000000-0000-4000-b000-000000000001'
  and person_id = '6d000000-0000-4000-a000-00000000000c';
delete from public.documents
where business_id = '6d000000-0000-4000-b000-000000000001'
  and person_id = '6d000000-0000-4000-a000-00000000000c';
delete from public.member_wages
where business_id = '6d000000-0000-4000-b000-000000000001'
  and user_id = '6d000000-0000-4000-a000-00000000000c';
delete from public.member_payroll_details
where business_id = '6d000000-0000-4000-b000-000000000001'
  and user_id = '6d000000-0000-4000-a000-00000000000c';
delete from public.employment_periods
where business_id = '6d000000-0000-4000-b000-000000000001'
  and user_id = '6d000000-0000-4000-a000-00000000000c';
select set_config('ca.records_purge', '', true);
delete from public.memberships
where business_id = '6d000000-0000-4000-b000-000000000001'
  and user_id = '6d000000-0000-4000-a000-00000000000c';
update public.profiles set full_name = 'Someone else', locale = 'en'
where id = '6d000000-0000-4000-a000-00000000000a';
insert into public.departments (business_id, key, name)
values ('6d000000-0000-4000-b000-000000000001', 'visitors', 'Visitors');
delete from public.department_members
where business_id = '6d000000-0000-4000-b000-000000000001';
select public.set_role_permission('6d000000-0000-4000-a000-00000000000a',
  '6d000000-0000-4000-b000-000000000001', 'manager', 'clock.payroll', false);
select public.set_role_permission('6d000000-0000-4000-a000-00000000000a',
  '6d000000-0000-4000-b000-000000000001', 'worker', 'clock.payroll', true);
select public.set_hourly_wage('6d000000-0000-4000-a000-00000000000a',
  '6d000000-0000-4000-b000-000000000001', '6d000000-0000-4000-a000-00000000000d',
  4100, date_trunc('month', now())::date, 'A visitor''s raise');
insert into public.lists (business_id, name, origin, recipient_kind, recipient_role, opens_at)
values ('6d000000-0000-4000-b000-000000000001', 'A visitor''s list', 'sent', 'role', 'worker', now());
-- A visitor's message in the team's group (20261111000200_chat.sql), and
-- their reading of chat's notice (20261111000300_chat_on.sql).
insert into public.chat_messages (business_id, conversation_id, author_id, draft_id, body)
select c.business_id, c.id, '6d000000-0000-4000-a000-00000000000b', gen_random_uuid(),
  'A visitor wrote this'
from public.chat_conversations c
where c.business_id = '6d000000-0000-4000-b000-000000000001' and c.kind = 'team';
insert into public.chat_notices (business_id, user_id)
values ('6d000000-0000-4000-b000-000000000001', '6d000000-0000-4000-a000-00000000000b');
-- A visitor's document (20261111000700_documents.sql): a sample, as a demo
-- takes, which nothing but the reset deletes.
select public.send_document('6d000000-0000-4000-a000-00000000000d',
  '6d000000-0000-4000-b000-000000000001', 'from_person', 'sick_note', 'A visitor typed this',
  null, null, false, null, 'sick_note');
-- A file's place reserved there (20261111000500_chat_files.sql), as one a
-- definition with "chatFiles": true would take.
insert into private.file_uploads (business_id, owner_id, target, conversation_id, bucket,
  path, thumb_path, file_kind, file_type, declared_size)
select c.business_id, '6d000000-0000-4000-a000-00000000000b', 'chat', c.id, 'chat-files',
  c.business_id::text || '/' || c.id::text || '/' || md5('demo-reset') || '.webp',
  c.business_id::text || '/' || c.id::text || '/' || md5('demo-reset') || '-s.webp',
  'image', 'image/webp', 42000
from public.chat_conversations c
where c.business_id = '6d000000-0000-4000-b000-000000000001' and c.kind = 'team';
-- Hours, a break and the log's rows, which nothing but the reset's purge
-- deletes (20261110000100_hours_kept.sql).
insert into public.time_entries (id, business_id, user_id, clock_in, clock_out)
values ('6d000000-0000-4000-e000-000000000001', '6d000000-0000-4000-b000-000000000001',
  '6d000000-0000-4000-a000-00000000000d', now() - interval '3 hours', now() - interval '1 hour');
insert into public.time_breaks (entry_id, business_id, user_id, started_at, ended_at, unpaid)
values ('6d000000-0000-4000-e000-000000000001', '6d000000-0000-4000-b000-000000000001',
  '6d000000-0000-4000-a000-00000000000d', now() - interval '2 hours',
  now() - interval '110 minutes', true);
insert into public.audit_log (business_id, actor_id, action, details)
values ('6d000000-0000-4000-b000-000000000001', '6d000000-0000-4000-a000-00000000000b',
  'business.details', '{"from": {}, "to": {"name": "Changed"}}');
-- A cancelled shift (20261117000200_cancelled_shifts.sql), kept like any other.
insert into public.time_entries (id, business_id, user_id, clock_in, clock_out,
  cancelled_at, cancelled_by, cancel_reason)
values ('6d000000-0000-4000-e000-000000000002', '6d000000-0000-4000-b000-000000000001',
  '6d000000-0000-4000-a000-00000000000d', '2027-02-15 06:00+00', '2027-02-15 07:00+00',
  '2027-02-15 08:00+00', '6d000000-0000-4000-a000-00000000000b', 'Wrong person');
-- A removed break of it (20261117000300_break_edits.sql), kept the same.
insert into public.time_breaks (id, entry_id, business_id, user_id, started_at, ended_at, unpaid,
  removed_at, removed_by)
values ('6d000000-0000-4000-e000-0000000000b2', '6d000000-0000-4000-e000-000000000002',
  '6d000000-0000-4000-b000-000000000001', '6d000000-0000-4000-a000-00000000000d',
  '2027-02-15 06:15+00', '2027-02-15 06:30+00', true,
  '2027-02-15 07:30+00', '6d000000-0000-4000-a000-00000000000b');
-- A day away (20261127000700_absences.sql), kept like hours: its key to the
-- membership is `restrict`, so the purge takes it before the people go.
insert into public.absences (id, business_id, user_id, kind, from_day, to_day, recorded_by)
values ('6d000000-0000-4000-e000-0000000000a1', '6d000000-0000-4000-b000-000000000001',
  '6d000000-0000-4000-a000-00000000000d', 'vacation', '2027-02-16', '2027-02-17',
  '6d000000-0000-4000-a000-00000000000b');

set local role service_role;
select lives_ok(
  $$select public.reset_demo_business('6d000000-0000-4000-b000-000000000001')$$,
  'the reset goes through with hours, breaks and log rows in the business'
);
reset role;
select is(
  (select count(*)::integer from public.time_entries
   where id = '6d000000-0000-4000-e000-000000000002'),
  0,
  'a cancelled shift goes with them'
);
select is(
  (select count(*)::integer from public.time_breaks
   where id = '6d000000-0000-4000-e000-0000000000b2'),
  0,
  'and a removed break'
);
select is(
  (select count(*)::integer from public.absences
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  0,
  'and a day away'
);
select is(
  (select count(*)::integer from public.time_entries
   where business_id = '6d000000-0000-4000-b000-000000000001')
  + (select count(*)::integer from public.time_breaks
     where business_id = '6d000000-0000-4000-b000-000000000001'),
  0,
  'and leaves none of the hours or breaks from before'
);

-- A demo restaurant's sample menu (20261117000500_order_taking_menu.sql):
-- four categories to the kitchen and the bar, thirteen items, the fish of
-- the day sold out, and twelve tables, with the module off and nothing in
-- the log; a shop gets none. Its own ids (e2…) and numbers (050-062-xxxx).
-- And its sample orders (20261120000400_order_taking_orders_demo.sql), sent
-- by its manager and by its bartender, who works in a department that takes
-- orders.
insert into auth.users (id, aud, role, phone)
select ('e2000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250062' || lpad(n::text, 4, '0')
from generate_series(1, 4) as n;
insert into private.demo_businesses (business_id, definition)
values ('e2000000-0000-4000-b000-000000000001', $json$
  {
    "slug": "demo-reset-menu", "name": "Demo restaurant M", "accent": "#2563eb",
    "address": "Demo street 3", "shabbat_city": "telAviv",
    "template": "restaurant", "renews": false,
    "people": [
      { "user_id": "e2000000-0000-4000-a000-000000000001", "role": "owner", "name": "Owner M" },
      { "user_id": "e2000000-0000-4000-a000-000000000002", "role": "manager", "name": "Manager M", "departments": ["floor", "bar"] },
      { "user_id": "e2000000-0000-4000-a000-000000000003", "role": "worker", "name": "Cook M", "departments": ["kitchen"] },
      { "user_id": "e2000000-0000-4000-a000-000000000004", "role": "worker", "name": "Bartender M", "departments": ["bar"] }
    ]
  }
  $json$);
set local role service_role;
select public.reset_demo_business('e2000000-0000-4000-b000-000000000001');
reset role;

select is(
  (select string_agg(c.name || ':' || d.key, ',' order by c.position)
   from public.menu_categories c join public.departments d on d.id = c.department_id
   where c.business_id = 'e2000000-0000-4000-b000-000000000001' and c.archived_at is null)
  || ' | ' || (select string_agg(i.name, ',')
   from public.menu_items i
   where i.business_id = 'e2000000-0000-4000-b000-000000000001' and not i.available)
  || ' | ' || (select count(*)::text from public.menu_items i
   where i.business_id = 'e2000000-0000-4000-b000-000000000001')
  || ' | ' || (select string_agg(p.name, ',' order by p.position) from public.order_places p
   where p.business_id = 'e2000000-0000-4000-b000-000000000001'),
  'ראשונות:kitchen,עיקריות:kitchen,קינוחים:kitchen,שתייה:bar | דג היום | 13 | 1,2,3,4,5,6,7,8,9,10,11,12',
  'a demo restaurant starts with its sample menu: four categories to the kitchen and the bar, thirteen items, the fish of the day sold out, twelve tables'
);
select is(
  (select bm.enabled::text from public.business_modules bm
   where bm.business_id = 'e2000000-0000-4000-b000-000000000001' and bm.module_key = 'order_taking')
  || ' ' || (select count(*)::text from public.audit_log a
   where a.business_id = 'e2000000-0000-4000-b000-000000000001' and a.action like 'menu.%')
  || ' ' || ((select v.version from private.menu_versions v
   where v.business_id = 'e2000000-0000-4000-b000-000000000001') > 0)::text
  || ' ' || (select count(*)::text from public.menu_items i
   where i.business_id = '6d000000-0000-4000-b000-000000000001'),
  'false 0 true 0',
  'with taking orders off, nothing of it in the log and its version set; and the shop has no menu'
);
select is(
  (select string_agg(
     p.name || ':' || o.status || ':' || d.key || ':' || t.status || ':'
       || (extract(epoch from now() - r.sent_at) / 60)::integer || ':' || r.sent_by::text,
     ',' order by p.name)
   from public.orders o
   join public.order_places p on p.id = o.place_id
   join public.order_rounds r on r.order_id = o.id
   join public.order_tickets t on t.round_id = r.id
   join public.departments d on d.id = t.department_id
   where o.business_id = 'e2000000-0000-4000-b000-000000000001'),
  '4:open:kitchen:new:6:e2000000-0000-4000-a000-000000000004,'
    || '7:open:bar:ready:14:e2000000-0000-4000-a000-000000000002',
  'a demo restaurant starts with table 4 waiting for the kitchen, sent by its bartender six minutes before, and table 7''s round, the manager''s, ready at the bar'
);
select is(
  (select string_agg(
     l.name || ':' || l.quantity || ':' || l.unit_agorot || ':' || l.allergy || ':' || coalesce(l.note, '-'),
     ',' order by l.position)
   from public.order_lines l
   join public.order_tickets t on t.id = l.ticket_id
   join public.orders o on o.id = t.order_id
   join public.order_places p on p.id = o.place_id
   where o.business_id = 'e2000000-0000-4000-b000-000000000001' and p.name = '4'),
  'חומוס:1:3200:true:בלי שום,פוקאצ''ה:1:2800:false:-',
  'table 4''s hummus with its allergy noted, and a focaccia, each at its price when sent'
);
select is(
  (select string_agg(l.name || ':' || l.quantity || ':' || l.unit_agorot, ',' order by l.position)
   from public.order_lines l
   join public.order_tickets t on t.id = l.ticket_id
   join public.orders o on o.id = t.order_id
   join public.order_places p on p.id = o.place_id
   where o.business_id = 'e2000000-0000-4000-b000-000000000001' and p.name = '7')
  || ' | ' || (select (extract(epoch from now() - t.ready_at) / 60)::integer || ':'
       || (t.prepared_at = t.ready_at)::text || ':' || t.ready_by::text
     from public.order_tickets t
     join public.orders o on o.id = t.order_id
     join public.order_places p on p.id = o.place_id
     where o.business_id = 'e2000000-0000-4000-b000-000000000001' and p.name = '7'),
  'בירה מהחבית:2:2800,לימונדה:1:1600 | 3:true:e2000000-0000-4000-a000-000000000004',
  'table 7''s drinks were made ready by the bartender three minutes before'
);
select is(
  (select o.takeaway_no || ':' || o.takeaway_label || ':' || o.status || ':' || d.key || ':'
       || t.status || ':' || l.name || ':' || l.quantity
       || ':' || (extract(epoch from now() - r.sent_at) / 60)::integer
       || ':' || (select c.last_no from private.order_day_counters c
                  where c.business_id = o.business_id and c.day = o.day)
   from public.orders o
   join public.order_rounds r on r.order_id = o.id
   join public.order_tickets t on t.round_id = r.id
   join public.departments d on d.id = t.department_id
   join public.order_lines l on l.ticket_id = t.id
   where o.business_id = 'e2000000-0000-4000-b000-000000000001' and o.takeaway_no is not null),
  '1:חולצה אדומה:open:bar:new:קפה:2:2:1',
  'and takeaway 1, the red shirt''s two coffees two minutes before, its day''s counter at 1'
);
select is(
  (select count(*)::text from public.audit_log a
   where a.business_id = 'e2000000-0000-4000-b000-000000000001' and a.action like 'order.%')
  || ' ' || ((select v.version from private.order_versions v
   where v.business_id = 'e2000000-0000-4000-b000-000000000001') > 0)::text
  || ' ' || (select count(*)::text from public.orders o
   where o.business_id = '6d000000-0000-4000-b000-000000000001'),
  '0 true 0',
  'nothing of them in the log and the orders version set; and the shop has no orders'
);
select private.seed_demo_order_taking('e2000000-0000-4000-b000-000000000001');
select private.seed_demo_orders('e2000000-0000-4000-b000-000000000001');
select is(
  (select count(*)::integer from public.menu_items i
   where i.business_id = 'e2000000-0000-4000-b000-000000000001'),
  13,
  'the sample is written once: a business that has a menu keeps it'
);
select is(
  (select count(*)::integer from public.orders o
   where o.business_id = 'e2000000-0000-4000-b000-000000000001'),
  3,
  'and so are the orders: a business that has orders keeps them'
);
-- A visitor changes a price, removes a category and adds a table.
update public.menu_items set price_agorot = 100
where business_id = 'e2000000-0000-4000-b000-000000000001' and name = 'שניצל';
update public.menu_categories set archived_at = now()
where business_id = 'e2000000-0000-4000-b000-000000000001' and name = 'שתייה';
insert into public.order_places (business_id, name)
values ('e2000000-0000-4000-b000-000000000001', '13');
set local role service_role;
select public.reset_demo_business('e2000000-0000-4000-b000-000000000001');
reset role;
select is(
  (select i.price_agorot::text from public.menu_items i
   where i.business_id = 'e2000000-0000-4000-b000-000000000001' and i.name = 'שניצל')
  || ' ' || (select count(*)::text from public.menu_categories c
   where c.business_id = 'e2000000-0000-4000-b000-000000000001' and c.archived_at is null)
  || ' ' || (select count(*)::text from public.order_places p
   where p.business_id = 'e2000000-0000-4000-b000-000000000001'),
  '6200 4 12',
  'and the reset brings it back as it starts'
);

-- The links to departments are checked at commit, which a test never reaches:
-- run them now, then put them back for the resets below.
select lives_ok(
  $$set constraints all immediate$$,
  'the reset leaves nothing naming a department that went'
);
set constraints all deferred;

select is(
  (select name from public.businesses where id = '6d000000-0000-4000-b000-000000000001'),
  'Demo shop X',
  'the reset puts the name back'
);
select is(
  (select jsonb_array_length(settings -> 'shifts') from public.business_modules
   where business_id = '6d000000-0000-4000-b000-000000000001' and module_key = 'scheduling'),
  3,
  'and the settings, from the template'
);
select is(
  (select count(*)::integer from public.invites
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  0,
  'leaves no invite behind'
);
select is(
  (select count(*)::integer from public.memberships
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  4,
  'brings its people back'
);
select is(
  (select full_name || '/' || locale from public.profiles
   where id = '6d000000-0000-4000-a000-00000000000a'),
  'Owner A/he',
  'with their names and language'
);
select results_eq(
  $$select role::text, perm from public.role_permissions
    where business_id = '6d000000-0000-4000-b000-000000000001' and named_role is null$$,
  $$values ('manager'::text, 'clock.payroll'::text)$$,
  'and the pay access the visitor switched, as it starts'
);
select results_eq(
  $$select user_id, hourly_agorot, note from public.member_wages
    where business_id = '6d000000-0000-4000-b000-000000000001' order by user_id$$,
  $$values
    ('6d000000-0000-4000-a000-00000000000b'::uuid, 4500, null::text),
    ('6d000000-0000-4000-a000-00000000000c'::uuid, 3800, null::text),
    ('6d000000-0000-4000-a000-00000000000d'::uuid, 3800, null::text)$$,
  'and the wages as they start, the visitor''s raise gone'
);
select is(
  (select string_agg(action, ',' order by id) from public.audit_log
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  'schedule.publish,lists.send,lists.send,lists.send,document.send,document.send,document.open',
  'and starts its log again, with this week published, the example lists sent and the demo''s documents'
);
select is(
  (select string_agg(key, ',' order by position) from public.departments
   where business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select count(*)::integer from public.lists
   where business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select count(*)::integer from public.department_members
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  'checkout,floor,stock/3/3',
  'the visitors'' departments and lists go, the demo people are back in theirs, and the example lists are back'
);
select is(
  (select enabled from public.business_modules
   where business_id = '6d000000-0000-4000-b000-000000000001' and module_key = 'lists'),
  true,
  'with lists on, as their template has them'
);
-- The demo's own conversations (20261111000300_chat_on.sql): three messages
-- in the team's group, two in the first worker's first department and two in
-- the manager's private chat with that worker.
select is(
  (select (count(*) filter (where body = 'A visitor wrote this'))::integer
     || '/' || (count(*) filter (where seeded))::integer
     || '/' || count(*)::integer
   from public.chat_messages
   where business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select string_agg(c.kind, ',' order by c.kind) from public.chat_conversations c
   where c.business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select count(*)::integer from public.chat_notices
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  '0/7/7/department,department,department,direct,team/0',
  'its chats start again: no visitor''s message or notice, the team''s group, one for each department, and the demo''s own conversations'
);
-- The demo's documents (20261111000700_documents.sql): no accountant here,
-- so no payslip; the manager's procedure to the owner and both workers,
-- confirmed by the second; the first worker's sick note, which the owner
-- opened. The visitor's goes.
select is(
  (select string_agg(d.sample || ':' || d.title || ':' || coalesce(d.note, '-'), ','
     order by d.sample collate "C")
   from public.documents d
   where d.business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select count(*)::integer from public.document_recipients r
   where r.business_id = '6d000000-0000-4000-b000-000000000001')
  || '/' || (select count(*)::integer from public.document_recipients r
   where r.business_id = '6d000000-0000-4000-b000-000000000001' and r.confirmed_at is not null)
  || '/' || (select count(*)::integer from public.documents d
   where d.business_id = '6d000000-0000-4000-b000-000000000001'
     and d.opened_by = '6d000000-0000-4000-a000-00000000000a'),
  'procedure:נוהל:-,sick_note:אישור מחלה:-/3/1/1',
  'its documents start again: the visitor''s goes, and the demo''s procedure and sick note come back'
);
-- Its files, if any reached Storage, are what nothing points at now: the
-- chat job's clean-up removes them a day later (public.expired_files).
select is(
  (select count(*)::integer from private.file_uploads
   where business_id = '6d000000-0000-4000-b000-000000000001'),
  0,
  'and no file''s place reserved before it is left'
);

-- The demo restaurant's kitchen's screen (20261124000100_order_taking_stations.sql):
-- its reset deletes the business, and its stations of every kind go with
-- it, with what they marked ready or sold out.
reset role;
insert into public.clock_stations (business_id, name, token_hash, shows)
values ('e2000000-0000-4000-b000-000000000001', 'Kitchen M', repeat('e', 64), 'prep');
update public.order_tickets t
set ready_by = null,
  ready_station = (select s.id from public.clock_stations s where s.token_hash = repeat('e', 64))
where t.business_id = 'e2000000-0000-4000-b000-000000000001' and t.status = 'ready';
update public.menu_items i
set available_station = (select s.id from public.clock_stations s where s.token_hash = repeat('e', 64))
where i.business_id = 'e2000000-0000-4000-b000-000000000001' and not i.available;
-- What the screen holds before the reset: itself, table 7's drinks it made
-- ready and the fish it marked sold out, so the reset has something to take.
create temporary table station_marks (stations integer, tickets integer, items integer)
  on commit drop;
insert into station_marks
select
  (select count(*)::integer from public.clock_stations s where s.token_hash = repeat('e', 64)),
  (select count(*)::integer from public.order_tickets t
   where t.business_id = 'e2000000-0000-4000-b000-000000000001' and t.ready_station is not null),
  (select count(*)::integer from public.menu_items i
   where i.business_id = 'e2000000-0000-4000-b000-000000000001' and i.available_station is not null);
set local role service_role;
select public.reset_demo_business('e2000000-0000-4000-b000-000000000001');
reset role;
select is(
  (select m.stations::text || ':' || (m.tickets > 0)::text || ':' || (m.items > 0)::text
   from station_marks m)
  || '|' || (select count(*)::text from public.clock_stations s where s.token_hash = repeat('e', 64))
  || ':' || (select count(*)::text from public.order_tickets t
     where t.business_id = 'e2000000-0000-4000-b000-000000000001' and t.ready_station is not null)
  || ':' || (select count(*)::text from public.menu_items i
     where i.business_id = 'e2000000-0000-4000-b000-000000000001' and i.available_station is not null),
  '1:true:true|0:0:0',
  'a demo restaurant''s reset takes its kitchen''s screen with it, and nothing it marked keeps it'
);

select throws_ok(
  $$select public.reset_demo_business('6d000000-0000-4000-b000-0000000000ff')$$,
  'P0002', null, 'a business that is not a demo is refused'
);

-- The door's reset skips one reset a few seconds ago, and resets it after.
update public.businesses set name = 'Changed again'
where id = '6d000000-0000-4000-b000-000000000001';
select public.reset_demo_businesses();
select is(
  (select name from public.businesses where id = '6d000000-0000-4000-b000-000000000001'),
  'Changed again',
  'a second press seconds later changes nothing'
);
update private.demo_businesses set reset_at = now() - interval '1 minute'
where business_id = '6d000000-0000-4000-b000-000000000001';
select public.reset_demo_businesses();
select is(
  (select name from public.businesses where id = '6d000000-0000-4000-b000-000000000001'),
  'Demo shop X',
  'a later one resets it'
);

select * from finish();
rollback;
