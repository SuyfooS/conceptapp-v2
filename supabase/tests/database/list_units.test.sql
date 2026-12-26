-- Units on what an order asks (A3b, 20261208000700_list_units.sql): a check
-- may say what it is counted in, as a number says its unit; a note and a
-- photo never, and only a number has a range, from JSON and in the table.
-- The templates' orders carry their units instead of hints, a version up; a
-- business opened from one gets them, and a list sent from it copies them
-- beside what it asks. Fixed ids (a3b…) and a number of its own
-- (972500009161), so nothing here meets the seed or another test.
begin;
select plan(15);

insert into auth.users (id, aud, role, phone)
values ('a3b00000-0000-4000-a000-000000000001', 'authenticated', 'authenticated', '972500009161');

insert into public.businesses (id, slug, name)
values ('a3b00000-0000-4000-b000-000000000001', 'list-units-r', 'List units R');

------------------------------------------------------------------------------
-- An item from JSON

select is(
  (select item_unit from private.list_item_fields(
    '{"kind": "check", "label": "Beer", "unit": "kegs", "defaultQuantity": 1}', false)),
  'kegs',
  'a check takes what it is counted in'
);
select throws_ok(
  $$select * from private.list_item_fields('{"kind": "note", "label": "Why", "unit": "kegs"}', false)$$,
  '22023', 'Only numbers and checks have a unit',
  'a note takes no unit'
);
select throws_ok(
  $$select * from private.list_item_fields('{"kind": "photo", "label": "Shelf", "unit": "kegs"}', false)$$,
  '22023', 'Only numbers and checks have a unit',
  'nor does a photo'
);
select throws_ok(
  $$select * from private.list_item_fields('{"kind": "check", "label": "Beer", "min": 0}', false)$$,
  '22023', 'Only numbers have a range',
  'a check has no range'
);
select is(
  (select item_unit || ' ' || item_min || '-' || item_max from private.list_item_fields(
    '{"kind": "number", "label": "Fridge", "unit": "°C", "min": 0, "max": 5}', false)),
  '°C 0-5',
  'a number keeps its unit and its range'
);

------------------------------------------------------------------------------
-- The templates

select is(
  (select string_agg(t.key || '@' || t.version, ',' order by t.key)
   from public.templates t
   where t.key in ('cafe-bar', 'general', 'restaurant', 'retail')),
  'cafe-bar@12,general@8,restaurant@13,retail@10',
  'the three templates with an order are a version up (and again for their positions'' departments, 20261209000100, and their roles, 20261209000500), and all four again for the calendar, 20261226000200'
);
select is(
  (select string_agg(
     (item.value ->> 'label') || ':' || coalesce(item.value ->> 'unit', '-') || ':'
       || coalesce(item.value ->> 'hint', '-'),
     ' | ' order by item.ordinality)
   from public.templates t,
     jsonb_array_elements(t.definition -> 'listTemplates') as lt (value),
     jsonb_array_elements(lt.value -> 'items') with ordinality as item (value, ordinality)
   where t.key = 'restaurant' and lt.value ->> 'key' = 'bar-order'),
  'בירה מהחבית:חביות:- | יין לבן:בקבוקים:- | יין אדום:בקבוקים:- | קרח:שקיות:- | '
    || 'לימונים:-:- | קשים:חבילות:-',
  'the restaurant''s bar order says what each is counted in, and the hints that said it are gone'
);
select is(
  (select string_agg(t.key || ':' || (
     select count(*)
     from jsonb_array_elements(t.definition -> 'listTemplates') as lt (value),
       jsonb_array_elements(lt.value -> 'items') as item (value)
     where item.value ? 'unit' and item.value ->> 'kind' = 'check'
   ), ',' order by t.key)
   from public.templates t
   where t.key in ('cafe-bar', 'general', 'restaurant', 'retail')),
  'cafe-bar:5,general:0,restaurant:5,retail:2',
  'checks with a unit: the bar orders'' five, the shop''s two, none in general'
);

------------------------------------------------------------------------------
-- A business opened from the restaurant, and a list sent from its order

set local role service_role;
select lives_ok(
  $$select public.apply_template('a3b00000-0000-4000-b000-000000000001', 'restaurant')$$,
  'a business opens from the restaurant template'
);
reset role;

insert into public.memberships (business_id, user_id, role, active)
values (
  'a3b00000-0000-4000-b000-000000000001', 'a3b00000-0000-4000-a000-000000000001', 'owner', true
);

select is(
  (select string_agg(i.label || ':' || coalesce(i.unit, '-'), ' | ' order by i.position)
   from public.list_template_items i
   join public.list_templates t on t.id = i.template_id
   where t.business_id = 'a3b00000-0000-4000-b000-000000000001' and t.key = 'bar-order'),
  'בירה מהחבית:חביות | יין לבן:בקבוקים | יין אדום:בקבוקים | קרח:שקיות | לימונים:- | קשים:חבילות',
  'the business''s bar order gets the units'
);

select lives_ok(
  $$select public.send_list(
    'a3b00000-0000-4000-a000-000000000001', 'a3b00000-0000-4000-b000-000000000001',
    jsonb_build_object(
      'template', (
        select t.id from public.list_templates t
        where t.business_id = 'a3b00000-0000-4000-b000-000000000001' and t.key = 'bar-order'
      ),
      'recipient', jsonb_build_object('kind', 'department', 'department', (
        select d.id from public.departments d
        where d.business_id = 'a3b00000-0000-4000-b000-000000000001' and d.key = 'storeroom'
      ))
    )
  )$$,
  'the owner sends the bar''s order to the storeroom'
);
select is(
  (select string_agg(i.label || ':' || i.requested || ' ' || coalesce(i.unit, '-'), ' | '
     order by i.position)
   from public.list_items i
   join public.lists l on l.id = i.list_id and l.business_id = i.business_id
   where l.business_id = 'a3b00000-0000-4000-b000-000000000001'
     and l.name = 'הזמנה מהבר למחסן'),
  'בירה מהחבית:1 חביות | יין לבן:6 בקבוקים | יין אדום:6 בקבוקים | קרח:2 שקיות | '
    || 'לימונים:20 - | קשים:1 חבילות',
  'the list sent copies each item''s unit, beside what it asks'
);

------------------------------------------------------------------------------
-- The table

select lives_ok(
  $$insert into public.list_template_items (template_id, business_id, position, kind, label, unit)
    select t.id, t.business_id, 97, 'check', 'Beer', 'kegs'
    from public.list_templates t
    where t.business_id = 'a3b00000-0000-4000-b000-000000000001' and t.key = 'bar-order'$$,
  'a template''s check may have a unit'
);
select throws_ok(
  $$insert into public.list_template_items (template_id, business_id, position, kind, label, unit)
    select t.id, t.business_id, 98, 'note', 'Why', 'kegs'
    from public.list_templates t
    where t.business_id = 'a3b00000-0000-4000-b000-000000000001' and t.key = 'bar-order'$$,
  '23514', null,
  'a note may not'
);
select throws_ok(
  $$insert into public.list_template_items (template_id, business_id, position, kind, label, min_value)
    select t.id, t.business_id, 99, 'check', 'Ice', 0
    from public.list_templates t
    where t.business_id = 'a3b00000-0000-4000-b000-000000000001' and t.key = 'bar-order'$$,
  '23514', null,
  'nor may a check have a range'
);

select * from finish();
rollback;
