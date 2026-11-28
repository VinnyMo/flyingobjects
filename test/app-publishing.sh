#!/usr/bin/env bash
# Exercise release switches and failed health verification entirely in a temporary tree.
set -Eeuo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
base=$tmp/service
apps=$base/app-publishing/builds
mkdir -p "$apps" "$base/original"/{server,dist} "$tmp"/{bin,scripts,server,dist}
touch "$base/app-publishing/lock"
echo old > "$base/original/server/server.mjs"
echo old > "$base/original/dist/index.html"
ln -s "$base/original" "$apps/current"
ln -s "$apps/current" "$base/current"
echo new > "$tmp/server/server.mjs"
echo new > "$tmp/dist/index.html"
# Point only the isolated test copy at the fixture installation.
sed -e "s|/opt/flyingobjects|$base|g" "$repo/scripts/publish-app.sh" > "$tmp/scripts/publish-app.sh"
cat > "$tmp/bin/systemctl" <<'MOCK'
#!/bin/sh
test "$*" = "--no-ask-password restart flyingobjects.service" || exit 1
echo restart >> "$TEST_BASE/restarts"
MOCK
cat > "$tmp/bin/curl" <<'MOCK'
#!/bin/bash
case "${!#}" in
  */api/alpha/research) [[ ! -e $TEST_BASE/fail ]] && echo '{"total":0}' ;;
  */api/health*) echo '{"status":"ok"}' ;;
  *) cat "$TEST_BASE/current/dist/index.html" ;;
esac
MOCK
chmod +x "$tmp/bin/"*
export TEST_BASE=$base PATH="$tmp/bin:$PATH"
cd "$tmp"
git init -q
git -c user.name=fixture -c user.email=fixture@example.invalid commit --allow-empty -qm fixture
bash scripts/publish-app.sh
first=$(readlink -e "$base/current")
[[ $(cat "$first/dist/index.html") == new ]]
touch "$base/fail"
echo rejected > dist/index.html
if bash scripts/publish-app.sh; then exit 1; fi
[[ $(readlink -e "$base/current") == "$first" && $(wc -l < "$base/restarts") == 3 ]]
rm "$base/fail"
echo next > dist/index.html
bash scripts/publish-app.sh
[[ ! -e $first && $(cat "$base/current/dist/index.html") == next ]]
echo 'PASS app publish, failed verification recovery and superseded build cleanup'
