#!/usr/bin/env bash
# Run as the checkout owner. Activation is a separate, owner-run sudo command.
set -Eeuo pipefail
[[ $EUID != 0 ]] || { echo 'Run the build as the checkout owner.' >&2; exit 1; }
cd -- "$(dirname -- "$0")/.."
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
echo "Review the release and deployment script, then run:"
printf 'sudo bash %q\n' "$(pwd -P)/scripts/deploy.sh"
