-- Closing the pilot, PR 23 (the plan of 27 November 2026, section 1, D, and
-- its default 19; ROADMAP's known issue 102): a person's sign-in number,
-- changed by a platform admin from the console, so the same person keeps
-- their account, and with it their hours, chat and payroll month. Until now
-- only SQL did it (supabase/README.md, "Changing someone's sign-in number",
-- which stays as the fallback), and the danger was an owner removing the
-- person and inviting the new number: a second person, and the month split
-- in two rows.
--
-- One function, public.change_sign_in_number(actor, business, person,
-- new_phone), for the server with the secret key alone, as every
-- server-only write here (public.set_template_wording is the nearest: a
-- platform admin, named as `actor`, the server having checked who is
-- signed in). It does what the README's SQL does, in the same transaction:
-- it names the person in `ca.phone_change`, so the trigger
-- on_auth_user_phone_change_asked (20261127000400_file_step_up.sql, kept as
-- it is) lets the change through, writes auth.users.phone as the auth server
-- keeps it (E.164 without the +), and puts `ca.phone_change` back as it
-- found it, so nothing else in the transaction rides it. The triggers after
-- it run as they do for the README's SQL: the profile's number follows
-- (on_auth_user_phone_followed, 20261127000600_profile_phone.sql), and the
-- change is noted (on_auth_user_phone_changed), so for a week the person
-- changes no bank account and, as a holder, opens no files. Nothing sends an
-- SMS: the new number signs in through the normal sign-in, later.
--
-- Two more, in the same transaction (after review):
--   signed out   every device signed in as the person: their auth.sessions
--                go, and the refresh tokens with them (on delete cascade), so
--                none renews its token; an access token already given lives
--                out its hour (jwt_expiry) at most. Their hiring files open
--                on any of those sign-ins close now, as signing out closes
--                them (private.file_step_ups, which has no key to
--                auth.sessions; after the second review), so that hour's
--                token, a lost phone's, reads no file. The way back is a
--                change too, so a phone signed in with the number a change
--                gave, between the change and the way back, is signed out
--                again, and so is a lost one;
--   invites      one still open for the new number in a business the person
--                is on the staff of now: claimed later by this same account
--                (public.claim_invite), it would set their role, named role
--                and name there to its own. Cancelled as
--                public.team_invite_cancel cancels one (the row kept, its
--                link ended), with the same invite.cancel line in that
--                business's log, by the platform admin. One in a business
--                they aren't on the staff of stays: it is how they would
--                join it.
--
-- Refused:
--   42501        `actor` is not a platform admin (onboarders too): every
--                sign-in code goes to the new number;
--   22023        a number that isn't E.164 with the + (the check of
--                profiles.phone and invites.phone);
--   P0002        `person` not on the business's staff now (an active
--                membership there, any role), or no such account. Someone
--                the owner already removed changes number by the README's
--                SQL, and an open invite to the new number then brings the
--                same account back (public.claim_invite);
--   42501 team   someone on the ConceptApp team: their numbers change in the
--                SQL editor alone, so a session copied from a platform
--                admin's browser can't move a team member's sign-in, their
--                own included, to another phone for good;
--   42501 demo   a demo person (a membership in a demo business, of any
--                state), whom the demo door signs in: a real number there
--                would let its holder in by SMS, and anyone may reset a demo;
--   22023 same   the number they already have;
--   23505        a number another account signs in with, written with the +
--                or without: auth.users' unique index tells the two apart,
--                and the profile's trigger finds it only when that
--                account's profile holds it, which the profile's backfill
--                left otherwise on purpose, so this check is the one that
--                always refuses it.
--
-- The audit line: public.audit_log, as every platform action's, with no
-- business (a sign-in number is the person's, in every business they are
-- in, as set_template_wording's template belongs to none), so no business's
-- log shows it and only SQL reads it: member.phone {person, business}, the
-- business the console's page was drawn for. Never a number, old or new, as
-- member.name never writes a name. Returns the number it replaced, E.164
-- with the +, or null for none, for the page's way back.

create function public.change_sign_in_number(
  actor uuid,
  business uuid,
  person uuid,
  new_phone text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  stored text;
  old_phone text;
  named text := current_setting('ca.phone_change', true);
begin
  if actor is null or not exists (
    select 1 from public.platform_staff s
    where s.user_id = change_sign_in_number.actor and s.role = 'platform_admin'
  ) then
    raise exception 'Platform admins only' using errcode = '42501';
  end if;

  if new_phone is null or new_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'A number in E.164, with the +' using errcode = '22023';
  end if;

  if person is null or not exists (
    select 1 from public.memberships m
    where m.business_id = change_sign_in_number.business
      and m.user_id = change_sign_in_number.person
      and m.active
  ) then
    raise exception 'Not on this business''s staff' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.platform_staff s
    where s.user_id = change_sign_in_number.person
  ) then
    raise exception 'A team member''s number changes in the SQL editor'
      using errcode = '42501', hint = 'team';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.user_id = change_sign_in_number.person
      and private.is_demo_business(m.business_id)
  ) then
    raise exception 'A demo person keeps their number'
      using errcode = '42501', hint = 'demo';
  end if;

  stored := ltrim(new_phone, '+');

  select u.phone into old_phone
  from auth.users u
  where u.id = change_sign_in_number.person
  for update;
  if not found then
    raise exception 'No such account' using errcode = 'P0002';
  end if;

  if ltrim(coalesce(old_phone, ''::text), '+') = stored then
    raise exception 'That is already their number'
      using errcode = '22023', hint = 'same';
  end if;

  if exists (
    select 1 from auth.users u
    where u.id <> change_sign_in_number.person
      and u.phone in (stored, new_phone)
  ) then
    raise exception 'Another account signs in with this number'
      using errcode = '23505';
  end if;

  perform set_config('ca.phone_change', change_sign_in_number.person::text, true);
  update auth.users u
  set phone = stored
  where u.id = change_sign_in_number.person;
  perform set_config('ca.phone_change', coalesce(named, ''::text), true);

  -- Every device signed in as them is signed out: their refresh tokens go
  -- with their sessions, and their files open on any of them close, which
  -- nothing would cascade to.
  delete from auth.sessions s
  where s.user_id = change_sign_in_number.person;
  delete from private.file_step_ups s
  where s.user_id = change_sign_in_number.person;

  -- An invite still open for the new number where they are on the staff
  -- now, cancelled as public.team_invite_cancel cancels one, with its line.
  with cancelled as (
    update public.invites i
    set claimed_at = now(),
      claimed_by = null,
      cancelled_at = now(),
      -- 64 hex digits of no token anyone was given.
      token_hash = md5(gen_random_uuid()::text) || md5(gen_random_uuid()::text)
    where i.phone = change_sign_in_number.new_phone
      and i.claimed_at is null
      and exists (
        select 1 from public.memberships m
        where m.business_id = i.business_id
          and m.user_id = change_sign_in_number.person
          and m.active
      )
    returning i.id, i.business_id, i.role, i.named_role
  )
  insert into public.audit_log (business_id, actor_id, action, details)
  select c.business_id, change_sign_in_number.actor, 'invite.cancel',
    jsonb_build_object('invite', c.id, 'role', c.role)
      || case
        when c.named_role is null then '{}'::jsonb
        else jsonb_build_object(
          'named_role', c.named_role,
          'role_name', (
            select br.name from public.business_roles br where br.id = c.named_role
          )
        )
      end
  from cancelled c;

  insert into public.audit_log (business_id, actor_id, action, details)
  values (
    null, actor, 'member.phone',
    jsonb_build_object('person', person, 'business', business)
  );

  return case
    when coalesce(old_phone, ''::text) = ''::text then null
    else '+'::text || ltrim(old_phone, '+'::text)
  end;
end;
$$;

comment on function public.change_sign_in_number(uuid, uuid, uuid, text) is
  'A person''s sign-in number, changed by a platform admin (`actor`) from the console page of a business they are on the staff of, as supabase/README.md''s SQL does: in one transaction that names them in ca.phone_change. It also signs out every device signed in as them (their auth.sessions, and their hiring files open on any, private.file_step_ups) and cancels an invite still open for the new number in a business they are on the staff of, logged there as invite.cancel. The secret key''s alone. Logged as member.phone {person, business} with no business and no number. Returns the number it replaced.';

-- The server's alone, after its own check of who is signed in: never a
-- browser's, a signed-in platform admin's included.
revoke execute on function public.change_sign_in_number(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.change_sign_in_number(uuid, uuid, uuid, text)
  to service_role;
