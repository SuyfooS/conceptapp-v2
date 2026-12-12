-- Analytics A4a (20261208000800_insights_orders.sql): order taking's read.
-- What it answers for a fixed week of business A: per business day, per
-- weekday and local hour, and per dish, the rounds and the quantity that
-- stayed; a line taken back or cancelled left out, a line on the house
-- kept, a round with nothing that stayed not counted, a cancelled order left
-- out whole; a round sent after midnight counted on the business day before,
-- at its own hour, and a round sent into an order left open since the day
-- before counted on the day it was sent; a round to two departments counted
-- once; an hour from half past when the day ends at 04:30; the dish named as
-- the menu names it now; nothing of
-- B, nothing outside the window, and nobody who sent anything. And to whom:
-- the owner, a manager by default, a worker given the key and
-- order_taking.edit, the ConceptApp team viewing as a manager; never a
-- worker who took the orders, a worker given either key alone, a manager or
-- a view as one once the owner takes order_taking.edit from managers, the
-- accountant, another business's owner, a view as a worker, or anyone with
-- order taking off. Fixed ids (ab4…) and numbers of its own (97250116xxxx),
-- so nothing here meets the seed or another test.
begin;
select plan(28);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
-- Departments, categories, items and places.
create function pg_temp.d(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.c(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-c100-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.i(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-c200-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.pl(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-c300-' || lpad(n::text, 12, '0'))::uuid
$$;
-- Orders, rounds and tickets.
create function pg_temp.o(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.r(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-d100-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.t(n integer) returns uuid language sql as $$
  select ('ab400000-0000-4000-d200-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In A: 1 its owner, 2 a manager, 3 a worker who took the orders, 4 a worker
-- given insights.view alone, 5 its accountant, 6 a worker given
-- insights.view and order_taking.edit, 8 a worker given order_taking.edit
-- alone. 7 owns B. 9 is on the ConceptApp team, viewing A as a manager; 10
-- too, viewing A as a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250116' || lpad(n::text, 4, '0')
from generate_series(1, 10) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'ord-a', 'Orders A'),
  (pg_temp.b(2), 'ord-b', 'Orders B');

insert into public.business_modules (business_id, module_key, enabled, settings)
select b, m::public.module_key, true, '{}'
from unnest(array[pg_temp.b(1), pg_temp.b(2)]) as b
cross join unnest(array['insights', 'order_taking']) as m;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', '{}', true),
  (pg_temp.b(1), pg_temp.p(2), 'manager', '{}', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', '{}', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', '{insights.view}', true),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', '{}', true),
  (pg_temp.b(1), pg_temp.p(6), 'worker', '{insights.view,order_taking.edit}', true),
  (pg_temp.b(1), pg_temp.p(8), 'worker', '{order_taking.edit}', true),
  (pg_temp.b(2), pg_temp.p(7), 'owner', '{}', true);

insert into public.platform_staff (user_id, role)
values (pg_temp.p(9), 'onboarder'), (pg_temp.p(10), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(9), pg_temp.b(1), 'manager'), (pg_temp.p(10), pg_temp.b(1), 'worker');

-- A's kitchen and bar, B's kitchen; items 1 Hummus, 2 Falafel, 3 Beer in A,
-- 4 Hummus in B; places 1 to 6 in A, 11 in B.
insert into public.departments (id, business_id, key, name)
values
  (pg_temp.d(1), pg_temp.b(1), 'kitchen', 'Kitchen'),
  (pg_temp.d(2), pg_temp.b(1), 'bar', 'Bar'),
  (pg_temp.d(3), pg_temp.b(2), 'kitchen', 'Kitchen');
insert into public.menu_categories (id, business_id, name, department_id)
values
  (pg_temp.c(1), pg_temp.b(1), 'Mains', pg_temp.d(1)),
  (pg_temp.c(2), pg_temp.b(1), 'Drinks', pg_temp.d(2)),
  (pg_temp.c(3), pg_temp.b(2), 'Mains', pg_temp.d(3));
insert into public.menu_items (id, business_id, category_id, name, price_agorot)
values
  (pg_temp.i(1), pg_temp.b(1), pg_temp.c(1), 'Hummus', 3200),
  (pg_temp.i(2), pg_temp.b(1), pg_temp.c(1), 'Falafel', 2800),
  (pg_temp.i(3), pg_temp.b(1), pg_temp.c(2), 'Beer', 2600),
  (pg_temp.i(4), pg_temp.b(2), pg_temp.c(3), 'Hummus', 3000);
insert into public.order_places (id, business_id, name)
select pg_temp.pl(n), pg_temp.b(1), n::text from generate_series(1, 6) as n;
insert into public.order_places (id, business_id, name)
values (pg_temp.pl(11), pg_temp.b(2), '11');

-- Orders, each with its business day (Jerusalem is two hours ahead in
-- February; the day ends at 05:00):
--   1  A, Sunday 7, closed: rounds 1 at 12:10 and 2 at 12:40
--   2  A, Sunday 7, closed: round 3 at 01:30 on Monday 8, still Sunday's
--   3  A, Monday 8, cancelled: round 4 at 20:00
--   4  A, Tuesday 9, open: round 5 at 12:15, its one line cancelled
--   5  A, Sunday 14, closed: round 6 at 12:00, the week after
--   6  A, Saturday 6, closed: round 7 at 02:00 on Sunday 7, still Saturday's
--   7  B, Sunday 7, closed: round 8 at 12:00
--   8  A, Saturday 6, left open: round 9 at 12:30 on Sunday 7, Sunday's
insert into public.orders (
  id, business_id, place_id, day, status, opened_by, opened_at, closed_at,
  cancelled_at, cancel_reason
)
values
  (pg_temp.o(1), pg_temp.b(1), pg_temp.pl(1), '2027-02-07', 'closed', pg_temp.p(3),
    '2027-02-07 10:10+00', '2027-02-07 12:00+00', null, null),
  (pg_temp.o(2), pg_temp.b(1), pg_temp.pl(2), '2027-02-07', 'closed', pg_temp.p(3),
    '2027-02-07 23:30+00', '2027-02-08 00:30+00', null, null),
  (pg_temp.o(3), pg_temp.b(1), pg_temp.pl(3), '2027-02-08', 'cancelled', pg_temp.p(3),
    '2027-02-08 18:00+00', null, '2027-02-08 18:30+00', 'guest'),
  (pg_temp.o(4), pg_temp.b(1), pg_temp.pl(4), '2027-02-09', 'open', pg_temp.p(3),
    '2027-02-09 10:15+00', null, null, null),
  (pg_temp.o(5), pg_temp.b(1), pg_temp.pl(5), '2027-02-14', 'closed', pg_temp.p(3),
    '2027-02-14 10:00+00', '2027-02-14 11:00+00', null, null),
  (pg_temp.o(6), pg_temp.b(1), pg_temp.pl(6), '2027-02-06', 'closed', pg_temp.p(3),
    '2027-02-07 00:00+00', '2027-02-07 01:00+00', null, null),
  (pg_temp.o(7), pg_temp.b(2), pg_temp.pl(11), '2027-02-07', 'closed', pg_temp.p(7),
    '2027-02-07 10:00+00', '2027-02-07 11:00+00', null, null),
  (pg_temp.o(8), pg_temp.b(1), pg_temp.pl(5), '2027-02-06', 'open', pg_temp.p(3),
    '2027-02-06 18:00+00', null, null, null);

insert into public.order_rounds (id, business_id, order_id, body_hash, sent_by, sent_at)
values
  (pg_temp.r(1), pg_temp.b(1), pg_temp.o(1), repeat('0', 64), pg_temp.p(3), '2027-02-07 10:10+00'),
  (pg_temp.r(2), pg_temp.b(1), pg_temp.o(1), repeat('0', 64), pg_temp.p(3), '2027-02-07 10:40+00'),
  (pg_temp.r(3), pg_temp.b(1), pg_temp.o(2), repeat('0', 64), pg_temp.p(3), '2027-02-07 23:30+00'),
  (pg_temp.r(4), pg_temp.b(1), pg_temp.o(3), repeat('0', 64), pg_temp.p(3), '2027-02-08 18:00+00'),
  (pg_temp.r(5), pg_temp.b(1), pg_temp.o(4), repeat('0', 64), pg_temp.p(3), '2027-02-09 10:15+00'),
  (pg_temp.r(6), pg_temp.b(1), pg_temp.o(5), repeat('0', 64), pg_temp.p(3), '2027-02-14 10:00+00'),
  (pg_temp.r(7), pg_temp.b(1), pg_temp.o(6), repeat('0', 64), pg_temp.p(3), '2027-02-07 00:00+00'),
  (pg_temp.r(8), pg_temp.b(2), pg_temp.o(7), repeat('0', 64), pg_temp.p(7), '2027-02-07 10:00+00'),
  (pg_temp.r(9), pg_temp.b(1), pg_temp.o(8), repeat('0', 64), pg_temp.p(3), '2027-02-07 10:30+00');

-- Tickets: round 2 goes to the kitchen and the bar, every other round to
-- one department.
insert into public.order_tickets (id, business_id, order_id, round_id, department_id, status)
values
  (pg_temp.t(1), pg_temp.b(1), pg_temp.o(1), pg_temp.r(1), pg_temp.d(1), 'new'),
  (pg_temp.t(2), pg_temp.b(1), pg_temp.o(1), pg_temp.r(2), pg_temp.d(1), 'new'),
  (pg_temp.t(3), pg_temp.b(1), pg_temp.o(1), pg_temp.r(2), pg_temp.d(2), 'new'),
  (pg_temp.t(4), pg_temp.b(1), pg_temp.o(2), pg_temp.r(3), pg_temp.d(2), 'new'),
  (pg_temp.t(5), pg_temp.b(1), pg_temp.o(3), pg_temp.r(4), pg_temp.d(1), 'new'),
  (pg_temp.t(6), pg_temp.b(1), pg_temp.o(4), pg_temp.r(5), pg_temp.d(1), 'new'),
  (pg_temp.t(7), pg_temp.b(1), pg_temp.o(5), pg_temp.r(6), pg_temp.d(1), 'new'),
  (pg_temp.t(8), pg_temp.b(1), pg_temp.o(6), pg_temp.r(7), pg_temp.d(1), 'new'),
  (pg_temp.t(9), pg_temp.b(2), pg_temp.o(7), pg_temp.r(8), pg_temp.d(3), 'new'),
  (pg_temp.t(10), pg_temp.b(1), pg_temp.o(8), pg_temp.r(9), pg_temp.d(1), 'new');

-- Lines:
--   round 1  Hummus x2 (sent as "Old hummus", since renamed), Falafel x1 on the house
--   round 2  Hummus x1; Beer x3 taken back, Beer x1 (kept lines in both)
--   round 3  Beer x4
--   round 4  Hummus x5 (its order cancelled)
--   round 5  Falafel x2 cancelled
--   round 6  Hummus x1
--   round 7  Hummus x6
--   round 8  B's Hummus x9
--   round 9  Falafel x1
insert into public.order_lines (
  business_id, ticket_id, item_id, name, unit_agorot, quantity, position,
  taken_back_at, cancelled_at, cancel_reason, comped_at, comp_reason
)
values
  (pg_temp.b(1), pg_temp.t(1), pg_temp.i(1), 'Old hummus', 3200, 2, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(1), pg_temp.i(2), 'Falafel', 2800, 1, 1, null, null, null,
    '2027-02-07 11:00+00', 'make_good'),
  (pg_temp.b(1), pg_temp.t(2), pg_temp.i(1), 'Hummus', 3200, 1, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(3), pg_temp.i(3), 'Beer', 2600, 3, 0, '2027-02-07 10:41+00', null, null, null, null),
  (pg_temp.b(1), pg_temp.t(3), pg_temp.i(3), 'Beer', 2600, 1, 1, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(4), pg_temp.i(3), 'Beer', 2600, 4, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(5), pg_temp.i(1), 'Hummus', 3200, 5, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(6), pg_temp.i(2), 'Falafel', 2800, 2, 0, null, '2027-02-09 10:20+00', 'guest', null, null),
  (pg_temp.b(1), pg_temp.t(7), pg_temp.i(1), 'Hummus', 3200, 1, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(8), pg_temp.i(1), 'Hummus', 3200, 6, 0, null, null, null, null, null),
  (pg_temp.b(2), pg_temp.t(9), pg_temp.i(4), 'Hummus', 3000, 9, 0, null, null, null, null, null),
  (pg_temp.b(1), pg_temp.t(10), pg_temp.i(2), 'Falafel', 2800, 1, 0, null, null, null, null, null);

------------------------------------------------------------------------------
-- What the owner reads

select pg_temp.sign_in(pg_temp.p(1));

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'days',
  '[{"day": "2027-02-07", "rounds": 4, "quantity": 10}]'::jsonb,
  'per business day: Sunday''s four rounds, the one after midnight and the one sent into Saturday''s open order included; Monday''s cancelled order, Tuesday''s round with nothing left, Saturday''s round sent before 05:00 on Sunday, the week after and B left out'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'busy',
  '[{"weekday": 0, "hour": 1, "rounds": 1, "quantity": 4},
    {"weekday": 0, "hour": 12, "rounds": 3, "quantity": 6}]'::jsonb,
  'per weekday of the business day and local hour: the round after midnight at hour 1 of Sunday, a round with kept lines in two departments counted once, the line taken back left out'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'dishes',
  jsonb_build_array(
    jsonb_build_object('item', pg_temp.i(3), 'name', 'Beer', 'lines', 2, 'quantity', 5),
    jsonb_build_object('item', pg_temp.i(1), 'name', 'Hummus', 'lines', 2, 'quantity', 3),
    jsonb_build_object('item', pg_temp.i(2), 'name', 'Falafel', 'lines', 2, 'quantity', 2)
  ),
  'per dish, the most first, by its name now: the line on the house kept, those taken back or cancelled left out'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') ->> 'dayEnds',
  '05:00',
  'and when the business day ends, so a grid of hours starts there'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-06', '2027-02-14') -> 'busy',
  '[{"weekday": 0, "hour": 1, "rounds": 1, "quantity": 4},
    {"weekday": 0, "hour": 12, "rounds": 4, "quantity": 7},
    {"weekday": 6, "hour": 2, "rounds": 1, "quantity": 6}]'::jsonb,
  'a window of two Sundays adds them up by hour; Saturday''s round sent at 02:00 on Sunday is Saturday''s, the one sent at 12:30 into Saturday''s open order Sunday''s'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-06', '2027-02-06') -> 'days',
  '[{"day": "2027-02-06", "rounds": 1, "quantity": 6}]'::jsonb,
  'Saturday alone has the round sent before its day ended, not the one sent the next noon into its open order'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-06', '2027-02-14') -> 'dishes',
  jsonb_build_array(
    jsonb_build_object('item', pg_temp.i(1), 'name', 'Hummus', 'lines', 4, 'quantity', 10),
    jsonb_build_object('item', pg_temp.i(3), 'name', 'Beer', 'lines', 2, 'quantity', 5),
    jsonb_build_object('item', pg_temp.i(2), 'name', 'Falafel', 'lines', 2, 'quantity', 2)
  ),
  'and the dishes of the whole window'
);

select is(
  public.insights_orders(pg_temp.b(1), '2027-02-10', '2027-02-12'),
  '{"dayEnds": "05:00", "days": [], "busy": [], "dishes": []}'::jsonb,
  'days with nothing sent give empty lists'
);

select ok(
  position(pg_temp.p(3)::text in public.insights_orders(pg_temp.b(1), '2027-02-06', '2027-02-14')::text) = 0,
  'nothing says who sent a round'
);

select lives_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-01-01', '2027-04-03')$$,
  '93 days is the longest window'
);

select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-01-01', '2027-04-04')$$,
  '22023', null, 'and 94 days is refused'
);

select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-13', '2027-02-07')$$,
  '22023', null, 'so is a window that runs backwards'
);

select throws_ok(
  $$select public.insights_orders(pg_temp.b(2), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'the owner of A reads nothing of B'
);

reset role;

------------------------------------------------------------------------------
-- Who else reads

select pg_temp.sign_in(pg_temp.p(7));
select is(
  public.insights_orders(pg_temp.b(2), '2027-02-07', '2027-02-13') -> 'dishes',
  jsonb_build_array(
    jsonb_build_object('item', pg_temp.i(4), 'name', 'Hummus', 'lines', 1, 'quantity', 9)
  ),
  'B''s owner reads B''s own, and none of A''s'
);
reset role;

select pg_temp.sign_in(pg_temp.p(2));
select is(
  jsonb_array_length(public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'dishes'),
  3,
  'a manager reads it by default'
);
reset role;

select pg_temp.sign_in(pg_temp.p(6));
select is(
  jsonb_array_length(public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'busy'),
  2,
  'so does a worker given the key and the one that runs orders'
);
reset role;

select pg_temp.sign_in(pg_temp.p(8));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'but not a worker who runs orders, without analytics'
);
reset role;

select pg_temp.sign_in(pg_temp.p(4));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor a worker given analytics alone'
);
reset role;

select pg_temp.sign_in(pg_temp.p(3));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor the worker who took these orders'
);
reset role;

select pg_temp.sign_in(pg_temp.p(5));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor the accountant'
);
reset role;

select pg_temp.sign_in(pg_temp.p(9));
select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'days',
  '[{"day": "2027-02-07", "rounds": 4, "quantity": 10}]'::jsonb,
  'the team reads it viewing as a manager'
);
reset role;

select pg_temp.sign_in(pg_temp.p(10));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'but not viewing as a worker'
);
reset role;

-- The owner takes running orders from managers, as the roles screen does;
-- analytics stays theirs. And sets the business day to end at 04:30.
insert into public.role_permissions (business_id, role, perm, allowed)
values (pg_temp.b(1), 'manager', 'order_taking.edit', false);
update public.business_modules set settings = '{"dayEndsAt": "04:30"}'
where business_id = pg_temp.b(1) and module_key = 'order_taking';

select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'once managers no longer run orders, a manager reads none of it'
);
reset role;
select pg_temp.sign_in(pg_temp.p(9));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'nor does the team, viewing as one'
);
reset role;

select pg_temp.sign_in(pg_temp.p(1));
select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') ->> 'dayEnds',
  '04:30',
  'the day''s end follows order taking''s setting'
);
select is(
  public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13') -> 'busy',
  '[{"weekday": 0, "hour": 1, "rounds": 1, "quantity": 4},
    {"weekday": 0, "hour": 11, "rounds": 1, "quantity": 3},
    {"weekday": 0, "hour": 12, "rounds": 2, "quantity": 3}]'::jsonb,
  'and each hour runs from half past: 12:10 in the hour from 11:30, 12:30 and 12:40 in the one from 12:30, 01:30 in the one from 01:30'
);
reset role;

update public.business_modules set enabled = false
where business_id = pg_temp.b(1) and module_key = 'order_taking';
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  $$select public.insights_orders(pg_temp.b(1), '2027-02-07', '2027-02-13')$$,
  '42501', null, 'order taking off: not even the owner reads it'
);
reset role;

------------------------------------------------------------------------------
-- How it runs

select ok(
  (
    select p.prosecdef
      and p.provolatile = 's'
      and exists (
        select 1 from unnest(p.proconfig) as c (setting)
        where c.setting in ('search_path=""', 'search_path=')
      )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'insights_orders'
  )
  and has_function_privilege('authenticated', 'public.insights_orders(uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'public.insights_orders(uuid, date, date)', 'execute')
  and not has_function_privilege('service_role', 'public.insights_orders(uuid, date, date)', 'execute'),
  'it runs as its owner, stable, with an empty search path; signed-in callers may call it, anon and the server''s own role may not'
);

select * from finish();
rollback;
