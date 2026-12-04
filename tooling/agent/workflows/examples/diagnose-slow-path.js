export const meta = {
  name: 'diagnose-chat-sync-300',
  description: 'Find why the team group chat sync costs about 1 s per sync at 300 people, from three angles, then judge one root cause and a fix plan',
  phases: [
    { title: 'Diagnose', detail: 'SQL cost, request path, harness evidence' },
    { title: 'Refute', detail: 'skeptic per diagnosis' },
    { title: 'Judge', detail: 'one root cause and a fix plan' },
  ],
}

const REPO = (typeof args === 'object' && args && args.repo) || '.' // the main checkout's path
const FACTS = `Facts from the measuring (part 3b, the clock job at 300 people, runs 46384613627 and 46396373227 on main's code plus fix F2; F4 #313 and F2 #314 are merged; main is ${'c35bf1aa'}):
- Burst "50 people in the team group ask whether there is anything new 4 s after each answer, as the screen does, for 2 minutes": 363 syncs sent, 87 not answered properly within 30 s (all 5xx from /chat-sync), median 11.1 s, p90 16.6 s. One person ALONE gets the answer in about 1.0-1.2 s at 300. At 30 people (29 pollers available) the same burst is fine: 844 syncs, median 126 ms, p90 138 ms, one person alone 124 ms.
- 1,737 Supabase requests for 363 syncs (about 4.8 a sync). Supabase answers of 500+: 94, all 504: 24 rpc:chat_page, 21 rpc:chat_stamp, 21 rpc:chat_version, 15 table:memberships, 13 table:view_sessions.
- The database's own log: 0 statements past their timeout, 0 cancelled, 0 lock timeouts or deadlocks. Peak connections 17; statements running at once at peak 10; statements waiting 0; waiting on locks 0; statements running at the median second: 10. statement_timeout is 8 s for authenticated. So a 504 is very likely PostgREST timing out acquiring a pool connection (local pool 10), i.e. DB time per sync is the limit, not locks.
- EXPLAIN ANALYZE as the viewer at 300 (warm cache): chat_version as the scheduling manager 7 ms (861 blocks, 123 helper calls), as a worker 5 ms (116 helper calls); "who read the last announcement" 3 ms (299 rows, 335 helper calls). chat_page and chat_stamp are NOT in the harness's EXPLAIN list, so their cost at 300 is unmeasured.
- So something in one sync costs about 1 s of database time at 300 (vs about 0.1 s at 30), and 12 syncs a second need more than 10 connections.
Code: app/chat-sync/route.ts (+route.test.ts), packages/db/chat.ts (chatStamp ~line 304, chatPage ~474, chatVersion ~821), the session read (packages/db/session.ts getCurrentMember: memberships, view_sessions), the chat migrations (supabase/migrations/20261111000200_chat.sql, 20261111000500_chat_files.sql and any later migration that redefines chat functions, policies or indexes: grep all of supabase/migrations), the measuring harness (measure/: the burst in measure/bursts* or wherever 'chat' polling is, the test business shape in measure/scale or shape.ts and sql/*.sql for how many messages, members, reads and pinned announcements the team group has at 300), and docs/measure.md. Read-only: never edit files, never run builds, Docker or the database. Read the code at ${REPO} (main).`

const DIAG = {
  type: 'object',
  properties: {
    cause: { type: 'string', description: 'the root cause in one paragraph, with the exact statement or code path' },
    evidence: { type: 'array', items: { type: 'string' }, description: 'file:line references and the reasoning or numbers behind each' },
    costEstimate: { type: 'string', description: 'estimated rows scanned / helper calls / time of the expensive part at 300 vs 30' },
    fix: { type: 'string', description: 'the smallest fix that holds, with what changes in SQL and code' },
    verify: { type: 'string', description: 'how to prove it: tests, and what the measuring should show before and after' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['cause', 'evidence', 'costEstimate', 'fix', 'verify', 'confidence'],
}
const REFUTE = {
  type: 'object',
  properties: {
    holds: { type: 'boolean' },
    reason: { type: 'string' },
    corrections: { type: 'string' },
  },
  required: ['holds', 'reason'],
}

const ANGLES = [
  { key: 'sql', prompt: `You are a Postgres performance expert. ${FACTS}

Angle: the SQL. Find the latest definition of every function and policy one /chat-sync touches (chat_version, chat_stamp, chat_page, and the RLS policies and helpers on every table they read: messages, conversations, members, reads/receipts, pins, attachments, whatever they are called here; security invoker or definer; any 'alter policy' or later 'create or replace'). With the team group's shape at 300 (read the harness's seed to get how many members, messages, reads and announcements it has), estimate for each statement how many rows it scans and how many helper calls it makes per call, and which index it uses (list the indexes from the migrations). Rank them. Which one costs about 1 s at 300 and about 0.1 s at 30, and why does it grow with the business (per member? per message? per read receipt? a policy helper per row?)` },
  { key: 'path', prompt: `You are a senior Next.js and Supabase engineer. ${FACTS}

Angle: the request path. Read app/chat-sync/route.ts and everything it calls. List every Supabase request one sync makes, in order, which run in parallel and which in sequence, which repeat the session's reads (memberships, view_sessions), and which run even when nothing has changed since the last poll (the screen polls every 4 s; a poll with nothing new should cost one cheap read). How does the screen call it (the client poller: find it), what does it send (a version or stamp it already has?), and does the route short-circuit when the version is unchanged? Which requests could be dropped or merged without changing what the screen shows? Estimate which part of the about 1 s alone at 300 is which request.` },
  { key: 'harness', prompt: `You are a load-testing engineer. ${FACTS}

Angle: the evidence and the harness. Read the measuring harness's burst code for the team-group poll (how 50 pollers are chosen, what each request is, the 30 s deadline, the backoff), how the test business at 300 is built (team group size, messages a day, months of history, read receipts, pinned announcements, attachments), and how the 30-person business differs. Check that the burst models the real screen (compare with the app's own poller). From the numbers (1,737 requests for 363 syncs; 10 statements running at the median second; 0 waiting; 504s spread across chat_page, chat_stamp, chat_version, memberships, view_sessions), work out the database time per sync and per request kind, and whether the bottleneck is PostgREST's pool (local 10; hosted Supabase's pool for this plan) or one slow statement. Say which reads the harness should EXPLAIN (as the team group's viewer) so a fix PR shows before and after, and where in measure/ that list is.` },
]

phase('Diagnose')
const results = await pipeline(
  ANGLES,
  (a) => agent(a.prompt, { label: 'diagnose:' + a.key, phase: 'Diagnose', schema: DIAG }),
  (d, a) => d && agent(`Try to REFUTE this diagnosis of why the team group's chat sync costs about 1 s a sync at 300 people. Read the code it cites at ${REPO} and check each claim (the statement really runs on every sync, the row and helper counts, the index, the growth with business size). Default to holds=false if a key claim is wrong or unsupported; give corrections. Read-only.\n\n${FACTS}\n\nDiagnosis (${a.key}):\n${JSON.stringify(d, null, 2)}`,
    { label: 'refute:' + a.key, phase: 'Refute', schema: REFUTE }).then((r) => ({ angle: a.key, diagnosis: d, refute: r })),
)
const usable = results.filter(Boolean)
log(usable.map((u) => `${u.angle}: ${u.diagnosis.confidence}, holds=${u.refute && u.refute.holds}`).join('; '))

phase('Judge')
const plan = await agent(`You are the lead engineer. Three independent diagnoses of why ConceptApp's team-group chat sync costs about 1 s a sync at 300 people (and so 504s under 50 pollers) came back, each with a skeptic's verdict. ${FACTS}

Read the code yourself where they disagree. Then write the fix plan for ONE PR, in English, as a markdown document for a build agent:
1. Root cause, with file:line and the numbers (what grows with the business, and why).
2. The fix: SQL (a migration: new or replaced functions, indexes, policies; RLS semantics unchanged, tenant isolation unchanged, security definer only with an empty search_path and the caller checked, grants to authenticated only) and code (route, packages/db, the client poller if needed), the smallest that makes one sync cheap at 300 and a poll with nothing new cost one cheap read. What the screen shows must not change.
3. Tests: pgTAP (exactness against the current behaviour for several viewers, isolation, the one-staff rule memberships_one_staff_idx in fixtures), unit tests, and route tests.
4. Measuring: which reads to add to the harness's EXPLAIN list as the team group's viewer (exact place in measure/), and what the labelled run should show before and after (the burst's p90 and 5xx, one person alone, the new reads' rows and helper calls). Name a CI database-job assertion if one fits, as F4 and F2 did.
5. Risks and what not to touch.
Be concrete. If the diagnoses can't settle the cause without a measurement, say so and make the PR's first commit add the measurement, with the fix after it.

Diagnoses:
${JSON.stringify(usable, null, 2)}`, { label: 'judge', phase: 'Judge' })
return { diagnoses: usable, plan }