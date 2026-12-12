-- The hours waiting for approval counted in the database
-- (20261208000050_entries_to_confirm.sql, the measuring plan's fix F6):
-- public.entries_to_confirm_counts(business, since) answers the entries the
-- caller reads with a time still to approve, by whether they are the
-- caller's own and whether only an owner approves them. First, for everyone
-- in the database (the seed's people too) and every business, what it
-- counts against the entries they read of the table under RLS, kept by the
-- app's rule written out the app's way (`entryToConfirm`: the arrival until
-- approved, a departure after the last approval, a time set for oneself for
-- an owner) and grouped the same way. Then what that means, for the record:
-- an owner, a manager, a lead with clock.edit of their own and the
-- accountant count the business's, apart by whose and whether only an owner
-- approves; a worker their own; someone in two businesses each apart, as
-- its own rule says; nothing in a business with the clock off, nothing of
-- another business; views as a manager or the owner the whole business, and
-- never as their own; a view as a worker, an ended or expired one and
-- someone in no business nothing. An entry starting exactly at `since`
-- counts, one a microsecond before it doesn't; a cancelled one never; an
-- approval at the departure's own moment settles it. And who may call it,
-- how it runs, and that its index is its own predicate, word for word.
-- Fixed ids (f6f6…), so nothing here depends on the seed's hours.
begin;
select plan(17);

-- A and B: the clock on; C: the clock on, then off.
-- 1 owner A, 2 manager A, 3 worker A, 4 lead A (a worker with clock.edit of
-- their own), 5 accountant A, 6 worker A and accountant B (one staff a
-- login, any number as an accountant), 7 owner B, 8 manager C, 9-13 on
-- ConceptApp's team viewing A as a manager, a worker and the owner, then one
-- whose view expired and one whose view ended, 14 in no business.
insert into auth.users (id, aud, role, phone)
select
  ('f6f60000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250046' || lpad(n::text, 4, '0')
from generate_series(1, 14) as n;

create temporary table people (label text primary key, id uuid not null) on commit drop;
insert into people
select label, ('f6f60000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
from (values
  (1, 'owner'), (2, 'manager'), (3, 'worker'), (4, 'lead'), (5, 'accountant'),
  (6, 'in two'), (7, 'owner B'), (8, 'manager C'), (9, 'view as manager'),
  (10, 'view as worker'), (11, 'view as owner'), (12, 'view expired'),
  (13, 'view ended'), (14, 'nobody')
) as v (n, label);
grant select on people to authenticated;

insert into public.businesses (id, slug, name)
values
  ('f6f60000-0000-4000-b000-00000000000a', 'etc-a', 'Entries To Confirm A'),
  ('f6f60000-0000-4000-b000-00000000000b', 'etc-b', 'Entries To Confirm B'),
  ('f6f60000-0000-4000-b000-00000000000c', 'etc-c', 'Entries To Confirm C');

create function pg_temp.p(name text) returns uuid language sql as $$
  select p.id from people p where p.label = name
$$;

create function pg_temp.b(name text) returns uuid language sql as $$
  select ('f6f60000-0000-4000-b000-00000000000' || name)::uuid
$$;

insert into public.memberships (business_id, user_id, role, perms, active)
values
  (pg_temp.b('a'), pg_temp.p('owner'), 'owner', '{}', true),
  (pg_temp.b('a'), pg_temp.p('manager'), 'manager', '{}', true),
  (pg_temp.b('a'), pg_temp.p('worker'), 'worker', '{}', true),
  (pg_temp.b('a'), pg_temp.p('lead'), 'worker', '{clock.edit}', true),
  (pg_temp.b('a'), pg_temp.p('accountant'), 'accountant', '{}', true),
  (pg_temp.b('a'), pg_temp.p('in two'), 'worker', '{}', true),
  (pg_temp.b('b'), pg_temp.p('owner B'), 'owner', '{}', true),
  (pg_temp.b('b'), pg_temp.p('in two'), 'accountant', '{}', true),
  (pg_temp.b('c'), pg_temp.p('manager C'), 'manager', '{}', true);

insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.b('a'), 'time_clock', true, '{}'),
  (pg_temp.b('b'), 'time_clock', true, '{}'),
  (pg_temp.b('c'), 'time_clock', true, '{}')
on conflict (business_id, module_key)
  do update set enabled = excluded.enabled, settings = excluded.settings;

insert into public.platform_staff (user_id, role)
select pg_temp.p(label), 'onboarder'
from unnest(array['view as manager', 'view as worker', 'view as owner',
  'view expired', 'view ended']) as label;
insert into public.view_sessions (staff_id, business_id, role, started_at, expires_at, ended_at)
values
  (pg_temp.p('view as manager'), pg_temp.b('a'), 'manager', now(), now() + interval '2 hours', null),
  (pg_temp.p('view as worker'), pg_temp.b('a'), 'worker', now(), now() + interval '2 hours', null),
  (pg_temp.p('view as owner'), pg_temp.b('a'), 'owner', now(), now() + interval '2 hours', null),
  (pg_temp.p('view expired'), pg_temp.b('a'), 'manager', now() - interval '3 hours', now() - interval '1 hour', null),
  (pg_temp.p('view ended'), pg_temp.b('a'), 'manager', now() - interval '1 hour', now() + interval '1 hour', now() - interval '1 minute');

-- The window starts on 1 November in Israel, as the app asks it.
create function pg_temp.since() returns timestamptz language sql as $$
  select timestamptz '2026-11-01 00:00:00+02'
$$;

-- An entry of eight hours from `on_day` 06:00 UTC, or still open.
create function pg_temp.entry(
  business text,
  person text,
  on_day date,
  arrival text,
  departure text,
  approved timestamptz default null,
  still_open boolean default false,
  was_cancelled boolean default false
) returns void language sql as $$
  insert into public.time_entries (
    business_id, user_id, clock_in, clock_out, in_proof, out_proof,
    confirmed_at, cancelled_at, cancel_reason
  )
  values (
    pg_temp.b(business), pg_temp.p(person),
    (on_day + time '06:00') at time zone 'UTC',
    case when still_open then null else (on_day + time '14:00') at time zone 'UTC' end,
    arrival, case when still_open then null else departure end,
    approved,
    case when was_cancelled then now() end,
    case when was_cancelled then 'Entered twice' end
  )
$$;

-- The worker's: an arrival without a code; one they set for themselves;
-- a departure without a code made after the approval; one approved at the
-- departure's own moment; a cancelled one; two with codes; and today's,
-- still open, its departure not made yet.
select pg_temp.entry('a', 'worker', '2026-11-02', 'none', 'scan');
select pg_temp.entry('a', 'worker', '2026-11-03', 'self', 'scan');
select pg_temp.entry('a', 'worker', '2026-11-04', 'none', 'none',
  approved => timestamptz '2026-11-04 10:00:00+00');
select pg_temp.entry('a', 'worker', '2026-11-05', 'none', 'none',
  approved => timestamptz '2026-11-05 14:00:00+00');
select pg_temp.entry('a', 'worker', '2026-11-06', 'none', 'scan', was_cancelled => true);
select pg_temp.entry('a', 'worker', '2026-11-07', 'scan', 'scan');
select pg_temp.entry('a', 'worker', '2026-11-08', 'typed', 'owner');
select pg_temp.entry('a', 'worker', '2026-12-01', 'none', null, still_open => true);
-- Exactly at the window's start, and a microsecond before it.
insert into public.time_entries (business_id, user_id, clock_in, clock_out, in_proof, out_proof)
values
  (pg_temp.b('a'), pg_temp.p('worker'), pg_temp.since(), pg_temp.since() + interval '8 hours', 'none', 'scan'),
  (pg_temp.b('a'), pg_temp.p('lead'), pg_temp.since() - interval '1 microsecond',
    pg_temp.since() + interval '8 hours', 'none', 'scan');
-- Someone in two businesses: today's, set for themselves, still open.
select pg_temp.entry('a', 'in two', '2026-12-01', 'self', null, still_open => true);
-- The lead's own; the owner's own, set for themselves; the manager's own,
-- one without a code and one a correction of their own.
select pg_temp.entry('a', 'lead', '2026-11-10', 'none', 'scan');
select pg_temp.entry('a', 'owner', '2026-11-11', 'self', 'self');
select pg_temp.entry('a', 'manager', '2026-11-12', 'none', 'scan');
select pg_temp.entry('a', 'manager', '2026-11-13', 'manager', 'self');
-- B's owner, and C's manager.
select pg_temp.entry('b', 'owner B', '2026-11-02', 'none', 'scan');
select pg_temp.entry('c', 'manager C', '2026-11-02', 'none', 'scan');

-- Then C switches the clock off.
update public.business_modules set enabled = false
where business_id = pg_temp.b('c') and module_key = 'time_clock';

------------------------------------------------------------------------------
-- What everyone counts, against what they read

-- Every business, read as the table's owner: a viewer may read entries of a
-- business whose row RLS hides from them.
create temporary table every_business on commit drop as
select b.id from public.businesses b;
grant select on every_business to authenticated;

create temporary table seen (
  viewer uuid, business uuid, how text, own boolean, owner_only boolean, n integer
) on commit drop;
grant insert, select on seen to authenticated;

-- As `who`, signed in, in every business: the function's groups, and the
-- entries they read of the table under RLS kept by the app's rule, as
-- `entryToConfirm` and `getEntriesToConfirm` write it, grouped the same way.
create function pg_temp.look(who uuid, since timestamptz) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', who, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into seen
  select who, b.id, 'counted', c.own, c.owner_only, c.entries
  from every_business b
  cross join lateral public.entries_to_confirm_counts(b.id, since) c;
  insert into seen
  select who, r.business_id, 'read', r.own, r.owner_only, count(*)::integer
  from (
    select w.business_id, w.user_id = who as own,
      (w.arrival and w.in_proof = 'self') or (w.departure and w.out_proof = 'self')
        as owner_only,
      w.arrival or w.departure as waits
    from (
      select e.business_id, e.user_id, e.in_proof, e.out_proof,
        coalesce(e.in_proof in ('none', 'self'), false)
          and e.confirmed_at is null as arrival,
        coalesce(e.out_proof in ('none', 'self'), false)
          and (e.confirmed_at is null
            or (e.clock_out is not null and e.confirmed_at < e.clock_out)) as departure
      from public.time_entries e
      where e.cancelled_at is null
        and e.clock_in >= since
        and (e.in_proof in ('none', 'self') or e.out_proof in ('none', 'self'))
    ) as w
  ) as r
  where r.waits
  group by r.business_id, r.own, r.owner_only;
  perform set_config('role', 'postgres', true);
end;
$f$;

-- What the function counts for `who` in `business` now, as one line of
-- text: whose ("own" or "others"), "owner" when only an owner approves
-- them, and how many.
create function pg_temp.counts(
  who text,
  business text,
  since timestamptz default pg_temp.since()
) returns text language plpgsql as $f$
declare
  answer text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.p(who), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  select coalesce(string_agg(
      case when c.own then 'own' else 'others' end
        || case when c.owner_only then ' owner' else '' end
        || ' ' || c.entries,
      ', ' order by c.own, c.owner_only), '')
    into answer
  from public.entries_to_confirm_counts(pg_temp.b(business), since) c;
  perform set_config('role', 'postgres', true);
  return answer;
end;
$f$;

select pg_temp.look(u.id, timestamptz '2000-01-01 00:00:00+00') from auth.users u;

select is(
  (select count(*)::integer from (
    (select viewer, business, own, owner_only, n from seen where how = 'counted'
     except all
     select viewer, business, own, owner_only, n from seen where how = 'read')
    union all
    (select viewer, business, own, owner_only, n from seen where how = 'read'
     except all
     select viewer, business, own, owner_only, n from seen where how = 'counted')
  ) as differ),
  0,
  'everyone, the seed''s people too, counts in every business exactly the waiting entries they read under RLS, grouped the same way'
);

select ok(
  (select count(*) from seen where how = 'counted'
     and viewer in (select p.id from people p)) >= 15
  and (select max(n) from seen where how = 'counted') >= 4,
  'and the people here counted real groups'
);

------------------------------------------------------------------------------
-- What that means

select is(
  pg_temp.counts('owner', 'a'),
  'others 6, others owner 3, own owner 1',
  'an owner counts the business''s, their own and those set for oneself apart'
);

select is(
  pg_temp.counts('manager', 'a'),
  'others 5, others owner 3, own 1, own owner 1',
  'a manager counts the business''s, a correction of their own as owner only'
);

select is(
  pg_temp.counts('lead', 'a'),
  'others 5, others owner 4, own 1',
  'a worker holding clock.edit of their own counts the business''s, not the one before the window'
);

select is(
  pg_temp.counts('worker', 'a'),
  'own 4, own owner 1',
  'a worker counts their own: an approval at the departure''s moment settles it, a cancelled one never waits'
);

select is(
  pg_temp.counts('accountant', 'a'),
  'others 6, others owner 4',
  'the accountant reads the business''s hours, and the app asks nothing for them'
);

select is(
  pg_temp.counts('in two', 'a') || '|' || pg_temp.counts('in two', 'b'),
  'own owner 1|others 1',
  'someone in two businesses counts each as its own rule says: their own in one, the business''s in the other'
);

select is(
  pg_temp.counts('owner', 'b') || '|' || pg_temp.counts('owner B', 'a') || '|'
    || pg_temp.counts('owner B', 'b'),
  '||own 1',
  'nothing of a business one is not in'
);

select is(
  pg_temp.counts('manager C', 'c') || '|' || pg_temp.counts('nobody', 'a'),
  '|',
  'nothing in a business with the clock off, nothing for someone in no business'
);

select is(
  pg_temp.counts('view as manager', 'a') || '|' || pg_temp.counts('view as owner', 'a'),
  'others 6, others owner 4|others 6, others owner 4',
  'a view as a manager or as the owner counts the whole business, never as their own'
);

select is(
  pg_temp.counts('view as worker', 'a') || '|' || pg_temp.counts('view expired', 'a')
    || '|' || pg_temp.counts('view ended', 'a'),
  '||',
  'a view as a worker, an expired one and an ended one count nothing'
);

select is(
  pg_temp.counts('worker', 'a', pg_temp.since() + interval '1 microsecond')
    || '|' || pg_temp.counts('lead', 'a', pg_temp.since() - interval '1 microsecond'),
  -- From a microsecond later the worker's at the start is left out (own 4
  -- → 3); from a microsecond sooner the lead's own just before it comes in
  -- (own 1 → 2), and the worker's, at the start, counted already.
  'own 3, own owner 1|others 5, others owner 4, own 2',
  'an entry starting exactly at the window''s start counts, one a microsecond before it doesn''t'
);

set local role anon;
select throws_ok(
  $$select * from public.entries_to_confirm_counts(
    'f6f60000-0000-4000-b000-00000000000a', '2026-11-01 00:00:00+02')$$,
  '42501', null, 'anon may not count anyone''s hours'
);
reset role;

select ok(
  has_function_privilege('authenticated',
    'public.entries_to_confirm_counts(uuid, timestamptz)', 'execute')
  and not has_function_privilege('anon',
    'public.entries_to_confirm_counts(uuid, timestamptz)', 'execute')
  and not has_function_privilege('service_role',
    'public.entries_to_confirm_counts(uuid, timestamptz)', 'execute')
  and (
    select p.proacl is not null
      and not exists (
        select 1 from aclexplode(p.proacl) as a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      )
    from pg_proc p
    where p.oid = 'public.entries_to_confirm_counts(uuid, timestamptz)'::regprocedure
  ),
  'only someone signed in may call it: not anon, the secret key or PUBLIC'
);

select ok(
  (select not p.prosecdef and p.provolatile = 's'
     and exists (
       select 1 from unnest(p.proconfig) as c (setting)
       where c.setting in ('search_path=""', 'search_path=')
     )
   from pg_proc p
   where p.oid = 'public.entries_to_confirm_counts(uuid, timestamptz)'::regprocedure),
  'it runs as the caller (RLS decides what it counts), stable, with an empty search path'
);

-- The index holds the entries the function counts: the predicate below is
-- in the function word for word (its `e.` aside), and an index made of it
-- here is written by Postgres the same way as the migration's. The entries
-- above leave their deferred department check pending (departments D1), and
-- Postgres makes no index on a table with pending trigger events, so the
-- checks run first, as departments_on_shifts.test.sql does.
set constraints all immediate;
create index time_entries_waiting_check on public.time_entries (business_id, clock_in)
  where cancelled_at is null and ( (in_proof in ('none', 'self') and confirmed_at is null) or (out_proof in ('none', 'self') and (confirmed_at is null or confirmed_at < clock_out)) );
set constraints all deferred;

select ok(
  position(
    'and cancelled_at is null and ( (in_proof in (''none'', ''self'') and confirmed_at is null) or (out_proof in (''none'', ''self'') and (confirmed_at is null or confirmed_at < clock_out)) )'
    in (select regexp_replace(regexp_replace(p.prosrc, '\me\.', '', 'g'), '\s+', ' ', 'g')
        from pg_proc p
        where p.oid = 'public.entries_to_confirm_counts(uuid, timestamptz)'::regprocedure)
  ) > 0
  and (select pg_get_expr(i.indpred, i.indrelid) || ' on ' || pg_get_indexdef(i.indexrelid, 1, true)
         || ', ' || pg_get_indexdef(i.indexrelid, 2, true)
       from pg_index i
       where i.indexrelid = 'public.time_entries_waiting_idx'::regclass)
    = (select pg_get_expr(i.indpred, i.indrelid) || ' on ' || pg_get_indexdef(i.indexrelid, 1, true)
         || ', ' || pg_get_indexdef(i.indexrelid, 2, true)
       from pg_index i
       where i.indexrelid = 'public.time_entries_waiting_check'::regclass),
  'its index is on the business and the start, and its predicate is the function''s, word for word'
);

drop index public.time_entries_waiting_check;

select * from finish();
rollback;
