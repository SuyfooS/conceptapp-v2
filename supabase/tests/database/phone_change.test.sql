-- A sign-in number changed from the console (closing the pilot, PR 23;
-- 20261128001200_phone_change.sql): public.change_sign_in_number is the
-- secret key's alone, never a browser's, a signed-in platform admin's
-- included; it takes a platform admin as its actor and nobody else, an
-- onboarder included; it refuses a number that isn't E.164 with the +,
-- someone not on the business's staff now, someone on the ConceptApp team,
-- a demo person, the number they have and a number another account signs in
-- with, written with the + or without, each changing nothing. A change does
-- what supabase/README.md's SQL does: the trigger that refuses any other
-- change of the number (20261127000400_file_step_up.sql) lets it through
-- and is still there, refusing the next one; the profile's number follows,
-- the change is noted for the week's hold, and one audit line with no
-- business and no number says who changed whose; the number it replaced
-- comes back, and putting it back is the same call. Fixed ids (9d…) and
-- numbers (050-097-00xx), so nothing here meets the seed or another test.
begin;
select plan(39);

-- 1 a platform admin; 2 an onboarder; 3 the shop's owner; 4 its worker,
-- whose number changes; 5 anyone, whose number is taken; 6 on the shop's
-- staff and on the ConceptApp team; 7 a demo business's worker; 8 left the
-- shop; 9 another business's worker; 10 signs in with a number written with
-- the +.
insert into auth.users (id, aud, role, phone)
select ('9d000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated',
  case when n = 10 then '+' else '' end || '9725009700' || lpad(n::text, 2, '0')
from generate_series(1, 10) as n;

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('9d000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.biz(n integer) returns uuid language sql as $$
  select ('9d000000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;

insert into public.businesses (id, slug, name)
values
  (pg_temp.biz(1), 'pc-shop', 'Phone Change Shop'),
  (pg_temp.biz(2), 'pc-other', 'Phone Change Other'),
  (pg_temp.biz(3), 'pc-demo', 'Phone Change Demo');
insert into private.demo_businesses (business_id, definition)
values (pg_temp.biz(3), '{"people": []}');
insert into public.memberships (business_id, user_id, role, active)
values
  (pg_temp.biz(1), pg_temp.p(3), 'owner', true),
  (pg_temp.biz(1), pg_temp.p(4), 'worker', true),
  (pg_temp.biz(1), pg_temp.p(6), 'manager', true),
  (pg_temp.biz(1), pg_temp.p(8), 'worker', false),
  (pg_temp.biz(2), pg_temp.p(9), 'worker', true),
  (pg_temp.biz(3), pg_temp.p(7), 'worker', true);
insert into public.platform_staff (user_id, role)
values
  (pg_temp.p(1), 'platform_admin'),
  (pg_temp.p(2), 'onboarder'),
  (pg_temp.p(6), 'onboarder');

-- What a call is refused with, `sqlstate:hint`, or 'ok'.
create function pg_temp.refusal(call text) returns text language plpgsql as $$
declare
  got_code text;
  got_hint text;
begin
  execute call;
  return 'ok';
exception when others then
  get stacked diagnostics got_code = returned_sqlstate, got_hint = pg_exception_hint;
  return got_code || ':' || coalesce(got_hint, '');
end;
$$;

-- The change as the server makes it, for `actor`, in the shop, of `person`.
create function pg_temp.change(actor integer, person integer, phone text, business integer default 1)
returns text language sql as $$
  select pg_temp.refusal(format(
    'select public.change_sign_in_number(%L::uuid, %L::uuid, %L::uuid, %L)',
    pg_temp.p(actor), pg_temp.biz(business), pg_temp.p(person), phone
  ))
$$;

create function pg_temp.signs_in(n integer) returns text language sql as $$
  select u.phone from auth.users u where u.id = pg_temp.p(n)
$$;
create function pg_temp.shown(n integer) returns text language sql as $$
  select p.phone from public.profiles p where p.id = pg_temp.p(n)
$$;
create function pg_temp.changes(n integer) returns integer language sql as $$
  select count(*)::integer from private.phone_changes c where c.user_id = pg_temp.p(n)
$$;
create function pg_temp.lines() returns integer language sql as $$
  select count(*)::integer from public.audit_log a
  where a.action = 'member.phone'
    and a.details ->> 'person' in (
      select pg_temp.p(n)::text from generate_series(1, 10) as n
    )
$$;

------------------------------------------------------------------------------
-- How it is set up, and who may call it

select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_proc p
   where p.oid = 'public.change_sign_in_number(uuid, uuid, uuid, text)'::regprocedure),
  'it runs as its owner, with an empty search path'
);
select ok(
  not has_function_privilege('anon', 'public.change_sign_in_number(uuid, uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.change_sign_in_number(uuid, uuid, uuid, text)', 'execute'),
  'nobody signed in or out may call it'
);
select ok(
  has_function_privilege('service_role', 'public.change_sign_in_number(uuid, uuid, uuid, text)', 'execute')
  and (
    select not exists (
      select 1 from aclexplode(p.proacl) as a
      where a.grantee = 0 and a.privilege_type = 'EXECUTE'
    )
    from pg_proc p
    where p.oid = 'public.change_sign_in_number(uuid, uuid, uuid, text)'::regprocedure
  ),
  'the server may, with the secret key; PUBLIC may not'
);

-- A platform admin signed in, asking the database itself.
select set_config('request.jwt.claims',
  json_build_object('sub', pg_temp.p(1), 'role', 'authenticated')::text, true);
set local role authenticated;
select is(pg_temp.change(1, 4, '+972500970044'), '42501:',
  'a platform admin''s own session is refused: only the server calls it');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select is(pg_temp.change(1, 4, '+972500970044'), '42501:', 'and so is anyone signed out');
reset role;

------------------------------------------------------------------------------
-- Refused, as the server calls it

set local role service_role;

select is(pg_temp.change(2, 4, '+972500970044'), '42501:', 'an onboarder may not change a number');
select is(pg_temp.change(3, 4, '+972500970044'), '42501:', 'nor may the business''s owner');
select is(
  pg_temp.refusal($$select public.change_sign_in_number(null, pg_temp.biz(1), pg_temp.p(4), '+972500970044')$$),
  '42501:', 'nor nobody');

select is(pg_temp.change(1, 4, '972500970044'), '22023:', 'a number without the + is refused');
select is(pg_temp.change(1, 4, '0500970044'), '22023:', 'and one written locally');
select is(pg_temp.change(1, 4, '+972-50-097-0044'), '22023:', 'and one with dashes');
select is(pg_temp.change(1, 4, '+0500970044'), '22023:', 'and one with no country');
select is(pg_temp.change(1, 4, null), '22023:', 'and none at all');

select is(pg_temp.change(1, 9, '+972500970044'), 'P0002:', 'someone on another business''s staff is refused');
select is(pg_temp.change(1, 8, '+972500970044'), 'P0002:', 'and someone who left the shop');
select is(
  pg_temp.refusal($$select public.change_sign_in_number(pg_temp.p(1), pg_temp.biz(1), null, '+972500970044')$$),
  'P0002:', 'and nobody');

select is(pg_temp.change(1, 6, '+972500970066'), '42501:team',
  'someone on the ConceptApp team is refused: their number changes in SQL');
select is(pg_temp.change(1, 7, '+972500970077', 3), '42501:demo',
  'and a demo person, whose number the demo door keeps');

select is(pg_temp.change(1, 4, '+972500970004'), '22023:same', 'the number they have is refused');
select is(pg_temp.change(1, 4, '+972500970005'), '23505:',
  'and a number another account signs in with');
select is(pg_temp.change(1, 4, '+972500970010'), '23505:',
  'written with the + there too');

reset role;
select is(pg_temp.signs_in(4), '972500970004', 'none of these changed the number');
select is(pg_temp.shown(4), '+972500970004', 'nor the profile''s');
select is(pg_temp.changes(4), 0, 'nor noted a change');
select is(pg_temp.lines(), 0, 'nor wrote a line');

------------------------------------------------------------------------------
-- The change

set local role service_role;
select is(
  public.change_sign_in_number(pg_temp.p(1), pg_temp.biz(1), pg_temp.p(4), '+972500970044'),
  '+972500970004',
  'a platform admin changes the worker''s number, and hears the one it replaced'
);
reset role;

select is(pg_temp.signs_in(4), '972500970044', 'the sign-in has the new number, as the auth server keeps it');
select is(pg_temp.shown(4), '+972500970044', 'the profile''s follows, with the +');
select is(pg_temp.changes(4), 1, 'the change is noted, so the bank and the files wait a week');
select is(pg_temp.signs_in(3), '972500970003', 'and nobody else''s number changes');

select is(
  (select jsonb_build_object('business', a.business_id, 'actor', a.actor_id, 'details', a.details)
   from public.audit_log a
   where a.action = 'member.phone' and a.details ->> 'person' = pg_temp.p(4)::text),
  jsonb_build_object(
    'business', null,
    'actor', pg_temp.p(1),
    'details', jsonb_build_object('person', pg_temp.p(4), 'business', pg_temp.biz(1))
  ),
  'one audit line says who changed whose number, from which business''s page, in no business''s log'
);
select ok(
  not exists (
    select 1 from public.audit_log a
    where a.action = 'member.phone'
      and (a.details::text like '%970044%' or a.details::text like '%970004%')
  ),
  'and holds neither number'
);

-- The trigger is still there, and the person named for this change rides
-- nothing after it.
select ok(
  exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'on_auth_user_phone_change_asked'
      and t.tgfoid = 'public.refuse_own_phone_change()'::regprocedure
      and t.tgenabled = 'O'
  ),
  'the trigger that refuses any other change of the number is still on'
);
select is(current_setting('ca.phone_change', true), '',
  'the transaction names nobody after the change');
select is(
  pg_temp.refusal($$update auth.users set phone = '972500970045' where id = pg_temp.p(4)$$),
  '42501:', 'so a change that isn''t the team''s is still refused');
select is(pg_temp.signs_in(4), '972500970044', 'and the number stays the new one');

------------------------------------------------------------------------------
-- Putting it back, the same way

set local role service_role;
select is(
  public.change_sign_in_number(pg_temp.p(1), pg_temp.biz(1), pg_temp.p(4), '+972500970004'),
  '+972500970044',
  'the old number goes back the same way'
);
reset role;
select is(pg_temp.signs_in(4), '972500970004', 'the sign-in has it again');
select is(
  array[pg_temp.changes(4), pg_temp.lines()],
  array[2, 2],
  'a second change, noted and logged as the first; the week starts again'
);

select * from finish();
rollback;
