export const meta = {
  name: 'db-security-second-review',
  description: 'Second review of a database PR in parallel with CI: database, security and tests lenses, skeptic verify, fix',
  phases: [
    { title: 'Review', detail: 'database, security, tests' },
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
const DIFF = `\`git -C ${WT} diff origin/main...HEAD\` (PR #${A.pr}, branch ${A.branch}; read the full changed files, and the SQL they call: ${A.sql})`
const ABOUT = `${A.about} Its LOG entry is the newest in docs/agent/LOG.md (titled "${A.logTitle}"), and its PR body is on GitHub. CI runs pgTAP (pnpm db:test) against a fresh local database with all migrations and supabase/seed.sql; supabase/hosted-demo.sql runs only on the hosted dev project through the Migrate workflow's "demo" box. Read-only.`

const LENSES = [
  { key: 'database', agentType: 'database-reviewer', prompt: `Review ${DIFF} as a Postgres/Supabase expert. ${ABOUT}
${A.dbFocus} Also: SQL that fails at migration time or at call time, a lost $$, generated-types drift (database.types.ts vs what supabase gen types writes), and pgTAP that won't pass in CI (plan count, a fixture clashing with seed.sql, the one-staff rule memberships_one_staff_idx, an assertion depending on today's date or the time zone). Verify each against the code.` },
  { key: 'security', agentType: 'security-reviewer', prompt: `Review ${DIFF} for security and tenant isolation. ${ABOUT}
${A.secFocus} Also: grants, PostgREST exposure of public functions, the anon revoke, search_path and schema qualification, and no personal data or secrets logged. Verify each against the code.` },
  { key: 'tests', agentType: 'general-purpose', prompt: `You are a test engineer reviewing the tests in ${DIFF}. ${ABOUT}
${A.testFocus} Find tests that won't pass in CI, tests that pass without proving the claim, and claims in the PR body or LOG entry with no test behind them. Verify each against the code.` },
]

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
  LENSES,
  (l) => agent(l.prompt, { label: 'review:' + l.key, phase: 'Review', schema: FINDINGS_SCHEMA, agentType: l.agentType }),
  (r, l) => {
    const fs = (r && r.findings) || []
    log(`${l.key}: ${fs.length} findings`)
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of ${DIFF}. A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed second-review findings on PR #${A.pr}, branch ${A.branch}, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix. The migration is not applied anywhere yet, so edit it in place (no new migration); when editing SQL keep every $$ (count them before and after; a JS string replace turns $$ into $). Keep the pgTAP plan count right.
Working rules: work ONLY in ${WT}; never push, rebase or amend; never touch the main checkout or other worktrees. Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (never pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\`; both must pass. Never run pnpm build, Playwright, Docker or the database. Commit with a message whose subject starts "${A.subject} (after the second review" and whose body ends with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>, written to a file and passed with git commit -F. Add an "After the second review:" bullet to the PR's LOG entry, before its "Next:" line. Never read .env.local.
Return: the commit SHA, what you fixed per finding, and anything you left with why.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix', phase: 'Fix' })
return { confirmed, fixed }
