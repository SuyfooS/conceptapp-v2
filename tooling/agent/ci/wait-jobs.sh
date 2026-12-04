#!/bin/bash
# Usage: wait-jobs.sh <sha> <job> [<job>...]. Waits until the named jobs of the CI run on
# that commit have finished, then prints each job's result (all jobs, so the rest shows too).
GH="${GH:-gh}"  # on Windows: GH="/c/Program Files/GitHub CLI/gh.exe"
SHA="$1"; shift
for i in $(seq 1 60); do
  RUN=$("$GH" run list --repo ${REPO:-SuyfooS/conceptapp-v2} --commit "$SHA" --workflow CI --json databaseId -q '.[0].databaseId' 2>/dev/null)
  [ -n "$RUN" ] && break
  sleep 10
done
echo "run $RUN"
for i in $(seq 1 90); do
  DONE=1
  for JOB in "$@"; do
    ST=$("$GH" run view "$RUN" --repo ${REPO:-SuyfooS/conceptapp-v2} --json jobs -q ".jobs[] | select(.name == \"$JOB\") | .status" 2>/dev/null)
    [ "$ST" = "completed" ] || DONE=0
  done
  [ "$DONE" = 1 ] && break
  sleep 30
done
"$GH" run view "$RUN" --repo ${REPO:-SuyfooS/conceptapp-v2} --json jobs -q '.jobs[] | "\(.name): \(.status) \(.conclusion)"'
