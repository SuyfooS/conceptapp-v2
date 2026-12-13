-- The activity log's two indexes (20261211000100_audit_log_indexes.sql, the
-- measuring plan's F5 and F11): each is there, on the columns its read asks
-- by, and the planner can use it for that read as the app sends it through
-- PostgREST (the entry as `details->>'entry'`, the feed by id, newest first).
-- Sequential scans are switched off inside the test only, so the plan shows
-- whether an index fits the read, whatever the table's size here.
begin;
select plan(4);

select has_index(
  'public', 'audit_log', 'audit_log_business_action_entry_idx',
  'the log has an index on the business, the action and the entry'
);

select has_index(
  'public', 'audit_log', 'audit_log_business_id_id_idx',
  'the log has an index on the business and the id'
);

set local enable_seqscan = off;
set local enable_bitmapscan = on;

create function pg_temp.plan_of(query text) returns text
language plpgsql as $$
declare
  line text;
  whole text := '';
begin
  for line in execute 'explain ' || query loop
    whole := whole || line || E'\n';
  end loop;
  return whole;
end;
$$;

-- getCorrections (packages/db/payroll.ts): a business's corrections of some entries.
select ok(
  pg_temp.plan_of($q$
    select id, details, created_at from public.audit_log
    where business_id = '00000000-0000-0000-0000-000000000001'
      and action = 'clock.correct'
      and (details ->> 'entry') in ('a', 'b')
    order by created_at, id
  $q$) like '%audit_log_business_action_entry_idx%',
  'the corrections of an entry are read by their index'
);

-- getBusinessActivity (packages/db/activity.ts): a page of the feed, newest first.
select ok(
  pg_temp.plan_of($q$
    select id, action, details, created_at, actor_id from public.audit_log
    where business_id = '00000000-0000-0000-0000-000000000001'
      and id < 1000
    order by id desc
    limit 51
  $q$) like '%audit_log_business_id_id_idx%',
  'a page of the activity feed is read by its index'
);

select * from finish();
rollback;
