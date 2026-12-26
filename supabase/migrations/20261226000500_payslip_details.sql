-- Payslips, step 2 (docs/agent/plans/payslips-plan.md S2; Orel, 26 December
-- 2026: the app works payslips out and makes them): what a payslip needs of a
-- person and of the business that the app didn't keep. The database alone: no
-- screen writes any of it yet, and no payslip is kept here (S3).
--
--   by month   a payslip is made after its month ended, so what changes keeps
--              from when: each row holds from its month until the next row's.
--   terms      public.employee_pay_terms: the person's sex (the pension
--              order's age differs by it; not of a month, so the same on all
--              their rows), whether they draw a pension from earlier work, a
--              pension from National Insurance that changes its rates, the
--              pension by the order or by a better contract (its rates, its
--              wait, past the average wage), travel, and the vacation and
--              sick days they had on a day. Null is not said yet, apart from
--              'none' and 'order', which someone said: the engine says what
--              is missing, never guesses.
--   101        public.employee_tax_forms: the figures of the year's Form 101
--              that tax is worked out from (a main job or a second one,
--              credit points, a tax certificate and its last month, National
--              Insurance taken elsewhere), from a month until the next row's
--              or the end of the tax year. Never why: no child, spouse or
--              address, and no form. public.employee_tax_years keeps where
--              the form stands.
--   employer   private.payslip_employers: the employer's number (a company's,
--              or a self-employed owner's ID) and address, which a payslip
--              must say. Not module settings: every member reads those, and
--              the log keeps their values.
--   the file   they are part of the hiring file, with its guards: closed
--              while the module is off, in a demo that keeps its files and
--              until real values are open (private.check_file_writes); no
--              privilege on the tables for anyone, the secret key included.
--   writes     by whoever holds both clock.payroll and people.files and
--              confirmed the duties: an owner, the accountant, or whom an
--              owner gave both. An owner's only by an owner, never one's own,
--              never an accountant's. With the secret key; the step-up is the
--              caller's to ask, as for the file's other writes.
--   reads      public.payslip_details(business, person, for_month), under the
--              person's session: their own, or anyone's (an owner's too, as
--              the file's read) for such a holder on an open step-up. The
--              day's view is logged as the file's is, and a refusal too. It
--              also answers what the file holds that a payslip rests on: the
--              birth date, the pension's answer and fund, and the 101's mark.
--              public.payslip_employer(business): such a holder's alone. A
--              view session reads nothing.
--   the log    employee.pay_terms {person}, employee.tax_form {person, year,
--              cleared} and employee.payslip_employer {}: never a value, and
--              never which part: that a benefit changed says there is one.
--              Holders of the files alone read these rows.
--
-- Locks: the person's file (private.file_lock), then their rows. Nothing
-- after them but the log, so no cycle with the file's own writers.
--
-- It replaces, from their latest versions and with only these changes:
-- private.purge_business_records (20261127000700_absences.sql's) and
-- private.audit_guard_problems (20261126000200_employee_files.sql's) with the
-- tables. The same signatures; revoked again all the same.

------------------------------------------------------------------------------
-- 1. The tables

create table public.employee_pay_terms (
  business_id uuid not null,
  user_id uuid not null,
  -- The first day of the month it holds from, until the next row's.
  from_month date not null check (extract(day from from_month) = 1),
  sex text check (sex in ('female', 'male')),
  -- Retired and paid a pension from earlier work: the order leaves them out.
  draws_pension boolean,
  -- A pension from National Insurance that changes its rates, or 'none'.
  insurance_benefit text
    check (insurance_benefit in ('none', 'oldAgePension', 'disabilityPension')),
  pension_by text check (pension_by in ('order', 'contract')),
  -- The contract's rates in basis points, never under the order's.
  pension_employee_bp smallint check (pension_employee_bp between 600 and 2000),
  pension_employer_bp smallint check (pension_employer_bp between 650 and 2000),
  pension_severance_bp smallint check (pension_severance_bp between 600 and 833),
  -- The contract counts pension on pay past the average wage too.
  pension_past_average boolean,
  -- Its wait in months, 0 from the first day.
  pension_wait_months smallint check (pension_wait_months between 0 and 6),
  -- Travel: none, an amount for each day worked (and at most so much a
  -- month, or null), or one for the month.
  travel_by text check (travel_by in ('none', 'day', 'month')),
  travel_agorot integer check (travel_agorot between 1 and 1000000),
  travel_most_agorot integer check (travel_most_agorot between 1 and 1000000),
  -- What was left at the end of a day, in hundredths of a day; vacation may
  -- be overdrawn.
  leave_on date,
  vacation_left smallint check (vacation_left between -10000 and 30000),
  sick_left smallint check (sick_left between 0 and 30000),
  -- The contract's vacation days a year, in hundredths; null: the law's.
  vacation_a_year smallint check (vacation_a_year between 100 and 10000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id, from_month),
  foreign key (business_id, user_id)
    references public.memberships (business_id, user_id) on delete restrict,
  check (
    num_nulls(pension_employee_bp, pension_employer_bp, pension_severance_bp,
      pension_past_average, pension_wait_months)
    = case when pension_by is not distinct from 'contract' then 0 else 5 end
  ),
  check (coalesce(travel_by in ('day', 'month'), false) = (travel_agorot is not null)),
  check (travel_by is not distinct from 'day' or travel_most_agorot is null),
  check (num_nulls(leave_on, vacation_left, sick_left) in (0, 3)),
  check (leave_on is not null or vacation_a_year is null)
);

create index employee_pay_terms_updated_by_idx on public.employee_pay_terms (updated_by);

create table public.employee_tax_forms (
  business_id uuid not null,
  user_id uuid not null,
  -- The first day of the month it holds from, until the next row's or the
  -- end of its tax year.
  from_month date not null check (extract(day from from_month) = 1),
  -- Their main job: the brackets, less the credit points. A second job has
  -- none here, and is taxed by its certificate or at the top rate.
  main_job boolean not null,
  -- In hundredths: 2.25 points are 225.
  credit_points smallint check (credit_points between 0 and 5000),
  -- A tax certificate (תיאום מס): one rate, up to an amount a month (null: no
  -- limit), from from_month through this month of the year.
  certificate_bp smallint check (certificate_bp between 0 and 5000),
  certificate_up_to integer check (certificate_up_to > 0),
  certificate_to smallint check (certificate_to between 1 and 12),
  -- Another employer already takes National Insurance's reduced rate.
  insured_elsewhere boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id, from_month),
  foreign key (business_id, user_id)
    references public.memberships (business_id, user_id) on delete restrict,
  check (main_job = (credit_points is not null)),
  check ((certificate_bp is null) = (certificate_to is null)),
  check (certificate_bp is not null or certificate_up_to is null),
  check (certificate_to >= extract(month from from_month))
);

create index employee_tax_forms_updated_by_idx on public.employee_tax_forms (updated_by);

create table private.payslip_employers (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  -- A company's number, or a self-employed owner's ID.
  employer_number text not null check (employer_number ~ '^[0-9]{9}$'),
  address text not null
    check (char_length(address) between 1 and 120 and address = btrim(address)),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create index payslip_employers_updated_by_idx on private.payslip_employers (updated_by);

alter table public.employee_pay_terms enable row level security;
alter table public.employee_tax_forms enable row level security;
alter table private.payslip_employers enable row level security;

-- No policies and no privileges, the secret key's included, as the file's.
revoke all on public.employee_pay_terms, public.employee_tax_forms, private.payslip_employers
  from public, anon, authenticated, service_role;

comment on table public.employee_pay_terms is
  'What a payslip needs of a person beyond hours and wages, from a month until the next row: sex, pensions drawn, the contract''s pension rates, travel, and vacation and sick days left on a day. Nothing selects it, service_role included: read through public.payslip_details (logged), written through public.set_pay_terms; deleted only by a demo reset (private.purge_business_records).';
comment on table public.employee_tax_forms is
  'The figures of each year''s accepted Form 101 that tax is worked out from: main or second job, credit points, a certificate, National Insurance elsewhere. Never why, and never the form. Read through public.payslip_details (logged), written through public.set_tax_form; deleted there, or by a demo reset.';

comment on table private.payslip_employers is
  'The employer''s number (a self-employed owner''s is their ID) and address, for payslips. Read through public.payslip_employer, written through public.set_payslip_employer.';

-- Someone's terms are kept as their file is. A year's figures go only with
-- their own function, which names the business and the person here.
create trigger employee_pay_terms_kept before delete on public.employee_pay_terms
  for each row execute function private.refuse_file_record_delete();

create function private.refuse_tax_form_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.deleting_allowed(old.business_id, null::uuid)
    and coalesce(current_setting('ca.tax_form_clear', true), '')
      <> old.business_id::text || ':' || old.user_id::text
  then
    raise exception 'Files are kept: nothing deletes them' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger employee_tax_forms_kept before delete on public.employee_tax_forms
  for each row execute function private.refuse_tax_form_delete();

------------------------------------------------------------------------------
-- 2. Helpers

-- A whole number within its bounds, or a refusal (22023) naming what it is.
create function private.whole_in(value jsonb, lowest integer, highest integer, what text)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  typed text := value #>> '{}'::text[];
begin
  if jsonb_typeof(value) is distinct from 'number' or typed !~ '^-?[0-9]{1,9}$' then
    raise exception '% is a whole number', what using errcode = '22023';
  end if;
  if typed::integer < lowest or typed::integer > highest then
    raise exception '% is out of range', what using errcode = '22023';
  end if;
  return typed::integer;
end;
$$;

-- The first day of a month a payslip may be prepared from: from last year's
-- January to next year's December, or a refusal (22023).
create function private.payslip_month(from_day date, today date)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if from_day is null or extract(day from from_day) <> 1
    or extract(year from from_day) not between
      extract(year from today) - 1 and extract(year from today) + 1
    or from_day < '2026-01-01'::date
  then
    raise exception 'The first day of a month around this year' using errcode = '22023';
  end if;
  return from_day;
end;
$$;

-- `actor` prepares payslips in the business, or a refusal: the file open for
-- writes, the clock on, and a holder of pay and of the files.
create function private.check_payslip_maker(business uuid, actor uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.check_file_writes(business);
  if not private.module_enabled(business, 'time_clock'::public.module_key) then
    raise exception 'The time clock is off here' using errcode = '42501', hint = 'off';
  end if;
  perform private.check_file_actor(business, actor);
  if not private.holds_perm(business, actor, 'clock.payroll') then
    raise exception 'Pay holders only' using errcode = '42501';
  end if;
  if not private.holds_files(business, actor) then
    raise exception 'Holders of the files only' using errcode = '42501';
  end if;
end;
$$;

-- `actor` may write what `person`'s payslip is made from, or a refusal: who
-- prepares payslips and confirmed the duties, an owner's only by an owner,
-- never their own.
create function private.check_payslip_writer(business uuid, actor uuid, person uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  person_role public.member_role;
begin
  -- Access first, so someone without it never learns who is in the team.
  perform private.check_payslip_maker(business, actor);
  if person is not distinct from actor then
    raise exception 'Someone else sets your own' using errcode = '42501', hint = 'own';
  end if;
  person_role := private.file_person_role(business, person);
  perform private.check_file_holder(business, actor, person_role);
end;
$$;

------------------------------------------------------------------------------
-- 3. Writing the terms

-- Set some of what a person's payslip is made from, from `from_day` (the
-- first of a month), for `actor`, with the secret key. The month's row starts
-- as the one before it reads, and rows of later months stay as they are.
-- `patch` holds only the parts to change, each whole, null for not said:
--   sex       'female' or 'male', on every row of theirs
--   retired   whether they draw a pension from earlier work
--   benefit   'none', 'oldAgePension' or 'disabilityPension'
--   pension   {by: 'order'}, or {by: 'contract', employee, employer,
--             severance, past_average, wait}: rates in basis points, and the
--             months until it starts
--   travel    {by: 'none'}, {by: 'day', agorot, most} (most a month, or
--             null) or {by: 'month', agorot}
--   leave     {on, vacation, sick, a_year}: days left at the end of `on`, in
--             hundredths, and the contract's vacation days a year or null
-- True when something changed. The log says whose, never what.
create function public.set_pay_terms(
  actor uuid,
  business uuid,
  person uuid,
  from_day date,
  patch jsonb,
  at_time timestamptz default now()
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  set_on timestamptz := coalesce(at_time, now());
  local_today date;
  part jsonb;
  was public.employee_pay_terms%rowtype;
  became public.employee_pay_terms%rowtype;
begin
  perform private.check_payslip_writer(business, actor, person);
  if not private.file_keys_ok(patch, '{sex,retired,benefit,pension,travel,leave}'::text[]) then
    raise exception 'Not what a payslip is made from' using errcode = '22023';
  end if;
  local_today := private.file_today(business, set_on);

  perform private.payslip_month(from_day, local_today);

  perform private.file_lock(business, person);
  -- What held in that month until now.
  select * into was
  from public.employee_pay_terms t
  where t.business_id = business and t.user_id = person and t.from_month <= from_day
  order by t.from_month desc
  limit 1;
  if not found then
    was.business_id := business;
    was.user_id := person;
    select t.sex into was.sex
    from public.employee_pay_terms t
    where t.business_id = business and t.user_id = person
    limit 1;
  end if;
  became := was;

  if patch ? 'sex' then
    if (patch -> 'sex') not in ('"female"'::jsonb, '"male"'::jsonb, 'null'::jsonb) then
      raise exception 'Not a sex the order knows' using errcode = '22023';
    end if;
    became.sex := patch ->> 'sex';
  end if;

  if patch ? 'retired' then
    if jsonb_typeof(patch -> 'retired') not in ('boolean', 'null') then
      raise exception 'Say whether they draw a pension' using errcode = '22023';
    end if;
    became.draws_pension := (patch ->> 'retired')::boolean;
  end if;

  if patch ? 'benefit' then
    if (patch -> 'benefit')
      not in ('"none"'::jsonb, '"oldAgePension"'::jsonb, '"disabilityPension"'::jsonb, 'null'::jsonb)
    then
      raise exception 'Not a benefit National Insurance knows' using errcode = '22023';
    end if;
    became.insurance_benefit := patch ->> 'benefit';
  end if;

  if patch ? 'pension' then
    part := patch -> 'pension';
    became.pension_by := null;
    became.pension_employee_bp := null;
    became.pension_employer_bp := null;
    became.pension_severance_bp := null;
    became.pension_past_average := null;
    became.pension_wait_months := null;
    if jsonb_typeof(part) <> 'null' then
      if part = '{"by": "order"}'::jsonb then
        became.pension_by := 'order'::text;
      elsif private.file_keys_ok(
          part, '{by,employee,employer,severance,past_average,wait}'::text[]
        )
        and coalesce(part -> 'by', 'null'::jsonb) = '"contract"'::jsonb
        and coalesce(jsonb_typeof(part -> 'past_average'), 'null'::text) = 'boolean'
      then
        became.pension_by := 'contract'::text;
        became.pension_employee_bp := private.whole_in(part -> 'employee', 600, 2000, 'The employee''s rate')::smallint;
        became.pension_employer_bp := private.whole_in(part -> 'employer', 650, 2000, 'The employer''s rate')::smallint;
        became.pension_severance_bp := private.whole_in(part -> 'severance', 600, 833, 'The severance rate')::smallint;
        became.pension_past_average := (part ->> 'past_average')::boolean;
        became.pension_wait_months := private.whole_in(part -> 'wait', 0, 6, 'The wait')::smallint;
      else
        raise exception 'Not a pension''s terms' using errcode = '22023';
      end if;
    end if;
  end if;

  if patch ? 'travel' then
    part := patch -> 'travel';
    became.travel_by := null;
    became.travel_agorot := null;
    became.travel_most_agorot := null;
    if jsonb_typeof(part) <> 'null' then
      if part = '{"by": "none"}'::jsonb then
        became.travel_by := 'none'::text;
      elsif private.file_keys_ok(part, '{by,agorot,most}'::text[])
        and coalesce(part -> 'by', 'null'::jsonb) in ('"day"'::jsonb, '"month"'::jsonb)
      then
        became.travel_by := part ->> 'by';
        became.travel_agorot := private.whole_in(part -> 'agorot', 1, 1000000, 'Travel');
        if jsonb_typeof(coalesce(part -> 'most', 'null'::jsonb)) <> 'null' then
          if became.travel_by <> 'day' then
            raise exception 'Only a daily fare has a most' using errcode = '22023';
          end if;
          became.travel_most_agorot := private.whole_in(part -> 'most', 1, 1000000, 'A month''s travel');
        end if;
      else
        raise exception 'Travel is none, by the day or by the month' using errcode = '22023';
      end if;
    end if;
  end if;

  if patch ? 'leave' then
    part := patch -> 'leave';
    if jsonb_typeof(part) = 'null' then
      became.leave_on := null;
      became.vacation_left := null;
      became.sick_left := null;
      became.vacation_a_year := null;
    else
      if not private.file_keys_ok(part, '{on,vacation,sick,a_year}'::text[]) then
        raise exception 'Not days left' using errcode = '22023';
      end if;
      became.leave_on := private.file_day(part -> 'on', 'The day they were left on');
      if became.leave_on > local_today
        or became.leave_on < (local_today - interval '2 years')::date
      then
        raise exception 'Days left are of the last two years' using errcode = '22023';
      end if;
      became.vacation_left := private.whole_in(part -> 'vacation', -10000, 30000, 'Vacation days')::smallint;
      became.sick_left := private.whole_in(part -> 'sick', 0, 30000, 'Sick days')::smallint;
      became.vacation_a_year := case
        when jsonb_typeof(coalesce(part -> 'a_year', 'null'::jsonb)) <> 'null'
          then private.whole_in(part -> 'a_year', 100, 10000, 'Vacation days a year')::smallint
      end;
    end if;
  end if;

  if became is not distinct from was then
    return false;
  end if;

  became.from_month := from_day;
  became.updated_by := actor;
  became.updated_at := set_on;
  insert into public.employee_pay_terms as t
  select (became).*
  on conflict (business_id, user_id, from_month) do update set
    sex = excluded.sex,
    draws_pension = excluded.draws_pension,
    insurance_benefit = excluded.insurance_benefit,
    pension_by = excluded.pension_by,
    pension_employee_bp = excluded.pension_employee_bp,
    pension_employer_bp = excluded.pension_employer_bp,
    pension_severance_bp = excluded.pension_severance_bp,
    pension_past_average = excluded.pension_past_average,
    pension_wait_months = excluded.pension_wait_months,
    travel_by = excluded.travel_by,
    travel_agorot = excluded.travel_agorot,
    travel_most_agorot = excluded.travel_most_agorot,
    leave_on = excluded.leave_on,
    vacation_left = excluded.vacation_left,
    sick_left = excluded.sick_left,
    vacation_a_year = excluded.vacation_a_year,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;
  update public.employee_pay_terms t
  set sex = became.sex
  where t.business_id = business and t.user_id = person
    and t.sex is distinct from became.sex;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    business, actor, 'employee.pay_terms',
    jsonb_build_object('person', person)
  );
  return true;
end;
$$;

------------------------------------------------------------------------------
-- 4. Writing a year's 101

-- Keep the figures of a person's Form 101 from `from_day` (the first of a
-- month) until the next kept or the end of that year, for `actor`, with the
-- secret key, or take off what was kept from that month (`form` null):
-- {main, points, certificate, elsewhere}, all of it each time.
-- `points` in hundredths for a main job, null for a second one; `certificate`
-- null, or {rate, up_to, to}: basis points, agorot a month or null, and
-- the last month of the year it runs. True when something changed.
create function public.set_tax_form(
  actor uuid,
  business uuid,
  person uuid,
  from_day date,
  form jsonb,
  at_time timestamptz default now()
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  set_on timestamptz := coalesce(at_time, now());
  cert jsonb;
  is_main boolean;
  points smallint;
  cert_bp smallint;
  cert_limit integer;
  cert_last smallint;
begin
  perform private.check_payslip_writer(business, actor, person);
  perform private.payslip_month(from_day, private.file_today(business, set_on));

  if form is null or jsonb_typeof(form) = 'null' then
    perform private.file_lock(business, person);
    perform set_config('ca.tax_form_clear', business::text || ':' || person::text, true);
    delete from public.employee_tax_forms f
    where f.business_id = business and f.user_id = person and f.from_month = from_day;
    if not found then
      perform set_config('ca.tax_form_clear', '', true);
      return false;
    end if;
    perform set_config('ca.tax_form_clear', '', true);
  else
    if not private.file_keys_ok(form, '{main,points,certificate,elsewhere}'::text[])
      or jsonb_typeof(form -> 'main') is distinct from 'boolean'
      or jsonb_typeof(form -> 'elsewhere') is distinct from 'boolean'
    then
      raise exception 'Not a 101''s figures' using errcode = '22023';
    end if;
    is_main := (form ->> 'main')::boolean;
    if is_main then
      points := private.whole_in(form -> 'points', 0, 5000, 'Credit points')::smallint;
    elsif jsonb_typeof(coalesce(form -> 'points', 'null'::jsonb)) <> 'null' then
      raise exception 'A second job has no credit points' using errcode = '22023';
    end if;
    cert := coalesce(form -> 'certificate', 'null'::jsonb);
    if jsonb_typeof(cert) <> 'null' then
      if not private.file_keys_ok(cert, '{rate,up_to,to}'::text[]) then
        raise exception 'Not a tax certificate' using errcode = '22023';
      end if;
      cert_bp := private.whole_in(cert -> 'rate', 0, 5000, 'A certificate''s rate')::smallint;
      if jsonb_typeof(coalesce(cert -> 'up_to', 'null'::jsonb)) <> 'null' then
        cert_limit := private.whole_in(cert -> 'up_to', 1, 999999999, 'A certificate''s amount');
      end if;
      cert_last := private.whole_in(
        cert -> 'to', extract(month from from_day)::integer, 12, 'A certificate''s month'
      )::smallint;
    end if;

    perform private.file_lock(business, person);
    insert into public.employee_tax_forms as f (
      business_id, user_id, from_month, main_job, credit_points, certificate_bp,
      certificate_up_to, certificate_to, insured_elsewhere,
      updated_by, updated_at
    )
    values (
      business, person, from_day, is_main, points, cert_bp, cert_limit, cert_last,
      (form ->> 'elsewhere')::boolean, actor, set_on
    )
    on conflict (business_id, user_id, from_month) do update set
      main_job = excluded.main_job,
      credit_points = excluded.credit_points,
      certificate_bp = excluded.certificate_bp,
      certificate_up_to = excluded.certificate_up_to,
      certificate_to = excluded.certificate_to,
      insured_elsewhere = excluded.insured_elsewhere,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
    where (f.main_job, f.credit_points, f.certificate_bp, f.certificate_up_to,
        f.certificate_to, f.insured_elsewhere)
      is distinct from (excluded.main_job, excluded.credit_points, excluded.certificate_bp,
        excluded.certificate_up_to, excluded.certificate_to,
        excluded.insured_elsewhere);
    if not found then
      return false;
    end if;
  end if;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    business, actor, 'employee.tax_form',
    jsonb_build_object(
      'person', person, 'year', extract(year from from_day)::integer,
      'cleared', form is null or jsonb_typeof(form) = 'null'
    )
  );
  return true;
end;
$$;

------------------------------------------------------------------------------
-- 5. The employer

-- Set the employer's number and address for payslips, for `actor`, with the
-- secret key. True when something changed; the log says only that it did.
create function public.set_payslip_employer(
  actor uuid,
  business uuid,
  new_number text,
  new_address text,
  at_time timestamptz default now()
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.check_payslip_maker(business, actor);
  if not private.file_ready_holder(business, actor) then
    raise exception 'Confirm the duties first' using errcode = '42501', hint = 'ack';
  end if;
  if new_number is null or new_number !~ '^[0-9]{9}$' then
    raise exception 'The employer''s number is nine digits' using errcode = '22023';
  end if;
  if new_address is null or new_address = ''
    or not private.file_setting_line(to_jsonb(new_address), 120)
  then
    raise exception 'The employer''s address is one line' using errcode = '22023';
  end if;

  insert into private.payslip_employers as e (
    business_id, employer_number, address, updated_by, updated_at
  )
  values (business, new_number, new_address, actor, coalesce(at_time, now()))
  on conflict (business_id) do update set
    employer_number = excluded.employer_number,
    address = excluded.address,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at
  where (e.employer_number, e.address) is distinct from (excluded.employer_number, excluded.address);
  if not found then
    return false;
  end if;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (business, actor, 'employee.payslip_employer', '{}'::jsonb);
  return true;
end;
$$;

-- The employer's number and address, for a holder of pay and of the files on
-- an open step-up; else {access: 'denied', reason}, logged.
create function public.payslip_employer(business uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  refused text;
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  if not private.module_enabled(business, 'employee_files'::public.module_key) then
    return jsonb_build_object('access', 'denied', 'reason', 'off');
  end if;
  refused := private.file_holder_gate(business);
  if refused is null and not private.holds_perm(business, (select auth.uid()), 'clock.payroll') then
    refused := 'not_holder';
  end if;
  if refused is null and not private.file_step_up_live(business) then
    refused := 'step_up';
  end if;
  if refused is not null then
    perform private.log_file_denial(business, null::uuid, '{payslip}'::text[], refused);
    return jsonb_build_object('access', 'denied', 'reason', refused);
  end if;
  return jsonb_build_object(
    'access', 'holder',
    'employer', (
      select jsonb_build_object('number', e.employer_number, 'address', e.address)
      from private.payslip_employers e
      where e.business_id = payslip_employer.business
    )
  );
end;
$$;

------------------------------------------------------------------------------
-- 6. Reading

-- What a person's payslip of a month (any day of it) is made from, for the signed-in
-- person: their own, or as a holder of pay and of the files on an open
-- step-up; else {access: 'denied', reason}, logged as the file's refusals
-- are. A part nobody entered is null.
create function public.payslip_details(business uuid, person uuid, for_month date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  reader text;
begin
  if (select auth.uid()) is null or person is null or for_month is null then
    return null;
  end if;
  if not private.module_enabled(business, 'employee_files'::public.module_key) then
    return jsonb_build_object('access', 'denied', 'reason', 'off');
  end if;
  reader := private.file_reader(business, person);
  if reader = 'holder'
    and not private.holds_perm(business, (select auth.uid()), 'clock.payroll')
  then
    reader := 'not_holder';
  end if;
  if reader not in ('self', 'holder') then
    perform private.log_file_denial(business, person, '{payslip}'::text[], reader);
    return jsonb_build_object('access', 'denied', 'reason', reader);
  end if;
  if reader = 'holder' then
    perform private.note_file_view(business, person);
  end if;

  return jsonb_build_object(
    'access', reader,
    'terms', (
      select jsonb_build_object(
        'sex', t.sex,
        'retired', t.draws_pension,
        'benefit', t.insurance_benefit,
        'pension', case t.pension_by
          when 'order' then jsonb_build_object('by', t.pension_by)
          when 'contract' then jsonb_build_object(
            'by', t.pension_by,
            'employee', t.pension_employee_bp,
            'employer', t.pension_employer_bp,
            'severance', t.pension_severance_bp,
            'past_average', t.pension_past_average,
            'wait', t.pension_wait_months
          )
        end,
        'travel', case t.travel_by
          when 'none' then jsonb_build_object('by', t.travel_by)
          when 'day' then jsonb_build_object(
            'by', t.travel_by, 'agorot', t.travel_agorot, 'most', t.travel_most_agorot
          )
          when 'month' then jsonb_build_object('by', t.travel_by, 'agorot', t.travel_agorot)
        end,
        'leave', case when t.leave_on is not null then jsonb_build_object(
          'on', t.leave_on, 'vacation', t.vacation_left, 'sick', t.sick_left,
          'a_year', t.vacation_a_year
        ) end
      )
      from public.employee_pay_terms t
      where t.business_id = payslip_details.business
        and t.user_id = payslip_details.person
        and t.from_month <= payslip_details.for_month
      order by t.from_month desc
      limit 1
    ),
    'tax_form', (
      select jsonb_build_object(
        'main', f.main_job,
        'points', f.credit_points,
        'certificate', case when f.certificate_bp is not null then jsonb_build_object(
          'rate', f.certificate_bp, 'up_to', f.certificate_up_to,
          'to', f.certificate_to
        ) end,
        'elsewhere', f.insured_elsewhere
      )
      from public.employee_tax_forms f
      where f.business_id = payslip_details.business
        and f.user_id = payslip_details.person
        and f.from_month <= payslip_details.for_month
        and f.from_month >= date_trunc('year', payslip_details.for_month::timestamp)::date
      order by f.from_month desc
      limit 1
    ),
    'tax_status', (
      select y.status
      from public.employee_tax_years y
      where y.business_id = payslip_details.business
        and y.user_id = payslip_details.person
        and y.tax_year = extract(year from payslip_details.for_month)
    ),
    'birth_date', (
      select e.birth_date from public.employee_details e
      where e.business_id = payslip_details.business and e.user_id = payslip_details.person
    ),
    'pension_answer', (
      select e.pension_answer from public.employee_details e
      where e.business_id = payslip_details.business and e.user_id = payslip_details.person
    ),
    'pension_fund', (
      select e.pension_fund from public.employee_details e
      where e.business_id = payslip_details.business and e.user_id = payslip_details.person
    )
  );
end;
$$;

------------------------------------------------------------------------------
-- 7. The reset's purge, and the nightly check

-- 20261127000700_absences.sql's, with the tables.
create or replace function private.purge_business_records(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prior text := current_setting('ca.records_purge', true);
begin
  if business is null then
    return;
  end if;
  perform set_config('ca.records_purge', business::text, true);
  delete from public.time_breaks b where b.business_id = business;
  delete from public.time_entries e where e.business_id = business;
  delete from public.absences ab where ab.business_id = business;
  delete from public.member_wages w where w.business_id = business;
  delete from public.member_payroll_details d where d.business_id = business;
  delete from public.employment_periods p where p.business_id = business;
  delete from public.payroll_months pm where pm.business_id = business;
  delete from public.document_recipients r where r.business_id = business;
  delete from public.documents doc where doc.business_id = business;
  delete from public.employee_pay_terms pt where pt.business_id = business;
  delete from public.employee_tax_forms tf where tf.business_id = business;
  delete from private.payslip_employers pe where pe.business_id = business;
  delete from public.employee_tax_years ty where ty.business_id = business;
  delete from public.member_emergency_contacts ec where ec.business_id = business;
  delete from public.employee_details ed where ed.business_id = business;
  delete from private.file_acknowledgements fa where fa.business_id = business;
  delete from private.person_keys pk where pk.business_id = business;
  delete from public.audit_log a where a.business_id = business;
  perform set_config('ca.records_purge', coalesce(prior, ''), true);
end;
$$;

-- 20261126000200_employee_files.sql's, with the tables.
create or replace function private.audit_guard_problems()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with roles (role) as (
    values ('service_role'::text), ('authenticated'::text), ('anon'::text)
  ),
  problems (problem) as (
    select t.tname
    from (
      values
        ('public.audit_log'::regclass, 'audit_log_kept'::text),
        ('public.audit_log'::regclass, 'audit_log_unchanged'::text),
        ('public.employee_details'::regclass, 'employee_details_kept'::text),
        ('public.employee_pay_terms'::regclass, 'employee_pay_terms_kept'::text),
        ('public.employee_tax_forms'::regclass, 'employee_tax_forms_kept'::text),
        ('private.person_keys'::regclass, 'person_keys_kept'::text)
    ) as t (rel, tname)
    where not exists (
      select 1 from pg_catalog.pg_trigger g
      where g.tgrelid = t.rel and g.tgname = t.tname and g.tgenabled <> 'D'
    )
    union all
    select 'audit_log:' || r.role || ':' || lower(p.privilege)
    from roles r
    cross join (values ('UPDATE'::text), ('DELETE'::text), ('TRUNCATE'::text)) as p (privilege)
    where has_table_privilege(r.role, 'public.audit_log', p.privilege)
    union all
    select c.relname::text || ':rls'
    from pg_catalog.pg_class c
    where c.oid in (
        'public.employee_details'::regclass,
        'public.employee_tax_years'::regclass,
        'public.employee_pay_terms'::regclass,
        'public.employee_tax_forms'::regclass,
        'public.member_emergency_contacts'::regclass
      )
      and not c.relrowsecurity
    union all
    select split_part(t.tname, '.', 2) || ':' || r.role
    from (
      values
        ('public.employee_details'::text), ('public.employee_tax_years'::text),
        ('public.employee_pay_terms'::text), ('public.employee_tax_forms'::text),
        ('private.payslip_employers'::text),
        ('public.member_emergency_contacts'::text), ('private.person_keys'::text)
    ) as t (tname)
    cross join roles r
    where has_table_privilege(
      r.role, t.tname, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'
    )
  )
  select coalesce(array_agg(p.problem order by p.problem), '{}'::text[]) from problems p
$$;

------------------------------------------------------------------------------
-- 8. Who may call what

revoke execute on function public.set_pay_terms(uuid, uuid, uuid, date, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_pay_terms(uuid, uuid, uuid, date, jsonb, timestamptz)
  to service_role;
revoke execute on function public.set_tax_form(uuid, uuid, uuid, date, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_tax_form(uuid, uuid, uuid, date, jsonb, timestamptz)
  to service_role;
revoke execute on function public.set_payslip_employer(uuid, uuid, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_payslip_employer(uuid, uuid, text, text, timestamptz)
  to service_role;
-- The reads: with the person's own session, never signed out.
revoke execute on function public.payslip_details(uuid, uuid, date) from public, anon;
grant execute on function public.payslip_details(uuid, uuid, date) to authenticated;
revoke execute on function public.payslip_employer(uuid) from public, anon;
grant execute on function public.payslip_employer(uuid) to authenticated;

revoke execute on function private.refuse_tax_form_delete() from public, anon, authenticated;
revoke execute on function private.whole_in(jsonb, integer, integer, text)
  from public, anon, authenticated;
revoke execute on function private.payslip_month(date, date) from public, anon, authenticated;
revoke execute on function private.check_payslip_maker(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.check_payslip_writer(uuid, uuid, uuid)
  from public, anon, authenticated;

revoke execute on function private.purge_business_records(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function private.audit_guard_problems() from public, anon, authenticated;
