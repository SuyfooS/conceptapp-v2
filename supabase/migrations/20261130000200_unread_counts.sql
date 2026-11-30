-- The unread lines counted in the database (the measuring plan's fix F2).
--
-- The bell on Today, the Home tab's badge, each business's count in the
-- switcher and the home-screen icon's count all come from the person's
-- unread lines (`getCurrentMember` in packages/db/session.ts). The app read
-- at most 200 of those lines, of every kind and in no order, and counted
-- them itself: at 300 people a manager with 600 hours waiting for them saw
-- 182 to 184 on the Home tab. Now the database counts every one of them and
-- answers only the counts: one row a business and kind, whatever the number
-- of lines, in the same one request beside the session's other reads. Which
-- kinds the bell shows and which need the person to act stay the app's
-- (`inInbox` and `needsAction` in @domain/notifications).
--
--   who counts   the caller alone, by `auth.uid()`: their own lines, never
--                anyone else's.
--   which lines  those still unread, and of them exactly those the read
--                policy "people read their own notifications" lets them
--                read (20261115000900_roles_scheduling.sql): an active member
--                at the line's audience_role, or holding its audience_perm,
--                with notifications on and the line's own module on. Read,
--                settled (read too), for a permission or a rank they no
--                longer hold, of a module off, of a business they left or
--                only view: not counted, as the table's read leaves them out.
--   how          the lines are grouped first (by business, kind and the
--                columns the rule reads), and the rule is asked once a
--                group, not once a line, so the work does not grow with the
--                lines' helper calls. The groups are a materialized CTE so
--                Postgres can't push the rule back down onto each line. The
--                policy itself is unchanged; supabase/tests/database/
--                unread_counts.test.sql checks the two agree for everyone,
--                and that the policy is still, word for word, the rule
--                copied here: any change to it fails there until this is
--                reviewed with it.
--   how many     one row a business and kind; the app asks page by page
--                in this order past PostgREST's max_rows (an accountant of
--                hundreds of businesses), so none is cut off.
--   who calls    `authenticated` only.
--
-- It replaces no function and changes no table.

create function public.unread_counts()
returns table (business_id uuid, kind text, unread integer)
language sql
stable
security definer
set search_path = ''
as $$
  with lines as materialized (
    select n.business_id, n.kind, n.audience_role, n.audience_perm,
      n.source_module, count(*) as unread
    from public.notifications n
    where n.user_id = (select auth.uid())
      and n.read_at is null
    group by n.business_id, n.kind, n.audience_role, n.audience_perm,
      n.source_module
  )
  select l.business_id, l.kind, sum(l.unread)::integer
  from lines l
  where (
      case
        when l.audience_perm is null then private.has_role(l.business_id, l.audience_role)
        else private.has_perm(l.business_id, l.audience_perm)
      end
    )
    and private.module_enabled(l.business_id, 'notifications')
    and (l.source_module is null or private.module_enabled(l.business_id, l.source_module))
  group by l.business_id, l.kind
  order by l.business_id, l.kind
$$;

comment on function public.unread_counts() is
  'The caller''s unread notifications counted by business and kind: every one the read policy lets them read, the rule asked once per group of lines. For the bell, the Home tab and each business''s count (packages/db/session.ts).';

revoke execute on function public.unread_counts() from public, anon, service_role;
grant execute on function public.unread_counts() to authenticated;
