export const meta = {
  name: 'pr-second-review',
  description: 'Second review of an open PR in parallel with CI: three fresh lenses, skeptic verify, fix',
  phases: [
    { title: 'Review', detail: 'correctness, screen reader, tests' },
    { title: 'Verify', detail: 'try to refute each lens findings' },
    { title: 'Fix', detail: 'fix what survived' },
  ],
}

const A = args
const WT = A.wt
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'
const DIFF = `\`git -C ${WT} diff origin/main...HEAD\` (PR #${A.pr}, branch ${A.branch}; read the full changed files too, and the shared parts they use in packages/ui: announcer-store.ts, announcer.tsx, focus-after.ts, use-focus-after.ts, undo-row.tsx, status-toast.tsx, sheet.tsx)`
const ABOUT = `${A.about} Its LOG entry is the newest in docs/agent/LOG.md (titled "${A.logTitle}"), and its PR body is on GitHub.`

const LENSES = [
  { key: 'correctness', prompt: `You are a senior React 19 / Next.js 16 engineer reviewing ${DIFF}. ${ABOUT}
Find real bugs: state or refs written during render that break the React Compiler's rules or StrictMode, layout vs passive effect ordering assumptions that don't hold, effects that run on unrelated renders (a router.refresh, an <Activity> shown again, a locale change), a held write (an undo's wait) that no longer commits on pagehide or commits twice, a timer paused and never resumed, a change to a shared part in packages/ui that changes behaviour for its other callers (grep every caller), regressions in the screens' normal use, server/client boundary mistakes, hydration mismatches. Verify each against the code before reporting. Read-only.` },
  { key: 'screen-reader', prompt: `You are an accessibility specialist (VoiceOver iOS, TalkBack, NVDA/JAWS with Chrome, WCAG 2.2 AA) reviewing ${DIFF}. ${ABOUT}
Find what a real screen reader or keyboard user would still hit: words said twice or not at all (the announcer's politeness and its 250 ms same-words window, a toast or live region plus an announcement, a description read on focus plus an announcement), focus moved when the person didn't act or off a control they moved to, focus left on <body>, focus moved to something scrolled off or hidden at that device size, a Radix sheet's returnFocus or onCloseAutoFocus fighting the change, a difference between the phone, tablet and desktop shapes (each screen renders three), an aria attribute pointing at nothing. Verify each against the code before reporting. Read-only.` },
  { key: 'tests', prompt: `You are a test engineer reviewing the tests in ${DIFF}. ${ABOUT}
CI runs the e2e at 390, 820 and 1440 px in six shards against pnpm build and a local Supabase (e2e/test.ts fixture). Find tests that would flake (timing against the announcer window or toast timers, a route held with page.route and never released, focus checked without a polling assertion, parallel tests sharing a demo person or business state), tests that pass without proving the fix, tests that change demo data without putting it back or that leave history rows or notifications for demo staff, a missing assertion for something the PR claims. Verify each against the code before reporting. Read-only.` },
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
  (l) => agent(l.prompt, { label: 'review:' + l.key, phase: 'Review', schema: FINDINGS_SCHEMA }),
  (r, l) => {
    const fs = (r && r.findings) || []
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of ${DIFF}. A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed second-review findings on PR #${A.pr}, branch ${A.branch}, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix.
Rules: work only in ${WT}; never touch the main checkout or another worktree (other agents work in sibling worktrees); never push, rebase or amend. Commands in Git Bash: \`${NODE}\` then \`cd ${WT}\`, check \`node -v\` is v22, run pnpm as \`${PNPM} ...\` (the corepack shim runs under Node 20; never install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\`; both must pass. Never run pnpm build, pnpm dev, next start, Playwright or Docker. Every user-facing string in messages/he.json with its English twin in en.json; plain Hebrew, no exclamation marks; logical utilities only; tokens only; a changed packages/ui component on /design; e2e specs import from "./test". Bash heredocs halve backslashes: write long text with the Write tool. Add an "After the second review:" bullet to this change's LOG.md entry (titled "${A.logTitle}"), before its "Next:" line if it has one. Commit (a new commit) with a subject starting "${A.subject} (after the second review: " and the body ending with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com> (write the message to a file, git commit -F). Return per finding what you did and the commit SHA.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix second review', phase: 'Fix' })

return { confirmed, fixed }
