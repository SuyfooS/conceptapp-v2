-- Roles R13b-2 (20261209000300_roles_hidden.sql): `public.hidden_from` names
-- each person on a business's staff and each module area's view they don't
-- hold, for the screens that pick people; to someone in the business or the
-- team viewing it, and to nobody else. Fixed ids (ae2…) and numbers of its
-- own (97250122xxxx), so nothing here meets the seed or another test.
begin;
select plan(9);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ae200000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ae200000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.id(n integer) returns uuid language sql as $$
  select ('ae200000-0000-4000-c000-' || lpad(n::text, 12, '0'))::uuid
$$;

create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- What the signed-in person reads of who doesn't see what, in the first business.
create function pg_temp.hidden() returns text language sql as $$
  select coalesce(string_agg(right(h.user_id::text, 2) || ':' || h.perm, ' ' order by h.user_id, h.perm), '')
  from public.hidden_from(pg_temp.b(1)) h
$$;

------------------------------------------------------------------------------
-- Fixtures

-- In the first business: 1 the owner, 2 a manager, 3 a worker, 4 a worker
-- in "Quiet" (every module area's view off), 5 the accountant, 6 in "Quiet"
-- and given chat.use of their own, 7 in "Lists only" (only the lists'
-- view off), 8 a worker no longer active. 9 owns a second business. 10 is
-- on the ConceptApp team, viewing the first as a worker.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250122' || lpad(n::text, 4, '0')
from generate_series(1, 10) as n;

insert into public.businesses (id, slug, name)
values
  (pg_temp.b(1), 'roles-hidden', 'Roles hidden'),
  (pg_temp.b(2), 'roles-hidden-2', 'Roles hidden 2');

insert into public.business_modules (business_id, module_key, enabled, settings)
select pg_temp.b(1), m::public.module_key, true, '{}'
from unnest(array['scheduling', 'time_clock', 'lists', 'chat', 'order_taking']) as m;

insert into public.business_roles (id, business_id, base, name)
values
  (pg_temp.id(1), pg_temp.b(1), 'worker', 'Quiet'),
  (pg_temp.id(2), pg_temp.b(1), 'worker', 'Lists only');

insert into public.memberships (business_id, user_id, role, named_role, perms, active)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner', null, '{}', true),
  (pg_temp.b(1), pg_temp.p(2), 'manager', null, '{}', true),
  (pg_temp.b(1), pg_temp.p(3), 'worker', null, '{}', true),
  (pg_temp.b(1), pg_temp.p(4), 'worker', pg_temp.id(1), '{}', true),
  (pg_temp.b(1), pg_temp.p(5), 'accountant', null, '{}', true),
  (pg_temp.b(1), pg_temp.p(6), 'worker', pg_temp.id(1), '{chat.use}', true),
  (pg_temp.b(1), pg_temp.p(7), 'worker', pg_temp.id(2), '{}', true),
  (pg_temp.b(1), pg_temp.p(8), 'worker', pg_temp.id(1), '{}', false),
  (pg_temp.b(2), pg_temp.p(9), 'owner', null, '{}', true);

insert into public.role_permissions (business_id, role, named_role, perm, allowed)
select pg_temp.b(1), 'worker', pg_temp.id(1), k, false
from unnest(array['scheduling.view', 'lists.view', 'chat.use', 'order_taking.view']) as k;
insert into public.role_permissions (business_id, role, named_role, perm, allowed)
values (pg_temp.b(1), 'worker', pg_temp.id(2), 'lists.view', false);

insert into public.platform_staff (user_id, role) values (pg_temp.p(10), 'onboarder');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(10), pg_temp.b(1), 'worker');

------------------------------------------------------------------------------
-- The function

select ok(
  not has_function_privilege('anon', 'public.hidden_from(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.hidden_from(uuid)', 'execute'),
  'anyone signed in may ask, nobody signed out'
);
select ok(
  (select p.prosecdef
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
   from pg_proc p
   where p.oid = 'public.hidden_from(uuid)'::regprocedure),
  'it reads as its owner, with an empty search path'
);

-- What a worker in the business reads: 4 sees no area, 6 every one but chat
-- (theirs by their own key), 7 all but the lists. Nobody else: the owner
-- sees all, the manager and the worker too, the accountant is in no picker,
-- and 8 is no longer active.
select pg_temp.sign_in(pg_temp.p(3));
select is(
  pg_temp.hidden(),
  '04:chat.use 04:lists.view 04:order_taking.view 04:scheduling.view '
  || '06:lists.view 06:order_taking.view 06:scheduling.view 07:lists.view',
  'it names each person on the staff with each area they don''t see'
);
select pg_temp.sign_in(pg_temp.p(4));
select is(
  pg_temp.hidden(),
  '04:chat.use 04:lists.view 04:order_taking.view 04:scheduling.view '
  || '06:lists.view 06:order_taking.view 06:scheduling.view 07:lists.view',
  'the same to someone who sees none of them'
);
select pg_temp.sign_in(pg_temp.p(1));
select is(
  (select count(*)::integer from public.hidden_from(pg_temp.b(1))),
  8,
  'and to the owner'
);
select pg_temp.sign_in(pg_temp.p(5));
select is(
  (select count(*)::integer from public.hidden_from(pg_temp.b(1))),
  8,
  'and to the accountant, a member'
);
select pg_temp.sign_in(pg_temp.p(10));
select is(
  (select count(*)::integer from public.hidden_from(pg_temp.b(1))),
  8,
  'and to the team viewing the business'
);
select pg_temp.sign_in(pg_temp.p(9));
select is(
  (select count(*)::integer from public.hidden_from(pg_temp.b(1))),
  0,
  'and to nobody outside it'
);
reset role;

-- Showing them all again, nobody is named.
delete from public.role_permissions where business_id = pg_temp.b(1);
select pg_temp.sign_in(pg_temp.p(3));
select is(pg_temp.hidden(), '', 'with every area shown, nobody');
reset role;

select * from finish();
rollback;
