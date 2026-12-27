-- The register ("קופה"), part 2 of 2 (R1 of docs/agent/plans/register-plan.md;
-- Orel, 27 December 2026): what a business sells, how it was paid, what was
-- given back and how each day closed. The database alone: no screen calls any
-- of it yet, and the module is off everywhere, the demos included.
--
--   not a tax document  nothing here charges a card or makes a receipt: both
--               need a licensed provider (the plan's R4). Until one is
--               connected no real business sells through it. A payment by card
--               is only what the seller says the terminal took, and no card
--               detail is ever kept.
--   the keys    register.view works the register: builds a sale, takes its
--               payments and reads the day. register.edit runs it: refunds,
--               cancels a payment or a saved sale, closes and reopens the
--               day, and reads its sums and past days. Managers by default;
--               the owner gives a worker or a named role the first alone.
--   a sale      saved whole by the device's own key, open until its payments
--               come to its total. Each line's name, price and choices are
--               frozen when it is added, from the business's own menu, never
--               from what the device says. The total is counted here, as
--               @domain/register counts it.
--   the ledger  register_payments only grows. A payment taken is a row above
--               zero; one cancelled or refunded is another row under zero,
--               naming the row it takes back, on the day it happened. So a day
--               that was closed never changes, and a sum is a plain sum.
--   once        a sale and a payment are keyed by the device: the same press
--               twice, or a retry after the connection fell, writes one row
--               and gets the same answer. Every write takes the business's row
--               first, so two tablets never race over a number or a total.
--   the day     ends when it said it would as it began: changing the setting
--               moves the next day, never money onto a day that is over.
--   closing     what the drawer should hold (what it opened with, and the
--               day's cash) beside what was counted. A closed day takes no
--               money until it is reopened, the same day only.
--   privacy     a customer's name and a sale's note go 90 days after; the log
--               never holds either.
--
-- RLS is on with no policy and no grant, not even to the server role, as for
-- the orders: only the functions below write or read these tables, and none
-- deletes a sale, a payment or a closed day.
--
-- Errors: P0002 unknown or not yours; 42501 not yours to do, hint 'off' (the
-- module); 22023 a shape, hint 'customer' (the business asks for a name),
-- 'unavailable', 'choices', 'price' (it changed: the item as the detail) or
-- 'amount'; 23505 hint 'key'; 55000 hint 'changed', 'started', 'paid',
-- 'cancelled', 'not_paid', 'day_closed' or 'day'; 54000 over a cap.

------------------------------------------------------------------------------
-- 1. The module, off everywhere, and its keys

insert into public.business_modules (business_id, module_key, enabled)
select b.id, 'register'::public.module_key, false from public.businesses b
on conflict (business_id, module_key) do nothing;

-- 20261220000200_assistant.sql's list, with the register.
alter table public.permission_keys
  drop constraint permission_keys_area_check,
  add constraint permission_keys_area_check check (
    area in (
      'scheduling', 'time_clock', 'lists', 'chat', 'order_taking', 'team', 'manage',
      'reservations', 'storefront', 'employee_files', 'insights', 'assistant', 'register'
    )
  );

-- modules/register/manifest.ts declares the same
-- (modules/permissions.db.test.ts keeps the two equal).
insert into public.permission_keys (key, module_key, area, default_roles, by_owner, requires, settable)
values
  ('register.view', 'register', 'register', '{manager}'::public.member_role[], false, null, true),
  ('register.edit', 'register', 'register', '{manager}'::public.member_role[], false, 'register.view', true);

-- 20261117000500_order_taking_menu.sql's, with the register.
create or replace function private.settings_perm(module public.module_key)
returns text
language sql
stable
set search_path = ''
as $$
  select case module::text
    when 'scheduling' then 'schedule.edit'::text
    when 'time_clock' then 'clock.edit'::text
    when 'lists' then 'lists.manage'::text
    when 'chat' then 'chat.moderate'::text
    when 'order_taking' then 'order_taking.edit'::text
    when 'register' then 'register.edit'::text
  end
$$;

-- 20261117000500_order_taking_menu.sql's, with the register.
create or replace function private.log_perm(what text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when what ~ '^clock\.' then 'clock.edit'::text
    when what ~ '^(schedule|swap|availability)\.' then 'schedule.edit'::text
    when what ~ '^lists\.' then 'lists.manage'::text
    when what ~ '^(invite|member|team|profile)\.' then 'team.view'::text
    when what ~ '^chat\.' then 'chat.moderate'::text
    when what ~ '^(menu|order)\.' then 'order_taking.edit'::text
    when what ~ '^register\.' then 'register.edit'::text
    when what ~ '^(module|business|departments|wording|role|permission|view_as)\.'
      then 'manage.view'::text
  end
$$;

------------------------------------------------------------------------------
-- 2. The settings

-- As modules/register/manifest.ts defaults them (settings.db.test.ts keeps
-- the two equal), and what the business stored over them. The readers below
-- take a stored value the manifest wouldn't as its default.
create function private.register_settings(business uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'customerName', 'always'::text,
      'openingCash', 0,
      'dayEndsAt', '05:00'::text,
      'vatExempt', false
    )
    || coalesce(
      (
        select bm.settings
        from public.business_modules bm
        where bm.business_id = business and bm.module_key = 'register'
      ),
      '{}'::jsonb
    )
$$;

-- A bill ends with its customer's name, with no way past it.
create function private.register_needs_name(business uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.register_settings(business) ->> 'customerName' not in ('ask', 'never'), true
  )
$$;

-- What the drawer opens with, in agorot: whole shekels, 0 to 5,000.
create function private.register_opening(business uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when jsonb_typeof(s.value) = 'number' and s.value #>> '{}'::text[] ~ '^[0-9]{1,4}$'
      and (s.value #>> '{}'::text[])::integer <= 5000
      then (s.value #>> '{}'::text[])::integer * 100
    else 0
  end
  from (select private.register_settings(business) -> 'openingCash' as value) s
$$;

-- How long after midnight the register's day ends.
create function private.register_day_ends(business uuid)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.value ->> 'dayEndsAt' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      then (s.value ->> 'dayEndsAt')::time - time '00:00'
    else interval '5 hours'
  end
  from (select private.register_settings(business) as value) s
$$;

-- The day `at_time` falls on by the settings: its date in the business's
-- clock, the day before until dayEndsAt (as private.order_business_day).
create function private.register_business_day(business uuid, at_time timestamptz)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select ((at_time at time zone b.timezone) - private.register_day_ends(business))::date
  from public.businesses b
  where b.id = business
$$;

-- The VAT inside the business's prices on a day, in percent: the country's
-- (vatPercentOn in @domain/register, its twin), or none for a business that
-- charges none.
create function private.register_vat(business uuid, on_day date)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when private.register_settings(business) -> 'vatExempt' = 'true'::jsonb then 0
    when on_day < date '2025-01-01' then 17
    else 18
  end
$$;

------------------------------------------------------------------------------
-- 3. The tables

-- A register's day: its running number, what the drawer opened with, and how
-- it closed.
create table public.register_days (
  business_id uuid not null references public.businesses (id) on delete cascade,
  day date not null,
  last_number integer not null default 0 check (last_number >= 0),
  opening_agorot integer not null check (opening_agorot between 0 and 500000),
  -- When it ends, set as it starts: a change of the setting never moves a day
  -- that already began.
  ends_at timestamptz not null,
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  -- As it closed: what the drawer should have held, and what was counted.
  expected_agorot bigint,
  counted_agorot integer check (counted_agorot between 0 and 100000000),
  primary key (business_id, day),
  check (num_nonnulls(closed_at, expected_agorot, counted_agorot) in (0, 3)),
  check (closed_by is null or closed_at is not null)
);
create index register_days_closed_by_idx on public.register_days (closed_by);

-- A sale: a bill saved open, then paid, or cancelled before any payment.
create table public.register_sales (
  -- The key the device made.
  id uuid primary key,
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind text not null check (kind in ('here', 'pickup', 'phone', 'delivery')),
  -- Moved by every save, so a device never saves over another's.
  revision integer not null default 1 check (revision > 0),
  -- The last save's lines, kind, guests and discount, for a retry; never the
  -- name or the note.
  body_hash text not null check (body_hash ~ '^[0-9a-f]{64}$'),
  customer text
    check (
      char_length(customer) between 1 and 40
      and customer = btrim(customer) and customer !~ '[[:cntrl:]]'
    ),
  note text
    check (char_length(note) between 1 and 120 and note = btrim(note) and note !~ '[[:cntrl:]]'),
  guests smallint not null default 1 check (guests between 1 and 99),
  discount_percent smallint not null default 0 check (discount_percent between 0 and 100),
  -- After the discount, VAT included.
  total_agorot integer not null check (total_agorot between 1 and 100000000),
  status text not null default 'open' check (status in ('open', 'paid', 'cancelled')),
  opened_at timestamptz not null,
  opened_by uuid references public.profiles (id) on delete set null,
  -- Given as its payments came to its total.
  day date,
  number integer check (number > 0),
  paid_at timestamptz,
  vat_percent smallint check (vat_percent between 0 and 30),
  vat_agorot integer check (vat_agorot >= 0),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  refunded_at timestamptz,
  refunded_by uuid references public.profiles (id) on delete set null,
  refund_reason text check (refund_reason in ('returned', 'mistake', 'complaint', 'other')),
  -- When the nightly job took its name and note.
  erased_at timestamptz,
  unique (id, business_id),
  unique (business_id, day, number),
  foreign key (business_id, day) references public.register_days (business_id, day)
    deferrable initially deferred,
  check (num_nonnulls(day, number, paid_at, vat_percent, vat_agorot) in (0, 5)),
  check ((status = 'paid') = (paid_at is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check ((refunded_at is null) = (refund_reason is null)),
  check (refunded_at is null or status = 'paid'),
  check (cancelled_by is null or cancelled_at is not null),
  check (refunded_by is null or refunded_at is not null)
);
create index register_sales_open_idx on public.register_sales (business_id, opened_at) where status = 'open';
create index register_sales_opened_idx on public.register_sales (business_id, opened_at);
create index register_sales_unerased_idx on public.register_sales (opened_at)
  where erased_at is null and (customer is not null or note is not null);
create index register_sales_opened_by_idx on public.register_sales (opened_by);
create index register_sales_cancelled_by_idx on public.register_sales (cancelled_by);
create index register_sales_refunded_by_idx on public.register_sales (refunded_by);

-- A line of a sale, as it was when it was added.
create table public.register_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sale_id uuid not null,
  position smallint not null check (position between 0 and 99),
  -- The menu's item, or none for one typed at the register.
  item_id uuid,
  name text not null check (
    char_length(name) between 1 and 60 and name = btrim(name) and name !~ '[[:cntrl:]]'
  ),
  -- Each {group, groupName, option, optionName, priceAgorot}, as an order's.
  choices jsonb not null default '[]'::jsonb check (jsonb_typeof(choices) = 'array'),
  -- For one, with its choices, VAT included.
  unit_agorot integer not null check (unit_agorot between 0 and 1100000),
  quantity smallint not null check (quantity between 1 and 99),
  foreign key (sale_id, business_id)
    references public.register_sales (id, business_id) on delete cascade,
  -- Items are archived, never deleted: checked at commit.
  foreign key (item_id, business_id)
    references public.menu_items (id, business_id) deferrable initially deferred
);
create index register_lines_sale_idx on public.register_lines (sale_id, business_id, position);
create index register_lines_item_idx on public.register_lines (item_id, business_id);
create index register_lines_business_idx on public.register_lines (business_id);

-- The ledger: money in, and the same money back out.
create table public.register_payments (
  -- A payment's is the key the device made; a row taking one back has its own.
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  sale_id uuid not null,
  day date not null,
  -- A payment, one cancelled before its sale was whole, or one given back.
  kind text not null default 'payment' check (kind in ('payment', 'cancel', 'refund')),
  method text not null check (method in ('cash', 'card', 'meal', 'app', 'transfer', 'other')),
  -- Under zero on a row that takes another back.
  amount_agorot integer not null check (amount_agorot <> 0),
  -- Cash handed over; the amount itself for anything else.
  received_agorot integer check (received_agorot between 1 and 10000000),
  reverses uuid unique,
  at timestamptz not null,
  taken_by uuid references public.profiles (id) on delete set null,
  unique (id, sale_id),
  foreign key (sale_id, business_id)
    references public.register_sales (id, business_id) on delete cascade,
  foreign key (reverses, sale_id)
    references public.register_payments (id, sale_id) deferrable initially deferred,
  foreign key (business_id, day) references public.register_days (business_id, day)
    deferrable initially deferred,
  check ((amount_agorot < 0) = (reverses is not null)),
  check ((kind = 'payment') = (reverses is null)),
  check ((reverses is null) = (received_agorot is not null)),
  check (received_agorot is null or received_agorot >= amount_agorot),
  check (method = 'cash' or received_agorot is null or received_agorot = amount_agorot)
);
create index register_payments_day_idx on public.register_payments (business_id, day);
create index register_payments_sale_idx on public.register_payments (sale_id, business_id);
create index register_payments_reverses_idx on public.register_payments (reverses, sale_id);
create index register_payments_taken_by_idx on public.register_payments (taken_by);

alter table public.register_days enable row level security;
alter table public.register_sales enable row level security;
alter table public.register_lines enable row level security;
alter table public.register_payments enable row level security;
revoke all on public.register_days, public.register_sales, public.register_lines,
  public.register_payments
  from public, anon, authenticated, service_role;

comment on table public.register_days is
  'A register''s day: its running sale number, what the drawer opened with, and how it closed. Read and written only through the register functions.';
comment on table public.register_sales is
  'A sale at the register, keyed by the device: open until its payments come to its total. Not a receipt or a tax document. Its customer''s name and note go after 90 days. Read and written only through the register functions; none deletes one.';
comment on table public.register_lines is
  'A line of a sale: the name, unit price in agorot and choices frozen as it was added. Read and written only through the register functions.';
comment on table public.register_payments is
  'The register''s ledger: a payment above zero, and the row that cancels or refunds it under zero, each on the day it happened. Never changed or deleted. Holds no card details.';

------------------------------------------------------------------------------
-- 4. Helpers

-- Refuses `actor` unless they are a member there, the module is on and they
-- hold `needed`. Never a view session: it has no membership.
create function private.require_register(business uuid, actor uuid, needed text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.memberships m
    where m.business_id = business and m.user_id = actor and m.active
  ) then
    raise exception 'Unknown register' using errcode = 'P0002';
  end if;
  if not private.module_enabled(business, 'register') then
    raise exception 'The register is off for this business' using errcode = '42501', hint = 'off';
  end if;
  if not private.holds_perm(business, actor, needed) then
    raise exception 'That needs %', needed using errcode = '42501';
  end if;
end;
$$;

-- One write of a business's register at a time: a number, a total and a
-- day's close never race.
create function private.lock_register(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.businesses b where b.id = business for no key update;
  if not found then
    raise exception 'Unknown register' using errcode = 'P0002';
  end if;
end;
$$;

-- The register's day at `at_time`: the latest one started, while it hasn't
-- ended; else a new one, never before a day already kept. So changing when the
-- day ends moves the next day only, and no sale lands on a day that is over.
create function private.register_today(business uuid, at_time timestamptz)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when d.ends_at > at_time then d.day
        else greatest(d.day + 1, private.register_business_day(business, at_time))
      end
      from public.register_days d
      where d.business_id = business
      order by d.day desc
      limit 1
    ),
    private.register_business_day(business, at_time)
  )
$$;

-- That day, with its row started if it wasn't.
create function private.start_register_day(business uuid, at_time timestamptz)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := private.register_today(business, at_time);
begin
  insert into public.register_days as d (business_id, day, opening_agorot, ends_at)
  select business, today, private.register_opening(business),
    ((today + 1)::timestamp + private.register_day_ends(business)) at time zone b.timezone
  from public.businesses b
  where b.id = business
  on conflict (business_id, day) do nothing;
  return today;
end;
$$;

-- The same, for money: refused once the day is closed.
create function private.open_register_day(business uuid, at_time timestamptz)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  today constant date := private.start_register_day(business, at_time);
begin
  if exists (
    select 1 from public.register_days d
    where d.business_id = business and d.day = today and d.closed_at is not null
  ) then
    raise exception 'The day is closed' using errcode = '55000', hint = 'day_closed';
  end if;
  return today;
end;
$$;

create function private.register_taken(sale uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_agorot), 0)::bigint
  from public.register_payments p where p.sale_id = sale
$$;

-- What the drawer should hold on a day: what it opened with, and its cash.
create function private.register_drawer(business uuid, on_day date)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select d.opening_agorot + coalesce(
    (
      select sum(p.amount_agorot)
      from public.register_payments p
      where p.business_id = d.business_id and p.day = d.day and p.method = 'cash'
    ), 0)
  from public.register_days d
  where d.business_id = business and d.day = on_day
$$;

-- A sale as every write answers it and the read shows it, with no one's name
-- but its customer's.
create function private.register_sale_answer(sale uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'kind', s.kind,
    'revision', s.revision,
    'status', s.status,
    'customer', s.customer,
    'note', s.note,
    'guests', s.guests,
    'discountPercent', s.discount_percent,
    'totalAgorot', s.total_agorot,
    'leftAgorot', case when s.status = 'open'
      then s.total_agorot - private.register_taken(s.id) else 0 end,
    'openedAt', s.opened_at,
    'day', s.day,
    'number', s.number,
    'paidAt', s.paid_at,
    'vatPercent', s.vat_percent,
    'vatAgorot', s.vat_agorot,
    'refundedAt', s.refunded_at,
    'refundReason', s.refund_reason,
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id,
        'item', l.item_id,
        'name', l.name,
        'choices', l.choices,
        'unitAgorot', l.unit_agorot,
        'quantity', l.quantity
      ) order by l.position), '[]'::jsonb)
      from public.register_lines l where l.sale_id = s.id
    ),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id,
        'method', p.method,
        'amountAgorot', p.amount_agorot,
        'receivedAgorot', p.received_agorot,
        'at', p.at,
        'reversed', exists (
          select 1 from public.register_payments r where r.reverses = p.id
        )
      ) order by p.at, p.id), '[]'::jsonb)
      from public.register_payments p
      where p.sale_id = s.id and p.reverses is null
    )
  )
  from public.register_sales s
  where s.id = sale
$$;

-- The business of a sale, for a write that names the sale alone.
create function private.register_sale_business(sale uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.business_id from public.register_sales s where s.id = sale
$$;

------------------------------------------------------------------------------
-- 5. A sale

-- Saves a sale of `business`, keyed `sale_key` by the device, whole: `body`
-- is {kind, customer?, note?, guests?, discount?, lines}, its 1 to 100 lines
-- each one of
--   {line, quantity}                          a line it already has, as frozen
--   {item, quantity, unitAgorot, choices?}    the menu's: the price is the
--                                             menu's, and `unitAgorot` what
--                                             the device showed (hint 'price')
--   {name, quantity, unitAgorot}              typed at the register
-- `seen_revision` is the one the device last had, 0 for a new sale: another
-- device's save since is refused (hint 'changed'), and the same save again
-- answers as it did. Once a payment was taken its bill stands ('started').
create function public.save_register_sale(
  actor uuid,
  business uuid,
  sale_key uuid,
  seen_revision integer,
  body jsonb,
  at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry jsonb;
  pick jsonb;
  picks jsonb;
  prepared jsonb := '[]'::jsonb;
  canonical jsonb := '[]'::jsonb;
  stored public.register_sales%rowtype;
  kept public.register_lines%rowtype;
  item_row public.menu_items%rowtype;
  sale_kind text;
  sale_customer text;
  sale_note text;
  sale_guests integer;
  sale_discount integer;
  given_hash text;
  line_ref uuid;
  line_item uuid;
  line_name text;
  line_unit integer;
  line_quantity integer;
  item_unit integer;
  frozen jsonb;
  gross bigint := 0::bigint;
begin
  perform private.require_register(business, actor, 'register.view');
  if sale_key is null or seen_revision is null or seen_revision < 0 then
    raise exception 'A sale has its key and revision' using errcode = '22023';
  end if;
  if jsonb_typeof(body) is distinct from 'object' then
    raise exception 'A sale must be an object' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_object_keys(body) as k (field)
    where k.field not in ('kind', 'customer', 'note', 'guests', 'discount', 'lines')
  ) then
    raise exception 'Not a field a sale has' using errcode = '22023';
  end if;
  sale_kind := private.json_text(body -> 'kind', 10, 'The kind');
  if sale_kind is null or sale_kind not in ('here', 'pickup', 'phone', 'delivery') then
    raise exception 'Not a kind of sale' using errcode = '22023';
  end if;
  sale_customer := private.json_text(body -> 'customer', 40, 'The name');
  sale_note := private.json_text(body -> 'note', 120, 'The note');
  if sale_customer ~ '[[:cntrl:]]' or sale_note ~ '[[:cntrl:]]' then
    raise exception 'A name and a note are one line of text' using errcode = '22023';
  end if;
  sale_guests := coalesce(private.json_int(body -> 'guests', 1, 99, 'The guests'), 1);
  sale_discount := coalesce(private.json_int(body -> 'discount', 0, 20, 'The discount'), 0);
  if sale_discount % 5 <> 0 then
    raise exception 'Not a discount offered' using errcode = '22023';
  end if;
  if sale_customer is null and private.register_needs_name(business) then
    raise exception 'This business asks who a sale is for'
      using errcode = '22023', hint = 'customer';
  end if;
  if jsonb_typeof(body -> 'lines') is distinct from 'array' then
    raise exception 'Lines must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(body -> 'lines') = 0 then
    raise exception 'A sale has a line at least' using errcode = '22023';
  end if;
  if jsonb_array_length(body -> 'lines') > 100 then
    raise exception 'A sale has at most 100 lines' using errcode = '54000';
  end if;

  -- The lines, in their canonical form.
  for entry in select e.value from jsonb_array_elements(body -> 'lines') as e (value)
  loop
    if jsonb_typeof(entry) <> 'object' then
      raise exception 'A line must be an object' using errcode = '22023';
    end if;
    line_quantity := private.json_int(entry -> 'quantity', 1, 99, 'The quantity');
    if line_quantity is null then
      raise exception 'A line needs its quantity' using errcode = '22023';
    end if;
    line_ref := private.json_uuid(entry -> 'line', 'The line');
    line_item := private.json_uuid(entry -> 'item', 'The item');
    line_name := private.json_text(entry -> 'name', 60, 'The name');
    line_unit := private.json_int(entry -> 'unitAgorot', 0, 1100000, 'The price');
    if num_nonnulls(line_ref, line_item, line_name) <> 1
      or (line_ref is null) <> (line_unit is not null)
      or (line_item is null and entry ? 'choices')
      or exists (
        select 1 from jsonb_object_keys(entry) as k (field)
        where k.field not in ('line', 'item', 'name', 'quantity', 'unitAgorot', 'choices')
      )
    then
      raise exception 'A line is one kept, one of the menu''s or one typed' using errcode = '22023';
    end if;
    if line_name ~ '[[:cntrl:]]' then
      raise exception 'An item''s name is one line of text' using errcode = '22023';
    end if;
    picks := '[]'::jsonb;
    if entry ? 'choices' then
      if jsonb_typeof(entry -> 'choices') <> 'array' then
        raise exception 'Choices must be a list' using errcode = '22023';
      end if;
      for pick in select p.value from jsonb_array_elements(entry -> 'choices') as p (value)
      loop
        if jsonb_typeof(pick -> 'group') is distinct from 'string'
          or jsonb_typeof(pick -> 'option') is distinct from 'string'
        then
          raise exception 'A choice is a group and an option' using errcode = '22023';
        end if;
        picks := picks || jsonb_build_array(
          jsonb_build_object('group', pick -> 'group', 'option', pick -> 'option')
        );
      end loop;
    end if;
    canonical := canonical || jsonb_build_array(jsonb_build_object(
      'line', line_ref, 'item', line_item, 'name', line_name, 'unit', line_unit,
      'quantity', line_quantity, 'choices', picks
    ));
  end loop;
  given_hash := encode(sha256(convert_to(
    jsonb_build_array(sale_kind, sale_guests, sale_discount, canonical)::text, 'UTF8'
  )), 'hex');

  perform private.lock_register(business);
  select s.* into stored from public.register_sales s where s.id = sale_key for update;
  if found then
    if stored.business_id <> business then
      raise exception 'That key is another sale''s' using errcode = '23505', hint = 'key';
    end if;
    -- The same save again: its answer as the sale is now.
    if stored.revision = seen_revision + 1
      and stored.body_hash = given_hash
      and stored.customer is not distinct from sale_customer
      and stored.note is not distinct from sale_note
    then
      return private.register_sale_answer(sale_key);
    end if;
    if stored.status <> 'open' then
      raise exception 'That sale is over' using errcode = '55000', hint = stored.status;
    end if;
    if stored.revision <> seen_revision then
      raise exception 'The sale changed on another device'
        using errcode = '55000', hint = 'changed';
    end if;
    if private.register_taken(sale_key) <> 0 then
      raise exception 'A payment was already taken' using errcode = '55000', hint = 'started';
    end if;
  else
    if seen_revision <> 0 then
      raise exception 'Unknown sale' using errcode = 'P0002';
    end if;
    if (
      select count(*) from public.register_sales s
      where s.business_id = business and s.status = 'open'
    ) >= 500 then
      raise exception 'A register keeps at most 500 open sales' using errcode = '54000';
    end if;
    if exists (select 1 from private.demo_businesses d where d.business_id = business)
      and (
        select count(*) from public.register_sales s
        where s.business_id = business and s.opened_at > at_time - interval '1 hour'
      ) >= 300
    then
      raise exception 'The demo takes 300 sales an hour' using errcode = '54000';
    end if;
  end if;

  -- Each line as it is kept: frozen already, or frozen now.
  for entry in select e.value from jsonb_array_elements(canonical) as e (value)
  loop
    line_quantity := (entry ->> 'quantity')::integer;
    if entry ->> 'line' is not null then
      select l.* into kept from public.register_lines l
      where l.id = (entry ->> 'line')::uuid and l.sale_id = sale_key;
      if not found then
        raise exception 'Unknown line' using errcode = 'P0002';
      end if;
      if exists (
        select 1 from jsonb_array_elements(prepared) as e (value)
        where e.value ->> 'id' = entry ->> 'line'
      ) then
        raise exception 'A line is kept once' using errcode = '22023';
      end if;
      item_unit := kept.unit_agorot;
      frozen := jsonb_build_object(
        'id', kept.id, 'item', kept.item_id, 'name', kept.name, 'choices', kept.choices
      );
    elsif entry ->> 'item' is not null then
      select i.* into item_row
      from public.menu_items i
      join public.menu_categories c on c.id = i.category_id and c.business_id = i.business_id
      where i.id = (entry ->> 'item')::uuid
        and i.business_id = business
        and i.archived_at is null and c.archived_at is null and i.available;
      if not found then
        raise exception 'That item can''t be sold now'
          using errcode = '22023', hint = 'unavailable', detail = entry ->> 'item';
      end if;
      item_unit := private.unit_agorot(
        item_row.price_agorot, item_row.option_groups, entry -> 'choices'
      );
      if item_unit is null then
        raise exception 'Those choices don''t fit the item'
          using errcode = '22023', hint = 'choices', detail = entry ->> 'item';
      end if;
      if item_unit <> (entry ->> 'unit')::integer or item_unit > 1100000 then
        raise exception 'The price changed'
          using errcode = '22023', hint = 'price', detail = entry ->> 'item';
      end if;
      frozen := jsonb_build_object(
        'id', gen_random_uuid(), 'item', item_row.id, 'name', item_row.name,
        'choices', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'group', g.value -> 'id',
            'groupName', g.value -> 'name',
            'option', o.value -> 'id',
            'optionName', o.value -> 'name',
            'priceAgorot', o.value -> 'priceAgorot'
          ) order by g.n, o.n), '[]'::jsonb)
          from jsonb_array_elements(item_row.option_groups) with ordinality as g (value, n)
          cross join lateral jsonb_array_elements(g.value -> 'options')
            with ordinality as o (value, n)
          where exists (
            select 1 from jsonb_array_elements(entry -> 'choices') as p (value)
            where p.value -> 'group' = g.value -> 'id' and p.value -> 'option' = o.value -> 'id'
          )
        )
      );
    else
      item_unit := (entry ->> 'unit')::integer;
      frozen := jsonb_build_object(
        'id', gen_random_uuid(), 'item', null, 'name', entry ->> 'name', 'choices', '[]'::jsonb
      );
    end if;
    gross := gross + item_unit::bigint * line_quantity;
    prepared := prepared
      || jsonb_build_array(frozen || jsonb_build_object('unit', item_unit, 'quantity', line_quantity));
  end loop;
  -- The discount, rounded once, on the whole of it (discountAgorot in
  -- @domain/register).
  gross := gross - round(gross::numeric * sale_discount / 100)::bigint;
  if gross <= 0 then
    raise exception 'A sale comes to more than nothing' using errcode = '22023', hint = 'amount';
  end if;
  if gross > 100000000 then
    raise exception 'A sale comes to at most 1,000,000.00' using errcode = '54000';
  end if;

  if stored.id is null then
    insert into public.register_sales (
      id, business_id, kind, body_hash, customer, note, guests, discount_percent,
      total_agorot, opened_at, opened_by
    )
    values (
      sale_key, business, sale_kind, given_hash, sale_customer, sale_note, sale_guests,
      sale_discount, gross::integer, at_time, actor
    );
  else
    -- A saved bill made smaller is in the log, by whom: whoever only sells
    -- cancels no sale, so they don't empty one unseen either.
    if gross < stored.total_agorot then
      insert into public.audit_log (business_id, actor_id, action, details)
      values (business, actor, 'register.sale.reduce', jsonb_build_object(
        'sale', sale_key, 'wasAgorot', stored.total_agorot, 'totalAgorot', gross
      ));
    end if;
    update public.register_sales s
    set kind = sale_kind, revision = s.revision + 1, body_hash = given_hash,
      customer = sale_customer, note = sale_note, guests = sale_guests,
      discount_percent = sale_discount, total_agorot = gross::integer, erased_at = null
    where s.id = sale_key;
    delete from public.register_lines l where l.sale_id = sale_key;
  end if;
  insert into public.register_lines (
    id, business_id, sale_id, position, item_id, name, choices, unit_agorot, quantity
  )
  select (e.value ->> 'id')::uuid, business, sale_key, (e.n - 1)::smallint,
    (e.value ->> 'item')::uuid, e.value ->> 'name', e.value -> 'choices',
    (e.value ->> 'unit')::integer, (e.value ->> 'quantity')::smallint
  from jsonb_array_elements(prepared) with ordinality as e (value, n);

  return private.register_sale_answer(sale_key);
end;
$$;

-- Cancels a saved sale no payment stands on. Once: again changes nothing.
create function public.cancel_register_sale(
  actor uuid, sale uuid, at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business constant uuid := private.register_sale_business(sale);
  stored public.register_sales%rowtype;
begin
  perform private.require_register(business, actor, 'register.edit');
  perform private.lock_register(business);
  select s.* into stored from public.register_sales s where s.id = sale for update;
  if not found then
    raise exception 'Unknown sale' using errcode = 'P0002';
  end if;
  if stored.status = 'paid' then
    raise exception 'A paid sale is refunded' using errcode = '55000', hint = 'paid';
  end if;
  if stored.status = 'open' then
    if private.register_taken(sale) <> 0 then
      raise exception 'A payment was already taken' using errcode = '55000', hint = 'started';
    end if;
    update public.register_sales s
    set status = 'cancelled', cancelled_at = at_time, cancelled_by = actor
    where s.id = sale;
    insert into public.audit_log (business_id, actor_id, action, details)
    values (business, actor, 'register.sale.cancel', jsonb_build_object(
      'sale', sale, 'kind', stored.kind, 'totalAgorot', stored.total_agorot
    ));
  end if;
  return private.register_sale_answer(sale);
end;
$$;

------------------------------------------------------------------------------
-- 6. Money in, and back

-- Takes a payment toward an open sale, keyed `payment_key` by the device: the
-- same press again changes nothing and answers the same. `seen_total` is the
-- total the seller was shown. The payment that brings the sale to its total
-- closes it: its number of the day, and the VAT inside it.
create function public.take_register_payment(
  actor uuid,
  sale uuid,
  payment_key uuid,
  seen_total integer,
  pay_method text,
  amount integer,
  received integer,
  at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business constant uuid := private.register_sale_business(sale);
  stored public.register_sales%rowtype;
  taken public.register_payments%rowtype;
  today date;
  still_left bigint;
  vat integer;
  next_number integer;
begin
  perform private.require_register(business, actor, 'register.view');
  if payment_key is null or pay_method is null or pay_method not in ('cash', 'card', 'meal', 'app', 'transfer', 'other') then
    raise exception 'A payment has its key and a way to pay' using errcode = '22023';
  end if;
  if amount is null or received is null or amount <= 0 or received < amount
    or received > 10000000 or (pay_method <> 'cash' and received <> amount)
  then
    raise exception 'Not a sum that pays' using errcode = '22023', hint = 'amount';
  end if;
  perform private.lock_register(business);
  select s.* into stored from public.register_sales s where s.id = sale for update;
  if not found then
    raise exception 'Unknown sale' using errcode = 'P0002';
  end if;
  select p.* into taken from public.register_payments p where p.id = payment_key;
  if found then
    if taken.sale_id <> sale or taken.method <> pay_method or taken.amount_agorot <> amount
      or taken.received_agorot is distinct from received
    then
      raise exception 'That key is another payment''s' using errcode = '23505', hint = 'key';
    end if;
    return private.register_sale_answer(sale);
  end if;
  if stored.status <> 'open' then
    raise exception 'That sale is over' using errcode = '55000', hint = stored.status;
  end if;
  if stored.total_agorot is distinct from seen_total then
    raise exception 'The sale changed on another device' using errcode = '55000', hint = 'changed';
  end if;
  still_left := stored.total_agorot - private.register_taken(sale) - amount;
  if still_left < 0 then
    raise exception 'More than is left to pay' using errcode = '22023', hint = 'amount';
  end if;
  if (select count(*) from public.register_payments p where p.sale_id = sale) >= 100 then
    raise exception 'A sale has at most 100 payments' using errcode = '54000';
  end if;
  today := private.open_register_day(business, at_time);
  insert into public.register_payments (
    id, business_id, sale_id, day, method, amount_agorot, received_agorot, at, taken_by
  )
  values (payment_key, business, sale, today, pay_method, amount, received, at_time, actor);
  if still_left = 0 then
    update public.register_days d
    set last_number = d.last_number + 1
    where d.business_id = business and d.day = today
    returning d.last_number into next_number;
    vat := private.register_vat(business, today);
    update public.register_sales s
    set status = 'paid', day = today, number = next_number, paid_at = at_time,
      vat_percent = vat,
      -- vatInside in @domain/register.
      vat_agorot = round(s.total_agorot::numeric * vat / (100 + vat))::integer
    where s.id = sale;
  end if;
  return private.register_sale_answer(sale);
end;
$$;

-- Takes back a payment of a sale still open (the wrong way to pay, a card
-- that was refused after all). Once: again changes nothing.
create function public.cancel_register_payment(
  actor uuid, payment uuid, at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  taken public.register_payments%rowtype;
  stored public.register_sales%rowtype;
  today date;
begin
  select p.* into taken from public.register_payments p
  where p.id = payment and p.reverses is null;
  perform private.require_register(taken.business_id, actor, 'register.edit');
  perform private.lock_register(taken.business_id);
  select s.* into stored from public.register_sales s where s.id = taken.sale_id for update;
  if not found then
    raise exception 'Unknown sale' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.register_payments p where p.reverses = payment) then
    return private.register_sale_answer(stored.id);
  end if;
  if stored.status <> 'open' then
    raise exception 'A paid sale is refunded' using errcode = '55000', hint = stored.status;
  end if;
  today := private.open_register_day(stored.business_id, at_time);
  insert into public.register_payments (
    business_id, sale_id, day, kind, method, amount_agorot, reverses, at, taken_by
  )
  values (
    stored.business_id, stored.id, today, 'cancel', taken.method, -taken.amount_agorot, payment,
    at_time, actor
  );
  insert into public.audit_log (business_id, actor_id, action, details)
  values (stored.business_id, actor, 'register.payment.cancel', jsonb_build_object(
    'sale', stored.id, 'method', taken.method, 'amountAgorot', taken.amount_agorot
  ));
  return private.register_sale_answer(stored.id);
end;
$$;

-- Refunds a paid sale whole, each payment the way it came, on the day it is
-- given back. Once: again changes nothing.
create function public.refund_register_sale(
  actor uuid, sale uuid, reason text, at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business constant uuid := private.register_sale_business(sale);
  stored public.register_sales%rowtype;
  today date;
begin
  perform private.require_register(business, actor, 'register.edit');
  if reason is null or reason not in ('returned', 'mistake', 'complaint', 'other') then
    raise exception 'A refund says why' using errcode = '22023';
  end if;
  perform private.lock_register(business);
  select s.* into stored from public.register_sales s where s.id = sale for update;
  if not found then
    raise exception 'Unknown sale' using errcode = 'P0002';
  end if;
  if stored.status <> 'paid' then
    raise exception 'Only a paid sale is refunded' using errcode = '55000', hint = 'not_paid';
  end if;
  if stored.refunded_at is not null then
    return private.register_sale_answer(sale);
  end if;
  today := private.open_register_day(business, at_time);
  insert into public.register_payments (
    business_id, sale_id, day, kind, method, amount_agorot, reverses, at, taken_by
  )
  select business, sale, today, 'refund', p.method, -p.amount_agorot, p.id, at_time, actor
  from public.register_payments p
  where p.sale_id = sale
    and p.reverses is null
    and not exists (select 1 from public.register_payments r where r.reverses = p.id);
  update public.register_sales s
  set refunded_at = at_time, refunded_by = actor, refund_reason = reason
  where s.id = sale;
  insert into public.audit_log (business_id, actor_id, action, details)
  values (business, actor, 'register.refund', jsonb_build_object(
    'sale', sale, 'number', stored.number, 'day', stored.day,
    'totalAgorot', stored.total_agorot, 'reason', reason
  ));
  return private.register_sale_answer(sale);
end;
$$;

------------------------------------------------------------------------------
-- 7. The day

-- Closes a register's day, today's or one left open, with the cash counted in
-- its drawer. `seen_drawer` is what the screen said it should hold: money
-- taken since is refused (hint 'changed'), so it never shows as a gap. The
-- same count again changes nothing.
create function public.close_register_day(
  actor uuid,
  business uuid,
  on_day date,
  counted integer,
  seen_drawer bigint,
  at_time timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored public.register_days%rowtype;
  should_hold bigint;
begin
  perform private.require_register(business, actor, 'register.edit');
  if counted is null or counted not between 0 and 100000000 then
    raise exception 'Not a sum counted' using errcode = '22023', hint = 'amount';
  end if;
  perform private.lock_register(business);
  if on_day = private.register_today(business, at_time) then
    perform private.start_register_day(business, at_time);
  end if;
  select d.* into stored from public.register_days d
  where d.business_id = business and d.day = on_day for update;
  if not found then
    raise exception 'Unknown day' using errcode = 'P0002';
  end if;
  if stored.closed_at is not null then
    if stored.counted_agorot <> counted then
      raise exception 'The day is closed' using errcode = '55000', hint = 'day_closed';
    end if;
  else
    should_hold := private.register_drawer(business, on_day);
    if should_hold is distinct from seen_drawer then
      raise exception 'Money moved since the count' using errcode = '55000', hint = 'changed';
    end if;
    update public.register_days d
    set closed_at = at_time, closed_by = actor, expected_agorot = should_hold,
      counted_agorot = counted
    where d.business_id = business and d.day = on_day;
    insert into public.audit_log (business_id, actor_id, action, details)
    values (business, actor, 'register.day.close', jsonb_build_object(
      'day', on_day, 'expectedAgorot', should_hold, 'countedAgorot', counted
    ));
  end if;
  return (
    select jsonb_build_object(
      'day', d.day, 'closedAt', d.closed_at,
      'expectedAgorot', d.expected_agorot, 'countedAgorot', d.counted_agorot
    )
    from public.register_days d where d.business_id = business and d.day = on_day
  );
end;
$$;

-- Opens a day closed today again; a day that is over stays as it closed.
create function public.reopen_register_day(
  actor uuid, business uuid, on_day date, at_time timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored public.register_days%rowtype;
begin
  perform private.require_register(business, actor, 'register.edit');
  perform private.lock_register(business);
  select d.* into stored from public.register_days d
  where d.business_id = business and d.day = on_day for update;
  if not found then
    raise exception 'Unknown day' using errcode = 'P0002';
  end if;
  if on_day <> private.register_today(business, at_time) then
    raise exception 'That day is over' using errcode = '55000', hint = 'day';
  end if;
  if stored.closed_at is null then
    return;
  end if;
  update public.register_days d
  set closed_at = null, closed_by = null, expected_agorot = null, counted_agorot = null
  where d.business_id = business and d.day = on_day;
  insert into public.audit_log (business_id, actor_id, action, details)
  values (business, actor, 'register.day.reopen', jsonb_build_object(
    'day', on_day, 'countedAgorot', stored.counted_agorot
  ));
end;
$$;

------------------------------------------------------------------------------
-- 8. The reads, with the person's own session

-- Whether the reader runs the register ('edit') or works it ('view'), a view
-- session as a role included; refuses anyone else.
create function private.register_reader(business uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if business is null
    or not private.module_enabled(business, 'register')
    or business not in (select private.businesses_holding('register.view'))
  then
    raise exception 'Unknown register' using errcode = 'P0002';
  end if;
  return case
    when business in (select private.businesses_holding('register.edit')) then 'edit' else 'view'
  end;
end;
$$;

-- Each day from `start_day` to `end_day` that has a row, newest first: what
-- came in less what went back that day, by method, and how it closed.
create function private.register_day_sums(business uuid, start_day date, end_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', d.day,
    'byMethod', coalesce(m.by_method, '{}'::jsonb),
    'refunded', coalesce(r.refunded, 0),
    'count', coalesce(c.sales, 0),
    'deliveries', coalesce(c.deliveries, 0),
    'deliveriesAgorot', coalesce(c.deliveries_agorot, 0),
    'openingAgorot', d.opening_agorot,
    'drawerAgorot', d.opening_agorot + coalesce(m.cash, 0),
    'closedAt', d.closed_at,
    'countedAgorot', d.counted_agorot,
    'gap', d.counted_agorot - d.expected_agorot
  ) order by d.day desc), '[]'::jsonb)
  from public.register_days d
  left join lateral (
    select jsonb_object_agg(x.method, x.agorot) as by_method,
      sum(x.agorot) filter (where x.method = 'cash') as cash
    from (
      select p.method, sum(p.amount_agorot) as agorot
      from public.register_payments p
      where p.business_id = d.business_id and p.day = d.day
      group by p.method
    ) x
  ) m on true
  -- What was given back that day. A payment cancelled before its sale was
  -- whole was never a sale, so it isn't counted.
  left join lateral (
    select -sum(p.amount_agorot) as refunded
    from public.register_payments p
    where p.business_id = d.business_id and p.day = d.day and p.kind = 'refund'
  ) r on true
  left join lateral (
    select count(*) as sales,
      count(*) filter (where s.kind = 'delivery') as deliveries,
      coalesce(sum(s.total_agorot) filter (where s.kind = 'delivery'), 0) as deliveries_agorot
    from public.register_sales s
    where s.business_id = d.business_id and s.day = d.day
      -- One given back the same day never counted; one given back later still
      -- counts here, so a day that is over stays as it was.
      and not exists (
        select 1 from public.register_payments p
        where p.sale_id = s.id and p.day = d.day and p.kind = 'refund'
      )
  ) c on true
  where d.business_id = business and d.day between start_day and end_day
$$;

-- The register's day: today's, or `on_day` for whoever runs it. Its paid
-- sales, newest first (at most 1,000), the sales still open whatever their
-- day, and, for whoever runs it alone, its sums.
create function public.register_day(business uuid, on_day date default null)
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

-- A sale whole: an open one or today's for whoever works the register, any of
-- the business's for whoever runs it.
create function public.register_sale(sale uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  business constant uuid := private.register_sale_business(sale);
  reader constant text := private.register_reader(business);
begin
  if reader <> 'edit' and not exists (
    select 1 from public.register_sales s
    where s.id = sale
      and (s.status = 'open' or s.day = private.register_today(business, now()))
  ) then
    raise exception 'Unknown sale' using errcode = 'P0002';
  end if;
  return private.register_sale_answer(sale);
end;
$$;

-- The sums of up to 93 days, for whoever runs the register.
create function public.register_report(business uuid, start_day date, end_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.register_reader(business) <> 'edit' then
    raise exception 'Reports are for whoever runs the register' using errcode = '42501';
  end if;
  if start_day is null or end_day is null or end_day < start_day or end_day - start_day > 92 then
    raise exception 'A window of 1 to 93 days' using errcode = '22023';
  end if;
  return private.register_day_sums(business, start_day, end_day);
end;
$$;

------------------------------------------------------------------------------
-- 9. The nightly job: names and notes go after 90 days

create function private.clean_register(at_time timestamptz default now())
returns void
language sql
security definer
set search_path = ''
as $$
  update public.register_sales s
  set customer = null, note = null, erased_at = at_time
  where s.erased_at is null
    and (s.customer is not null or s.note is not null)
    and s.opened_at < at_time - interval '90 days'
$$;

select cron.schedule('register', '27 3 * * *', $$select private.clean_register()$$);

------------------------------------------------------------------------------
-- 10. Saving the settings

-- 20261126000400_employee_files_settings.sql's, with a branch for the
-- register: each field a value the manifest offers (22023), and whether the
-- business charges VAT an owner's and the team's (42501).
create or replace function public.set_module_settings(
  actor uuid,
  business uuid,
  module public.module_key,
  patch jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  old jsonb;
  on_team boolean;
  owner_or_team boolean;
  needed text;
begin
  if not private.can_edit_settings(business, actor) then
    raise exception 'Managers, owners and the team only' using errcode = '42501';
  end if;

  needed := private.settings_perm(module);
  if needed is not null
    and not exists (select 1 from public.platform_staff s where s.user_id = actor)
    and not private.holds_perm(business, actor, needed)
  then
    raise exception 'These settings need % too', needed
      using errcode = '42501', hint = 'module', detail = needed;
  end if;

  if jsonb_typeof(patch) is distinct from 'object' then
    raise exception 'Settings must be an object' using errcode = '22023';
  end if;

  if module = 'time_clock' then
    on_team := exists (select 1 from public.platform_staff s where s.user_id = actor);
    owner_or_team := on_team or private.is_active_owner(business, actor);

    if patch ?| array['requirePunchCode', 'codeDisplay'] and not owner_or_team then
      raise exception 'Only an owner or the team changes the punch code' using errcode = '42501';
    end if;
    if patch ?| array['workWeek', 'shortDay', 'restStart', 'restStartTime', 'workersSeeEstimate']
      and not owner_or_team then
      raise exception 'Only an owner or the team changes the pay rules' using errcode = '42501';
    end if;
    if patch ? 'payEstimate' and not on_team then
      raise exception 'Only the team switches the pay estimate' using errcode = '42501';
    end if;

    if (patch ? 'requirePunchCode'
        and jsonb_typeof(patch -> 'requirePunchCode') is distinct from 'boolean')
      or (patch ? 'codeDisplay'
        and (patch -> 'codeDisplay') not in ('"station"'::jsonb, '"manager"'::jsonb, '"both"'::jsonb))
    then
      raise exception 'Not a punch code setting' using errcode = '22023';
    end if;
    if (patch ? 'workWeek'
        and (patch -> 'workWeek') not in ('"unset"'::jsonb, '"five"'::jsonb, '"six"'::jsonb))
      or (patch ? 'shortDay'
        and (patch -> 'shortDay') not in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb))
      or (patch ? 'restStart'
        and (patch -> 'restStart') not in ('"candleLighting"'::jsonb, '"fixed"'::jsonb))
      or (patch ? 'restStartTime'
        and (jsonb_typeof(patch -> 'restStartTime') is distinct from 'string'
          or (patch ->> 'restStartTime') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (patch ? 'workersSeeEstimate'
        and jsonb_typeof(patch -> 'workersSeeEstimate') is distinct from 'boolean')
      or (patch ? 'payEstimate'
        and jsonb_typeof(patch -> 'payEstimate') is distinct from 'boolean')
    then
      raise exception 'Not a pay rule setting' using errcode = '22023';
    end if;
  elsif module = 'order_taking' then
    on_team := exists (select 1 from public.platform_staff s where s.user_id = actor);
    owner_or_team := on_team or private.is_active_owner(business, actor);

    if patch ?| array['takerDepartments', 'onlyOnTheClock', 'takeBackMinutes']
      and not owner_or_team then
      raise exception 'Only an owner or the team changes who takes orders and when'
        using errcode = '42501';
    end if;

    if (patch ? 'takerDepartments' and not private.valid_taker_keys(patch -> 'takerDepartments'))
      or (patch ? 'onlyOnTheClock'
        and jsonb_typeof(patch -> 'onlyOnTheClock') is distinct from 'boolean')
      or (patch ? 'takeBackMinutes'
        and (patch -> 'takeBackMinutes') not in ('0'::jsonb, '2'::jsonb, '5'::jsonb))
      or (patch ? 'lateAfterMinutes'
        and (patch -> 'lateAfterMinutes') not in ('10'::jsonb, '15'::jsonb, '20'::jsonb, '30'::jsonb))
      or (patch ? 'dayEndsAt'
        and (jsonb_typeof(patch -> 'dayEndsAt') is distinct from 'string'
          or (patch ->> 'dayEndsAt') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
    then
      raise exception 'Not a setting taking orders keeps' using errcode = '22023';
    end if;
  elsif module = 'employee_files' then
    on_team := exists (select 1 from public.platform_staff s where s.user_id = actor);
    owner_or_team := on_team or private.is_active_owner(business, actor);

    -- Every one of the file's settings is an owner's and the team's: the
    -- 101's link above all, since a manager could point the workers at a
    -- site that asks for their IDs.
    if not owner_or_team then
      raise exception 'Only an owner or the team changes what the file asks'
        using errcode = '42501';
    end if;

    if not private.file_keys_ok(
        patch,
        '{askBank,askAddress,askEmergencyContact,askWorkLanguage,form101,form101Provider,form101Link,payrollProvider,employerName,employerPhone,deductionsFile}'::text[]
      )
      or exists (
        select 1
        from jsonb_each(patch) as f (key, value)
        where not coalesce(
          case
            when f.key in ('askBank', 'askAddress', 'askEmergencyContact', 'askWorkLanguage')
              then jsonb_typeof(f.value) = 'boolean'
            when f.key = 'form101'
              then f.value in ('"print"'::jsonb, '"link"'::jsonb, '"off"'::jsonb)
            when f.key in ('form101Provider', 'payrollProvider', 'employerName')
              then private.file_setting_line(f.value, 60)
            when f.key = 'form101Link'
              then private.file_setting_link(f.value)
            when f.key = 'employerPhone'
              then jsonb_typeof(f.value) = 'string'
                and (f.value #>> '{}'::text[]) ~ '^(\+972([23489][0-9]{7}|[57][0-9]{8}))?$'
            when f.key = 'deductionsFile'
              then jsonb_typeof(f.value) = 'string'
                and (f.value #>> '{}'::text[]) ~ '^(9[0-9]{8})?$'
            else false
          end,
          false
        )
      )
    then
      raise exception 'Not a setting the file keeps' using errcode = '22023';
    end if;
  elsif module = 'register' then
    if patch ? 'vatExempt'
      and not exists (select 1 from public.platform_staff s where s.user_id = actor)
      and not private.is_active_owner(business, actor)
    then
      raise exception 'Only an owner or the team changes the VAT' using errcode = '42501';
    end if;
    if exists (
        select 1 from jsonb_object_keys(patch) as k (field)
        where k.field not in ('customerName', 'openingCash', 'dayEndsAt', 'vatExempt')
      )
      or (patch ? 'customerName'
        and (patch -> 'customerName') not in ('"always"'::jsonb, '"ask"'::jsonb, '"never"'::jsonb))
      or (patch ? 'openingCash' and not coalesce(
        jsonb_typeof(patch -> 'openingCash') = 'number'
          and (patch ->> 'openingCash') ~ '^[0-9]{1,4}$'
          and (patch ->> 'openingCash')::numeric <= 5000, false))
      or (patch ? 'dayEndsAt'
        and (jsonb_typeof(patch -> 'dayEndsAt') is distinct from 'string'
          or (patch ->> 'dayEndsAt') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
      or (patch ? 'vatExempt'
        and jsonb_typeof(patch -> 'vatExempt') is distinct from 'boolean')
    then
      raise exception 'Not a setting the register keeps' using errcode = '22023';
    end if;
  end if;

  -- A module added after this business was set up has no row yet. It starts off.
  insert into public.business_modules (business_id, module_key, enabled)
  values (business, module, false)
  on conflict (business_id, module_key) do nothing;

  select bm.settings into old
  from public.business_modules bm
  where bm.business_id = business and bm.module_key = module
  for update;

  update public.business_modules bm
  set settings = old || patch
  where bm.business_id = business and bm.module_key = module;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    business, actor, 'module.settings',
    jsonb_build_object(
      'module', module,
      'from', (
        select coalesce(jsonb_object_agg(field, old -> field), '{}'::jsonb)
        from jsonb_object_keys(patch) as field
      ),
      'to', patch
    )
  );
end;
$$;

------------------------------------------------------------------------------
-- 11. Who may call what

revoke execute on function private.register_settings(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_needs_name(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_opening(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_day_ends(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_today(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function private.start_register_day(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_business_day(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_vat(uuid, date)
  from public, anon, authenticated, service_role;
revoke execute on function private.require_register(uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke execute on function private.lock_register(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.open_register_day(uuid, timestamptz)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_taken(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_drawer(uuid, date)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_sale_answer(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_sale_business(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function public.save_register_sale(uuid, uuid, uuid, integer, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.save_register_sale(uuid, uuid, uuid, integer, jsonb, timestamptz)
  to service_role;
revoke execute on function public.cancel_register_sale(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.cancel_register_sale(uuid, uuid, timestamptz) to service_role;
revoke execute on function public.take_register_payment(uuid, uuid, uuid, integer, text, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.take_register_payment(uuid, uuid, uuid, integer, text, integer, integer, timestamptz)
  to service_role;
revoke execute on function public.cancel_register_payment(uuid, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.cancel_register_payment(uuid, uuid, timestamptz) to service_role;
revoke execute on function public.refund_register_sale(uuid, uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.refund_register_sale(uuid, uuid, text, timestamptz)
  to service_role;
revoke execute on function public.close_register_day(uuid, uuid, date, integer, bigint, timestamptz)
  from public, anon, authenticated;
grant execute on function public.close_register_day(uuid, uuid, date, integer, bigint, timestamptz)
  to service_role;
revoke execute on function public.reopen_register_day(uuid, uuid, date, timestamptz)
  from public, anon, authenticated;
grant execute on function public.reopen_register_day(uuid, uuid, date, timestamptz) to service_role;
revoke execute on function private.register_reader(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.register_day_sums(uuid, date, date)
  from public, anon, authenticated, service_role;
revoke execute on function public.register_day(uuid, date) from public, anon;
grant execute on function public.register_day(uuid, date) to authenticated;
revoke execute on function public.register_sale(uuid) from public, anon;
grant execute on function public.register_sale(uuid) to authenticated;
revoke execute on function public.register_report(uuid, date, date) from public, anon;
grant execute on function public.register_report(uuid, date, date) to authenticated;
revoke execute on function private.clean_register(timestamptz)
  from public, anon, authenticated, service_role;
