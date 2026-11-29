#!/bin/bash
# Removes the dedicated Flying Objects installation, including its private data.
set -euo pipefail
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
die() { echo "$*" >&2; exit 1; }
[[ $EUID == 0 && $# == 0 ]] || die "Run with sudo bash and no arguments."
cd /
domain=flyingobjects.vincentmossman.com
available=/etc/nginx/sites-available/$domain
enabled=/etc/nginx/sites-enabled/$domain
base=/opt/flyingobjects
unit=/etc/systemd/system/flyingobjects.service
rule=/etc/polkit-1/rules.d/49-flyingobjects-publish.rules
marker='# Managed by flyingobjects/scripts/deploy.sh'
exec 9<>'/run/lock/flyingobjects-deploy.lock'
flock -n 9 || die 'Deployment in progress.'
if [[ -f $base/app-publishing/lock ]]; then
  exec 8<"$base/app-publishing/lock"
  flock -n 8 || die 'Publication in progress.'
fi
paths=("$base" /var/lib/flyingobjects /etc/flyingobjects /var/www/flyingobjects-acme /var/backups/flyingobjects)
for path in "${paths[@]}" "$available" "$unit" "$rule"; do
  [[ ! -L $path ]] || die "Unexpected symlink: $path"
done
for path in "${paths[@]}"; do
  [[ ! -e $path || -d $path ]] || die "Unexpected path: $path"
  if findmnt -rn -o TARGET | awk -v p="$path" '$0==p || index($0,p"/")==1 {found=1} END {exit !found}'; then
    die "Mounted filesystem under $path. Review before removing."
  fi
done
[[ ! -e $base || -f $base/.managed ]] || die 'Unrecognized installation.'
[[ ! -e $available ]] || grep -Fxq "$marker" "$available" || die 'Unrecognized Nginx configuration.'
if [[ -e $available ]]; then
  awk -v expected="$domain;" '$1=="server_name" {if (NF!=2 || $2!=expected) exit 1; seen=1} END {if (!seen) exit 1}' "$available" || die 'Unexpected Nginx server name.'
fi
[[ ( ! -e $enabled && ! -L $enabled ) || ( -L $enabled && $(realpath -m "$enabled") == "$available" ) ]] || die 'Unexpected enabled site.'
[[ ! -e $unit ]] || grep -Fxq "$marker" "$unit" || die 'Unrecognized systemd unit.'
[[ ! -e $rule ]] || grep -Fxq '// Managed by Flying Objects. Allow only this service restart.' "$rule" || die 'Unrecognized publishing rule.'
if getent passwd flyingobjects >/dev/null; then
  [[ $(getent passwd flyingobjects | cut -d: -f6,7) == /nonexistent:/usr/sbin/nologin ]] || die 'Unexpected service account.'
fi
renew=/etc/letsencrypt/renewal/$domain.conf
if [[ -e $renew ]]; then
  [[ -f $base/.owns-lineage ]] || die 'Certificate ownership needs review.'
  sans=$(openssl x509 -in "/etc/letsencrypt/live/$domain/cert.pem" -noout -ext subjectAltName | tail -n +2 | tr -d '[:space:]')
  [[ $sans == "DNS:$domain" ]] || die 'Certificate covers another name.'
fi

# Stage just this vhost outside all Nginx include directories. Restore it on failure.
nginx -t
stage=$(mktemp -d /etc/flyingobjects-retirement.XXXXXXXX)
restore() {
  status=$?
  trap - EXIT
  if [[ -e $stage/config ]]; then mv -T "$stage/config" "$available"; fi
  if [[ -L $stage/link ]]; then mv -T "$stage/link" "$enabled"; fi
  rm -f -- "$stage/active"
  if nginx -t && systemctl reload nginx; then rmdir "$stage"; else echo "Review Nginx rollback at $stage." >&2; fi
  exit "$status"
}
trap restore EXIT
if [[ -L $enabled ]]; then mv -T "$enabled" "$stage/link"; fi
if [[ -e $available ]]; then mv -T "$available" "$stage/config"; fi
nginx -T >"$stage/active"
if grep -Fq -e "$domain" -e '/opt/flyingobjects/' -e '127.0.0.1:4763' "$stage/active"; then
  die 'Another active Nginx configuration references Flying Objects.'
fi
if [[ -e $stage/config || -L $stage/link ]]; then systemctl reload nginx; fi
systemctl is-active --quiet nginx
trap - EXIT
rm -rf -- "$stage"

if [[ -f $unit ]]; then
  systemctl disable --now flyingobjects.service
  rm -- "$unit"
  systemctl daemon-reload
fi
if systemctl is-active --quiet flyingobjects.service; then die 'Backend still running.'; fi
rm -f -- "$rule"
# Keep the root-owned installation markers until Certbot finishes so retries
# can repeat the lineage ownership check after the application is gone.
rm -rf --one-file-system -- "${paths[@]:1}" "$base/current" "$base/releases" "$base/app-publishing"
if getent passwd flyingobjects >/dev/null; then userdel flyingobjects; fi
if getent group flyingobjects >/dev/null; then groupdel flyingobjects; fi
if [[ -e $renew ]]; then
  for ((attempt=1; attempt<=31; attempt++)); do
    if result=$(LC_ALL=C certbot delete --non-interactive --cert-name "$domain" 2>&1); then
      break
    fi
    if [[ $result != *'Another instance of Certbot is already running'* ]]; then
      printf '%s\n' "$result" >&2
      die 'Application removed. Certificate cleanup needs review.'
    fi
    if (( attempt == 31 )); then
      die 'Application removed. Certbot is still busy. Rerun this script to finish certificate cleanup.'
    fi
    if (( attempt == 1 )); then echo 'Application removed. Waiting up to five minutes for Certbot.'; fi
    sleep 10
  done
  [[ ! -e $renew ]] || die 'Certificate renewal configuration still exists.'
fi
rm -rf --one-file-system -- "$base"
nginx -t
echo 'Flying Objects removed. Nginx is active.'
