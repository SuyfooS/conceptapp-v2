-- Roles R13b-2 (docs/agent/plans/roles-depth-plan.md): who in a business
-- doesn't see a module area, for the screens that pick people: chat's
-- contacts, the schedule's people and who owes availability, and a list's
-- recipients. Since R13a (20261209000200_roles_areas.sql) a role whose area
-- is hidden reads none of it, so a screen that offered them would place,
-- send or write to someone who never sees it.
--
-- Each active member on the staff and each area's view they don't hold
-- (`private.holds_perm`, as every read of the area asks it): usually none,
-- since managers and workers hold every view by default and an owner holds
-- them all. An accountant is off the staff and in no picker, so never
-- listed. Only to someone in the business or the team viewing it, and
-- nothing but the keys: no role, no rule, no row of anyone's.

create function public.hidden_from(business uuid)
returns table (user_id uuid, perm text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, k.key
  from public.memberships m
  cross join public.permission_keys k
  where m.business_id = business
    and m.active
    and m.role <> 'accountant'
    and k.key in ('scheduling.view', 'lists.view', 'chat.use', 'order_taking.view')
    and (private.is_member(business) or private.is_viewing(business))
    and not private.holds_perm(business, m.user_id, k.key)
  order by m.user_id, k.key
$$;

revoke execute on function public.hidden_from(uuid) from public, anon;
grant execute on function public.hidden_from(uuid) to authenticated;
