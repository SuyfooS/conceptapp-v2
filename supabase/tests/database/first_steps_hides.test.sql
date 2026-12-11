-- The owner's first steps hidden or brought back for the person, not the
-- device (known issue 22): an active owner hides them in their own business
-- and brings them back, as themselves, and reads only their own choice, null
-- until they make one; a co-owner, a manager, a worker, an inactive owner,
-- someone outside, the team while viewing as someone, nobody signed in, the
-- server's secret key and a demo business are refused. Fixed ids and numbers
-- of its own (5e5e…, 97250000880x), so nothing here meets the seeded people
-- or another test's.
begin;
select plan(27);

-- o owns R, o2 owns R too, m manages R, w works in R, x owns S, c is on the
-- ConceptApp team, owns T and views R, d owns the demo business, i is an
-- owner of R no longer active.
insert into auth.users (id, aud, role, phone)
values
  ('5e5e0000-0000-4000-a000-000000000001', 'authenticated', 'authenticated', '972500008801'),
  ('5e5e0000-0000-4000-a000-000000000002', 'authenticated', 'authenticated', '972500008802'),
  ('5e5e0000-0000-4000-a000-000000000003', 'authenticated', 'authenticated', '972500008803'),
  ('5e5e0000-0000-4000-a000-000000000004', 'authenticated', 'authenticated', '972500008804'),
  ('5e5e0000-0000-4000-a000-000000000005', 'authenticated', 'authenticated', '972500008805'),
  ('5e5e0000-0000-4000-a000-000000000006', 'authenticated', 'authenticated', '972500008806'),
  ('5e5e0000-0000-4000-a000-000000000007', 'authenticated', 'authenticated', '972500008807'),
  ('5e5e0000-0000-4000-a000-000000000008', 'authenticated', 'authenticated', '972500008808');

insert into public.businesses (id, slug, name)
values
  ('5e5e0000-0000-4000-b000-000000000001', 'steps-r', 'Steps R'),
  ('5e5e0000-0000-4000-b000-000000000002', 'steps-s', 'Steps S'),
  ('5e5e0000-0000-4000-b000-000000000003', 'steps-demo', 'Steps demo'),
  ('5e5e0000-0000-4000-b000-000000000004', 'steps-t', 'Steps T');

insert into private.demo_businesses (business_id, definition)
values ('5e5e0000-0000-4000-b000-000000000003', '{}');

insert into public.memberships (business_id, user_id, role, active)
values
  ('5e5e0000-0000-4000-b000-000000000001', '5e5e0000-0000-4000-a000-000000000001', 'owner', true),
  ('5e5e0000-0000-4000-b000-000000000001', '5e5e0000-0000-4000-a000-000000000002', 'owner', true),
  ('5e5e0000-0000-4000-b000-000000000001', '5e5e0000-0000-4000-a000-000000000003', 'manager', true),
  ('5e5e0000-0000-4000-b000-000000000001', '5e5e0000-0000-4000-a000-000000000004', 'worker', true),
  ('5e5e0000-0000-4000-b000-000000000002', '5e5e0000-0000-4000-a000-000000000005', 'owner', true),
  ('5e5e0000-0000-4000-b000-000000000004', '5e5e0000-0000-4000-a000-000000000006', 'owner', true),
  ('5e5e0000-0000-4000-b000-000000000003', '5e5e0000-0000-4000-a000-000000000007', 'owner', true),
  ('5e5e0000-0000-4000-b000-000000000001', '5e5e0000-0000-4000-a000-000000000008', 'owner', false);

insert into public.platform_staff (user_id, role)
values ('5e5e0000-0000-4000-a000-000000000006', 'platform_admin');
insert into public.view_sessions (staff_id, business_id, role)
values ('5e5e0000-0000-4000-a000-000000000006', '5e5e0000-0000-4000-b000-000000000001', 'owner');

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

create function pg_temp.sign_out() returns void language sql as $$
  select set_config('request.jwt.claims', '', true);
  select set_config('role', 'postgres', true);
$$;

-- Nobody signed in.
set local role anon;
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'nobody signed in can''t hide them'
);
select throws_ok(
  $$select public.show_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'nor bring them back'
);
select throws_ok(
  $$select public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'nor read a choice'
);
reset role;

-- The owner, as themselves.
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000001');
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001'), null,
  'no choice at first: the device decides'
);
select lives_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  'an owner hides the first steps'
);
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001'), true,
  'and reads them as hidden'
);
select lives_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  'hiding again is fine'
);
select is(
  (select count(*)::int from public.first_steps_hides), 1,
  'one row, the owner''s own'
);
select lives_ok(
  $$select public.show_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  'the owner brings them back'
);
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001'), false,
  'and reads them as shown, over any device''s cookie'
);
select lives_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  'and hides them again'
);
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001'), true,
  'hidden once more'
);
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000002')$$,
  '42501', null, 'not in another business'
);
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000002'), null,
  'and reads no choice there'
);
select throws_ok(
  $$insert into public.first_steps_hides (business_id, user_id)
    values ('5e5e0000-0000-4000-b000-000000000002', '5e5e0000-0000-4000-a000-000000000001')$$,
  '42501', null, 'the table takes no write from the browser'
);

-- The other owner of the same business: their own choice, not the first's.
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000002');
select is(
  public.first_steps_hidden('5e5e0000-0000-4000-b000-000000000001'), null,
  'a co-owner has no choice of their own yet'
);
select is(
  (select count(*)::int from public.first_steps_hides), 0,
  'and reads no one else''s row'
);
select lives_ok(
  $$select public.show_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  'bringing them back writes only one''s own row'
);

-- A manager, a worker and an owner no longer active.
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000003');
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'a manager can''t'
);
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000004');
select throws_ok(
  $$select public.show_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'a worker can''t'
);
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000008');
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'an owner no longer active can''t'
);

-- An owner in a demo business.
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000007');
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000003')$$,
  '42501', null, 'a demo business has none to hide'
);

-- The team, viewing R as its owner, owns T: nothing changes anywhere while
-- the view is open, not even in T.
select pg_temp.sign_in('5e5e0000-0000-4000-a000-000000000006');
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000004')$$,
  '42501', null, 'nothing changes while viewing as someone'
);

-- The server's secret key.
select pg_temp.sign_out();
set local role service_role;
select throws_ok(
  $$select public.hide_first_steps('5e5e0000-0000-4000-b000-000000000001')$$,
  '42501', null, 'the secret key can''t call it'
);
select throws_ok(
  $$select count(*) from public.first_steps_hides$$,
  '42501', null, 'nor read the table'
);
reset role;

select is(
  (select count(*)::int from public.first_steps_hides
   where user_id = '5e5e0000-0000-4000-a000-000000000001' and shown_at is null),
  1, 'the first owner''s hide stayed through the co-owner''s choice'
);

-- A business's rows go with it (one of its own, with nothing else in it).
insert into public.businesses (id, slug, name)
values ('5e5e0000-0000-4000-b000-000000000005', 'steps-gone', 'Steps gone');
insert into public.first_steps_hides (business_id, user_id)
values ('5e5e0000-0000-4000-b000-000000000005', '5e5e0000-0000-4000-a000-000000000001');
delete from public.businesses where id = '5e5e0000-0000-4000-b000-000000000005';
select is(
  (select count(*)::int from public.first_steps_hides
   where business_id = '5e5e0000-0000-4000-b000-000000000005'),
  0, 'deleting a business takes its rows'
);

select * from finish();
rollback;
