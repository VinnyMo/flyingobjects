#!/usr/bin/env bash
set -Eeuo pipefail
cd -- "$(dirname -- "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
conf=$tmp/conf
enabled=$tmp/enabled
nginx_changed=0
source <(sed -n '/^activate() {/,/^}/p' scripts/deploy.sh)
inspect_nginx() { echo inspect >> "$tmp/calls"; }
nginx() { echo "nginx $*" >> "$tmp/calls"; }
systemctl() { echo "systemctl $*" >> "$tmp/calls"; }
exists() { [[ -e $1 || -L $1 ]]; }
die() { exit 1; }
echo desired > "$tmp/template"
cp "$tmp/template" "$conf"
ln -s "$conf" "$enabled"
activate "$tmp/template"
[[ $nginx_changed == 0 && ! -e $tmp/calls ]]
echo changed > "$tmp/template"
activate "$tmp/template"
[[ $nginx_changed == 1 ]]
cmp "$conf" "$tmp/template"
diff -u <(printf '%s\n' inspect 'nginx -t' 'systemctl reload nginx') "$tmp/calls"
