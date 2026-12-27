-- The register in a demo business (docs/agent/plans/register-plan.md, R2b),
-- so it can be tried before any real business has it. A demo whose definition
-- says "register": true opens with the module on at every reset; its sales,
-- payments and days go with the business the reset deletes. Only
-- supabase/hosted-demo.sql's restaurant says so (tooling/demo-register.test.ts):
-- the local seed keeps it off, and the browser tests switch it on themselves.
-- Every other business keeps the module off.

create function private.seed_demo_register(business uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.business_modules bm
  set enabled = true
  from private.demo_businesses d
  where d.business_id = business
    and bm.business_id = business
    and bm.module_key = 'register'::public.module_key
    and d.definition -> 'register' = 'true'::jsonb;
$$;
revoke execute on function private.seed_demo_register(uuid)
  from public, anon, authenticated, service_role;

-- 20261209000700_insights_departments.sql's, with the register after taking
-- orders.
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
  perform private.seed_demo_register(business);
  perform private.seed_demo_files(business);
  perform private.seed_demo_history(business);
  perform private.seed_demo_past_shifts(business);
  perform private.seed_demo_past_orders(business);
  perform private.seed_demo_hours_departments(business);
end;
$$;
