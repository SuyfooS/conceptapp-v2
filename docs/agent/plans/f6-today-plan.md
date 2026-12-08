# F6, Today at 300: the fix plan for one PR

Base: main `1fc026d4`. Numbers come from run 47960892656 (one warm load each at tablet 820 and desktop 1440). Every `file:line` below is on that commit. Paths are relative to the repo root.

How this plan was made (8 December 2026): three diagnoses from different angles (the request path, the rows, the accountant), two skeptics, and a judge who checked each claim in the code. This file is the judge's plan with the builder's scope decisions:
- **Commit 5 (documents on Today without marks) is left out.** It saves 0-1 request, only for some people, and touches the documents reader the office screen shares. It is listed with the follow-ups.
- **The migration is `20261208000050_entries_to_confirm.sql`.** It sorts after main's last (`20261130000300`) and before the analytics chain's (`20261208000100`-`000600`, #330-#339), so their migrations still apply if this one reaches hosted dev first. If theirs are applied first, rename this one at merge time, since `db push` runs without `--include-all`.

Rules for the build:
- No UI changes and no new words in `messages/`.
- Run `pnpm check` after every commit.
- `pnpm test:db` and `pnpm db:test` need Docker, which the building machine lacks: they run in CI.
- At the end, run `pnpm build`; the e2e specs listed in section D run in CI.

---

## A. What the diagnoses got wrong (checked in the code)

**Things all three got right, and that this plan relies on**
- Next 16 renders a layout and its page in parallel (`node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md:460`). So the frame's reads (`app/(app)/layout.tsx:94-130`) and the page's reads (`app/(app)/home/page.tsx:77-106`) both start once `currentMember` resolves.
- Next collapses identical **GET** fetches within one render (`node_modules/next/dist/server/lib/dedupe-fetch.js`). supabase-js passes no `signal`, so every identical PostgREST GET is sent once.
  - `supabase.rpc()` is a **POST** and is never collapsed.
  - So the only real duplicates on the wire are POST RPCs: `week_shifts` and `chat_inbox`.
- There are no auth requests. The local stack signs sessions with an asymmetric key, and run 46266459701 counted 0 auth requests a load (`measure/result.ts:28-34`, `docs/measure.md:184`, `:344`).
  - The second skeptic said there are 2 auth waves a load. That is wrong: it relied on `docs/agent/plans/scale-300-plan.md:123/:398`, which is out of date.

**The plan's own F6 item (`scale-300-plan.md:775-777`) is half wrong**
- Caching `getColleagues`, `getClockPeople` and `getChatDirectory` per request saves **0 requests**:
  - `getColleagues` is the same GET each time, and Next already sends it once.
  - `getClockPeople` and `getChatDirectory` are called only once on Today.
- Of that list, only `getWeekSchedule` saves a request: it is a POST, sent twice for builders.
- The plan points at `clock.ts:345-363`. The code is now at `app/(app)/clock/clock.ts:386-438`.

**Diagnosis "path"** (it was mostly right)
- The document marks are wrong.
  - RLS lets a recipient read only their own mark (`supabase/migrations/20261111000700_documents.sql:450-454`). Only the office or the document's author reads every mark.
  - `PAGE_ROWS` is 1000 (`packages/db/pages.ts:11`), so a mark read is never two pages.
  - So the marks cost 0-1 request of 1 row, at level 4. They never mean 300 rows, a second page, or a large browser payload.
- The to-confirm read is the largest single source of row growth: about 1,700 of the owner's roughly 3,980 extra rows. That figure is the lead's rows minus the worker's (2,063), minus `getClockPeople` (361). It is not "most" of the growth.
- Its fix 3 (making `away` opt-in and adding a light running-week read) would change shared readers and three schedule screens.
  - This plan replaces it with one shared two-week `team_away` read. That saves 2 of the 3 extra reads, changes no reader's shape and touches no screen.
  - So its owner target of 41 becomes **43** here.

**Diagnosis "rows"** (its wave model is wrong)
- It says the page waits for the layout's `Promise.all`. It does not.
- It says counting the waiting entries saves 2 waves for the owner and the scheduler. It does not on its own: the builder chain `getWeek → getWeekAvailability → week_shifts` (`week.ts:154-155 → 350-358`) is just as deep. Both chains have to be cut (commits 2 and 6).
- Its SQL decides the viewer's role inside the function (`view_sessions`, then `memberships`, then `businesses_holding`). That copies `getCurrentMember` and `my_permissions` into SQL.
  - This plan returns at most 4 groups and lets `canConfirm` decide in TypeScript.
- Its expected 55 → 52 is the floor of its smaller fix set.
- Its claim that the slowest request is `week_shifts` is only a guess. Commit 0 prints the slowest requests by name.

**Diagnosis "accountant"** (its cause and its fix hold)
- `pay.ts:691-693` and `pay-month.ts:136-141` call the same functions twice, but the second calls send no extra requests: they are identical GETs. Its commit 3 (caching the pay reads) saves CPU only, so it is not in this plan.
- The documents reads (2) and the active colleagues read (1) always happen for the accountant:
  - chat is on through the general template;
  - the accountant counts as the office (`chat/documents/documents-access.ts:28-34`).
- The file status read never happens: `employee_files` is off everywhere.
- So the accountant's count is 22 + N (+1), where N is the window's pages. That gives 44 at N=21 and 24 at N=2.
- The file status read cannot be the slowest request, because it is never sent.

---

## B. The causes, ranked

Rows are Content-Range counts. A "level" is a logical step that has to wait for the one before. Logical depth before the fixes: owner, scheduler and lead 5; worker 4; accountant about 23.

1. **Accountant: the pay window is one serial keyset chain.**
   - Path: `pay.ts:686` → `payEntries` → `pay-hours.ts:18-23` → `getEntriesStartingIn` → `time-clock.ts:576-602` → `allAfter` (`pages.ts:74-102`).
   - Each page of 1,000 is asked for only after the one before answered.
   - The window is [1 Aug, 1 Dec), about 21,500 entries, so about 21 pages one after another.
   - Result: 23 waves (2 for the member, then the pages), 2.1 s on the server, 3.0 s hosted.
   - The rows are needed (the engine's holiday-pay history reads 3 earlier months, `payroll.ts:1594-1607`); only the waiting is not.
   - At 30 people it is 2-3 pages.
2. **Waiting entries: read with OFFSET pages, after the open entries.**
   - Path: `currentClockLine` `clock.ts:425` (open entries) → `:430` → `currentEntriesToConfirm` `:386-403` → `getEntriesToConfirm` `time-clock.ts:723-742` → `allPages` with OFFSET.
   - The filter has no `confirmed_at` condition. It returns every `none` or `self` entry since the 1st of last month: about 1,700 rows at 300 (2 pages), about 170 at 30 (1 page). About 620 of them survive.
   - That second page is the whole 54 → 55 growth in requests. It adds 2 levels for the owner, the scheduler and the lead, and grows with the day of the month.
3. **The builder's week chain is just as deep.**
   - In `currentScheduleBuild` (`week.ts:337-394`), `week_shifts` (`:358`) waits for `weekContext` (getWeek `:154`, then availability `:155`), and also for the team and `away` (`:350-354`), none of which it needs.
   - This applies to next week's draft and, through `currentRunningBuild` (`:469-475`), to this week.
4. **POST duplicates that Next cannot collapse.**
   - `rpc:week_shifts` for this week is read twice for builders: `week.ts:613` (published) and `:358` (running build). That is 136 KB twice; the measured 377 KB is 136 + 136 + about 105 for next week.
   - `rpc:chat_inbox` is read twice for every staff member: `layout.tsx:113` and `chat/chat.ts:44`.
   - `rpc:chat_version` (`chat.ts:43`) is read on Today and never used there. `ChatHomeData` has no version, and the version makes the inbox wait one level.
5. **Reads for parts Today never draws.**

   | Read | Who | Cost |
   |---|---|---|
   | 4 list-template detail reads, `packages/db/lists.ts:806-857` via `lists/lists.ts:223-226`. The send button needs only id, name, `from_department` and `archived_at` (`lists.ts:211-217`) | every staff member | 4 requests, 1 level |
   | The person's own `department_members` (`packages/db/lists.ts:398-410`), already inside `getDepartments` (`departments.ts:41-49`) | staff whose lists view is "mine" | 1 request |
   | `rpc:team_away` 3 times: `week.ts:643`, and `:353` twice. Today draws only `currentAwayToday`'s (`absences.ts:160`) | builders | 3 requests |
   | `getClockPeople`: every membership with profiles (`absences.ts:161` → `time-clock.ts:428-450`), used only to name the few people away. `team_away` returns active staff only (`20261127000700_absences.sql:657-667`), whom `getColleagues` already names with the same `nameIn` | owner, scheduler, lead | 1 request, 361 rows |
   | Document marks (`documents.ts:717-720`). `today-documents.tsx` never reads `recipients` | recipients with a document to everyone waiting | 0-1 request |
   | Not fixed here: this week's availability (`week.ts:155` via `:469`), `team_phones` (301 rows), invites (130), the lists column probe (`packages/db/lists.ts:1027`), a second `business_roles` read | | |
6. **The member's two rounds** (`session.ts:404-434`, then `:532-560`): 2 fixed levels on every screen. Not fixed here; it is another PR.

Not a cost: `getColleagues` (4 callers), `member_names` (5-6), `getWeek` (2), `getDepartments` (2), `openAndClosed` (2), and the pay people, wages and payroll details (2 each). Each is one request.

---

## C. The commits, in order

### Commit 0: measure only, no app code

This commit is the "before". Label the PR when it holds only this commit, then again at the end.

`measure/collect.ts`
- Add `export function longestChain<T extends { start: number; end: number }>(calls: readonly T[]): T[]`.
  - Use the same dynamic programming as `serialWaves` (`:107-127`), but keep each call's predecessor.
  - Among predecessors of equal length, take the one that ended latest. Among chain ends, take the one that ends latest. Then walk back.
- Make `serialWaves(calls)` return `longestChain(calls).length`, so its existing tests still hold.
- In `supabaseOf` (`:309-344`) add two fields:
  - `rowsByKind: Record<string, number>`, using `rowsOf(contentRange)` by `kindOf(path).name`.
  - `chain: { name: string; ms: number; gap: number }[]`, where `gap` is this link's start minus the previous link's end. The gaps show server time that the wave count hides.

`measure/result.ts`
- In `Supabase` (`:20-58`) add `rowsByKind: z.record(z.string(), z.number())` and `chain: z.array(z.object({ name: z.string(), ms: z.number(), gap: z.number() }))`.
- Update the fixtures in `measure/reporter.test.ts:~96` and `measure/collect.test.ts:~550`.

`measure/reporter.ts`
- Add `export function requestLines(result: Result, title, lang): string[]`.
  - Cover screens whose key starts with `home.` or `pay.` (`REQUEST_SCREENS`), the first `warm` sample of each width.
  - Print one block per load:
    - `{screen}, {width}: {count} requests, {waves} waves, {rows} rows` (the screen's name already says whose it is)
    - by kind, sorted by count descending, then name: `rpc:team_away ×4, table:memberships ×4, …`
    - rows by kind: the 6 largest
    - `longest chain ({n}): table:profiles 12 ms → +3 rpc:my_permissions 9 ms → …`, with runs of the same name folded into `table:time_entries ×21 (Σ ms)`
    - the 5 slowest, with their ms
- In `summaryOf` (`:1809`), call it just before the folded full table (`:2050`), inside its own `<details>`.
- That puts it in `summary.md`, in `$GITHUB_STEP_SUMMARY` (`:2326`), and in the job log: the workflow's step "The summary" runs `cat measure/out/summary.md` (`.github/workflows/measure.yml:287-301`).

`measure/words.ts`
- Add `summary.requests`, `requestsIntro`, `requestsLine`, `requestsKinds`, `requestsRows`, `requestsChain` and `requestsSlowest`, in Hebrew and in English with the same placeholders (`words.test.ts` checks this).
- Append them at the end of `summary`: #337 edits this file too.

`measure/agree.ts`
- Add an agreement `clockConfirm` to `home.owner`, `home.scheduler` (beside `bell`, `:471`) and `home.lead`.
- What Today shows: the clock row's link `main a[href$="/clock/team"]`, its number parsed with `words.app.clock.team.confirm.title`. If the row shows "overdue" instead, record a note, not a failure.
- What the database says, counted as postgres for the viewer, since the 1st of last month in the business's zone (use `monthRange` and `addMonths` from `@domain/time-clock`):
  ```sql
  e.business_id = $b and e.cancelled_at is null and e.clock_in >= $since
  and ((e.in_proof in ('none','self') and e.confirmed_at is null)
    or (e.out_proof in ('none','self') and (e.confirmed_at is null or e.confirmed_at < e.clock_out)))
  and ($role = 'owner' or (e.user_id <> $viewer and not coalesce(
       (e.in_proof = 'self' and e.confirmed_at is null)
    or (e.out_proof = 'self' and (e.confirmed_at is null or e.confirmed_at < e.clock_out)), false)))
  ```
- Putting this in commit 0 proves the SQL rule against today's TypeScript rule at 300 before the function exists. Expect 620 for the owner, 600 for the scheduler, and 600 minus the lead's own for the lead.

Tests:
- `collect.test.ts`: serial calls, parallel calls, ties, `serialWaves` equals the chain's length, and `supabaseOf` carries `rowsByKind` and `chain`.
- `reporter.test.ts`: only `home.*` and `pay.*` warm samples are printed; kinds are sorted; runs are folded; nothing is printed without such screens; the section appears in `summaryOf` for both "file" and "github".
- An `agree.test.ts` case for parsing `clockConfirm`.

`docs/measure.md`: one paragraph on the new section.

No new EXPLAIN in this commit: the existing `toConfirmFirst` and `toConfirmLast` plans (as the lead) are the "before". Commit 6 adds the "after".

Check the before run against these predictions. If a byKind count is off by more than 1, trace again before building.

- **Owner (55):**
  - one each: profiles, `own_phone`, `view_sessions`, `business_wording`, `template_wording`, `unread_counts`, `my_permissions`, `my_open_lists`, `own_departures`, `team_phones`, invites, `chat_version`, `chat_messages`, `chat_acks`, `list_template_items`
  - two each: `member_names`, `chat_inbox`, `business_roles`, `shift_swaps`, `availability_submissions`, `departments`, `department_members`, `list_templates`, `list_schedules`, documents
  - three each: `schedule_weeks`, `week_shifts`, `time_entries`, lists
  - four each: memberships, `team_away`
  - no `auth:*`
- **Worker (40-41):** schedule_weeks 2, week_shifts 1, availability 1, time_entries 1, memberships 3, `business_roles` 1 (the lists' read), documents 1, `document_recipients` 0-1.
- **Accountant (44):** time_entries about 23-24, memberships 3, member_names 2, `member_wages` 1, `member_payroll_details` 1, `employment_periods` 1, absences 1, documents 2. Its chain should be `table:profiles → rpc:my_permissions → table:time_entries ×21`.

### Commit 1: chat, one inbox read per request and no version on Today

- `app/(app)/chat/chat.ts`: add
  ```ts
  export const currentChatRows = cache(
    (businessId: string): Promise<ChatInboxRow[] | "notYet"> => getChatInbox(businessId),
  );
  ```
  The frame's tab count and Today's chat part share it.
- `currentChatHome` (`:232-273`): replace `currentChatInbox(businessId)` with `currentChatRows(businessId)`, mapping `"notYet"` to `[]`.
- `app/(app)/layout.tsx:113`: call `currentChatRows(business.id)`. Keep its gate (`on.includes("chat") && !member.viewing && isStaff(role)`) and its `.then` and `.catch`.
- `currentChatInbox` (`:39-47`, version then inbox) stays for the chat screens (`:172`, `announcements/page.tsx`, `with/[person]/page.tsx`). Their sync depends on reading the version first.
- Saves 2 requests (`chat_version` and one `chat_inbox`) for every staff member, and one level from the chat chain. Rows: −the inbox rows (a few).

### Commit 2: schedule, `week_shifts` once per week and started early, `away` shared

All in `app/(app)/schedule/week.ts`.

- Add `const weekRow = cache((businessId: string, start: string) => getWeek(businessId, start))`.
  - Use it at `:154` (`weekContext`) and `:607` (`published`); `:429` is optional.
- Add `const weekShifts = cache((weekId: string) => getWeekSchedule(weekId))`.
  - Use it at `:358`, `:613` and `:439`.
  - **Not** in `weekAsNow` (`:514-531`): it must read fresh after a refused save.
  - Callers only map the result (`withKnownPositions`, `basisOf` and the `seen` strip do not mutate it). Keep it that way.
- In `currentScheduleBuild`, start the saved shifts right after the week row, beside the rest:
  ```ts
  const savedShifts = weekRow(business.id, at).then((open) =>
    open?.scheduleSavedAt ? weekShifts(open.id) : null);
  const [context, team, away, saved] = await Promise.all([
    weekContext(at), currentScheduleTeam(), awayOver(...), savedShifts]);
  ```
  - Keep the rule "read the saved shifts only when `schedule_saved_at` is set, otherwise draw from the pattern" (`:357-369`).
- Share the `away` read:
  ```ts
  const twoWeeksAway = cache((businessId: string, thisWeek: string) => {
    const d = awayWindow(thisWeek, 2);
    return getTeamAway(businessId, d.from, d.to);
  });
  ```
  - Add a pure `awayWithin(spans, days)` to `@domain/absences`: `s.from <= days.to && s.to >= days.from`. That is `team_away`'s own overlap rule, and filtering keeps its order (from_day, then user_id).
  - The build (`at` is this week or next) filters to `awayWindow(at)`. The published schedule uses the whole window.
  - Keep the `buildsSchedule` gate: `[]` in the build, `null` in the published schedule for non-builders, as now.
  - The key is the week start. The published schedule's `thisStart` comes from its own `new Date()`, the build's from `requestMoment()`. Across a week boundary they make two reads, which is still correct.
- Saves, for builders (owner, scheduler): 1 `week_shifts` (377 → about 241 KB) and 2 `team_away`. The builder chain becomes getWeek → {availability, week_shifts}, so depth 5 → 4 once commit 6 also lands. The `/schedule` tab and the builder gain the same; nothing on screen changes.

### Commit 3: one colleagues read per request, and away-today names from it

- `app/(app)/team.ts`: `export const currentColleagues = cache((businessId: string) => getColleagues(businessId))`.
  - Use it at `week.ts:641`.
  - It replaces the local copies at `lists/lists.ts:158-160` and `chat/documents/documents.ts:50-52`.
- `app/(app)/clock/absences.ts:158-166`: use `currentColleagues(businessId)` instead of `getClockPeople(businessId)`. The names are identical: `team_away` returns active staff, and both readers name people through `nameIn(names, user_id, full_name)` under the same RLS.
- Saves 1 request and 361 rows (about 37 at 30) for the owner, the scheduler and the lead. It also saves 2-3 parses of about 300 rows, and the save no longer depends on Next's fetch memo.

### Commit 4: lists, template heads only, and the person's departments from those already read

`packages/db/lists.ts`
- Add `export type ListTemplateHead = Pick<ListTemplate, "id" | "name" | "fromDepartment" | "archivedAt">`.
- Add `getListTemplateHeads(businessId)`:
  - select `id, name, from_department, archived_at`;
  - same order and the same `readAllPages` as `getListTemplates` (`:926-945`);
  - same RLS (live ones for members, removed ones too for list managers);
  - `"notYet"` the same way.
- `getMyLists` (`:392`): add an optional `departments?: PromiseLike<readonly string[]>`.
  - When it is given, skip the person's own `department_members` read (`:405-410`).
  - Keep it a **promise**, awaited inside the existing `Promise.all`, so the open and closed lists do not start one level later.

`app/(app)/lists/lists.ts`, in `currentListsHome` (`:237-...`)
- Use the heads (a cached `currentTemplateHeads`) instead of `currentTemplates`, and make `sendable` (`:211`) generic over `ListTemplateHead`.
- Pass `departments: currentDepartments(businessId).then((ds) => departmentsOf(ds, userId, { live: false }))`. Include archived departments, as the old read did.
- Leave the other callers of `currentTemplates` (`:544`, `:711`, `:809`) as they are.

Saves 5 requests for every staff role, and one level from the lists chain. `/lists` gains the same, since it uses the same reader.

### Commit 5 (left out of this PR, a follow-up): documents on Today, colleagues started beside the documents and no marks

`app/(app)/chat/documents/documents.ts`, in `currentDocumentsHome` (`:347`)
- Start `currentColleagues(businessId)` before awaiting `getDocumentsForToday`, and attach `.catch(() => {})` to a copy so a failure is never unhandled.
- `peopleFor` already reads colleagues every time, so this adds no request.

`packages/db/documents.ts`
- `getDocumentsForToday(businessId, reader, limit, { marks = true } = {})`: with `marks: false`, parse the rows without `withMarks` and set `recipients: []`.
- Today and the accountant's Home pass `false`. The office screen (`documents.ts:205`) keeps marks.

Saves:
- 0-1 request and one level for recipients with a document to everyone still to confirm (worker, scheduler, lead);
- one level for the accountant, whose chain documents → colleagues becomes the longest at 30 once commit 7 lands.

### Commit 6: waiting entries counted in the database (migration)

A PostgREST head count cannot express the rule exactly: it cannot compare two columns (`confirmed_at < clock_out`), and the owner-only test depends on that comparison. So this needs a migration.

`supabase/migrations/20261208000050_entries_to_confirm.sql`
- It sorts before the analytics chain's `20261208000100`-`000600` (#330-#339). If those reach hosted dev first, rename it at merge time.
- The function:
  ```sql
  create function public.entries_to_confirm_counts(business uuid, since timestamptz)
  returns table (own boolean, owner_only boolean, entries integer)
  language sql stable security invoker set search_path = ''
  as $$
    select coalesce(e.user_id = (select auth.uid()), false),
           coalesce((e.in_proof = 'self' and e.confirmed_at is null)
             or (e.out_proof = 'self' and (e.confirmed_at is null or e.confirmed_at < e.clock_out)), false),
           count(*)::integer
    from public.time_entries e
    where e.business_id = entries_to_confirm_counts.business
      and e.cancelled_at is null
      and e.clock_in >= entries_to_confirm_counts.since
      and ((e.in_proof in ('none','self') and e.confirmed_at is null)
        or (e.out_proof in ('none','self') and (e.confirmed_at is null or e.confirmed_at < e.clock_out)))
    group by 1, 2 order by 1, 2
  $$;
  ```
- The index:
  ```sql
  create index time_entries_waiting_idx on public.time_entries (business_id, clock_in)
    where cancelled_at is null and (<the same predicate, word for word>);
  ```
- `revoke execute ... from public, anon, service_role; grant execute ... to authenticated;` plus a comment on the function, as F2 did.
- The rule is `entryToConfirm` (`packages/domain/time-clock.ts:307-324`) and `confirm_time_entry`.
  - The `coalesce` on `owner_only` is required: for an open arrival `clock_out` is null, so the expression is NULL.
  - SQL compares microseconds, the TypeScript rule milliseconds. They differ only when `confirmed_at` and `clock_out` fall in the same millisecond. Keep the database's rule and do not use `date_trunc`, which would break the index predicate match.
- Policies are unchanged. As security invoker, RLS decides which rows are counted.
- Regenerate `packages/db/database.types.ts` with `pnpm db:types` where Docker runs; without it, add the function's entry by hand in the generator's shape (`Functions`, sorted by name) and let CI's type check compare. Never hand-merge it with #330.

`packages/domain/time-clock.ts`
- `waitingGroupOf(entry, viewerId): { own: boolean; ownerOnly: boolean } | null`: the function's grouping written in TypeScript, as its specification.
- `confirmableCount(groups, viewer)`:
  - 0 unless `editsClock(viewer)`;
  - otherwise the sum of the groups where `canConfirm({ arrival: true, departure: false, ownerOnly }, own ? viewer.userId : OTHER, viewer)`, so the role rule stays in one place.

`packages/db/time-clock.ts`
- `countEntriesToConfirm(businessId, since): Promise<WaitingGroup[] | null>`, calling `rpc("entries_to_confirm_counts", { business, since: since.toISOString() })`.
- Mark it `// bounded: at most four groups`, parse with zod, and return `null` when `isMissingFunction`.

`app/(app)/clock/clock.ts`
- `currentConfirmCount = cache(...)`:
  - same gates as `currentEntriesToConfirm` (`clockAccess` and `editsClock`), same `since` (`monthRange(addMonths(month, -1), tz).from`);
  - returns `confirmableCount(groups, { userId, role, perms })`;
  - falls back to `(await currentEntriesToConfirm()).length` when the result is `null` (until Migrate reaches the project).
- `currentClockLine` (`:419-438`): `Promise.all([getTimeEntries(...), editsClock(access) ? currentConfirmCount() : 0])`. Keep the order: overdue, then confirm, then the person's own state.
- `currentEntriesToConfirm` and `getEntriesToConfirm` stay for `/clock/team`.

Measure:
- `measure/plans.ts` READS: `{ key: "toConfirmCount", viewer: "lead", business: "scale", page: null }`, as an `RpcQuery` (`business` uuid, `since` timestamptz, `setReturning: true`).
- Add its words under `reads` in `words.ts` (Hebrew and English).
- `plans.test.ts` pins it to `countEntriesToConfirm`'s call by regex, as the bell's read is pinned (`:258-278`).
- Add `toConfirmCountFailures(planned)`: planned, helper calls `exact`, and at most a bound such as 40 a call, never growing with the entries. Unit-test it.

Saves, for the owner, the scheduler and the lead:
- 1 request at 300 (2 pages become 1 call; 0 at 30);
- about 1,700 rows at 300 (about 170 at 30), replaced by ≤4;
- the to-confirm chain drops from 3 levels after the member to 1, so the owner's and scheduler's logical depth is 5 → 4 with commit 2;
- the read no longer grows through the month.

In the state "overdue > 0" the count is now sent too: +1 request where nothing was sent before.

### Commit 7: the accountant's pay window in parallel slices, by keyset, no OFFSET

**Built (61012a93), measured and reverted (a6bddc16).** The run on 4e91f785 (48020613057, 300 people), on a machine as fast as the before run's, showed the waves falling and no time saved: the accountant's Today 24 → 8 waves at the same 1.3 s on the server, `/clock/pay` 21 → 12 waves but 2.2 → 2.4 s, and the closed month 2.8 → 3.5 s, with the database's time for the accountant's load 1.1 → 2.6 s (eight reads share its CPU). The final run, with the old code on a slower database, read the pay pages at 2.7 and 3.8 s, so the rise may be noise, but there is no gain to keep, and it costs 3 to 12 requests a load. Section G has the numbers. The follow-up is to read less (the hours summed in the database), not to read in parallel.

`packages/domain/hours-window.ts`
- `slicesOf(span, most, least = 7 days)`: `n = clamp(floor(length / least), 1, most)`, slices of `floor(length / n)` whole milliseconds, half-open, the last ending at `span.to`.
- `hoursWindow(reads, { slices = 1 } = {})`: push each missing gap (`:95-103`) as its slices, each its own `reads.between`, all started before anything waits.
- `entriesOfSpan` keeps each id once, as first read, like `allAfter` does.
- Order is unchanged: slices partition `clock_in`, so ties never straddle two slices; parts are sorted by `from`.
- At a slice boundary the database (microseconds) and `startsIn` (`Date.parse`, which drops below the millisecond) put a row on the same side, because boundaries are whole milliseconds.

`app/(app)/clock/pay/pay-hours.ts:18-23`
- `hoursWindow({...}, { slices: userId === null ? PAY_WINDOW_SLICES : 1 })` with `PAY_WINDOW_SLICES = 8`.
- Never slice one person's window or the open read.

Effect:
- 300 people: [1 Aug, 1 Dec) becomes 8 slices of about 2,700 entries, 3 keyset pages each.
  - Waves 23 → about 5-6; requests 44 → 46-47; rows unchanged; server 2.1 s → about 0.8-1.1 s; hosted estimate 3.0 s → about 1.0-1.3 s.
- 30 people: 8 slices of 1 page instead of 2-3 serial pages.
  - Requests 24 → about 30; waves 6 → 3-4.
- `pay.this`, `pay.last` and `pay.owner` gain the same.
- The trade (more parallel requests for fewer round trips) is deliberate. If the run shows pool pressure, lower to 6.

### Commit 8: docs

- `docs/measure.md`: F6's before and after.
- `docs/agent/plans/scale-300-plan.md` F6: mark it done, with the numbers and the corrections from section A.
- `docs/agent/LOG.md`.
- `packages/db/README.md`: the new function. #333 edits this file too, so this is a docs merge.
- The PR description carries the before and after rows.

Not in this PR (each is a follow-up, with what it saves):
- commit 5 above, documents on Today without marks: −0/1 request and one level for recipients, one level for the accountant;
- the member in one round: −1 wave everywhere;
- `week_shifts` by start date, with availability as an embed: −1 wave for everyone;
- `chat_acks` embedded in `chat_messages`: −1 level;
- this week's availability left out of the running build: −1 request, about 270 rows and about 1,600 ranges for builders;
- Today's team without `team_phones` and invites: −1;
- the lists probe: −1;
- one `business_roles` read: −1;
- set-based RLS for `week_shifts`, if it stays the slowest request.

---

## D. Tests

**Counting calls in a unit test.** In vitest, React's `cache` calls straight through (the non-server build; see the note at `export-data.test.ts:5-6`). A dedup test without a stand-in would see 2 calls and prove nothing. Use a memoizing stand-in:

```ts
const scope = vi.hoisted(() => {
  let memo = new Map<unknown, Map<string, unknown>>();
  return {
    reset: () => { memo = new Map(); },
    cache: <A extends unknown[], R>(fn: (...a: A) => R) => (...a: A): R => {
      const byFn = memo.get(fn) ?? new Map<string, unknown>();
      memo.set(fn, byFn);
      const key = JSON.stringify(a); // keeps the number of arguments, as React does
      if (!byFn.has(key)) byFn.set(key, fn(...a));
      return byFn.get(key) as R;
    },
  };
});
vi.mock("react", async (o) => ({ ...(await o<typeof import("react")>()), cache: scope.cache }));
```

- Call `scope.reset()` in `beforeEach`. Mock the `@db/*` functions with `vi.fn` (as `pay-hours.test.ts:10-17` does), and mock `../member` and `../modules`.
- Assert `toHaveBeenCalledTimes`.
- To pin a wave, use deferred promises: hold `getWeekAvailability` unresolved and assert that `getWeekSchedule` has already been called.
- Next's GET memo cannot be unit-tested; the measured byKind pins it.

**Unit tests**
- `app/(app)/schedule/week-reads.test.ts`:
  - with `currentPublishedSchedule`, `currentScheduleBuild()` and `currentRunningBuild()` together, `getWeekSchedule` is called once per week id and `getTeamAway` once for the two weeks;
  - `week_shifts` starts before the answers resolve;
  - `weekAsNow` still calls it fresh;
  - each week's `away` equals what `teamAwayFor` returned for its own window.
- `@domain/absences`: `awayWithin` against the overlap rule, including the edge days.
- `app/(app)/chat/chat-home.test.ts`: `currentChatRows` twice plus `currentChatHome` give 1 `getChatInbox` and 0 `chatVersion`; `ChatHomeData` is unchanged on fixtures.
- `absences.test.ts`: `currentAwayToday` gives the same rows and names through colleagues; `getClockPeople` is not called.
- `lists`:
  - `sendable` over heads equals `sendable` over full templates for `canSend` true and false and every department;
  - `getMyLists` with departments passed equals its own read;
  - `getListTemplates` is not called on the home.
- `packages/domain/time-clock.test.ts`: over every combination of proofs, `confirmed_at` (null, before, equal to and after `clock_out`), open or closed, own or not, and viewers (owner, manager, a lead holding `clock.edit`, a worker, and a view), `confirmableCount(fold(waitingGroupOf))` equals `entries.filter(entryToConfirm && canConfirm).length`.
- `packages/db/time-clock.test.ts`: `countEntriesToConfirm`'s arguments, its parse, and `null` on PGRST202 and 42883.
- `clock-line.test.ts`: the same `ClockLine` for overdue, confirm, working, break and own-overdue; the count is started together with the open read; the fallback is used when the result is null.
- `hours-window.test.ts`:
  - `slicesOf`: count, contiguity, the last slice ends at `to`, a 5-day gap stays one slice;
  - with `{ slices: 8 }`, every ask in the existing sets equals `reference()`;
  - `between` is called with exactly the slices;
  - ties at a boundary, ±1 µs;
  - a row served by two slices is kept once.
- `pay-hours.test.ts` and `export-data.test.ts:212-216`: expect slices for the business window and a single span for one person.

**pgTAP: `supabase/tests/database/entries_to_confirm.test.sql`**
- Fixed ids, in the style of `hours_read_once.test.sql`.
- Businesses: A (clock on), B (clock on), C (clock off).
- People:
  - in A: an owner, a manager, a lead (worker with `clock.edit`), a worker and an accountant;
  - one person who is a worker in A and the accountant of B (`memberships_one_staff_idx` allows one staff place a login);
  - the owner of B;
  - views of A as a manager, as a worker and as the owner, plus one expired view and one ended view;
  - someone in no business.
- Entries in A:
  - `none` in, unconfirmed;
  - `self` in (the manager's own);
  - `none` out punched after a confirmation;
  - `confirmed_at = clock_out`;
  - a cancelled entry that would otherwise wait;
  - `clock_in` exactly at `since`, and 1 µs before it;
  - the lead's own and the owner's own.
- Assert:
  - hard-coded groups for each viewer, written by hand from the TypeScript rule;
  - the old filter written out, as each viewer under RLS, folded in SQL, equals the function;
  - B's viewers get no rows for A, and A's none for B;
  - the business with the clock off and the person in no business get none;
  - anon is denied;
  - `prosecdef` false, `provolatile = 's'`, `search_path` set;
  - the index exists, and its `pg_get_expr(indpred)` is the function's predicate.
  - Explain the body, copied from the function, as the manager: it must name `time_entries_waiting_idx`.

**Database job (`pnpm test:db`)**
- `packages/db/entries-to-confirm.db.test.ts`: for every viewer of the seed's demo businesses, and for a business made in the test with more than 1,000 waiting-shaped entries plus a neighbour, `confirmableCount` from the function equals the old rows (the same filter as viewer) folded through `entryToConfirm` and `canConfirm`. Roll it back in one transaction.
- `packages/db/hours-window.db.test.ts`: run `asItIs` with `{ slices: 8 }` against `before()`.
- `measure/scale/scale.db.test.ts`, after the stamp check (`:480-490`): `expect(toConfirmCountFailures(planned), …).toEqual([])`, as F4 and F2 did. #336 edits this file: put it in one hunk at the end of the 30-person test.

**e2e (after `pnpm build`)**
`today.spec.ts`, `clock-team.spec.ts` (Today's count equals `/clock/team`'s list), `absences.spec.ts`, `chat-announce.spec.ts`, `lists.spec.ts`, `documents.spec.ts`, `schedule-build.spec.ts` (`away` still drawn), `view-as.spec.ts`, `payroll.spec.ts`, `roles.spec.ts`, `first-day.spec.ts`, `tab-bar.spec.ts`. All at 390, 820 and 1440, with nothing changed.

---

## E. The labelled run, before and after

Run both on the same day and on the same base. To-confirm rows grow through the month. If #336 (lists seeded into the measuring business) merges in between, rebase and measure the "before" again.

| Load | Requests 300 | Requests 30 | Waves 300, measured (logical) | Rows 300 | Rows 30 |
|---|---|---|---|---|---|
| owner | 55 → **43** | 54 → **43** | 7/10 → 5-7/6-9 (5 → 4) | 4,451 → ~2,350 | 470 → ~250 |
| scheduler | 54 → **42** | 52 → **41** | 7-8 → 5-7 (5 → 4) | 4,458 → ~2,350 | 472 → ~250 |
| lead | 45 → **36** | 44 → **36** | 6-7 → 5-6 (5 → 4) | 3,428 → ~1,350 | 372 → ~160 |
| worker | 41 → **34** | 40 → **33** | 6-8 → 5-8 (4 → 4) | 1,365 → ~1,340 | 163 → ~140 |
| accountant | 44 → **46-47** | 24 → **~30** | 23 → **5-6** (30: 6 → 3-4) | 23,954, unchanged | 2,218, unchanged |

How each staff number comes about (commit 5's −0/1 marks is left out):
- owner: −2 chat, −3 schedule, −1 names, −5 lists, −1 to-confirm (300 only);
- scheduler: the same;
- lead: −2 chat, −1 names, −5 lists, −1 to-confirm (300 only);
- worker: −2 chat, −5 lists.

- **byKind for builders:**
  - `chat_version` 1 → 0;
  - `chat_inbox` 2 → 1;
  - `week_shifts` 3 → 2, at about 241 KB instead of 377;
  - `team_away` 4 → 2;
  - memberships 4 → 3;
  - `time_entries` 3 → 1, plus `rpc:entries_to_confirm_counts` ×1;
  - `list_template_items` and `list_schedules` → 0;
  - `list_templates` 2 → 1;
  - `department_members` 2 → 1.
- **The accountant's chain** should end `table:time_entries ×3`.
- **Statements** are 2 per request: owner 110 → 86, worker 82 → 66-68, accountant 88 → 92-94 (48 → ~60 at 30).
- **Slowest:** the `time_entries` pages and `getClockPeople` leave the top 5. If `rpc:week_shifts` stays on top at about 320-440 ms, the next fix is set-based RLS for shifts.
- **Server time** for the owner, scheduler and lead should fall by about 50-150 ms, with less JSON to parse. This is not a promise.
- **Agreement:** `clockConfirm` should read 620, 600, and about 600 both before and after.
- **New EXPLAIN** `toConfirmCount`, as the lead: a few ms and ≤4 rows, beside the existing `toConfirmFirst` and `toConfirmLast`.
- **The 100-worker burst** goes from 40.6 to about 33.6 requests a load.
- **The worker's 5.1 s on the slowed phone** will not reach 3.0 s from this PR. Expect 0.2 s or less; it needs a separate look at what the browser does.
- **Measured waves** run 2-5 above the logical depth: server CPU (parsing 1,000-row pages) delays requests that could run in parallel. The chain's `gap` values show where. The desktop's 10 is noisy.

---

## F. Risks, and what not to touch

- **Other sessions' files (#330-#337), do not edit:**
  - `packages/domain/{modules,role-access,notifications,after-sign-in,activity,insights}.ts`
  - `modules/registry.ts`, `modules/insights/*`
  - `app/(app)/manage/*`, `app/(app)/insights/*`, `app/(app)/module-icons.tsx`
  - `proxy.ts`, `messages/*.json`, `app/globals.css`, `app/design/*`, `packages/ui/*`, `CLAUDE.md`
  - `measure/scale/*` (except the one `expect` above), `measure/screens.ts`, `measure/compare.ts`, `measure/README.md`
  - `e2e/db.ts`, `supabase/hosted-demo.sql`, their migrations and tests
  - Departments code (`packages/db/departments.ts`, `@domain/departments`): use it, never change it.
  - Roles and session logic (`session.ts`, `my_permissions`).
- **Overlaps that cannot be avoided:**
  - `measure/words.ts` (#337): append new keys at the end of `summary` and `reads`.
  - `scale.db.test.ts` (#336): one hunk.
  - `database.types.ts` (#330): regenerate after rebasing.
  - `docs/measure.md`, `packages/db/README.md`, `docs/agent/LOG.md`, `docs/ROADMAP.md`: docs merges.
- **Migration order:** `db push` runs without `--include-all` (`migrate-dev.yml:81-85`). The analytics chain's migrations (`20261208000100` to `000800`) sort after this one, so it is this one that would be refused if any of theirs reached hosted dev first. Either this PR merges and migrates first, or its migration is renamed to sort after theirs before it merges. Until Migrate runs, the app falls back to the old read (`isMissingFunction`).
- **RLS:** nothing new uses the secret key. The function is security invoker with policies unchanged. Its permission test (`editsClock`) stays in the app, so workers and the accountant send nothing.
- **Viewing as someone:** in a view session `auth.uid()` is the staff member's own id, as `canConfirm`'s `viewer.userId` is today, so no entry counts as their own. Chat stays null and the frame's count 0 (keep `layout.tsx:112`'s gates). Documents stay null.
- **Demo:** `renewDemoWeek` (`page.tsx:54`) writes before the schedule reads. Never move a `schedule_weeks` or `week_shifts` read into the layout: a memoized answer could come from before the renewal.
- **Modules off:** each reader still returns null and reads nothing. `order_taking` (hosted demo) keeps `currentModes` and `currentModeRows`.
- **Next's free dedupe:** do not add `.abortSignal()`, `count`, `Prefer`, or a different client to the shared GETs (`activeMembers`, `memberNames`, `getWeek`, `getDepartments`, `openAndClosed`, `getPayPeople`, `getWages`, `getPayrollDetails`). If you do, about 10 memoized reads quietly become real requests. Commit 0's byKind will catch it.
- **Shared readers:**
  - The chat screens keep version before inbox.
  - `weekAsNow` stays uncached; never mutate a cached array.
  - `/schedule`, `/schedule/shifts` and the builder still get `away` (from the shared read).
  - `currentScheduleBuild(thisWeek)` keeps its answers.
  - The office documents screen keeps its marks.
- **Calendar effects:**
  - On the week's first day, `currentPublishedSchedule` also reads last week (`week.ts:627-638`): +1 `getWeek` and +1 `week_shifts`. The predictions are for a Tuesday.
  - The to-confirm rows before the fix depend on the day of the month.
- **Slicing (reverted, see commit 7):** about 8 slices plus about 12 other reads were in flight for an accountant's load. That adds 6 requests at 30 and up to 7 on small businesses' pay screens. Never go back to `.range()` OFFSET for the window. `silentCuts` keys each slice's pages by their own `gte`/`lt`, so a slice raises no false cut.
- **Overdue state:** when overdue > 0, the count is now sent (+1 request) where nothing was sent before.
- **Nothing on screen may change**, at any role or width: every card, count, link, the order of the clock line, the tab counts, the bell, `away` and its names, lists and the send shortcut, chat announcements, documents, and first steps.

---

## G. Results (8 December 2026)

Before: run 48012856378 on d1d15570. With the slices: 48020613057 on 4e91f785. After: 48024504813 on a6bddc16. The full write-up, in Hebrew, is `docs/measure.md`, "F6".

| Load at 300 (tablet / desktop) | Requests | Waves | Rows | Statements |
|---|---|---|---|---|
| owner | 55 → **43** | 8 / 7 → 5 / 5 | 4,459 → 2,382 | 110 → 86 |
| scheduler | 54 → **42** | 7 / 7 → 5 / 5 | 4,466 → 2,385 | 108 → 84 |
| lead | 45 → **36** | 6 / 5 → 5 / 5 | 3,436 → 1,392 | 90 → 72 |
| worker | 41 → **34** | 6 / 6 → 5 / 6 | 1,365 → 1,351 | 82 → 68 |
| accountant | 44 → 44 | 24 / 25 → 23 / 23 | 23,954 | 88 → 88 |

- At 30: owner 54 → 43, scheduler 52 → 41, lead 44 → 36, worker 40 → 33, accountant 24 → 24. Every staff number is section E's.
- Waves for builders 7-8 → 5, as section E's 5-7 said; the logical depth 5 → 4 shows as one wave less, not two.
- `clockConfirm` agrees before and after: 620, 600, 595 at 300; 62, 60, 57 at 30. `toConfirmCount`: 3 rows, 6 ms, 9 helper calls exactly.
- The 100-person burst: 40.6 → 33.5 requests a load, as predicted (33.6).
- Server time is not a promise, as section E said. The final run's database was slower (untouched screens ×1.15 server, ×1.47 database), so the owner read 367/308 → 379/336 ms. The slices run (same staff code, a machine as fast as the before) read 367/308 → 320/258 ms, database 603/776 → 516/503 ms a load.
- The slowed phone stayed at about 5 s, as predicted.
- Commit 7 missed: see its note. The accountant's Today is unchanged, and its next fix is the hours summed in the database.
