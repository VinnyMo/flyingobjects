#!/usr/bin/env bash
# Build and publish as the checkout owner after the one-time host setup.
set -Eeuo pipefail
[[ $EUID != 0 ]] || { echo 'Run the build as the checkout owner.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."
exec 7>"$(git rev-parse --git-path flyingobjects-update.lock)"
flock -n 7 || { echo "An update is already building." >&2; exit 1; }
[[ $(git branch --show-current) == main && -z $(git status --porcelain) ]] || {
  echo 'Update requires a clean checkout of main.' >&2; exit 1;
}
git fetch origin main
git merge --ff-only FETCH_HEAD
[[ $(git rev-parse HEAD) == "$(git rev-parse FETCH_HEAD)" ]] || {
  echo 'Local HEAD differs from the fetched main branch.' >&2; exit 1;
}
npm ci
npm run lint
npm test
npm run build
if [[ -r /opt/flyingobjects/app-publishing/lock ]]; then
  exec bash scripts/publish-app.sh
fi
echo "Build complete. To enable routine publishing on this host, run once:"
printf 'sudo bash %q\n' "$(pwd -P)/scripts/enable-app-publishing.sh"
