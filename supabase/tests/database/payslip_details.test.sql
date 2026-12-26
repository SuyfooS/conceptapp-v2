-- What a payslip is made from (20261226000500_payslip_details.sql; payslips
-- S2): the tables closed to everyone, the secret key included; written only
-- by a holder of pay and of the files who confirmed the duties, an owner's by
-- an owner, never one's own, never an accountant's, and never while real
-- values aren't open, the module is off or a demo keeps its files; each value
-- checked; the log naming parts and never a value; read by the person, and by
-- such a holder on an open step-up, logged; the employer's number and
-- address; kept, and purged with the business. Every write at 10:00 on 27
-- December 2026 in Israel. Fixed ids (d9…), numbers (050-080-xxxx) and slugs
-- (psd-…).
begin;
select plan(88);

-- A: 1 its owner, 2 a manager holding both, 3 Noa and 4 Yoav, workers, 5 the
-- accountant, 6 a worker who left, 7 a manager holding pay alone, 8 one
-- holding the files alone, 9 a second owner, 12 a manager holding both who
-- never confirmed the duties. 13 is on the ConceptApp team. B (the files off): 10 its owner, 11 a worker.
insert into auth.users (id, aud, role, phone)
select ('d9000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid,
  'authenticated', 'authenticated', '97250080' || lpad(n::text, 4, '0')
from generate_series(1, 13) as n;

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('d9000000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.biz(n integer) returns uuid language sql as $$
  select ('d9000000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.a() returns uuid language sql as $$ select pg_temp.biz(1) $$;
create function pg_temp.at() returns timestamptz language sql as $$
  select '2026-12-27 10:00+02'::timestamptz
$$;

insert into public.businesses (id, slug, name)
values (pg_temp.biz(1), 'psd-a', 'Payslips A'), (pg_temp.biz(2), 'psd-b', 'Payslips B');
insert into public.memberships (business_id, user_id, role, active, perms)
values
  (pg_temp.a(), pg_temp.p(1), 'owner', true, '{}'),
  (pg_temp.a(), pg_temp.p(2), 'manager', true, '{people.files,clock.payroll}'),
  (pg_temp.a(), pg_temp.p(3), 'worker', true, '{}'),
  (pg_temp.a(), pg_temp.p(4), 'worker', true, '{}'),
  (pg_temp.a(), pg_temp.p(5), 'accountant', true, '{}'),
  (pg_temp.a(), pg_temp.p(6), 'worker', false, '{}'),
  (pg_temp.a(), pg_temp.p(7), 'manager', true, '{clock.payroll}'),
  (pg_temp.a(), pg_temp.p(8), 'manager', true, '{people.files}'),
  (pg_temp.a(), pg_temp.p(9), 'owner', true, '{}'),
  (pg_temp.a(), pg_temp.p(12), 'manager', true, '{people.files,clock.payroll}'),
  (pg_temp.biz(2), pg_temp.p(10), 'owner', true, '{}'),
  (pg_temp.biz(2), pg_temp.p(11), 'worker', true, '{}');
insert into public.business_modules (business_id, module_key, enabled, settings)
values
  (pg_temp.a(), 'employee_files', true, '{}'),
  (pg_temp.a(), 'time_clock', true, '{}'),
  (pg_temp.biz(2), 'employee_files', false, '{}'),
  (pg_temp.biz(2), 'time_clock', true, '{}');
insert into private.file_acknowledgements (business_id, user_id, version)
select pg_temp.a(), pg_temp.p(n), private.file_duties_version()
from unnest(array[1, 2, 5, 7, 8, 9]) as n;
insert into private.file_acknowledgements (business_id, user_id, version)
values (pg_temp.biz(2), pg_temp.p(10), private.file_duties_version());

-- 'true' or 'false' as the write answers, or the refusal's code and hint.
create function pg_temp.try(query text) returns text language plpgsql as $$
declare
  answer text;
  code text;
  why text;
begin
  execute query into answer;
  return answer;
exception when others then
  get stacked diagnostics code = returned_sqlstate, why = pg_exception_hint;
  return code || case when coalesce(why, '') = '' then '' else ':' || why end;
end;
$$;
create function pg_temp.terms(actor integer, person integer, patch jsonb, month date default '2026-11-01')
returns text language sql as $$
  select pg_temp.try(format('select public.set_pay_terms(%L, %L, %L, %L, %L, %L)',
    pg_temp.p(actor), pg_temp.a(), pg_temp.p(person), month, patch, pg_temp.at()))
$$;
create function pg_temp.form(actor integer, person integer, month date, form jsonb)
returns text language sql as $$
  select pg_temp.try(format('select public.set_tax_form(%L, %L, %L, %L, %L, %L)',
    pg_temp.p(actor), pg_temp.a(), pg_temp.p(person), month, form, pg_temp.at()))
$$;
create function pg_temp.sign_in(n integer) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.p(n),
    'role', 'authenticated', 'session_id', pg_temp.p(n))::text, true);
  select set_config('role', 'authenticated', true);
$$;
create function pg_temp.read(person integer, month date default '2026-12-01')
returns jsonb language sql as $$
  select public.payslip_details(pg_temp.a(), pg_temp.p(person), month)
$$;

------------------------------------------------------------------------------
-- Closed tables and functions

select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated', 'service_role']) as r (role)
    cross join unnest(array['public.employee_pay_terms', 'public.employee_tax_forms',
      'private.payslip_employers']) as t (name)
    where has_table_privilege(r.role, t.name, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  ),
  'nobody touches the tables, the secret key included'
);
select ok(
  not has_function_privilege('authenticated', 'public.set_pay_terms(uuid, uuid, uuid, date, jsonb, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'public.set_tax_form(uuid, uuid, uuid, date, jsonb, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.payslip_details(uuid, uuid, date)', 'execute'),
  'the browser writes nothing, and nobody signed out reads'
);
select ok(
  has_function_privilege('service_role', 'public.set_pay_terms(uuid, uuid, uuid, date, jsonb, timestamptz)', 'execute')
  and has_function_privilege('service_role', 'public.set_tax_form(uuid, uuid, uuid, date, jsonb, timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.payslip_details(uuid, uuid, date)', 'execute'),
  'the server writes, and the signed-in read'
);

------------------------------------------------------------------------------
-- Who may write

select is(pg_temp.terms(1, 3, '{"sex": "female"}'), '55000:not_open',
  'a business that isn''t a demo takes nothing until real values are open');
update private.file_settings set real_values = true, changed_at = now();
select is(
  pg_temp.try(format('select public.set_pay_terms(%L, %L, %L, ''2026-11-01'', %L)',
    pg_temp.p(10), pg_temp.biz(2), pg_temp.p(11), '{"sex": "male"}')),
  '42501:off', 'nor one with the hiring file off');
insert into private.demo_businesses (business_id, definition)
values (pg_temp.biz(2), '{"slug": "psd-b"}');
update public.business_modules set enabled = true
where business_id = pg_temp.biz(2) and module_key = 'employee_files';
select is(
  pg_temp.try(format('select public.set_tax_form(%L, %L, %L, ''2026-11-01'', null)',
    pg_temp.p(10), pg_temp.biz(2), pg_temp.p(11))),
  '55000:demo', 'nor a demo that keeps its files');
select is(pg_temp.terms(3, 4, '{"sex": "male"}'), '42501', 'a worker writes nobody''s');
select is(pg_temp.terms(3, 3, '{"sex": "female"}'), '42501', 'nor their own');
select is(pg_temp.terms(7, 3, '{"sex": "female"}'), '42501', 'pay alone isn''t enough');
select is(pg_temp.terms(8, 3, '{"sex": "female"}'), '42501', 'nor the files alone');
select is(pg_temp.terms(12, 3, '{"sex": "female"}'), '42501:ack', 'nor both before the duties');
select is(pg_temp.terms(10, 3, '{"sex": "female"}'), '42501', 'another business''s owner writes nothing here');
select is(pg_temp.terms(2, 1, '{"sex": "male"}'), '42501:owner', 'an owner''s, only an owner');
select is(pg_temp.terms(1, 1, '{"sex": "male"}'), '42501:own', 'and never one''s own');
select is(pg_temp.terms(9, 1, '{"sex": "male"}'), 'true', 'another owner does');
select is(pg_temp.terms(1, 5, '{"sex": "male"}'), '22023:not_staff', 'an accountant has no payslip here');
select is(pg_temp.terms(1, 11, '{"sex": "male"}'), 'P0002', 'nor someone of another business');
select is(pg_temp.terms(2, 6, '{"sex": "male"}'), 'true', 'someone who left still does');
select is(pg_temp.form(7, 3, '2026-01-01', 'null'), '42501', 'the 101''s figures ask the same');
update public.business_modules set enabled = false
where business_id = pg_temp.a() and module_key = 'time_clock';
select is(pg_temp.terms(1, 3, '{"sex": "female"}'), '42501:off', 'with the clock off, nothing');
update public.business_modules set enabled = true
where business_id = pg_temp.a() and module_key = 'time_clock';

------------------------------------------------------------------------------
-- The terms

select is(pg_temp.terms(5, 3, '{"religion": "x"}'), '22023', 'a part that isn''t one is refused');
select is(pg_temp.terms(5, 3, '[]'), '22023', 'and what isn''t an object');
select is(pg_temp.terms(5, 3, '{"sex": "x"}'), '22023', 'a sex the order knows');
select is(pg_temp.terms(5, 3, '{"retired": "yes"}'), '22023', 'yes or no');
select is(pg_temp.terms(5, 3, '{"benefit": "x"}'), '22023', 'a benefit it knows');
select is(pg_temp.terms(5, 3,
  '{"pension": {"by": "contract", "employee": 599, "employer": 650, "severance": 600, "past_average": false, "wait": 6}}'),
  '22023', 'a rate never under the order''s');
select is(pg_temp.terms(5, 3, '{"pension": {"by": "contract", "employee": 600, "severance": 600, "past_average": false, "wait": 6}}'),
  '22023', 'and all three');
select is(pg_temp.terms(5, 3, '{"travel": {"agorot": 1600}}'), '22023', 'travel by something');
select is(pg_temp.terms(5, 3, '{"travel": {"by": "day", "agorot": 16.5}}'), '22023', 'in whole agorot');
select is(pg_temp.terms(5, 3, '{"leave": {"on": "2026-12-28", "vacation": 0, "sick": 0}}'),
  '22023', 'days left on a day that came');
select is(pg_temp.terms(5, 3, '{"leave": {"on": "2026-02-30", "vacation": 0, "sick": 0}}'),
  '22023', 'and is one');
select is(pg_temp.terms(5, 3, '{"travel": {"by": "month", "agorot": 22500, "most": 1}}'), '22023',
  'only a daily fare has a most');
select is(pg_temp.terms(5, 3, '{"sex": "female"}', '2026-11-02'), '22023', 'from the first of a month');
select is(pg_temp.terms(5, 3, '{"sex": "female"}', '2024-11-01'), '22023', 'around this year');
select is(
  pg_temp.terms(5, 3, '{"sex": "female", "retired": false,
    "pension": {"by": "contract", "employee": 700, "employer": 750, "severance": 833, "past_average": true, "wait": 0},
    "travel": {"by": "day", "agorot": 1600, "most": 22500},
    "leave": {"on": "2026-11-30", "vacation": -150, "sick": 1850, "a_year": 1400}}'),
  'true', 'the accountant writes them');
select is(pg_temp.terms(5, 3, '{"sex": "female", "travel": {"by": "day", "agorot": 1600, "most": 22500}}',
  '2026-12-01'), 'false', 'what holds already changes nothing');
select is(pg_temp.terms(1, 3, '{"travel": {"by": "none"}, "benefit": "disabilityPension"}', '2026-12-01'),
  'true', 'a later month changes from it on');
select results_eq(
  $$select a.details from public.audit_log a
    where a.business_id = pg_temp.a() and a.action = 'employee.pay_terms'
      and a.details ->> 'person' = pg_temp.p(3)::text
    order by a.id$$,
  $$values (jsonb_build_object('person', pg_temp.p(3))), (jsonb_build_object('person', pg_temp.p(3)))$$,
  'the log says whose changed, never which part');
-- A sex is not of a month.
select is(pg_temp.terms(5, 4, '{"travel": {"by": "none"}}'), 'true', 'a row with no sex');
select is(pg_temp.terms(5, 4, '{"sex": "male"}', '2026-12-01'), 'true', 'said a month later');
select is(
  (select array_agg(t.sex order by t.from_month) from public.employee_pay_terms t
   where t.business_id = pg_temp.a() and t.user_id = pg_temp.p(4)),
  '{male,male}'::text[], 'is on every row');

------------------------------------------------------------------------------
-- The 101

select is(pg_temp.form(1, 3, '2024-01-01', '{"main": true, "points": 225, "elsewhere": false}'),
  '22023', 'a year around this one');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": true, "elsewhere": false}'), '22023',
  'a main job has credit points');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": false, "points": 225, "elsewhere": true}'), '22023',
  'a second one none');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": true, "points": 225, "elsewhere": false, "children": 2}'),
  '22023', 'and never why');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": true, "points": 225, "elsewhere": false,
    "certificate": {"rate": 1500, "up_to": null, "to": 13}}'),
  '22023', 'a certificate ends in a month');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": true, "points": 225, "elsewhere": false}'), 'true',
  'a main job is kept');
select is(pg_temp.form(1, 3, '2026-01-01', '{"main": true, "points": 225, "elsewhere": false}'), 'false',
  'the same again changes nothing');
select is(pg_temp.form(1, 3, '2026-08-01', '{"main": true, "points": 225, "elsewhere": false,
    "certificate": {"rate": 1500, "up_to": null, "to": 7}}'),
  '22023', 'and not before it starts');
select is(pg_temp.form(1, 3, '2026-12-01', '{"main": true, "points": 275, "elsewhere": false}'), 'true',
  'the points change inside the year');
select is(pg_temp.form(2, 3, '2027-01-01', '{"main": false, "points": null, "elsewhere": true,
    "certificate": {"rate": 1500, "up_to": 400000, "to": 6}}'),
  'true', 'next year''s, a second job with a certificate');
select is(pg_temp.form(2, 4, '2026-01-01', '{"main": true, "points": 275, "elsewhere": false}'), 'true',
  'someone else''s');
select is(pg_temp.form(2, 4, '2026-01-01', 'null'), 'true', 'and taken off');
select is(pg_temp.form(2, 4, '2026-01-01', 'null'), 'false', 'once');
select results_eq(
  $$select a.details from public.audit_log a
    where a.business_id = pg_temp.a() and a.action = 'employee.tax_form'
    order by a.id$$,
  $$values
    (jsonb_build_object('person', pg_temp.p(3), 'year', 2026, 'cleared', false)),
    (jsonb_build_object('person', pg_temp.p(3), 'year', 2026, 'cleared', false)),
    (jsonb_build_object('person', pg_temp.p(3), 'year', 2027, 'cleared', false)),
    (jsonb_build_object('person', pg_temp.p(4), 'year', 2026, 'cleared', false)),
    (jsonb_build_object('person', pg_temp.p(4), 'year', 2026, 'cleared', true))$$,
  'the log says whose and which year, never a figure');

------------------------------------------------------------------------------
-- Reading

insert into public.employee_details (business_id, user_id, birth_date, pension_answer, pension_fund)
values (pg_temp.a(), pg_temp.p(3), '1994-03-01', 'existing', 'menora');
insert into public.employee_tax_years (business_id, user_id, tax_year, status, route)
values (pg_temp.a(), pg_temp.p(3), 2026, 'accepted', 'print');
insert into private.file_step_ups (user_id, session_id, business_id, active_at)
select pg_temp.p(n), pg_temp.p(n), pg_temp.a(), now() from unnest(array[2, 8]) as n;

select pg_temp.sign_in(3);
select is(pg_temp.read(3), jsonb_build_object(
    'access', 'self',
    'terms', '{"sex": "female", "retired": false, "benefit": "disabilityPension",
      "pension": {"by": "contract", "employee": 700, "employer": 750, "severance": 833, "past_average": true, "wait": 0},
      "travel": {"by": "none"},
      "leave": {"on": "2026-11-30", "vacation": -150, "sick": 1850, "a_year": 1400}}'::jsonb,
    'tax_form', '{"main": true, "points": 275, "certificate": null, "elsewhere": false}'::jsonb,
    'tax_status', 'accepted', 'birth_date', '1994-03-01',
    'pension_answer', 'existing', 'pension_fund', 'menora'),
  'the person reads their own, whole');
select is(
  (select jsonb_build_array(x.f -> 'tax_form' -> 'points', x.f -> 'terms' -> 'travel',
     x.f -> 'terms' -> 'benefit') from (select pg_temp.read(3, '2026-11-01') as f) as x),
  '[225, {"by": "day", "agorot": 1600, "most": 22500}, null]'::jsonb,
  'an earlier month as it was');
select is(pg_temp.read(3, '2026-10-01') -> 'terms', 'null'::jsonb, 'and before any, nothing');
select is(pg_temp.read(3, '2027-01-01') -> 'tax_form',
  '{"main": false, "points": null, "elsewhere": true,
    "certificate": {"rate": 1500, "up_to": 400000, "to": 6}}'::jsonb,
  'each year its own 101');
select is(pg_temp.read(4) ->> 'reason', 'not_holder', 'and nobody else''s');
select pg_temp.sign_in(4);
select is(pg_temp.read(4) -> 'tax_form', 'null'::jsonb, 'nothing entered reads as nothing');
select pg_temp.sign_in(2);
select is(pg_temp.read(3) ->> 'access', 'holder', 'a holder of both reads it');
select is(pg_temp.read(3) ->> 'access', 'holder', 'and again');
select pg_temp.sign_in(8);
select is(pg_temp.read(3) ->> 'reason', 'not_holder', 'one of the files alone doesn''t');
select pg_temp.sign_in(7);
select is(pg_temp.read(3) ->> 'reason', 'not_holder', 'nor one of pay alone');
select pg_temp.sign_in(1);
select is(pg_temp.read(3) ->> 'reason', 'step_up', 'an owner without a code waits for one');
select pg_temp.sign_in(10);
select is(pg_temp.read(3) ->> 'reason', 'not_member', 'another business''s owner reads nothing');
reset role;
insert into public.profiles (id) values (pg_temp.p(13)) on conflict do nothing;
insert into public.platform_staff (user_id, role) values (pg_temp.p(13), 'platform_admin');
insert into public.view_sessions (staff_id, business_id, role)
values (pg_temp.p(13), pg_temp.a(), 'accountant');
select pg_temp.sign_in(13);
select is(pg_temp.read(3) ->> 'reason', 'viewing', 'a view session reads nothing');
select is(public.payslip_employer(pg_temp.a()) ->> 'reason', 'viewing', 'the employer''s neither');
select set_config('request.jwt.claims', '', true);
select is(pg_temp.read(3), null, 'nor someone signed out');
reset role;
select is(
  (select count(*)::integer from public.audit_log a
   where a.business_id = pg_temp.a() and a.action = 'employee.view' and a.actor_id = pg_temp.p(2)),
  1, 'a holder''s reads are logged once a day');
select is(
  (select count(*)::integer from public.audit_log a
   where a.business_id = pg_temp.a() and a.action = 'employee.view_denied'),
  7, 'and every refusal is');

------------------------------------------------------------------------------
-- The employer's number and address

create function pg_temp.employer(actor integer, number text, address text) returns text language sql as $$
  select pg_temp.try(format('select public.set_payslip_employer(%L, %L, %L, %L)',
    pg_temp.p(actor), pg_temp.a(), number, address))
$$;
select is(pg_temp.employer(1, '51234567', 'Herzl 1'), '22023', 'the number is nine digits');
select is(pg_temp.employer(1, '512345678', ''), '22023', 'and the address says something');
select is(pg_temp.employer(7, '512345678', 'Herzl 1'), '42501', 'set by whoever holds both');
select is(pg_temp.employer(12, '512345678', 'Herzl 1'), '42501:ack', 'after the duties');
select is(pg_temp.employer(1, '512345678', 'Herzl 1'), 'true', 'an owner sets them');
select is(pg_temp.employer(1, '512345678', 'Herzl 1'), 'false', 'once');
select is(
  (select a.details from public.audit_log a
   where a.business_id = pg_temp.a() and a.action = 'employee.payslip_employer'),
  '{}'::jsonb, 'the log holds neither');
select pg_temp.sign_in(2);
select is(public.payslip_employer(pg_temp.a()),
  '{"access": "holder", "employer": {"number": "512345678", "address": "Herzl 1"}}'::jsonb,
  'a holder of both reads them');
select pg_temp.sign_in(3);
select is(public.payslip_employer(pg_temp.a()) ->> 'reason', 'not_holder', 'a worker doesn''t');
select pg_temp.sign_in(1);
select is(public.payslip_employer(pg_temp.a()) ->> 'reason', 'step_up', 'nor an owner without a code');
reset role;
update public.business_modules set enabled = false
where business_id = pg_temp.a() and module_key = 'employee_files';
select pg_temp.sign_in(2);
select is(pg_temp.read(3) ->> 'reason', 'off', 'with the files off, nobody reads');
reset role;

------------------------------------------------------------------------------
-- Kept, guarded and purged

select is(
  pg_temp.try('delete from public.employee_pay_terms'), '42501', 'nothing deletes the terms');
select is(
  pg_temp.try('delete from public.employee_tax_forms'), '42501',
  'nor a year''s figures, but their own function');
select is(private.audit_guard_problems(), '{}'::text[], 'the nightly check finds the guards');
grant select on public.employee_tax_forms to service_role;
select is(private.audit_guard_problems(), '{employee_tax_forms:service_role}'::text[],
  'and names one that is open');
select private.purge_business_records(pg_temp.a());
select is(
  (select count(*)::integer from public.employee_pay_terms t where t.business_id = pg_temp.a())
  + (select count(*)::integer from public.employee_tax_forms f where f.business_id = pg_temp.a())
  + (select count(*)::integer from private.payslip_employers e where e.business_id = pg_temp.a()),
  0, 'a purge takes all of it');

select * from finish();
rollback;
