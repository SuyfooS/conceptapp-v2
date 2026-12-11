-- The owner's first steps on Today, hidden for the person rather than the
-- device (known issue 22 in docs/ROADMAP.md, 11 December 2026). Until now
-- "הסתרה" was kept only in a cookie (ca_first_steps_hidden), so the card came
-- back on the owner's other phone, on the computer, and after signing out.
-- Now the hide is also kept here, one row per owner and business, and Today
-- reads it with the cookie: hidden on any device is hidden on all of them.
--
-- Nothing in it is the business's: it is the owner's own choice of what
-- Today shows them, so it writes no row to the activity log, and nobody
-- else reads it (not a co-owner, a manager or the server's secret key).
-- A business's rows go with it, and a person's with their account.
--
--   public.first_steps_hides     the rows, each read by its own person
--   public.hide_first_steps      "הסתרה", for an active owner as themselves,
--                                never in a demo business or while the team
--                                views as someone
--   public.show_first_steps      "החזרת הצעדים הראשונים" on the profile: the
--                                signed-in person's own row goes, so the
--                                card is back on all their devices
--   public.first_steps_hidden    whether the signed-in person hid them in a
--                                business

create table public.first_steps_hides (
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create index first_steps_hides_user_idx on public.first_steps_hides (user_id);

alter table public.first_steps_hides enable row level security;

-- Written only by public.hide_first_steps; read by its own person alone.
revoke all on public.first_steps_hides from anon, authenticated, service_role;
grant select on public.first_steps_hides to authenticated;

create policy "people read the first steps they hid"
  on public.first_steps_hides for select to authenticated
  using (user_id = (select auth.uid()));

comment on table public.first_steps_hides is
  'An owner hid the first steps on Today in a business: read by that person alone, written by public.hide_first_steps for the signed-in owner.';

-- "הסתרה" on Today: the signed-in person, an active owner of `business` and
-- not the ConceptApp team viewing as someone, hides its first steps on every
-- device. A demo business has none to hide. Hiding again keeps the first
-- moment.
create function public.hide_first_steps(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in to hide the first steps' using errcode = '42501';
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
    raise exception 'Only an owner hides the first steps' using errcode = '42501';
  end if;
  if exists (
    select 1 from private.demo_businesses d where d.business_id = business
  ) then
    raise exception 'A demo business has no first steps' using errcode = '42501';
  end if;

  insert into public.first_steps_hides (business_id, user_id)
  values (business, me)
  on conflict (business_id, user_id) do nothing;
end;
$$;

-- "החזרת הצעדים הראשונים" on the profile: the signed-in person, as themselves,
-- shows the first steps of `business` again on every device. Only ever their
-- own row, so nothing more is asked of them.
create function public.show_first_steps(business uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in to show the first steps' using errcode = '42501';
  end if;
  if exists (
    select 1
    from public.view_sessions v
    where v.staff_id = me and v.ended_at is null and v.expires_at > now()
  ) then
    raise exception 'Nothing changes while viewing as someone' using errcode = '42501';
  end if;

  delete from public.first_steps_hides h
  where h.business_id = business and h.user_id = me;
end;
$$;

-- Whether the signed-in person hid the first steps in `business`; false for
-- anyone else's business and for nobody signed in.
create function public.first_steps_hidden(business uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.first_steps_hides h
    where h.business_id = business and h.user_id = (select auth.uid())
  );
$$;

------------------------------------------------------------------------------
-- Who may call what: the signed-in person's own, never the server's, which
-- would have to say whose.

revoke execute on function public.hide_first_steps(uuid)
  from public, anon, service_role;
grant execute on function public.hide_first_steps(uuid) to authenticated;
revoke execute on function public.show_first_steps(uuid)
  from public, anon, service_role;
grant execute on function public.show_first_steps(uuid) to authenticated;
revoke execute on function public.first_steps_hidden(uuid)
  from public, anon, service_role;
grant execute on function public.first_steps_hidden(uuid) to authenticated;
