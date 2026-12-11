-- Two indexes on the activity log (the measuring plan's fixes F5 and F11,
-- docs/agent/plans/scale-300-plan.md).
--
-- The log only grows: nothing deletes or changes a row (audit_log_kept,
-- audit_log_unchanged), so a big business's log keeps getting longer, and
-- every business shares the one table. Its only index until now was
-- (business_id, created_at desc).
--
--   F5   the corrections of an entry: `getCorrections` (packages/db/payroll.ts)
--        reads a business's `clock.correct` rows for up to 100 entries at a
--        time, by `details->>'entry'`. Without an index on the entry, the
--        database walked every row of the business to find them.
--   F11  the activity feed: `getBusinessActivity` (packages/db/activity.ts)
--        pages a business's log by id, newest first. By (business_id, id) a
--        page is read where it starts, and a small business never walks past
--        a big one's rows.
--
-- Indexes only: no policy, function, grant or row changes, and what each
-- read answers stays the same.

create index audit_log_business_action_entry_idx
  on public.audit_log (business_id, action, (details ->> 'entry'));

create index audit_log_business_id_id_idx
  on public.audit_log (business_id, id desc);
