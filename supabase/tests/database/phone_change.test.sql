-- A sign-in number changed from the console (closing the pilot, PR 23;
-- 20261128001200_phone_change.sql): public.change_sign_in_number is the
-- secret key's alone, never a browser's, a signed-in platform admin's
-- included; it takes a platform admin as its actor and nobody else, an
-- onboarder included; it refuses a number that isn't E.164 with the +,
-- someone not on the business's staff now, someone on the ConceptApp team,
-- a demo person (from a real business's page too, and with the demo
-- membership inactive), the number they have and a number another account
-- signs in with, written with the + or without (the last one when that
-- account's profile has no number too, which only the function's own check
-- sees), each changing nothing, signing nobody out, closing no file and
-- cancelling no invite. A change does what supabase/README.md's SQL does:
-- the trigger that refuses any other change of the number
-- (20261127000400_file_step_up.sql) lets it through and is still there,
-- refusing the next one; the profile's number follows, the change is noted
-- for the week's hold, and one audit line with no business and no number
-- says who changed whose. It also signs the person out everywhere (their
-- sessions, the refresh tokens with them, and their hiring files open on
-- any) and nobody else, and cancels an invite still open for the new number
-- in every business they are on the staff of now, with its line there,
-- never one where they aren't or have left. The number it replaced comes
-- back, and putting it back is the same call, which signs out again whoever
-- signed in in between. Fixed ids (9d…) and slugs (pc-…), which meet nothing
-- in the seed or another test; the numbers (050-097-00xx) are
-- roles_team.test.sql's too, which is fine: each file runs in its own
-- transaction and rolls it back.
begin;
select plan(56);

-- 1 a platform admin; 2 an onboarder; 3 the shop's owner; 4 its worker,
-- whose number changes, also the books business's accountant, and who left
-- the left business; 5 anyone, whose number is taken; 6 on the shop's staff
-- and on the ConceptApp team; 7 a demo business's worker, also the shop's
-- accountant; 8 left the shop; 9 another business's worker; 10 signs in
-- with a number written with the +.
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
  (pg_temp.biz(3), 'pc-demo', 'Phone Change Demo'),
  (pg_temp.biz(4), 'pc-books', 'Phone Change Books'),
  (pg_temp.biz(5), 'pc-left', 'Phone Change Left');
insert into private.demo_businesses (business_id, definition)
values (pg_temp.biz(3), '{"people": []}');
-- An accountant is on a business's staff in the function's sense (an active
-- membership, any role), and may be one beside a staff place elsewhere.
insert into public.memberships (business_id, user_id, role, active)
values
  (pg_temp.biz(1), pg_temp.p(3), 'owner', true),
  (pg_temp.biz(1), pg_temp.p(4), 'worker', true),
  (pg_temp.biz(1), pg_temp.p(6), 'manager', true),
  (pg_temp.biz(1), pg_temp.p(7), 'accountant', true),
  (pg_temp.biz(1), pg_temp.p(8), 'worker', false),
  (pg_temp.biz(2), pg_temp.p(9), 'worker', true),
  (pg_temp.biz(3), pg_temp.p(7), 'worker', true),
  (pg_temp.biz(4), pg_temp.p(4), 'accountant', true),
  (pg_temp.biz(5), pg_temp.p(4), 'worker', false);
insert into public.platform_staff (user_id, role)
values
  (pg_temp.p(1), 'platform_admin'),
  (pg_temp.p(2), 'onboarder'),
  (pg_temp.p(6), 'onboarder');

-- Signed in: the worker on a phone, the owner on another.
insert into auth.sessions (id, user_id)
values
  ('9d000000-0000-4000-c000-000000000004', pg_temp.p(4)),
  ('9d000000-0000-4000-c000-000000000003', pg_temp.p(3));
-- And the hiring files open on each of those sign-ins, as open_file_step_up
-- writes a step-up (the table holds no role, so the worker's stands for a
-- holder's).
insert into private.file_step_ups (user_id, session_id, business_id, active_at)
values
  (pg_temp.p(4), '9d000000-0000-4000-c000-000000000004', pg_temp.biz(1), now()),
  (pg_temp.p(3), '9d000000-0000-4000-c000-000000000003', pg_temp.biz(1), now());

-- Invites still open for the worker's new number: 1 in the shop, where they
-- are on the staff; 2 in the other business, where they aren't; 3 in the
-- books business, where they are on the staff too, as its accountant; 4 in
-- the business they left.
create function pg_temp.inv(n integer) returns uuid language sql as $$
  select ('9d000000-0000-4000-d000-' || lpad(n::text, 12, '0'))::uuid
$$;
insert into public.invites (id, business_id, phone, role, full_name, token_hash)
values
  (pg_temp.inv(1), pg_temp.biz(1), '+972500970044', 'worker', 'Phone Change Again', repeat('9d01', 16)),
  (pg_temp.inv(2), pg_temp.biz(2), '+972500970044', 'worker', 'Phone Change Elsewhere', repeat('9d02', 16)),
  (pg_temp.inv(3), pg_temp.biz(4), '+972500970044', 'worker', 'Phone Change Books', repeat('9d03', 16)),
  (pg_temp.inv(4), pg_temp.biz(5), '+972500970044', 'worker', 'Phone Change Back', repeat('9d04', 16));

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
create function pg_temp.sessions(n integer) returns integer language sql as $$
  select count(*)::integer from auth.sessions s where s.user_id = pg_temp.p(n)
$$;
create function pg_temp.step_ups(n integer) returns integer language sql as $$
  select count(*)::integer from private.file_step_ups s where s.user_id = pg_temp.p(n)
$$;
create function pg_temp.open_invites() returns integer language sql as $$
  select count(*)::integer from public.invites i
  where i.id in (select pg_temp.inv(n) from generate_series(1, 4) as n)
    and i.claimed_at is null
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
select ok(
  (select has_table_privilege(p.proowner, 'auth.sessions'::regclass, 'delete')
   from pg_proc p
   where p.oid = 'public.change_sign_in_number(uuid, uuid, uuid, text)'::regprocedure),
  'its owner may sign the person out: delete their sessions'
);
select ok(
  exists (
    select 1 from pg_constraint c
    where c.conrelid = 'auth.refresh_tokens'::regclass
      and c.confrelid = 'auth.sessions'::regclass
      and c.contype = 'f'
      and c.confdeltype = 'c'
  ),
  'and their refresh tokens go with their sessions'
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
-- The console draws no demo business's page, so the database alone refuses
-- a demo person on a real business's staff, whatever state their demo
-- membership is in.
select is(pg_temp.change(1, 7, '+972500970077'), '42501:demo',
  'from a real business''s page too, where they are the accountant');
reset role;
update public.memberships set active = false
where business_id = pg_temp.biz(3) and user_id = pg_temp.p(7);
set local role service_role;
select is(pg_temp.change(1, 7, '+972500970077'), '42501:demo',
  'and with their demo membership inactive');

select is(pg_temp.change(1, 4, '+972500970004'), '22023:same', 'the number they have is refused');
select is(pg_temp.change(1, 4, '+972500970005'), '23505:',
  'and a number another account signs in with');
select is(pg_temp.change(1, 4, '+972500970010'), '23505:',
  'written with the + there too');

-- That account's profile with no number, as the profile's backfill leaves
-- one on purpose: the profile's trigger finds nobody then, and auth.users'
-- unique index tells '972…' from '+972…', so only the function's own check
-- refuses it.
reset role;
update public.profiles set phone = null where id = pg_temp.p(10);
set local role service_role;
select is(pg_temp.change(1, 4, '+972500970010'), '23505:',
  'and when that account''s profile has no number, which only this function sees');

reset role;
select is(pg_temp.signs_in(4), '972500970004', 'none of these changed the number');
select is(pg_temp.shown(4), '+972500970004', 'nor the profile''s');
select is(pg_temp.changes(4), 0, 'nor noted a change');
select is(pg_temp.lines(), 0, 'nor wrote a line');
select is(array[pg_temp.sessions(4), pg_temp.step_ups(4)], array[1, 1],
  'nor signed them out or closed their files');
select is(pg_temp.open_invites(), 4, 'nor cancelled an invite');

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
select is(pg_temp.sessions(4), 0, 'every device signed in as them is signed out');
select is(pg_temp.sessions(3), 1, 'and nobody else is');
-- Nothing cascades from auth.sessions to the step-ups, and an access token
-- lives out its hour: a lost phone's would still read the files.
select is(pg_temp.step_ups(4), 0,
  'their files open on any of those sign-ins close, so that hour''s token reads none');
select is(pg_temp.step_ups(3), 1, 'and nobody else''s close');

-- The invite to the new number in the shop would set their role there to
-- its own when claimed: cancelled as the Team screen cancels one.
select is(
  (select jsonb_build_object(
     'closed', i.claimed_at is not null,
     'cancelled', i.cancelled_at = i.claimed_at,
     'by', i.claimed_by,
     'same link', i.token_hash = repeat('9d01', 16))
   from public.invites i where i.id = pg_temp.inv(1)),
  jsonb_build_object('closed', true, 'cancelled', true, 'by', null, 'same link', false),
  'an invite still open for the new number in the shop is cancelled, its link ended'
);
select is(
  (select jsonb_agg(jsonb_build_object(
     'business', a.business_id, 'actor', a.actor_id, 'details', a.details))
   from public.audit_log a
   where a.action = 'invite.cancel' and a.details ->> 'invite' = pg_temp.inv(1)::text),
  jsonb_build_array(jsonb_build_object(
    'business', pg_temp.biz(1),
    'actor', pg_temp.p(1),
    'details', jsonb_build_object('invite', pg_temp.inv(1), 'role', 'worker')
  )),
  'with one line in the shop''s log, by the platform admin, as a cancel from the Team screen writes'
);
select ok(
  (select i.claimed_at is null and i.cancelled_at is null
   from public.invites i where i.id = pg_temp.inv(2)),
  'and one in a business they aren''t on the staff of stays open'
);
-- On the staff of two businesses at once (an accountant in one), an invite
-- in either would set their role there: both go, each logged where it was.
select is(
  (select jsonb_build_object(
     'closed', i.claimed_at is not null,
     'cancelled', i.cancelled_at = i.claimed_at,
     'lines', (
       select jsonb_agg(jsonb_build_object(
         'business', a.business_id, 'actor', a.actor_id, 'details', a.details))
       from public.audit_log a
       where a.action = 'invite.cancel' and a.details ->> 'invite' = pg_temp.inv(3)::text))
   from public.invites i where i.id = pg_temp.inv(3)),
  jsonb_build_object('closed', true, 'cancelled', true, 'lines', jsonb_build_array(
    jsonb_build_object(
      'business', pg_temp.biz(4),
      'actor', pg_temp.p(1),
      'details', jsonb_build_object('invite', pg_temp.inv(3), 'role', 'worker')
    ))),
  'so is one in another business they are on the staff of, with its line in that business''s log'
);
select ok(
  (select i.claimed_at is null and i.cancelled_at is null
   from public.invites i where i.id = pg_temp.inv(4)),
  'and one in a business they left stays open: it is how they would come back'
);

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

-- Someone signed in with the new number in between.
insert into auth.sessions (id, user_id)
values ('9d000000-0000-4000-c000-000000000044', pg_temp.p(4));

set local role service_role;
select is(
  public.change_sign_in_number(pg_temp.p(1), pg_temp.biz(1), pg_temp.p(4), '+972500970004'),
  '+972500970044',
  'the old number goes back the same way'
);
reset role;
select is(pg_temp.signs_in(4), '972500970004', 'the sign-in has it again');
select is(pg_temp.sessions(4), 0,
  'and whoever signed in with the new number in between is signed out again');
select is(
  array[pg_temp.changes(4), pg_temp.lines()],
  array[2, 2],
  'a second change, noted and logged as the first; the week starts again'
);

select * from finish();
rollback;
