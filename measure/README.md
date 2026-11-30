# measure/

Measuring the app at the size of a business of a few hundred people. What it
is and how to run it, for everyone: [docs/measure.md](../docs/measure.md).
This file is for whoever changes the code here.

Part 1a made the test business: made in the database, checked, and removed.
Part 1b adds the measuring run: its own Playwright config, the counter in
front of Supabase, the outbound recorder in the build's process, sign-in
without SMS, one measured screen ("שעות לשכר", /clock/pay) at three widths,
the report, and `.github/workflows/measure.yml`. Part 2a adds the other
screens of the plan's 2.2 at three widths, each with its viewer, its ready
element, its one interaction and how what it writes on opening is put
back; what the browser says of each load (LCP, CLS, the long tasks after
ready, CDP's metrics), the cheaper phone at 6×, the bands they meet, and
the page's list of what is שבור. Part 2b adds what the screens show
checked against the database and the silent cut (hard failures),
pg_stat_statements around each load, the hosted estimate (the counter's
15 and 40 ms a request, beside the arithmetic), the prefetches measured
apart, the chat's sync after its version moved, the load due for refresh
at a shift change, the database's own errors while measuring, the test
business made again with its first moment, and `baseline.json` with the
comparison between runs and the growth from 30 to 300. Part 3a adds the
heavy writes (`writes.ts`, `writes.measure.ts`), after every screen: the
first publish to 299 and its database part, changes to 10 shifts, the
draft's body against Next's 1 MB, the team group's messages alone and five
at once, a document to everyone, 30 payslips a minute, a list to the
workers and its screen, the import of 300, the payroll file, and the ZIP
of a month of 150 KB payslips with the server's memory, then the office's
list of documents as a screen, the heavy ones at 40 ms too; the people's own work at this size from a slice of each, and
the cost's Storage lines. Part 3b adds a second job a size (`part.ts`,
`MEASURE_PART=clock`), with its own stack and seed, since both at 300 in one
job would pass 70 minutes: the database alone (each read's plan as its
viewer under RLS, PostgREST's own answer, the shape checked against
pg_stat_statements, the neighbour against all its own rows), the loads at once
(plain HTTP with the punchers' cookies), and the clock (one punch on the
slowed phone, the shape's punchers in a row at one station, 100
`clock_in` at once with and without the station's code), with the
station's queue in the people's work. The CI database job prints the same
reads at 30.

## The rules

- **Local only.** `scale/guard.ts` refuses any database but the local stack's
  (loopback, port 54322), on the address as the URL standard reads it and on
  the hosts and ports postgres.js reads from it (`localDatabase`, before it
  connects), and any run with `VERCEL` set; `scale/sql/00-guard.sql`
  then asks the database itself (dev.send_sms there, no app address or cron
  secret in Vault, the app's cron jobs off) before the seed writes and again
  after.
- **Nothing can be sent.** No phone in `auth.users`, logins at
  `scale.conceptapp.invalid`, display numbers from the fictional
  `+1 2NN 555 01xx` range, no push subscription. The only Israeli numbers are
  the import's block, 050-000-6100 to 6399: in the database job's test,
  rolled back, and in part 3a's import on /team/import, invites the app only
  keeps, never claimed and removed with the business. Every write checks the
  lines it touched (none for a phone), deliveries and SMS codes since it
  began, each a finding never-send fails on.
  `tooling/measure-guards.test.ts` keeps the ids and numbers out of the rest
  of the repo.
- **Nothing leaves this machine.** Every browser context of the run refuses
  any request that isn't loopback (`pageMayReach`), and the build runs with
  `outbound.ts` imported, which writes every origin its process connects to
  and checks itself at start. The run's last project (`never-send`, setup's
  teardown, so it runs even after a failure) fails it on a new
  `dev.sms_codes` row, a line with `push_state` not 'none', a push delivery,
  an origin off this machine, a session refresh inside a load, a sign-out,
  a 5xx or a page or console error. The workflow has no secret, no VAPID
  key, no cron secret and no push test origin, and the build is served with
  those five set empty, whatever a machine's .env.local holds
  (tooling/measure-guards.test.ts).
- **No header, body, cookie or key in what the run keeps.** The counter's
  lines hold the method, path, query (its tokens redacted), status, whether
  Supabase's answer reached it, times, bytes and `Content-Range` only; Playwright keeps no trace or video; the
  sessions live in memory, never in a file (`out/sign-ins.jsonl` holds when
  each sign-in was verified, the time alone, never uploaded). Part 3b's
  database project asks PostgREST as each viewer with their session's
  token, read from its cookie in memory and never printed. The artifact
  of a public repo can be downloaded by anyone signed in to GitHub.
- **Imports:** `@domain` and `@modules/<key>/manifest` only (Biome's `measure/**`
  override); never `@/…`, `@ui` or `@db`. From e2e/, `camera.ts`'s stand-in
  alone, for /clock's scan. The app's words are read from
  messages/*.json as data (`app-words.ts`), not imported. Nothing in app/,
  packages/ or modules/ imports from here (tooling/boundaries.test.ts).
  `supabase-counter.ts` and `outbound.ts` are run by Node itself, their
  types stripped, so they import nothing but `node:` modules.
- **No migration, no change to `supabase/seed.sql`, `hosted-demo.sql`, `e2e/` or
  `playwright.config.ts`** for measuring. The measuring run has its own
  config, `playwright.config.ts` here.

## The test business

| File | What it does |
|---|---|
| `scale/ids.ts` | `SEED_VERSION`, the `5ca1e300` prefix, people's and rows' ids, fake names, fictional numbers, the import's block, and `choice`: md5 of the version, kind, subject and day, its first 8 hex digits over 2³². |
| `scale/shape.ts` | `shape({ people, depth, months, chat, anchor })`: every row, planned before anything is written. Pure: the same version and anchor give the same shape (`shapeHash`). |
| `scale/seed.ts` | `seedScaleBusiness(tx, shape)`: writes the shape part by part inside the caller's transaction, cleaning first, and checks every count after each part. `partData` is what each step is sent, `expectations` what each part must leave. |
| `scale/parts.ts` | Reads `scale/sql/*.sql` into steps and runs them: one statement after each `-- step: <name>` line, its rows in `$1` as a typed JSON parameter (`tx.json`, 2,000 at a time; a JSON string would be encoded twice), the run's settings from `current_setting('scale.…')`. A failure names the part, the step and the line; a step returning a `problem` column fails with each one. |
| `scale/sql/` | The parts, in order: guard, people, business, team, hours, chat, documents, lines, the history's log, weeks, days away, the waiting entries' log, counts. The weeks the app publishes and the days away it records come after the history's log, so their rows, the anchor's, are the newest by id, as the activity feed reads them. No dollar quotes and no DO blocks. |
| `scale/clean.ts` | `removeScaleBusiness(tx, { storage })`: the files Storage itself wrote (its eTag in their metadata: part 3a's uploads and the send screen's documents) through its API when given `storage` (the seed's first clean and `pnpm measure:clean` pass `../storage.ts`'s, with the stack's secret key; without it they go by their rows and it says the bytes stay), the seed's rows by SQL, the purge, the businesses, the logins; then checks nothing of the prefix is left. |
| `scale/cost.ts` | The cost a month, as arithmetic from the counts and the tables' sizes: each table over the months its rows cover in the shape (`spansOf`), the bell's lines as held under the app's cleaning (`linesHeld`), and the database's size before the seed and after (`databaseBytesOf`). |
| `scale/budget.ts` | The time the database job allows the test business: one budget for the file, both sizes added up (a target of 15 s, a warning past 30, a failure past 60). |
| `scale/seed.run.ts`, `scale/clean.run.ts`, `seed.config.ts` | `pnpm measure:seed` and `pnpm measure:clean`, through Playwright (no browser, no web server), which runs TypeScript with the repo's aliases. With `MEASURE_SEED_AGAIN=1` (part 2b, the workflow's step after the measuring) the seed is made again with the first one's moment, size and months, and fails unless every count is the same (`scale/again.ts`, `countsDiffer`), its differences in `out/seed-<people>-again.json`. |
| `scale/*.test.ts` | Unit tests, in `pnpm check`. |
| `scale/scale.db.test.ts` | The database job's test (`pnpm test:db`): 30 people with two months, then 300 with their team and next week, each in a transaction rolled back, then their two times added up against `scale/budget.ts`. |

### Adding to the seed

1. Plan the rows in `shape.ts`, with a unit test for their rule.
2. Add a step to the part's SQL: `-- step: <name>`, then one statement reading
   `jsonb_to_recordset($1::jsonb) as r (…)`. Write through the app's own
   functions where a write of the app has rules (publishing, saving a week, a
   day away, a named role), directly where it would only tell people (history).
3. Send its rows in `partData` (the columns of `as r (…)` and the keys sent are
   held equal by `scale/parts.test.ts`), and add what it leaves to
   `expectations` and `sql/99-counts.sql`.
4. An action written to `audit_log` must be one whose triggers tell nobody for
   the rows written, or the lines it writes must be counted in `expectations`.
   Every part is checked on the log's total (`log`) and, until 80-lines, on no
   line at all, so add its rows to the total from that part on.

## The measuring run

`pnpm measure` (`playwright.config.ts`), after `pnpm build` and `pnpm measure:seed`.
Its projects run one after another, one worker: `setup`, `phone`, `tablet`,
`desktop`, `writes` (part 3a's), and `never-send`, setup's teardown; with
`MEASURE_PART=clock` (part 3b's job, `part.ts`), `setup`, `database`,
`bursts`, `clock` and `never-send`, the clock's punches last since they are
what the other two would read. Each
project after setup names setup among its dependencies, so the teardown waits
for every one of them. The widths depend on setup alone, so one that fails
never skips the others; `writes` depends on setup alone too, and the one
worker takes it after the widths, as the config lists it, so it comes after
every screen and a screen that fails never skips it. Each `pnpm measure`
needs a fresh `pnpm measure:seed`: setup refuses a business an earlier
run's writes changed (`untouched`).

| File | What it does |
|---|---|
| `playwright.config.ts` | The projects at the browser tests' widths (390, 820, 1440), and two web servers: the counter, and the build through `node` itself (not pnpm, so the recorder is in Next's process and not in a package manager's), with `NODE_OPTIONS=--experimental-strip-types --import ./measure/outbound.ts`, `DEMO_DOOR=off` and `NEXT_TELEMETRY_DISABLED=1`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` and `PUSH_TEST_ORIGIN` set empty, its output in `out/server.log`. The first time it is read it sets `MEASURE_RUN_ID`, which every worker and server inherits and every line of the run carries, and clears the last run's results. No trace, no video. |
| `supabase-counter.ts` | The counter: `node:http` on 127.0.0.1:3101 in front of 127.0.0.1:54321. One line of JSON a request (`CounterRecord`, its keys `RECORD_KEYS`, with the `delay` it took, and `answered`: false when no answer of Supabase reached it, the caller hanging up first or the connection failing, and the status is the counter's own 502) to `out/counter.jsonl` and in memory; `/__counter/state` (in flight, the last end, the delay), `/__counter/records?after=` and `/__counter/delay?ms=` (0 to 1,000: what it waits before forwarding each request, for the hosted passes, `delayOf`) for the harness, never counted. |
| `outbound.ts` | The outbound recorder, in the build's process: `undici:request:create`, `http.client.request.*` and `net.client.socket`, every origin to `out/outbound.jsonl` (loopback ones once), and its self-check at start, a fetch and a node:http request to a server of its own, which must both be heard. |
| `session.ts` | Part 3b: a session's access token for a read sent straight to the stack (`accessTokenOf`), its cookies as a request's header (`cookieHeader`), and every sign-in kept under the auth server's 120 verifications in 5 minutes across the run's projects (`signInWaitMs`, `SIGN_INS`: 110, by the times in `out/sign-ins.jsonl`). Sign-in without SMS (the plan's 1.6): `auth.admin.generateLink({ type: "recovery" })` with the local stack's secret key, then `verifyOtp` on an `@supabase/ssr` server client whose cookies are collected into a storage state, the business cookie with them. Refused for any login but the test business's and any URL but loopback, or when the cookie would take another name than the app reads. On the stack directly, never through the counter. |
| `run-env.ts` | The environment, checked by zod: the size, the samples, the run id, when the run began and its budget (`MEASURE_STARTED_AT`, `MEASURE_BUDGET_MINUTES`), the counter as the build's Supabase, the two keys. A refusal names the setting, never its value. The ports and the files under `out/`. |
| `run.ts` | What setup writes for the other projects (`out/run.json`: the seed's anchor, the months, who signs in, what the screens open and press), where the never-send checks start from, the findings, and the run's moment in Asia/Jerusalem. |
| `test.ts` | The specs' `test`: per project, the run's facts, the viewers signed in again (no session older than its project, none refreshed by two contexts), and the CPU benchmark of the project's browser, throttled too on the phone. `record` hands the reporter a part, before anything is asserted; `findingsTo` says where this test's loads keep their findings. |
| `collect.ts` | One load (`measureLoad`). Part 2a: a second init script (`vitalsInit`: LCP, layout shifts, long tasks, Event Timing, the press's first event), CDP's `Performance.getMetrics` (`cdpMetricsOf`), the 5 s after ready waited out on the throttled phone (`longTasksIn`), the cheaper phone at 6× (`PHONE_THROTTLE_6X`), a screen's own init script (`prepare`: the camera), and the interaction (`interact`): the held prefetches let go, the press, the frame its result shows (`shownNow`, never Playwright's first ask, which comes between frames), Event Timing's largest duration once the browser reported the press (`eventsSettled`, up to a second after that frame; none, no number, `eventMsOf`, and a note, `eventsNote`), the server actions what it opens sends answered before the context closes (`Interaction.actions`: the team group's read), its calls and the navigation's RSC (`isNavigationRsc`), a press that can't be made, or whose result never shows, a note (`notPressedNote`) that the screen's part reads back (`pressOf`); a press of two steps timed from its second (`timeFromNextPress`). Part 1b's: a fresh context from the viewer's session, non-loopback refused and `/chat-sync`, `/orders-sync` and link prefetches (`next-router-prefetch`, `next-router-segment-prefetch`) held until it is over, then aborted (`routeFor`), the phone's 4× CPU and Chrome's Slow 4G by CDP (`PHONE_THROTTLE`), the screen's server actions once it is up answered (`Ready.actions`), a quiet moment before and after. A load not ready by its timeout (`READY_TIMEOUT_MS`: 120 s, 180 s throttled) fails, and one whose document or navigation RSC, or Supabase on the counter, answers 500 or more while it waits fails at once (`failsTheLoad`, `failedBeforeReady`), each saying what it heard by then and the Supabase calls still unanswered (`heardBeforeReady`). What it records: server time from Navigation Timing (unthrottled samples only), the counter's calls in its window, its answers read through zod, the render's apart from those after the first action left (`splitAtAction`; by kind and side, bytes, rows from `Content-Range`, serial waves, the five slowest, auth calls apart, refreshes), the document gzip as sent and decoded, brotli at quality 5, split into markup and flight data with the messages constant apart (`messagesSpan`), JS, CSS and fonts from Resource Timing, DOM nodes and those hidden (`countTree`), ready time (`readyInit`, at the first frame React has committed the ready element, `fiberMounted`), a screenshot. Its findings (a request off this machine, a refresh, a sign-out, a 5xx, a page or console error, `hear`, during the write in `after` too) go to `out/findings.jsonl` as the load ends, a failed load's too, with its sign-out and the counter's refreshes and 5xx since it began: `findingsTo` is required, so no load can leave them out. `onGuardedPage` gives a page that isn't measured (the station's lock) the same route and listeners, and keeps its findings the same way. Part 2b: the silent cut from Content-Range (`silentCuts`: a whole page, `MAX_ROWS`, with no request for the next one, a hard failure, `counterFindings`) and the bytes of the functions that answer one jsonb (`wholeJsonOf`), a press's, the prefetches' and the syncs' cuts kept with them; a hosted pass's delay at the counter, put on before the load and taken off in its last `finally` (`delayMs`, `counterDelay`), and a load whose requests did not wait what its kind takes a finding (`delayFinding`); the load made due for refresh, whose refreshes are what it measures (`refreshes: "due"`); a check of the page before the press (`onLoad`) and after it (`after`, which gets the load's findings); the held prefetches let go and measured apart (`prefetch`, `measurePrefetches`); the chat's sync with its version moved and unchanged, sent beside the page (`sync`, `measureSync`): the screen's own poll when the load held one, else the list's poll for the version the moved answer brought (`listPollUrl`, `pollFrom`), since the list first asks 30 s after it opens; the statements' window of the load (`statements`: open once Supabase is quiet before the page, closed once its numbers are taken, before its checks, sync, prefetches and press). Its pure parts are unit-tested. Part 3a: `keepFindings` (a write sent by SQL keeps its findings as a load does), and `callsSince` and `syncCall` for the writes; a failed sync's error is its first line alone (`withoutCallLog`), never Playwright's call log with the cookie it sent. Fix F4: a read by keyset (each page `0-999` again) is no silent cut while each whole page has an ask of the same read after a row, asked after it (`pageKey`'s `after`: its `or=(clock_in.gt.…,id.gt.…)` and `clock_in=gte.…` set aside). |
| `agree.ts` | Part 2b: what each screen shows against the database (`AGREEMENTS`, by screen: the team's members, the pay rows, next week's shifts and people, the bell and the Home tab, everyone on a document, the procedure's recipients, the group's members, each shift's people on /lists/send), read in the page (`visibleIn`), its words parsed from the app's own messages (`pluralCount`, `templateNumber`), the database's numbers asked before the samples as postgres or as the viewer under RLS (`expectedOf`, `unreadAsViewer`), judged (`agreementOf`, every item of either side, so a shift missing from the page differs) and each difference a load's finding (`readAgreements`); the shifts /lists/send should show are the app's own window (`shiftsExpected`, with `upcomingShifts` of `@domain/lists`). |
| `statements.ts` | Part 2b: pg_stat_statements reset before each warm load and read once its numbers are taken (`statementsWindow`, `resetStatements`, `readStatements`), summed over the screen's warm loads, every role's but the run's own, the queries masked again (`maskQuery`), or why it can't be; and setup's facts of the database (`databaseFacts`: each API role's `statement_timeout`, whether the statements can be counted, `log_min_messages`). |
| `compare.ts` | Part 2b: `baseline.json` read (`readBaseline`) and this run as a baseline of its size (`baselineRunOf`); the comparison with the baseline of the same size (`compareRuns`: counts past ±5%, times past +20% and +50 ms on the same kind of runner, a phone's after the CPU benchmarks, this month's screens marked when the day differs; nothing when the two runs were seeded with another history, `historyDiffers`); the growth from the baseline's smaller size (`growthOf`, against `QUANTITY`, the screens Shabbat touches left out, the database's time only from a runner of the same kind, `otherRunner`, with the smaller size's commit and date); the first guesses against a run at 30 (`firstGuessesOf`). Part 3a: a write's counts as rows of its own (`writeRowsOf`, viewer `write`), never grown, its requests and waves left out when its window caught a chat sync past its own, which the conversation's timer sends by chance (`OWN_SYNCS`: the message from the screen always syncs once after its send, and that one counts as its own). |
| `baseline.json` | One run's numbers per size, changed only in a reviewed pull request (docs/measure.md, "קו הבסיס"); empty until a labelled run's own `out/baseline.json` is copied in: this PR's labelled run, before it merges. |
| `database-log.ts` | Part 2b, run by Node itself in the workflow after the measuring: the local Postgres container's log counted by kind (statement timeouts, memory, locks, the rest), its messages masked, never a statement or its details, beside the counter's answers of 500 or more by what was asked, its own 502s with no answer of Supabase apart (`answered`); a log with no lines, or a `log_min_messages` above `error` (read from `out/result.json`, `logLevelOf`, `errorsLogged`), is said to have no count, never zeros; `out/database-log.txt` and a Hebrew line for the job's page. |
| `screens.ts` | Every screen of the plan's 2.2, in its order (`SCREENS`): its viewer, path, ready element per width (`CONTENT` where no list grows with the team, or where its rows are no list's rows (the procedure's recipients, the activity log below 1280px): a page's own header title, sections and rows, which no loading skeleton draws), the server actions it sends once up, what it writes when it opens (`Opens`), its one interaction (`ScreenInteraction`: the press, and what shows once it is done), and its samples a width (`samplesOf`), with the estimate at 300 (`ESTIMATE_MS`, `runEstimate`) and each width's share of the run's budget (`deadlineFor`, `outOfTime`). `shapeTargets`: what the screens open and press, from the shape (next week's first day too, for the builder's check). Part 2b: `PASSES`, the ten screens whose desktop takes the hosted passes and the prefetch measure, as kinds of sample of their own (`delayOf`, with no press, `pressesIn`), and their estimates. |
| `screen-run.ts` | `measureScreen`: one screen at the project's width, its samples through `measureLoad`, the read mark put back after each, one `screen` part once all are in, with its press only where a sample measured it and otherwise why not; skipped when its width's time would not hold it, with a `skipped` part for its line and a reason that names it in Hebrew (`outOfTimeLine`). Part 2b: the checks' database numbers asked first, then the samples, each warm one in its own statements' window (the desktop's first with the checks, each read kept at once as an `agreements` part, so a later sample that fails can't lose them, the chat list's with its sync), and the statements summed; `measureRefresh`, the shift change's load on the desktop, on a session of its own made due for refresh (`withSessionDue` in `session.ts`), against every active member (`activeMembers`). |
| `put-back.ts` | The team group's read mark (`chat_reads`, and the chat line in the bell) as the seed left it, put back by SQL after every sample; whether the screen will send its read. |
| `app-words.ts` | The app's words the harness presses and reads, from messages/*.json, checked by zod. |
| `writes.ts` | Part 3a: the writes in their order with each one's estimate at 300 (`WRITES`, `writesEstimateMs`, `writeTimeoutMs`: its estimate and the 3 minutes a screen may overrun too), and their pure parts: the sample PDF padded to 150 KB (`paddedPdf`), the import's paste (`importPaste`, the block's numbers as typed), the messages' draft ids, the list's template, a plural message's button (`pluralPattern`) and a select's branch (`selectBranch`), the shifts to change (`shiftChanges`), the publish's lines checked (`mineMismatches`, `toldOnly`), the lines summed (`linesOf`), a write's findings (`writeFindings`: a line for a phone, a delivery, an SMS code, a deadlock, an action's body past 1 MB), the people's work from a slice (`wholeMinutes` at its pace, `capMinutes` apart, `wholeTaps`), the server's pids and memory (`serverPids`, `rssOfStatus`, `rssOfPs`). After its review: the documents' minute (`minuteWaits`, `DOCUMENTS_A_MINUTE`), the 31 payslips in turn over the staff (`inTurn`), a deadlock as postgres.js rejects one (`isDeadlock`), a business an earlier run changed (`rerunRefusal`), the first pass's shifts for the 40 ms pass (`changedShiftsFile`, `changedShiftsOf`), a write's notes by their keys (`noteOf`, `withBackground`, `syncNotesOf`). After the second review: every check's pass or fail as a pure function by its name (`passes`; setup's `untouchedCheck`), the ZIP's entries from its end record (`zipEntriesOf`, `zipFilesOf`: the files and the list beside them), the builder's shifts still short on the week on the screen (`shortOnScreen`), the write's own action by its words (`actionCarrying`), and a people's-work slice that writes and stops (`sliceError`: why on the page, a failure unless it had nothing to do, `NothingToDo`). |
| `writes.measure.ts` | The `writes` project: one test a write, in `WRITES`'s order, each skipped for time (`deadlineFor("writes")`, with its Hebrew reason) and timed out by its own estimate. Every page through `onGuardedPage`, its window on the counter from the press until quiet; the database read before and after as postgres (the lines touched since, by kind; what was made); the publish's database part in transactions rolled back; `send_chat_message` alone and five at once, each sender on a connection of its own, with `pg_stat_activity`'s lock waits beside and a deadlock counted as it rejects one; every action's body read as it goes (`actionGone`) and a refused one failing at once (`shownOrRefused`); the import's take-back waited for as it goes after its 8 s, and read in the database before the second import; the uploads through `storage.ts`; the ZIP fetched from the page, its entries read from its last record, the server's memory each second; then `/chat/documents` as the owner, one desktop load (`documents.office`). Each check is given its own of `passes`, and the payslips from the screen and the departments fail their test once their line is kept when they stopped for anything but nothing to do. Nothing is put back: the next seed and the clean take it away. |
| `storage.ts` | The local stack's Storage with its secret key, refused for any address but 127.0.0.1:54321 (`storageRefusal`): uploads (upserted) and removals, a bucket's names 500 at a time (`removalsOf`). |
| `part.ts` | Part 3b: the run's two parts (`PARTS`), each a job of its own per size in measure.yml with its own stack and seed, and the projects each runs (`PART_PROJECTS`, `inPart`), from `MEASURE_PART` (`partOf`). Light, so the config reads it. |
| `devices.ts` | Part 3b: the three devices at the browser tests' widths, the config's and the phone each worker punches with in the clock project. |
| `plans.ts` | Part 3b: the reads of the plan's 2.4 (`READS`), each described once as the app asks PostgREST (`queryOf`, `Query`), the app's own columns, filters and arguments pinned in plans.test.ts; the statement PostgREST sends for it in its shape (`sqlOf`, `pgrstWrap`: a function's call alone in the CTE, its order and page on the read of its rows), the paged reads' totals (`countOf`) and all the neighbour's own rows a read touches (`ownRowsOf`); the shape of a statement and how two differ (`shapeOf`, `outerReadOf`, `shapeDifferences`, `statementFor`), for the check against pg_stat_statements; EXPLAIN's JSON read (`explainedOf`, `examinedOf` with how far Postgres 17's rounding may move it, `returnedOf`, `buffersOf`, `helpersOf`), a role's timeout (`timeoutMs`), the app's last page (`lastPageOf`), and a read's bands (`planBands`). Pure. Fix F4: the pay window is the app's two reads now, the open ones before the span (`open`: Today's now to now) and what starts in it by keyset pages (`payFirst`, `payLast`: a page of `limit` 1000, the last after the row before it, `TableQuery.after`, `afterFilters`, never in `countOf`), where it was one read of `clock_in < to and (clock_in >= from or open)` by offset. |
| `explain.ts` | Part 3b: each read as its viewer under RLS, in a transaction rolled back (`rolledBackIn`) or a savepoint undone (`undoneIn`): the claims, then `set local role authenticated`, then EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) (`explainAs`); `track_functions` tried once (`trackFunctions`), the helpers' calls exact when it is allowed (the transaction's count after the read less its count before, `callsBetween`, since an undone savepoint keeps the reads' before it); what the reads point at (`readInputs`), a read's part (`planOf`); and the same reads printed by the CI database job at 30 (`planLinesAt`), never asserted, never stopping it. Fix F4: the pay window's last page starts after the row before it (`ReadInputs.cursors`, its `clock_in` as PostgREST writes it), read as postgres; `planLinesAt` hands each plan to the CI test (`onPlan`), which asserts the pay window's helper calls. |
| `db.measure.ts` | Part 3b's `database` project: every read of `READS` planned, asked of PostgREST as its viewer on the stack's API with their token (`askRest`), the statement PostgREST ran read from pg_stat_statements just after and its shape compared, PostgREST's own answer judged with it (`plansShape`, `plansShapeCheck` in plans.ts; a read its timeout stopped can't be compared), and as the neighbour's owner none of the test business's rows (`neighbourIsolated`). Nothing written. |
| `bursts.ts` | Part 3b: the loads at once (`BURSTS`) with their people (`burstPeople`: the plain workers first, so the person alone is a worker and at 300 the week's and the chat's 50 are workers), when each request goes (`spread`; the chat's `firstPollAt` and `nextPollAt`, 4 s after each answer as its screen asks), how long a request and a burst may take (`BURST_ANSWER_MS`, `burstWorstMs`; a stop told apart from a failure, `failureOf`), when a burst begins and who it signs in (`signInsFor`, `burstStart`), each answer read (a screen's 200 by what its HTML held, `pageHeld`; `answerKind`, `summaryOf`, `burstFindings`, every finding of a burst `findingsOfBurst`, its check `burstCheck`; its p90 over every request sent, `sentTimes`), the team group's poll as its screen asks it (`conversationPollUrl`, opened for each person within 30 s by `openingsOf`), the database's seconds (`activityOf`) and the band's number (`overAlone`). Pure. |
| `burst.measure.ts` | Part 3b's `bursts` project: the people signed in once, at the first burst that needs them, the wait under the auth server's limit in its timeout or the burst left out for it; each request stopped at 30 s; each burst as plain HTTP from Node to the app with their cookies, against the same request by one person alone, pg_stat_activity each second beside it; a 5xx or a screen that failed after its 200, a sign-out, a request with no answer, and a failed check a finding, never a failed test (which would restart the worker and sign the 100 in again). |
| `clock.ts` | Part 3b: who punches (`clockPeople`: the shape's punchers for the row, other workers for the one punch and the rush), the rush's lanes and arguments as packages/db/time-clock.ts passes them (`lanesOf`, `rushArgs`, `linesExpected`), a punch's moments read (`punchTimes`), the station's own asks left out of a punch's counts (`punchOwn`, `STATION_CALLS`), the queue at one gate (`queueOf`, the slowed phone's beside the row's), whether the row's next punch fits before its test's timeout (`rowHasRoom`), the checks (`clockPasses`) and the estimates (`CLOCK_MS`). Pure. |
| `clock.measure.ts` | Part 3b's `clock` project, last: the station paired in `beforeAll` and its page kept open (`openGuardedPage`), one punch on the slowed phone through `measureLoad`, the row each from a phone of their own (`onGuardedPage`), stopped and recorded from those it reached when the next punch might not fit before its timeout, and the rush from 10 connections (in with the station's code, out, in without one). Every punch stays, for the next seed's clean; setup refuses a business punched since its seed. |
| `budgets.ts` | The bands of the plan's 2.6 for what parts 1b and 2a measure (part 2a's: the press and the long tasks on the throttled phone, the heap, the navigation's RSC), each with its reason in Hebrew and English; `firstGuess` where no outside standard is behind it; `DERIVED`, the numbers read across loads (`dataBeyondMe`); `PAGE_METRICS`, the page's own numbers, the same at every width, judged once and counted at each. Part 2b's: the hosted estimate judged at 40 ms (`ROUND_TRIP_MS`), the arithmetic beside it, `/chat-sync`'s poll, the prefetches and pg_stat_statements' numbers reported, and the growth bands (`growthBandFor`) and `WELL_INSIDE` for the first guesses. Part 3a's `WRITE_BANDS`: each write's numbers a band reads (its time, its samples' median or p90, its action's body). Part 3b's: the punch (1.5 / 3 s), the row's share a person (a first guess, 3.5 / 7 s), the rush's p90 (300 ms / 1 s), each burst's p90 over one person alone (2 / 5 times, `p90OverAlone`), and `PLAN_BANDS` (a statement 50 / 250 ms, rows examined for each returned 1.5 / 10, the neighbour against all its own rows 2 / 10). |
| `result.ts` | The zod schemas of each part a test hands over and of `out/result.json`. Part 3a: a write's `measure` (`WriteMeasure`: what the answer carried apart from what it put up itself, `sentBytes`), the people's work (`WorkResult`), the cost's Storage lines in `Meta.seed.storage`. Part 3b: a read's plan (`PlanResult`, `Result.plans`), the times a write says apart (`WriteMeasure.apartMs`), and the run's part (`Result.run.part`). |
| `words.ts` | The report's words, Hebrew with an English twin (`words.test.ts` holds keys and placeholders equal). Not in messages/he.json, which rides on every page of the app. |
| `reporter.ts` | `out/result.json` and `out/summary.md`, also appended to the GitHub job's summary: one Hebrew line per screen (`lineOf`), its screenshots (linked in summary.md; named on GitHub's page, where a relative link leads nowhere, and the workflow adds the `measure-<size>-screens` link at its end), the checks, the actions, the cold load, and the full table (`metricRows`, each row with its band's reason in result.json) folded in `<details>`; a run that failed with no test failing (stopped before its first test, say) gets a line in `failed` saying so (`failedOf`). Part 2a: the derived rows (`derivedRows`: each screen's data less its viewer's /me), no line for a baseline's /me, the press under each line, the samples taken and the CPU benchmark (`benchLine`), and the list of what is שבור, the farthest past its line first (`brokenOf`); the page's own numbers judged at the widest width and counted in every width's verdict (`verdictsOf`), said "on every device"; where a press was not measured and why, under its line, and where a measured press had no Event Timing number (`unreportedPress`); the widths left out for time on the line, and the skipped screen named in Hebrew in `failed`. Part 2b: the sections "מול המסד" (`databaseLines`, with the checks not read and why), the hosted estimate (`hostedLines`), the prefetches (`prefetchLines`), the chat's sync (`syncLine`), the shift change against the hosted limit of refreshes (`refreshLine`), and the comparison, the growth and the first guesses (`comparisonLines`, from `compare.ts`); pg_stat_statements' calls and time a load (`statementRows`); this run as a baseline of its size in `out/baseline.json`. Part 3a: a line a write (`writeLine`: its time and band, its samples, calls, bytes, lines, what it made, memory, lock waits, its wait for "ביטול"), the people's work (`workLines`, with the shift change's refreshes), the cost's Storage lines (`costLines`), and a write left out for time in Hebrew (`writeOutOfTimeLine`). |
| `setup.measure.ts` | The guards again, the seed's file and month, the never-send start, the recorder's self-check, who signs in (the shape again from the seed's anchor), what the screens open and press (`targets`: the team's group from the database, the rest from the shape), the versions; the owner closes M-2 and M-1 on /clock/pay (the first load of that route is its cold one), and `readSnapshot` must read both; the owner locks a device as the clock station. |
| `pay.measure.ts` | /clock/pay (`PAY_SCREENS`): this month as the accountant at every width, last month on the tablet and the desktop, this month as the owner on the desktop, through `measureScreen`. |
| `screens.measure.ts` | The plan's screens 2 to 20, the swaps on the desktop, the other viewers' /me (`OTHER_SCREENS`), one test each, through `measureScreen`. |
| `never-send.measure.ts` | After the writes too. The checks that fail the run: no SMS code, no push, no origin off this machine, every load clean (`neverSendChecks` in `run.ts`, unit-tested), the guards once more, under a name of their own (`guardEnd`), so the page doesn't list setup's twice. |
| `*.test.ts` | Unit tests, in `pnpm check`. |

### Adding a screen

1. An entry in `SCREENS` (`screens.ts`), where the plan puts it: its viewer,
   path, ready element per width (the last row of the list that grows with
   the team, or `CONTENT`; under the chat's layout, never one the list of
   chats beside the page could draw, since it streams apart), the actions it
   sends once up, what it writes when it opens, and its interaction. A press
   that writes stays out: the writes are part 3a's, after every screen, so no
   screen changes what another reads.
2. What it writes when it opens, if anything new: a put-back in
   `put-back.ts`, run by `measureScreen` after every sample.
3. Its name and its press's in `words.ts` (both languages); any band it
   needs in `budgets.ts`, with its reason.
4. Its time: `screens.test.ts` holds the estimate at 300 inside the
   budget it reads from measure.yml (`MEASURE_BUDGET_MINUTES`, with the
   job's other minutes inside its `timeout-minutes`), so a screen that
   doesn't fit takes a sample from another or the budget grows, with a
   reason in measure.yml's comment.
