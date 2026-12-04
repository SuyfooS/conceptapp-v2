#!/bin/bash
# Usage: wait-many.sh <sha> [<sha>...]. Waits until the CI run of every commit has completed, then prints each job's result.
GH="${GH:-gh}"  # on Windows: GH="/c/Program Files/GitHub CLI/gh.exe"
declare -A RUN
for sha in "$@"; do
  for i in $(seq 1 60); do
    r=$("$GH" run list --repo ${REPO:-SuyfooS/conceptapp-v2} --commit "$sha" --workflow CI --json databaseId -q '.[0].databaseId' 2>/dev/null)
    [ -n "$r" ] && break
    sleep 10
  done
  RUN[$sha]=$r
done
for i in $(seq 1 45); do
  left=0
  for sha in "$@"; do
    s=$("$GH" run view "${RUN[$sha]}" --repo ${REPO:-SuyfooS/conceptapp-v2} --json status -q .status 2>/dev/null)
    [ "$s" = "completed" ] || left=$((left + 1))
  done
  [ "$left" -eq 0 ] && break
  sleep 90
done
for sha in "$@"; do
  echo "== ${sha:0:7} run ${RUN[$sha]}"
  "$GH" run view "${RUN[$sha]}" --repo ${REPO:-SuyfooS/conceptapp-v2} --json jobs -q '.jobs[] | "\(.name): \(.conclusion)"' 2>&1
done
