export const meta = {
  name: 'pr-check-commit',
  description: 'Check one fix commit on an open PR: shared parts and callers, flows and tests; verify, fix',
  phases: [
    { title: 'Check', detail: 'two lenses on the commit' },
    { title: 'Verify', detail: 'try to refute' },
    { title: 'Fix', detail: 'fix what survived' },
  ],
}

const A = args
const WT = A.wt
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'
const DIFF = `\`git -C ${WT} diff ${A.from}..${A.to}\` (the commit that fixed the second review of PR #${A.pr}; its message and the LOG.md bullet "After the second review:" in this change's entry, titled "${A.logTitle}", say what it meant to do). Read the full files it touches, and \`git -C ${WT} diff origin/main...${A.to}\` for the whole PR.`

const LENSES = [
  { key: 'shared-parts', prompt: `Review ${DIFF}
${A.about}
Focus on what it changed in packages/ui and in shared helpers, and what that does to every other caller (grep each changed component and helper across app/ and packages/). Find real regressions: a caller whose behaviour changes when it shouldn't, a prop default that changes behaviour, state written during render or refs read in render that the React Compiler or StrictMode breaks, a timer cancelled that another path needed, /design entries missing or broken for a changed component, unit tests that no longer prove what they say. Verify each against the code. Read-only.` },
  { key: 'flows', prompt: `Review ${DIFF}
${A.about}
Focus on the screens' flows end to end as a phone screen-reader user, a keyboard user and a mouse or touch user would meet them, at 390, 820 and 1440 px (each screen draws three shapes): what is spoken and where the focus is after each action, whether the page scrolls, words said twice or never, focus taken from where the person put it or left on <body>, and the e2e tests: would they flake in CI's six shards (held routes, timers, polling assertions, shared demo state), do they prove the fix, do they leave demo data changed. Verify each against the code. Read-only.` },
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
  (l) => agent(l.prompt, { label: 'check:' + l.key, phase: 'Check', schema: FINDINGS_SCHEMA }),
  (r, l) => {
    const fs = (r && r.findings) || []
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} check of ${DIFF} A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed findings from the check of commit ${A.to} on PR #${A.pr}, branch ${A.branch}, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix.
Rules: work only in ${WT}; never touch the main checkout or another worktree (other agents work in sibling worktrees); never push, rebase or amend. Commands in Git Bash: \`${NODE}\` then \`cd ${WT}\`, check \`node -v\` is v22, run pnpm as \`${PNPM} ...\` (never install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\`; both must pass. Never run pnpm build, pnpm dev, next start, Playwright or Docker. Every user-facing string in messages/he.json with its English twin in en.json; plain Hebrew, no exclamation marks; logical utilities only; tokens only; a changed packages/ui component on /design; e2e specs import from "./test". Bash heredocs halve backslashes: write long text with the Write tool. Add an "After the third check:" bullet to this change's LOG.md entry (titled "${A.logTitle}"), before its "Next:" line if it has one. Commit (a new commit) with a subject starting "${A.subject} (after the third check: " and the body ending with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (write the message to a file, git commit -F). Return per finding what you did and the commit SHA.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix third check', phase: 'Fix' })

return { confirmed, fixed }
