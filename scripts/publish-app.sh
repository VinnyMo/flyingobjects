#!/usr/bin/env bash
# Activate an already validated build. Called by update.sh.
set -Eeuo pipefail
umask 022
cd -- "$(dirname -- "$0")/.."
base=/opt/flyingobjects
area=$base/app-publishing
apps=$area/builds
domain=flyingobjects.vincentmossman.com
die() { echo "$*" >&2; exit 1; }
[[ $EUID != 0 && -w $apps && -r $area/lock ]] || die "Run the one-time enable-app-publishing.sh setup first."
exec 8<"$area/lock"
flock -n 8 || die "Another deployment is running."
[[ $(readlink "$base/current") == "$apps/current" ]] || die "Run enable-app-publishing.sh to reconnect the managed release path."
previous=$(readlink -e "$apps/current")
[[ -s $previous/server/server.mjs && -s dist/index.html && -s server/server.mjs ]] || die "Missing current release or build."
[[ -z $(find dist server ! -type f ! -type d -print -quit) ]] || die "Only regular files and directories may be published."
release=$(mktemp -d "$apps/release.XXXXXXXX")
activate() {
  ln -s "$1" "$release/switch"
  mv -Tf "$release/switch" "$apps/current"
}
restart() { systemctl --no-ask-password restart flyingobjects.service; }
finish() {
  local rc=$?
  trap - EXIT INT TERM
  if (( rc != 0 )); then
    if [[ $(readlink "$apps/current") == "$release" ]]; then
      echo 'Activation failed; restoring previous app files.' >&2
      activate "$previous" && restart || { echo "Service recovery requires operator attention." >&2; exit 1; }
    fi
    rm -rf -- "$release"
  fi
  exit "$rc"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cp -R -- dist server "$release/"
find "$release" -type d -exec chmod 0755 {} +
find "$release" -type f -exec chmod 0644 {} +
activate "$release"
restart
curl -fsS --retry 5 --retry-connrefused --max-time 12 http://127.0.0.1:4763/api/health > "$release/health"
url="https://$domain"
testid=${release##*/}
for attempt in 1 2 3 4 5; do
  if curl -fsS --max-time 12 "$url/?deployment=$testid-$attempt" | cmp -s - "$release/dist/index.html"; then break; fi
  (( attempt < 5 )) || die "Public frontend differs from the new build."
  sleep 1
done
curl -fsS --max-time 12 -H "Cache-Control: no-cache" "$url/api/health" | cmp -s - "$release/health" || die "Public and local health responses differ."
python3 -c 'import json,sys; assert json.load(open(sys.argv[1]))["status"] == "ok"' "$release/health"
curl -fsS --max-time 12 "$url/api/alpha/research" | python3 -c 'import sys,json; assert isinstance(json.load(sys.stdin)["total"],int)'
# Only discard a superseded disposable app build after the checks succeed.
if [[ $previous =~ ^/opt/flyingobjects/app-publishing/builds/release\.[[:alnum:]]{8}$ ]]; then
  rm -rf -- "$previous"
fi
echo "Published $(git rev-parse --short HEAD) to $url"
