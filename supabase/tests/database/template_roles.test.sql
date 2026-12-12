-- Roles R17a (20261209000400_template_roles.sql): a template's roles reach a
-- new business through apply_template, each with a rule for each key it
-- changes, and hold by them; a template without roles names none; names are
-- cleaned as a business's own; what the database refuses in a role (roles
-- that aren't a list, a base but manager or worker, a key it doesn't know,
-- pay given or taken, two by one name) leaves the business as it was; the helper is
-- reached only through apply_template.
begin;
select plan(22);

insert into public.businesses (id, slug, name)
values
  ('ae300000-0000-4000-b000-000000000001', 'template-roles-a', 'Template roles A'),
  ('ae300000-0000-4000-b000-000000000002', 'template-roles-b', 'Template roles B'),
  ('ae300000-0000-4000-b000-000000000003', 'template-roles-c', 'Template roles C'),
  ('ae300000-0000-4000-b000-000000000004', 'template-roles-d', 'Template roles D');

insert into public.templates (key, definition)
values
  ('roles-test', $json$
  {"modules": {"scheduling": {"enabled": true, "settings": {}},
               "lists": {"enabled": true, "settings": {}}},
   "openingHours": [],
   "roles": [
     {"name": "אחראי/ת משמרת", "nameEn": "Shift lead", "base": "worker",
      "gives": ["lists.manage", "lists.send", "clock.edit"]},
     {"name": "Office", "base": "manager", "takes": ["schedule.publish"]}
   ]}
  $json$::jsonb),
  ('roles-none', '{"modules": {}, "openingHours": []}'),
  ('roles-object', '{"modules": {}, "openingHours": [], "roles": {}}'),
  ('roles-owner', '{"modules": {}, "openingHours": [], "roles": [{"name": "Boss", "base": "owner"}]}'),
  ('roles-chef', '{"modules": {}, "openingHours": [], "roles": [{"name": "Chef", "base": "chef"}]}'),
  ('roles-null', '{"modules": {}, "openingHours": [], "roles": null}'),
  ('roles-take-pay', '{"modules": {}, "openingHours": [], "roles": [{"name": "Lead", "base": "manager", "takes": ["clock.payroll"]}]}'),
  ('roles-spaces', '{"modules": {}, "openingHours": [], "roles": [{"name": "  Night   lead ", "nameEn": " ", "base": "worker"}]}'),
  ('roles-unknown', '{"modules": {}, "openingHours": [], "roles": [{"name": "Lead", "base": "worker", "gives": ["schedule.fly"]}]}'),
  ('roles-pay', '{"modules": {}, "openingHours": [], "roles": [{"name": "Lead", "base": "worker", "gives": ["clock.payroll"]}]}'),
  ('roles-twice', '{"modules": {}, "openingHours": [], "roles": [{"name": "Lead", "base": "worker"}, {"name": "lead", "base": "manager"}]}');

-- 1. The roles, in the template's order, with a rule for each key they change.
select lives_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000001', 'roles-test')$$,
  'a template with roles applies'
);

select results_eq(
  $$select name, name_en, base::text, sort, created_by is null, archived_at is null
    from public.business_roles
    where business_id = 'ae300000-0000-4000-b000-000000000001'
    order by sort$$,
  $$values ('אחראי/ת משמרת', 'Shift lead', 'worker', 1, true, true),
           ('Office', null, 'manager', 2, true, true)$$,
  'each role the template names is the business''s, in its order, on its base, by nobody'
);

select results_eq(
  $$select br.name, rp.role::text, rp.perm, rp.allowed
    from public.role_permissions rp
    join public.business_roles br on br.id = rp.named_role
    where rp.business_id = 'ae300000-0000-4000-b000-000000000001'
    order by br.sort, rp.perm$$,
  $$values ('אחראי/ת משמרת', 'worker', 'clock.edit', true),
           ('אחראי/ת משמרת', 'worker', 'lists.manage', true),
           ('אחראי/ת משמרת', 'worker', 'lists.send', true),
           ('Office', 'manager', 'schedule.publish', false)$$,
  'a rule for each key a role gives or takes, on its base, and none for the rest'
);

select is(
  (select count(*)::integer from public.role_permissions
   where business_id = 'ae300000-0000-4000-b000-000000000001' and named_role is null),
  0,
  'managers and workers keep their defaults: no rule of their own'
);

-- Held by them, beside their base.
select is(
  (select array[
     private.role_holds(br.business_id, 'worker', 'lists.send', br.id),
     private.role_holds(br.business_id, 'worker', 'clock.edit', br.id),
     private.role_holds(br.business_id, 'worker', 'scheduling.view', br.id),
     private.role_holds(br.business_id, 'worker', 'schedule.edit', br.id)
   ]
   from public.business_roles br
   where br.business_id = 'ae300000-0000-4000-b000-000000000001' and br.base = 'worker'),
  array[true, true, true, false],
  'the shift lead holds what it gives, and the rest as workers do'
);

select is(
  array[
    private.role_holds('ae300000-0000-4000-b000-000000000001', 'worker', 'lists.send'),
    private.role_holds('ae300000-0000-4000-b000-000000000001', 'worker', 'clock.edit')
  ],
  array[false, false],
  'workers themselves hold none of it'
);

select is(
  (select array[
     private.role_holds(br.business_id, 'manager', 'schedule.publish', br.id),
     private.role_holds(br.business_id, 'manager', 'schedule.edit', br.id)
   ]
   from public.business_roles br
   where br.business_id = 'ae300000-0000-4000-b000-000000000001' and br.base = 'manager'),
  array[false, true],
  'the office role builds the schedule and doesn''t publish it'
);

select is(
  private.role_holds('ae300000-0000-4000-b000-000000000001', 'manager', 'schedule.publish'),
  true,
  'managers themselves still publish'
);

-- 2. None without roles; a name cleaned as a business's own.
select lives_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000002', 'roles-none')$$,
  'a template without roles applies'
);
select is(
  (select count(*)::integer from public.business_roles
   where business_id = 'ae300000-0000-4000-b000-000000000002'),
  0,
  'and names none'
);
select lives_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000004', 'roles-spaces')$$,
  'a template whose role''s name has spaces to spare applies'
);
select is(
  (select array[name, coalesce(name_en, '(none)')] from public.business_roles
   where business_id = 'ae300000-0000-4000-b000-000000000004'),
  array['Night lead', '(none)'],
  'its names are cleaned as a business''s own: no spaces at the ends or doubled, none for a blank one'
);

-- 3. What the database refuses leaves the business as it was.
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-object')$$,
  'P0001', 'A template''s roles are a list',
  'roles that aren''t a list are refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-owner')$$,
  'P0001', 'A template''s role is built on a manager or a worker',
  'a role built on an owner is refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-null')$$,
  'P0001', 'A template''s roles are a list',
  'roles that are null are refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-chef')$$,
  'P0001', 'A template''s role is built on a manager or a worker',
  'a role built on a word that is no role is refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-take-pay')$$,
  '22023', 'A permission an owner gives is taken by removing its row',
  'pay taken from a role is refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-unknown')$$,
  '23503', null,
  'a key the database doesn''t know is refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-pay')$$,
  '22023', 'A role the business names is given pay person by person',
  'pay given to a role is refused'
);
select throws_ok(
  $$select public.apply_template('ae300000-0000-4000-b000-000000000003', 'roles-twice')$$,
  '23505', null,
  'two roles by one name, in any case, are refused'
);
select is(
  (select array[
     (select template_key from public.businesses where id = 'ae300000-0000-4000-b000-000000000003'),
     (select count(*)::text from public.business_modules where business_id = 'ae300000-0000-4000-b000-000000000003'),
     (select count(*)::text from public.business_roles where business_id = 'ae300000-0000-4000-b000-000000000003')
   ]),
  array[null, '0', '0'],
  'and each leaves the business unset, with no modules and no roles'
);

-- 4. Only through apply_template.
select ok(
  not has_function_privilege('authenticated', 'private.copy_template_roles(uuid, jsonb)', 'execute')
  and not has_function_privilege('anon', 'private.copy_template_roles(uuid, jsonb)', 'execute'),
  'browser roles have no execute grant on copy_template_roles'
);

select * from finish();
rollback;
