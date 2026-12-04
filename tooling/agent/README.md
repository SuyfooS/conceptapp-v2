# The agent's tooling

These are scripts the agent used for every PR. They were kept in a session's scratch folder
until the account move of 4 December 2026, and are kept here so any machine or account has
them. Nothing in the app imports them, and Biome skips `workflows/` and `decisions/`
(`biome.json`). `docs/HANDOFF.md` section 5 says where each step fits.

## workflows/: multi-agent reviews and builds

These are scripts for Claude Code's Workflow tool, run as
`Workflow({ scriptPath: "tooling/agent/workflows/<name>.js", args: { ... } })`. They are
not run by node: they use the tool's globals (`agent`, `pipeline`, `parallel`, `phase`,
`log`, `args`) and end with a top-level `return`. Each one's `args` are read at its top as
`A.<name>`.

| Script | When | Main args |
|---|---|---|
| `feature-pr.js` | Build one PR from a written plan, then a three-lens review, verify, fix, a final check, fix | `key, wt, branch, base, subject, noMigration, plan, scope, title, date, logTitle, correctnessLens, businessLens, thirdKey, thirdAgent, thirdLens` |
| `second-review.js` | A second review of an open PR, in parallel with CI | `wt, pr, branch, subject, logTitle, about` |
| `second-review-db.js` | The same for a database PR: database, security and tests lenses | `wt, pr, branch, subject, logTitle, sql, about, dbFocus, secFocus, testFocus` |
| `second-review-measure.js` | The same for a change to `measure/` | `wt, pr, branch, subject, logTitle, about` |
| `second-review-scripts.js` | The same for command-line scripts | `wt, pr, branch, subject, logTitle, about` |
| `check-commit.js` | A review of one fix commit on an open PR: shared parts, callers, flows and tests | `wt, pr, branch, subject, logTitle, about, from, to` |
| `review-fix-commit-measure.js` | The same for a fix commit on a `measure/` PR | `wt, pr, branch, subject, logTitle, about, range, focus, lenses, after, afterBullet` |
| `a11y-screen.js` | One screen's accessibility PR | `key, wt, branch, base, subject, title, area, findings, sections, security, roadmapGroup, roadmapItems, logTitle, notesDir` |
| `examples/diagnose-slow-path.js` | Why one path is slow: three angles, a skeptic each, a judge's plan (F13) | Edit its `FACTS` first |
| `examples/plan-three-designs.js` | What a payload is made of, three designs, a judge's plan (F3) | Edit its `FACTS` first |
| `examples/second-review-ui.js` | A second review of a screen: correctness, design, tests (F3) | Edit `DIFF` and `ABOUT` first |

**Settings every script reads**, all optional:
- `args.nodeSetup`: a shell line run before every command, to put Node 22 first on PATH
  when the machine's own Node is older, for example
  `export PATH="/c/tools/node22:$PATH"`. Default: `node -v`.
- `args.pnpm`: how pnpm is run. Default: `pnpm`. On Windows, where the `corepack` shim
  runs pnpm under the old Node, use
  `node "C:/Program Files/nodejs/node_modules/corepack/dist/corepack.js" pnpm`.

**Rules the scripts give their agents:**
- work only in the PR's worktree;
- never push, rebase or amend; the session pushes after reading the result;
- `pnpm lint:fix` and `pnpm check` before every commit;
- no build, Playwright, Docker or database inside agents, because CI runs them;
- keep every `$$` in SQL edits.

## ci/: waiting for CI and deploys (bash)

They need the GitHub CLI, signed in. Set `GH` when `gh` isn't on PATH (on Windows:
`GH="/c/Program Files/GitHub CLI/gh.exe"`) and `REPO` for another repo.

| Script | Does |
|---|---|
| `wait-many.sh <sha> [<sha>...]` | Waits until the CI run of every commit is done, then prints each job's result |
| `wait-ci.sh <sha>` | The same for one commit, with `gh run watch` |
| `wait-jobs.sh <sha> <job>...` | Waits only for the named jobs |
| `wait-deploy.sh <sha>` | Waits for Vercel's deploy of a commit, before Migrate's `apply=true` |

Pass the full 40-character SHA: `gh run list --commit` matches no short one. Start a wait
in the background (Claude Code's Bash tool with `run_in_background`), never with `&` in a
foreground call, and never stop waits by name (`pkill`): stop one by its task id.

## decisions/: the decisions page

Defaults the agent takes on Orel's behalf go on one page, with the recommendation chosen,
the alternative, and a "done" button. The page's source is
`docs/agent/pages/decisions.html`: its items are the `const DATA = ...` line, and Orel's
choices are kept in the published page's own storage.

To add a PR's defaults:
1. Copy `example-add-head.js` and edit `PHASES` (key, Hebrew title, PR number, and items
   as `[question, recommendation, alternative]`) and `INTRO`.
2. Concatenate it with `splice-tail.js.txt` into one `.js` file.
3. Run `node add.js decisions.html decisions-new.html`. It refuses an item with `<` or
   `!`, and a key or id already used.
4. Run `node verify.js decisions.html decisions-new.html`, which checks that every
   existing phase is byte for byte the same.
5. Publish `decisions-new.html` as the page's new version.

Items are written for Orel: plain Hebrew, no code, no paths.

## On Windows

- **Node 22.**
  - `.nvmrc` asks for 22. Under Node 20, vitest dies at startup and `pnpm check` can't
    run.
  - Without a system install, unzip the official `node-v22.x-win-x64.zip` and put it first
    on PATH in Git Bash as `/c/...`. A `C:/...` entry is split at its colon and ignored.
  - Run `node -v` first.
- **pnpm.** Use `node "C:/Program Files/nodejs/node_modules/corepack/dist/corepack.js" pnpm ...`.
  The `corepack` shim on PATH runs pnpm under the old Node. An install made that way
  skips rolldown's Windows binding, and vitest can't find it.
- **A fresh worktree** needs `pnpm install --offline --frozen-lockfile` under Node 22.
- **A build that ran once under Node 20** leaves `.next` broken. Delete it.
- **Removing a worktree.** `git worktree remove --force` fails on long `node_modules`
  paths, but still drops git's record. Then run `git worktree prune`, delete the branch,
  and remove the folder in PowerShell with
  `Remove-Item -LiteralPath "\\?\C:\...\wt-x" -Recurse -Force`.
- **Screens without Docker.** The `/design` twins need no database: run `pnpm build` with
  no env, then `pnpm exec next start --port 3100`, then Playwright. Specs that sign in run
  only in CI.
