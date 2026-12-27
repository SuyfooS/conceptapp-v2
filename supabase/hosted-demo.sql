-- The demo businesses for conceptapp-dev, so the deployed app can be opened
-- before real sign-in exists: a restaurant and a shop. Runs from the "Migrate
-- conceptapp-dev" workflow with its "demo" box on, and is safe to run again:
-- it adds the people and businesses that are not there yet, starts again a
-- business that someone written here is missing from, and leaves the others
-- as visitors left them. The door's reset (public.reset_demo_business) puts a
-- business back the way it is written here.
--
-- Fictional people, never sent anything. Those with a door address are the
-- ones the passive door offers (`packages/domain/passive-sign-in.ts`); the
-- others fill out the teams. The ids and phones differ from supabase/seed.sql.

do $$
begin
  create temporary table demo_people (id uuid, email text, phone text) on commit drop;
  insert into demo_people (id, email, phone)
  values
    -- The restaurant.
    ('10000000-0000-4000-a000-000000000102', 'owner@demo.conceptapp.invalid', '972500000102'),
    ('10000000-0000-4000-a000-000000000103', 'manager@demo.conceptapp.invalid', '972500000103'),
    ('10000000-0000-4000-a000-000000000104', 'worker@demo.conceptapp.invalid', '972500000104'),
    ('10000000-0000-4000-a000-000000000105', 'worker2@demo.conceptapp.invalid', '972500000105'),
    -- The rest of the restaurant's team (launch polish, 14 December 2026: a
    -- business that looks alive): a kitchen manager and five more workers.
    ('10000000-0000-4000-a000-000000000113', 'kitchen-manager@demo.conceptapp.invalid', '972500000113'),
    ('10000000-0000-4000-a000-000000000114', 'worker3@demo.conceptapp.invalid', '972500000114'),
    ('10000000-0000-4000-a000-000000000115', 'worker4@demo.conceptapp.invalid', '972500000115'),
    ('10000000-0000-4000-a000-000000000116', 'worker5@demo.conceptapp.invalid', '972500000116'),
    ('10000000-0000-4000-a000-000000000117', 'worker6@demo.conceptapp.invalid', '972500000117'),
    ('10000000-0000-4000-a000-000000000118', 'worker7@demo.conceptapp.invalid', '972500000118'),
    -- The shop.
    ('10000000-0000-4000-a000-000000000106', 'shop-owner@demo.conceptapp.invalid', '972500000106'),
    ('10000000-0000-4000-a000-000000000107', 'shop-manager@demo.conceptapp.invalid', '972500000107'),
    ('10000000-0000-4000-a000-000000000108', 'shop-worker@demo.conceptapp.invalid', '972500000108'),
    ('10000000-0000-4000-a000-000000000109', 'shop-worker2@demo.conceptapp.invalid', '972500000109'),
    ('10000000-0000-4000-a000-000000000110', 'shop-worker3@demo.conceptapp.invalid', '972500000110'),
    ('10000000-0000-4000-a000-000000000111', 'shop-worker4@demo.conceptapp.invalid', '972500000111'),
    ('10000000-0000-4000-a000-000000000119', 'shop-worker5@demo.conceptapp.invalid', '972500000119'),
    ('10000000-0000-4000-a000-000000000120', 'shop-worker6@demo.conceptapp.invalid', '972500000120'),
    ('10000000-0000-4000-a000-000000000112', 'accountant@demo.conceptapp.invalid', '972500000112');

  -- An account holding a demo address or number under another id would stop
  -- the insert below on every run. It can only be a stray demo account (one
  -- made by mistake before this file ran), so it goes.
  delete from auth.users u
  using demo_people person
  where (u.email = person.email or u.phone = person.phone)
    and u.id <> person.id;

  insert into auth.users (
    instance_id, id, aud, role, email, email_confirmed_at, phone, phone_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  )
  select
    '00000000-0000-0000-0000-000000000000', person.id, 'authenticated', 'authenticated',
    person.email, now(), person.phone, now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', '', '', '', '', ''
  from demo_people person
  on conflict (id) do nothing;

  -- How each one starts. Written again on every run, so a change here reaches
  -- the next reset. Each person names the departments they are in, by their
  -- template's keys, as supabase/seed.sql does. The shop's managers hold pay
  -- access, as there, and both have the same accountant, Galit, to show the
  -- switch between businesses (20261110000900_several_businesses.sql). Both
  -- start with last month's hours, the wages from the first of last month and
  -- the details for payroll, with the same cases as there, and both show the
  -- pay estimate. Both have made-up hiring files ("files"), with the same cases
  -- as there, the module off and their writes closed until Orel approves the
  -- screens (tooling/demo-files.test.ts). Both open today's scheduled lists when they are reset
  -- ("scheduledLists": true, 20261110001300_list_schedules.sql), and the
  -- minute job keeps them coming; the local seed's don't. The restaurant's
  -- manager and two workers, never its owner, have next week's availability
  -- sent ("sampleAvailability", 20261128000100_demo_sample_availability.sql):
  -- on each day they can work, the hours the availability form suggests from
  -- the restaurant's shifts (and three of the workers added on 14 December
  -- 2026 too), so "מילוי מהזמינות" in the builder has someone
  -- to place on most days. The door writes it at every entry, and Today at
  -- every load, for whoever hasn't sent next week's, cut by Shabbat as the
  -- form cuts it, and leaves an answer someone sent alone; the local seed has
  -- none, so the browser tests send their own
  -- (tooling/demo-availability.test.ts). Both get eight weeks of past lists
  -- and hours when they are reset ("history": true,
  -- 20261208000400_demo_history.sql), and the same weeks' schedules,
  -- published (20261208000600_demo_past_shifts.sql), so the analytics screen
  -- has weeks to show; the local seed's don't, so no browser test or pgTAP
  -- number moves (tooling/demo-profiles.test.ts).
  insert into private.demo_businesses (business_id, definition)
  values
    ('10000000-0000-4000-b000-000000000001', $json$
    {
      "slug": "demo-restaurant", "name": "מסעדת הדגמה", "accent": "#2563eb",
      "address": "רחוב הדגמה 1, תל אביב", "shabbat_city": "telAviv",
      "template": "restaurant", "renews": false,
      "settings": { "time_clock": { "payEstimate": true } },
      "scheduledLists": true,
      "history": true,
      "orderTaking": true,
      "register": true,
      "hours": { "fridays": false, "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000105", "case": "night" }
      ] },
      "wages": { "manager": 4500, "worker": 3800, "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000105", "case": "none" }
      ] },
      "details": { "since": "2026-03-01", "numbers": 101, "cases": [] },
      "files": { "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000104", "case": "emergency" },
        { "user_id": "10000000-0000-4000-a000-000000000105", "case": "no_bank" },
        { "user_id": "10000000-0000-4000-a000-000000000105", "case": "form101_missing" }
      ] },
      "sampleAvailability": [
        { "user_id": "10000000-0000-4000-a000-000000000103", "ranges": [
          { "weekday": 0, "start": "09:00", "end": "23:30" },
          { "weekday": 1, "start": "09:00", "end": "23:30" },
          { "weekday": 2, "start": "09:00", "end": "23:30" },
          { "weekday": 3, "start": "09:00", "end": "23:30" },
          { "weekday": 4, "start": "09:00", "end": "23:30" },
          { "weekday": 5, "start": "08:00", "end": "14:30" }
        ] },
        { "user_id": "10000000-0000-4000-a000-000000000104", "ranges": [
          { "weekday": 0, "start": "09:00", "end": "23:30" },
          { "weekday": 1, "start": "09:00", "end": "23:30" },
          { "weekday": 3, "start": "09:00", "end": "23:30" },
          { "weekday": 4, "start": "09:00", "end": "23:30" },
          { "weekday": 6, "start": "19:30", "end": "00:00" }
        ] },
        { "user_id": "10000000-0000-4000-a000-000000000105", "ranges": [
          { "weekday": 0, "start": "09:00", "end": "23:30" },
          { "weekday": 2, "start": "09:00", "end": "23:30" },
          { "weekday": 3, "start": "09:00", "end": "23:30" },
          { "weekday": 4, "start": "09:00", "end": "23:30" },
          { "weekday": 5, "start": "08:00", "end": "14:30" },
          { "weekday": 6, "start": "19:30", "end": "00:00" }
        ] },
        { "user_id": "10000000-0000-4000-a000-000000000114", "ranges": [
          { "weekday": 0, "start": "09:00", "end": "23:30" },
          { "weekday": 1, "start": "09:00", "end": "23:30" },
          { "weekday": 2, "start": "09:00", "end": "23:30" },
          { "weekday": 4, "start": "09:00", "end": "23:30" },
          { "weekday": 5, "start": "08:00", "end": "14:30" }
        ] },
        { "user_id": "10000000-0000-4000-a000-000000000115", "ranges": [
          { "weekday": 0, "start": "09:00", "end": "23:30" },
          { "weekday": 1, "start": "09:00", "end": "23:30" },
          { "weekday": 2, "start": "09:00", "end": "23:30" },
          { "weekday": 3, "start": "09:00", "end": "23:30" },
          { "weekday": 6, "start": "19:30", "end": "00:00" }
        ] },
        { "user_id": "10000000-0000-4000-a000-000000000116", "ranges": [
          { "weekday": 1, "start": "09:00", "end": "23:30" },
          { "weekday": 2, "start": "09:00", "end": "23:30" },
          { "weekday": 3, "start": "09:00", "end": "23:30" },
          { "weekday": 4, "start": "09:00", "end": "23:30" },
          { "weekday": 5, "start": "08:00", "end": "14:30" }
        ] }
      ],
      "people": [
        { "user_id": "10000000-0000-4000-a000-000000000102", "role": "owner", "name": "אורי הדגמה" },
        { "user_id": "10000000-0000-4000-a000-000000000103", "role": "manager", "name": "שירן הדגמה", "departments": ["floor", "bar"] },
        { "user_id": "10000000-0000-4000-a000-000000000104", "role": "worker", "name": "נועה כהן", "departments": ["kitchen"] },
        { "user_id": "10000000-0000-4000-a000-000000000105", "role": "worker", "name": "יואב לוי", "departments": ["bar", "storeroom"] },
        { "user_id": "10000000-0000-4000-a000-000000000113", "role": "manager", "name": "גיל אורן", "departments": ["kitchen"] },
        { "user_id": "10000000-0000-4000-a000-000000000114", "role": "worker", "name": "הילה דוד", "departments": ["floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000115", "role": "worker", "name": "אביב שמש", "departments": ["kitchen"] },
        { "user_id": "10000000-0000-4000-a000-000000000116", "role": "worker", "name": "רותם בן חיים", "departments": ["floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000117", "role": "worker", "name": "סהר עזרא", "departments": ["kitchen"] },
        { "user_id": "10000000-0000-4000-a000-000000000118", "role": "worker", "name": "עדי נחום", "departments": ["bar", "floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000112", "role": "accountant", "name": "גלית הדגמה" }
      ]
    }
    $json$::jsonb),
    ('10000000-0000-4000-b000-000000000002', $json$
    {
      "slug": "demo-shop", "name": "חנות הדגמה", "accent": "#7c3aed",
      "address": "רחוב הדגמה 2, חיפה", "shabbat_city": "haifa",
      "template": "retail", "renews": true,
      "settings": { "time_clock": { "payEstimate": true } },
      "scheduledLists": true,
      "history": true,
      "rolePermissions": [{ "role": "manager", "perm": "clock.payroll" }],
      "hours": { "fridays": true, "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000108", "case": "friday_late" },
        { "user_id": "10000000-0000-4000-a000-000000000108", "case": "corrected", "note": "שכחה לצאת" },
        { "user_id": "10000000-0000-4000-a000-000000000109", "case": "saturday_night" },
        { "user_id": "10000000-0000-4000-a000-000000000109", "case": "without_code" },
        { "user_id": "10000000-0000-4000-a000-000000000111", "case": "evening" }
      ] },
      "wages": { "manager": 4500, "worker": 3800, "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000110", "case": "raise", "agorot": 3600 }
      ] },
      "details": { "since": "2026-03-01", "numbers": 101, "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000111", "case": "youth" },
        { "user_id": "10000000-0000-4000-a000-000000000111", "case": "no_number" },
        { "user_id": "10000000-0000-4000-a000-000000000110", "case": "rest_friday" },
        { "user_id": "10000000-0000-4000-a000-000000000109", "case": "started" }
      ] },
      "files": { "cases": [
        { "user_id": "10000000-0000-4000-a000-000000000108", "case": "bank_new" },
        { "user_id": "10000000-0000-4000-a000-000000000109", "case": "passport" },
        { "user_id": "10000000-0000-4000-a000-000000000109", "case": "form101_returned" },
        { "user_id": "10000000-0000-4000-a000-000000000110", "case": "form101_change_due" },
        { "user_id": "10000000-0000-4000-a000-000000000110", "case": "emergency" },
        { "user_id": "10000000-0000-4000-a000-000000000111", "case": "direct_pension" }
      ] },
      "people": [
        { "user_id": "10000000-0000-4000-a000-000000000106", "role": "owner", "name": "מיכל הדגמה" },
        { "user_id": "10000000-0000-4000-a000-000000000107", "role": "manager", "name": "עומר הדגמה", "departments": ["floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000108", "role": "worker", "name": "תמר אברהם", "departments": ["checkout"] },
        { "user_id": "10000000-0000-4000-a000-000000000109", "role": "worker", "name": "איתי מזרחי", "departments": ["floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000110", "role": "worker", "name": "רוני שלום", "departments": ["stock"] },
        { "user_id": "10000000-0000-4000-a000-000000000111", "role": "worker", "name": "ליה כץ", "departments": ["checkout", "floor"] },
        { "user_id": "10000000-0000-4000-a000-000000000119", "role": "worker", "name": "שני ברק", "departments": ["checkout"] },
        { "user_id": "10000000-0000-4000-a000-000000000120", "role": "worker", "name": "נדב פרידמן", "departments": ["stock"] },
        { "user_id": "10000000-0000-4000-a000-000000000112", "role": "accountant", "name": "גלית הדגמה" }
      ]
    }
    $json$::jsonb)
  on conflict (business_id) do update set definition = excluded.definition;

  -- Make the businesses that are not there yet, from their template. A
  -- business that is there starts again too when someone its definition names
  -- has an account but no place in it: the reset leaves out a person without
  -- an account, so a person added to a definition by a migration (the shop's
  -- accountant, 20261110000400_payroll_screens.sql, and the restaurant's,
  -- 20261110000900_several_businesses.sql) joins only once their account is
  -- made above. After that they have their place, and the business
  -- stays as visitors left it.
  perform public.reset_demo_business(d.business_id)
  from private.demo_businesses d
  where not exists (select 1 from public.businesses b where b.id = d.business_id)
    or exists (
      select 1
      from jsonb_to_recordset(d.definition -> 'people') as person (user_id uuid)
      join public.profiles p on p.id = person.user_id
      where not exists (
        select 1 from public.memberships m
        where m.business_id = d.business_id and m.user_id = person.user_id
      )
    )
    -- Taking orders, switched on for the restaurant on 21.11.2026 once Orel
    -- approved the screens (issue #191, decision 9): a business whose
    -- definition asks for it and has it off starts again, as the door's reset
    -- would, which switches it on with the menu, the places and the sample
    -- orders. After that it is on, and a later run leaves it alone.
    or (
      d.definition -> 'orderTaking' = 'true'::jsonb
      and not exists (
        select 1 from public.business_modules bm
        where bm.business_id = d.business_id
          and bm.module_key = 'order_taking'::public.module_key
          and bm.enabled
      )
    )
    -- The register, on for the restaurant since 27.12.2026, in the same way.
    or (
      d.definition -> 'register' = 'true'::jsonb
      and not exists (
        select 1 from public.business_modules bm
        where bm.business_id = d.business_id
          and bm.module_key = 'register'::public.module_key
          and bm.enabled
      )
    );
end;
$$;
