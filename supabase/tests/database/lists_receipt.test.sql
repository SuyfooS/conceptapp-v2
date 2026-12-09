-- "התקבל" on orders between departments (20261209000600_lists_receipt.sql):
-- an order template turns it on, only an order (asks how many, from a
-- department to another), and a resave that leaves it out keeps it; each list
-- takes its template's switch when sent, and keeps it. The department that
-- asked, whoever sent it or a list manager confirms what came once the other
-- department finished it: an amount for each item, starting at what was
-- given; a difference is kept and counted, never refused; again later to
-- correct it, an item left out keeping its count. Nobody else, nobody whose role hides the lists, no accountant,
-- nobody who left or of another business, nobody of a department archived
-- since; not before the finish, not on an order that doesn't ask it, not with
-- a stranger's item, an item twice or an amount that isn't a whole number from
-- 0 to 9999. Each receipt is a lists.receive row with each item's count and
-- tells nobody; opening the list again forgets it. Fixed ids (d2a…), numbers (050-060-xxxx) and times
-- (10 December 2026), so nothing here meets the seed or another test.
begin;
select plan(40);

-- A: 1 owner, 2 manager, 3 a worker in the kitchen, 4 a worker in the bar
-- (who sends the order), 5 a worker in the bar whose role (named 'Hidden')
-- hides the lists, 6 a worker in no department, 8 a worker in the bar, 9 who
-- left the business, 10 the accountant. B: 7, its owner.
insert into auth.users (id, aud, role, phone)
select ('d2a00000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250060' || lpad(n::text, 4, '0')
from generate_series(1, 10) as n;

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('d2a00000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.a() returns uuid language sql as $$
  select 'd2a00000-0000-4000-b000-000000000001'::uuid
$$;
create function pg_temp.b() returns uuid language sql as $$
  select 'd2a00000-0000-4000-b000-000000000002'::uuid
$$;
create function pg_temp.kitchen() returns uuid language sql as $$
  select 'd2a00000-0000-4000-c000-000000000001'::uuid
$$;
create function pg_temp.bar() returns uuid language sql as $$
  select 'd2a00000-0000-4000-c000-000000000002'::uuid
$$;
create function pg_temp.hidden() returns uuid language sql as $$
  select 'd2a00000-0000-4000-d000-000000000001'::uuid
$$;

insert into public.businesses (id, slug, name)
values
  (pg_temp.a(), 'lists-receipt-a', 'Lists receipt A'),
  (pg_temp.b(), 'lists-receipt-b', 'Lists receipt B');
insert into public.business_roles (id, business_id, base, name)
values (pg_temp.hidden(), pg_temp.a(), 'worker', 'Hidden');
insert into public.role_permissions (business_id, role, named_role, perm, allowed)
values (pg_temp.a(), 'worker', pg_temp.hidden(), 'lists.view', false);

insert into public.memberships (business_id, user_id, role, named_role, active)
select pg_temp.a(), pg_temp.p(n),
  (case n when 1 then 'owner' when 2 then 'manager' when 10 then 'accountant'
    else 'worker' end)::public.member_role,
  case when n = 5 then pg_temp.hidden() end,
  n <> 9
from generate_series(1, 10) as n
where n <> 7;
insert into public.memberships (business_id, user_id, role, active)
values (pg_temp.b(), pg_temp.p(7), 'owner', true);

-- A tells its people (the notifications module), so a receipt's silence shows.
insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.a(), 'lists', true, '{}'),
  (pg_temp.a(), 'notifications', true, '{}'),
  (pg_temp.b(), 'lists', true, '{}');

-- The bar asks the kitchen for what it needs.
insert into public.departments (id, business_id, key, name)
values
  (pg_temp.kitchen(), pg_temp.a(), 'kitchen', 'Kitchen'),
  (pg_temp.bar(), pg_temp.a(), 'bar', 'Bar');
insert into public.department_members (department_id, business_id, user_id)
values
  (pg_temp.kitchen(), pg_temp.a(), pg_temp.p(3)),
  (pg_temp.bar(), pg_temp.a(), pg_temp.p(4)),
  (pg_temp.bar(), pg_temp.a(), pg_temp.p(5)),
  (pg_temp.bar(), pg_temp.a(), pg_temp.p(8));

create temporary table ids (name text primary key, id uuid) on commit drop;
create temporary table marks (name text primary key, value text) on commit drop;

create function pg_temp.id(saved text) returns uuid language sql as $$
  select i.id from ids i where i.name = saved
$$;
create function pg_temp.mark(saved text) returns text language sql as $$
  select m.value from marks m where m.name = saved
$$;
create function pg_temp.item_of(list_name text, item_label text) returns uuid language sql as $$
  select i.id from public.list_items i
  where i.list_id = pg_temp.id(list_name) and i.label = item_label
$$;
-- A list's items now, by position: label=given/received.
create function pg_temp.items(list_name text) returns text language sql as $$
  select string_agg(i.label || '=' || coalesce(i.given::text, '-') || '/'
      || coalesce(i.received::text, '-'), ', ' order by i.position)
  from public.list_items i where i.list_id = pg_temp.id(list_name)
$$;
-- A list's receipt now: status, who confirmed it and when.
create function pg_temp.receipt(list_name text) returns text language sql as $$
  select l.status || '|' || coalesce(right(l.received_by::text, 1), '-') || '|'
    || coalesce(to_char(l.received_at at time zone 'UTC', 'HH24:MI'), '-')
  from public.lists l where l.id = pg_temp.id(list_name)
$$;
-- A template's switch now.
create function pg_temp.confirms(template_name text) returns boolean language sql as $$
  select t.confirm_receipt from public.list_templates t where t.id = pg_temp.id(template_name)
$$;
-- Everything A's people have been told, as one fingerprint.
create function pg_temp.told() returns text language sql as $$
  select md5(coalesce(string_agg(to_jsonb(n)::text, ',' order by n.id), ''))
  from public.notifications n where n.business_id = pg_temp.a()
$$;
-- How a statement was refused: its code (and hint, if any), or 'none'.
create function pg_temp.refusal(statement text) returns text language plpgsql as $$
declare
  code text;
  hint_text text;
begin
  execute statement;
  return 'none';
exception when others then
  get stacked diagnostics code = returned_sqlstate, hint_text = pg_exception_hint;
  return code || coalesce('/' || nullif(hint_text, ''), '');
end;
$$;
-- The newest lists.receive row of a saved list.
create function pg_temp.last_receipt(list_name text) returns jsonb language sql as $$
  select a.details || jsonb_build_object('by', right(a.actor_id::text, 1))
  from public.audit_log a
  where a.action = 'lists.receive' and a.details ->> 'list' = pg_temp.id(list_name)::text
  order by a.id desc
  limit 1
$$;
-- Saves a template as the manager does.
create function pg_temp.save(template jsonb) returns jsonb language sql as $$
  select public.save_list_template(pg_temp.p(2), pg_temp.a(), template)
$$;
create function pg_temp.order_def(extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('name', 'Bar order',
    'recipient', jsonb_build_object('kind', 'department', 'department', pg_temp.kitchen()),
    'fromDepartment', pg_temp.bar(), 'asksQuantities', true,
    'items', '[{"kind": "check", "label": "Lemons", "defaultQuantity": 20},
      {"kind": "check", "label": "Limes", "defaultQuantity": 10},
      {"kind": "note", "label": "Note", "required": false}]'::jsonb) || extra
$$;

------------------------------------------------------------------------------
-- The template's switch

select is(
  pg_temp.refusal($q$select pg_temp.save(jsonb_build_object('name', 'Door',
    'recipient', jsonb_build_object('kind', 'department', 'department', pg_temp.kitchen()),
    'confirmReceipt', true, 'items', '[{"kind": "check", "label": "Hinge"}]'::jsonb))$q$),
  '22023',
  'a list that is no order doesn''t confirm what came'
);
select is(
  pg_temp.refusal($q$select pg_temp.save(pg_temp.order_def(
    '{"asksQuantities": false, "confirmReceipt": true}'))$q$),
  '22023',
  'nor an order that doesn''t ask how many'
);
select is(
  pg_temp.refusal($q$select pg_temp.save(pg_temp.order_def('{"confirmReceipt": "yes"}'))$q$),
  '22023',
  'the switch is true or false'
);

insert into ids
select 'template', (pg_temp.save(pg_temp.order_def('{"confirmReceipt": true}')) ->> 'id')::uuid;
insert into ids
select 'plain-template', (pg_temp.save(pg_temp.order_def('{"name": "Plain order"}')) ->> 'id')::uuid;
select is(
  pg_temp.confirms('template')::text || ' ' || pg_temp.confirms('plain-template')::text,
  'true false',
  'an order template confirms what came when switched on, and starts without'
);

select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'))));
select is(
  pg_temp.confirms('template'),
  true,
  'a save that leaves the switch out keeps it'
);
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'asksQuantities', false)));
insert into marks values ('without-asking', pg_temp.confirms('template')::text);
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'confirmReceipt', true)));
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'fromDepartment', null)));
insert into marks values ('without-department', pg_temp.confirms('template')::text);
select is(
  pg_temp.mark('without-asking') || ' ' || pg_temp.mark('without-department'),
  'false false',
  'a template that stops asking how many, or stops coming from a department, stops confirming'
);
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'confirmReceipt', true)));
select is(
  pg_temp.refusal($q$update public.list_templates set confirm_receipt = true,
    from_department = null where id = pg_temp.id('template')$q$),
  '23514',
  'and the table keeps the switch for orders alone'
);

------------------------------------------------------------------------------
-- Each list takes it when sent

insert into ids values ('order', public.send_list(pg_temp.p(4), pg_temp.a(),
  jsonb_build_object('template', pg_temp.id('template'),
    'recipient', jsonb_build_object('kind', 'department', 'department', pg_temp.kitchen())),
  '2026-12-10 06:00+00'));
insert into ids values ('plain', public.send_list(pg_temp.p(4), pg_temp.a(),
  jsonb_build_object('template', pg_temp.id('plain-template'),
    'recipient', jsonb_build_object('kind', 'department', 'department', pg_temp.kitchen())),
  '2026-12-10 06:00+00'));
insert into ids values ('typed', public.send_list(pg_temp.p(2), pg_temp.a(),
  jsonb_build_object('name', 'Typed',
    'recipient', jsonb_build_object('kind', 'department', 'department', pg_temp.kitchen()),
    'items', '[{"kind": "check", "label": "Hinge"}]'::jsonb),
  '2026-12-10 06:00+00'));
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'confirmReceipt', false)));
select is(
  (select string_agg(l.name || '=' || l.confirms_receipt::text, ', ' order by l.name)
   from public.lists l where l.id in (pg_temp.id('order'), pg_temp.id('plain'), pg_temp.id('typed'))),
  'Bar order=true, Plain order=false, Typed=false',
  'a list sent from a template that confirms confirms, and keeps it when the template changes; others don''t'
);
select pg_temp.save(pg_temp.order_def(jsonb_build_object('id', pg_temp.id('template'),
  'confirmReceipt', true)));

select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'), '{}',
    '2026-12-10 06:30+00')$q$),
  '55000/not_finished',
  'nothing is received before the other department finishes'
);
select is(
  pg_temp.refusal($q$update public.lists set received_at = '2026-12-10 06:30+00'
    where id = pg_temp.id('order')$q$),
  '23514',
  'and the table keeps a receipt for finished orders alone'
);
select is(
  pg_temp.refusal($q$update public.lists set confirms_receipt = true
    where id = pg_temp.id('typed')$q$)
    || ' ' || pg_temp.refusal($q$update public.lists set received_by = pg_temp.p(4)
    where id = pg_temp.id('order')$q$)
    || ' ' || pg_temp.refusal($q$update public.list_items set received = 1
    where id = pg_temp.item_of('order', 'Note')$q$),
  '23514 23514 23514',
  'nor lets a list that is no order confirm, a receipt go unnamed, or a note be counted'
);

-- The kitchen gives 18 lemons of 20 and all the limes, and finishes at 08:10;
-- the plain order too.
select public.set_list_item(pg_temp.p(3), pg_temp.item_of('order', 'Lemons'),
  '{"given": 18}', '2026-12-10 08:00+00');
select public.set_list_item(pg_temp.p(3), pg_temp.item_of('order', 'Limes'),
  '{"checked": true}', '2026-12-10 08:01+00');
select public.finish_list(pg_temp.p(3), pg_temp.id('order'), '2026-12-10 08:10+00');
select public.set_list_item(pg_temp.p(3), pg_temp.item_of('plain', 'Lemons'),
  '{"checked": true}', '2026-12-10 08:00+00');
select public.set_list_item(pg_temp.p(3), pg_temp.item_of('plain', 'Limes'),
  '{"checked": true}', '2026-12-10 08:01+00');
select public.finish_list(pg_temp.p(3), pg_temp.id('plain'), '2026-12-10 08:10+00');
insert into marks values ('told', pg_temp.told());

------------------------------------------------------------------------------
-- Who confirms

select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(3), pg_temp.id('order'))$q$),
  '42501',
  'not the department that gave'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(5), pg_temp.id('order'))$q$),
  '42501/hidden',
  'nor someone of the department that asked whose role hides the lists, told why'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(10), pg_temp.id('order'))$q$),
  '42501/hidden',
  'nor the accountant'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(9), pg_temp.id('order'))$q$),
  'P0002',
  'and someone who left doesn''t learn it is there'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(6), pg_temp.id('order'))$q$),
  '42501',
  'nor a worker of no department'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(7), pg_temp.id('order'))$q$),
  'P0002',
  'nor someone of another business'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(4), pg_temp.id('plain'))$q$),
  '55000/no_receipt',
  'an order that doesn''t ask isn''t received'
);

------------------------------------------------------------------------------
-- What it takes

select is(
  pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    jsonb_build_object(%L, 3))$q$, pg_temp.item_of('plain', 'Lemons'))),
  '22023',
  'another list''s item is refused'
);
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    '{"lemons": 3}')$q$),
  '22023',
  'and a key that is no item'
);
select is(
  pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    jsonb_build_object(%L, 3, %L, 4))$q$, pg_temp.item_of('order', 'Lemons'),
    upper(pg_temp.item_of('order', 'Lemons')::text))),
  '22023',
  'and an item counted twice'
);
select is(
  pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    jsonb_build_object(%L, 3))$q$, pg_temp.item_of('order', 'Note'))),
  '22023',
  'and an item that doesn''t ask how many'
);
select is(
  pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    jsonb_build_object(%L, 2.5))$q$, pg_temp.item_of('order', 'Lemons')))
    || ' ' || pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4),
    pg_temp.id('order'), jsonb_build_object(%L, -1))$q$, pg_temp.item_of('order', 'Lemons')))
    || ' ' || pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4),
    pg_temp.id('order'), jsonb_build_object(%L, '3'))$q$, pg_temp.item_of('order', 'Lemons')))
    || ' ' || pg_temp.refusal(format($q$select public.receive_list(pg_temp.p(4),
    pg_temp.id('order'), jsonb_build_object(%L, 10000))$q$, pg_temp.item_of('order', 'Lemons')))
    || ' ' || pg_temp.refusal($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    '[]')$q$),
  '22023 22023 22023 22023 22023',
  'an amount is a whole number from 0 to 9999, in an object'
);
select is(
  pg_temp.receipt('order') || ' ' || pg_temp.items('order'),
  'finished|-|- Lemons=18/-, Limes=10/-, Note=-/-',
  'and a refusal changes nothing'
);

------------------------------------------------------------------------------
-- Confirming

-- 8, of the bar, who didn't send it, counts 15 lemons at 08:30 (the id as
-- a form might write it, in capitals) and leaves the limes as given.
select is(
  public.receive_list(pg_temp.p(8), pg_temp.id('order'),
    jsonb_build_object(upper(pg_temp.item_of('order', 'Lemons')::text), 15),
    '2026-12-10 08:30+00'),
  '{"short": 1, "over": 0}'::jsonb,
  'the department that asked confirms what came, and hears one item came short'
);
select is(
  pg_temp.items('order'),
  'Lemons=18/15, Limes=10/10, Note=-/-',
  'each item keeps what was given and what came, an item left out what was given'
);
select is(
  pg_temp.receipt('order'),
  'finished|8|08:30',
  'the order stays finished, received by whoever confirmed and when'
);
select is(
  pg_temp.last_receipt('order') - 'list' - 'items',
  jsonb_build_object('name', 'Bar order', 'from_department', pg_temp.bar(),
    'department', pg_temp.kitchen(), 'short', 1, 'over', 0, 'again', false, 'by', '8'),
  'the activity log says it, with what came short'
);
select is(
  (select string_agg(e ->> 'label' || '=' || coalesce(e ->> 'given', '-') || '/'
     || coalesce(e ->> 'received', '-'), ', ' order by o)
   from jsonb_array_elements(pg_temp.last_receipt('order') -> 'items') with ordinality as x (e, o)),
  'Lemons=18/15, Limes=10/10',
  'and keeps each item''s count'
);
select is(
  pg_temp.told(),
  pg_temp.mark('told'),
  'and nobody is told'
);

-- 4, who sent it, has left the bar since, and corrects it: 20 lemons came
-- after all, and 11 limes.
delete from public.department_members
where department_id = pg_temp.bar() and user_id = pg_temp.p(4);
select is(
  public.receive_list(pg_temp.p(4), pg_temp.id('order'),
    jsonb_build_object(pg_temp.item_of('order', 'Lemons'), 20,
      pg_temp.item_of('order', 'Limes'), 11), '2026-12-10 08:40+00'),
  '{"short": 0, "over": 2}'::jsonb,
  'whoever sent it corrects the count later, out of the bar now, more than was given kept as it is'
);
select is(
  pg_temp.items('order') || ' ' || pg_temp.receipt('order') || ' ' || (
    select string_agg((a.details ->> 'again'), ',' order by a.id) from public.audit_log a
    where a.action = 'lists.receive' and a.details ->> 'list' = pg_temp.id('order')::text),
  'Lemons=18/20, Limes=10/11, Note=-/- finished|4|08:40 false,true',
  'the newest count stands, and the log keeps both'
);

-- The bar is archived: its people no longer confirm for it; the owner, as
-- any list manager, still does, with nothing counted (null).
update public.departments set archived_at = '2026-12-10 08:42+00' where id = pg_temp.bar();
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(8), pg_temp.id('order'))$q$),
  '42501',
  'a department archived since confirms nothing'
);
insert into marks values ('owner', pg_temp.refusal($q$select public.receive_list(pg_temp.p(1),
  pg_temp.id('order'), null, '2026-12-10 08:45+00')$q$));
select is(
  pg_temp.mark('owner') || ' ' || pg_temp.items('order') || ' ' || pg_temp.receipt('order'),
  'none Lemons=18/20, Limes=10/11, Note=-/- finished|1|08:45',
  'the owner confirms, and items left out keep their count'
);

------------------------------------------------------------------------------
-- Opened again

select public.reopen_list(pg_temp.p(2), pg_temp.id('order'), '2026-12-10 09:00+00');
select is(
  pg_temp.receipt('order') || ' ' || pg_temp.items('order'),
  'open|-|- Lemons=18/-, Limes=10/-, Note=-/-',
  'opening the order again forgets its receipt'
);
select public.finish_list(pg_temp.p(3), pg_temp.id('order'), '2026-12-10 09:10+00');
select is(
  pg_temp.receipt('order'),
  'finished|-|-',
  'and it waits for a new one after its next finish'
);

------------------------------------------------------------------------------
-- Lists off, and who may run it

update public.business_modules set enabled = false
where business_id = pg_temp.a() and module_key = 'lists';
select is(
  pg_temp.refusal($q$select public.receive_list(pg_temp.p(4), pg_temp.id('order'))$q$),
  '42501',
  'nothing is received while the business has lists off'
);
update public.business_modules set enabled = true
where business_id = pg_temp.a() and module_key = 'lists';

select ok(
  not has_function_privilege('authenticated', 'public.receive_list(uuid, uuid, jsonb, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.receive_list(uuid, uuid, jsonb, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.receive_list(uuid, uuid, jsonb, timestamptz)', 'execute'),
  'receive_list is the server''s alone'
);
select ok(
  not has_function_privilege('authenticated', 'private.list_takes_receipt()', 'execute')
  and not has_function_privilege('authenticated', 'private.list_forgets_receipt()', 'execute')
  and not has_function_privilege('anon', 'private.list_takes_receipt()', 'execute')
  and not has_function_privilege('anon', 'private.list_forgets_receipt()', 'execute'),
  'and its triggers nobody''s to call'
);
select ok(
  has_function_privilege('service_role', 'public.save_list_template(uuid, uuid, jsonb, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.save_list_template(uuid, uuid, jsonb, integer)', 'execute'),
  'save_list_template stays the server''s'
);

select * from finish();
rollback;
