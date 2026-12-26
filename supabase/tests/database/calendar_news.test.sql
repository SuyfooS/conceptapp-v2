-- The events calendar's news (20261226000300_calendar_news.sql): who is told
-- that an event was added, moved or cancelled, once each, and what undoing a
-- deletion does. Ids ca200000-… and numbers 97250172xxxx of its own.
begin;
select plan(24);
set local timezone = 'UTC';

create function pg_temp.p(n integer) returns uuid language sql as $$
  select ('ca200000-0000-4000-a000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.b(n integer) returns uuid language sql as $$
  select ('ca200000-0000-4000-b000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.sign_in(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- 1 the owner, 2 a manager, 3 and 4 workers, 5 the accountant.
insert into auth.users (id, aud, role, phone)
select pg_temp.p(n), 'authenticated', 'authenticated', '97250172' || lpad(n::text, 4, '0')
from generate_series(1, 5) as n;
insert into public.businesses (id, slug, name) values (pg_temp.b(1), 'calendar-news', 'News');
insert into public.business_modules (business_id, module_key, enabled)
values (pg_temp.b(1), 'calendar', true), (pg_temp.b(1), 'notifications', true);
insert into public.memberships (business_id, user_id, role)
select pg_temp.b(1), pg_temp.p(n), (array['owner', 'manager', 'worker', 'worker', 'accountant'])[n]::public.member_role
from generate_series(1, 5) as n;

create temp table made (name text primary key, id uuid);
grant all on made to public;
create function pg_temp.id_of(which text) returns uuid language sql as $$
  select m.id from made m where m.name = which
$$;
-- Adds an event, or saves the one of that name, by the caller.
create function pg_temp.save(
  which text, on_day date, audience text default 'team', at time default '10:00',
  people uuid[] default '{}', title text default null, weekly_until date default null
) returns void language plpgsql as $$
declare saved uuid;
begin
  saved := public.save_calendar_event(
    pg_temp.b(1), pg_temp.id_of(which), coalesce(save.title, which), on_day, on_day, at, null,
    save.audience, people => save.people,
    repeats => case when weekly_until is null then 'none' else 'weekly' end,
    repeats_until => weekly_until
  );
  insert into made values (which, saved) on conflict do nothing;
end;
$$;
-- Who has unsettled news of it, and which.
create function pg_temp.news(which text) returns text language sql as $$
  select coalesce(string_agg(right(n.user_id::text, 1) || ' ' || split_part(n.kind, '.', 2), ', ' order by n.user_id, n.kind), '')
  from public.notifications n
  where n.dedupe_key like 'calendar:' || pg_temp.id_of(which)::text || ':%' and n.resolved_at is null
$$;
create function pg_temp.next_week() returns date language sql as $$ select current_date + 7 $$;

select ok(
  not has_function_privilege('anon', 'public.tell_calendar_event(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.notify_calendar(public.calendar_events, text, uuid[], boolean)', 'execute'),
  'nobody signed out tells, and nobody writes a line themselves'
);

select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('meeting', pg_temp.next_week());
reset role;
select is(pg_temp.news('meeting'), '', 'adding one tells nobody by itself');
select pg_temp.sign_in(pg_temp.p(2));
select throws_ok(
  format('select public.tell_calendar_event(%L)', pg_temp.id_of('meeting')),
  '42501', null, 'only whoever added it tells of it'
);
select pg_temp.sign_in(pg_temp.p(1));
select public.tell_calendar_event(pg_temp.id_of('meeting'));
reset role;
select is(pg_temp.news('meeting'), '2 added, 3 added, 4 added',
  'asked, the team but for its maker and the accountant');

select pg_temp.sign_in(pg_temp.p(2));
select pg_temp.save('meeting', pg_temp.next_week(), title => 'renamed');
reset role;
select is(
  (select array_agg(distinct kind || ' ' || (params ->> 'title')) from public.notifications
   where params ->> 'event' = pg_temp.id_of('meeting')::text),
  array['calendar.added renamed'], 'a new name is put in, and is no news'
);
select pg_temp.sign_in(pg_temp.p(2));
select pg_temp.save('meeting', pg_temp.next_week(), at => '09:00');
reset role;
select is(pg_temp.news('meeting'), '1 moved, 3 moved, 4 moved',
  'an earlier hour is told to all but whoever moved it, whose old news is over');
select is(
  (select params ->> 'at' from public.notifications
   where user_id = pg_temp.p(3) and params ->> 'event' = pg_temp.id_of('meeting')::text),
  '09:00', 'with the new hour, in the line they had'
);
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('meeting', pg_temp.next_week(), 'people', '09:00', array[pg_temp.p(3)]);
reset role;
select is(pg_temp.news('meeting'), '3 moved', 'whoever it is no longer for has no news of it');
-- One transaction is one moment here: what was settled so far was before the
-- deletion below.
update public.notifications set resolved_at = resolved_at - interval '1 minute';

select pg_temp.sign_in(pg_temp.p(1));
select public.remove_calendar_event(pg_temp.id_of('meeting'));
reset role;
select is(pg_temp.news('meeting'), '3 cancelled', 'deleted, the one it was for is told');
update public.notifications set read_at = now()
where user_id = pg_temp.p(3) and kind = 'calendar.cancelled';
select pg_temp.sign_in(pg_temp.p(1));
select public.restore_calendar_event(pg_temp.id_of('meeting'));
reset role;
select is(pg_temp.news('meeting'), '3 moved, 3 restored', 'undone after they read it, they are told it is back');

select pg_temp.sign_in(pg_temp.p(1));
select public.remove_calendar_event(pg_temp.id_of('meeting'));
select public.restore_calendar_event(pg_temp.id_of('meeting'));
reset role;
select is(pg_temp.news('meeting'), '3 moved', 'undone before, what they knew is as it was');

-- A series ended early, or an event moved to the past, is cancelled.
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('series', current_date - 7, weekly_until => current_date + 70);
select pg_temp.save('series', current_date - 7, weekly_until => current_date + 60);
reset role;
select is(pg_temp.news('series'), '', 'ending a series sooner, with times ahead, is no news');
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('series', current_date - 7, weekly_until => current_date - 1);
reset role;
select is(pg_temp.news('series'), '2 cancelled, 3 cancelled, 4 cancelled', 'ending it before now is');
select is(
  (select params ->> 'repeats' from public.notifications
   where user_id = pg_temp.p(3) and params ->> 'event' = pg_temp.id_of('series')::text),
  'weekly', 'of all its times'
);

-- On the phone: 3 has one.
insert into public.push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth_secret)
values (pg_temp.p(3), 'https://fcm.googleapis.com/fcm/send/calendar-news',
  md5('calendar-news-a') || md5('calendar-news-b'),
  'BOr8a4N2Qbv1dDdEh5a3X9nTq0wKcY6UoL1mZpR4sVf8gJ2kHtE7yWiAxC3uNbQ5lMzO9vP0rS6eTgIjFhDwKy0',
  'aW5zdGFudC1hdXRoLWtleQ');
create function pg_temp.push(which text, what text) returns text language sql as $$
  select n.push_state || case when n.push_after > now() then ' later' else '' end
  from public.notifications n
  where n.user_id = pg_temp.p(3) and n.kind = what
    and n.params ->> 'event' = pg_temp.id_of(which)::text
$$;
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('phone', pg_temp.next_week());
select public.tell_calendar_event(pg_temp.id_of('phone'));
select public.tell_calendar_event(pg_temp.id_of('phone'));
reset role;
select is(pg_temp.push('phone', 'calendar.added'), 'queued', 'news goes to the phone at once');
select pg_temp.sign_in(pg_temp.p(1));
select public.remove_calendar_event(pg_temp.id_of('phone'));
reset role;
select is(
  pg_temp.push('phone', 'calendar.added') || ', ' || pg_temp.push('phone', 'calendar.cancelled'),
  'skipped, queued later', 'deleted, the old doesn''t go and the new waits for an undo'
);
select pg_temp.sign_in(pg_temp.p(1));
select public.restore_calendar_event(pg_temp.id_of('phone'));
reset role;
select is(pg_temp.push('phone', 'calendar.added'), 'queued', 'undone, the old goes after all');
update public.calendar_events set created_at = now() - interval '11 minutes'
where id = pg_temp.id_of('phone');
select pg_temp.sign_in(pg_temp.p(1));
select throws_ok(
  format('select public.tell_calendar_event(%L)', pg_temp.id_of('phone')),
  '42501', null, 'told as it is added, not later'
);
reset role;

-- Nothing to tell.
select pg_temp.sign_in(pg_temp.p(1));
select pg_temp.save('past', current_date - 7);
select public.remove_calendar_event(pg_temp.id_of('past'));
select pg_temp.save('own', pg_temp.next_week(), 'me');
select pg_temp.save('own', pg_temp.next_week() + 1, 'me');
select throws_ok(
  format('select public.tell_calendar_event(%L)', pg_temp.id_of('own')),
  '42501', null, 'an event of one''s own is told to nobody'
);
select public.remove_calendar_event(pg_temp.id_of('own'));
select pg_temp.save('managers', pg_temp.next_week(), 'managers');
select pg_temp.save('managers', pg_temp.next_week() + 1, 'managers');
reset role;
select is(pg_temp.news('past'), '', 'nor is one already over');
select is(pg_temp.news('own'), '', 'not even its moves');
select is(pg_temp.news('managers'), '2 moved', 'a managers'' event, the managers');
select is(
  (select audience_perm from public.notifications
   where params ->> 'event' = pg_temp.id_of('managers')::text),
  'calendar.edit', 'who read it while they hold the calendar''s edit'
);
select ok(
  (select count(*) = 0 from public.notifications where user_id = pg_temp.p(5)),
  'and the accountant none of it'
);

select * from finish();
rollback;
