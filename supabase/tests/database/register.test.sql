-- The register, R1 (20261227000200_register.sql): the module, off until
-- switched on;
-- its two keys; and what its functions keep. A sale's price is the menu's,
-- frozen; its payments come to exactly its total, each written once; what
-- goes back is a row under zero on its own day; a closed day takes no money;
-- and nobody outside the business, a view session writing included, reaches
-- any of it. Every moment is given, so nothing here depends on the clock but
-- the reads, which are asked about days of their own. Fixed ids (a17…) and
-- numbers of its own (97250171xxxx).
begin;
select plan(120);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('a1700000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('a1700000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
-- An item of the menu, a sale's key, a payment's.
create function pg_temp.i(n integer) returns uuid language sql as $$
  select ('a1700000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.s(n integer) returns uuid language sql as $$
  select ('a1700000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.pay(n integer) returns uuid language sql as $$
  select ('a1700000-0000-4000-e000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;
-- Noon in Israel on a day of June 2026.
create function pg_temp.noon(d integer) returns timestamptz language sql as $$
  select ('2026-06-' || lpad(d::text, 2, '0') || ' 12:00 Asia/Jerusalem')::timestamptz
$$;

------------------------------------------------------------------------------
-- The module and its keys

select is_empty(
  $$select b.id from public.businesses b
    where not exists (
      select 1 from public.business_modules bm
      where bm.business_id = b.id and bm.module_key = 'register'
    )$$,
  'every business has its row'
);
select is_empty(
  $$select bm.business_id from public.business_modules bm
    where bm.module_key = 'register' and bm.enabled$$,
  'and it is off everywhere'
);
select ok(
  not ('register.view' = any (private.accountant_perms())
    or 'register.edit' = any (private.accountant_perms())),
  'accountants hold neither key'
);
select is_empty(
  $$select r.role, t.name, p.privilege
    from unnest(array['anon', 'authenticated', 'service_role']) as r (role)
    cross join unnest(array[
      'register_days', 'register_sales', 'register_lines', 'register_payments'
    ]) as t (name)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as p (privilege)
    where has_table_privilege(r.role, 'public.' || t.name, p.privilege)$$,
  'nobody reads or writes the tables themselves, the server role included'
);
select is_empty(
  $$select p.proname, r.role
    from pg_proc p
    cross join unnest(array['anon', 'authenticated']) as r (role)
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'save_register_sale', 'cancel_register_sale', 'take_register_payment',
        'cancel_register_payment', 'refund_register_sale', 'close_register_day',
        'reopen_register_day', 'set_register_opening'
      )
      and has_function_privilege(r.role, p.oid, 'execute')$$,
  'only the server writes'
);
select is_empty(
  $$select p.proname
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('register_day', 'register_sale', 'register_report', 'register_menu')
      and has_function_privilege('anon', p.oid, 'execute')$$,
  'and nobody reads signed out'
);

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a manager, 3 a worker, 4 a worker given register.view,
-- 5 its accountant, 6 a manager who left. 7 owns B, 9 owns C, where the
-- module is off. 8 is on the ConceptApp team, viewing A as its owner.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250171' || lpad(n::text, 4, '0')
from generate_series(1, 9) as n;
insert into public.businesses (id, slug, name, timezone)
values
  (pg_temp.b(1), 'register-a', 'Register A', 'Asia/Jerusalem'),
  (pg_temp.b(2), 'register-b', 'Register B', 'Asia/Jerusalem'),
  (pg_temp.b(3), 'register-c', 'Register C', 'Asia/Jerusalem');
insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b(1), 'register', true, '{"openingCash": 200}'),
  (pg_temp.b(2), 'register', true, '{"customerName": "never", "vatExempt": true}'),
  (pg_temp.b(3), 'register', false, '{}');
insert into public.memberships (business_id, user_id, role, perms, active, left_at)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(2), 'manager', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{register.view}', true, null),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', '{}', true, null),
  (pg_temp.b(1), pg_temp.p(6), 'manager', '{}', false, now()),
  (pg_temp.b(2), pg_temp.p(7), 'owner', '{}', true, null),
  (pg_temp.b(3), pg_temp.p(9), 'owner', '{}', true, null);
insert into public.platform_staff (user_id, role) values (pg_temp.p(8), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(8), pg_temp.b(1), 'owner');

-- The menu of A: coffee with a size, cake, and soup that is sold out; B's tea.
insert into public.departments (id, business_id, key, name, position)
values
  (pg_temp.i(90), pg_temp.b(1), 'counter', 'Counter', 0),
  (pg_temp.i(91), pg_temp.b(2), 'counter', 'Counter', 0);
insert into public.menu_categories (id, business_id, name, department_id, position)
values
  (pg_temp.i(80), pg_temp.b(1), 'All', pg_temp.i(90), 0),
  (pg_temp.i(81), pg_temp.b(2), 'All', pg_temp.i(91), 0);
insert into public.menu_items (id, business_id, category_id, name, price_agorot, option_groups, available, position)
values
  (pg_temp.i(1), pg_temp.b(1), pg_temp.i(80), 'Coffee', 1200,
    '[{"id": "size", "name": "Size", "min": 1, "max": 1, "options": [
      {"id": "small", "name": "Small", "priceAgorot": 0},
      {"id": "large", "name": "Large", "priceAgorot": 300}]}]', true, 0),
  (pg_temp.i(2), pg_temp.b(1), pg_temp.i(80), 'Cake', 3333, '[]', true, 1),
  (pg_temp.i(3), pg_temp.b(1), pg_temp.i(80), 'Soup', 4000, '[]', false, 2),
  (pg_temp.i(4), pg_temp.b(2), pg_temp.i(81), 'Tea', 1000, '[]', true, 0);

-- A bill of two large coffees and a cake, 63.33.
create function pg_temp.bill(more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object(
    'kind', 'pickup', 'customer', 'Noa', 'note', 'No sugar',
    'lines', jsonb_build_array(
      jsonb_build_object('item', pg_temp.i(1), 'quantity', 2, 'unitAgorot', 1500,
        'choices', '[{"group": "size", "option": "large"}]'::jsonb),
      jsonb_build_object('item', pg_temp.i(2), 'quantity', 1, 'unitAgorot', 3333)
    )
  ) || more
$$;
-- One item typed at the register.
create function pg_temp.typed(agorot integer) returns jsonb language sql as $$
  select jsonb_build_object('kind', 'here', 'customer', 'Dan', 'lines', jsonb_build_array(
    jsonb_build_object('name', 'Gift', 'quantity', 1, 'unitAgorot', agorot)
  ))
$$;

------------------------------------------------------------------------------
-- Saving a sale

select throws_ok(
  $$select public.save_register_sale(pg_temp.p(3), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  '42501', null, 'a worker not given the register sells nothing'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(5), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  '42501', null, 'nor does the accountant'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(6), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  'P0002', null, 'nor a manager who left'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(7), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  'P0002', null, 'nor another business''s owner'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(8), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  'P0002', null, 'nor the team in a view session'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(9), pg_temp.b(3), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1))$$,
  '42501', 'The register is off for this business', 'nor anyone while the module is off'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill('{"customer": "  "}'), pg_temp.noon(1))$$,
  '22023', 'This business asks who a sale is for', 'a bill ends with its customer''s name'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill('{"total": 1}'), pg_temp.noon(1))$$,
  '22023', 'Not a field a sale has', 'the device says no total'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0,
    pg_temp.bill(jsonb_build_object('lines', jsonb_build_array(
      jsonb_build_object('item', pg_temp.i(2), 'quantity', 1, 'unitAgorot', 33)))), pg_temp.noon(1))$$,
  '22023', 'The price changed', 'the price is the menu''s, whatever the device says'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0,
    pg_temp.bill(jsonb_build_object('lines', jsonb_build_array(
      jsonb_build_object('item', pg_temp.i(3), 'quantity', 1, 'unitAgorot', 4000)))), pg_temp.noon(1))$$,
  '22023', 'That item can''t be sold now', 'what is sold out isn''t sold'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0,
    pg_temp.bill(jsonb_build_object('lines', jsonb_build_array(
      jsonb_build_object('item', pg_temp.i(4), 'quantity', 1, 'unitAgorot', 1000)))), pg_temp.noon(1))$$,
  '22023', 'That item can''t be sold now', 'nor another business''s item'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0,
    pg_temp.bill(jsonb_build_object('lines', jsonb_build_array(
      jsonb_build_object('item', pg_temp.i(1), 'quantity', 1, 'unitAgorot', 1200)))), pg_temp.noon(1))$$,
  '22023', 'Those choices don''t fit the item', 'a choice the item asks for is made'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill('{"discount": 7}'), pg_temp.noon(1))$$,
  '22023', 'Not a discount offered', 'only the discounts offered'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.typed(0), pg_temp.noon(1))$$,
  '22023', 'A sale comes to more than nothing', 'a sale of nothing isn''t one'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 3, pg_temp.bill(), pg_temp.noon(1))$$,
  'P0002', null, 'a sale never saved has no revision'
);

create temporary table saved as
select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1)) as sale;
select is(
  (select (sale ->> 'totalAgorot')::integer from saved), 6333,
  'a worker given the register saves a bill, and its total is counted here'
);
select results_eq(
  $$select name, unit_agorot, quantity::integer, jsonb_path_query_array(choices, '$[*].optionName')
    from public.register_lines where sale_id = pg_temp.s(1) order by position$$,
  $$values ('Coffee'::text, 1500, 2, '["Large"]'::jsonb), ('Cake', 3333, 1, '[]'::jsonb)$$,
  'with each line''s name, price and choices as they are now'
);
select is(
  public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 0, pg_temp.bill(), pg_temp.noon(1)),
  (select sale from saved),
  'the same save again answers the same and writes nothing'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(7), pg_temp.b(2), pg_temp.s(1), 0, pg_temp.typed(500), pg_temp.noon(1))$$,
  '23505', null, 'another business can''t take its key'
);

-- The menu moves: what is on the bill doesn't.
update public.menu_items set price_agorot = 9900, available = false where id = pg_temp.i(2);
create temporary table resaved as
select public.save_register_sale(
  pg_temp.p(2), pg_temp.b(1), pg_temp.s(1), 1,
  pg_temp.bill(jsonb_build_object('discount', 10, 'lines', (
    select jsonb_agg(jsonb_build_object('line', l.id, 'quantity', l.quantity) order by l.position)
    from public.register_lines l where l.sale_id = pg_temp.s(1)
  ))), pg_temp.noon(1)
) as sale;
select is(
  (select (sale ->> 'totalAgorot')::integer from resaved), 5700,
  'a line kept holds its price though the menu''s moved, and the discount is rounded once (6333 less 633)'
);
select is(
  (select (sale ->> 'revision')::integer from resaved), 2, 'and the save moved the revision'
);
select results_eq(
  $$select actor_id, (details ->> 'wasAgorot')::integer, (details ->> 'totalAgorot')::integer
    from public.audit_log
    where business_id = pg_temp.b(1) and action = 'register.sale.reduce'$$,
  $$values (pg_temp.p(2), 6333, 5700)$$,
  'a saved bill made smaller says who, from what and to what'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 1, pg_temp.typed(500), pg_temp.noon(1))$$,
  '55000', 'The sale changed on another device', 'a device that hasn''t seen it saves nothing over it'
);
select lives_ok(
  $$select public.save_register_sale(pg_temp.p(7), pg_temp.b(2), pg_temp.s(20), 0,
    '{"kind": "here", "lines": [{"name": "Gift", "quantity": 1, "unitAgorot": 5000}]}', pg_temp.noon(1))$$,
  'a business that doesn''t ask for a name saves without one'
);

------------------------------------------------------------------------------
-- Payments

select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 6333, 'cash', 5700, 5700, pg_temp.noon(1))$$,
  '55000', 'The sale changed on another device', 'a total that isn''t the sale''s takes nothing'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'cash', 5701, 5701, pg_temp.noon(1))$$,
  '22023', 'More than is left to pay', 'nor more than is left'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'cash', 5700, 5000, pg_temp.noon(1))$$,
  '22023', 'Not a sum that pays', 'nor cash that is short'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'card', 5000, 5700, pg_temp.noon(1))$$,
  '22023', 'Not a sum that pays', 'nor a card for more than its amount'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'cash', -100, 100, pg_temp.noon(1))$$,
  '22023', 'Not a sum that pays', 'nor a sum under zero'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(7), pg_temp.s(1), pg_temp.pay(1), 5700, 'cash', 5700, 5700, pg_temp.noon(1))$$,
  'P0002', null, 'nor from another business'
);

create temporary table half as
select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'card', 2700, 2700, pg_temp.noon(1)) as sale;
select results_eq(
  $$select sale ->> 'status', (sale ->> 'leftAgorot')::integer, sale ->> 'number' from half$$,
  $$values ('open'::text, 3000, null::text)$$,
  'a part leaves the rest, and the sale open with no number'
);
select is(
  public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'card', 2700, 2700, pg_temp.noon(1)),
  (select sale from half), 'the same payment again charges nothing'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(1), 5700, 'card', 100, 100, pg_temp.noon(1))$$,
  '23505', null, 'and its key takes no other sum'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(2), pg_temp.b(1), pg_temp.s(1), 2, pg_temp.typed(500), pg_temp.noon(1))$$,
  '55000', 'A payment was already taken', 'a bill a payment stands on doesn''t change'
);
select throws_ok(
  $$select public.cancel_register_sale(pg_temp.p(2), pg_temp.s(1), pg_temp.noon(1))$$,
  '55000', 'A payment was already taken', 'nor is it cancelled'
);
select throws_ok(
  $$select public.cancel_register_payment(pg_temp.p(4), pg_temp.pay(1), pg_temp.noon(1))$$,
  '42501', null, 'whoever only sells cancels no payment'
);
select lives_ok(
  $$select public.cancel_register_payment(pg_temp.p(2), pg_temp.pay(1), pg_temp.noon(1));
    select public.cancel_register_payment(pg_temp.p(2), pg_temp.pay(1), pg_temp.noon(1))$$,
  'a manager does, and a second press changes nothing'
);
select results_eq(
  $$select amount_agorot from public.register_payments where sale_id = pg_temp.s(1) order by amount_agorot$$,
  $$values (-2700), (2700)$$,
  'the payment stays, with one row under zero taking it back'
);

create temporary table paid as
select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(2), 5700, 'cash', 5700, 10000, pg_temp.noon(1)) as sale;
select results_eq(
  $$select sale ->> 'status', (sale ->> 'number')::integer, sale ->> 'day',
      (sale ->> 'vatPercent')::integer, (sale ->> 'vatAgorot')::integer
    from paid$$,
  $$values ('paid'::text, 1, '2026-06-01'::text, 18, 869)$$,
  'the payment that comes to its total closes it: its number, its day and the VAT inside'
);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(1), pg_temp.pay(3), 5700, 'cash', 100, 100, pg_temp.noon(1))$$,
  '55000', 'That sale is over', 'a paid sale takes no more'
);
select throws_ok(
  $$select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(1), 2, pg_temp.typed(500), pg_temp.noon(1))$$,
  '55000', 'That sale is over', 'nor another bill'
);
select is(
  public.take_register_payment(pg_temp.p(7), pg_temp.s(20), pg_temp.pay(20), 5000, 'meal', 5000, 5000, pg_temp.noon(1)) ->> 'vatAgorot',
  '0', 'a business that charges no VAT has none inside'
);

-- A sale after midnight is the day before's, and takes its next number.
select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(2), 0, pg_temp.typed(1000), pg_temp.noon(1));
select is(
  public.take_register_payment(pg_temp.p(4), pg_temp.s(2), pg_temp.pay(4), 1000, 'card', 1000, 1000,
    '2026-06-02 04:59 Asia/Jerusalem') ->> 'number',
  '2', 'a sale before the day ends takes the day''s next number'
);
select is(
  (select day from public.register_sales where id = pg_temp.s(2)), date '2026-06-01',
  'and is the day before''s'
);

------------------------------------------------------------------------------
-- Closing the day

select throws_ok(
  $$select public.close_register_day(pg_temp.p(4), pg_temp.b(1), '2026-06-01', 25700, 25700, pg_temp.noon(2))$$,
  '42501', null, 'whoever only sells closes no day'
);
select throws_ok(
  $$select public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-01', 25700, 25600, pg_temp.noon(2))$$,
  '55000', 'Money moved since the count', 'nor is one closed on a sum that isn''t the drawer''s'
);
select throws_ok(
  $$select public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-05-30', 0, 0, pg_temp.noon(2))$$,
  'P0002', null, 'a day with nothing in it isn''t closed'
);
select results_eq(
  $$select c ->> 'expectedAgorot', c ->> 'countedAgorot'
    from public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-01', 25600, 25700, pg_temp.noon(2)) as c$$,
  $$values ('25700'::text, '25600'::text)$$,
  'a day left open is closed the day after: what it opened with and its cash, beside the count'
);
select lives_ok(
  $$select public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-01', 25600, 25700, pg_temp.noon(2))$$,
  'the same count again changes nothing'
);
select throws_ok(
  $$select public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-01', 1, 25700, pg_temp.noon(2))$$,
  '55000', 'The day is closed', 'another count is refused'
);
select throws_ok(
  $$select public.reopen_register_day(pg_temp.p(1), pg_temp.b(1), '2026-06-01', pg_temp.noon(2))$$,
  '55000', 'That day is over', 'a day that is over stays closed'
);

-- Moving the day's end doesn't bring back a day that is over: 23:59 would make
-- noon of the 2nd the 1st's by the setting alone.
update public.business_modules
set settings = settings || '{"dayEndsAt": "23:59"}'
where business_id = pg_temp.b(1) and module_key = 'register';
select is(
  private.register_business_day(pg_temp.b(1), pg_temp.noon(2)), date '2026-06-01',
  'by the setting alone the day before would come back'
);
select is(
  private.register_today(pg_temp.b(1), pg_temp.noon(2)), date '2026-06-02',
  'but a day never starts before one already kept'
);
select throws_ok(
  $$select public.reopen_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-01', pg_temp.noon(2))$$,
  '55000', 'That day is over', 'and a closed one still doesn''t open'
);
update public.business_modules
set settings = settings - 'dayEndsAt'
where business_id = pg_temp.b(1) and module_key = 'register';

------------------------------------------------------------------------------
-- A refund, a day later

select throws_ok(
  $$select public.refund_register_sale(pg_temp.p(4), pg_temp.s(1), 'returned', pg_temp.noon(2))$$,
  '42501', null, 'whoever only sells refunds nothing'
);
select throws_ok(
  $$select public.refund_register_sale(pg_temp.p(2), pg_temp.s(1), 'bored', pg_temp.noon(2))$$,
  '22023', 'A refund says why', 'a refund says why'
);
create temporary table refunded as
select public.refund_register_sale(pg_temp.p(2), pg_temp.s(1), 'returned', pg_temp.noon(2)) as sale;
select is(
  public.refund_register_sale(pg_temp.p(2), pg_temp.s(1), 'mistake', pg_temp.noon(2)),
  (select sale from refunded), 'a second refund gives nothing back'
);
select results_eq(
  $$select day, method, amount_agorot from public.register_payments
    where sale_id = pg_temp.s(1) and day = '2026-06-02'$$,
  $$values (date '2026-06-02', 'cash'::text, -5700)$$,
  'it goes back the way it came, on the day it is given, and what was cancelled isn''t given twice'
);

-- Today's day closes, refuses money, and opens again.
select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(3), 0, pg_temp.typed(2000), pg_temp.noon(2));
select public.close_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-02', 14300, 14300, pg_temp.noon(2));
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(3), pg_temp.pay(5), 2000, 'cash', 2000, 2000, pg_temp.noon(2))$$,
  '55000', 'The day is closed', 'a closed day takes no money'
);
select throws_ok(
  $$select public.refund_register_sale(pg_temp.p(2), pg_temp.s(2), 'returned', pg_temp.noon(2))$$,
  '55000', 'The day is closed', 'and gives none'
);
select lives_ok(
  $$select public.reopen_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-02', pg_temp.noon(2));
    select public.reopen_register_day(pg_temp.p(2), pg_temp.b(1), '2026-06-02', pg_temp.noon(2))$$,
  'it opens again the same day'
);
select lives_ok(
  $$select public.take_register_payment(pg_temp.p(4), pg_temp.s(3), pg_temp.pay(5), 2000, 'cash', 2000, 2000, pg_temp.noon(2))$$,
  'and takes money'
);
select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(4), 0, pg_temp.typed(700), pg_temp.noon(2));
select is(
  public.cancel_register_sale(pg_temp.p(2), pg_temp.s(4), pg_temp.noon(2)) ->> 'status',
  'cancelled', 'a manager cancels a saved sale'
);

------------------------------------------------------------------------------
-- The log

select results_eq(
  $$select action from public.audit_log
    where business_id = pg_temp.b(1) and action like 'register.%' order by action, id$$,
  $$values ('register.day.close'::text), ('register.day.close'), ('register.day.reopen'),
    ('register.payment.cancel'), ('register.refund'), ('register.sale.cancel'),
    ('register.sale.reduce')$$,
  'each refund, cancel, close, reopening and bill made smaller is logged once'
);
select is_empty(
  $$select id from public.audit_log
    where business_id = pg_temp.b(1) and action like 'register.%'
      and (details::text like '%Noa%' or details::text like '%Dan%')$$,
  'and none names a customer'
);

------------------------------------------------------------------------------
-- The reads

create function pg_temp.report(person integer) returns jsonb language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  answer := public.register_report(pg_temp.b(1), '2026-06-01', '2026-06-02');
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return to_jsonb(sqlstate);
end;
$$;
select results_eq(
  $$select d.day, d."byMethod", d.refunded, d.count, d."drawerAgorot", d.gap
    from jsonb_to_recordset(pg_temp.report(2)) as d (
      day date, "byMethod" jsonb, refunded integer, count integer,
      "drawerAgorot" integer, gap integer
    )$$,
  $$values
    (date '2026-06-02', '{"cash": -3700}'::jsonb, 5700, 1, 16300, null::integer),
    (date '2026-06-01', '{"cash": 5700, "card": 1000}', 0, 2, 25700, -100)$$,
  'the report''s days: a refund a day later leaves the closed day as it closed'
);
select is(pg_temp.report(8), pg_temp.report(2), 'the team viewing as the owner reads the same');
select is(pg_temp.report(4), to_jsonb('42501'::text), 'whoever only sells reads no report');
select is(pg_temp.report(3), to_jsonb('P0002'::text), 'a worker without the register none');
select is(pg_temp.report(5), to_jsonb('P0002'::text), 'the accountant none');
select is(pg_temp.report(7), to_jsonb('P0002'::text), 'another business''s owner none');

create function pg_temp.sees(person integer, sale integer) returns text language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  answer := public.register_sale(pg_temp.s(sale));
  perform set_config('role', 'postgres', true);
  return answer ->> 'status';
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end;
$$;
select public.save_register_sale(pg_temp.p(4), pg_temp.b(1), pg_temp.s(5), 0, pg_temp.typed(900));
select is(pg_temp.sees(4, 5), 'open', 'whoever sells reads a sale still open');
select is(pg_temp.sees(4, 1), 'P0002', 'and none of a day gone by');
select is(pg_temp.sees(2, 1), 'paid', 'whoever runs the register reads any');
select is(pg_temp.sees(7, 1), 'P0002', 'and never another business''s');

-- A sale paid on two days: each day's money is its own, the sale the last's.
select public.save_register_sale(pg_temp.p(7), pg_temp.b(2), pg_temp.s(21), 0,
  pg_temp.typed(3000), pg_temp.noon(1));
select public.take_register_payment(pg_temp.p(7), pg_temp.s(21), pg_temp.pay(21), 3000, 'transfer', 1000, 1000, pg_temp.noon(1));
select public.take_register_payment(pg_temp.p(7), pg_temp.s(21), pg_temp.pay(22), 3000, 'app', 2000, 2000, pg_temp.noon(2));
select results_eq(
  $$select d.day, d."byMethod", d.count
    from jsonb_to_recordset(
      private.register_day_sums(pg_temp.b(2), '2026-06-01', '2026-06-02')
    ) as d (day date, "byMethod" jsonb, count integer)$$,
  $$values
    (date '2026-06-02', '{"app": 2000}'::jsonb, 1),
    (date '2026-06-01', '{"meal": 5000, "transfer": 1000}', 1)$$,
  'a sale paid over two days is each day''s money, and one sale'
);
select public.refund_register_sale(pg_temp.p(7), pg_temp.s(21), 'other', pg_temp.noon(2));
select results_eq(
  $$select d.day, d."byMethod", d.refunded, d.count
    from jsonb_to_recordset(
      private.register_day_sums(pg_temp.b(2), '2026-06-01', '2026-06-02')
    ) as d (day date, "byMethod" jsonb, refunded integer, count integer)$$,
  $$values
    (date '2026-06-02', '{"app": 0, "transfer": -1000}'::jsonb, 3000, 0),
    (date '2026-06-01', '{"meal": 5000, "transfer": 1000}', 0, 1)$$,
  'given back the same day it no longer counts, and the day before stays'
);

create function pg_temp.today(person integer) returns jsonb language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  answer := public.register_day(pg_temp.b(1));
  perform set_config('role', 'postgres', true);
  return answer;
end;
$$;
select public.take_register_payment(pg_temp.p(4), pg_temp.s(5), pg_temp.pay(6), 900, 'cash', 900, 900);
select results_eq(
  $$select jsonb_array_length(pg_temp.today(4) -> 'sales'), pg_temp.today(4) -> 'sums',
      (pg_temp.today(2) #>> '{sums,byMethod,cash}')::integer$$,
  $$values (1, 'null'::jsonb, 900)$$,
  'today''s sales are for whoever sells, and its sums for whoever runs it'
);

------------------------------------------------------------------------------
-- The menu the register sells, and what really paid (R2)

-- Half of a bill is taken in cash and its answer lost; the seller, who still
-- sees all of it left, takes the half on a card instead.
select public.save_register_sale(pg_temp.p(2), pg_temp.b(1), pg_temp.s(30), 0, pg_temp.typed(1000));
select public.take_register_payment(pg_temp.p(2), pg_temp.s(30), pg_temp.pay(30), 1000, 'cash', 500, 500, now(), 1000);
select throws_ok(
  $$select public.take_register_payment(pg_temp.p(2), pg_temp.s(30), pg_temp.pay(31), 1000, 'card', 500, 500, now(), 1000)$$,
  '55000', 'A payment was taken meanwhile', 'a part whose answer was lost isn''t taken again another way'
);
select is(
  public.take_register_payment(pg_temp.p(2), pg_temp.s(30), pg_temp.pay(30), 1000, 'cash', 500, 500, now(), 1000) ->> 'leftAgorot',
  '500', 'the same one sent again answers as the first did'
);
select is(
  public.take_register_payment(pg_temp.p(2), pg_temp.s(30), pg_temp.pay(31), 1000, 'card', 500, 500, now(), 500) ->> 'status',
  'paid', 'and the other half is taken by whoever sees what is left'
);

create function pg_temp.menu(person integer, business integer, known bigint default null)
returns jsonb language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  answer := coalesce(public.register_menu(pg_temp.b(business), known), '"same"');
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return to_jsonb(sqlstate);
end;
$$;
select results_eq(
  $$select item ->> 'name', (item ->> 'priceAgorot')::integer, (item ->> 'available')::boolean
    from jsonb_array_elements(pg_temp.menu(4, 1) -> 'items') as item$$,
  $$values ('Coffee', 1200, true), ('Cake', 9900, false), ('Soup', 4000, false)$$,
  'whoever sells reads their own business''s menu, in its order, with taking orders off'
);
select is_empty(
  $$select key from jsonb_array_elements(pg_temp.menu(4, 1) -> 'items') as item
    cross join jsonb_object_keys(item) as key
    where key in ('department', 'route')$$,
  'with no department in it'
);
select is(
  pg_temp.menu(4, 1, (pg_temp.menu(4, 1) ->> 'version')::bigint), '"same"'::jsonb,
  'a menu the screen already has isn''t sent again'
);
select is(pg_temp.menu(3, 1), to_jsonb('P0002'::text), 'a worker without the register reads none');
select is(pg_temp.menu(5, 1), to_jsonb('P0002'::text), 'nor does the accountant');
select is(pg_temp.menu(7, 1), to_jsonb('P0002'::text), 'nor another business''s owner');
select is(pg_temp.menu(9, 3), to_jsonb('P0002'::text), 'nor anyone while the module is off');
select results_eq(
  $$select (p ->> 'reversed')::boolean, (p ->> 'cancelled')::boolean, count(*)::integer
    from jsonb_array_elements(private.register_sale_answer(pg_temp.s(1)) -> 'payments') as p
    group by 1, 2 order by 2$$,
  $$select true, exists (
        select 1 from public.register_payments r where r.reverses = p.id and r.kind = 'cancel'
      ), count(*)::integer
    from public.register_payments p
    where p.sale_id = pg_temp.s(1) and p.reverses is null
    group by 1, 2 order by 2$$,
  'a refunded sale says which of its payments was cancelled before it was whole'
);

------------------------------------------------------------------------------
-- Settings, and the names after 90 days

select throws_ok(
  $$select public.set_module_settings(pg_temp.p(2), pg_temp.b(1), 'register', '{"vatExempt": true}')$$,
  '42501', 'Only an owner or the team changes the VAT', 'a manager doesn''t change the VAT'
);
select throws_ok(
  $$select public.set_module_settings(pg_temp.p(1), pg_temp.b(1), 'register', '{"openingCash": 12.5}')$$,
  '22023', 'Not a setting the register keeps', 'the opening cash is whole shekels'
);
select lives_ok(
  $$select public.set_module_settings(pg_temp.p(2), pg_temp.b(1), 'register', '{"customerName": "ask"}')$$,
  'a manager chooses whether a name is asked'
);
select private.clean_register(pg_temp.noon(1) + interval '91 days');
select results_eq(
  $$select id = pg_temp.s(1), customer, note, total_agorot from public.register_sales
    where id in (pg_temp.s(1), pg_temp.s(5)) order by id$$,
  $$values (true, null::text, null::text, 5700), (false, 'Dan', null, 900)$$,
  'after 90 days a sale keeps its sums and loses its name and note, and a newer one keeps both'
);

-- A past day is for whoever runs the register.
create function pg_temp.past(person integer) returns text language plpgsql as $$
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  perform public.register_day(pg_temp.b(1), '2026-06-01');
  perform set_config('role', 'postgres', true);
  return 'read';
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end;
$$;
select is(pg_temp.past(4), '42501', 'whoever only sells reads no past day');
select is(pg_temp.past(2), 'read', 'whoever runs it does');

------------------------------------------------------------------------------
-- The demo (20261227000400_register_demo.sql)

insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250171' || lpad(n::text, 4, '0')
from unnest(array[91, 92]) as n;
insert into private.demo_businesses (business_id, definition)
select pg_temp.b(n), jsonb_build_object(
  'slug', 'register-demo-' || n, 'name', 'Demo ' || n, 'accent', '#2563eb',
  'address', 'Demo street ' || n, 'shabbat_city', 'telAviv',
  'template', 'restaurant', 'renews', false,
  'people', jsonb_build_array(jsonb_build_object(
    'user_id', pg_temp.p(n), 'role', 'owner', 'name', 'Owner'))
) || case when n = 91 then '{"register": true}'::jsonb else '{}'::jsonb end
from unnest(array[91, 92]) as n;
select public.reset_demo_business(pg_temp.b(91));
select public.reset_demo_business(pg_temp.b(92));
select results_eq(
  $$select bm.business_id, bm.enabled from public.business_modules bm
    where bm.module_key = 'register' and bm.business_id in (pg_temp.b(91), pg_temp.b(92))
    order by bm.business_id$$,
  $$values (pg_temp.b(91), true), (pg_temp.b(92), false)$$,
  'a demo whose definition says "register" opens with it on, and one that doesn''t with it off'
);
-- A visitor sells an item of its menu, is paid and switches it off; the reset
-- starts over, with nothing left pointing at what went.
select public.save_register_sale(
  pg_temp.p(91), pg_temp.b(91), pg_temp.s(91), 0,
  jsonb_build_object('kind', 'here', 'customer', 'Dan', 'lines', jsonb_build_array(
    jsonb_build_object('item', i.id, 'quantity', 1, 'unitAgorot', i.price_agorot, 'choices', '[]'::jsonb)
  )), pg_temp.noon(1))
from public.menu_items i
where i.business_id = pg_temp.b(91) and i.name = 'לימונדה';
select public.take_register_payment(
  pg_temp.p(91), s.id, pg_temp.pay(91), s.total_agorot, 'cash', s.total_agorot,
  s.total_agorot, pg_temp.noon(1))
from public.register_sales s where s.id = pg_temp.s(91);
select is(
  (select s.status from public.register_sales s where s.id = pg_temp.s(91)),
  'paid', 'a visitor of the demo sells and is paid'
);
update public.business_modules set enabled = false
where business_id = pg_temp.b(91) and module_key = 'register';
select public.reset_demo_business(pg_temp.b(91));
set constraints all immediate;
select is(
  (select bm.enabled::text from public.business_modules bm
   where bm.business_id = pg_temp.b(91) and bm.module_key = 'register')
  || (select count(*)::text from public.register_sales s where s.business_id = pg_temp.b(91))
  || (select count(*)::text from public.register_days d where d.business_id = pg_temp.b(91)),
  'true00', 'and a reset puts it back on with none of its sales or days'
);

------------------------------------------------------------------------------
-- The day's two ends (20261227000500_register_day_ends.sql), in a demo of its
-- own: 91 its owner, 93 a worker given register.view. It ran since 1 June,
-- noon, and nobody closed that day.

insert into auth.users (id, aud, role, phone)
values (pg_temp.p(93), 'authenticated', 'authenticated', '972501710093');
insert into public.memberships (business_id, user_id, role, perms)
values (pg_temp.b(91), pg_temp.p(93), 'worker', '{register.view}');
create function pg_temp.opening(person integer, d integer, agorot integer, seen integer, day_of integer default null)
returns text language plpgsql as $$
declare
  hinted text;
begin
  perform public.set_register_opening(
    pg_temp.p(person), pg_temp.b(91), ('2026-06-0' || coalesce(day_of, d))::date, agorot, seen, pg_temp.noon(d)
  );
  return 'said';
exception when others then
  get stacked diagnostics hinted = pg_exception_hint;
  return btrim(sqlstate || ' ' || hinted);
end;
$$;
select is(pg_temp.opening(93, 1, 15000, null), 'said', 'whoever sells says what the drawer opened with');
select is(pg_temp.opening(93, 1, 15000, null), 'said', 'sent again, it answers as the first did');
select is(pg_temp.opening(93, 1, 9000, 15000), '42501', 'but doesn''t change it after');
select is(pg_temp.opening(91, 1, 9000, null), '55000 changed', 'a sheet left open writes over no one''s count');
select is(pg_temp.opening(91, 1, 20000, 15000), 'said', 'whoever runs the register changes it');
select is(pg_temp.opening(91, 1, 500001, 20000), '22023 amount', 'up to 5,000 shekels');
select is(pg_temp.opening(91, 2, 100, null, 1), '55000 day', 'a day that is over stays as it opened');
select is(pg_temp.opening(4, 1, 100, 20000), 'P0002', 'and nobody outside the business says it');
select results_eq(
  $$select l.actor_id, l.details ->> 'openingAgorot', l.details ->> 'previousAgorot' from public.audit_log l
    where l.business_id = pg_temp.b(91) and l.action = 'register.day.opening'
    order by l.details ->> 'openingAgorot'$$,
  $$values (pg_temp.p(93), '15000', '0'), (pg_temp.p(91), '20000', '15000')$$,
  'each change is in the log once, with what it was'
);
select public.save_register_sale(
  pg_temp.p(91), pg_temp.b(91), pg_temp.s(92), 0, pg_temp.typed(1000), pg_temp.noon(1));
select public.take_register_payment(
  pg_temp.p(91), pg_temp.s(92), pg_temp.pay(92), 1000, 'cash', 1000, 1000, pg_temp.noon(1));
create function pg_temp.left_open(person integer) returns jsonb language plpgsql as $$
declare
  answer jsonb;
begin
  perform pg_temp.sign_in(pg_temp.p(person));
  answer := public.register_day(pg_temp.b(91));
  perform set_config('role', 'postgres', true);
  return answer;
end;
$$;
select results_eq(
  $$select pg_temp.left_open(91) #>> '{leftOpen,day}', pg_temp.left_open(91) #>> '{leftOpen,drawerAgorot}',
      pg_temp.left_open(91) ->> 'openingSet', pg_temp.left_open(93) ->> 'leftOpen'$$,
  $$values ('2026-06-01', '21000', 'false', null::text)$$,
  'a day nobody closed is shown to whoever runs the register, and today still asks for its cash'
);
select public.close_register_day(pg_temp.p(91), pg_temp.b(91), '2026-06-01', 21000, 21000, now());
select is(pg_temp.left_open(91) ->> 'leftOpen', null, 'once closed it is gone');
select is(pg_temp.opening(91, 1, 1, 20000), '55000 day_closed', 'and its opening stays');

-- Today: a payment came in before anyone counted, so a seller could hide what
-- they took by counting now.
select is(pg_temp.left_open(93) ->> 'asksOpening', 'true', 'before a payment whoever sells is asked');
select public.save_register_sale(pg_temp.p(93), pg_temp.b(91), pg_temp.s(93), 0, pg_temp.typed(1000));
select public.take_register_payment(pg_temp.p(93), pg_temp.s(93), pg_temp.pay(93), 1000, 'cash', 1000, 1000);
select results_eq(
  $$select pg_temp.left_open(93) ->> 'asksOpening', pg_temp.left_open(91) ->> 'asksOpening',
      pg_temp.left_open(91) ->> 'openingAgorot'$$,
  $$values ('false', 'true', '0')$$,
  'after one only whoever runs the register is, and the setting stands until then'
);
select throws_ok(
  $$select public.set_register_opening(pg_temp.p(93), pg_temp.b(91),
    (pg_temp.left_open(91) ->> 'today')::date, 100, null)$$,
  '42501', null, 'and a seller''s count is refused'
);
select public.set_register_opening(pg_temp.p(91), pg_temp.b(91),
  (pg_temp.left_open(91) ->> 'today')::date, 700, null);
select results_eq(
  $$select pg_temp.left_open(91) ->> 'openingSet', pg_temp.left_open(91) ->> 'openingAgorot',
      pg_temp.left_open(91) ->> 'asksOpening'$$,
  $$values ('true', '700', 'false')$$,
  'once counted, nobody is asked again'
);

select * from finish();
rollback;
