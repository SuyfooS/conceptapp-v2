#!/bin/bash
# Usage: wait-deploy.sh <sha>. Waits for Vercel's commit status on that commit to leave "pending".
GH="${GH:-gh}"  # on Windows: GH="/c/Program Files/GitHub CLI/gh.exe"
SHA="$1"
for i in $(seq 1 60); do
  S=$("$GH" api "repos/${REPO:-SuyfooS/conceptapp-v2}/commits/$SHA/statuses" -q '[.[] | select(.context | test("Vercel"; "i"))][0].state' 2>/dev/null)
  D=$("$GH" api "repos/${REPO:-SuyfooS/conceptapp-v2}/deployments?sha=$SHA" -q '.[0].id' 2>/dev/null)
  DS=""
  [ -n "$D" ] && DS=$("$GH" api "repos/${REPO:-SuyfooS/conceptapp-v2}/deployments/$D/statuses" -q '.[0].state' 2>/dev/null)
  if [ "$S" = "success" ] || [ "$S" = "failure" ] || [ "$S" = "error" ] || [ "$DS" = "success" ] || [ "$DS" = "failure" ] || [ "$DS" = "error" ]; then
    echo "status=$S deployment=$DS"; exit 0
  fi
  sleep 20
done
echo "timed out: status=$S deployment=$DS"
