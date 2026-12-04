export const meta = {
  name: 'measure-fix-review',
  description: 'Review of the fix commit from the second review of a measuring-harness PR:regressions in the fixes, tests; skeptic verify; fix',
  phases: [
    { title: 'Review', detail: 'harness, security, tests' },
    { title: 'Verify', detail: 'try to refute each finding' },
    { title: 'Fix', detail: 'fix what survived' },
  ],
}

const A = args
const WT = A.wt
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'
const DIFF = A.range ? `\`git -C ${WT} diff ${A.range}\` (the fix commit on PR #${A.pr}, branch ${A.branch}: the second review's sixteen fixes; read each changed file whole, and the commit message with git log -1 9b2c68df; ${A.focus})` : `\`git -C ${WT} diff origin/main...HEAD\` (PR #${A.pr}, branch ${A.branch}; read the changed files whole, and docs/measure.md with the plan's sections they serve)`
const ABOUT = `${A.about} Its LOG entry is in docs/agent/LOG.md (titled "${A.logTitle}"), and its PR body is on GitHub (gh pr view ${A.pr} --repo SuyfooS/conceptapp-v2). The run happens only in GitHub Actions (.github/workflows/measure.yml, on the label "measure" or by hand) on ubuntu-latest with a local Supabase stack, or on a developer's machine; it must never reach a hosted project, never send an SMS, push or email, and its numbers decide whether the app is ready for a business of 300 people, so a number that is wrong or misleading is a real defect. Read-only: never run Playwright, a build, Docker or a database, never read .env.local, never print a secret.`

const LENSES = [
  { key: 'harness', agentType: 'general-purpose', prompt: `You are a senior engineer who builds performance harnesses with Playwright, Next.js production builds and GitHub Actions. Review ${DIFF}. ${ABOUT}
Find real defects: a step in measure.yml that fails on ubuntu-latest (the stack's start, \`supabase status -o env\` and the names it prints, the build pointed at the counter, ports, the seed's time, the teardown, the upload's paths, the timeout, concurrency cancelling a run it shouldn't), a Playwright project order or teardown that skips never-send or runs it before the other projects end, a number that measures something other than what the report says (server time, the counter's window catching another load's calls, rows from Content-Range, serial waves, gzip and brotli sizes, the flight data and messages split, ready time matching the wrong element or a hidden shape, the phone's throttling applied to the wrong samples), medians and p90 on 3 samples, a band compared in the wrong unit, a session that expires or is refreshed mid-run, a run that passes when a screen never rendered, and words in the report or docs that don't match the code. Check Next.js 16 behaviour against node_modules/next/dist/docs, as AGENTS.md asks. Verify each against the code with concrete inputs before reporting.` },
  { key: 'security', agentType: 'security-reviewer', prompt: `Review ${DIFF} for security and privacy. ${ABOUT}
Check: the workflow's trigger (pull_request labeled, workflow_dispatch) and what code it runs with what token, permissions and secrets, including a pull request from a fork; anything written to the job's log or summary or uploaded as an artifact that holds a cookie, a session, a token, a key (the local stack's keys included) or a person's data; the sign-in path (auth.admin.generateLink and verifyOtp with the secret key) and whether its refusals (test email domain, loopback URL, cookie name) can be bypassed or reached against a hosted project; whether never-send really fails the run on every way an SMS, push or email could leave (dev.sms_codes, push_state, deliveries, devices, outbound origins from the server process and the browser, service workers, a child process the recorder doesn't hear), and whether the outbound recorder can be silently off; the counter's redaction of the query; and anything that could let the run touch data outside the local stack.` },
  { key: 'tests', agentType: 'general-purpose', prompt: `You are a test engineer reviewing the tests in ${DIFF}. ${ABOUT}
CI runs the unit tests (pnpm check) on Linux with Node 22. Find tests that would flake or fail in CI (ports taken, servers left open, time zones and dates, timing, Windows paths assumed), tests that pass without proving the claim (a guard in tooling/measure-guards.test.ts or a check in the harness that can be removed with every test still green: try removing a few in your head against the test's assertions and say which survive), and missing tests for what the PR body and docs/measure.md promise (the never-send wiring, the redaction, the report's bands and words, the refusals in session.ts, the workflow's triggers and permissions).` },
]

const ACTIVE = A.lenses ? LENSES.filter((l) => A.lenses.includes(l.key)) : LENSES

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, file: { type: 'string' }, line: { type: 'number' },
    severity: { type: 'string', enum: ['high', 'medium', 'low'] },
    detail: { type: 'string' }, fix: { type: 'string' },
  }, required: ['title', 'file', 'severity', 'detail', 'fix'] } } },
  required: ['findings'],
}
const VERDICTS_SCHEMA = {
  type: 'object',
  properties: { verdicts: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, real: { type: 'boolean' }, reason: { type: 'string' },
    fix: { type: 'string' }, severity: { type: 'string', enum: ['high', 'medium', 'low'] },
  }, required: ['title', 'real', 'reason'] } } },
  required: ['verdicts'],
}

const reviewed = await pipeline(
  ACTIVE,
  (l) => agent(l.prompt, { label: 'review:' + l.key, phase: 'Review', schema: FINDINGS_SCHEMA, agentType: l.agentType }),
  (r, l) => {
    const fs = (r && r.findings) || []
    log(`${l.key}: ${fs.length} findings`)
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of ${DIFF}. A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only; never run Playwright, a build, Docker or a database.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed second-review findings on PR #${A.pr}, branch ${A.branch}, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix, and check each new test fails with its fix undone.
Working rules: work ONLY in ${WT}; never push, rebase or amend; never touch the main checkout or other worktrees. Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (never pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check --testTimeout=30000\`; both must pass (a tooling test that times out under load may be rerun alone). Never run pnpm build, Playwright, Docker or a database: the measuring run itself runs in CI on the label. No new npm package. Commit with a message whose subject starts "${A.subject} (${A.after || 'after the second review'}" and whose body ends with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>, written to a file and passed with git commit -F. Add an "${A.afterBullet || 'After the second review'}:" bullet at the end of the PR's LOG entry. Never read .env.local.
Return: the commit SHA, what you fixed per finding, and anything you left with why.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix', phase: 'Fix' })
return { confirmed, fixed }
