export const meta = {
  name: 'scripts-second-review',
  description: 'Second review of a PR of command-line scripts in parallel with CI: Node and Windows correctness, security, tests; skeptic verify; fix',
  phases: [
    { title: 'Review', detail: 'scripts, security, tests' },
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
const NODE20 = '"C:/Program Files/nodejs/node.exe"'
const DIFF = `\`git -C ${WT} diff origin/main...HEAD\` (PR #${A.pr}, branch ${A.branch}; read the full changed files, the scripts whole, and the docs section they serve)`
const ABOUT = `${A.about} Its LOG entry is the newest in docs/agent/LOG.md (titled "${A.logTitle}"), and its PR body is on GitHub. Orel runs these scripts himself on Windows 11 in Windows PowerShell 5.1 with Node 20.11 (${NODE20} on this machine; the repo's engines say 22), against his own Supabase projects; nobody runs them in CI. Read-only: never run the scripts against any network address, never read .env.local, never print a secret.`

const LENSES = [
  { key: 'scripts', agentType: 'general-purpose', prompt: `You are a senior Node.js engineer who ships command-line tools for Windows users. Review ${DIFF}. ${ABOUT}
Find real defects a person running it would hit: anything that fails on Node 20.11 (an API added later, a flag, a global; you may import the scripts with ${NODE20} to check, with no network), Windows paths (drive letters, case, backslashes, long paths, junctions vs symlinks, a folder name in Hebrew or with spaces), PowerShell 5 quirks (raw mode on the console, pasting into a hidden prompt, Ctrl+C, closing the window, the console's code page and Hebrew output, exit codes as PowerShell sees them), streams and back-pressure on a large backup (memory with thousands of files or a 1 GB file), partial failures and retries, pagination of Storage's list API (nested folders, more than one page), what happens when a step is re-run after a failure, and wording in the docs that doesn't match what the script does or asks. Verify each against the code with concrete inputs before reporting.` },
  { key: 'security', agentType: 'security-reviewer', prompt: `Review ${DIFF} for security and privacy. ${ABOUT}
The scripts handle the project's secret key and every worker's documents, chat files and photos. Check: where the key and the passphrase can end up (the process list, the console's history, an error message or stack, a temp file, the environment of a child, a crash dump), the encrypted file's format (AES-256-GCM with a fresh IV, the tag checked before any plaintext is used, scrypt parameters, the header authenticated, a downgrade by editing the header), plaintext on disk (the staging folder, a killed run, a cloud-synced folder, the Recycle Bin), the restore's guard against the wrong project (typed twice, conceptapp-dev and production refused, a local backup only to local), personal data in output, and anything an attacker with the encrypted file alone could learn or change.` },
  { key: 'tests', agentType: 'general-purpose', prompt: `You are a test engineer reviewing the tests in ${DIFF}. ${ABOUT}
CI runs the unit tests (pnpm check) on Linux with Node 22; Orel runs the scripts on Windows with Node 20. Find tests that would flake or fail in CI (the machine's time zone or date, file-system timing, a real terminal assumed, Windows-only paths tested on Linux, ports, leftovers between tests), tests that pass without proving the claim (a guard that can be removed with every test still green: try removing a few and say which survive), missing tests for what the PR body and the docs promise, and fakes that differ from the real Storage API in a way that hides a bug.` },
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
    return agent(`Try to REFUTE each of these findings from the ${l.key} review of ${DIFF}. A finding is real only if you can point at the code path that produces the failure, with the inputs. Default to real=false when unsure. Read-only; never run the scripts against a network address.\n\nFindings:\n${JSON.stringify(fs, null, 2)}`,
      { label: 'verify:' + l.key, phase: 'Verify', schema: VERDICTS_SCHEMA })
      .then((v) => ({ lens: l.key, confirmed: ((v && v.verdicts) || []).filter((x) => x.real).map((x) => ({ ...x, original: fs.find((f) => f.title === x.title) })) }))
  },
)
const confirmed = reviewed.filter(Boolean).flatMap((r) => r.confirmed.map((c) => ({ lens: r.lens, ...c })))
log(`${confirmed.length} confirmed`)
if (!confirmed.length) return { confirmed, fixed: 'nothing to fix' }

const fixed = await agent(`Fix these confirmed second-review findings on PR #${A.pr}, branch ${A.branch}, in the git worktree ${WT}. Re-read the code first; if one is not real once you are in it, say why and leave it. Prefer the smallest fix that holds; don't widen the change. Add or adjust the tests that prove each fix, and check each new test fails with its fix undone.
Working rules: work ONLY in ${WT}; never push, rebase or amend; never touch the main checkout or other worktrees. Commands in Git Bash: first \`${NODE}\` then \`cd ${WT}\`; run pnpm as \`${PNPM} ...\` (never pnpm install without --offline). Run \`${PNPM} lint:fix\` then \`${PNPM} check\`; both must pass (a tooling test that times out under load may be rerun alone). Also import both scripts once with ${NODE20} (Node 20) to show they still load. Never run pnpm build, Playwright, Docker, a database or the scripts against any network address. No new npm package. Commit with a message whose subject starts "${A.subject} (after the second review" and whose body ends with: Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>, written to a file and passed with git commit -F. Add an "After the second review:" bullet at the end of the PR's LOG entry. Never read .env.local.
Return: the commit SHA, what you fixed per finding, and anything you left with why.

Findings:
${JSON.stringify(confirmed, null, 2)}`, { label: 'fix', phase: 'Fix' })
return { confirmed, fixed }
