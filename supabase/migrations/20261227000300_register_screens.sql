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
