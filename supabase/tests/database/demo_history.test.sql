-- Analytics A1d (20261208000400_demo_history.sql): a demo whose definition
-- says "history": true gets, last in its reset, eight weeks of past lists and
-- hours, none open, recent, logged or on Saturday, and the same pattern at
-- every reset; one without the flag gets none of it; and the analytics read
-- them. Only the reset writes it. A2b (20261208000600_demo_past_shifts.sql):
-- and the eight weeks before this one published, from its regular shifts on
-- the days the team punched, each day asking what those who worked it can
-- give, one shift a day each, a few short, and a shift given away a week
-- outside last month, punch and all. A4d (20261208001000_demo_past_orders.sql):
-- and in a restaurant with order taking on, the orders of those weeks,
-- closed inside the hours the team punched, more at lunch, nobody named,
-- marked as old, each dish with its choice on its department's ticket; the
-- same at every reset, kept by the hourly job while the samples go, and
-- read by the analytics; none from another template or with order taking
-- off, and written once.
begin;
select plan(65);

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
    "orderTaking": true,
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
-- The business's first day of this week, and its shifts before it.
create function pg_temp.this_week(business uuid) returns date language sql as $$
  select pg_temp.today() - ((extract(dow from pg_temp.today())::integer
    - coalesce((
      select (m.settings ->> 'weekStartsOn')::integer
      from public.business_modules m
      where m.business_id = business and m.module_key = 'scheduling'
    ), 0) + 7) % 7)
$$;
create function pg_temp.past_shifts(business uuid) returns setof public.schedule_shifts
language sql as $$
  select s.* from public.schedule_shifts s
  join public.schedule_weeks w on w.id = s.week_id
  where s.business_id = business and w.starts_on < pg_temp.this_week(business)
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- A demo's closed orders from before yesterday: the past orders, as the
-- samples are open.
create function pg_temp.past_orders(business uuid) returns setof public.orders
language sql as $$
  select o.* from public.orders o
  where o.business_id = business
    and o.status = 'closed'
    and pg_temp.local(o.opened_at)::date < pg_temp.today() - 1
$$;
-- Their lines, with when their round was sent.
create function pg_temp.past_lines(business uuid)
returns table (line public.order_lines, sent_at timestamptz, opened_at timestamptz)
language sql as $$
  select l, r.sent_at, o.opened_at
  from pg_temp.past_orders(business) o
  join public.order_tickets t on t.order_id = o.id and t.business_id = o.business_id
  join public.order_rounds r on r.id = t.round_id and r.business_id = t.business_id
  join public.order_lines l on l.ticket_id = t.id and l.business_id = t.business_id
$$;

select ok(
  not has_function_privilege('anon', 'private.seed_demo_history(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.seed_demo_history(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.seed_demo_history(uuid)', 'execute'),
  'only the reset writes the history'
);
select ok(
  not has_function_privilege('anon', 'private.seed_demo_past_shifts(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.seed_demo_past_shifts(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.seed_demo_past_shifts(uuid)', 'execute')
  and not has_function_privilege('anon',
    'private.demo_shift_free(uuid, uuid, date, timestamptz, timestamptz, text)', 'execute')
  and not has_function_privilege('authenticated',
    'private.demo_shift_free(uuid, uuid, date, timestamptz, timestamptz, text)', 'execute')
  and not has_function_privilege('service_role',
    'private.demo_shift_free(uuid, uuid, date, timestamptz, timestamptz, text)', 'execute'),
  'and the past shifts'
);
select ok(
  not has_function_privilege('anon', 'private.seed_demo_past_orders(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.seed_demo_past_orders(uuid)', 'execute')
  and not has_function_privilege('service_role', 'private.seed_demo_past_orders(uuid)', 'execute'),
  'and the past orders'
);

-- How long each takes, in the log: the past orders are the most of it.
set local role service_role;
select set_config('demo_history.started', clock_timestamp()::text, true);
select lives_ok(
  $$select public.reset_demo_business('a1d00000-0000-4000-b000-000000000001')$$,
  'the server resets a demo with history'
);
select diag('The reset with history took '
  || (clock_timestamp() - current_setting('demo_history.started')::timestamptz)::text);
select set_config('demo_history.started', clock_timestamp()::text, true);
select lives_ok(
  $$select public.reset_demo_business('a1d00000-0000-4000-b000-000000000002')$$,
  'and one without'
);
select diag('and without it '
  || (clock_timestamp() - current_setting('demo_history.started')::timestamptz)::text);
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

-- The past shifts.
select is(
  (select array_agg(w.starts_on order by w.starts_on)
   from public.schedule_weeks w
   where w.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and w.starts_on < pg_temp.this_week(w.business_id)
     and w.schedule_published_at is not null),
  (select array_agg(pg_temp.this_week('a1d00000-0000-4000-b000-000000000001') - 7 * k order by k desc)
   from generate_series(1, 8) as k),
  'the eight weeks before this one, published'
);
select is(
  (select count(*) from public.schedule_weeks w
   where w.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and w.starts_on >= pg_temp.this_week(w.business_id)
     and w.schedule_published_at is not null),
  0::bigint,
  'and none from this week on: the restaurant builds its own'
);
-- B, C and D punched Sunday to Thursday but for a weekday each (Sunday,
-- Monday, Tuesday), and no Friday: fridays is false.
select is(
  (select count(*) from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001')),
  (select 8 * count(*)
   from public.business_modules m,
     jsonb_array_elements(m.settings -> 'shifts') as x (value),
     jsonb_array_elements_text(x.value -> 'days') as d (value)
   where m.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and m.module_key = 'scheduling'
     and d.value::integer between 0 and 4),
  'its regular shifts on the days the team punched: here Sunday to Thursday, every week'
);
select is(
  (select count(*) from (
    select s.day, sum(s.needed) as asked
    from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s
    group by s.day
  ) as d
  where d.asked <> least(
    (select sum((x.value ->> 'needed')::integer)
     from public.business_modules m,
       jsonb_array_elements(m.settings -> 'shifts') as x (value),
       jsonb_array_elements_text(x.value -> 'days') as w (value)
     where m.business_id = 'a1d00000-0000-4000-b000-000000000001'
       and m.module_key = 'scheduling'
       and w.value::integer = extract(dow from d.day)::integer),
    (select count(*) from (values (1), (2), (3)) as p (place)
     where extract(dow from d.day)::integer between 0 and 4
       and extract(dow from d.day)::integer <> (p.place - 1) % 5)
  )),
  0::bigint,
  'a day asks what those who worked it can give, or what its shifts need when less'
);
select is(
  (select count(*) from (
    select a.user_id, s.day
    from public.shift_assignments a
    join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = a.shift_id
    group by a.user_id, s.day
    having count(*) > 1
  ) as twice),
  0::bigint,
  'one shift a day each'
);
select is(
  (select count(*) from public.shift_assignments a
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = a.shift_id
   where a.user_id not in (
     'a1d00000-0000-4000-a000-00000000000b',
     'a1d00000-0000-4000-a000-00000000000c',
     'a1d00000-0000-4000-a000-00000000000d'
   )),
  0::bigint,
  'the manager and the workers, never the owner'
);
select is(
  (select count(*) from public.shift_assignments a
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = a.shift_id
   join (values
     ('a1d00000-0000-4000-a000-00000000000b'::uuid, 1),
     ('a1d00000-0000-4000-a000-00000000000c'::uuid, 2),
     ('a1d00000-0000-4000-a000-00000000000d'::uuid, 3)
   ) as p (person, place) on p.person = a.user_id
   where not (extract(dow from s.day)::integer between 0 and 4
       and extract(dow from s.day)::integer <> (p.place - 1) % 5)
     and not exists (
       select 1 from public.shift_swaps w
       where w.shift_id = s.id and w.taken_by = a.user_id
     )),
  0::bigint,
  'nobody on their day off, but who took a shift given away'
);
select ok(
  (select count(*) filter (where c.people = c.needed) > count(*) filter (where c.people < c.needed)
    and count(*) filter (where c.people < c.needed) > 0
   from (
     select s.needed, (select count(*) from public.shift_assignments a where a.shift_id = s.id) as people
     from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s
   ) as c),
  'most shifts filled, a few one short'
);
select ok(
  (select count(*) >= 1
     and count(*) = count(distinct s.week_id)
     and count(*) = count(*) filter (
       where w.status = 'approved'
         and w.decided_by = 'a1d00000-0000-4000-a000-00000000000a'
         and w.shift ->> 'day' = s.day::text
         and s.day = x.starts_on + 1
         and s.day not between pg_temp.paid_first() and pg_temp.paid_last()
     )
   from public.shift_swaps w
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = w.shift_id
   join public.schedule_weeks x on x.id = s.week_id),
  'a shift given away a week at most, on its second day, outside last month, approved by the owner'
);
select is(
  (select count(*) from public.shift_swaps w
   where w.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and (
       not exists (select 1 from public.shift_assignments a
         where a.shift_id = w.shift_id and a.user_id = w.taken_by)
       or exists (select 1 from public.shift_assignments a
         where a.shift_id = w.shift_id and a.user_id = w.requested_by)
     )),
  0::bigint,
  'and the shift is the one who took it'
);
select ok(
  (select count(*) from public.shift_swaps w
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = w.shift_id
   join public.time_entries e
     on e.business_id = w.business_id and e.user_id = w.requested_by
     and pg_temp.local(e.clock_in)::date = s.day) = 0
  and (select count(*) from public.time_breaks b
   join public.time_entries e on e.id = b.entry_id
   where e.business_id = 'a1d00000-0000-4000-b000-000000000001'
     and b.user_id <> e.user_id) = 0,
  'and so is the punch of that day, with its breaks'
);
select is(
  (select count(*) from public.shift_swaps w
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = w.shift_id
   join public.schedule_weeks x on x.id = s.week_id
   where not (
       x.schedule_published_at < w.created_at
       and w.created_at < w.taken_at
       and w.taken_at < w.decided_at
       and w.decided_at < (s.day + s.starts_at) at time zone 'Asia/Jerusalem'
     )
     or extract(dow from pg_temp.local(w.created_at)) = 6
     or extract(dow from pg_temp.local(w.decided_at)) = 6),
  0::bigint,
  'asked after the week was published, taken and approved before the shift, none on a Saturday'
);
select is(
  (select count(*) from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s
   where s.opens_lists_from is distinct from now()),
  0::bigint,
  'their lists count from the reset, so none opens'
);
-- The overlap rule, asked directly: a shift the day before may not run into
-- one of theirs, and may end before it. Sunday's, since nobody has a shift
-- on the Friday or Saturday before.
select ok(
  (select bool_and(
      not private.demo_shift_free(s.business_id, a.user_id, s.day - 1,
        ((s.day - 1) + '20:00'::time) at time zone 'Asia/Jerusalem',
        (s.day + s.starts_at + interval '1 hour') at time zone 'Asia/Jerusalem',
        'Asia/Jerusalem')
      and private.demo_shift_free(s.business_id, a.user_id, s.day - 1,
        ((s.day - 1) + '20:00'::time) at time zone 'Asia/Jerusalem',
        (s.day + s.starts_at - interval '1 hour') at time zone 'Asia/Jerusalem',
        'Asia/Jerusalem'))
   from public.shift_assignments a
   join pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s on s.id = a.shift_id
   where extract(dow from s.day) = 0),
  'a shift may not run into one of theirs the next day, and may end before it'
);
-- A week the business has is left as it is.
create temporary table seeded on commit drop as
select count(*) as shifts from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001');
select lives_ok(
  $$select private.seed_demo_past_shifts('a1d00000-0000-4000-b000-000000000001')$$,
  'seeding the past shifts again'
);
select is(
  (select count(*) from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001')),
  (select shifts from seeded),
  'leaves the weeks it wrote as they are'
);

-- The past orders.
select ok(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001')) >= 400,
  'eight weeks of orders'
);
select ok(
  (select min(pg_temp.local(o.opened_at)::date) between pg_temp.today() - 62 and pg_temp.today() - 56
     and max(pg_temp.local(o.opened_at)::date) <= pg_temp.today() - 2
     and max(o.closed_at) < now()
   from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o),
  'from eight weeks back to the day before yesterday, all closed by now'
);
-- The team punched in by 09:00 and out from 16:00 (the history).
select is(
  (select count(*) from public.order_rounds r
   join pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o on o.id = r.order_id
   where extract(dow from pg_temp.local(r.sent_at))::integer not between 0 and 4
     or extract(hour from pg_temp.local(r.sent_at))::integer not between 9 and 15
     or pg_temp.local(o.closed_at)::time >= '16:00'
     or pg_temp.local(o.closed_at)::date <> pg_temp.local(o.opened_at)::date),
  0::bigint,
  'inside the days and hours the team punched: never on a Friday here, nor a Saturday, all closed before 16:00'
);
select ok(
  (select count(*) filter (where extract(hour from pg_temp.local(r.sent_at)) between 12 and 14)
     > count(*) filter (where extract(hour from pg_temp.local(r.sent_at)) between 9 and 11)
   from public.order_rounds r
   join pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o on o.id = r.order_id),
  'busiest at lunch'
);
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o
   where o.notes_erased_at is null or o.notes_erased_at > now()
     or o.notes_erased_at > o.closed_at + interval '2 days'),
  0::bigint,
  'each marked as an order that old is, so the hourly job never reads it'
);
select is(
  (select count(*) from pg_temp.past_lines('a1d00000-0000-4000-b000-000000000001') x
   join public.order_tickets t on t.id = (x.line).ticket_id
   join public.menu_items i on i.id = (x.line).item_id
   join public.menu_categories c on c.id = i.category_id
   where t.department_id <> c.department_id),
  0::bigint,
  'each dish on its category''s department''s ticket'
);
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o
   where o.opened_by is not null or o.closed_by is not null or o.place_id is null
     or o.day <> private.order_business_day(o.business_id, o.opened_at))
  + (select count(*) from public.order_rounds r
     join pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o on o.id = r.order_id
     where r.sent_by is not null
       or r.body_hash <> encode(sha256(convert_to(r.id::text, 'UTF8')), 'hex'))
  + (select count(*) from public.order_tickets t
     join pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001') o on o.id = t.order_id
     where t.status <> 'served' or t.ready_by is not null or t.served_by is not null),
  0::bigint,
  'at a table on its business day, every ticket served, nobody named, each hash from its round'
);
select is(
  (select count(*) from pg_temp.past_lines('a1d00000-0000-4000-b000-000000000001') x
   join public.menu_items i on i.id = (x.line).item_id
   where (x.line).note is not null or (x.line).allergy
     or exists (
       select 1 from jsonb_array_elements(i.option_groups) as g (value)
       where coalesce((g.value ->> 'min')::integer, 0) >= 1
         and not exists (
           select 1 from jsonb_array_elements((x.line).choices) as c (value)
           where c.value -> 'group' = g.value -> 'id'
         )
     )
     or (x.line).unit_agorot <> private.unit_agorot(
       i.price_agorot, i.option_groups,
       (select coalesce(jsonb_agg(jsonb_build_object('group', c.value -> 'group', 'option', c.value -> 'option')), '[]'::jsonb)
        from jsonb_array_elements((x.line).choices) as c (value))
     )),
  0::bigint,
  'no note, and each dish with the choice it asks for, at its price'
);
select is(
  (select count(*) from public.orders o
   where o.business_id = 'a1d00000-0000-4000-b000-000000000001' and o.status = 'open'),
  3::bigint,
  'the three sample orders wait on the floor as before'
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
select is(
  (select count(*) from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'nor past shifts'
);
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'nor past orders'
);

-- The past orders' own guards, on the twin given the flag: another
-- template, order taking off, and once.
update private.demo_businesses
set definition = definition || '{"history": true}'::jsonb
where business_id = 'a1d00000-0000-4000-b000-000000000002';
update public.businesses set template_key = 'retail'
where id = 'a1d00000-0000-4000-b000-000000000002';
select private.seed_demo_past_orders('a1d00000-0000-4000-b000-000000000002');
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'a demo from another template takes no past orders'
);
update public.businesses set template_key = 'restaurant'
where id = 'a1d00000-0000-4000-b000-000000000002';
update public.business_modules set enabled = false
where business_id = 'a1d00000-0000-4000-b000-000000000002' and module_key = 'order_taking';
select private.seed_demo_past_orders('a1d00000-0000-4000-b000-000000000002');
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000002')),
  0::bigint,
  'nor one with order taking off'
);
update public.business_modules set enabled = true
where business_id = 'a1d00000-0000-4000-b000-000000000002' and module_key = 'order_taking';
select private.seed_demo_past_orders('a1d00000-0000-4000-b000-000000000002');
create temporary table twin on commit drop as
select count(*) as orders from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000002');
select private.seed_demo_past_orders('a1d00000-0000-4000-b000-000000000002');
select ok(
  (select orders from twin) >= 400
    and (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000002'))
      = (select orders from twin),
  'once: called again, it adds none'
);

-- Every reset draws the same pattern.
create temporary table pattern on commit drop as
select pg_temp.local(l.opens_at)::date as day, l.name, l.status, l.late_at is not null as late
from pg_temp.past_lists('a1d00000-0000-4000-b000-000000000001') l;
create temporary table shift_pattern on commit drop as
select s.day, s.name, s.needed,
  (select count(*) from public.shift_assignments a where a.shift_id = s.id) as people
from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s;
create temporary table order_pattern on commit drop as
select pg_temp.local(x.opened_at)::date as day, extract(hour from pg_temp.local(x.opened_at)) as hour,
  (x.line).name, (x.line).quantity
from pg_temp.past_lines('a1d00000-0000-4000-b000-000000000001') x;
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
select bag_eq(
  $$select s.day, s.name, s.needed,
      (select count(*) from public.shift_assignments a where a.shift_id = s.id)
    from pg_temp.past_shifts('a1d00000-0000-4000-b000-000000000001') s$$,
  $$select day, name, needed, people from shift_pattern$$,
  'and the same shifts, as full'
);
select bag_eq(
  $$select pg_temp.local(x.opened_at)::date, extract(hour from pg_temp.local(x.opened_at)),
      (x.line).name, (x.line).quantity
    from pg_temp.past_lines('a1d00000-0000-4000-b000-000000000001') x$$,
  $$select day, hour, name, quantity from order_pattern$$,
  'and the same orders, at the same hours, of the same dishes'
);

-- The hourly job, three days on: the past stays; the samples go, and so does
-- an order closed at the reset or after it, as a visitor's would be.
create temporary table kept on commit drop as
select count(*) as orders from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001');
insert into public.orders (business_id, place_id, day, status, opened_at, closed_at)
select 'a1d00000-0000-4000-b000-000000000001', p.id, pg_temp.today() - 3, 'closed', now() - interval '3 days', now()
from public.order_places p
where p.business_id = 'a1d00000-0000-4000-b000-000000000001' and p.archived_at is null
order by p.position
limit 1;
select private.order_taking_tick(now() + interval '3 days');
select is(
  (select count(*) from pg_temp.past_orders('a1d00000-0000-4000-b000-000000000001')),
  (select orders from kept),
  'the hourly job keeps the past the reset wrote, and lets an order closed since go'
);
select is(
  (select count(*) from public.orders o
   where o.business_id = 'a1d00000-0000-4000-b000-000000000001' and o.status = 'open'),
  0::bigint,
  'and the sample orders, two days after they opened'
);

-- The analytics read them, as the owner (order taking is on).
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
select ok(
  (select sum(c.filled) from public.insights_coverage(
    'a1d00000-0000-4000-b000-000000000001', pg_temp.today() - 56, pg_temp.today() - 2
  ) c) > 0,
  'and the shifts'
);
select ok(
  jsonb_array_length(public.insights_orders('a1d00000-0000-4000-b000-000000000001', pg_temp.today() - 56, pg_temp.today() - 2) -> 'busy') > 0
    and jsonb_array_length(public.insights_orders('a1d00000-0000-4000-b000-000000000001', pg_temp.today() - 56, pg_temp.today() - 2) -> 'dishes') > 0,
  'and the orders taken, when and of what'
);
reset role;

select * from finish();
rollback;
