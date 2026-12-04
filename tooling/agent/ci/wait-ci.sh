#!/bin/bash
# Usage: wait-ci.sh <sha>. Waits for the CI run on that commit, then prints each job's result.
GH="${GH:-gh}"  # on Windows: GH="/c/Program Files/GitHub CLI/gh.exe"
SHA="$1"
for i in $(seq 1 60); do
  RUN=$("$GH" run list --repo ${REPO:-SuyfooS/conceptapp-v2} --commit "$SHA" --workflow CI --json databaseId -q '.[0].databaseId' 2>/dev/null)
  [ -n "$RUN" ] && break
  sleep 10
done
echo "run $RUN"
"$GH" run watch "$RUN" --repo ${REPO:-SuyfooS/conceptapp-v2} --interval 60 > /dev/null 2>&1
"$GH" run view "$RUN" --repo ${REPO:-SuyfooS/conceptapp-v2} --json jobs -q '.jobs[] | "\(.name): \(.conclusion)"'
