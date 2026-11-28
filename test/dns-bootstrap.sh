#!/usr/bin/env bash
# Exercise certificate selection and retry behavior without contacting a CA.
set -Eeuo pipefail
cd -- "$(dirname -- "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
base=$tmp
cert=$tmp/cert
renew=$tmp/renewal.conf
backup=$tmp/backup
challenge=$tmp/webroot
domain=example.invalid
bootstrap=dns
mkdir -p "$cert" "$backup"
certbot() { printf '%s\n' "$*" >> "$tmp/calls"; }
# Isolate the issuance and renewal sections from the privileged installer.
sed -n '/^issue_certificate()/,/^if \[\[ ! -s \$cert\/fullchain.pem/p' scripts/deploy.sh > "$tmp/issue"
sed -n '/^if grep -Eq .*authenticator/,/^certbot renew --dry-run/p' scripts/deploy.sh > "$tmp/renew"
source "$tmp/issue"
grep -Fqx "certonly --manual --preferred-challenges dns --agree-tos --cert-name $domain -d $domain" "$tmp/calls"
test -f "$base/.owns-lineage"
echo certificate > "$cert/fullchain.pem"
source "$tmp/issue"
test "$(wc -l < "$tmp/calls")" = 1
echo 'authenticator = manual' > "$renew"
source "$tmp/renew"
cmp "$renew" "$backup/renewal-before-reconfigure.conf"
grep -Fq "reconfigure --non-interactive --cert-name $domain --webroot -w $challenge --preferred-challenges http-01" "$tmp/calls"
echo 'authenticator = webroot' > "$renew"
source "$tmp/renew"
test "$(grep -c '^reconfigure ' "$tmp/calls")" = 1
test "$(grep -c '^renew --dry-run' "$tmp/calls")" = 2
