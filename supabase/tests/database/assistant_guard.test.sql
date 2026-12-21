-- The AI assistant's guards (20261220000300_assistant_guard.sql): a question
-- begins only through the server, one at a time per person, at most 30 an
-- hour, and never past the month's cap counting what the questions on their
-- way may still cost; and a person's own turn holds no more than the app
-- sends. Ids a1600000-… and numbers 97250161xxxx of its own.
begin;
select plan(17);

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('a1600000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('a1600000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- In A: 1 its owner, 2 a manager, 3 a worker. 4 owns B.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250161' || lpad(n::text, 4, '0')
from generate_series(1, 4) as n;
insert into public.businesses (id, slug, name)
values (pg_temp.b(1), 'ai-guard-a', 'Guard A'), (pg_temp.b(2), 'ai-guard-b', 'Guard B');
insert into public.business_modules (business_id, module_key, enabled, settings)
values (pg_temp.b(1), 'assistant', true, '{}'), (pg_temp.b(2), 'assistant', true, '{}');
insert into public.memberships (business_id, user_id, role)
values
  (pg_temp.b(1), pg_temp.p(1), 'owner'),
  (pg_temp.b(1), pg_temp.p(2), 'manager'),
  (pg_temp.b(1), pg_temp.p(3), 'worker'),
  (pg_temp.b(2), pg_temp.p(4), 'owner');

------------------------------------------------------------------------------
-- Only the server begins a question, for someone who uses the assistant

select ok(
  not has_function_privilege('authenticated', 'public.assistant_begin(uuid, uuid, bigint)', 'execute')
  and not has_function_privilege('anon', 'public.assistant_begin(uuid, uuid, bigint)', 'execute')
  and not has_function_privilege('authenticated', 'public.assistant_end(uuid, bigint)', 'execute'),
  'beginning and ending a question are the server''s alone'
);
select ok(
  has_function_privilege('service_role', 'public.assistant_begin(uuid, uuid, bigint)', 'execute'),
  'the server may'
);
select throws_ok(
  $$select * from public.assistant_begin(pg_temp.p(3), pg_temp.b(1), 10000000)$$,
  '42501', null, 'never for a worker without the key'
);
select throws_ok(
  $$select * from public.assistant_begin(pg_temp.p(4), pg_temp.b(1), 10000000)$$,
  '42501', null, 'never in another business'
);

------------------------------------------------------------------------------
-- One at a time per person

create temp table asks (n integer, outcome text, ask bigint);
grant all on asks to public;
insert into asks select 1, * from public.assistant_begin(pg_temp.p(1), pg_temp.b(1), 10000000);
select is((select outcome from asks where n = 1), 'ok', 'the owner''s question begins');
select is(
  (select outcome from public.assistant_begin(pg_temp.p(1), pg_temp.b(1), 10000000)),
  'busy', 'a second while the first is on its way waits'
);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 10000000)),
  'ok', 'someone else''s goes at the same time'
);
select public.assistant_end(pg_temp.p(2), (select ask from asks where n = 1));
select is(
  (select outcome from public.assistant_begin(pg_temp.p(1), pg_temp.b(1), 10000000)),
  'busy', 'nobody ends another person''s question'
);
select public.assistant_end(pg_temp.p(1), (select ask from asks where n = 1));
insert into asks select 2, * from public.assistant_begin(pg_temp.p(1), pg_temp.b(1), 10000000);
select is((select outcome from asks where n = 2), 'ok', 'ended, the next begins');
select public.assistant_end(pg_temp.p(1), (select ask from asks where n = 2));

-- One left on its way past two minutes no longer holds the person.
update private.assistant_asks set started_at = now() - interval '3 minutes'
where user_id = pg_temp.p(2) and finished_at is null;
insert into asks select 3, * from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 10000000);
select is((select outcome from asks where n = 3), 'ok', 'a question left halfway lets go after two minutes');
select public.assistant_end(pg_temp.p(2), (select ask from asks where n = 3));

------------------------------------------------------------------------------
-- At most 30 an hour

insert into private.assistant_asks (business_id, user_id, started_at, finished_at)
select pg_temp.b(1), pg_temp.p(2), now() - interval '10 minutes', now() - interval '9 minutes'
from generate_series(1, 30);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 10000000)),
  'rate', 'past 30 in an hour, no more'
);
update private.assistant_asks set started_at = now() - interval '2 hours'
where user_id = pg_temp.p(2);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 10000000)),
  'ok', 'an hour on, again'
);
update private.assistant_asks set finished_at = now() where user_id = pg_temp.p(2);

------------------------------------------------------------------------------
-- The month's cap, with what is on its way

select public.assistant_record_usage(pg_temp.b(1), 1, 1, 0, 4950000);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(1), pg_temp.b(1), 5000000)),
  'ok', 'under the cap, a question begins'
);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 5000000)),
  'budget', 'another at the same moment would pass it with the first''s cost: refused'
);
update private.assistant_asks set finished_at = now() where business_id = pg_temp.b(1);
select public.assistant_record_usage(pg_temp.b(1), 1, 1, 0, 50000);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(2), pg_temp.b(1), 5000000)),
  'budget', 'the month spent, nothing begins'
);
select is(
  (select outcome from public.assistant_begin(pg_temp.p(4), pg_temp.b(2), 5000000)),
  'ok', 'another business''s month is its own'
);

------------------------------------------------------------------------------
-- What a person's own turn may hold

create temp table conv (id uuid);
grant all on conv to public;
select pg_temp.sign_in(pg_temp.p(1));
insert into conv select public.assistant_start(pg_temp.b(1), 'Guard');
select throws_ok(
  format(
    $$select public.assistant_add_message(%L, jsonb_build_array(jsonb_build_object('type', 'text', 'text', repeat('x', 2001))))$$,
    (select id from conv)
  ),
  '54000', null, 'a question longer than the composer allows is refused'
);
reset role;

select * from finish();
rollback;
