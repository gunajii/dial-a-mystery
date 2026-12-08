#!/usr/bin/env bash
# Build the browser test harness and publish it on the orphan "harness" branch (keeps main clean).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(mktemp -d)
npx esbuild sim/browser-harness.ts --bundle --minify --format=iife --platform=browser --target=es2022 --outfile="$OUT/harness.js" --log-level=warning
git worktree remove --force /tmp/dam-harness 2>/dev/null || true
if git ls-remote --exit-code --heads origin harness >/dev/null 2>&1; then
  git fetch -q --depth 1 origin harness
  git worktree add -q /tmp/dam-harness FETCH_HEAD
  git -C /tmp/dam-harness checkout -q -B harness
else
  git worktree add -q --detach /tmp/dam-harness
  git -C /tmp/dam-harness checkout -q --orphan harness
  git -C /tmp/dam-harness rm -rq --cached . && git -C /tmp/dam-harness clean -fdxq
fi
cp "$OUT/harness.js" /tmp/dam-harness/harness.js
printf 'Built test harness for Dial-a-Mystery (see sim/browser-harness.ts on main). Not part of the app.\n' > /tmp/dam-harness/README.md
git -C /tmp/dam-harness add harness.js README.md
git -C /tmp/dam-harness -c user.name="Gunaji Mohite" -c user.email="124662358+gunajii@users.noreply.github.com" commit -qm "Test harness build" || true
git -C /tmp/dam-harness push -q origin harness
git -C /tmp/dam-harness rev-parse HEAD
git worktree remove --force /tmp/dam-harness
