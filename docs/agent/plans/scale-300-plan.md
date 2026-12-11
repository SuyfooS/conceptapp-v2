# A test business of 300 people, and measuring it: the plan

The base is `chat/scale-300` = `origin/main` 703b4ea3, in C:/Users/Suyfoo/Desktop/Projects/wt-scale-300. This plan was made read-only: nothing was edited, built or run there. Paths are relative to that checkout.

The task is the "a test business of 300 people, and measurement" item: Orel's decision of 22.11.2026 on issue #1, readiness review section 4 item 11, then item 9 (ROADMAP 82).

No customer is named anywhere in this plan. Nothing from it that reaches the public repo may name one either: say "a business of a few hundred people". That covers PR titles, commits, docs/agent/LOG.md, issues, and the readiness review's own title.

The plan starts from the risk-first design, which both judges scored higher. Its risk list, its SQL invariants in CI, its never-send identities and its counting proxy are kept. From the local-seed-first design it takes:
- the TypeScript generator shared by Playwright and vitest;
- backdated memberships;
- deterministic choices;
- settings checked against the manifests;
- slow 4G on the phone;
- the label trigger;
- the outbound allow-list;
- the writes through the screens.

Every problem the judges raised is fixed. Section 0.1 lists each fix and where it lands. A completeness pass then checked the plan against the code again; section 0.2 lists what it changed.

**Already fixed, so verified here rather than planned.** The earlier scale PR (#230, "Bigger teams") took a document to 1 to 1,000 people (20261127000100_bigger_teams.sql:100-105), paged every growing read past 1,000 rows (packages/db/pages.ts, guarded by tooling/bounded-reads.test.ts and packages/db/paged-reads.test.ts) and warns when the file space fills. Inviting from a list (#271-#273) takes 300 people at a time (20261128000300_people_import.sql:184-186). The measuring run checks these at 300 (no silent cut, a document to 299, an import of 300). It does not rebuild them.

---

## 0. In short

**What gets built: a test business.**
- It is local only, and it is not a demo. It is "עסק בדיקה" (slug `scale-test`) on the `general` template, with 10 departments "מחלקה 01" to "מחלקה 10".
- It holds 300 people on staff, 60 who left, an accountant and a platform admin.
- A neighbour comes with it: "עסק שכן" (slug `scale-neighbour`), 7 people with 13 months of their own. It shows whether one big business slows the small ones that share its tables (2.4).
- It has 13 months of shifts and hours, about 86,000 entries, and a log with a row for every punch (about 25,000 rows a month).
- It has a team group of 300 with history, documents, notifications and waiting invites.
- The same TypeScript generator (`measure/scale/seed.ts` plus set-based SQL parts) makes it in two places:
  - **CI's database job:** at 30 people with 2 months of history, and at 300 with people and next week only, each in its own transaction that is rolled back. It checks correctness and the never-send rules. It is a few seconds of work, nothing more.
  - **The on-demand measuring run** (`.github/workflows/measure.yml`): the full local stack, a production build, a counting proxy in front of Supabase (`measure/supabase-counter.ts`, "the counter"), and Playwright from `measure/`.

**The measuring run.**
- It measures the screens the task names, at 390, 820 and 1440 px, as the people who use them:
  - the schedule builder;
  - "שעות לשכר" (/clock/pay) for a full month, with last month closed;
  - a chat group of 300;
  - the team table;
  - Today;
  - the documents send screen;
  - the console's business page.
- It adds the other screens that grow with the team: /clock and the station, /clock/team and one person's hours, /schedule, /schedule/availability/team, /notifications, /manage/departments, /manage/roles and /manage/access, /manage/activity (the log), a document sent to everyone (/chat/documents/&lt;id&gt;, every recipient), the team group's info and an announcement's readers, /lists/send, and the console's home (/admin).
- It times the heavy writes. Among them are publishing to 300 (299 notification lines), a message in the group of 300, a document to everyone, a list to 285 workers, an import of 300 through /team/import, closing a month, the pay export, the ZIP of 300 payslips of a real size, and 100 punches in a row at one station.
- It also loads screens many at once (PR 3b): 50 workers opening the week after a publish, 50 people in the chat, 100 opening Today at a shift change. Every other number is one person at a time.
- It also reports two tables:
  - the people's own work at 300, in taps and minutes;
  - the cost per business: database and Storage MB a month.

**Nothing can be sent.** The layers, strongest first:
1. Nobody in the test business has a phone in `auth.users`, and `enable_signup` is off. So the auth server has nobody to text.
2. Sign-in is by email at `.invalid`, through `generateLink` (recovery) and `verifyOtp`. That is the door's own technique, run by the harness, and it sends nothing.
3. Display numbers come from the North American range reserved for fiction (NXX-555-0100 to 0199).
4. There are no push subscriptions, and the build has no VAPID keys.
5. Guards refuse any database that is not the local one, which has `dev.send_sms`, an empty Vault and every cron job off.
6. The browser and the server may reach loopback only. Any other origin fails the run.
7. The run asserts that `dev.sms_codes` is unchanged from start to end.

**CI.**
- The six e2e shards are untouched, and so are `seed.sql`, `hosted-demo.sql`, `e2e/`, `playwright.config.ts` and the gate.
- The check job gains unit tests that take milliseconds.
- The database job gains one test file, with a target of 15 s or less, a warning past 30 s and a failure only past 60 s (a failure there stops all six shards).
- The measuring run starts only from the label `measure` on a PR, or from the Run workflow button.

**The PRs.** There are five measuring PRs, each small enough to read in one sitting:
1. 1a, the generator and its CI test, with no browser; 1b, the harness, the workflow and one measured screen (/clock/pay);
2. the other screens, with thresholds and a baseline;
3. 3a, the writes; 3b, the clock, the database and the loads at once.

A sixth, PR 4 (sizes 100 and 600, years of history, loopback push), comes only where the first numbers point. Then come fix PRs in the order the numbers rank them. Raising the schedule caps comes last, and only under the rule in section 2.6.

### 0.1 What the judges found, and where each fix is

| Problem (judge) | Fix in this plan | Where |
|---|---|---|
| CI shape could not be built: 30 people cannot fill 200 shifts or a 50-person shift (engineering) | `shape(N)` scales the shifts with N. The cap checks (200 pass, 201 refused, 50 a shift) run only at 300 | 1.3, 6 |
| Missed punch as an open past entry blocks every later entry (`time_entries_no_overlap`); jitter overlaps (engineering) | A missed punch is an entry closed later by a manager's correction. Open entries exist only for those on the clock now. There are at least 8 h between a person's shifts, and the jitter is clamped | 1.5 |
| Phone blocks called unused are used (both) | Members get no Israeli number at all, only fictional +1 555-01xx numbers. The import uses 050-000-6100 to 6399, checked free (60xx and 71xx are used) | 1.2, 9 |
| Closed months need the engine's snapshot; otherwise last month's window is never read (both) | M-2 and M-1 are closed through the app's own close action as the owner, in setup. The test then asserts `readSnapshot` parses | 1.5, 2.3 |
| Memberships never backdated (risk-first) | `created_at` is spread over 3 years, so `staff_since` and the 'joined' period follow it (triggers). `department_members.added_at` is set back. The periods of people who left are written with past `ended_on` | 1.5 |
| Work budgets need `track_functions` / `ALTER SYSTEM` (risk-first) | No superuser setting anywhere. Budgets come from EXPLAIN (any role). `pg_stat_xact_user_functions` is used only if the role may set it, which PR 3b checks | 2.4 |
| `send_document` in CI needs a stored file (risk-first) | The test writes the `private.file_uploads` and `storage.objects` rows as supabase/tests/database/documents.test.sql does | 6 |
| Counts off by one: `private.notify` leaves out the actor; "Not to oneself" (both) | Expected: 299 lines on publish, 299 recipients, 299 chat lines. The accountant gets no schedule line (staff only for scheduling) | 2.3, 6 |
| Incomplete trigger list for the filler log; filler in the activity feed (engineering) | Filler uses routine actions that no trigger reads (`clock.break_start`, `clock.break_end`, `payroll.view`). The seed asserts the filler wrote no line and no reminder | 1.5 |
| `member_names` never seeded (both) | 100 of 300 have a business name that differs. A claim keeps a row only when the names differ | 1.4 |
| PR 3's run can't happen before merge with dispatch only (risk-first) | `pull_request: types [labeled]` plus `workflow_dispatch` | 4 |
| Label re-runs on every push, and 12 jobs compete with e2e (engineering) | `labeled` only, not `synchronize`. One job per size, with the projects in sequence. 2 jobs by default | 4 |
| Seed choices not deterministic (risk-first) | Every choice is md5(SEED_VERSION, kind, person, day) | 1.5 |
| `.mjs` outside "types everywhere" (engineering) | All TypeScript. The counter runs with Node 22's type stripping | 1.5, 4 |
| `session_replication_role` also stops FK triggers (engineering) | Not used. Nothing in the history needs it | 1.5 |
| Scope too big (business) | Sizes 30 and 300 by default. The ladder, years and push variants come only on demand (PR 4) | 5 |
| Time clock not measured (both) | /clock on the slowed phone, 100 punches in a row at one station, and 100 `clock_in` at once | 2.2, 2.3 |
| No slow network on the phone (risk-first) | Phone samples also run with 4× CPU and slow 4G (150 ms, 1.6 Mbps) | 2.1 |
| The import never measured through the screen (risk-first) | A paste of 300 on /team/import as the owner, numbers 050-000-6100 to 6399, local only, never claimed, removed with the business | 2.3 |
| No people's work numbers, no cost per business (both) | The taps-and-minutes table, and the MB-a-month table | 2.5 |
| Shabbat closing always off (both) | 30 people use the template default (closed). 300 run round the clock. PR 4 can flip either | 1.3 |
| The messages constant left out of the fixes (risk-first) | Fix F8 | 5 |
| Phone = an emulated Pixel 7; hosted = arithmetic (business) | Said plainly in every report. Counter passes at 15 and 40 ms per request stand in for hosted round trips (0.2) | 2.1, 3 |
| Technical questions pushed onto Orel (both) | Technical defaults are taken and listed with alternatives. Only three business questions are asked | 7 |
| A hosted push-stop migration for a test (business) | Out of this plan. It is only question ב | 7 |
| CI ratchet trips on any migration (business) | CI asserts correctness only. The counts are printed. A budget is asserted only once a fix PR has made it good | 4 |
| Tables only; Orel judges by screens (business) | One Hebrew line per screen (תקין, איטי or שבור) beside its screenshot, with the table behind a link | 3 |

### 0.2 What the completeness pass changed

Each row was checked against the code at 703b4ea3.

| Found | Change | Where |
|---|---|---|
| Wrong: "`clock.in` and `clock.out` rows would notify". `private.notify_from_log` writes a `clock.confirm` line only while the entry still waits. With nothing left to confirm it only resolves (20261117000200_cancelled_shifts.sql:866-886) | The history log gets both rows for every entry. The log is then about 25,000 rows a month, in line with the review's 200,000-300,000 a year. Before, the log was too small for /manage/activity, `getCorrections` and the cost table to show anything | 1.4, 1.5 |
| The log rows' order: the activity feed reads by `id` (packages/db/activity.ts:40-45) | All history log rows go in one insert ordered by `created_at`, after the entries | 1.5 |
| "About 120 clock approvals" a manager disagreed with "600 waiting". Each waiting entry is a line for every `clock.edit` holder | The waiting entries' `clock.in` rows write their lines through the trigger, as the app does | 1.4 |
| Wrong: "600 self-punched". `self` is a manager's own hours and only an owner confirms them (20261108000300_sealed.sql:20-22; cancelled_shifts.sql:889-900), so a shift lead could not confirm one | 600 are `none` (punched without a code, and `requirePunchCode` is off by default, modules/time_clock/manifest.ts:62). 20 are `self`, the managers' own | 1.4 |
| The mix of proofs was not set. /clock/team and every Today of a `clock.edit` holder read every `none`/`self` entry since the start of last month, confirmed ones too (packages/db/time-clock.ts:577-591; app/(app)/clock/clock.ts:315-324) | A stated mix: 80% scanned at a station, 18% `none` confirmed later, 2% `manager` or `self` | 1.4 |
| Wrong order: `member_names` was written before the memberships, but its key is the membership's (20261117000700_member_names.sql:33-47). An owner keeps no business name (20261127000500_invite_names.sql:442) | Written in step 5, and never for the owner | 1.2, 1.5 |
| Storage refuses an SQL delete of `storage.objects` unless `storage.allow_delete_query` is set (supabase/tests/database/documents.test.sql:1306) | clean.ts removes uploaded files through the API and the rows without a file by SQL, with that setting | 1.7 |
| Wrong: "Sample 0 is cold (cacheComponents)". The app has no `"use cache"` for data (grep). The first load is cold for the process: the route's module, the JIT, PostgREST's and Postgres's caches. It is cold only on the first width, since phone runs first | "Cold" is a route's first request since `next start`. It is reported once per route, and the database side by EXPLAIN's buffers read | 2.1 |
| Under slow 4G, `responseEnd` includes the transfer | Server time comes from the unthrottled samples only | 2.1 |
| Sessions: the JWT lasts 3,600 s and the refresh token rotates with a 10 s reuse window (supabase/config.toml:164,170-173). Fresh contexts from one saved state reuse a rotated token after the first refresh, so the session is revoked mid-run | Sign-in per project. A refresh inside a measured load is a hard failure. One load is made due for refresh on purpose, to count refreshes at a shift change against the hosted per-address limit (docs/production.md:130) | 1.6, 2.1 |
| Local signs JWTs with the shared secret (no `signing_keys_path`, config.toml:168), so `getClaims` (packages/db/supabase/proxy.ts:48) asks `/auth/v1` on every request. A hosted project with asymmetric keys does not | Auth calls are reported apart. The hosted estimate says which mode it assumed | 2.1 |
| 15 ms a request had no reason. Both ends are in Frankfurt (supabase/README.md:7; vercel.json `fra1`), but the gateway's cost is unknown | Passes at 15 and 40 ms, judged at 40. Also reported as waves × round trip | 2.1, 2.6 |
| Link prefetches after a load make server renders inside the load's window | Prefetch requests are held during the window and measured once apart | 2.1 |
| Screens that write when opened: a chat marks itself read, the pay screens log `payroll.view`, a document logs its opening | Read marks are put back by SQL between samples. Openings are counted as part of the load | 2.1 |
| The state drifted between widths: punches, the import and "confirm one" ran before later widths' screens | Every write runs in a last project, after every screen sample. An interaction that writes uses its own row per sample | 2.2, 2.3 |
| The run's date moved the numbers. "This month" has 1-31 days, the window to confirm starts last month, and Today depends on the hour | The run records its anchor. Comparisons use the full month (M-1). The run refuses to start within 2 h of a week or month start. The 15 on the clock come from a shift with 2 h or more left | 1.3, 2.1, 3 |
| Forgotten heavy screens: a document to everyone (ROADMAP 85), the group's info (300 members), an announcement's readers (`announcement_readers`), /manage/activity, /manage/roles, /manage/access, /lists/send and a list to 285, the console's home (`admin_storage` over every business), /clock/team/&lt;person&gt;. Lists are in the pilot's scope (CLAUDE.md principle 1) and were missing | Added | 2.2, 2.3 |
| No load at once. A shift change and a publish are bursts | HTTP-only bursts in PR 3b | 2.3 |
| One big business can slow small ones: `audit_log` has only (business_id, created_at) (tenancy.sql:104), and the feed orders by `id` | A 7-person neighbour, with EXPLAIN as its owner | 1.3, 2.4 |
| The ZIP at 4,459 B a file under-measures time, bytes and memory. The route opens each document (`open_document`, then its row, then its file: three serial requests a file, app/document-files/download/route.ts) | The 300 uploads are padded to 150 KB. The ZIP also runs with the latency pass, and the server's memory is recorded | 2.3 |
| 900 documents never cross 1,000 rows, so the documents read's paging went unproven. Wages were the review's named risk, and they are paged now (packages/db/wages.ts:34-48) | 4 months of payslips (1,200). Wage history of 4 rows a person (about 1,400) | 1.4 |
| Proofs that prove nothing: `dev.sms_codes` unchanged in a job with no auth server; "every key holds, since the inserts went through"; zod's 51 in a database test | Replaced (section 6) | 6 |
| Shape hash "deterministic for one SEED_VERSION", but the dates are relative | The same SEED_VERSION and the same anchor date | 6 |
| A timing failure in the database job blocks all six shards (ci.yml:200-203) | A warning past 30 s, a failure only past 60 s | 4, 6 |
| CI seeded 2 months of history at 300, but the caps and writes need people and next week only. One transaction for both sizes held locks while other db test files run beside it | 300 without history, and each size in its own transaction | 4, 6 |
| PR 1 was the generator, the harness, the workflow and a screen at once, and PR 3 three subjects. That breaks "small phases, each with a demo" | 1a/1b and 3a/3b | 5 |
| Never-send gaps: the cron jobs were not checked off; push in PR 4 checked only the prefix's subscriptions; the proxy's log could carry `apikey` and `Authorization` into a public artifact; Chromium's own traffic would fail the allow-list; ci.yml's env step brings VAPID keys and `PUSH_TEST_ORIGIN` | Guarded (1.5, 2.3, 4, 8) | 1.5, 2.3, 4, 8 |
| Wrong: "a local-only branch" for the over-caps run. Orel has no Docker, so it has to be pushed. It is still safe: Migrate is dispatch-only and applies only from main (migrate-dev.yml:1-3) | A draft PR, never merged | 2.6 |
| The station queue needs a station, and none was made | Setup pairs one through the app | 1.5 |
| `record_absence` is at absences.sql:290. :723 is its grant | Fixed | 1.4, 9 |
| Publish also writes `schedule.unfilled` lines for managers (`notify_team_from_log` on `schedule.publish`, 20261114000100_team_changes.sql:799-848,935-938) | Counted apart | 2.3, 6 |

---

## 1. The test business

### 1.1 What kind

- **A plain business of any kind.** It is on the `general` template (20261107000800_templates_for_every_business.sql:4-6,25-32), as e2e/db.ts:4745 uses it. It has scheduling and the clock, and no departments or shifts of its own.
  - Notifications and chat are on, as for every template (20261109000450_notifications.sql:37-45; 20261111000300_chat_on.sql:47-56).
  - The words are generic ("מחלקה 01", "בוקר"): nothing assumes a restaurant or a factory.
- **Not a demo.**
  - It has no `private.demo_businesses` row. The guard asserts this before and after.
  - The slug `scale-test` is not in `DEMO_BUSINESSES` (packages/domain/passive-sign-in.ts:64-77,117-119).
  - So the door never resets it (`reset_demo_businesses` loops over demo rows only, 20261107000800:341-363), and the 100-an-hour demo caps don't apply.
  - The import works: a demo business refuses it, 20261128000300_people_import.sql:174-176.
  - The push path is the real one (`push_business_ok`, 20261110000900_several_businesses.sql:204-219). That is why nobody in it has a push subscription.
- **Local only.**
  - It is never in `supabase/seed.sql`, which runs in every CI database and e2e job and whose global counts tests assert. It is never in `hosted-demo.sql`, a migration or migrate-*.yml.
  - A hosted test business is not in this plan; it is question ב in section 7.

### 1.2 Ids, names and numbers

**Ids**
- Business: `5ca1e300-0000-4000-b000-000000000300`. The neighbour: `5ca1e300-0000-4000-b000-000000000007`.
- People: `5ca1e300-0000-4000-a000-<12 digits>`.
  - Staff are n = 1..N, people who left are 10001..10000+L, the accountant is 900001 and the platform admin is 900002. The neighbour's 7 are 800001..800007.
  - The prefix is unused anywhere today (grep). It is distinct from documents_everyone.test.sql's `5ca1e000`.

**Names**
- They are obviously fake and of a real name's length: `<first name> בדיקה <NNN>`, from a fixed list of 30 first names, with matching address forms ("נועה בדיקה 017", "יוסי בדיקה 018").
- Every 25th person has a long double-barrelled name ("אביגיל-שושנה בדיקה-ארוכה 025") to test wrapping.
- For 100 people the business uses a different name (a `member_names` row: "נועה ב׳ 017"). This matches what a claim keeps: a row only when the names differ (20261127000500_invite_names.sql:255-264). Never the owner, who keeps no business name (`memberships_owner_keeps_no_name`, invite_names.sql:442), and only once the membership exists, since the row's key is the membership's (20261117000700_member_names.sql:33-47).

**Logins**
- `auth.users` rows have `phone` NULL and no password.
- Email is `p<6 digits>@scale.conceptapp.invalid`, confirmed. `.invalid` can never deliver.
- Provider is email, with the token columns '' as in supabase/hosted-demo.sql:40-52 and seed.sql:63-69.

**Display numbers**
- `profiles.phone` holds `+1 2NN 555 01xx`, area codes 201-212. The line numbers 0100-0199 are the North American range reserved for fiction in every area code, so they can never be a real number.
  - 201-210 are for members, past members and the accountant (1,000 numbers). 211-212 are for the seeded invites (200 numbers).
- `profiles.phone` takes any E.164 (20261013000100_tenancy.sql:45). It is written directly: the only trigger on profiles updates is `profiles_touch` (tenancy.sql:123).
- Phones flow from `auth.users` to profiles only (20261127000600_profile_phone.sql:61), so a profile number can never be texted.
- The screens show these numbers raw ("+12015550117"): `displayIsraeliMobile` returns a non-Israeli number unchanged (packages/domain/phone.ts:46-50). Every screenshot carries the note "מספרים בדיוניים" in the report beside it, never drawn on the page, which would change what is measured.

**Import numbers**
- They are the only Israeli numbers in the plan: `+97250000 6100` to `6399`. 61xx-70xx have no literal use in the repo, and no generated prefix lands there.
  - 60xx is used by supabase/tests/database/lists_owners_late.test.sql:18-26. 71xx and 73xx-79xx are used, and 050-000-77xx is generated by people_import.test.sql:101.
  - `team_import_people` takes only `^\+9725[0-9]{8}$` (people_import.sql:213-216), so these must be Israeli.
- Guarantee: they exist only in a local database. They are invites that are never claimed, and `/join` is never opened. They are removed with the business.
- Because `enable_signup = false` (supabase/config.toml:177) and the local SMS hook writes to `dev.sms_codes` (config.toml:293-295), even a mistaken code request could not leave the machine.

### 1.3 The shape per size

`measure/scale/shape.ts` is pure and typed. Every count comes from it.

| | 30 (the pilot of one department) | 100 | 300 (default) | 600 (headroom, PR 4) |
|---|---|---|---|---|
| Staff | owner, 1 manager, 2 shift leads, 26 workers | owner, 2, 4, 93 | owner, 4 managers, 10 shift leads, 285 workers | owner, 8, 20, 571 |
| Left in the last 2 years | 6 | 20 | 60 | 120 |
| Departments | 1 | 4 | 10: one of 100, nine of about 22; 30 people in two | 10 |
| Shift patterns | 3 | 12 | 30 (the cap), one of them a 12-hour day | 30 |
| Shifts a week | 17 (Shabbat closed: morning Sun-Fri, evening Sun-Thu, night Sat-Thu) | 68 | 200 (the cap): 20 patterns × 7 days + 10 × 6 | 200 |
| Biggest shift | 6 | 20 | 50 (the cap): the 100-person department's morning | 50 |
| Placed a week | about 125 | about 450 | about 1,500, 90% of needed | about 1,500 (caps bound it) |
| Shabbat closing | on (template default, modules/scheduling/manifest.ts:57) | on | off, round the clock | off |

- Each worker gets at most 5 shifts a week, with at least 8 hours between any two of a person's shifts.
- `shape(N)` refuses any shape the app's caps refuse: 200 shifts a week, 30 patterns, 1-50 needed, 30 departments.
- **Depth.** `months` defaults to 13. In CI, 30 has 2 months and 300 has `people` depth: people, departments, invites and next week's draft, with no history. `chat` is `full` by default, `ci` in CI. `history` is `months`, or `years` for PR 4.
- **The anchor.** `shape(N, depth, anchor)` takes the run's moment in Asia/Jerusalem and nothing else that moves. "On the clock now" comes from a running shift with at least 2 hours left, the 12-hour day if no other has. So the 15 stay on the clock for the whole run and never turn "overdue" between the phone and the desktop samples. The seed refuses to start within 2 hours of a week's or a month's start, when "this week" or "this month" would change mid-run.
- **The neighbour** (every size): an owner, a manager and 5 workers on `general`, with 13 months of its own hours, log and notifications at the same rates. It is never measured through screens, only by EXPLAIN as its owner (2.4).

### 1.4 What it holds at 300

Figures in brackets are CI depth.

| What | At 300 | How |
|---|---|---|
| Staff | 300. `created_at` spread over 3 years; 10% joined in the last 90 days | `auth.users` insert. The trigger makes profiles (tenancy.sql:132-153). Names and display numbers are set after. Memberships go in one insert with `created_at` set: `memberships_staff_since` sets `staff_since := created_at` (20261111000200_chat.sql:347-348), and `memberships_track_employment` opens the 'joined' period on that day (20261110000600_payroll_details.sql:251-255) |
| Left | 60. Inactive memberships, a 'joined' period with a past `ended_on`, and past hours | Membership inserted inactive (no period opens). `employment_periods` rows are written directly, since an update would end them today (payroll_details.sql:257-262) |
| Not staff | 1 accountant (pay holder) and 1 platform admin (`platform_staff`, as seed.sql:92-95) | |
| Business names | 100 `member_names` rows, never the owner's | direct insert, after the memberships (1.5 step 5) |
| Shift leads | named role "אחראי/ת משמרת" holding `clock.edit` (the review's "every shift lead edits all clocks") | the same function the roles screen calls. PR 1a picks it, with supabase/tests/database/roles_named.test.sql as the precedent |
| Departments | 10, with `department_members.added_at` set back to the joining day | direct insert, so `departments_open_chat` opens each group (chat.sql:603-619) |
| Positions | 3: "אחראי/ת", "צוות", "בהכשרה" | scheduling settings |
| Settings | Asia/Jerusalem, the week starts on Sunday, night shifts across midnight, Shabbat closing per 1.3. `requirePunchCode` stays at its default, off (modules/time_clock/manifest.ts:62), so punches without a code exist and wait for confirmation | JSON validated in seed.ts against `@modules/<key>/manifest`'s zod. A setting the app would refuse fails the seed |
| Station | one, at the main gate | paired in setup through the app as the owner (1.5, after the commit), so the station queue has a station |
| History weeks | 13 months back [2], published: about 11,200 shifts and 84,000 assignments [about 1,700 / 13,000] | direct inserts into `schedule_weeks`, `schedule_shifts` and `shift_assignments`, as supabase/tests/database/lists_schedule.test.sql:72-93 does. No fan-out for history |
| Last week and this week | published | `public.open_schedule_week`, then `public.publish_week_schedule(actor, week, jsonb)` as e2e/db.ts:1567-1603. A first publish of a past week is allowed (20261115000600_running_week_edge.sql:356-374,476). This week's publish is "running", so it notifies only people with shifts ahead (20261117000200_cancelled_shifts.sql:628-632) |
| Next week | open, draft 60% filled, with the 50-person shift | `public.save_week_schedule` as the scheduling manager. This proves the shape passes the database's own caps |
| Availability | this week and next: 270 of 300 answered, 5-7 ranges each | direct |
| Swaps | 20 live on this and next week, 150 ended, and 200 still "open" on past shifts | direct. Nothing ever closes those 200: `cancelled_because` allows only withdrawn, schedule or team (20261115000200_swap_history.sql:71-73), and `shift_swaps_live_shift` needs only a shift id (:149-151) |
| Hours | one entry per placed past shift (95% kept): about 6,600 a month, about 86,000 in all [13,000]. 80% have a break. 1% are corrected. 0.5% are cancelled. 3% are a "missed punch". **Proofs:** 80% scanned at the station (`scan`), 18% punched without a code (`none`) and confirmed by a shift lead within 2 days, 2% `manager` (adds and corrections) or `self` (a manager's own hours, confirmed by the owner). The `none` and `self` ones stay in `time_entries_to_confirm_idx` after confirmation (sealed.sql:647-650), and every read of hours to confirm reads them since the start of last month (time-clock.ts:577-591; clock.ts:315-324). **Waiting now:** 600 `none` in the last 2 weeks, which every `clock.edit` holder may confirm, and 20 `self` of the managers', which only the owner may (sealed.sql:20-22; cancelled_shifts.sql:889-900). 15 people are on the clock now. 100 named "punchers" have no shift today and no open entry | set-based, column for column after `private.seed_demo_hours` (20261115001100_roles_clock.sql:91-266). That function reads demo definitions only, so it can't be called (see 1.5 for the rules) |
| Absences | 30 this month (vacation, sick, reserve) | `public.record_absence` (20261127000700_absences.sql:290, granted to the secret key at :723). It refuses a closed month (:346) |
| Pay | hourly wages for 270, monthly for 30; wage history over 3 years, 4 rows a person (about 1,400 rows, past PostgREST's 1,000, so `getWages`' paging at packages/db/wages.ts:34-48 is proven, the review's medium item); payroll details for all | direct |
| Closed months | M-2 and M-1 | through the app as the owner, in setup (1.5). Not in CI |
| Chat | Team group of 300: 2,000 messages over 90 days from 60 authors [300], plus 20 announcements with "קראתי" from 60-95% (about 4,000 acks). Each department group has 300 messages [50]. 150 private chats with 10 messages each [30]. Read marks for everyone, 30% behind | direct inserts. History through `send_chat_message` would run `notify_chat` over 299 people 2,000 times |
| Documents | A procedure to everyone (299: the sender is left out, and the accountant is not on the staff, bigger_teams.sql:106-111), 70% confirmed. 4 months of payslips, 1,200 one-person documents [1 month], so the documents read crosses 1,000 rows | Rows with their `private.file_uploads` and `storage.objects` rows, sized 4,459 B (the committed sample public/demo-documents/payslip.pdf). In the measuring run, PR 3a also uploads last month's 300 files to local Storage with the local stack's own secret key, 8 at a time, for the ZIP. Those 300 are the sample padded to 150 KB (the review's payslip size), deterministic and fake, so the ZIP's time, bytes and memory are a real month's |
| Notifications | Per manager: 300 "joined". **The clock's lines** come from the log, not by hand: the 620 waiting entries' `clock.in` rows (1.5 step 10) make one `clock.confirm` line per entry for every `clock.edit` holder (600 × about 15), and the 20 `self` ones for the owner only, as the app does. About 25 other lines per worker. 70% of the lines before this week are read | `private.notify(...)` as e2e/db.ts:1636-1644, so every line is well formed. With no subscriptions, `push_plan` is null and push_state is 'none' (20261125000100_order_taking_notifications.sql:243-263) |
| Invites | 100 waiting and 30 expired, at +1 211/212 555-01xx | direct, as e2e/db.ts:58. `invites.phone` takes any E.164 (tenancy.sql:81). 100 waiting + 300 imported = 400, under the 500 cap (people_import.sql:389-392) |
| Log | what the calls above write, and for the history: `clock.in` and `clock.out` for every entry, `clock.confirm` for every confirmed `none`/`self`, the corrections' `clock.correct`, two break rows a break and `payroll.view`. About 25,000 rows a month, in line with the review's 200,000-300,000 a year (1.5) | one insert ordered by `created_at`, after the entries |
| Lists | the template's own, if `apply_template` makes any; PR 3a sends one list of 20 items to the worker role (285 people) through /lists/send | the screen's own action |

At the end, `analyze` runs on the large tables, so plans see realistic statistics.

### 1.5 How it is made

**Files**

```
measure/
  scale/shape.ts            shape(N, depth): every count, ids, names, numbers; SEED_VERSION
  scale/shape.test.ts       unit, in pnpm check (vitest.config.mts gains "measure/**/*.test.ts")
  scale/guard.ts            refuseUnlessLocal(sql, env); guard.test.ts beside it
  scale/sql/00-guard.sql … 90-counts.sql
                            set-based parts; each reads current_setting('scale.*'), set with
                            set_config(…, true); no DO blocks and no $$ (see the memory note on $$ edits)
  scale/seed.ts             seedScaleBusiness(sql, shape, { files: "rows" | "upload" })
  scale/clean.ts            removeScaleBusiness(sql, { storage })
  scale/scale.db.test.ts    CI database job (section 6)
  seed.config.ts            Playwright config with projects "seed" and "clean" only, no webServer
  playwright.config.ts      projects setup, phone, tablet, desktop, writes; webServers counter + next start
  supabase-counter.ts       node:http on 127.0.0.1:3101 → 127.0.0.1:54321; one JSONL line a request
                            (not named proxy.ts: the repo's root proxy.ts is Next's, and
                            packages/db/supabase/proxy.ts is the session's)
  outbound.ts               --import'ed into next start: records every outbound origin
  session.ts                sign-in by generateLink(recovery) + verifyOtp, storageState per viewer
  test.ts                   fixture: loopback allow-list, /chat-sync hold, prefetch hold, collectors
  collect.ts, screens.ts, budgets.ts, result.ts (zod), reporter.ts, baseline.json
  setup.measure.ts, pay.measure.ts (PR 1b); screens.measure.ts (PR 2);
  writes.measure.ts (PR 3a); clock.measure.ts, db.measure.ts, burst.measure.ts (PR 3b)
  out/                      git-ignored (beside /test-results/ in .gitignore)
```

- supabase-counter.ts and outbound.ts import nothing local: Node's type stripping takes no tsconfig aliases and needs `.ts` in a relative import, which `tsc` refuses without `allowImportingTsExtensions`.
- The counter's JSONL holds method, path, query, status, times, bytes and `Content-Range` only. Never a header (`apikey` and `Authorization` carry the local keys and session tokens) and never a body. The artifact of a public repo can be downloaded by anyone signed in to GitHub.

- No new package is needed: postgres.js, `@supabase/supabase-js`, `@supabase/ssr`, `@playwright/test`, zod and vitest are already in package.json:25-49. node:http, node:zlib and node:crypto cover the rest.
- Playwright and vitest both run TypeScript with the tsconfig aliases, so the generator has one implementation.

**Order of the parts**

Everything runs in one transaction. The measuring run commits it; CI rolls it back.
1. **Guard.** `00-guard.sql` refuses unless:
   - `to_regprocedure('dev.send_sms(jsonb)')` and `to_regclass('dev.sms_codes')` exist (only seed.sql:235-267 makes them);
   - `vault.secrets` has no `app_url` or `cron_secret`;
   - every job seed.sql:280-285 turns off is still inactive in `cron.job` (`notifications`, `notifications-clean`, `payroll`, `lists`, `list-photos`, `chat`, `order-taking`, `audit-guard`). A job left on would remind, clean or send under the run; the chat job alone would delete the seeded `private.file_uploads` rows used more than a day ago and clean removed texts (20261111000500_chat_files.sql:889-905).

   `guard.ts` has already checked the URL (127.0.0.1, localhost or ::1 on port 54322), that `VERCEL` is unset, and that `NEXT_PUBLIC_SUPABASE_URL` is loopback.
2. **Clean first.** `removeScaleBusiness`, so the seed is idempotent. Then assert 0 `push_subscriptions` for the prefix.
3. **People:** `auth.users`, then profiles' names and display numbers, and `platform_staff`.
4. **The business.** The insert opens the team chat (chat.sql:584-600). Then `apply_template(id, 'general')`, the settings, the departments (their groups open), the named role and positions. The neighbour the same way.
5. **Memberships and department members,** backdated. Then `member_names` (its key is the membership's), and the periods of people who left.
6. **Weeks.**
   - History is written directly.
   - Last week and this week are opened and published through the functions.
   - Next week is opened and saved as a draft.
   - Then availability and swaps.
7. **Hours,** by these rules, so the exclusion constraints always hold. `time_entries_no_overlap` treats an open entry as running to infinity (20261107000100_time_clock.sql:47-51).
   - One entry per placed shift, never two on one day.
   - Clock-in is the start −10 to +5 min, and clock-out is the end −5 to +15 min. Since a person's shifts are at least 8 h apart, two entries never touch.
   - A "missed punch" is an entry left open and later closed by a manager: `clock_out` set with `out_proof` 'manager', with `edited_by`/`edited_at` and a `clock.correct` log row `{entry, from}`, as roles_clock.sql:244-259 (a corrected time is 'manager', sealed.sql:23-25).
   - Proofs as in 1.4. A confirmed `none` has `confirmed_at` after its `clock_out`, so nothing is left to confirm (cancelled_shifts.sql:875-877).
   - Open entries exist only for the 15 on the clock now. Each started in a running shift with 2 hours or more left (1.3), and that person has no later entry.
   - Breaks lie inside their entry.
8. **Absences, wages, payroll details.**
9. **Chat, documents, the other notifications, invites.**
10. **The history's log**, in one insert ordered by `created_at`, so the ids follow time. The activity feed orders by `id` (packages/db/activity.ts:40-45), and rows out of order would show old ones as the newest.
    - Its actions are `clock.in` and `clock.out` (one each per entry), `clock.confirm` (per confirmed `none`/`self`), `clock.correct`, `clock.break_start` and `clock.break_end` (two rows a break) and `payroll.view` (one per pay-screen visit by a holder). Never `schedule.publish`, `swap.*`, `invite.claim`, `member.*`, `role.*`, `permission.*`, `wage.set`, `payroll.close` or `lists.*`, whose triggers fan out whatever the entry.
    - Why the clock's rows are safe: `private.notify_from_log` writes a `clock.confirm` line only while the entry still waits. For an entry scanned, confirmed, corrected or cancelled it only resolves by dedupe key (cancelled_shifts.sql:866-886), through `notifications_business_dedupe_idx` (20261109000450_notifications.sql:96). `notifies_payroll` takes a correction only with `closed_month` in it (break_edits.sql:924-934), and history has none. The other triggers don't take these actions: resolves_reminders (cancelled_shifts.sql:1027-1030, a resolve only), notifies_team (20261114000100_team_changes.sql:935-938), settles_documents (:1034-1037), notifies_roles (20261115001700_roles_changes.sql:314-317) and notifies_lists (20261109000600_lists.sql:2392-2395).
    - The part counts notifications and reminders before and after, and fails if either moved.
    - About 25,000 rows a month, against the review's 200,000-300,000 a year. Most are routine (packages/domain/activity.ts:53-70), so /manage/activity skips them with `not in` (packages/db/activity.ts:23,43), as it will in a real business.
    - The clock's rows call a trigger function each (about 190,000 at 13 months; the break and `payroll.view` rows stop at every trigger's `when`). That takes minutes, not seconds. The seed's time is reported, and it is the measuring run's, never CI's (CI's 30 has 2 months).
11. **The waiting entries' log rows**, after step 10: `clock.in` for each of the 620 waiting entries, and `clock.out` where the departure waits. The trigger writes their `clock.confirm` lines to every `clock.edit` holder (the 20 `self` to the owner), exactly as the app does. The part asserts the lines it expects: 600 × the holders, plus 20.
12. **`analyze`, then counts.** The counts read back, the per-table rows and sizes (`pg_total_relation_size`), and the `pg_database_size` before and after are written to `measure/out/seed-<N>.json`.

**Deterministic**
- Every choice comes from md5(SEED_VERSION, kind, person, day), read the same way in TypeScript and SQL: the first 8 hex digits as an integer over 2³². The database test checks a vector of them against `shape.ts`.
- Dates are relative to the run's anchor (1.3) in Asia/Jerusalem.
- The anchor, the counts read back and SEED_VERSION go into every result.

**After the commit** (measuring run only, in `setup.measure.ts`, once the app is up):
1. Sign in the viewers (section 1.6).
2. The owner closes M-2, then M-1, on /clock/pay through the app's own close action. `closeMonthAction` computes the engine's snapshot (app/(app)/clock/pay/actions.ts:101-130), and only an owner or accountant may close (packages/db/payroll-months.ts:95-118).
   - The setup then reads both rows with postgres.js and asserts that `readSnapshot` from `@domain/payroll-diff` parses them.
   - Without a snapshot, `currentClosedMonth` skips last month's reads (app/(app)/clock/pay/pay-month.ts:221-230), and the doubled window would go unmeasured.
   - Both closes are timed: they are the "closing a month" write.
3. The owner pairs a station through the app, as e2e/clock-station.spec.ts does. The station's context stays open for the clock measurements.
4. PR 3a only: upload last month's 300 payslip files of 150 KB (`files: "upload"`).

**Commands**, on any machine with Docker and Node 22:

```
pnpm exec supabase start
pnpm build
pnpm measure:seed
pnpm measure
pnpm measure:clean
```

- `MEASURE_PEOPLE` (30 | 100 | 300 | 600, default 300), `MEASURE_MONTHS` (default 13) and `MEASURE_PUSH` (off | loopback) come from the environment. In PowerShell, set each on its own line first, for example `$env:MEASURE_PEOPLE=100`.
- Orel's machine has no Docker. He runs it from GitHub: the label `measure` on a PR, or Actions, then "measure", then "Run workflow".

### 1.6 Signing in without SMS

`measure/session.ts`:
1. With the local stack's own secret key (from `supabase status -o env`, made per stack and never a repo secret), call `auth.admin.generateLink({ type: "recovery", email })`.
2. Then call `verifyOtp({ token_hash, type: "recovery" })` on an `@supabase/ssr` `createServerClient` whose cookie adapter collects what it sets.
3. Then `context.addCookies(...)` and save the storageState.

That is the door's own technique (app/(auth)/enter/actions.ts:44-65). It sends nothing, and email logins with no identities row already work that way (hosted-demo.sql:40-52).

The harness refuses unless:
- the email ends in `@scale.conceptapp.invalid`, and
- the URL is loopback.

The door itself is unchanged. It stays limited to `DEMO_PEOPLE`, and `demoEmailOf` can never produce these emails (passive-sign-in.ts:106-109). The measuring server also runs with `DEMO_DOOR=off`.

Who signs in:
- **Viewers (6):** the owner #1, the scheduling manager #2, a shift lead #6, a worker #100, the accountant 900001 and the platform admin 900002.
- **Punchers (100, PR 3b only):** together that is 106 verifications, under the local limit of 120 per 5 minutes per IP (config.toml:213). If a run ever needs more, they are signed in in two waves 5 minutes apart. PR 3b's bursts reuse these 100 sessions.

**When.** A session's access token lasts 3,600 s (config.toml:164), and the refresh token rotates, with reuse allowed for 10 s only (:170-173). Every sample opens a fresh context from one saved state. So after the first refresh, the next context would offer the rotated token again, and the auth server would revoke the session mid-run. Therefore:
- the viewers sign in again at the start of each project (phone, tablet, desktop, writes), so no saved state is older than about 30 minutes;
- the counter flags `POST /auth/v1/token?grant_type=refresh_token`, and a refresh inside a measured load is a hard failure, since it would add a round trip that no other sample has;
- one load is made due for refresh on purpose (2.1, "A shift change").

The session harness calls Supabase directly on :54321, not through the counter, so its calls never count toward a screen. The cookie name follows the host only (`sb-127-auth-token`), the same for :54321 and :3101.

### 1.7 How it is removed

`measure/scale/clean.ts`, in one transaction, as e2e/db.ts:1517-1522:
1. In the measuring run only, first remove the files that were really uploaded (last month's 300, PR 3a's document and list, chat files) through the Storage API, so their bytes go too.
2. The rows that have no file behind them (the seeded documents) are deleted by SQL, after `set local storage.allow_delete_query = 'true'`. Storage refuses an SQL delete without it, as the pgTAP tests show (supabase/tests/database/documents.test.sql:1306-1307).
3. `select private.purge_business_records(id)` for both businesses (20261127000700_absences.sql:680; it is owner-only and revoked from service_role).
4. Delete the businesses.
5. Delete the `auth.users` with the prefix. That cascades to profiles and `platform_staff`.
6. Assert 0 rows for the prefix in `auth.users`, `profiles`, `memberships`, `invites`, `notifications`, `audit_log`, `time_entries` and `storage.objects`, and 0 `push_subscriptions`.

The seed always cleans first. measure.yml runs clean as its last step, so removal is exercised on every run. A business left on a developer's database would break `pnpm db:test`'s global counts and e2e/admin.spec.ts, and docs/measure.md says to clean first. CI never shares a database between the measuring run and e2e.

---

## 2. What is measured

### 2.1 Each load

**Samples**
- Each load runs in a fresh browser context from the viewer's saved session (signed in again per project, 1.6).
- **Cold.** The app keeps no data in a cache: there is no `"use cache"` anywhere in it (grep). So a first load is cold only for the process: the route's module is loaded, the JIT is cold, and PostgREST's and Postgres's caches are cold. A route's first request since `next start` is its cold sample. That happens once, in the phone project, which runs first, so "cold" is reported once per route and never per width. Postgres is warm right after the seed, so EXPLAIN's `shared read` against `shared hit` stands in for a cold database (2.4).
- **Warm.** Samples 1-3 are warm; the count is an input.
- **The phone.** 3 more samples run with CDP CPU throttling at 4× and slow 4G (150 ms latency, 1.6 Mbps down, 750 kbps up). Three, because a median of two is a mean. /clock and Today also get 3 samples at 6×, for the cheaper phones many workers carry. Every job first times a fixed script in the page (a loop of known work) and records it, because a 4× slowdown of a fast runner and of a slow one are different phones. Phone times are compared between runs only after that benchmark.
- **Hosted, estimated.** On desktop, two more passes run with the counter adding 15 ms and then 40 ms to every Supabase request. Both ends are in Frankfurt (supabase/README.md:7; vercel.json `fra1`), so the network is short, but each hosted request also crosses the API gateway, TLS and PostgREST, and nobody has measured that cost for this project. A screen is judged at 40 ms, since one that is fine only at the optimistic figure is not known to be fine. Beside them, the report gives the arithmetic: the local time plus serial waves × the round trip. Every hosted figure is labelled an estimate.
- **Auth calls, apart.** Local JWTs are signed with the shared secret (no `signing_keys_path`, config.toml:168), so `getClaims` (packages/db/supabase/proxy.ts:48, and session.ts:330,594,618, admin.ts:18) asks `/auth/v1` over the network. A hosted project with asymmetric signing keys checks the token in the process instead. Auth requests are therefore counted apart, and the hosted estimate is given both with and without them. Which one is real is a dashboard fact (`Project Settings → JWT Keys`), noted in docs/measure.md.
- "Phone" means a Pixel 7 emulated in Chromium (playwright.config.ts:26-28). No iPhone is measured, and nothing here replaces the real-phone check (readiness section 3 ה). Every report says so.
- **The date.** The run records its anchor (1.3): the day of the month, the weekday and the hour. "This month" holds 1 to 31 days, and the window to confirm starts at the start of last month (clock.ts:315-324), so their rows change with the date. Comparisons between runs use last month (M-1, always whole) and the per-day rows of this month.

**Held during a load**
- `/chat-sync` and RefreshOnReturn.
- **Prefetches.** After a load, Next prefetches the links on screen (the tab bar, and partialPrefetching is on, next.config.ts:19). Those are server renders inside the load's window, so requests carrying Next's prefetch headers (`Next-Router-Prefetch`, and the segment prefetch ones; PR 2 reads which in node_modules/next/dist/docs, as AGENTS.md asks) are held until the window closes. Their cost is measured once per screen, apart.
- **Writes on open are put back.** Some screens write when they open: a conversation marks itself read (`read_chat`, packages/db/chat.ts:943), the pay screens log `payroll.view`, a document logs its opening. screens.ts lists each screen's write. Between samples, the harness puts the read marks back with SQL (as postgres, in the measuring run only), so every sample sees the same unread state. The opening's own requests count as part of the load.

**A shift change** (PR 2, one load per run). At the start of a shift everyone opens the app at once, many with a token due for refresh. Every refresh goes from the server, so the hosted per-address limits are one limit for the whole site (docs/production.md:120-131: 300 refreshes in 5 minutes). One Today load as the shift lead is made due for refresh, by setting `expires_at` in the stored session to the past. The shift lead signs in again after it, since the refresh rotated the saved token. The run reports how many refresh requests that one load makes (the root proxy's, the page's, and each prefetch's), all from the server. That number times the people at a shift change, against 300 in 5 minutes, goes in the people's-work table (2.5).

**What each load records**
- **Server time,** from Navigation Timing, in the unthrottled samples only: `responseStart − requestStart` (the static shell) and `responseEnd − requestStart` (when the last streamed part arrived, on loopback the server's own finish). Under slow 4G, `responseEnd` includes the transfer, so throttled samples give browser numbers only. For a client navigation it is the `_rsc` fetch; for a write, the action POST.
- **Supabase calls,** from the counter's JSONL for the load's window:
  - the count by kind (table, rpc name, auth, storage) and by side (server or browser);
  - bytes each way, and rows (from `Content-Range`);
  - the 5 slowest;
  - **serial waves**: the longest chain of calls in which each starts after the previous one ended.
  - One screen loads at a time, with the holds above and a quiet window of 500 ms around it.
  - The counter works because the server and the browser both reach Supabase through `NEXT_PUBLIC_SUPABASE_URL` (packages/db/env.ts:21-45), which the measuring build sets to `http://127.0.0.1:3101`. The cookie name depends on the host only, so it stays `sb-127-auth-token`.
  - Auth requests are counted apart (see "Auth calls" above).
- **Database side** (PR 2): `pg_stat_statements` is reset before a screen and read after: calls, rows, total time and the top 10 statements, with track left at its default 'top'. If the extension is missing or the role may not reset it, the counter's numbers stand alone. PR 2 checks this, and no `ALTER SYSTEM` is used anywhere.
- **Bytes**
  - The document as sent (gzip from next start), decoded, and as brotli (node:zlib, which is what Vercel sends).
  - It is split into flight data (`self.__next_f.push`) and markup.
  - **The messages constant is reported apart.** `<NextIntlClientProvider>` has no `messages` prop (app/layout.tsx:53), so all of messages/he.json (525,258 B on disk, about 465 KB decoded, about 77 KB brotli) rides on every full load. (Old figures: since #335 the measuring counts every copy of each provider's words, and each screen sends only its own.) The data part is the flight data minus the same viewer's `/me` load.
  - JS, CSS and fonts come from Resource Timing: count, size sent and decoded size.
- **The browser**
  - Ready time: an init script's MutationObserver records `performance.now()` when the screen's ready element is visible and hydrated (it has React's `__reactProps$` key). That includes the streamed reveal of about 300 ms, since a person sees it.
  - LCP, CLS, and the long-task total in the 5 s after ready.
  - CDP `Performance.getMetrics`: nodes, JS heap, script, layout and style time.
  - **Hidden nodes**: nodes under subtrees that fail `checkVisibility()`. These are the other widths' shapes, which ship in every page today (team-view.tsx:371-391; week-shapes.tsx:77,146,212; pay-view.tsx:350,360).
- **Interaction.** One per screen, timed with Event Timing (the largest duration, about INP), plus the time until its result shows.
- **Correctness** (PR 2)
  - What the screen shows must equal the database: 300 members, 300 pay rows, 200 shifts and their placed count, 300 in the group, 299 for "everyone".
  - Any PostgREST response with rows 0-999 that is not followed by a request for the next page is a **silent cut**. That holds for an rpc that returns a table too (`chat_inbox`, `announcement_readers`): `max_rows` cuts a function's set the same way. `week_shifts` and `admin_business` return one `jsonb` (20261115000100_week_in_place.sql:228; 20261128000200_invite_links_pending.sql), which `max_rows` never cuts, so their size is reported as bytes.
  - This settles whether `max_rows` (config.toml:18) cuts embedded rows (shift_assignments inside `getPublishedShifts`, packages/db/schedule.ts:197): the placed count shown is compared with the database's.
- **Errors:** console errors, page errors, 4xx and 5xx responses, error boundaries, and errors in the server log.

### 2.2 The screens

| # | Screen | Viewer | PR | Ready when visible | Interaction | Grows with |
|---|---|---|---|---|---|---|
| 1 | /clock/pay, this month (last month closed) and last month | accountant; owner in PR 2 | 1b | the last person's row and the total | open one person's sheet | entries over 4 months ×2, people |
| 2 | /schedule/build, next week | scheduling manager | 2 | the last day's last shift card | open the 50-person shift's sheet; fill from availability | shifts, placed, answers, team |
| 3 | /home (Today) | owner, manager, shift lead, worker, accountant | 2 | the last card | client navigation to /schedule | nearly everything |
| 4 | /chat and the team group | worker; manager (moderator) | 2 | the composer / the list's last row | load the previous 50; one `/chat-sync` after the version moved | members, conversations, acks |
| 5 | /team (list and table), /team/&lt;person&gt; | owner | 2 | the 300th member | open one person | members, invites |
| 6 | /admin/businesses/scale-test | platform admin | 2 | the last member row | open the people import | members, every invite ever |
| 7 | /chat/documents/send | owner | 2 | the people list | choose everyone (299) | people |
| 8 | /clock | worker | 2 | the punch circle | open the scan (camera stand-in) | own entries |
| 9 | /clock/team, and /clock/team/&lt;person&gt; for one person's month | shift lead | 2 | the last of the 600 waiting entries | confirm one of this month's (never a closed month's, which would also tell the pay holders); a different entry each sample | waiting entries, every `none`/`self` since last month, people |
| 10 | /schedule | worker | 2 | this week's last shift | switch to next week | shifts, colleagues, swaps |
| 11 | /notifications and the bell | manager | 2 | the first page | the per-kind counts compared with SQL (`UNREAD_READ = 200`, packages/db/session.ts:218) | lines |
| 12 | /manage/departments | owner | 2 | the 10 departments | open the 100-person department's sheet (300 switches) | people × departments |
| 13 | /me | worker | 2 | the profile | none | nothing: the baseline that takes out the messages constant |
| 14 | /chat/documents/&lt;id&gt; of the procedure to everyone | owner | 2 | the last recipient row | none | recipients (299, every one listed with no search: ROADMAP 85) |
| 15 | the team group's info (/chat/&lt;conversation&gt;/info) and an announcement's readers | manager | 2 | the 300th member / the last reader | open the readers of the newest announcement (`announcement_readers`, packages/db/chat.ts:868) | members, acks |
| 16 | /manage/activity | owner | 2 | the 40th row | the next older page | the log: about 25,000 rows a month, most of them routine and skipped by `not in` |
| 17 | /manage/roles, then /manage/access | owner | 2 | the worker role's 285 people / the pay holders | open the worker role (`?role=worker`) | people per role |
| 18 | /schedule/availability/team | scheduling manager | 2 | the last person's week | none | answers × people. All three widths: a manager collects availability on the phone |
| 19 | /lists/send | owner | 2 | the people and departments | choose the worker role (285) | people, departments |
| 20 | /admin (the console's home) | platform admin | 2 | the last business card | none | every business's storage (`admin_storage`, bigger_teams.sql), so it grows with the biggest tenant |

- PR 2 also runs /schedule/swaps (manager) once, desktop only. That records its numbers without three widths.
- /chat/documents (the office list) waits for PR 3a, which has the uploaded files. /lists/&lt;id&gt; of the list to 285 comes with that write (2.3).
- **The order.** The screens never change what another screen reads. The phone, tablet and desktop projects run first, and every write in 2.3 runs after them, in a last project, `writes`. An interaction that writes (confirming one entry) uses its own row each sample, and the harness puts it back. So the three widths see one state, and a second run sees the first one's.

### 2.3 Writes

These run in the last project, `writes`, at desktop width, so each happens once a run, after every screen sample, except where said. The ones that make many serial requests (publish, the document to everyone, the import, the ZIP) also run once with the counter's 40 ms. Expected counts allow for `private.notify` leaving out the actor (20261125000100_order_taking_notifications.sql:428). For scheduling, only staff get lines (:437-438), so the accountant gets none.

| Write | How | Checked | PR |
|---|---|---|---|
| Closing M-2 and M-1 | UI as the owner in setup | snapshot parses; time | 1b |
| Publish next week (first publish) | in the builder as the manager: press "פרסום הסידור" and time it until the published state shows. Also 3 samples in the database with begin/rollback | 299 `schedule.published` lines, each with its own `mine`; the managers' `schedule.unfilled` lines counted apart (the draft is 60% filled; `notify_team_from_log` on `schedule.publish`, 20261114000100_team_changes.sql:799-848,935-938); 0 with push_state ≠ 'none'; the time of the whole publish, with its audit row's triggers (`private.notify_from_log`'s loop, cancelled_shifts.sql:622-651), since they run inside its transaction while it holds the week's locks. `publish_week_schedule` is last defined at 20261115000900_roles_scheduling.sql:116 | 3a |
| Save the draft | the builder's save | the POST body against Next's 1 MB default (next.config.ts sets no `bodySizeLimit`) | 3a |
| Publish changes to 10 shifts | UI | lines only for the people changed | 3a |
| A message in the team group | `public.send_chat_message(...)` 10 times by one sender, then 5 senders at once for 5 rounds; once in the UI | 299 lines touched each time; lock waits; no deadlock | 3a |
| A document to everyone | UI: upload the sample PDF, choose everyone, send | 299 recipients and 299 lines ("Not to oneself", 20261127000100_bigger_teams.sql:103-105) | 3a |
| Payslips one by one | 30 `send_document` at the app's pace, then the 31st inside the minute | the "30 a minute" refusal (bigger_teams.sql:145-152). The time for 299 is extrapolated and reported as a product finding, not judged | 3a |
| A list to the workers | UI on /lists/send as the owner: a list of 20 items to the worker role, 285 people; then /lists/&lt;id&gt; as the owner, measured as a screen | 285 people on the list (`list_people`); the lines `notify_lists_from_log` writes for it (20261109000600_lists.sql:2392-2395), counted and all with push_state 'none'; the screen shows 285 | 3a |
| Import 300 | UI paste on /team/import as the owner, numbers 050-000-6100 to 6399 | 300 invites, plus the 100 seeded = 400 waiting; nothing sent | 3a |
| Pay export (XLSX) for the month | the export route as the accountant | size and time | 3a |
| ZIP of last month's payslips | app/document-files/download/route.ts, as the owner, over the 300 uploaded files of 150 KB | time, bytes, the requests (each file is opened through `public.open_document`, its row read and its file read, one file at a time, so about 900 serial requests) and the Next server's peak memory (RSS, sampled each second). The route sets no maxDuration, so the project's own limit applies; the 40 ms pass shows how near a hosted run comes to it | 3a |
| One punch | /clock at phone width (4× CPU, slow 4G): tap the circle, the camera stand-in (e2e/camera.ts `standInCamera`) reads the station's code from the station paired in setup, confirmation shows, as e2e/clock-station.spec.ts:325 | time from tap to confirmation, with the stand-in's decode reported apart | 3b |
| 100 punches in a row at one station | the 100 punchers one after another at the same station, desktop context for the station and phone contexts for the workers | total time; the app's share per person against the review's 7-10 s estimate (×100 = the queue at one gate) | 3b |
| Punch rush | 100 `public.clock_in` calls at once from 10 connections, with the arguments packages/db/time-clock.ts passes (sealed.sql:813): once with the station's code (`scan`, no lines) and once without (`none`, a `clock.confirm` line for every holder, about 1,500) | all 100 succeed; p50 and p90 | 3b |
| Push (PR 4, `MEASURE_PUSH=loopback` only) | 299 subscriptions on the loopback mock (e2e/mock-push.ts), VAPID keys made for the run (tooling/vapid-keys.mjs), `PUSH_TEST_ORIGIN=http://127.0.0.1:3199` (honoured off Vercel only, packages/db/push/env.ts:167-172; loopback only, packages/domain/push-endpoint.ts:32-48), then GET /cron/notifications with the run's `CRON_SECRET` | all 299 reach the mock in one run (deliver.ts:44-48: 200 a claim, 8 at a time, 5 rounds). Before the cron is called, every row of `push_subscriptions` in the database, not only the prefix's, must have the mock's origin, or the run stops: the cron delivers whatever is queued | 4 |

**At once** (PR 3b, `burst.measure.ts`). Everything above is one person at a time, but a real business at 300 has bursts. These use plain HTTP with the 100 punchers' saved cookies, no browser, so the runner's CPU goes to the server:
- after publishing, 50 workers open /schedule within 10 s;
- 50 people in the chat send `/chat-sync` every 4 s for 2 minutes (12.5 a second, the review's figure);
- at a shift change, 100 people open Today within 30 s.

Each reports p50 and p90 server time, errors, and `pg_stat_activity` sampled every second (active connections, waits). PostgREST's pool is the CLI's locally; a hosted project's depends on its compute. The report says so, and gives the peak connections the burst needed.

### 2.4 The database alone (db.measure.ts, PR 3b; the same queries are printed by the CI test)

- **EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)** as each viewer, under RLS: `set local role authenticated` plus `set_config('request.jwt.claims', …, true)`, as packages/db/employee-files.db.test.ts:80-83 does. This needs no special role. The reads:
  - page 1 and the last page of the 4-month pay window as the accountant. Its policy calls security-definer helpers with each row's business_id (roles_clock.sql:284-293). Offset paging means page k examines about k × 1,000 rows (packages/db/pages.ts:44-55; time-clock.ts:525-544);
  - Today's open-entries read as a manager;
  - `getCorrections` for 100 entries, over an `audit_log` with only the (business_id, created_at) index (tenancy.sql:104);
  - `chat_version` as a manager and as a worker;
  - `week_shifts`, `admin_business` and the `getLiveSwaps` read;
  - the activity feed's first and fifth pages as the owner (`not action in (…)`, ordered by `id`, packages/db/activity.ts:40-45);
  - the entries to confirm since the start of last month as the shift lead (`time_entries_to_confirm_idx`, time-clock.ts:577-591);
  - `announcement_readers` for the newest announcement, and `admin_storage` as the platform admin.
- **The neighbour** (the 7-person business). The same feed, entries, entries-to-confirm and bell reads as its owner. Each should examine about its own rows, not the table's. `audit_log` has only (business_id, created_at) (tenancy.sql:104), and the feed orders by `id`, so the planner may walk the big business's rows backwards to find a small one's. A count that grows with the scale business's rows is a finding against every small business that shares the database. The same reads also check isolation at scale: as the neighbour's owner, 0 rows of the scale business.
- **Cold, for the database.** Each plan's `shared read` against `shared hit` is reported. After the seed everything is in memory, which a small hosted compute may not hold, so a plan with many `hit` buffers is a plan that would read from disk there.
- The table reads copy PostgREST's shape: the same filters and order, `LIMIT 1000 OFFSET k`, and embedded rows as a `json_agg` subquery. PR 3b checks the shape against the statements `pg_stat_statements` recorded in the same run.
- Counted from each plan: rows examined (actual rows + rows removed by filter or recheck, × loops, summed over the scans), buffers and time. **Helper calls** are estimated as the rows evaluated at a node whose filter names a helper, times the helpers named.
- If `set local track_functions = 'all'` is accepted for the run's role, `pg_stat_xact_user_functions` gives the exact count instead. On the CLI's image `postgres` is not a superuser, so this may well be refused. PR 3b tries it and records which was used. Nothing depends on it.
- The roles' own `statement_timeout` (`pg_roles.rolconfig` for `authenticator`, `authenticated`, `anon` and `service_role`) is printed, so the report can say how far the slowest statement is from the timeout a hosted project applies.

### 2.5 The people's work, and the cost per business

**Work at 300, with today's screens.** The harness does a slice of each task, counts the taps and the time, and multiplies.

| Task | Slice | Reported |
|---|---|---|
| Setup day: placing 300 people in departments | one department of 22 on /manage/departments. The import has no department column (people_import.sql reads only name, phone, role, named_role and role_from_line), and the editor has no search (app/(app)/manage/departments-editor.tsx:331-344) | taps and minutes for 330 placements |
| Building a week | copy last week (1 tap) and fill from availability, as the scheduling manager | taps; how many shifts are still short |
| Approving hours | confirm 20 on /clock/team | minutes for 600 waiting |
| Payslips | send 5, one person each | minutes for 299, with the 30-a-minute cap |
| The station queue | the 100 punches above | minutes for 100 at one gate |
| A shift change, for the auth server | the load due for refresh (2.1) | refresh requests a person, × the people opening the app in 5 minutes, against the hosted limit of 300 refreshes in 5 minutes for the whole site (docs/production.md:130). docs/production.md already says its limits fit about 100 people; this gives the number for 300 |

**Cost per business** (PR 1a)
- The database MB a month from the tables that grow every month (`time_entries`, `time_breaks`, `audit_log`, `notifications`, `shift_assignments`, `schedule_shifts`, `chat_messages`, `documents`, `document_recipients`): their rows and `pg_total_relation_size` per month of history. `pg_database_size` before and after is reported too, but it also holds what is made once (people, settings, the first indexes), so it is not divided by months.
- The Storage MB a month at a 150 KB payslip (the readiness estimate), and how many months until the 50 and 200 MB document space is full. Space is the sum of `documents.file_size` (20261111000700_documents.sql:525-535, settings :511-519).
- The chat files' space too: 100 MB by default, 200 at most, and past it the oldest files go (supabase/README.md, the `chat` job; ROADMAP 84). At an assumed rate of pictures and PDFs a day in the group of 300, stated in the table, how many days of files a business keeps.
- This is arithmetic from the counts, and is labelled as such. It feeds the review's monthly cost guesses.

### 2.6 Thresholds

Numbers are at 300 people, the warm median, on a GitHub runner against the local stack. Up to "fine" is **תקין**. Between fine and broken is **איטי**: write it down, and fix it if the fix is cheap. Past "broken" is **שבור**. Every band has its reason in `budgets.ts`. A band marked "first guess" has no outside standard behind it: PR 2 keeps it only if the 30-person run lands well inside it, and says so in its description.

| Metric | Fine | Broken | Why |
|---|---|---|---|
| Server, request to end of stream (unthrottled samples) | ≤ 800 ms (/clock/pay ≤ 1,500) | > 2,000 ms (/clock/pay > 4,000) | at 4 waves of 40 ms, fine is still about 1 s hosted, which leaves the phone's slow 4G its 2 s for Ready ≤ 3 s. Past 2 s the phone cannot stay under LCP's 4 s "poor" line. /clock/pay reads two 4-month windows and is opened a few times a month, so twice as much |
| Hosted estimate: the desktop pass at 40 ms a request (15 ms beside it) | ≤ 1,500 ms | > 4,000 ms | the same reasoning with the round trips in. Judged at 40 ms (2.1) |
| Any single Supabase request | ≤ 300 ms | > 2,000 ms | a hosted project's compute is slower than the runner (assume 2-4×), and its `authenticated` role cuts a statement at its `statement_timeout` (printed in 2.4). 2 s here is 4-8 s there |
| Supabase requests a load | ≤ 25 | > 60 | each is at least one hosted round trip and one pooled connection. Today is about 40-50 by the code. At 60, 100 people opening Today at a shift change are 6,000 requests |
| Serial waves | ≤ 4 | > 10 | each wave is one hosted round trip, 40 ms or more |
| Rows read a load | ≤ 5,000 | > 30,000 | one 4-month window of hours is about 26,000 entries at 300, the most any screen needs. /clock/pay reads it twice today (about 53,000), so it is expected שבור until F4 reads it once |
| Data bytes, brotli, without the messages constant | ≤ 150 KB | > 400 KB | about 1 s and 2.5 s on slow 4G (1.6 Mbps) with its latency |
| Decoded document and flight data | ≤ 1 MB | > 3 MB | first guess: parsing and hydrating on a mid-range phone at 4× |
| Client navigation RSC, brotli | ≤ 100 KB | > 300 KB | 0.5 s and 1.5 s on slow 4G: a tap should answer within about a second |
| Action request body | ≤ 300 KB | > 800 KB | Next's 1 MB default, with room for a week that grows |
| DOM nodes | ≤ 6,000 | > 15,000 | Lighthouse flags a page past 1,400. Three shapes in one page triple that, and a list of 300 is real content, so the bands are looser, as a first guess |
| Ready, phone with 4× CPU and slow 4G | ≤ 3 s | > 6 s | LCP's bands (2.5 / 4 s), plus the throttle's own delay |
| Ready, tablet and desktop | ≤ 1.5 s | > 3 s | the same bands without the phone's network and CPU, which are about half the phone's time |
| Interaction, phone with 4× CPU | ≤ 200 ms | > 500 ms | INP's bands |
| Long tasks in the 5 s after ready (phone, 4×) | ≤ 500 ms | > 2,000 ms | Lighthouse's Total Blocking Time is good up to 200 ms and poor past 600 ms during the load. This counts 5 s after it as well, so the bands are wider |
| JS heap after ready | ≤ 60 MB | > 150 MB | first guess: a phone's browser drops tabs in the background long before a desktop's does |
| One statement as the viewer (EXPLAIN) | ≤ 50 ms | > 250 ms | a load runs several in waves. 250 ms at a hosted 2-4× is up to 1 s for one statement |
| Rows examined per page of 1,000 | ≤ 1,500 | > 10,000 | offset paging under per-row policies: past 10× the rows returned, the policy or the offset costs more than the rows |
| The neighbour's reads (2.4) | rows examined ≤ 2 × its own rows | > 10 × | a small business should pay for its own rows only |
| `/chat-sync` on the server / `chat_version` | ≤ 100 / 5 ms | > 400 / 50 ms | 50 viewers every 4 s is 12.5 a second: at 400 ms that is 5 requests always in flight |
| Bursts (2.3), p90 server time | ≤ 2 × the same screen alone | > 5 × | the business's peak should cost what one person costs, a little more |
| Publish to 300: the action / the whole database part | ≤ 2 s / 700 ms | > 5 s / 2 s | the database part holds the week's locks, so a second manager's save waits on it |
| A team message: alone / 5 at once (p90) | ≤ 150 / 600 ms | > 500 ms / 2 s | the group's senders queue on the conversation row |
| A document to everyone | ≤ 1 s | > 3 s | the sender waits on the screen. Past 3 s people press again |
| Import of 300 | ≤ 3 s | > 10 s | the same: one press, a person waiting |
| Pay export / closing a month | ≤ 5 / 3 s | > 15 / 10 s | done once a month, so slower is fine, but the accountant waits on it |
| ZIP of 300 payslips (at 40 ms) | ≤ 15 s | > 60 s | first guess, to be set against the Vercel project's own function limit, which Orel reads in its settings. The route sets no maxDuration, so that limit applies |
| One punch, tap to confirmation (phone, 4×) | ≤ 1.5 s | > 3 s | the queue at the gate: the review's 7-10 s a person, of which the app should be the small part |
| Punch rush, p90 | ≤ 300 ms | > 1 s | 100 at one minute: past 1 s each, the gate's queue is the database's |
| Push to 299 loopback devices (PR 4) | one run, ≤ 20 s | a second run, or > 30 s | cron maxDuration = 30 (app/cron/notifications/route.ts:6) |

**Growth from 30 to 300.** It is checked only between runs with the same Shabbat setting, or for screens that Shabbat does not touch. Each screen's growth is set against the growth of what it grows with (the last column of 2.2, from `shape(N)`), not against the people alone: shifts grow about 12×, people 10×, departments 10×.
- Requests and waves: fine up to 1.5×, broken above 3×. A read that pages adds one request per 1,000 rows, nothing more.
- Bytes, rows, database time and DOM nodes: fine up to 1.2 × its quantity's growth, broken above 2×. A square (a loop inside a loop) would be 100×.

**Hard failures** turn the run red. Numbers never do. These do:
- a silent cut;
- a screen that disagrees with the database;
- any request the page makes, or the Next server makes, to a non-loopback origin. Chromium's own background traffic (updates, safe browsing) is not the page's and is not counted; `NEXT_TELEMETRY_DISABLED=1` is set for the build and the server;
- any new `dev.sms_codes` row;
- any line with push_state ≠ 'none' when push is off, or any `push_deliveries` row;
- a session refresh inside a measured load (1.6), or a sign-out;
- a cron job of seed.sql:280-285 found active;
- a 5xx response, an error boundary, a console, page or server error;
- an action body over 1 MB;
- a write refused that should pass, or a deadlock;
- seed counts that differ from `shape(N)`;
- `clean` leaving a row behind.

**The rule for the caps** (item 9, ROADMAP 82, docs/ROADMAP.md:250). The caps go up only when all of these hold:
- A run with the over-caps shape at 300 shows no שבור and no hard failure on the builder, /schedule, Today, publishing and the week's save. That shape is 400 shifts a week, 80 a shift and 60 patterns: 10 departments × 3 × 7, a 60-person line shift, and more than 30 patterns. It needs the caps raised in the code and a migration, so it runs on a branch of its own, pushed with a draft PR that carries the label and is never merged (Orel has no Docker, so the run is on GitHub). Its migration runs only on the measuring job's own stack and CI's. It can't reach the hosted project: Migrate is started only by hand and applies only from main (.github/workflows/migrate-dev.yml:1-3).
- The `// bounded:` reads that the new caps would pass are paged:
  - packages/db/schedule.ts:150,197,296, team.ts:723 and swaps.ts:23;
  - `schedule.ts:197` stays under 1,000 top-level rows up to about 875 shifts a week;
  - `getLiveSwaps` is fixed first in any case (F1).
- The action body stays under the 1 MB default.

---

## 3. Recording and comparing results

- **One JSON per job**, written by `measure/reporter.ts` (a Playwright reporter) and validated by the zod schema in `result.ts`. It holds:
  - the commit, branch and date;
  - the runner (OS, CPUs, CPU model, memory) and its CPU benchmark (2.1);
  - the Node, Chromium, Next and Postgres versions;
  - SEED_VERSION, the anchor (the day of the month, the weekday and the hour in Asia/Jerusalem), the shape, the counts read back and the seed time;
  - one row per screen × viewer × width × metric: unit, samples, median, p90, band and reason;
  - the hard checks;
  - the writes, the database plans, the people's-work table and the cost table.
- **The summary**, written to `$GITHUB_STEP_SUMMARY` and to `measure/out/summary.md`:
  - **one plain Hebrew line per screen** ("שעות לשכר: תקין בטלפון, איטי במחשב, 2.1 שניות"), beside its screenshot at each width;
  - then the full table, with each metric's band and its change against `measure/baseline.json`;
  - every summary says plainly that the phone is emulated, the hosted figure is an estimate, and the numbers are fictional.
- **The artifact:** the JSON, summary.md, server.log, the counter's JSONL and the screenshots, kept 30 days. On a public repo anyone signed in to GitHub can download it, so it holds no header, body, cookie or key (1.5), and only the fictional people.
- **The baseline** is `measure/baseline.json`: 300 people, today's caps, medians and bands.
  - It changes only in a reviewed PR, whose description shows before and after. The workflow keeps `contents: read`.
  - PR 2 writes the first one from its own run.
- **Comparing**
  - Deterministic numbers carry the signal: requests, waves, rows, DOM nodes, bytes, lines and counts. They are compared within ±5%, for last month's screens and the per-day rows of this month, since the run's date moves this month's totals (2.1).
  - Times are flagged only past +20% and +50 ms, and only between runs on the same kind of runner. Phone times are first scaled by the two runs' CPU benchmarks.
  - Each fix PR adds the label and puts its before and after rows in the description.
- **Elsewhere**
  - Each PR's docs/agent/LOG.md entry, with no customer named.
  - When the measuring is in: a ROADMAP line "measured at 300" with the date and the run's link.
  - ROADMAP item 82, updated when the caps change.
  - Orel's decisions page gets the Hebrew summary and the screenshots.
  - docs/measure.md says how to run it, what each number means, the bands and their reasons, and the hard checks.

---

## 4. What goes into CI, and what stays on demand

**Check job** (milliseconds, picked up by `pnpm check`). vitest.config.mts gains `"measure/**/*.test.ts"`; its exclusion of `*.db.test.ts` stays.
- `measure/scale/shape.test.ts` and `measure/scale/guard.test.ts` (section 6).
- `tooling/measure-guards.test.ts`:
  - no `*.measure.ts` file under `e2e/`, and playwright.config.ts:9 still says `testDir: "e2e"`;
  - the prefix `5ca1e300`, the numbers `+1 2NN 555 01xx` and the import block 050-000-61xx..63xx appear nowhere outside `measure/` and the database test. In particular, `supabase/` (seed.sql, hosted-demo.sql, migrations) and migrate-*.yml never mention them or `measure/`;
  - ci.yml never mentions `measure`, and measure.yml has `permissions: contents: read` and no `secrets.`;
  - measure.yml's env step sets no `VAPID_`, `CRON_SECRET` or `PUSH_TEST_ORIGIN` outside the push = loopback branch. ci.yml's own env step (ci.yml:266-280) sets all three, so copying it whole would turn the push path on;
  - supabase/config.toml still has `enable_signup = false` and the `send_sms` hook pointing at `dev.send_sms`. These are the never-send layers the database job can't see, since it runs no auth server;
  - supabase-counter.ts writes no header and no body to its JSONL (a check of its source for `headers` and the body's chunks);
  - every band in budgets.ts has a reason, and baseline.json parses against result.ts.
- Layer rules:
  - biome.json gets a `measure/**` override: Playwright's lint domain; imports only of `@domain`, `@modules/<key>/manifest` and `../e2e/camera`; never `@/…`, `@ui` or `@db`.
  - tooling/boundaries.test.ts gets a line: app, packages and modules never import `measure/`.
  - CLAUDE.md's Layout gets a `measure/` line.

**Database job.** `measure/scale/scale.db.test.ts` is picked up by vitest.db.config.mts:7 and runs inside `pnpm test:db` (ci.yml:162-163).
- It needs only Postgres; the CI database job has no PostgREST and no auth server.
- **The sizes.** 30 with 2 months of history, for drift between the generator and the migrations. 300 at `people` depth (1.3): the caps and the writes need the people, the departments and next week, not the history.
- Each size runs in its own transaction that is rolled back, as packages/db/team-changes.db.test.ts:19-31 does, and each action in its own savepoint. Two transactions, not one, because vitest runs the other `*.db.test.ts` files beside it (vitest.db.config.mts sets no `fileParallelism`), and a long transaction holds its locks until it ends.
- It checks correctness and the never-send invariants (section 6).
- The work counts (rows examined, lines, helper calls) are **printed** to the step summary at 30 and 300, not asserted. A count becomes an assertion only when a fix PR makes it good, and that PR adds its own line to the const. So migrations that change nothing never trip it.
- **Time:**
  - The target is 15 s or less. Past 30 s it prints a warning; it fails only past 60 s, with words that say so. A failure here stops all six e2e shards (ci.yml:200-203 needs the database job's success), so a slow runner must not fail it; only a real regression may.
  - e2e waits on `[gate, check, database]` (ci.yml:200), so these seconds delay e2e only when the database job is the last of the three to finish.
  - PR 1a's description reports the database and check jobs' durations from its own run and from main's last run. If the database job becomes the last, the test moves to its own parallel job (gate steps copied), which e2e does not wait for.
  - The step that runs `pnpm test:db` is named "Templates against the manifests" (ci.yml:162). PR 1a renames it "Database tests (vitest)", which still never says `measure`.

**E2e:** nothing. The six shards, `seed.sql`, `e2e/`, `playwright.config.ts` and `.github/scripts/tested-tree.sh` are unchanged.

**On demand: `.github/workflows/measure.yml`**

Triggers:
- `pull_request: types: [labeled]`, run only when the label is `measure`. A pull_request run uses the PR's own workflow file, so PR 1b can run its new workflow before merge. Re-running means removing and adding the label again; a push does not re-run it.
- `workflow_dispatch` once it is on main, with inputs:
  - sizes (default "30,300"), months (13), samples (3), push (off | loopback);
  - shape (normal | over-caps, the latter refused on main);
  - screens (a filter).

Jobs and settings:
- `permissions: contents: read`, no secrets, its own concurrency group `measure-${{ github.ref }}`, cancel in progress.
- One job per size, so 2 jobs by default, each with its own stack. The projects run in sequence inside the job, with workers 1. This keeps it to 2 runners.
- Timeout 90 minutes. Expected at 300: stack and build about 7 minutes, the seed about 5 (its log rows' triggers, 1.5), phone about 18 with the throttled and 6× samples, tablet about 8, desktop about 15 with the latency passes, writes and bursts about 12. The 30-size job is far shorter. PR 1b and PR 3b each report the real times, and the timeout follows them.

Steps, copied from ci.yml:212-291 except where said:
1. The port reserve.
2. `supabase-start.sh start` with the same `-x` list as ci.yml:246, so realtime, mailpit and logflare stay out.
3. The env from `supabase status -o env`: only the URL and the two keys. ci.yml's VAPID, `CRON_SECRET` and `PUSH_TEST_ORIGIN` lines (ci.yml:266-280) are not copied, except under push = loopback (a tooling check holds this, above).
4. `pnpm build` with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3101`, `DEMO_DOOR=off` (read at build time as well, ROADMAP 90) and `NEXT_TELEMETRY_DISABLED=1`. The counter's port, 3101, lies below Linux's ephemeral range, so nothing needs reserving.
5. `pnpm measure:seed`, then `pnpm measure`, then `pnpm measure:clean`.
6. The never-send checks.
7. Upload the artifact.

In `measure/playwright.config.ts`:
- The webServers are the counter (`node --experimental-strip-types measure/supabase-counter.ts`, no local imports) and `pnpm exec next start --port 3100` with `NODE_OPTIONS=--experimental-strip-types --import ./measure/outbound.ts`, `DEMO_DOOR=off` and `NEXT_TELEMETRY_DISABLED=1`.
- outbound.ts listens on `diagnostics_channel` (`undici:request:create` for fetch, `http.client.request.start` for node:http) rather than wrapping `fetch`, which Next wraps again after it.
- `testMatch: "*.measure.ts"`. The projects are setup, phone, tablet, desktop and writes, each depending on the one before, so writes always run last. The widths copy playwright.config.ts:25-44.

The label `measure` is made once on the repo (`gh label create`) as PR 1b opens. It is a change to the public repo, so it is listed among the defaults for Orel (section 7, #15); it is undone by deleting the label. It competes for runners only when someone asks for it, and public-repo minutes cost nothing.

---

## 5. The PRs, in order

Each PR is small, has a demo, runs `pnpm check` and, from 1b on, the measuring run (label), and adds a LOG entry. No PR in 1a-4 has a migration.

**PR 1a: "Scale: a test business of 300, made locally"** (no browser, no workflow)
- Contents:
  - `measure/scale/*`: shape, guard, the SQL parts, seed, clean, their unit tests and scale.db.test.ts;
  - seed.config.ts (the seed and clean projects), the `measure:seed` and `measure:clean` scripts;
  - tooling/measure-guards.test.ts, the Biome and boundaries entries, vitest.config.mts's include, the renamed CI step, CLAUDE.md Layout, the first part of docs/measure.md.
- To settle in this PR:
  - the named-role function to call;
  - the `clock.correct` details shape (`{entry, from}`), from roles_clock.sql:244-259;
  - the md5 vector shared by TypeScript and SQL;
  - the database and check jobs' durations, against main's.
- Demo: the database job's checks green, with the counts and the work counts printed at 30 and 300; a local seed's counts, time and MB a month at 300 (by whoever has Docker), or the same from PR 1b's first run.

**PR 1b: "Measure: the harness, and שעות לשכר at 300"**
- Contents:
  - playwright.config.ts with the setup, phone, tablet, desktop and writes projects;
  - supabase-counter.ts, outbound.ts, session.ts, test.ts;
  - a first collect.ts (server time, bytes with the messages constant apart, requests and waves, auth calls apart, DOM and hidden nodes, ready time, the CPU benchmark, screenshot);
  - setup.measure.ts (sign-ins per project, closing M-2 and M-1 through the app, the snapshot check, pairing the station);
  - pay.measure.ts (/clock/pay for this month and last, as the accountant, at 390, 820 and 1440, with the phone throttled);
  - a first reporter.ts (JSON, Hebrew line, table, no baseline yet);
  - measure.yml, the `measure` script, .gitignore, the rest of docs/measure.md.
- To settle in this PR:
  - that the outbound recorder sees a test fetch (a self-check at server start);
  - that recovery verifications run clean locally, per project;
  - the job's real times, and the timeout from them.
- Demo (the run on the PR):
  - the seed's counts and time at 30 and 300, and MB a month;
  - /clock/pay with 300 people at three widths, with its Hebrew line, numbers and screenshots;
  - the never-send checks green: 0 new SMS rows, 0 pushes, no outbound origin, no session refresh inside a load.

**PR 2: "Measure: the screens at three widths"**
- Contents:
  - screens.ts and screens.measure.ts (section 2.2), with each screen's write on open and how it is put back;
  - collect.ts complete (interaction, long tasks, heap, CDP metrics, slow 4G and 6×, the 15 and 40 ms passes, the prefetch hold, pg_stat_statements if available, the correctness and silent-cut checks, the load due for refresh);
  - budgets.ts with every band and reason;
  - the first baseline.json, and the reporter's comparison.
- To settle: `pg_stat_statements` reset and read for the run's role; whether `max_rows` cuts embedded rows; how many refreshes one load due for refresh makes; whether each first guess in 2.6 holds against the 30-person run.
- Demo: the summary page, with one Hebrew line and screenshots per screen, the full table, and the list of what is שבור. That list orders the fix PRs.

**PR 3a: "Measure: the writes"**
- Contents:
  - writes.measure.ts (section 2.3, all but the clock);
  - the uploaded payslips of 150 KB for the ZIP and /chat/documents, and /lists/&lt;id&gt; after the list to 285;
  - the people's-work rows for payslips and approvals.
- Demo: the writes table: publish's 299 lines (and the managers' unfilled lines) with 0 pushes and 0 new SMS rows, 5 senders at once in the group of 300, the import of 300 through the screen, the ZIP's time and memory at 40 ms.

**PR 3b: "Measure: the clock, the database and the loads at once"**
- Contents:
  - clock.measure.ts (one punch, 100 in a row at one station, the rush with and without a code);
  - db.measure.ts (section 2.4, the neighbour included);
  - burst.measure.ts (2.3, "At once");
  - the rest of the people's-work table (2.5).
- To settle: the `clock_in` arguments; `track_functions` (exact or estimated helper calls); the PostgREST shape that db.measure copies.
- Demo:
  - the punch queue and the rush;
  - the EXPLAIN rows-examined curve over the pay window's pages, and the neighbour's reads beside the big business's;
  - the bursts' p90 against one person alone;
  - the people's-work table in minutes.

**PR 4, only where PRs 2 and 3 point: "Measure: sizes 100 and 600, years, loopback push"**
- Sizes 100 and 600 with the growth ratios.
- `MEASURE_MONTHS=24` with `history=years`: about 160,000 entries and 1,200 stale open swaps, to show `getLiveSwaps`'s cut if F1 has not landed yet.
- The loopback push variant.
- A Shabbat flip at 300.
- Demo: the growth table (flat, linear or worse), the reads approaching 1,000 rows, and push to 299 devices in one run.

**Then the fixes,** one PR each, in the order the numbers rank them. Each one:
- runs the label;
- puts its before and after rows in the description;
- tightens its own line in the CI test and in baseline.json.

Migrations reach hosted dev only through the Migrate workflow. Expected from the code, to be reordered by the numbers:
- **F1.** End live swap requests whose shift has passed (or page `getLiveSwaps`, packages/db/swaps.ts:20-28), and add a case to packages/db/paged-reads.test.ts. This is small and proven by the code alone, so it can start right after PR 2.
- **F2.** Count unread lines per kind in the database instead of `UNREAD_READ = 200` (packages/db/session.ts:218).
- **F3.** /clock/pay sends only totals to the client and loads one person's days when their sheet opens (pay-table.tsx:81-88, pay-view.tsx:436).
- **F4.** Hours reads (migration for the policies):
  - read the window once per request, shared with last month's closed comparison;
  - keyset or parallel pages instead of sequential offsets (pages.ts:44-55);
  - policies that ask their helpers once per query.
- **F5.** An index for `getCorrections` on `audit_log (business_id, action, (details->>'entry'))` (migration).
- **F6, done (#341, 8 December 2026).** Today: the entries waiting for confirmation counted in the database (`entries_to_confirm_counts`, a migration), and one read a request of the chat inbox, each week's shifts, who is away and the active people, and of the list templates' heads only. Caching `getColleagues`, `getClockPeople` and `getChatDirectory` would have saved nothing: Next already sends identical GETs once a render, and only the POST RPCs (`week_shifts`, `chat_inbox`) were sent twice. At 300 the owner's Today went 55 → 43 requests and 4,459 → 2,382 rows. The accountant's is unchanged: reading its pay window in parallel slices was measured and reverted (plan and results: `docs/agent/plans/f6-today-plan.md`, `docs/measure.md`).
- **F7.** The builder:
  - drop `phone`, `namedRole` and `addressForm` from its `team` prop (schedule-build-view.tsx:96-121);
  - a search in the shift sheet (shift-sheet.tsx:443-487);
  - a cheaper `doubleBooked` (packages/domain/schedule.ts:594-618).
- **F8, done (#335, 8 December 2026).** The messages constant: give `NextIntlClientProvider` (app/layout.tsx:53) only the namespaces the client uses. Each frame and area layout now sends its own words, named in `i18n/client-messages.json`, which is written from the code; every measured screen opens about 0.79 to 0.97 MB less (plan and results: `docs/agent/plans/f8-messages-plan.md`, `docs/measure.md`).
- **F9.** Set-based fan-out for the first publish's loop (cancelled_shifts.sql:622-651) and `notify_chat` (20261115001400_roles_chat.sql:118) (migration).
- **F11, if the neighbour's reads say so.** An index on `audit_log (business_id, id)` for the activity feed (packages/db/activity.ts:40-45), so a small business never walks a big one's log (migration).
- **F12, if the ZIP comes near the function's limit.** The ZIP reads its documents' rows in pages rather than one at a time (app/document-files/download/route.ts), or sets a `maxDuration` of its own.
- **F10, last: "Schedule caps for bigger businesses".** Only under the rule in 2.6, and only after Orel's answer to question א.
  - Code: staffing.ts:19,32,50,60; schedule.ts:49,52; running-week.ts:142; copy-week.ts:322.
  - A migration for `private.write_week_schedule` (running_week_edge.sql:233-234,257-258,300,499-500).
  - The steppers: shift-sheet.tsx:872, shifts-editor.tsx:27-29.
  - Clear words when a cap is passed: `app.build.errors.invalid` is misleading there.
  - A pure test of `doubleBooked` at the new shape; ROADMAP 82 updated.

**Product findings,** recorded on the decisions page and in ROADMAP, not built here. They are Orel's to order:
- the import has no department, so 300 switches;
- no search in the team, departments and shift-sheet screens;
- payslips go one by one, at 30 a minute;
- approvals go one by one;
- the station queue;
- the 200 MB document space, and the chat files' 100 MB;
- a document to everyone lists every recipient with no search (ROADMAP 85);
- the hosted auth limits at a shift change (2.5), against docs/production.md's "about 100 people".

---

## 6. Tests for the generator itself

**Unit tests** (in `pnpm check`), `measure/scale/shape.test.ts`:
- `shape(N)` at 30, 100, 300 and 600 gives the counts in 1.3, and stays within every cap: 200 shifts, 30 patterns, 1-50 needed, 30 departments.
- No person is placed on two shifts less than 8 hours apart, and nobody has more than 5 a week.
- The planned entries never overlap per person, including night-then-morning with the jitter at its limits.
- Open entries exist only for those on the clock now, each in a shift with 2 hours or more left at the anchor, and the 100 punchers have no shift today.
- The proofs follow the mix in 1.4, and the waiting `self` entries all belong to people who edit the clock.
- `shape(N)` refuses an anchor within 2 hours of a week's or a month's start.
- It is deterministic: the same SEED_VERSION and the same anchor give the same shape hash; a different version, or another day, a different one.
- 51 people on one shift fail the domain's zod (packages/domain/schedule.ts:52): a unit test, since zod is TypeScript.
- Names match the fake pattern.
- Display numbers are all in `+1 2(0[1-9]|1[0-2]) 555 01dd` and unique. Import numbers are all in 050-000-6100..6399, and the shape holds no other `+9725…`.
- The ids all carry the `5ca1e300` prefix, and the business id is fixed.

**Unit tests**, `measure/scale/guard.test.ts`. `refuseUnlessLocal` refuses:
- a `*.supabase.co` URL, a pooler URL, port 54322 on another host, and port 5432 on localhost;
- `VERCEL` set;
- a non-loopback `NEXT_PUBLIC_SUPABASE_URL`.

It accepts 127.0.0.1, localhost and ::1 on 54322. `session.ts`'s guard refuses an email outside `@scale.conceptapp.invalid`.

**Database test** (CI database job), `measure/scale/scale.db.test.ts`. It seeds 30 with 2 months, then 300 at `people` depth, each in its own rolled-back transaction (section 4), and asserts:
- **Counts and correctness**
  - The counts equal `shape(N)`, and the md5 vector computed in SQL equals `shape.ts`'s.
  - Nothing was switched off to get the rows in: at the end, `session_replication_role` is `origin` and every trigger on the tables the seed wrote is enabled (`pg_trigger.tgenabled = 'O'`). So the keys, the exclusion constraints and the staff-only triggers really held. (That the inserts went through proves this only if nothing was off.)
  - A member who joined two years ago reads the team group's oldest message through `chat_page` as themself. One who joined last month does not (at 30).
  - Employment periods start on the joining day, and the people who left have a past `ended_on`.
  - The `member_names` rows are the shape's, none of them the owner's.
  - The history's log wrote no notification and no reminder; the waiting entries' log rows wrote exactly the `clock.confirm` lines the shape expects (1.5 steps 10 and 11, at 30).
  - The neighbour's owner, as themself under RLS, reads 0 rows of the scale business in `time_entries`, `audit_log`, `notifications` and `memberships`.
- **Caps, at 300 only**
  - Next week's 200 shifts with the 50-person shift pass `public.save_week_schedule`.
  - 201 shifts are refused with 'Too many shifts' (running_week_edge.sql:234).
  - Printed, not asserted: SQL takes 51 people on a shift that needs 50, since `private.write_week_schedule` checks `needed` (1-50) and not the people placed (running_week_edge.sql:296-305). F10 needs to know this.
- **Writes, at 300 only, each in a savepoint**
  - **Publish next week** writes exactly 299 `schedule.published` lines, none for the accountant, all with push_state 'none'. The managers' `schedule.unfilled` lines are counted apart.
  - **A team-group message from a worker** touches 299 lines.
  - **`send_document` to everyone** gives 299 recipients and 299 lines. Its file comes from a `private.file_uploads` row plus a `storage.objects` row whose metadata size and mimetype match, as supabase/tests/database/documents.test.sql does. `attach_document_upload` needs both (20261111000700_documents.sql:739-790).
  - **`team_import_people` with 300 rows** at 050-000-6100..6399 makes 300 invites. With the 100 seeded ones, that is 400 waiting.
- **Never-send** (what this job can see; it runs no auth server, so `dev.sms_codes` can't change here and is checked in the measuring run instead)
  - No `private.demo_businesses` row for either business.
  - 0 `push_subscriptions` for the prefix.
  - No `auth.users` row with the prefix has a phone, and every `profiles.phone` and `invites.phone` of the prefix is in the fictional ranges or the import block.
  - The cron jobs of seed.sql:280-285 are inactive.
  - (config.toml's `enable_signup = false` and its SMS hook are held by the tooling test, section 4.)
- **Removal:** `removeScaleBusiness` inside the transaction leaves 0 rows for the prefix in every table named in 1.7, with `storage.allow_delete_query` set for the seeded Storage rows.
- **Time:** printed for each size. A warning past 30 s, a failure only past 60 s (section 4).

**In the measuring run** (each a hard failure):
- the seed runs twice in a row with the same anchor and gives the same counts (idempotent);
- the snapshots of M-2 and M-1 parse;
- clean leaves 0 rows;
- `dev.sms_codes` is unchanged from the first step to the last, here where an auth server runs;
- the outbound recorder saw only loopback;
- no request from the page left loopback;
- no session refresh inside a measured load, and no sign-out.

---

## 7. Defaults applied, with their alternatives (for Orel at the end)

Each default goes on the decisions page with its alternative. Work does not stop for any of them.

| # | Default taken | Alternative |
|---|---|---|
| 1 | The test business is local only (CI's stack, or a machine with Docker). No hosted test business | Once on the dev project, before a pilot of more than about 40 people. That needs a new reviewed secret and a push stop in the database (question ב) |
| 2 | The caps stay until the over-caps run is fine, then go up (F10) | Keep them until a real business reaches them, or keep them and only fix the words (question א) |
| 3 | Results go on one Hebrew page per run, a line and screenshots per screen, with the table behind a link | The GitHub table only (question ג) |
| 4 | Members get fictional +1 555-01xx numbers, shown raw | No number at all: the team screens then miss the phone column's bytes |
| 5 | The import of 300 is measured through /team/import with 050-000-6100..6399, local only, never claimed, removed with the business | Only inside the rolled-back database test, with no Israeli number in any kept database |
| 6 | The CI test sits in the database job (15 s or less, a warning past 30 s, a failure past 60 s), with 300 at `people` depth | Its own parallel job off e2e's path |
| 7 | CI asserts correctness only; a budget is asserted only after its fix | Assert every counted budget from the start (a ratchet) |
| 8 | measure.yml starts from the label or the button only | Also once a week |
| 9 | Sizes 30 and 300; 100, 600, years and push only on demand | The full ladder on every run |
| 10 | 13 months of history | Two years |
| 11 | 30 people with Shabbat closed (the template default), 300 round the clock | Both closed, or both open |
| 12 | Over-caps shape: 400 shifts a week, 80 a shift, 60 patterns | Other numbers once the business's real shifts are known |
| 13 | 600 entries waiting for confirmation, punched without a code (`requirePunchCode` at its default, off), and 18% of all history punched that way | Thousands (a business that never approves), or `requirePunchCode` on and almost every punch scanned |
| 14 | Bands as in 2.6 | Stricter for the phone |
| 15 | The label `measure` is made on the repo when PR 1b opens (a change to the public repo; deleting it undoes it) | No label: `workflow_dispatch` only, which can't run before PR 1b merges, so its first run would be after the merge |
| 16 | Hosted is estimated at 15 and 40 ms a request, judged at 40 | Judged at 15; or one read-only timing against the hosted project, which this plan doesn't do |
| 17 | Last month's 300 payslips are uploaded at 150 KB each for the ZIP | The 4,459 B sample as it is (faster, but it hides the ZIP's real time and memory) |
| 18 | A 7-person neighbour business in every seed, read by EXPLAIN only | None: then nobody knows whether one big business slows the small ones |
| 19 | Loads at once (PR 3b): 50, 50 and 100 people | None, or more once the business says how its shift changes look |

**Questions for Orel**, asked together when he is back (Hebrew, plain, no exclamation marks):

> **א. מגבלות הסידור (200 משמרות בשבוע, 50 איש במשמרת): מה עושים אחרי המדידה?**
> 1. מעלים אותן אם המספרים טובים, כדי שעסק של כמה מאות איש לא ייתקע ביום הראשון (מומלץ)
> 2. משאירים אותן עד שעסק אמיתי מגיע אליהן
> 3. משאירים אותן, ורק מתקנים את ההודעה שמופיעה כשעוברים אותן
>
> **ב. לפתוח עסק בדיקה של 300 גם באתר הפיתוח, בלי מספרי טלפון אמיתיים, כדי שתראה אותו בטלפון שלך ונבדוק את יום ההצטרפות? (צריך לזה מפתח חדש ב-GitHub שרק אתה מאשר)**
> 1. לא, רק במחשב של הבדיקות
> 2. כן, פעם אחת, לפני פיילוט של יותר מ-40 איש (מומלץ)
> 3. כן, עכשיו
>
> **ג. איך לקבל את התוצאות?**
> 1. טבלה מלאה ב-GitHub
> 2. דף אחד בעברית: לכל מסך "תקין", "איטי" או "שבור" במילים, עם צילום מסך, והטבלה המלאה בקישור (מומלץ)

---

## 8. Risks

**Sending anything to a real person**
- **SMS**
  - Nobody in the test business has an `auth.users.phone`, and `enable_signup = false` (config.toml:177). So the auth server, the only sender (app/(auth)/otp.ts:117-134), has nobody to text.
  - Sign-in is by `.invalid` email through generateLink, which sends nothing.
  - Locally the hook writes codes to `dev.sms_codes` and Twilio holds placeholders (config.toml:293-316).
  - The run asserts no new `dev.sms_codes` row.
  - The import numbers are invites that are never claimed, in a database that is thrown away.
  - The hiring file (the step-up) stays off.
- **Push**
  - There are no subscriptions, so `push_plan` is null (order_taking_notifications.sql:243-263).
  - The build has no VAPID keys, so `pushConfig` is null (packages/db/push/env.ts:129).
  - The run asserts push_state 'none' everywhere and no `push_deliveries`.
  - measure.yml's env step copies none of ci.yml's VAPID, `CRON_SECRET` and `PUSH_TEST_ORIGIN` lines (ci.yml:266-280), and a tooling test holds that.
  - The loopback variant accepts only the loopback mock's origin, and checks every subscription in the database, not only the prefix's, before the cron runs.
- **Email:** the app has no mail sender, `generateLink` returns the link without sending it, mailpit is not started (`-x`), and `.invalid` can't deliver.
- **Calls from the database to the app:** none, because Vault holds no `app_url` or `cron_secret`, which the guard checks (the `net.http_post` callers: 20261109000500_push.sql:705-750, list_photos.sql:405-412, chat_files.sql:909-916, notification_preferences.sql:444-451, reminders.sql:998-1005, order_taking_notifications.sql:1052-1059, files_server_only.sql:186-193). The local cron jobs are off (seed.sql:280-285), which the guard checks too.
- **Lines written for seeded people.** The seed writes notification lines on purpose (1.4), through the app's own `private.notify` and its triggers, and none of them can leave the database: no subscription, no VAPID key, no Vault secret. The functions the seed calls that fan out are listed with their expected counts: publishing last and this week (`notify_from_log` and `notify_team_from_log` on `schedule.publish`), the waiting entries' `clock.in` rows (`clock.confirm`), the named role (`role.permission` → `notify_roles_from_log`), closing the months (`payroll.close` → `notify_payroll_from_log`). Any other line that appears fails the seed.
- **Anything else outward**
  - The page's allow-list aborts and records any non-loopback request the page makes.
  - `outbound.ts` records every origin the Next server calls, through `diagnostics_channel`.
  - Either one fails the run.
- **Hosted**
  - The guards refuse any non-local URL, and measure.yml has no secrets: there is no DB_URL and no Supabase token.
  - Nothing in `supabase/` or migrate-*.yml mentions `measure/`, which a tooling test enforces.
  - The hosted figures are estimates, never calls.

**Slowing CI**
- The six e2e shards gain nothing.
- The database job gains a test of 15 s or less, warned past 30 s and failed only past 60 s, which delays e2e only if that job becomes the last of its `needs`. PR 1a measures that, and the fallback is a parallel job. Its 300 has no history, and each size has its own transaction, so the other db test files running beside it wait on no long lock.
- The check job gains milliseconds.
- The measuring run uses 2 runners only when asked, triggers on `labeled` only, and cancels in progress.

**Data left behind**
- The test business would break `pnpm db:test`'s global counts and e2e/admin.spec.ts on a developer's database. Against that:
  - the seed cleans first, and `pnpm measure:clean` removes everything;
  - clean asserts 0 rows;
  - measure.yml cleans as its last step on every run;
  - docs/measure.md says to clean before the other tests;
  - CI's database test always rolls back.
- Uploaded Storage files go through the Storage API before the purge; the seeded rows with no file go by SQL with `storage.allow_delete_query` (1.7).
- `time_entries`, `time_breaks` and `audit_log` refuse deletes (20261110000100_hours_kept.sql:80-127). Only `private.purge_business_records` removes them, and it is run by the database's owner. A clean that is interrupted is fixed by running it again.

**Wrong conclusions**
- GitHub runners vary, and Docker shares the runner's 4 cores. So the signal is the deterministic numbers, times are medians, and runs are compared only on the same runner kind.
- Local is not hosted: the free plan's smaller compute, the pooler, Vercel's cold starts, the gateway's cost a request and the real statement timeouts are not measured. The reports say so, the 40 ms pass and the buffers read stand in for some of it, and question ב is the way to measure them.
- Local auth is not hosted auth: `getClaims` goes to the network here and may not there (2.1). Auth calls are reported apart.
- Cold and warm: the app caches no data, so "cold" is the process's first request of a route, once per route (2.1).
- Background requests (RefreshOnReturn, `/chat-sync`) and link prefetches are held during each load.
- One at a time is not a shift change: the bursts in PR 3b are the only numbers under load.
- The run's date moves this month's rows and Today's state; the anchor is recorded and comparisons use the whole last month (2.1, 3).
- Sessions expire within the run's length; sign-in per project and the refresh check keep a revoked session from passing as a slow screen (1.6).

**The generator drifting from the migrations.** The CI database test runs on every PR. A migration that breaks the generator fails in its own PR, not in the next measuring run.

**Naming the customer.**
- The review's title names one, so nothing is copied from it.
- PR text, LOG entries, docs and commits say "a business of a few hundred people".
- The test business's names are fake by pattern.

**Scope**
- Five small measuring PRs (1a, 1b, 2, 3a, 3b), at two sizes by default.
- Product gaps are recorded, not built.
- The hosted test business and its migration are out of this plan.

---

## 9. Facts checked against the code (703b4ea3)

These were checked in this pass, or by the judges at the same commit.

| Fact | Where |
|---|---|
| An open entry runs to infinity; no two entries of a person overlap | supabase/migrations/20261107000100_time_clock.sql:45-51; indexes :54-58 |
| `payroll_months.snapshot` is NOT NULL and holds the engine's output | 20261110001000_payroll_months.sql:55-58 |
| Without a readable snapshot, last month's reads are skipped | app/(app)/clock/pay/pay-month.ts:212-230 |
| Closing computes the snapshot in the app; only an owner or accountant | app/(app)/clock/pay/actions.ts:101-130; packages/db/payroll-months.ts:95-118 |
| `private.notify` leaves out the actor, and staff only for scheduling | 20261125000100_order_taking_notifications.sql:422-438; signature :393-407 |
| The first publish loops over every active member; under way, only those with shifts ahead | 20261117000200_cancelled_shifts.sql:622-651 (skip :628-632) |
| `send_document`: 1-1000 people, "Not to oneself" | 20261127000100_bigger_teams.sql:100-105 |
| A document's space is the sum of `documents.file_size`; 50/100/200 MB | 20261111000700_documents.sql:525-535, :511-519; check at bigger_teams.sql:164-173 |
| A document's file needs `private.file_uploads` and a matching `storage.objects` row | 20261111000700_documents.sql:739-790; precedent supabase/tests/database/documents.test.sql |
| `staff_since := created_at` on insert | 20261111000200_chat.sql:340-360 (:347-348) |
| The 'joined' period starts on `created_at`; leaving ends it today | 20261110000600_payroll_details.sql:251-262 |
| The demo backdates `staff_since` and `added_at` the same way | 20261111000700_documents.sql:1882-1889 |
| `member_names` exists; a claim keeps a row only when the names differ | 20261117000700_member_names.sql:33-47; 20261127000500_invite_names.sql:255-264 |
| audit_log triggers and the actions they read (`clock.in` and `clock.out` notify) | cancelled_shifts.sql:964-973, :1027-1030, :1120-1126; break_edits.sql:924-934; team_changes.sql:935-938, :1034-1037; roles_changes.sql:314-317; lists.sql:2392-2395 |
| Routine actions, which the activity feed leaves out | packages/domain/activity.ts:53-70; packages/db/activity.ts:23,43 |
| Nothing closes a live swap whose shift passed; `getLiveSwaps` is oldest first, unpaged | 20261115000200_swap_history.sql:71-73, :149-151; packages/db/swaps.ts:20-28 |
| The import: no department field, Israeli mobiles only, at most 300, demo refused, at most 500 waiting | 20261128000300_people_import.sql:174-176, :184-186, :213-216, :389-392; `team_import_people` :503 |
| `invites.phone` takes any E.164; direct invite inserts in e2e | 20261013000100_tenancy.sql:78-90 (:81); e2e/db.ts:58 |
| `profiles.phone` takes any E.164 and is unique; only `profiles_touch` fires on update | tenancy.sql:40-47, :123 |
| Phones flow from `auth.users` to profiles only | 20261127000600_profile_phone.sql:50-64 |
| A non-Israeli number is shown unchanged | packages/domain/phone.ts:46-50 |
| Phone blocks: 61xx-70xx have no literal use and no generated prefix; 60xx is used; 3001-3008 and 37xx are used; 050-000-77xx is generated | supabase/tests/database/lists_owners_late.test.sql:18-26; payroll_details.test.sql:19-23; chat.test.sql:18-27; people_import.test.sql:101 |
| The `5ca1e300` prefix and 555-01 numbers are used nowhere | grep, whole repo |
| Shabbat closing defaults to on; it affects availability and fill, not where shifts may be | modules/scheduling/manifest.ts:57; packages/domain/fill-week.ts:261 |
| Server and browser both use `NEXT_PUBLIC_SUPABASE_URL` | packages/db/env.ts:21-45 |
| No connect-src in the page policy, so a proxy origin is allowed | packages/domain/security-headers.ts:18-52 |
| The door: generateLink recovery and verifyOtp, behind `DEMO_DOOR` | app/(auth)/enter/actions.ts:44-65 |
| Demo by slug in the app, by row in the database | packages/domain/passive-sign-in.ts:64-77, :106-109, :117-119 |
| Email logins with no identities row, token columns '' | supabase/hosted-demo.sql:40-52; seed.sql:63-69 |
| Local auth: signups off; 120 verifications per 5 min; SMS hook; max_rows | supabase/config.toml:177, :213, :293-295, :18 |
| `push_plan` needs a subscription; `push_business_ok` excludes demos | order_taking_notifications.sql:243-263; 20261110000900_several_businesses.sql:204-219 |
| Notification lines have `read_at` and `push_state` (default 'none') | 20261109000450_notifications.sql:71-79 |
| Write caps: 200 shifts, 200 joins, needed 1-50, the week over 200; two shifts at once; active members only; "This week is over" | 20261115000600_running_week_edge.sql:233-234, :257-258, :300, :499-500, :663, :536, :372 |
| The `// bounded:` reads | packages/db/schedule.ts:150, :197, :296; team.ts:723; swaps.ts:23 |
| ROADMAP item 82 | docs/ROADMAP.md:250 |
| Paging is sequential, by offset; the entries read uses `.or(clock_in.gte, clock_out.is.null)` | packages/db/pages.ts:44-55; packages/db/time-clock.ts:525-544 |
| Badge counts read at most 200 unread lines | packages/db/session.ts:214-218 |
| The messages constant: no `messages` prop; he.json is 525,258 B | app/layout.tsx:53; messages/he.json |
| cacheComponents and partialPrefetching on, no bodySizeLimit; Vercel fra1; cron 30 s; the ZIP route has no maxDuration | next.config.ts:12, :19; vercel.json; app/cron/notifications/route.ts:6; app/document-files/download/route.ts |
| e2e waits on gate, check and database; the database job runs pgTAP then test:db | .github/workflows/ci.yml:200; :131-163 |
| The reserve step keeps only the config's ports | .github/scripts/supabase-start.sh:40-56 |
| Purge, then delete, for a real business; logins with token columns '' | e2e/db.ts:1517-1547; purge at 20261127000700_absences.sql:680 |
| Past weeks written directly in a test | supabase/tests/database/lists_schedule.test.sql:72-93 |
| The demo hours generator reads demo definitions only | 20261115001100_roles_clock.sql:91-266 |
| Camera stand-in and the station flow in e2e | e2e/camera.ts; e2e/clock-station.spec.ts:325 |
| `clock_in` and `record_absence` (its grant at :723; a closed month refused at :346) | 20261108000300_sealed.sql:813; 20261127000700_absences.sql:290 |
| Sample PDFs: 4,459 B payslip, 4,043 B procedure | public/demo-documents/ |
| Dependencies already there; Node 22; TypeScript covers `**/*.ts` and `**/*.mts`, not `.mjs` | package.json:25-58; .nvmrc; tsconfig.json:30-37 |
| vitest unit includes (not `measure/` yet) and the db include (`**/*.db.test.ts`, so `measure/` is picked up); no `fileParallelism` set | vitest.config.mts:7-16; vitest.db.config.mts:7 |
| **Checked in the completeness pass:** | |
| A clock row of the log writes a `clock.confirm` line only while the entry waits; otherwise it only resolves | 20261117000200_cancelled_shifts.sql:866-886 (proofs :875-882) |
| `self` is a manager's own hours, for an owner; `none` is without a code; corrected times are `manager` | 20261108000300_sealed.sql:20-25, :635-643; cancelled_shifts.sql:889-900 |
| `time_entries_to_confirm_idx` holds every `none`/`self` entry, confirmed or not | sealed.sql:647-650 |
| Hours to confirm are read since the start of last month, then filtered in the app | app/(app)/clock/clock.ts:315-324; packages/db/time-clock.ts:577-591 |
| `requirePunchCode` defaults to off | modules/time_clock/manifest.ts:62 |
| The activity feed: `not action in (routine)`, ordered by `id`, 40 a page | packages/db/activity.ts:23,38-45; packages/domain/activity.ts:90 |
| `audit_log` has one index besides its key | tenancy.sql:104 (grep for `on public.audit_log`) |
| Notifications resolve by (business_id, dedupe_key) through its own index | 20261109000450_notifications.sql:96-97 |
| `member_names`' key is the membership's; an owner keeps none | 20261117000700_member_names.sql:33-47; 20261127000500_invite_names.sql:442 |
| An SQL delete from `storage.objects` needs `storage.allow_delete_query` | supabase/tests/database/documents.test.sql:1306-1307 (and chat_files, list_photos, profile_photos tests) |
| No `"use cache"` for data anywhere in the app | grep (only tooling/employee-files-guard.test.ts names it, to forbid it) |
| JWT 3,600 s; refresh rotation with 10 s reuse; no signing keys locally | supabase/config.toml:164, :168, :170-173 |
| `getClaims` on every request and in the session reads | packages/db/supabase/proxy.ts:48; packages/db/session.ts:330,594,618; packages/db/admin.ts:18 |
| The hosted per-address auth limits, the whole site's since codes go from the server; "about 100 people" | docs/production.md:120-131 |
| Both ends in Frankfurt | supabase/README.md:7; vercel.json `fra1`; migrate-dev.yml `eu-central-1` |
| Every cron job the local seed turns off | supabase/seed.sql:270-285 |
| ci.yml's env step brings VAPID keys, `CRON_SECRET` and `PUSH_TEST_ORIGIN` | .github/workflows/ci.yml:266-280 |
| Migrate is dispatch-only and applies only from main | .github/workflows/migrate-dev.yml:1-16 |
| Publishing writes `schedule.unfilled` lines for the builders as well | 20261114000100_team_changes.sql:799-848, trigger :935-938 |
| `publish_week_schedule` is last defined in the roles migration | 20261115000900_roles_scheduling.sql:116 |
| SQL checks a shift's `needed`, not the people placed on it | 20261115000600_running_week_edge.sql:296-305 |
| `send_document` takes only people on the staff | 20261127000100_bigger_teams.sql:106-111 |
| The ZIP opens every document, one at a time, while it streams | app/document-files/download/route.ts (its header comment) |
| `getWages` is paged | packages/db/wages.ts:34-48 |
| `week_shifts` and `admin_business` return one `jsonb`; `chat_inbox` and `announcement_readers` return tables | 20261115000100_week_in_place.sql:228; 20261128000200_invite_links_pending.sql; 20261111000600_chat_pdfs.sql:380; 20261111000200_chat.sql:908 |
| A document to everyone lists every recipient | docs/ROADMAP.md item 85 |
| Pages that grow with the team and were missing | app/(app)/chat/documents/[id], chat/(talk)/[conversation]/info, manage/activity, manage/roles, manage/access, lists/send, clock/team/[person]; app/(admin)/admin |
