# Fix plan: the team group's sync at 300 people (one PR)

Branch `chat/sync-once` from main `c35bf1aa`. Use this fix's number from the measuring plan in names and docs. The LOG says "F1 or F3" comes next, and F3 is the pay payload, so this is probably F1. Check that before using the number.

## 0. Summary

Almost all of the ~1 s a sync costs at 300 comes from one read, `public.chat_stamp`. It asks `private.chat_moderates` (6 nested SQL helpers) once for every confirmation in the team group that is not the caller's own. At 300 that is about 4,400 times per poll; at 30 it is about 430.

The fix:
- **Commit 2:** a replaced `chat_stamp` that asks it once.
- **Commit 3:** the sync's three chat reads in one request, so a poll with nothing new costs one cheap chat read.
- **Commit 1:** the measurement first, as a gate.

The route answers and the client stay exactly as they are.

---

## 1. Root cause

### The path of one quiet poll

1. `app/chat-sync/route.ts:93` calls `getOwnPlace()` (`packages/db/session.ts:686-748`). That is round 1: `memberships ‖ view_sessions` (:693-709).
2. `route.ts:111-121` is round 2: `chat_version ‖ chat_stamp ‖ chat_page`, each its own PostgREST request and pool connection.
3. The burst's URL (`measure/bursts.ts:700-722`) sends `v, c, after, n` and never `m`. So the "again" branch (:137-179) never runs and the answer is 204 (:180).
4. That makes 5 requests per sync: 337×5 + 26×2 (syncs that died in round 1) = 1,737, matching the counter exactly. The real screen (`app/(app)/chat/chat-provider.tsx`) sends `m/cv` too, and with the stamp unmoved it makes the same 5 reads.

### The defect

`supabase/migrations/20261111000500_chat_files.sql:1087-1117` holds the only definition of `chat_stamp`; no later migration redefines it or its helpers.

- `me` is a FROM subquery with no FROM of its own (:1111-1114): `(select (select auth.uid()) as reader, private.chat_moderates(business, (select auth.uid())) as moderates) me`.
- On PG 17 (`supabase/config.toml` major_version 17) the planner pulls it up. FROM-less pull-up exists since PG 12, and only a volatile target-list function blocks it; `chat_moderates` is STABLE.
- The join is inner, so there is no PlaceHolderVar, and the call is copied to where `me.moderates` is read. That place is the middle arm of the per-(announcement × ack) OR in the correlated `max(a.recorded_at)` (:1104-1108): `a.user_id = me.reader OR me.moderates OR (m.author_id = me.reader AND private.reads_chat_message(...))`.
- It runs on every ack row that is not the caller's. That holds for a worker (false, then the third arm stops at `author_id`) and for a moderator (true) alike.
- The repo already knows this trap. `chat_inbox` uses `offset 0` for exactly this (`20261111000200_chat.sql:688-690, 757`). `chat_page`'s gate is `materialized` (chat_files.sql:690). `chat_version`'s `me` is a CTE read many times, so it is materialized (:1131-1134). That is why `chat_version` measured 5-7 ms while `chat_stamp` was never measured.

### Per row: 6 helper calls, none inlinable

Every helper has `set search_path`, and most are security definer:
- `chat_moderates` (chat.sql:427-436)
- `chat_staff` (:407-422)
- `is_staff_role` (`20261110000300_payroll_access.sql:60-67`; IMMUTABLE and not definer, but SET blocks inlining)
- `holds_perm` (`20261115001500_named_roles.sql:348-382`)
- `is_staff_role` again
- `role_gives` (:272-318)

`chat.moderate` requires nothing, so there is no nested `holds_perm`.

### What grows with the business

`measure/scale/shape.ts:1909-1950`: the team group has 2,000 messages and 20 announcements at every size (full chat depth). Each announcement is confirmed by 60-95% of the current staff who joined before it, minus its author.

| Size | Acks | Helper calls per poll |
|---|---|---|
| 300 (`TEAMS`, :119-125) | ≈ 4,400 | ≈ 26,000 |
| 30 | ≈ 430 | ≈ 2,600 |

That 10× matches one person alone going from 124 ms to 1.0-1.2 s.

The price per call is 9-43 µs, measured on other reads, so 26,000 calls come to about 0.25-1.1 s. In PG ≤17 a nested SQL function is planned again each time its caller starts its executor, which explains the high end. Everything else on the path is flat in team size:
- `chat_version`: 5-7 ms, 116-123 helpers, measured.
- `chat_page`: gate once, a range bounded by the 10 s look-back, about 11 helpers.
- `memberships` and `view_sessions`: one person's rows.

It also grows with time. Every announcement adds about 0.78 × staff rows. At 300 people and one announcement a day, a year means about 80,000 rows, about 20 s per poll, which is past the 8 s `statement_timeout` even for one person.

### Why the 504s

50 pollers × 1 poll / 4 s ≈ 12.5 polls/s × about 1 s of CPU each, against PostgREST's pool of 10 and a runner with a few cores. 10 statements run and 0 wait, with no locks or timeouts: the pool is full of CPU work. Requests then wait past PostgREST's acquisition timeout and come back as 504 (PGRST003), spread evenly over all five request kinds (24/21/21/15/13). That is the queue, not the slow statement.

### Where the diagnoses disagreed, settled from the code

- **Line numbers:** the parallel reads are `route.ts:111-121`; the OR is chat_files.sql:1104-1108; `me` is :1111-1114.
- **After the fix, `chat_moderates` is still called twice, not once.** One call is for `me`, the other is inside `chat_reads_from`'s team branch (chat.sql:461). A worker's stamp is then about 17 helper calls and a manager's about 16. No test may assert "once".
- **`track_functions` works.** `SET LOCAL track_functions` as postgres is allowed; supautils refuses only `set_config(...)`. `measure/explain.ts:99,135` uses SET, so helper counts are exact in the CI database job and in the measuring run. The 3b run's 116/123 for `chat_version` must be exact, since EXPLAIN estimates nothing inside a function.
- **The existing stamp pgTAP cases** are in `supabase/tests/database/chat.test.sql:909-1008`, plus one in `chat_files.test.sql:597`.
- **No new index.** `chat_messages_announcements_idx` (chat_files.sql:137-139) already exists, and so do `chat_acks_message_idx` and `chat_acks_user_idx` (chat.sql:237-238).
- **Whether getClaims calls the auth server does not matter here.** The request count shows no auth request per poll.

### Measurement status

The mechanism is settled by the code: the planner's rules, three independent readings, the 10× fit, and the contrast with `chat_version`. What is not measured is `chat_stamp`'s own time and its exact call count. So commit 1 adds that measurement and acts as a gate before the fix (see §2).

---

## 2. The fix

### PR shape

**Commit 1: measure the sync's reads.** Printed only, no assertion. Push it alone and wait for the CI database job.
- **Gate:** the job's line `chatStampWorker as worker: … helpers exact N` should show N ≥ 3 × (the team group's confirmations − the worker's own). Expect about 600-650 against about 100 confirmations in the CI shape.
- If N ≤ 40 instead, stop and report back: the cause is wrong. The next candidates are `chat_page` and the session reads, measured per statement from `pg_stat_statements` during the burst.

**Commit 2: `chat_stamp` asks who moderates once.** The migration, pgTAP, the CI assertion.

**Commit 3: a sync's chat reads in one request** (`public.chat_sync`, `readChatSync`, the route). It is not needed for the burst to pass. If it hits a snag, commits 1-2 still fix the burst; don't block on it.

**Commit 4: docs**, after the labelled run.

### Migration: `supabase/migrations/20261130000300_chat_sync_once.sql`

One file. Commit 2 writes the `chat_stamp` part and commit 3 adds `chat_sync`; Migrate is manual and runs only from main, so editing an unapplied file is fine. Write it with the Write tool and count the `$$` before and after (memory note: script edits lose `$$`).

Give it a header comment in F2's style: the cause, the fix, "same signature, rows and grants; no policy, table or helper changed".

**Commit 2.** `create or replace` keeps the signature, the return table and the ACL (authenticated yes, anon no, as at chat_files.sql:1205-1206). Do not drop it and do not change its grants. It stays `security definer` with `set search_path = ''`, and the caller is still checked by the unchanged gate `chat_reads_from(c.id, auth.uid())` and by `c.business_id = business`.

```sql
create or replace function public.chat_stamp(business uuid, conversation uuid)
returns table (kind text, changed timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  -- Asked once. MATERIALIZED is needed: a CTE named once is inlined and
  -- pulled up like the subquery it replaces (as `offset 0` keeps chat_inbox's).
  with me as materialized (
    select (select auth.uid()) as reader,
      private.chat_moderates(business, (select auth.uid())) as moderates
  )
  select c.kind,
    greatest(
      c.changed_at,
      -- The reader's own confirmations there (chat_acks_user_idx).
      (
        select max(a.recorded_at)
        from public.chat_acks a
        join public.chat_messages m
          on m.id = a.message_id and m.business_id = a.business_id
        where a.business_id = c.business_id
          and a.user_id = me.reader
          and m.conversation_id = c.id
          and m.kind = 'announcement'
      ),
      -- Everyone's, on the announcements whose readers they see (all for a
      -- moderator, their own while they read them for an author), decided
      -- per announcement before any confirmation is joined.
      (
        select max(a.recorded_at)
        from public.chat_messages m
        join public.chat_acks a
          on a.message_id = m.id and a.business_id = m.business_id
        where m.conversation_id = c.id
          and m.business_id = c.business_id
          and m.kind = 'announcement'
          and (
            me.moderates
            or (m.author_id = me.reader and private.reads_chat_message(m.id, me.reader))
          )
      )
    )
  from me
  join public.chat_conversations c on c.id = conversation and c.business_id = business
  where private.chat_reads_from(c.id, me.reader) is not null
$$;
```

Why the result is the same:
- The old set of (m, a) pairs, filtered by the OR, is the union of the two sets. The max of a union is `greatest` of the maxes, and `greatest` ignores nulls, so an empty set adds nothing.
- The second filter references only `m` and parameters, so it is a restriction on the 20 announcement rows. A worker joins none of the team's confirmations; a moderator joins them all, with no helper call per row.

**Commit 3.** A security invoker wrapper. It is not definer, so there is no new privilege. It is exact by construction because it calls the three functions unchanged:

```sql
create function public.chat_sync(
  business uuid,
  conversation uuid,
  after_at timestamptz default null,
  after_id uuid default null,
  page_limit integer default 50
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'version', public.chat_version(business),
    'stamp', (
      select jsonb_build_object('kind', s.kind, 'changed', s.changed)
      from public.chat_stamp(business, conversation) s
    ),
    'page', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id desc)
      from public.chat_page(business, conversation,
        after_at => after_at, after_id => after_id, page_limit => page_limit) p
    ), '[]'::jsonb)
  )
$$;
comment on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer) is
  'One /chat-sync read: the caller''s chat_version, the conversation''s chat_stamp (null when they don''t read it) and chat_page''s rows, newest first, in one request and one snapshot.';
revoke execute on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer)
  from public, anon, service_role;
grant execute on function public.chat_sync(uuid, uuid, timestamptz, uuid, integer) to authenticated;
```

`to_jsonb` and PostgREST's `json_agg` write timestamptz the same way in the same session, so `createdAt` keeps its microseconds and `changed` still passes `isStamp`.

### Code (commit 3 only; commit 2 needs no code)

**`packages/db/chat.ts`:** add `readChatSync({ businessId, conversationId, after, since })`, returning `{ version: string | null; stamp: { kind: ChatKind; changed: string } | null; page: ChatMessage[] }`.
- No conversation: `chatVersion` alone (the list screen, one read).
- Otherwise one `.rpc("chat_sync", { business, conversation: id.toLowerCase(), ...(since ? { after_at: since } : after ? { after_at: after.at, after_id: after.id } : {}), page_limit: CHAT_PAGE_SIZE })`, with a `// bounded: one value; its page is chat_page's, at most CHAT_PAGE_SIZE` comment.
- Parse the answer with zod: `version` string, `stamp` nullable `{kind, changed}`, `page` an array of the `MessageRow` fields, at most `CHAT_PAGE_SIZE`. Map with `toMessage` and `oneOf(CHAT_KINDS, kind, "team")`. A parse failure throws.
- On `isMissingFunction` (until Migrate), fall back to today's `Promise.all([chatVersion, getConversationStamp, getMessages])` with today's arguments. Keep those three exported functions unchanged.

**`app/chat-sync/route.ts:111-121`:** replace the `Promise.all` with `readChatSync`. The rest of the route (404s, `syncBrings`, `stampMoved`, again, 204, 200) is unchanged. Update the doc comment's "two rounds of reads" so it names the one chat read.

**`packages/db/database.types.ts`:** add `chat_sync` by hand between `chat_stamp` and `chat_upload_place` (:4304-4311), laid out as the generator does (`tooling/database-types.test.ts`): Args `{ after_at?: string; after_id?: string; business: string; conversation: string; page_limit?: number }`, `Returns: Json`.

**The client poller is unchanged:** the URLs and the answers are the same.

**Untouched:** `getOwnPlace`. It is shared with `orders-sync`, `orders-send` and `document-files`, and folding it in would copy `chosenMembership` into SQL. After the PR a quiet poll is the session round (two flat reads of one person's rows) plus one chat read: 3 requests instead of 5.

---

## 3. Tests

### pgTAP: new `supabase/tests/database/chat_sync_once.test.sql`

Fixed ids, as in `hours_read_once.test.sql`. Build the fixtures through the app's functions (send with `announce`, `confirm_announcement`, pin and unpin, remove), as `chat.test.sql` does.

**Fixtures:**
- Business A, chat on:
  - owner, a manager (moderates by default), a worker given `{chat.announce}` (an author who doesn't moderate), workers with and without acks
  - a worker who joined after the first announcements, and one who left (`active = false`) with acks
  - a department group with a member, a private chat between two workers
  - about 40 filler workers acking (≥ 80 acks in the team group)
  - an open view session on A by someone on the ConceptApp team
- Business B, chat on:
  - its own team group, its manager denied `chat.moderate` by a `role_permissions` row (an author who doesn't moderate)
  - one person who is staff in B and accountant in A. `memberships_one_staff_idx` allows one active staff place per login and any number as accountant.
- Business C, chat off: a team group with announcements and acks.
- A person in no business, and no claims at all.

**Cases:**
1. **Exactness.** Put the old body as `pg_temp.stamp_before(business, conversation)`, copied verbatim from chat_files.sql:1094-1116, and call it as postgres with the viewer's `request.jwt.claims`. For every person × every conversation of A, B and C, the new `chat_stamp` (as `authenticated`) equals the old, row for row, and the number of differing pairs is 0. Run it three times: after the fixtures; after a filler's new ack; after an unpin and re-pin, a removal, someone leaving, and chat switched off in B.
2. **Not trivial.** Some pairs return rows. A worker's, the author's and a moderator's stamps of A's team group differ.
3. **Isolation.** No row for:
   - A's conversations as B's people, or the reverse
   - A's conversations as the accountant of A
   - anything as the person viewing A
   - anything in C, for anyone
   - the person in no business, or no claims
4. **Meaning**, a few explicit `is` cases: a worker's stamp doesn't move when someone else confirms; the author's, a moderator's and the confirmer's own do.
5. **Asked once.** `SET LOCAL track_functions = 'all'` as postgres inside `begin … exception when insufficient_privilege`, with `raise warning` and a skip, as `unread_counts.test.sql:281-320` does. The private helpers' calls of one `chat_stamp` on A's team group are ≤ 40, as a filler worker and as the manager. In the same fixture, `pg_temp.stamp_before` makes more than 80, which proves the fixture tells the two apart.
6. **Definition pinned.** `chat_stamp`: `prosecdef`, `proconfig` has `search_path=""`, authenticated may execute, anon may not.
7. **Commit 3, `chat_sync`.** For every person × conversation and three cursor cases (none, after a cursor, a 10 s look-back), `chat_sync(...)` equals `jsonb_build_object` of `chat_version`, the `chat_stamp` row (or null) and the `chat_page` rows in order. It is invoker (`not prosecdef`) with `search_path` pinned; authenticated yes, anon and service_role no.

The existing stamp cases (chat.test.sql:909-1008, chat_files.test.sql:597) must pass unchanged.

### Unit tests

- **`packages/db/chat-sync.test.ts`** (new). Stand in for the client as `session.test.ts` does (`vi.mock("./supabase/server")`).
  - One `rpc("chat_sync")` with the args mapped for `since`, `after` and none, `page_limit` 50.
  - The rows mapped, `fileSrc` included.
  - The stamp's kind read with `oneOf`.
  - A malformed answer throws.
  - PGRST202 falls back to exactly today's three calls with today's arguments, `chat_stamp` via `maybeSingle`.
  - No conversation means `chat_version` alone.
- **`measure/plans.test.ts`:**
  - the new READS keys and their `queryOf` (fn, args and types, `setReturning`)
  - `sqlOf` writes `::timestamptz` and `::integer`
  - shape and `statementFor` against PostgREST-kept texts for `chat_stamp`, `chat_page` and `chat_sync`
  - `stampHelperFailures`: passes exact ≤ bound; fails estimated, not planned, returned ≠ 1, too few acks, and over the bound naming the top helpers

### Route tests (`app/chat-sync/route.test.ts`)

Add `readChatSync` to the `@db/chat` mock (:17-37), or the module throws.
- **Quiet poll:** the burst's URL (`v, c, after, n`, version equal, page holding only the newest within the look) gives 204. `readChatSync` is called once with `since = syncWindowStart(after.at)`, and `chatVersion`, `getConversationStamp`, `getMessages`, `getChatList`, `getChatAuthors` and `withOwnDrafts` are never called.
- **The same with `m` and `cv` equal to the stamp:** 204, with neither `getMarkedMessages` nor `getPinnedState` called.
- **404:** when the stamp is null, and when the version is null.
- **200:** a moved version brings `inbox`; a message after the cursor brings `open.messages` and a new cursor.
- **No conversation:** `readChatSync` with no conversation.
- **Existing cases:** the look-again and session cases keep their assertions.

Run `pnpm check` with Node 22 (memory note). pgTAP and the database job run in CI.

---

## 4. Measuring

### Add to the EXPLAIN list in commit 1, as the team group's viewer

**`measure/plans.ts`:**
- `RpcQuery.args` (:61) takes `"timestamptz" | "integer"` too.
- `ReadInputs` (:81-105) gets `team: { conversation: string; since: string | null } | null`.
- In `READS` (:283-334), right after `chatVersionWorker` (:294), add:
  - `chatStampWorker` (worker) and `chatStampManager` (scheduler): `chat_stamp(business := scale, conversation := team)`, `setReturning: true`, `order: []`, `range: null`.
  - `chatPageWorker` (worker): `chat_page(business, conversation, after_at := team.since, page_limit := 50)`, `setReturning: true`. That is exactly the burst's ask.
  - Commit 3 adds `chatSyncWorker` and `chatSyncManager` (`chat_sync(...)` with the same arguments, a scalar, like `chat_version`).
- `queryOf` cases go next to the `chatVersion*` cases (:368-377) and return null when `team` is null.

**`measure/explain.ts` `readInputs`** (:191-259), beside the announcement query (:229-235): read the team group's id and its newest message's `to_json(created_at) #>> '{}'`. Set `since = syncWindowStart(newest)` from `@domain/chat-sync`. Add `team` to the derived fields in `readInputs`' `Omit` (:193-196) and in `measure/db.measure.ts:238-246`.

**`measure/db.measure.ts` `askRest`** (:150-154): send `Number(value)` for an `integer` argument, as packages/db does.

**`measure/words.ts`:** add Hebrew names in `reads` (:415-436) and English names (~:1139), for example "החותמת של הקבוצה של הצוות" / "the team group's stamp", and "מה חדש בקבוצה של הצוות" / "the team group's page since the look-back".

**`measure/scale/scale.db.test.ts`:** print a note with the team group's confirmations and the worker's own, counted as postgres.

**Docs:** add the reads' rows to `measure/README.md` and to the reads table in `docs/measure.md` (Hebrew, ~:520).

### CI database-job assertion (commit 2), as F4 and F2 did

In `measure/plans.ts`, beside `bellHelperFailures` (:1223):
- `STAMP_HELPER_CALLS = 40`
- `stampHelperFailures(plans, teamAcks)`, which fails when:
  - `teamAcks ≤ 40` ("too few confirmations to tell once from once a confirmation")
  - `chatStampWorker` or `chatStampManager` is not planned
  - its calls are not exact
  - `returned ≠ 1`
  - its calls are over 40, naming the top helpers

Assert it in `scale.db.test.ts` after the bell's assertion (:446-451), filtering the lines with `/EXPLAIN|not planned|chatStamp/`.

CI shape at 30 (`chat: "ci"`: 300 team messages, 5 announcements, about 100-110 acks):

| Read | Before (commit 1) | After (commit 2) |
|---|---|---|
| `chatStampWorker` | ≈ 600-650 helpers | ≈ 17 |
| `chatStampManager` | ≈ 600-650 helpers | ≈ 16 |
| `chatPageWorker` | ≈ 11, 0-1 rows, flat | ≈ 11 |

### The labelled run (label `measure` after commit 3)

Compare with runs 46384613627 and 46396373227 (part 3b, clock job). An optional labelled run on commit 1 would give `chat_stamp`'s own before at 300: about 26,000 helpers and about 0.25-1.1 s.

| At 300 | Before | Expected after |
|---|---|---|
| Burst: syncs sent in 2 min | 363 | ≈ 1,400-1,480 |
| Not answered properly / `/chat-sync` 5xx | 87 | 0 |
| Supabase answers ≥ 500 | 94 (all 504) | 0 |
| Median / p90 | 11.1 s / 16.6 s | ≲ 100 ms / ≲ 150 ms; SYNC band ≤ 100 fine, 400 broken; p90/alone ≤ 2 |
| Supabase requests per sync | 4.8 | ≈ 3.0 (≈ 5.0 with commit 2 alone) |
| Statements running at the median second / peak connections | 10 / 17 | 0-1 / ≤ 10 |
| One person alone | 1.0-1.2 s | ≈ 30-60 ms, within 1.5× of 30 |
| `chatStampWorker` | not measured | 1 row, ≈ 17 exact helpers, ≲ 3 ms |
| `chatStampManager` | not measured | 1 row, ≈ 16 helpers, ≲ 5 ms (still joins ≈ 4,400 acks, no helper per row) |
| `chatPageWorker` | not measured | 0-1 rows, ≈ 11 helpers, ≲ 2 ms |
| `chatSyncWorker` / `chatSyncManager` | none | ≈ 145 / ≈ 150 helpers, ≈ 8-12 ms |
| `chatVersion*` | 116/123, 5-7 ms | unchanged |

At 30: about 840-850 syncs with 0 failures, and one person alone and the median both below today's 124/126 ms (about 30-60 ms). The clock job at 300 should pass every check; today it fails only on the chat burst (`burstChatAnswered`, never-send's loads).

---

## 5. Risks and what not to touch

**Risks:**
- **MATERIALIZED is required** (or `offset 0`). A plain CTE named once is inlined and pulled up, and nothing changes. pgTAP case 5 and the CI assertion catch it.
- **Before Migrate (commit 3):** the code ships before the migration reaches hosted. Each quiet poll then costs one failed `chat_sync` request plus the three old reads, until Migrate runs from main. Commit 2 has no code dependency.
- **Moderators still scan all of a group's confirmations,** in `chat_stamp` and in `chat_version`'s `told`, with no helper per row: about 4,400 rows today, growing with every announcement. Follow-up, not this PR: an index on `chat_acks (message_id, recorded_at desc)` and the newest per announcement.
- **A moving group** answers 200s with round 4 (`chat_inbox`, authors, drafts). The burst measures a still group only; none of that changes here.
- **Hosted** is estimated 2-4× slower per statement on 2 cores. After the fix that is about 10 ms of database time per poll, a fraction of a core at 12.5 polls/s.
- **database.types.ts is written by hand.** Its layout must pass `tooling/database-types.test.ts` and CI's `db:types` comparison.

**Don't touch:**
- RLS policies.
- `chat_reads_from`, `chat_moderates`, `chat_staff`, `holds_perm`, `role_gives`, `is_staff_role`. Every chat function and the role system share them.
- `chat_version`, `chat_page`, `chat_inbox`.
- `getOwnPlace`.
- The client poller and `nextSyncDelay`.
- PostgREST's pool size and `statement_timeout`. A bigger pool only puts more runnable statements on the same cores, which turns the 504s into 57014s.
- Also, don't:
  - add a 204 shortcut on an unchanged `v`. The 10 s look-back (`packages/domain/chat-sync.ts:79-86`) catches out-of-order commits, so the page read stays.
  - drop the stamp read when `m` is missing. It is the 404 check, and `chat_page` returns `[]` for an unreadable conversation, so it can't stand in.
  - assert "chat_moderates once". It is called twice.
  - use `set_config('track_functions', …)`. Only SET is allowed.

**Done when:**
- `pnpm check` is green.
- The CI database job is green with `stampHelperFailures` asserted, and pgTAP's case 5 ran (no warning in the log).
- The labelled run shows the after table above.
- Docs follow F4's and F2's shape:
  - `docs/measure.md`: a new section (Hebrew) with before/why/what changed/how we know/what the measuring sees
  - `measure/README.md`, `packages/db/README.md`, `docs/ROADMAP.md`, `docs/agent/LOG.md`
  - the PR description with the before and after run ids
