-- The register's day at its two ends (docs/agent/plans/register-plan.md, R2b):
-- the cash the drawer opens with, counted by whoever stands at it, and a day
-- nobody closed.
--
-- * public.set_register_opening: today's opening cash. Whoever sells says it
--   once, before the day's first payment; after either, only whoever runs the
--   register, until the day closes: it moves what the drawer should hold, so
--   it could hide cash taken from it. It names what its screen showed
--   (`seen_opening`, null when nobody had counted), so a sheet left open
--   writes over no one's count. Each change is in the log with what it was. A
--   day nobody counted opens with the setting, as before.
-- * public.register_day also answers `openingAgorot`, `openingSet`,
--   `asksOpening` (whether the reader is to count it) and, for
--   whoever runs the register, `leftOpen`: the last day before today with
--   money in it, when nobody closed it. close_register_day takes that day
--   already.

alter table public.register_days
  add column opening_set_at timestamptz,
  add column opening_set_by uuid references public.profiles (id) on delete set null,
  add constraint register_days_opening_set_check
    check (opening_set_by is null or opening_set_at is not null);
create index register_days_opening_set_by_idx on public.register_days (opening_set_by);

create function public.set_register_opening(
  actor uuid,
  business uuid,
  on_day date,
  opening integer,
  seen_opening integer,
  at_time timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored public.register_days%rowtype;
begin
  perform private.require_register(business, actor, 'register.view');
  if opening is null or opening not between 0 and 500000 then
    raise exception 'Not a sum counted' using errcode = '22023', hint = 'amount';
  end if;
  perform private.lock_register(business);
  if on_day is distinct from private.register_today(business, at_time) then
    raise exception 'That day is over' using errcode = '55000', hint = 'day';
  end if;
  perform private.start_register_day(business, at_time);
  select d.* into stored from public.register_days d
  where d.business_id = business and d.day = on_day for update;
  -- Sent again.
  if stored.opening_set_at is not null and stored.opening_agorot = opening then
    return;
  end if;
  if stored.closed_at is not null then
    raise exception 'The day is closed' using errcode = '55000', hint = 'day_closed';
  end if;
  if (case when stored.opening_set_at is null then null else stored.opening_agorot end)
    is distinct from seen_opening
  then
    raise exception 'Someone counted it meanwhile' using errcode = '55000', hint = 'changed';
  end if;
  if not private.holds_perm(business, actor, 'register.edit') and (
    stored.opening_set_at is not null
    or exists (
      select 1 from public.register_payments p
      where p.business_id = business and p.day = on_day
    )
  ) then
    raise exception 'That needs register.edit' using errcode = '42501';
  end if;
  update public.register_days d
  set opening_agorot = opening, opening_set_at = at_time, opening_set_by = actor
  where d.business_id = business and d.day = on_day;
  insert into public.audit_log (business_id, actor_id, action, details)
  values (business, actor, 'register.day.opening', jsonb_build_object(
    'day', on_day, 'openingAgorot', opening, 'previousAgorot', stored.opening_agorot
  ));
end;
$$;
revoke execute on function public.set_register_opening(uuid, uuid, date, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_register_opening(uuid, uuid, date, integer, integer, timestamptz)
  to service_role;

-- 20261227000200_register.sql's, with the opening and the day left open.
create or replace function public.register_day(business uuid, on_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  reader constant text := private.register_reader(business);
  today constant date := private.register_today(business, now());
  shown constant date := coalesce(on_day, today);
begin
  if shown <> today and reader <> 'edit' then
    raise exception 'Past days are for whoever runs the register' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'day', shown,
    'today', today,
    'closedAt', (
      select d.closed_at from public.register_days d
      where d.business_id = business and d.day = shown
    ),
    -- What the drawer opened with, and whether someone counted it.
    'openingAgorot', coalesce(
      (
        select d.opening_agorot from public.register_days d
        where d.business_id = business and d.day = shown
      ),
      private.register_opening(business)
    ),
    'openingSet', exists (
      select 1 from public.register_days d
      where d.business_id = business and d.day = shown and d.opening_set_at is not null
    ),
    'asksOpening', shown = today and not exists (
      select 1 from public.register_days d
      where d.business_id = business and d.day = shown
        and (d.opening_set_at is not null or d.closed_at is not null)
    ) and (
      reader = 'edit' or not exists (
        select 1 from public.register_payments p
        where p.business_id = business and p.day = shown
      )
    ),
    -- The last day before today with money in it, when nobody closed it.
    'leftOpen', case when reader = 'edit' and shown = today then (
      select case when last.closed_at is null
        then private.register_day_sums(business, last.day, last.day) -> 0 end
      from (
        select d.day, d.closed_at from public.register_days d
        where d.business_id = business and d.day < today
          and exists (
            select 1 from public.register_payments p
            where p.business_id = d.business_id and p.day = d.day
          )
        order by d.day desc
        limit 1
      ) last
    ) end,
    'sums', case when reader = 'edit'
      then private.register_day_sums(business, shown, shown) -> 0 end,
    'open', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'customer', s.customer, 'totalAgorot', s.total_agorot,
        'leftAgorot', s.total_agorot - private.register_taken(s.id),
        'openedAt', s.opened_at
      ) order by s.opened_at desc, s.id), '[]'::jsonb)
      from public.register_sales s
      where s.business_id = business and s.status = 'open'
    ),
    'sales', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'number', s.number, 'customer', s.customer,
        'totalAgorot', s.total_agorot, 'paidAt', s.paid_at, 'refundedAt', s.refunded_at,
        'methods', (
          select jsonb_agg(distinct p.method)
          from public.register_payments p
          where p.sale_id = s.id and p.reverses is null
            and not exists (
              select 1 from public.register_payments r
              where r.reverses = p.id and r.kind = 'cancel'
            )
        )
      ) order by s.number desc), '[]'::jsonb)
      from (
        select x.* from public.register_sales x
        where x.business_id = business and x.day = shown
        order by x.number desc
        limit 1000
      ) s
    )
  );
end;
$$;
