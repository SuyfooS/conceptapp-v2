-- Analytics A4a (docs/agent/plans/analytics-plan.md, section 3.3): order
-- taking's card, the database alone. One more read, as those before it
-- (20261208000200_insights.sql, 20261208000500_insights_coverage.sql):
--
--   insights_orders  for a window of business days, one JSON object:
--                      dayEnds  when the business day ends (order taking's
--                               dayEndsAt, 05:00 unless set), so a grid of
--                               hours can start there
--                      days     per business day with something sent: the
--                               rounds and the quantity sent
--                      busy     per weekday of the business day (0 Sunday)
--                               and local hour: the same two
--                      dishes   per item: the lines and the quantity sent,
--                               the most first, by the item's name now
--
-- What counts: a round of an order not cancelled, with at least one line
-- that stayed (not taken back, not cancelled; a line on the house stayed:
-- it was made and served), and of it only the lines that stayed. A business
-- day is the order's own (orders.day, private.order_business_day), so a round
-- sent at 01:00 after a Saturday evening is Saturday's, at hour 1.
--
-- Who reads it: private.insights_window with order taking and its key
-- order_taking.edit, which already runs every order, cancels and gives on
-- the house, and reads the service log, line by line: insights.view and
-- order_taking.edit there (a view session as a role holding both included),
-- analytics and order taking on; else 42501. A window backwards or past 93
-- days: 22023. Taking orders alone doesn't open it: a waiter sees the floor
-- and their own rounds, not the business's (a default put to Orel on the
-- decisions page, 8 December 2026).
--
-- Counts only: no person (sent_by is never read), no money (no price is
-- read), no note. The item's id goes with its name, as the menu gives both
-- to everyone on the staff. No table, policy or index changes: the orders
-- by orders_business_day_idx, their rounds by order_rounds_order_idx, the
-- tickets by order_tickets_round_idx, the lines by order_lines_ticket_idx.
-- One JSON object, as insights_list_orders: PostgREST cuts a function's rows
-- at 1,000, and a menu of a few hundred items over 93 days could pass it with
-- the grid beside it.

create function public.insights_orders(business uuid, start_day date, end_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz constant text :=
    private.insights_window(business, 'order_taking', 'order_taking.edit', start_day, end_day);
  result jsonb;
begin
  with kept as (
    select o.day,
      r.id as round_id,
      extract(hour from r.sent_at at time zone tz)::integer as hour,
      l.item_id,
      l.quantity
    from public.orders o
    join public.order_rounds r
      on r.order_id = o.id
      and r.business_id = o.business_id
    join public.order_tickets t
      on t.round_id = r.id
      and t.business_id = r.business_id
    join public.order_lines l
      on l.ticket_id = t.id
      and l.business_id = t.business_id
    where o.business_id = business
      and o.day between start_day and end_day
      and o.status <> 'cancelled'
      and l.taken_back_at is null
      and l.cancelled_at is null
  ),
  per_day as (
    select k.day, count(distinct k.round_id) as rounds, sum(k.quantity) as quantity
    from kept k
    group by k.day
  ),
  per_hour as (
    select extract(dow from k.day)::integer as weekday,
      k.hour,
      count(distinct k.round_id) as rounds,
      sum(k.quantity) as quantity
    from kept k
    group by 1, 2
  ),
  per_item as (
    select k.item_id, count(*) as lines, sum(k.quantity) as quantity
    from kept k
    group by k.item_id
  )
  select jsonb_build_object(
    'dayEnds', to_char(private.order_day_ends(business), 'HH24:MI'),
    'days', (
      select coalesce(jsonb_agg(
        jsonb_build_object('day', d.day, 'rounds', d.rounds, 'quantity', d.quantity)
        order by d.day
      ), '[]'::jsonb)
      from per_day d
    ),
    'busy', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'weekday', h.weekday, 'hour', h.hour, 'rounds', h.rounds, 'quantity', h.quantity
        )
        order by h.weekday, h.hour
      ), '[]'::jsonb)
      from per_hour h
    ),
    'dishes', (
      select coalesce(jsonb_agg(
        jsonb_build_object('item', i.id, 'name', i.name, 'lines', p.lines, 'quantity', p.quantity)
        order by p.quantity desc, i.name, i.id
      ), '[]'::jsonb)
      from per_item p
      join public.menu_items i
        on i.id = p.item_id
        and i.business_id = business
    )
  )
  into result;
  return result;
end;
$$;

-- Signed-in callers alone, as the other reads.
revoke execute on function public.insights_orders(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.insights_orders(uuid, date, date)
  to authenticated;
