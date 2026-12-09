-- Roles R17a (docs/agent/plans/roles-depth-plan.md, 3.6): a template names
-- roles, and a new business gets them. A template's definition gains
-- `roles`: each a manager or a worker by another name, as a business names
-- its own (20261115001500_named_roles.sql), with the keys where it differs
-- from its base: `gives` those its base doesn't hold by default, `takes`
-- those it does. `public.apply_template` writes them as
-- `public.create_business_role` writes a role: its row in
-- `public.business_roles` (sort from 1, in the template's order) and one rule
-- in `public.role_permissions` for each key it changes. A business already set
-- up never gets them (apply_template refuses it), so nobody's roles change.
--
-- No template names a role yet (R17b writes them): until then nothing changes.
-- `@domain/templates` (`templateRoleProblem`) checks a template's roles
-- against the manifests, and `modules/templates.db.test.ts` checks every
-- template here against it: at most five, each key switched per role, of a
-- module the template switches on, changing something and held with what it
-- requires. This side checks only the list's shape and the base (manager or
-- worker), cleans the names as a business's own, and leaves the rest to the
-- tables: one live role a name (business_roles_live_name_idx), a key the
-- database knows (the rule's foreign key) and never pay
-- (role_permissions_named_role_pay, role_permissions_by_owner_rows).

------------------------------------------------------------------------------
-- 1. A template's roles into a new business

create function private.copy_template_roles(business uuid, def jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  seed jsonb;
  place bigint;
  base_role public.member_role;
  made uuid;
begin
  if def ? 'roles' and jsonb_typeof(def -> 'roles') is distinct from 'array' then
    raise exception 'A template''s roles are a list' using errcode = 'P0001';
  end if;

  for seed, place in
    select r.value, r.ordinality
    from jsonb_array_elements(coalesce(def -> 'roles', '[]'::jsonb))
      with ordinality as r (value, ordinality)
  loop
    -- Its text first: a word that is no role ('chef') is refused here too,
    -- not by the cast.
    if coalesce(seed ->> 'base', '') not in ('manager', 'worker') then
      raise exception 'A template''s role is built on a manager or a worker'
        using errcode = 'P0001';
    end if;
    base_role := (seed ->> 'base')::public.member_role;

    insert into public.business_roles (business_id, base, name, name_en, sort)
    values (
      business, base_role,
      private.clean_role_name(seed ->> 'name'),
      private.clean_role_name(seed ->> 'nameEn'),
      place::integer
    )
    returning id into made;

    insert into public.role_permissions (business_id, role, named_role, perm, allowed)
    select business, base_role, made, k.key, k.allowed
    from (
      select g.key, true as allowed
      from jsonb_array_elements_text(coalesce(seed -> 'gives', '[]'::jsonb)) as g (key)
      union all
      select t.key, false
      from jsonb_array_elements_text(coalesce(seed -> 'takes', '[]'::jsonb)) as t (key)
    ) as k;
  end loop;
end;
$$;

comment on function private.copy_template_roles(uuid, jsonb) is
  'The roles a template names (definition -> roles), written into a business being set up by public.apply_template: each role in public.business_roles in the template''s order, and a rule in public.role_permissions for each key it gives (allowed) or takes (not allowed) beside its base. Never for a business already set up.';

------------------------------------------------------------------------------
-- 2. apply_template, as 20261109000600_lists.sql left it, then the roles

-- As before (20261109000600_lists.sql), and then the definition's roles.
create or replace function public.apply_template(business uuid, template text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  def jsonb;
  ver integer;
begin
  select t.definition, t.version into def, ver
  from public.templates t
  where t.key = template;
  if not found then
    raise exception 'Unknown template: %', template using errcode = 'P0002';
  end if;

  perform 1 from public.businesses b where b.id = business for update;
  if not found then
    raise exception 'Unknown business: %', business using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.businesses b
    where b.id = business and b.template_key is not null
  ) or exists (
    select 1 from public.business_modules bm where bm.business_id = business
  ) then
    raise exception 'Business % is already set up', business
      using errcode = 'P0001';
  end if;

  if exists (
    select 1 from jsonb_object_keys(def -> 'modules') as named
    where named not in (
      select unnest(enum_range(null::public.module_key))::text
    )
  ) then
    raise exception 'Template % names an unknown module', template
      using errcode = 'P0001';
  end if;

  insert into public.business_modules (business_id, module_key, enabled, settings)
  select business, known.key,
    coalesce((def -> 'modules' -> known.key::text ->> 'enabled')::boolean, false),
    coalesce(def -> 'modules' -> known.key::text -> 'settings', '{}'::jsonb)
  from unnest(enum_range(null::public.module_key)) as known (key);

  perform private.copy_template_lists(business, def);
  perform private.copy_template_roles(business, def);

  update public.businesses b
  set template_key = template,
    template_version = ver,
    opening_hours = coalesce(def -> 'openingHours', '[]'::jsonb)
  where b.id = business;
end;
$$;

------------------------------------------------------------------------------
-- 3. Grants: the private helper is reached only through apply_template

revoke execute on function private.copy_template_roles(uuid, jsonb)
  from public, anon, authenticated;
