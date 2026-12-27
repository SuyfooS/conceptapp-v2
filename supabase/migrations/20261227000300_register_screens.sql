-- The register's screens (R2 of docs/agent/plans/register-plan.md): what the
-- database lacks for them. The module stays off everywhere.
--
--   the menu    public.register_menu reads what the register sells: the
--               business's one menu, for whoever works the register, whether
--               or not taking orders is on. public.order_menu stays as it is:
--               it asks for that module, and a shop may have only this one.
--   a sale      its payments say which were cancelled before it was whole,
--               apart from those given back with it, so a summary lists what
--               really paid for it.
--   a payment   names what the seller saw was left. One whose answer was lost
--               and that is then taken another way, or taken at two tablets
--               at once, is refused rather than recorded twice.
--   the words   the restaurant's and the café's own sentences for a sale and
--               its guests, since the app's assume no kind of business
--               (tooling/template-wording.test.ts keeps them in step).

-- The live menu of `business`, for the signed-in person who holds
-- register.view there or a view as a role that does, while the register is on
-- (P0002 for anyone else, and while it is off): as
-- public.order_menu answers, with no department, route or place, which a sale
-- at the counter doesn't have (`registerMenuRecord` in
-- @domain/register-records). Null when
-- `known_version` is the menu's version now.
create function public.register_menu(business uuid, known_version bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_version bigint;
begin
  perform private.register_reader(business);
  select v.version into current_version
  from private.menu_versions v
  where v.business_id = business;
  current_version := coalesce(current_version, 0);
  if known_version = current_version then
    return null;
  end if;
  return jsonb_build_object(
    'version', current_version,
    'categories', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', c.id, 'name', c.name)
        order by c.position, c.created_at, c.id
      ), '[]'::jsonb)
      from public.menu_categories c
      where c.business_id = business and c.archived_at is null
    ),
    'items', (
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'id', i.id,
          'category', i.category_id,
          'name', i.name,
          'description', i.description,
          'priceAgorot', i.price_agorot,
          'available', i.available,
          'optionGroups', i.option_groups,
          'version', i.version
        )
        order by c.position, c.created_at, c.id, i.position, i.created_at, i.id
      ), '[]'::jsonb)
      from public.menu_items i
      join public.menu_categories c on c.id = i.category_id and c.business_id = i.business_id
      where i.business_id = business
        and i.archived_at is null
        and c.archived_at is null
    )
  );
end;
$$;

revoke execute on function public.register_menu(uuid, bigint) from public, anon;
grant execute on function public.register_menu(uuid, bigint) to authenticated;

-- 20261227000200_register.sql's, with only each payment's `cancelled`.
create or replace function private.register_sale_answer(sale uuid)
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
        ),
        'cancelled', exists (
          select 1 from public.register_payments r where r.reverses = p.id and r.kind = 'cancel'
        )
      ) order by p.at, p.id), '[]'::jsonb)
      from public.register_payments p
      where p.sale_id = s.id and p.reverses is null
    )
  )
  from public.register_sales s
  where s.id = sale
$$;

-- 20261227000200_register.sql's, with `seen_left`: what the screen said was
-- left to pay. The app always sends it. Checked after a payment sent again
-- under its own key has been answered.
drop function public.take_register_payment(uuid, uuid, uuid, integer, text, integer, integer, timestamptz);
create function public.take_register_payment(
  actor uuid,
  sale uuid,
  payment_key uuid,
  seen_total integer,
  pay_method text,
  amount integer,
  received integer,
  at_time timestamptz default now(),
  seen_left integer default null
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
  still_left := stored.total_agorot - private.register_taken(sale);
  if seen_left is distinct from still_left and seen_left is not null then
    raise exception 'A payment was taken meanwhile' using errcode = '55000', hint = 'changed';
  end if;
  still_left := still_left - amount;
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
revoke execute on function public.take_register_payment(uuid, uuid, uuid, integer, text, integer, integer, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.take_register_payment(uuid, uuid, uuid, integer, text, integer, integer, timestamptz, integer)
  to service_role;

insert into public.template_wording (template_key, key, sentence, base_sentence)
select t.template_key, w.key, w.sentence, w.base_sentence
from (values ('restaurant'), ('cafe-bar')) as t (template_key)
cross join (
  values
    ('app.register.kinds.here',
      'ישיבה במקום',
      'קנייה במקום'),
    ('app.register.customer.guests',
      'סועדים',
      'כמה אנשים')
) as w (key, sentence, base_sentence)
on conflict (template_key, key) do nothing;
