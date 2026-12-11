-- The owner's first steps on Today, hidden for the person rather than the
-- device (known issue 22 in docs/ROADMAP.md, 11 December 2026). Until now
-- "הסתרה" was kept only in a cookie (ca_first_steps_hidden), so the card came
-- back on the owner's other phone, on the computer, and after signing out.
-- Now the owner's choice is also kept here, one row per owner and business:
-- hidden (`shown_at` null) or brought back from the profile (`shown_at` set).
-- Where a row says, it decides on every device; with no row, the device's
-- cookie decides as before, so a card hidden by the cookie alone before this
-- migration stays hidden there.
--
-- Nothing in it is the business's: it is the owner's own choice of what
-- Today shows them, so it writes no row to the activity log, and nobody
-- else reads it (not a co-owner, a manager or the server's secret key).
-- Like public.see_push_ask, its writes are the signed-in person's own,
-- granted to `authenticated` and taking no person's id. A business's rows go
-- with it, and a person's with their account.
--
--   public.first_steps_hides     the rows, each read by its own person
--   public.hide_first_steps      "הסתרה" on Today
--   public.show_first_steps      "החזרת הצעדים הראשונים" on the profile
--                                (both for an active owner as themselves,
--                                never in a demo business or while the team
--                                views as someone)
--   public.first_steps_hidden    the signed-in person's choice in a business:
--                                true, false, or null for none

create table public.first_steps_hides (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  hidden_at timestamptz not null default now(),
  -- When they brought the steps back; null while hidden.
  shown_at timestamptz,
  primary key (business_id, user_id)
);

create index first_steps_hides_user_idx on public.first_steps_hides (user_id);

alter table public.first_steps_hides enable row level security;

-- Written only by the two functions below; read by its own person alone.
revoke all on public.first_steps_hides from anon, authenticated, service_role;
grant select on public.first_steps_hides to authenticated;

create policy "people read the first steps they hid"
  on public.first_steps_hides for select to authenticated
  using (user_id = (select auth.uid()));

comment on table public.first_steps_hides is
  'An owner hid the first steps on Today in a business (shown_at null), or brought them back: read by that person alone, written by public.hide_first_steps and public.show_first_steps for the signed-in owner.';

-- Who may change the choice in `business`: the signed-in person, an active
-- owner of it, not the ConceptApp team viewing as someone, and not in a demo
-- business, which has no first steps. Returns them; 42501 for anyone else.
create function private.first_steps_owner(business uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in to change the first steps' using errcode = '42501';
  end if;
  if exists (
    select 1
    from public.view_sessions v
    where v.staff_id = me and v.ended_at is null and v.expires_at > now()
  ) then
    raise exception 'Nothing changes while viewing as someone' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.memberships m
    where m.business_id = business
      and m.user_id = me
      and m.active
      and m.role = 'owner'
  ) then
    raise exception 'Only an owner changes the first steps' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.demo_businesses d where d.business_id = business
  ) then
    raise exception 'A demo business has no first steps' using errcode = '42501';
  end if;
  return me;
end;
$$;

-- "הסתרה" on Today: hidden on every device of the owner, from now.
create function public.hide_first_steps(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.first_steps_owner(business);
begin
  insert into public.first_steps_hides as h (business_id, user_id)
  values (business, me)
  on conflict (business_id, user_id) do update
    set hidden_at = now(), shown_at = null;
end;
$$;

-- "החזרת הצעדים הראשונים" on the profile: back on every device of the owner,
-- over any device's cookie.
create function public.show_first_steps(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.first_steps_owner(business);
begin
  insert into public.first_steps_hides as h (business_id, user_id, shown_at)
  values (business, me, now())
  on conflict (business_id, user_id) do update
    set shown_at = now();
end;
$$;

-- The signed-in person's choice in `business`: true hidden, false brought
-- back, null when they never chose here (the device's cookie decides then),
-- for anyone else's business, and for nobody signed in.
create function public.first_steps_hidden(business uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select h.shown_at is null
  from public.first_steps_hides h
  where h.business_id = business and h.user_id = (select auth.uid());
$$;

------------------------------------------------------------------------------
-- Who may call what: the signed-in person's own, never the server's, which
-- would have to say whose.

revoke execute on function private.first_steps_owner(uuid)
  from public, anon, authenticated, service_role;
revoke execute on function public.hide_first_steps(uuid)
  from public, anon, service_role;
grant execute on function public.hide_first_steps(uuid) to authenticated;
revoke execute on function public.show_first_steps(uuid)
  from public, anon, service_role;
grant execute on function public.show_first_steps(uuid) to authenticated;
revoke execute on function public.first_steps_hidden(uuid)
  from public, anon, service_role;
grant execute on function public.first_steps_hidden(uuid) to authenticated;
