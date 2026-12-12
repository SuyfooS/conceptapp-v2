-- The hours waiting for approval counted in the database (the measuring
-- plan's fix F6).
--
-- Today's clock row says how many entries wait for the person's approval
-- ("12 רישומים מחכים לאישור"). The app read every entry since the 1st of last
-- month that might wait, about 1,700 rows at 300 people in two pages, one
-- after the other, after the open entries, to count about 600 of them. Now
-- the database counts them and answers at most four rows: whether the
-- entries are the caller's own, whether only an owner may approve them, and
-- how many. Who may approve which stays the app's (`canConfirm` in
-- @domain/time-clock, with `confirmableCount`), so the role rule lives in
-- one place.
--
--   which entries  of the business, not cancelled, that started since
--                  `since`, with a time still to approve: an arrival made
--                  without a code or set by the person ('none', 'self') not
--                  yet approved, or such a departure made after the last
--                  approval. The rule of `entryToConfirm` and of
--                  `confirm_time_entry`, word for word as
--                  `getEntriesToConfirm` (packages/db/time-clock.ts) filters
--                  them and the app then keeps them.
--   whose          the caller's, under RLS ("people read their own entries,
--                  editors and pay holders all"): security invoker, so the
--                  database counts exactly the rows the caller reads; the
--                  policies are unchanged. The app asks only for someone who
--                  edits the clock (`editsClock`).
--   owner only     a time someone set for themselves: only an owner approves
--                  it. Coalesced, since a departure not made yet leaves the
--                  test null.
--   how            the partial index below holds only entries that wait, by
--                  business and start, so the count reads them alone; its
--                  predicate is the function's, word for word, which
--                  supabase/tests/database/entries_to_confirm.test.sql
--                  checks.
--   who calls      `authenticated` only.
--
-- Microseconds: the database compares `confirmed_at < clock_out` to the
-- microsecond, the app (`Date.parse`) to the millisecond. They differ only
-- when an approval and a departure fall in the same millisecond, and the
-- database's rule is `confirm_time_entry`'s own.
--
-- It replaces no function and changes no table.

create function public.entries_to_confirm_counts(business uuid, since timestamptz)
returns table (own boolean, owner_only boolean, entries integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(e.user_id = (select auth.uid()), false),
    coalesce(
      (e.in_proof = 'self' and e.confirmed_at is null)
        or (e.out_proof = 'self'
          and (e.confirmed_at is null or e.confirmed_at < e.clock_out)),
      false),
    count(*)::integer
  from public.time_entries e
  where e.business_id = entries_to_confirm_counts.business
    and e.clock_in >= entries_to_confirm_counts.since
    and e.cancelled_at is null
    and (
      (e.in_proof in ('none', 'self') and e.confirmed_at is null)
      or (e.out_proof in ('none', 'self')
        and (e.confirmed_at is null or e.confirmed_at < e.clock_out))
    )
  group by 1, 2
  order by 1, 2
$$;

comment on function public.entries_to_confirm_counts(uuid, timestamptz) is
  'The entries since `since` with a time still to approve that the caller reads (RLS), counted by whether they are the caller''s own and whether only an owner approves them: at most four rows. For the clock''s row on Today (app/(app)/clock/clock.ts).';

revoke execute on function public.entries_to_confirm_counts(uuid, timestamptz)
  from public, anon, service_role;
grant execute on function public.entries_to_confirm_counts(uuid, timestamptz)
  to authenticated;

-- The entries that wait, by business and start: the function's predicate.
create index time_entries_waiting_idx on public.time_entries (business_id, clock_in)
  where cancelled_at is null
    and (
      (in_proof in ('none', 'self') and confirmed_at is null)
      or (out_proof in ('none', 'self')
        and (confirmed_at is null or confirmed_at < clock_out))
    );
