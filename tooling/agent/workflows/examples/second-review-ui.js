export const meta = {
  name: 'f3-second-review',
  description: 'Second review of PR #316 (fix F3, the pay screen drawn once from a compact pack): correctness, design and tests lenses, skeptic verify, fix',
  phases: [
    { title: 'Review', detail: 'correctness, design, tests' },
    { title: 'Verify', detail: 'try to refute each finding' },
    { title: 'Fix', detail: 'fix what survived' },
  ],
}

const WT = (typeof args === 'object' && args && args.wt) || '.' // the PR's worktree
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'
const DIFF = `\`git -C ${WT} diff origin/main...HEAD\` (PR #316, branch clock/pay-pack; read the full changed files: app/(app)/clock/pay/pay-pack.ts, pay-people.tsx, pay-view.tsx, packages/ui/list-row.tsx, measure/*, e2e/payroll.spec.ts, e2e/design.spec.ts, and what they call)`
const ABOUT = `This PR is fix F3 from the 300-person measuring: /clock/pay drew every person six times (phone list, tablet list, desktop table, each in markup and RSC flight) and sent every person's two day arrays to the desktop table. Now one client island (pay-people.tsx) draws the phone and tablet's shared list and the desktop table from one compact pack (pay-pack.ts: positional arrays, unpacked once, nothing recomputed in the browser). On a tablet a tap shows the person beside the list with pushState (no request), the chosen person read from the address with useSearchParams; rows are memoized (PayRow = memo(ListRow)) with presses made once for the month; ListRow gained onNavigate. Measured at 300: 7.2 MB to 2.9 MB, tablet tap 4.4 s to 33 ms. A three-lens review and a final check already ran; their findings are fixed (docs/agent/LOG.md's F3 entry lists them). CI runs e2e at 390/820/1440. Read-only.`

const LENSES = [
  { key: 'correctness', agentType: 'general-purpose', prompt: `You are a senior engineer reviewing ${DIFF}. ${ABOUT}
This is payroll. Find real defects: any PayPerson field that differs after pack and unpack (totals, minutes, buckets, wage spans, segments, holiday pay, remarks, absences, corrections, owner-only waiting shifts, open shifts, overnight shifts, dates outside the month, null wage or rates, Hebrew, quotes, backslashes in notes), a React key collision, a hydration mismatch between server and client in the lists or table, the tablet showing a person other than the one the address names (Back, Forward, a month change, returning from a person's page, a refresh after closing the month), a phone row that no longer opens the person's page, ctrl or middle click no longer opening a new tab, memo(ListRow) going stale (a row keeping an old press, title or current), and anything in pay.ts or the access path that changed. Check Next.js 16's Link onNavigate, useSearchParams and pushState against node_modules/next/dist/docs. Verify each with concrete inputs.` },
  { key: 'design', agentType: 'design-reviewer', prompt: `Review ${DIFF} at 390, 820 and 1440 against CLAUDE.md's UI rules and the approved design target. ${ABOUT}
Phone and tablet now share one list's markup (switched by CSS, the tablet adding its column), which is a default Orel will confirm. Check: nothing a person sees changed at 20-40 people except the tablet tap being instant; the current-row bar and aria-current on the tablet; focus after a tablet tap and Escape in the desktop sheet; screen readers hear which person is shown; touch targets; RTL logical utilities; tokens only; no new copy; reduced motion; ListRow's onNavigate documented in packages/ui. Report only real problems with a fix.` },
  { key: 'tests', agentType: 'general-purpose', prompt: `You are a test engineer reviewing the tests in ${DIFF}. ${ABOUT}
Find tests that pass without proving their claim (a round trip that would also pass with a field dropped on both sides, a type-level check that doesn't fail when the domain gains a field, an e2e assertion that would pass on the old page), e2e steps that are flaky at 820 (hydration timing before the tap, pushState and useSearchParams), measure tests that pin the wrong selector, and claims in the PR body or the LOG entry with no test behind them (the memoized rows, no request on a tablet tap, Back and Forward). Verify each against the code.` },
]

const FINDINGS = {
  type: 'object',
  properties: { findings: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, file: { type: 'string' }, line: { type: 'number' },
    severity: { type: 'string', enum: ['high', 'medium', 'low'] },
    detail: { type: 'string' }, fix: { type: 'string' },
  }, required: ['title', 'file', 'severity', 'detail', 'fix'] } } },
  required: ['findings'],
}
const VERDICTS = {
  type: 'object',
  properties: { verdicts: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' }, real: { type: 'boolean' }, reason: { type: 'string' },
    fix: { type: 'string' }, severity: { type: 'string', enum: ['high', 'medium', 'low'] },
  }, required: ['title', 'real', 'reason'] } } },
  required: ['verdicts'],
}

const reviewed = await pipeline(
  LENSES,
  (l) => agent(l.prompt, { label: 'review:' + l.key, phase: 'Review', schema: FINDINGS, agentType: l.agentType }),
  (r, l) => {
    const fs = (r && r.findings) || []
    log(`${l.key}: ${fs.length} findings`)
    if (!fs.length) return { lens: l.key, confirmed: [] }
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of ${DIFF}. A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed second-review findings on PR #316, branch clock/pay-pack, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix.
Working rules: work ONLY in ${WT}; never push, rebase or amend; never touch the main checkout or other worktrees. Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (never pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check --maxWorkers=8\`; both must pass. Never run pnpm build, Playwright, Docker or the database. Commit with a message whose subject starts "Pay: everyone drawn once, from one compact copy (fix F3) (after the second review" and whose body ends with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>, written to a file and passed with git commit -F. Add an "After the second review:" bullet to the F3 LOG entry in docs/agent/LOG.md, before its "Next:" line. Never read .env.local.
Return: the commit SHA, what you fixed per finding, and anything you left with why.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix', phase: 'Fix' })
return { confirmed, fixed }