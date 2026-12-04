export const meta = {
  name: 'a11y-screen-pr',
  description: 'One per-screen accessibility PR: build the findings, review from three lenses, verify, fix, final check, fix',
  phases: [
    { title: 'Build', detail: 'one agent builds the findings with tests' },
    { title: 'Review', detail: 'screen reader, design, correctness and tests' },
    { title: 'Verify', detail: 'try to refute each lens findings' },
    { title: 'Fix', detail: 'fix the confirmed findings' },
    { title: 'Check', detail: 'fresh eyes on the whole diff, then a last fix' },
  ],
}

const A = args
const WT = A.wt
const S = (typeof args === 'object' && args && args.notesDir) || '.agent-notes' // where its notes and findings files go (outside the repo or git-ignored)
// A shell line that puts Node 22 first on PATH (args.nodeSetup), when the machine's own Node is older; see tooling/agent/README.md.
const NODE = (typeof args === 'object' && args && args.nodeSetup) || 'node -v'
// How pnpm is run (args.pnpm), e.g. through corepack on Windows; see tooling/agent/README.md.
const PNPM = (typeof args === 'object' && args && args.pnpm) || 'pnpm'

const RULES = `
Working rules (all of them hold):
- Work ONLY in the git worktree ${WT} (branch ${A.branch}, from origin/main ${A.base}). Never touch the main checkout or any other worktree (another agent is working in a sibling worktree on another accessibility PR at the same time), never push, never rebase or amend.
- Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (the corepack shim on PATH runs under Node 20 and breaks the install; never run pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\` (Biome + typecheck + unit tests) before you commit; both must pass. Never run \`pnpm build\`, \`pnpm dev\`, \`next start\`, Playwright or Docker: CI runs e2e and pgTAP.
- Commit with a message whose subject starts "${A.subject}" and whose body ends with the line: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>. Write commit messages to a file and use \`git commit -F\`.
- CLAUDE.md rules: every user-facing string in messages/he.json with its English twin in messages/en.json (same keys, same {placeholders}, ICU plurals for counts); Hebrew copy in plain words, no exclamation marks; logical utilities only; colour only through tokens; a new or changed packages/ui component appears on /design (app/design/gallery*.tsx) in the same change; specs in e2e/ import test/expect from "./test".
- Never read .env.local or print secrets. Never send an SMS, a push or an email, or contact anyone. No new npm packages. No database migration in this PR.
- Bash heredocs halve backslashes: write scripts or long text with the Write tool.
`

const SHARED = `
Shared parts already on main, to use and not re-invent (read them first): packages/ui/announcer-store.ts and announcer.tsx (announce(), with its 250 ms same-words window), packages/ui/focus-after.ts (focusFirst with onlyIfLost, focusLost, onScreen, arrived, landOnTitle) and packages/ui/use-focus-after.ts (useFocusWhenGone and friends), packages/ui/undo-wait.ts and use-undo-wait.ts, packages/ui/undo-row.tsx (autoFocus, onWaitingChange, focusAfter, describedby), packages/ui/status-toast.tsx (focusAction waits for any input), Sheet's returnFocus, ListRow busy. #246 (sign-in) is the most recent example of how they are wired into screens and tested: read app/(auth)/step-results.ts, code-field.tsx and e2e/announcer.ts (helpers for reading the announcer in e2e, including pastSameWords).
The full findings are in ${S}/a11y-findings.md (sections ${A.sections}); the plan for the per-screen PRs is ${S}/a11y-shared-plan.md section 8 ("${A.area}"). Line numbers there may have moved: re-read the files.
`

const FINDINGS = `
This PR fixes these findings (the rest of the "${A.area}" area is in a sibling PR or already merged, leave it alone):
${A.findings}
`

const BUILD = `You are building ConceptApp v2's "${A.title}" change.
${RULES}
${SHARED}
${FINDINGS}
What to do:
1. Read the screens and components named in the findings, the shared parts, and the e2e specs that already cover these screens (grep e2e/ for the routes and button words). Read how the demo data reaches each state in e2e (the demo restaurant, e2e/session.ts, the design twins under app/design/shell).
2. Build every finding. Keep the visual design the same unless a finding asks for visible words. Don't change what server actions return or any SQL.
3. Tests: unit tests for pure logic; e2e additions in the existing specs (or a new one) for what only a browser decides: where the focus is after each action (polling assertions, toBeFocused), what the announcer says (e2e/announcer.ts), aria attributes. Use the design twins where the real flow needs data the demo can't give without side effects. Tests must not leave history rows or send notifications to demo staff beyond what existing specs already do; follow how existing specs reset what they change. e2e can't run here, so write them carefully against the real DOM you read in code.
4. Docs: docs/ROADMAP.md known issue 105 lists what's left per screen; remove exactly this PR's items (${A.roadmapItems}) from the "${A.roadmapGroup} (...)" group, and the whole group if it becomes empty, keeping the sentence grammatical. Add a newest-on-top entry to docs/agent/LOG.md titled "## 2026-11-24 · chat · ${A.logTitle}" in the style of the entries below it (what changed, tests, checked here and not run here, defaults applied to ask Orel).
5. lint:fix, check, commit. Return: the commit SHA, the files changed, what you decided where the findings left a choice, and anything you could not do.`

const LENSES = [
  { key: 'screen-reader', agentType: 'general-purpose', prompt: `You are an adversarial accessibility reviewer with deep knowledge of VoiceOver (iOS Safari), TalkBack (Android Chrome) and NVDA/JAWS with Chrome, of ARIA live regions, Radix Dialog focus handling (FocusScope, onCloseAutoFocus, returnFocus), focus management in React 19 / Next.js 16 (server actions, router.refresh redrawing a subtree, keys remounting, effects after commit, disabled buttons dropping focus, <Activity>), and of Playwright assertions. Review the change on branch ${A.branch} in ${WT}: \`git -C ${WT} diff origin/main...HEAD\` (read the full files too). Find real defects: words never said or said twice (announce() plus a toast or a live region or a description saying the same, the same-words window), focus moved when the person didn't act or off a control they moved to, focus left on <body> after a removal, a returnFocus target that the refresh replaced, an effect that refocuses on every render or on Activity show, aria-describedby to an id not in the DOM, a phone/tablet/desktop shape left out (each screen renders three shapes), e2e tests that would flake or pass without proving the fix. Verify each against the code. Read-only.
${FINDINGS}` },
  { key: 'design', agentType: 'design-reviewer', prompt: `Review the UI change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`) against CLAUDE.md's UI rules, words rules (he/en parity, plain Hebrew, no exclamation marks, ICU plurals), the gallery rule for packages/ui changes, and the three device shapes (390, 820, 1440). It is an accessibility change; the visual design should stay the same except where a finding adds visible words. Report only real defects with a fix. Read-only.
${FINDINGS}` },
  { key: 'correctness', agentType: 'general-purpose', prompt: `You are a senior React 19 / Next.js 16 engineer and test engineer reviewing the change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`, and the full files). Find real bugs: state or refs written during render that break the React Compiler's rules or StrictMode, effects running on unrelated renders, a held write (undo wait) that no longer commits on pagehide or that commits twice, a timer paused and never resumed, a regression in the screens' normal use (giving, taking, approving, building, saving, publishing as before), server/client boundary mistakes, hydration mismatches, and tests: flaky timing (announcer window, held routes, toast timers, CI's six shards in parallel sharing demo people), tests that pass without proving the fix, tests that change demo data without putting it back. Verify each against the code. Read-only.
${FINDINGS}` },
]
if (A.security) LENSES.push({ key: 'security', agentType: 'security-reviewer', prompt: `Review the change on branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`) for security and privacy. ${A.security} Report only real defects with a fix. Read-only.
${FINDINGS}` })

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
    fix: { type: 'string', description: 'the fix to apply if real, refined' },
    severity: { type: 'string', enum: ['high', 'medium', 'low'] },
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
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of branch ${A.branch} in ${WT} (\`git -C ${WT} diff origin/main...HEAD\`; read the real code, the browsers' and screen readers' documented behaviour, and the tests). A finding is real only if you can point at the code path that produces the failure. Default to real=false when unsure. Read-only.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)

const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed findings`)

let fixed = 'nothing to fix'
if (confirmed.length) {
  phase('Fix')
  fixed = await agent(`Fix these confirmed review findings on branch ${A.branch} in ${WT}. Apply the fix that holds once you re-read the code, and add or adjust the tests that prove it. If one turns out not to be real once you are in the code, say why and leave it. Prefer the smallest fix that holds.
${RULES}
Add an "After review:" bullet to this change's LOG.md entry (the one titled "${A.logTitle}"), before its "Next:" line if it has one. Commit (a new commit, never amend). Return per finding what you did, and the commit SHA.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix review findings', phase: 'Fix' })
}

phase('Check')
const checked = await agent(`Fresh-eyes final check of branch ${A.branch} in ${WT} against origin/main (\`git -C ${WT} diff origin/main...HEAD\`, and the full files). Look for anything still wrong: a fix that doesn't do what its finding needs in a real browser and screen reader, a regression in the screens' normal use, words doubled or missing, focus taken from where the person put it or left on <body>, a test that proves nothing or would flake, he/en parity, the gallery, the docs (LOG entry true to the code, ROADMAP known issue 105). Verify each point against the code before reporting it. Read-only.
${FINDINGS}`, { label: 'final check', phase: 'Check', schema: FINDINGS_SCHEMA })

const last = (checked && checked.findings) || []
let fixed2 = 'nothing to fix'
if (last.length) {
  fixed2 = await agent(`Fix these findings from the final check of branch ${A.branch} in ${WT}. Re-read the code first; if one is not real, say why and leave it. Add or adjust tests. Prefer the smallest fix that holds.
${RULES}
Add an "After the check:" bullet to this change's LOG.md entry (the one titled "${A.logTitle}"), before its "Next:" line if it has one. Commit (a new commit, never amend). Return per finding what you did, and the commit SHA.

Findings:
${JSON.stringify(last, null, 2)}`, { label: 'fix check findings', phase: 'Check' })
}

return { built, confirmed, fixed, checked: last, fixed2 }
