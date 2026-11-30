-- The hours read once (the measuring plan's fix F4): who reads the team's
-- hours and breaks, asked once per query instead of once per row.
--
-- 20261115001100_roles_clock.sql's policies on time_entries and time_breaks
-- asked private.module_enabled for every row, and then, row by row,
-- private.is_member (one's own), private.has_perm(…, 'clock.payroll') and
-- private.viewing_payroll, each a security-definer call with its own reads
-- of memberships, business_modules or view_sessions; only the clock's
-- editors were a set made once (`businesses_holding('clock.edit')`). At 300
-- people the pay window is about 26,000 entries and 21,000 breaks, so the
-- accountant's read made about 100,000 such calls, and with the offset's
-- pages the window's last page passed the role's statement timeout
-- (docs/measure.md, "המסד לבד"; the measuring runs 46241127751 and after).
--
-- Now every branch is a set of the caller's businesses, each made once per
-- query (an uncorrelated `in (select …)`: one hashed subplan each, as the
-- editors' already was), from exactly what the calls read, so every viewer
-- reads what they read before:
--
--   module_enabled(b) and (own(u, b) or edits(b) or pay(b) or views_pay(b))
--
-- is b in clock_on_businesses() (a business the caller is in or views, with
-- the clock on: each branch below holds only for those), and edits(b) as it
-- was, or b in pay_businesses() (clock.payroll by private.holds_perm, or a
-- view as an accountant), or one's own row with b in member_businesses().
-- supabase/tests/database/hours_read_once.test.sql holds it: each viewer's
-- rows against the old rule, row for row.
--
-- A migration reaches hosted only through the Migrate workflow after merge.

------------------------------------------------------------------------------
-- 1. The sets

-- The businesses the caller is in (an active membership) or views (a view
-- session not ended or expired), with the time clock on: every reader of the
-- hours is one or the other (private.is_member, private.holds_perm and
-- private.businesses_holding read active memberships; private.viewing_payroll
-- and private.businesses_holding the same live view sessions).
create function private.clock_on_businesses()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ours.business_id
  from (
    select m.business_id
    from public.memberships m
    where m.user_id = (select auth.uid())
      and m.active
    union
    select v.business_id
    from public.view_sessions v
    where v.staff_id = (select auth.uid())
      and v.ended_at is null
      and v.expires_at > now()
  ) as ours
  where private.module_enabled(ours.business_id, 'time_clock')
$$;

-- The businesses where the caller holds pay: clock.payroll, as
-- private.has_perm answers it for them (private.holds_perm), or a view as an
-- accountant, as private.viewing_payroll answers it.
create function private.pay_businesses()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.business_id
  from public.memberships m
  where m.user_id = (select auth.uid())
    and m.active
    and private.holds_perm(m.business_id, m.user_id, 'clock.payroll')
  union
  select v.business_id
  from public.view_sessions v
  where v.staff_id = (select auth.uid())
    and v.ended_at is null
    and v.expires_at > now()
    and v.role = 'accountant'
$$;

-- The businesses the caller is an active member of, as private.is_member
-- answers it for each.
create function private.member_businesses()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.business_id
  from public.memberships m
  where m.user_id = (select auth.uid())
    and m.active
$$;

------------------------------------------------------------------------------
-- 2. The policies: the same rule, each set asked once per query
--
-- Each `alter policy` holds its table's access exclusive lock until the
-- migration commits: the entries' first, then the breaks', the order the
-- clock's writes take them (clock_out, the break edits, fit_breaks), as
-- 20261115001100_roles_clock.sql did. Only the demo reset's purge goes the
-- other way (private.purge_business_records deletes the breaks, then the
-- entries), so a reset caught between its two deletes can deadlock with
-- Migrate: Postgres stops one of the two (40P01), and a Migrate stopped so
-- has applied nothing (one transaction) and is run again.

alter policy "people read their own entries, editors and pay holders all"
  on public.time_entries
  using (
    business_id in (select private.clock_on_businesses())
    and (
      business_id in (select private.businesses_holding('clock.edit'))
      or business_id in (select private.pay_businesses())
      or (
        user_id = (select auth.uid())
        and business_id in (select private.member_businesses())
      )
    )
  );

-- The same as the entries' above.
alter policy "breaks are read like the entries they belong to" on public.time_breaks
  using (
    business_id in (select private.clock_on_businesses())
    and (
      business_id in (select private.businesses_holding('clock.edit'))
      or business_id in (select private.pay_businesses())
      or (
        user_id = (select auth.uid())
        and business_id in (select private.member_businesses())
      )
    )
  );

------------------------------------------------------------------------------
-- 3. Who may call what

-- The policies' sets run as the reader and answer only for them.
revoke execute on function private.clock_on_businesses() from public, anon;
grant execute on function private.clock_on_businesses() to authenticated;
revoke execute on function private.pay_businesses() from public, anon;
grant execute on function private.pay_businesses() to authenticated;
revoke execute on function private.member_businesses() from public, anon;
grant execute on function private.member_businesses() to authenticated;
