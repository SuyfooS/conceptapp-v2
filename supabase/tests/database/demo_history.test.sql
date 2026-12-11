-- Analytics A1d (20261208000400_demo_history.sql): a demo whose definition
-- says "history": true gets, last in its reset, eight weeks of past lists and
-- hours, none open, recent, logged or on Saturday, and the same pattern at
-- every reset; one without the flag gets none of it; and the analytics read
-- them. Only the reset writes it.
begin;
select plan(27);

insert into auth.users (id, aud, role, phone)
values
  ('a1d00000-0000-4000-a000-00000000000a', 'authenticated', 'authenticated', '972500000908'),
  ('a1d00000-0000-4000-a000-00000000000b', 'authenticated', 'authenticated', '972500000909'),
  ('a1d00000-0000-4000-a000-00000000000c', 'authenticated', 'authenticated', '972500000910'),
  ('a1d00000-0000-4000-a000-00000000000d', 'authenticated', 'authenticated', '972500000920'),
  ('a1d00000-0000-4000-a000-00000000002a', 'authenticated', 'authenticated', '972500001908'),
  ('a1d00000-0000-4000-a000-00000000002b', 'authenticated', 'authenticated', '972500001909'),
  ('a1d00000-0000-4000-a000-00000000002c', 'authenticated', 'authenticated', '972500001910'),
  ('a1d00000-0000-4000-a000-00000000002d', 'authenticated', 'authenticated', '972500001920');

-- The same restaurant twice, with and without the flag. a: owner; b:
-- manager; c, d: workers. A person is staff in one business only, so the
-- second has its own four (2a to 2d), in the same places.
insert into private.demo_businesses (business_id, definition)
select ('a1d00000-0000-4000-b000-00000000000' || n)::uuid,
  replace(t.body, '-a000-00000000000', '-a000-0000000000' || case when n = 1 then '0' else '2' end)::jsonb
  || jsonb_build_object('slug', 'demo-history-' || n)
  || case when n = 1 then '{"history": true}'::jsonb else '{}'::jsonb end
from (select
  $json$
  {
    "name": "Demo history", "accent": "#2563eb", "address": "Demo street 3",
    "shabbat_city": "telAviv", "template": "restaurant", "renews": false,
    "hours": { "fridays": false, "cases": [] },
    "wages": { "manager": 4500, "worker": 3800 },
    "people": [
      { "user_id": "a1d00000-0000-4000-a000-00000000000a", "role": "owner", "name": "Owner A" },
      { "user_id": "a1d00000-0000-4000-a000-00000000000b", "role": "manager", "name": "Manager B", "departments": ["floor", "bar"] },
      { "user_id": "a1d00000-0000-4000-a000-00000000000c", "role": "worker", "name": "Worker C", "departments": ["kitchen"] },
      { "user_id": "a1d00000-0000-4000-a000-00000000000d", "role": "worker", "name": "Worker D", "departments": ["bar", "storeroom"] }
    ]
  }
  $json$ as body) t,
  generate_series(1, 2) as n;

-- The business's today, the first of last month and its last day.
create function pg_temp.today() returns date language sql as $$
  select (now() at time zone 'Asia/Jerusalem')::date
$$;
create function pg_temp.paid_last() returns date language sql as $$
  select date_trunc('month', pg_temp.today()::timestamp)::date - 1
$$;
create function pg_temp.paid_first() returns date language sql as $$
  select date_trunc('month', pg_temp.paid_last()::timestamp)::date
$$;
create function pg_temp.local(moment timestamptz) returns timestamp language sql as $$
  select moment at time zone 'Asia/Jerusalem'
$$;
-- A demo's lists from before yesterday: the history, as the reset's own
-- lists open today.
create function pg_temp.past_lists(business uuid) returns setof public.lists
language sql as $$
  select l.* from public.lists l
  where l.business_id = business
    and pg_temp.local(l.opens_at)::date < pg_temp.today() - 1
$$;
-- A demo's hours outside last month, which the pay seed writes.
create function pg_temp.past_hours(business uuid) returns setof public.time_entries
language sql as $$
  select e.* from public.time_entries e
  where e.business_id = business
    and pg_temp.local(e.clock_in)::date not between pg_temp.paid_first() and pg_temp.paid_last()
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

select ok(
  not has_function_privilege('anon', 'private.seed_demo_history(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.seed_demo_history(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.seed_demo_history(uuid)', 'execute'),
  'only the reset writes the history'
);

set local role service_role;
select lives_ok(
  $$select public.reset_demo_business('a1d00000-0000-4000-b000-000000000001')$$,
  'the server resets a demo with history'
);
select lives_ok(
  $$select public.reset_demo_business('a1d00000-0000-4000-b000-000000000002')$$,
  'and one without'
);
reset role;

-- The lists.
select ok(
  (select count(*) from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001')) >= 100,
  'eight weeks of lists'
);
select ok(
  (select min(pg_temp.local(l.opens_at)::date)
   from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l)
    between pg_temp.today() - 62 and pg_temp.today() - 56,
  'from the first day of the eighth week before this one'
);
select is(
  (select count(*) from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l
   where l.status not in ('finished', 'missed')),
  0::bigint,
  'none of them open'
);
select ok(
  (select count(*) filter (where l.status = 'finished' and l.late_at is null)
      > count(*) filter (where l.status = 'finished' and l.late_at is not null)
    and count(*) filter (where l.status = 'finished' and l.late_at is not null) > 0
    and count(*) filter (where l.status = 'missed') > 0
   from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l),
  'most finished on time, some late, a few missed'
);
select is(
  (select count(*) from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l
   where extract(dow from pg_temp.local(l.opens_at)) = 6),
  0::bigint,
  'none on Saturday'
);
select is(
  (select count(*) from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l
   where l.due_at > now() - interval '36 hours'),
  0::bigint,
  'none due in the last day and a half'
);
select ok(
  (select count(*) from public.list_items i
   join pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l on l.id = i.list_id
   where l.asks_quantities and i.requested > 0) > 0,
  'the orders ask for amounts'
);
select is(
  (select count(*) from public.list_items i
   join pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l on l.id = i.list_id
   where l.status = 'finished' and not i.done and i.kind <> 'photo'),
  0::bigint,
  'a finished list has its items done'
);
select is(
  (select count(*) from public.list_items i
   join pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l on l.id = i.list_id
   where l.status = 'finished' and l.asks_quantities and i.kind = 'check'
     and i.given is distinct from i.requested),
  0::bigint,
  'a finished order gave what it asked for'
);
select is(
  (select count(*) from public.list_items i
   join pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l on l.id = i.list_id
   where l.status = 'missed' and i.done),
  0::bigint,
  'a missed one has nothing done'
);
select is(
  (select count(*) from public.list_items i
   join pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l on l.id = i.list_id
   where i.done and not exists (
     select 1 from public.memberships m
     where m.business_id = l.business_id and m.user_id = i.done_by
   )),
  0::bigint,
  'done by someone of the business'
);
select is(
  (select count(*) from public.audit_log a
   where a.business_id = 'a1d00000-0000-4000-b000-000000000001'),
  (select count(*) from public.audit_log a
   where a.business_id = 'a1d00000-0000-4000-b000-000000000002'),
  'and no log rows, so nobody is told'
);

-- The hours.
select ok(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000001')) > 0,
  'hours outside last month'
);
select is(
  (select count(*) from public.time_entries e
   where e.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and pg_temp.local(e.clock_in)::date between pg_temp.paid_first() and pg_temp.paid_last()),
  (select count(*) from public.time_entries e
   where e.business_id = 'a1d00000-0000-4000-b000-000000000002'
     and pg_temp.local(e.clock_in)::date between pg_temp.paid_first() and pg_temp.paid_last()),
  'last month as the pay seed writes it'
);
select is(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000001') e
   where pg_temp.local(e.clock_in)::date >= pg_temp.today() - 1),
  0::bigint,
  'none in the last two days'
);
select is(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000001') e
   where e.user_id = 'a1d00000-0000-4000-a000-00000000000a'),
  0::bigint,
  'never the owner'
);
select is(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000001') e
   where pg_temp.local(e.clock_in)::time < '08:00'
     or pg_temp.local(e.clock_out)::time > '18:00'
     or extract(dow from pg_temp.local(e.clock_in)) = 6),
  0::bigint,
  'from eight to six at most, never on Saturday'
);
select is(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000001') e
   where pg_temp.local(e.clock_out)::time > '14:00'
     and (select count(*) from public.time_breaks b
          where b.entry_id = e.id
            and pg_temp.local(b.started_at)::time = '13:00'
            and pg_temp.local(b.ended_at)::time = '13:30') <> 1),
  0::bigint,
  'a half-hour break at one in every shift that runs past two'
);

-- Without the flag, nothing of it.
select is(
  (select count(*) from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'a demo without the flag has no past lists'
);
select is(
  (select count(*) from pg_temp.past_hours('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'nor hours beyond last month'
);

-- Every reset draws the same pattern.
create temporary table pattern on commit drop as
select pg_temp.local(l.opens_at)::date as day, l.name, l.status, l.late_at is not null as late
from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l;
set local role service_role;
select lives_ok(
  $$select public.reset_demo_business('a1d00000-0000-4000-b000-000000000001')$$,
  'the server resets it again'
);
reset role;
select bag_eq(
  $$select pg_temp.local(l.opens_at)::date, l.name, l.status, l.late_at is not null
    from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l$$,
  $$select day, name, status, late from pattern$$,
  'with the same lists, on the same days, ending the same way'
);

-- The analytics read them, as the owner.
select pg_temp.sign_in('a1d00000-0000-4000-a000-00000000000a');
-- Outside last month, whose hours the pay seed writes, whatever the day.
select ok(
  (select coalesce(sum(h.minutes), 0) from public.insights_hours(
    'a1d00000-0000-4000-b000-000000000001', pg_temp.today() - 56, pg_temp.today() - 2
  ) h
   where h.day not between pg_temp.paid_first() and pg_temp.paid_last()) > 0,
  'the analytics read the hours'
);
select ok(
  jsonb_array_length(public.insights_list_orders(
    'a1d00000-0000-4000-b000-000000000001', pg_temp.today() - 56, pg_temp.today() - 2
  )) > 0,
  'and the orders'
);
reset role;

select * from finish();
rollback;
