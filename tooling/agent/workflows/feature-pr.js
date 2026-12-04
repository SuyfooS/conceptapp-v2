export const meta = {
  name: 'feature-pr',
  description: 'One feature PR from a written plan: build, review from three lenses, verify, fix, final check, fix',
  phases: [
    { title: 'Build', detail: 'one agent builds the PR from the plan, with tests' },
    { title: 'Review', detail: 'three lenses' },
    { title: 'Verify', detail: 'try to refute each lens findings' },
    { title: 'Fix', detail: 'fix the confirmed findings' },
    { title: 'Check', detail: 'fresh eyes on the whole diff, then a last fix' },
  ],
}

const A = args
const WT = A.wt
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'

const RULES = `
Working rules (all of them hold):
- Work ONLY in the git worktree ${WT} (branch ${A.branch}, from origin/main ${A.base}). Never touch the main checkout or any other worktree, never push, never rebase or amend.
- Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (the corepack shim on PATH runs under Node 20; never run pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\` before you commit; both must pass. Never run \`pnpm build\`, \`pnpm dev\`, \`next start\`, Playwright or Docker: CI runs e2e and pgTAP.
- Commit with a message whose subject starts "${A.subject}" and whose body ends with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>. Write commit messages to a file and use \`git commit -F\`.
- CLAUDE.md holds (read it): every kind of business through templates and settings, layer rules (packages/domain imports no other layer and no framework), types and Zod, every user-facing string in messages/he.json with its English twin, plain Hebrew, the design system, three device shapes, accessibility as parts 1–9 did it.
- Never read .env.local or print secrets. Never send an SMS, a push or an email, or contact anyone. No new npm packages.${A.noMigration ? ' No database migration in this PR.' : ''}
- Bash heredocs halve backslashes: write scripts or long text with the Write tool.
`

const PLAN = `The plan is ${A.plan} (read it whole: what the manager sees, how people are chosen, data, settings, undo, tests, the PRs in order, defaults, risks, and the facts checked against the code). This PR is: ${A.scope}`

const BUILD = `You are building ConceptApp v2's "${A.title}".
${RULES}
${PLAN}
What to do:
1. Read the plan and the code it names. Check every fact the plan rests on against the code at HEAD; where the plan is wrong, follow the code and say so.
2. Build exactly this PR's scope, nothing from later PRs.
3. Tests as the plan's section 6 lists for this PR, and any the code needs; unit tests are the main proof for pure logic. Cover the edges named in the plan's risks.
4. Docs: what this PR's plan entry names (README of the package, ROADMAP, LOG). Add a newest-on-top entry to docs/agent/LOG.md (under the header and its line pointing at docs/agent/log/) titled "## ${A.date} · chat · ${A.logTitle}" in the style of the entries below it (what changed, tests, checked here and not run here, defaults applied to ask Orel).
5. lint:fix, check, commit. Return: the commit SHA, the files changed, what you decided where the plan left a choice or was wrong, and anything you could not do.`

const LENSES = [
  { key: 'correctness', agentType: 'general-purpose', prompt: `You are a senior engineer reviewing the change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`, and the full files). ${PLAN}
${A.correctnessLens}
Find real bugs: wrong results for concrete inputs, nondeterminism, edge cases the plan names that the code gets wrong, type holes, a layer rule broken, a behaviour change outside the scope, tests that pass without proving what they claim or that miss a named edge. Verify each against the code with concrete inputs. Read-only.` },
  { key: 'business', agentType: 'business-reviewer', prompt: `Review the change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`) through the business lens. ${PLAN}
${A.businessLens}
Report only real problems with a fix. Read-only.` },
  { key: A.thirdKey, agentType: A.thirdAgent, prompt: `Review the change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`, and the full files). ${PLAN}
${A.thirdLens}
Report only real problems with a fix, each verified against the code. Read-only.` },
]

const FINDINGS_SCHEMA = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, file: { type: 'string' }, line: { type: 'number' },
    severity: { type: 'string', enum: ['high', 'medium', 'low'] },
    detail: { type: 'string', description: 'what goes wrong, concretely, with the inputs and the result' },
    fix: { type: 'string' },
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

phase('Build')
const built = await agent(BUILD, { label: 'build ' + A.key, phase: 'Build' })
log('Built: ' + String(built).slice(0, 300))

const reviewed = await pipeline(
  LENSES,
  (l) => agent(l.prompt, { label: 'review:' + l.key, phase: 'Review', agentType: l.agentType, schema: FINDINGS_SCHEMA }),
  (r, l) => {
    const fs = (r && r.findings) || []
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`; read the real code and the plan ${A.plan}). A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed findings`)

let fixed = 'nothing to fix'
if (confirmed.length) {
  phase('Fix')
  fixed = await agent(`Fix these confirmed review findings on branch ${A.branch} in ${WT}. Apply the fix that holds once you re-read the code, and add or adjust the tests that prove it. If one is not real once you are in the code, say why and leave it. Prefer the smallest fix that holds.
${RULES}
Add an "After review:" bullet to this change's LOG.md entry (titled "${A.logTitle}"). Commit (a new commit). Return per finding what you did, and the commit SHA.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix review findings', phase: 'Fix' })
}

phase('Check')
const checked = await agent(`Fresh-eyes final check of branch ${A.branch} in ${WT} against origin/main (\`git -C ${WT} diff origin/main...HEAD\`, and the full files). ${PLAN}
Look for anything still wrong: a result that is wrong for a concrete input, an edge the plan names that fails, a rule of CLAUDE.md broken, a test that proves nothing, the docs (LOG entry true to the code). Verify each point against the code before reporting it. Read-only.`, { label: 'final check', phase: 'Check', schema: FINDINGS_SCHEMA })

const last = (checked && checked.findings) || []
let fixed2 = 'nothing to fix'
if (last.length) {
  fixed2 = await agent(`Fix these findings from the final check of branch ${A.branch} in ${WT}. Re-read the code first; if one is not real, say why and leave it. Add or adjust tests. Prefer the smallest fix that holds.
${RULES}
Add an "After the check:" bullet to this change's LOG.md entry (titled "${A.logTitle}"). Commit (a new commit). Return per finding what you did, and the commit SHA.

Findings:
${JSON.stringify(last, null, 2)}`, { label: 'fix check findings', phase: 'Check' })
}

return { built, confirmed, fixed, checked: last, fixed2 }
