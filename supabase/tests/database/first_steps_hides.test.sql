-- The owner's first steps hidden for the person, not the device (known issue
-- 22): an active owner hides them in their own business, as themselves, and
-- reads only their own; a worker, a manager, someone outside, the team
-- viewing as the owner, nobody signed in, the server's secret key and a demo
-- business are refused. Fixed ids of its own, so nothing here meets the
-- seeded people.
begin;
select plan(22);

-- o owns R, o2 owns R too, m manages R, w works in R, x owns S, c is on the
-- ConceptApp team and views R as its owner, d owns the demo business.
insert into auth.users (id, aud, role, phone)
values
  ('8d000000-0000-4000-a000-000000000001', 'authenticated', 'authenticated', '972500004701'),
  ('8d000000-0000-4000-a000-000000000002', 'authenticated', 'authenticated', '972500004702'),
  ('8d000000-0000-4000-a000-000000000003', 'authenticated', 'authenticated', '972500004703'),
  ('8d000000-0000-4000-a000-000000000004', 'authenticated', 'authenticated', '972500004704'),
  ('8d000000-0000-4000-a000-000000000005', 'authenticated', 'authenticated', '972500004705'),
  ('8d000000-0000-4000-a000-000000000006', 'authenticated', 'authenticated', '972500004706'),
  ('8d000000-0000-4000-a000-000000000007', 'authenticated', 'authenticated', '972500004707');

insert into public.businesses (id, slug, name)
values
  ('8d000000-0000-4000-b000-000000000001', 'steps-r', 'Steps R'),
  ('8d000000-0000-4000-b000-000000000002', 'steps-s', 'Steps S'),
  ('8d000000-0000-4000-b000-000000000003', 'steps-demo', 'Steps demo');

insert into private.demo_businesses (business_id, definition)
values ('8d000000-0000-4000-b000-000000000003', '{}');

insert into public.memberships (business_id, user_id, role, active)
values
  ('8d000000-0000-4000-b000-000000000001', '8d000000-0000-4000-a000-000000000001', 'owner', true),
  ('8d000000-0000-4000-b000-000000000001', '8d000000-0000-4000-a000-000000000002', 'owner', true),
  ('8d000000-0000-4000-b000-000000000001', '8d000000-0000-4000-a000-000000000003', 'manager', true),
  ('8d000000-0000-4000-b000-000000000001', '8d000000-0000-4000-a000-000000000004', 'worker', true),
  ('8d000000-0000-4000-b000-000000000002', '8d000000-0000-4000-a000-000000000005', 'owner', true),
  ('8d000000-0000-4000-b000-000000000003', '8d000000-0000-4000-a000-000000000007', 'owner', true);

insert into public.platform_staff (user_id, role)
values ('8d000000-0000-4000-a000-000000000006', 'platform_admin');
insert into public.view_sessions (staff_id, business_id, role)
values ('8d000000-0000-4000-a000-000000000006', '8d000000-0000-4000-b000-000000000001', 'owner');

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
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'nobody signed in can''t call it'
);
reset role;

-- The owner, as themselves.
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000001');
select is(
  public.first_steps_hidden('8d000000-0000-4000-b000-000000000001'), false,
  'nothing is hidden at first'
);
select lives_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  'an owner hides the first steps'
);
select is(
  public.first_steps_hidden('8d000000-0000-4000-b000-000000000001'), true,
  'and reads them as hidden'
);
select lives_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  'hiding again is fine'
);
select is(
  (select count(*)::int from public.first_steps_hides), 1,
  'one row, the owner''s own'
);
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000002')$$,
  '42501', null, 'not in another business'
);
select throws_ok(
  $$insert into public.first_steps_hides (business_id, user_id)
    values ('8d000000-0000-4000-b000-000000000001', '8d000000-0000-4000-a000-000000000001')$$,
  '42501', null, 'the table takes no write from the browser'
);

-- Brought back, then hidden again.
select lives_ok(
  $$select public.show_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  'the owner brings them back'
);
select is(
  public.first_steps_hidden('8d000000-0000-4000-b000-000000000001'), false,
  'and reads them as shown'
);
select lives_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  'and hides them again'
);

-- The other owner of the same business: their own choice, not the first's.
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000002');
select is(
  public.first_steps_hidden('8d000000-0000-4000-b000-000000000001'), false,
  'a co-owner still sees them'
);
select is(
  (select count(*)::int from public.first_steps_hides), 0,
  'and reads no one else''s row'
);
select lives_ok(
  $$select public.show_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  'showing them takes only one''s own row'
);

-- A manager and a worker.
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000003');
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'a manager can''t'
);
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000004');
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'a worker can''t'
);

-- An owner in a demo business.
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000007');
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000003')$$,
  '42501', null, 'a demo business has none to hide'
);

-- The team viewing as the owner.
select pg_temp.sign_in('8d000000-0000-4000-a000-000000000006');
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'nothing changes while viewing as someone'
);
select throws_ok(
  $$select public.show_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'not even bringing them back'
);

-- The server's secret key.
select pg_temp.sign_out();
set local role service_role;
select throws_ok(
  $$select public.hide_first_steps('8d000000-0000-4000-b000-000000000001')$$,
  '42501', null, 'the secret key can''t call it'
);
select throws_ok(
  $$select count(*) from public.first_steps_hides$$,
  '42501', null, 'nor read the table'
);
reset role;
select is(
  (select count(*)::int from public.first_steps_hides
   where user_id = '8d000000-0000-4000-a000-000000000001'),
  1, 'the first owner''s hide stayed through the co-owner''s show'
);

select * from finish();
rollback;
