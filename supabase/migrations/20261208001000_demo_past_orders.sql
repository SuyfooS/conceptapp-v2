-- Analytics A4d: past orders in the hosted demo restaurant
-- (docs/agent/plans/analytics-plan.md; Orel's default of 8 December 2026,
-- accepted on 9 December: "yes, a small step after the clock's busy hours,
-- so the demo shows a full week").
--
-- The analytics' busy grid and dishes (A4b, 20261208000800_insights_orders.sql)
-- read the rounds order taking keeps, and a demo's orders go two days after
-- they opened (20261120000400_order_taking_orders_demo.sql), so the demo
-- restaurant's grid showed two days at most. A demo whose definition says
-- "history": true, opened from the restaurant template with order taking on,
-- now gets, last in its reset, the orders of the eight weeks before this one and of this week
-- up to the day before yesterday, as the history's lists and hours have
-- them (20261208000400_demo_history.sql):
--
--   * Inside the days and hours its team punched (in by 09:00, out from
--     16:00): Sunday to Thursday, tables sitting down from 09:00 until
--     15:00, every order closed by about 15:45. Never on a Friday or a
--     Saturday: the only demo open on Fridays is the shop, which takes no
--     orders. Each hour has its tables, more at lunch and more on a
--     Thursday's lunch, give or take one by a hash of the day and the hour,
--     so every reset draws the same pattern.
--   * Each table at one of the business's places, with a round of one to
--     three dishes and, every other table seated before 14:00, a second of
--     one or two about twenty minutes on; closed within the hour and a half. Dishes by how
--     often a restaurant's are ordered, most of one, some of two, a few of
--     three; with the choice a dish asks for (a side, a doneness, a size),
--     frozen by name and price as public.send_order_round freezes it, and
--     its price with it. Each round's tickets one per department, from the
--     dish's category, served. No note, no allergy, no label: nothing a
--     visitor typed.
--   * Nobody named: who sent, made, served or closed each is left empty, as
--     the hourly job leaves a real business's a month on. A round's hash is
--     made from its id alone, as the job makes an old round's. Each is
--     marked as an order that old is, its notes' two days over
--     (notes_erased_at), so the hourly job never reads it again.
--
-- Written straight into the tables, as the history is: no log rows, so no
-- notifications and nothing sent to anyone. All closed by the end of the day
-- before yesterday, so no floor, kitchen or till shows one, and nobody can
-- open one again (its business day is over). The dishes the floor offers
-- first (public.order_favourites, the last fourteen days) come from them
-- too, as a real restaurant's would, rather than from the three samples. A failure is a warning and the
-- reset goes on. The local seed's demos have no flag, so nothing changes
-- there.
--
-- The hourly job (private.order_taking_tick) now keeps them: a demo
-- business's orders still go two days after they opened, but for those
-- closed before its last reset, which only the reset writes. The sample
-- orders waiting on the floor are open, and an order a visitor opens or
-- closes is open or closed after the reset, so those go as before; the next
-- reset takes the past with everything else.
--
-- New:      private.seed_demo_past_orders(business).
-- Replaced: private.order_taking_tick, 20261120000400_order_taking_orders_demo.sql's,
--           and public.reset_demo_business, 20261208000600_demo_past_shifts.sql's,
--           calling it last. The same signatures, so their grants stay.

------------------------------------------------------------------------------
-- 1. The past orders

create function private.seed_demo_past_orders(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  def jsonb;
  tz text;
  today date;
  week_starts integer;
  first_day date;
  last_day date;
begin
  select d.definition into def
  from private.demo_businesses d
  where d.business_id = business;
  if not coalesce((def ->> 'history')::boolean, false)
    or not exists (
      select 1 from public.businesses b
      where b.id = business and b.template_key = 'restaurant'
    )
    -- Rows nobody could read: the analytics read the orders only with order
    -- taking on, as the history writes hours only with the clock on.
    or not private.module_enabled(business, 'order_taking'::public.module_key)
    -- Once: a reset purges every order first, so a closed one is this.
    or exists (
      select 1 from public.orders o
      where o.business_id = business and o.status = 'closed'
    )
  then
    return;
  end if;

  select b.timezone into tz from public.businesses b where b.id = business;
  if tz is null then
    return;
  end if;
  today := (now() at time zone tz)::date;
  select (m.settings ->> 'weekStartsOn')::integer into week_starts
  from public.business_modules m
  where m.business_id = business and m.module_key = 'scheduling';
  week_starts := coalesce(week_starts, 0);
  -- The history's days: the eight weeks before this one, from the
  -- business's first day of the week, to the day before yesterday.
  first_day := today - ((extract(dow from today)::integer - week_starts + 7) % 7) - 56;
  last_day := today - 2;

  begin
    with menu as (
      -- The dishes a restaurant orders most first; one the menu no longer
      -- has, or has sold out, isn't ordered.
      select i.id, i.name, i.price_agorot, i.option_groups, c.department_id,
        (row_number() over (order by pop.rank) - 1)::integer as k,
        count(*) over ()::integer as n
      from (values
          ('חומוס', 1), ('שניצל', 2), ('לימונדה', 3), ('קפה', 4),
          ('המבורגר', 5), ('בירה מהחבית', 6), ('פוקאצ''ה', 7), ('סלט ירוק', 8),
          ('פסטה', 9), ('מים', 10), ('מלבי', 11), ('עוגת שוקולד', 12)
        ) as pop (name, rank)
      join public.menu_items i
        on i.business_id = business and i.name = pop.name
        and i.archived_at is null and i.available
      join public.menu_categories c
        on c.id = i.category_id and c.business_id = i.business_id
      join public.departments dep
        on dep.id = c.department_id and dep.business_id = c.business_id
        and dep.archived_at is null
    ),
    places as (
      select p.id,
        (row_number() over (order by p.position, p.id) - 1)::integer as k,
        count(*) over ()::integer as n
      from public.order_places p
      where p.business_id = business and p.archived_at is null
    ),
    -- Each hour the team was there, and how many tables sat down in it.
    slots as (
      select x.day, x.hour,
        greatest(0,
          (array[1, 2, 3, 5, 6, 4])[x.hour - 8]
          + case when x.weekday = 4 and x.hour between 12 and 14 then 2 else 0 end
          + (abs(hashtext(x.day::text || ':' || x.hour)::bigint) % 3)::integer - 1
        ) as tables
      from (
        select g::date as day, extract(dow from g)::integer as weekday, h as hour
        from generate_series(first_day::timestamp, last_day::timestamp, interval '1 day') as g
        cross join generate_series(9, 14) as h
      ) as x
      where x.weekday between 0 and 4
    ),
    -- A table's second round, if it has one, and when it closes, carried
    -- here so nothing later looks them up again.
    visits as materialized (
      select gen_random_uuid() as order_id, v.key, v.h,
        v.opened_at, v.rounds, v.second_after,
        v.opened_at
          + case when v.rounds = 2 then v.second_after else interval '0 minutes' end
          + make_interval(mins => (25 + v.h / 11 % 20)::integer) as closed_at,
        (select p.id from places p where p.k = (v.h / 60 % p.n)::integer) as place_id
      from (
        select w.*,
          case when w.h / 1000 % 2 = 0 and w.hour < 14 then 2 else 1 end as rounds,
          make_interval(mins => (20 + w.h / 7 % 15)::integer) as second_after
        from (
          select s.day || ':' || s.hour || ':' || t as key, s.hour,
            abs(hashtext(s.day || ':' || s.hour || ':' || t)::bigint) as h,
            (s.day + make_time(s.hour, 0, 0))::timestamp at time zone tz
              + make_interval(mins => (abs(hashtext(s.day || ':' || s.hour || ':' || t)::bigint) % 60)::integer)
              as opened_at
          from slots s
          cross join lateral generate_series(1, s.tables) as t
        ) as w
      ) as v
    ),
    rounds as materialized (
      select gen_random_uuid() as round_id, v.order_id, r.n as round_no,
        v.key || ':' || r.n as key,
        v.opened_at + case when r.n = 1 then interval '0 minutes' else v.second_after end
          as sent_at
      from visits v
      cross join lateral generate_series(1, v.rounds) as r (n)
    ),
    lines as materialized (
      select ro.round_id, ro.order_id, ro.sent_at, l.n as position,
        m.id as item_id, m.name, m.price_agorot, m.option_groups, m.department_id,
        abs(hashtext(ro.key || ':' || l.n)::bigint) as h
      from rounds ro
      cross join lateral generate_series(
        1,
        case when ro.round_no = 1
          then 1 + (abs(hashtext(ro.key)::bigint) % 3)::integer
          else 1 + (abs(hashtext(ro.key)::bigint) % 2)::integer
        end
      ) as l (n)
      join menu m
        on m.k = floor(
          m.n * power((abs(hashtext(ro.key || ':' || l.n)::bigint) % 10000) / 10000.0, 1.7)
        )::integer
    ),
    -- The choice each group that asks one gets, by the line's hash, frozen
    -- as the send freezes it.
    picked as (
      select li.*,
        coalesce((
          select jsonb_agg(jsonb_build_object('group', g.value -> 'id', 'option', o.value -> 'id')
            order by g.n)
          from jsonb_array_elements(li.option_groups) with ordinality as g (value, n)
          cross join lateral (
            select x.value
            from jsonb_array_elements(g.value -> 'options') with ordinality as x (value, n)
            where x.n = 1 + (li.h / 13 + g.n) % jsonb_array_length(g.value -> 'options')
          ) as o (value)
          where coalesce((g.value ->> 'min')::integer, 0) >= 1
            and jsonb_array_length(g.value -> 'options') > 0
        ), '[]'::jsonb) as picks,
        coalesce((
          select jsonb_agg(
              jsonb_build_object(
                'group', g.value -> 'id',
                'groupName', g.value -> 'name',
                'option', o.value -> 'id',
                'optionName', o.value -> 'name',
                'priceAgorot', o.value -> 'priceAgorot'
              )
              order by g.n
            )
          from jsonb_array_elements(li.option_groups) with ordinality as g (value, n)
          cross join lateral (
            select x.value
            from jsonb_array_elements(g.value -> 'options') with ordinality as x (value, n)
            where x.n = 1 + (li.h / 13 + g.n) % jsonb_array_length(g.value -> 'options')
          ) as o (value)
          where coalesce((g.value ->> 'min')::integer, 0) >= 1
            and jsonb_array_length(g.value -> 'options') > 0
        ), '[]'::jsonb) as frozen,
        case when li.h / 7 % 100 < 8 then 3 when li.h / 7 % 100 < 30 then 2 else 1 end as quantity
      from lines li
    ),
    -- And its price with them, once.
    chosen as materialized (
      select pk.*, private.unit_agorot(pk.price_agorot, pk.option_groups, pk.picks) as unit
      from picked pk
    ),
    tickets as materialized (
      select gen_random_uuid() as ticket_id, c.round_id, c.order_id, c.department_id,
        min(c.sent_at) as sent_at,
        (row_number() over (partition by c.round_id order by min(c.position)) - 1)::smallint
          as position
      from chosen c
      group by c.round_id, c.order_id, c.department_id
    ),
    made_orders as (
      insert into public.orders (
        id, business_id, place_id, day, status, opened_at, closed_at, notes_erased_at
      )
      select v.order_id, business, v.place_id,
        private.order_business_day(business, v.opened_at), 'closed', v.opened_at,
        v.closed_at, least(v.closed_at + interval '2 days', now())
      from visits v
      where v.place_id is not null
        and exists (select 1 from tickets t where t.order_id = v.order_id)
      returning id
    ),
    made_rounds as (
      insert into public.order_rounds (id, business_id, order_id, body_hash, sent_at)
      select r.round_id, business, r.order_id,
        encode(sha256(convert_to(r.round_id::text, 'UTF8')), 'hex'), r.sent_at
      from rounds r
      where r.order_id in (select m.id from made_orders m)
        and exists (select 1 from tickets t where t.round_id = r.round_id)
      returning id
    ),
    made_tickets as (
      insert into public.order_tickets (
        id, business_id, order_id, round_id, department_id, status,
        kitchen_seen_at, ready_at, prepared_at, served_at, position
      )
      select t.ticket_id, business, t.order_id, t.round_id, t.department_id, 'served',
        t.sent_at + interval '1 minute',
        t.sent_at + make_interval(mins => (4 + abs(hashtext(t.round_id::text)::bigint) % 10)::integer),
        t.sent_at + make_interval(mins => (4 + abs(hashtext(t.round_id::text)::bigint) % 10)::integer),
        t.sent_at + make_interval(mins => (6 + abs(hashtext(t.round_id::text)::bigint) % 10)::integer),
        t.position
      from tickets t
      where t.round_id in (select m.id from made_rounds m)
      returning id
    )
    insert into public.order_lines (
      business_id, ticket_id, item_id, name, unit_agorot, choices, quantity, position
    )
    select business, t.ticket_id, c.item_id, c.name,
      coalesce(c.unit, c.price_agorot),
      case when c.unit is null then '[]'::jsonb else c.frozen end,
      c.quantity,
      (row_number() over (partition by t.ticket_id order by c.position) - 1)::smallint
    from chosen c
    join tickets t on t.round_id = c.round_id and t.department_id = c.department_id
    where t.ticket_id in (select m.id from made_tickets m);

    perform private.bump_order_version(business);
  exception when others then
    raise warning 'The demo''s past orders were not written: %', sqlstate;
  end;
end;
$$;

revoke execute on function private.seed_demo_past_orders(uuid)
  from public, anon, authenticated, service_role;

------------------------------------------------------------------------------
-- 2. The hourly job: 20261120000400_order_taking_orders_demo.sql's, keeping
-- the past a demo's reset wrote.

-- Erases what is kept only for a while, and returns how many rows it
-- touched. A demo business is left alone while a reset holds it (skip
-- locked), so the two never wait on each other.
create or replace function private.order_taking_tick(at_time timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  touched integer := 0;
  step integer;
  erased uuid[];
  changed uuid[];
  demo uuid;
  kept_since timestamptz := at_time - interval '30 days';
begin
  -- Notes and labels, of real businesses: a demo's orders go whole below.
  -- Each order is marked once its two days pass (notes_erased_at), whatever
  -- it had (a takeaway whose label was cleared still has the round that
  -- named it), so an hour reads only the orders not marked yet
  -- (orders_unerased_idx; the open ones as their own branch,
  -- orders_open_idx), never every order ever kept. A round or a label added
  -- to an open order takes its mark away (public.send_order_round,
  -- public.set_order_label), so they go in turn. The orders first, then
  -- their lines, as every write locks them.
  with due as (
    update public.orders o
    set takeaway_label = null, notes_erased_at = at_time
    where not exists (
        select 1 from private.demo_businesses d where d.business_id = o.business_id
      )
      and (
        (
          o.notes_erased_at is null
          and o.status <> 'open'
          and coalesce(o.closed_at, o.cancelled_at) < at_time - interval '2 days'
        )
        or (
          o.status = 'open'
          and o.notes_erased_at is null
          and (
            select max(r.sent_at) from public.order_rounds r
            where r.order_id = o.id and r.business_id = o.business_id
          ) < at_time - interval '2 days'
        )
      )
    returning o.id, o.business_id
  )
  select coalesce(array_agg(due.id), '{}'::uuid[]),
    coalesce(array_agg(distinct due.business_id), '{}'::uuid[])
  into erased, changed
  from due;
  touched := touched + cardinality(erased);

  -- One of those orders may have a round sent within the two days: an open
  -- one, sent while this waited on its lock (it shows only now, and none
  -- comes after: this holds them until it commits), or a closed or cancelled
  -- one, closed at a moment before its last round's (the close began first
  -- and waited on the send's lock, or the server's clocks are a little
  -- apart). Its order loses the mark again, to be marked once that round's
  -- two days pass, and the two steps below leave the round's lines and its
  -- hash alone, so its notes reach the kitchen and its retry still goes
  -- through until then. What was due when this looked goes all the same.
  update public.orders o
  set notes_erased_at = null
  where o.id = any (erased)
    and exists (
      select 1 from public.order_rounds r
      where r.order_id = o.id
        and r.business_id = o.business_id
        and r.sent_at >= at_time - interval '2 days'
    );

  update public.order_lines l
  set note = null, note_erased_at = at_time
  from public.order_tickets t
  join public.order_rounds r on r.id = t.round_id and r.business_id = t.business_id
  where t.id = l.ticket_id
    and t.business_id = l.business_id
    and t.order_id = any (erased)
    and r.sent_at < at_time - interval '2 days'
    and l.note is not null;
  get diagnostics step = row_count;
  touched := touched + step;

  -- Their rounds' body hashes were made with those notes and that label in
  -- them: from now on each is made from its round's id alone, so no erased
  -- note or name can be confirmed by hashing a guess. A phone's retry comes
  -- within minutes, never two days on.
  update public.order_rounds r
  set body_hash = encode(sha256(convert_to(r.id::text, 'UTF8')), 'hex')
  where r.order_id = any (erased)
    and r.sent_at < at_time - interval '2 days'
    and r.body_hash <> encode(sha256(convert_to(r.id::text, 'UTF8')), 'hex');
  get diagnostics step = row_count;
  touched := touched + step;

  -- Who sent a round, after 30 days.
  with forgotten as (
    update public.order_rounds r
    set sent_by = null
    where r.sent_by is not null and r.sent_at < kept_since
    returning r.business_id
  )
  select changed || coalesce(array_agg(distinct forgotten.business_id), '{}'::uuid[]),
    touched + count(*)::integer
  into changed, touched
  from forgotten;

  -- And whoever did anything else to an order, 30 days after they did it:
  -- opened, moved, opened again, closed or cancelled it, called, made ready
  -- or served a ticket, took back, cancelled or gave a line on the house. So
  -- nothing kept builds a person's sales over time. Of real businesses, as
  -- the notes; the orders, then their tickets, then their lines.
  with forgotten as (
    update public.orders o
    set opened_by = case when o.opened_at < kept_since then null else o.opened_by end,
      closed_by = case when o.closed_at < kept_since then null else o.closed_by end,
      reopened_by = case when o.reopened_at < kept_since then null else o.reopened_by end,
      moved_by = case when o.moved_at < kept_since then null else o.moved_by end,
      cancelled_by = case when o.cancelled_at < kept_since then null else o.cancelled_by end
    where not exists (
        select 1 from private.demo_businesses d where d.business_id = o.business_id
      )
      and (
        (o.opened_by is not null and o.opened_at < kept_since)
        or (o.closed_by is not null and o.closed_at < kept_since)
        or (o.reopened_by is not null and o.reopened_at < kept_since)
        or (o.moved_by is not null and o.moved_at < kept_since)
        or (o.cancelled_by is not null and o.cancelled_at < kept_since)
      )
    returning o.business_id
  )
  select changed || coalesce(array_agg(distinct forgotten.business_id), '{}'::uuid[]),
    touched + count(*)::integer
  into changed, touched
  from forgotten;

  with forgotten as (
    update public.order_tickets t
    set fired_by = case when t.fired_at < kept_since then null else t.fired_by end,
      ready_by = case when t.ready_at < kept_since then null else t.ready_by end,
      served_by = case when t.served_at < kept_since then null else t.served_by end
    where not exists (
        select 1 from private.demo_businesses d where d.business_id = t.business_id
      )
      and (
        (t.fired_by is not null and t.fired_at < kept_since)
        or (t.ready_by is not null and t.ready_at < kept_since)
        or (t.served_by is not null and t.served_at < kept_since)
      )
    returning t.business_id
  )
  select changed || coalesce(array_agg(distinct forgotten.business_id), '{}'::uuid[]),
    touched + count(*)::integer
  into changed, touched
  from forgotten;

  with forgotten as (
    update public.order_lines l
    set taken_back_by = case when l.taken_back_at < kept_since then null else l.taken_back_by end,
      cancelled_by = case when l.cancelled_at < kept_since then null else l.cancelled_by end,
      comped_by = case when l.comped_at < kept_since then null else l.comped_by end
    where not exists (
        select 1 from private.demo_businesses d where d.business_id = l.business_id
      )
      and (
        (l.taken_back_by is not null and l.taken_back_at < kept_since)
        or (l.cancelled_by is not null and l.cancelled_at < kept_since)
        or (l.comped_by is not null and l.comped_at < kept_since)
      )
    returning l.business_id
  )
  select changed || coalesce(array_agg(distinct forgotten.business_id), '{}'::uuid[]),
    touched + count(*)::integer
  into changed, touched
  from forgotten;

  -- A demo business's orders, two days after they opened, but for those
  -- closed before its last reset: the past the reset wrote
  -- (private.seed_demo_past_orders), which nobody can open again. The sample
  -- orders are open, and what a visitor opens or closes is after the reset.
  for demo in select d.business_id from private.demo_businesses d order by d.business_id
  loop
    perform 1 from public.businesses b where b.id = demo for no key update skip locked;
    if found then
      delete from public.orders o
      where o.business_id = demo and o.opened_at < at_time - interval '2 days'
        and not coalesce(
          o.status = 'closed'
            and o.closed_at < (
              select d.reset_at from private.demo_businesses d where d.business_id = demo
            ),
          false
        );
      get diagnostics step = row_count;
      if step > 0 then
        touched := touched + step;
        changed := changed || demo;
      end if;
    end if;
  end loop;

  delete from private.order_day_counters c
  where c.day < (at_time at time zone 'UTC')::date - 2;
  get diagnostics step = row_count;
  touched := touched + step;

  perform private.bump_order_version(x.business_id)
  from (select distinct unnest(changed) as business_id) x;
  return touched;
end;
$$;


------------------------------------------------------------------------------
-- 3. The reset: 20261208000600_demo_past_shifts.sql's, with the past orders
-- last.

create or replace function public.reset_demo_business(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  def jsonb;
begin
  select d.definition into def
  from private.demo_businesses d
  where d.business_id = business
  for update;
  if not found then
    raise exception 'Not a demo business: %', business using errcode = 'P0002';
  end if;

  -- Lock the business before the purge: a write already under way for it (a
  -- visitor's clock-in, anything that logs) finishes first, so the purge sees
  -- its rows, and a new one waits for the reset. The restrict keys then never
  -- meet a row the purge missed.
  perform 1 from public.businesses b where b.id = business for update;

  perform private.purge_business_records(business);
  delete from public.businesses b where b.id = business;

  insert into public.businesses (id, slug, name, accent, address, shabbat_city)
  values (
    business, def ->> 'slug', def ->> 'name', def ->> 'accent',
    def ->> 'address', def ->> 'shabbat_city'
  );
  perform public.apply_template(business, def ->> 'template');

  insert into public.memberships (business_id, user_id, role)
  select business, person.user_id, person.role
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text)
  join public.profiles p on p.id = person.user_id;

  insert into public.department_members (department_id, business_id, user_id)
  select distinct dep.id, business, person.user_id
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text, departments text[])
  join public.memberships m on m.business_id = business and m.user_id = person.user_id
  cross join lateral unnest(coalesce(person.departments, '{}'::text[])) as wanted (key)
  join public.departments dep
    on dep.business_id = business and dep.key = wanted.key and dep.archived_at is null;

  update public.profiles p
  set full_name = person.name, locale = 'he', avatar_path = null,
    bio = null, cover = null, address_form = null
  from jsonb_to_recordset(def -> 'people')
    as person (user_id uuid, role public.member_role, name text)
  where p.id = person.user_id;

  update private.demo_businesses d
  set reset_at = now()
  where d.business_id = business;

  if coalesce((def ->> 'renews')::boolean, false) then
    perform private.renew_demo_schedule(business);
  end if;

  perform private.seed_demo_lists(business);
  perform private.seed_demo_pay(business);
  perform private.seed_demo_chat(business);
  perform private.seed_demo_order_taking(business);
  perform private.seed_demo_orders(business);
  perform private.seed_demo_files(business);
  perform private.seed_demo_history(business);
  perform private.seed_demo_past_shifts(business);
  perform private.seed_demo_past_orders(business);
end;
$$;

