#!/usr/bin/env bash
# Run manually on the origin after building as your unprivileged checkout owner.
set -Eeuo pipefail
umask 022
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
bootstrap=http
case "${1:-}" in
  '') ;;
  --dns-bootstrap) bootstrap=dns ;;
  *) echo "Usage: $0 [--dns-bootstrap]" >&2; exit 2 ;;
esac
[[ $# -le 1 ]] || exit 2
domain=flyingobjects.vincentmossman.com
app=flyingobjects
port=4763
base=/opt/$app
conf=/etc/nginx/sites-available/$domain
enabled=/etc/nginx/sites-enabled/$domain
unit=/etc/systemd/system/$app.service
challenge=/var/www/flyingobjects-acme
cert=/etc/letsencrypt/live/$domain
renew=/etc/letsencrypt/renewal/$domain.conf
repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
marker='# Managed by flyingobjects/scripts/deploy.sh'
die() { echo "$*" >&2; exit 1; }
exists() { [[ -e "$1" || -L "$1" ]]; }
[[ $EUID == 0 ]] || die "Run this reviewed script manually with sudo."
for tool in nginx certbot openssl curl systemctl flock node python3 ss; do command -v "$tool" >/dev/null; done
/usr/bin/python3 -I -c 'from PIL import Image' || die "Install the Ubuntu python3-pil package first."
/usr/bin/node -e 'require("node:sqlite")' || die "The service requires Node.js with node:sqlite."
exec 9>/run/lock/flyingobjects-deploy.lock
flock -n 9 || die 'A deployment is already running.'
if [[ -f $base/app-publishing/lock ]]; then
  exec 8<"$base/app-publishing/lock"
  flock -n 8 || die 'An application update is already running.'
fi
[[ -s $repo/dist/index.html && -s $repo/server/server.mjs ]] || die 'Build dist/ before deploying.'
[[ -z $(find "$repo/dist" "$repo/server" ! -type f ! -type d -print -quit) ]] || die 'Release inputs must be regular files or directories.'
systemctl is-active --quiet nginx
systemctl is-active --quiet certbot.timer
systemctl is-enabled --quiet certbot.timer
getent ahosts "$domain" >/dev/null || die "DNS does not resolve $domain."
for file in "$unit" "$conf"; do
  if exists "$file"; then
    [[ ! -L $file && -f $file ]] && grep -Fqx "$marker" "$file" || die "Unmanaged file at $file."
  fi
done
if exists "$enabled"; then
  [[ -L $enabled && $(readlink -f "$enabled") == "$conf" ]] || die "Unmanaged file at $enabled."
fi
if exists "$base"; then
  [[ ! -L $base && -f $base/.managed && $(stat -c %u "$base") == 0 ]] || die "Unmanaged $base."
fi
if [[ ! -f $unit ]]; then
  [[ -z $(systemctl show "$app.service" -p FragmentPath --value) ]] || die 'An existing service owns the name.'
  [[ -z $(ss -H -ltn "sport = :$port") ]] || die "Port $port is in use."
fi
if exists "$cert" || exists "$renew"; then
  [[ -f $base/.managed && -f $base/.owns-lineage && -s $renew && -s $cert/fullchain.pem ]] || die 'An existing certificate needs owner review.'
fi
if id "$app" >/dev/null 2>&1; then
  [[ -f $base/.managed && $(getent passwd "$app" | cut -d: -f7) == /usr/sbin/nologin ]] || die 'Service user already exists and needs owner review.'
fi
install -d -m 0700 /var/backups/flyingobjects
backup=$(mktemp -d /var/backups/flyingobjects/deploy.XXXXXXXX)
nginx_changed=0
for pair in "conf:$conf" "enabled:$enabled" "unit:$unit" "current:$base/current"; do
  key=${pair%%:*}
  path=${pair#*:}
  if exists "$path"; then cp -a -- "$path" "$backup/$key"; fi
done
was_active=0
was_enabled=0
if systemctl is-active --quiet "$app"; then was_active=1; fi
if systemctl is-enabled --quiet "$app" 2>/dev/null; then was_enabled=1; fi
if [[ $was_active == 0 && -n $(ss -H -ltn "sport = :$port") ]]; then die "Port $port is occupied."; fi
running_probe=''
restore() {
  local key=$1 path=$2
  rm -f -- "$path"
  if exists "$backup/$key"; then cp -a -- "$backup/$key" "$path"; fi
}
rollback() {
  local rc=$?
  trap - EXIT INT TERM
  if [[ -n $running_probe ]]; then rm -f -- "$running_probe"; fi
  if [[ $rc != 0 ]]; then
    set +e
    echo "Deployment failed. Restoring from $backup" >&2
    systemctl stop "$app.service" 2>/dev/null
    if [[ $was_enabled == 0 ]]; then systemctl disable "$app.service" 2>/dev/null; fi
    if [[ -f $backup/renewal-before-reconfigure.conf ]]; then
      cp -p "$backup/renewal-before-reconfigure.conf" "$renew"
    fi
    restore current "$base/current"
    restore unit "$unit"
    if (( nginx_changed )); then
      restore conf "$conf"
      restore enabled "$enabled"
    fi
    systemctl daemon-reload
    if [[ $was_active == 1 ]]; then systemctl start "$app.service"; fi
    if (( nginx_changed )); then nginx -t && systemctl reload nginx; fi
  fi
  exit "$rc"
}
trap rollback EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
install -d -m 0755 "$base" "$base/releases" "$challenge/.well-known/acme-challenge"
touch "$base/.managed"
if ! id "$app" >/dev/null 2>&1; then
  useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$app"
fi
install -d -m 0700 /etc/flyingobjects
if ! exists /etc/flyingobjects/backend.env; then install -m 0600 /dev/null /etc/flyingobjects/backend.env; fi
[[ ! -L /etc/flyingobjects/backend.env && $(stat -c '%a:%u' /etc/flyingobjects/backend.env) == 600:0 ]] || die 'Expected root-owned mode 0600 backend.env.'
release=$(readlink -f "$base/current" || true)
release_changed=0
if [[ -d $release && $release == "$base/releases/"* ]] &&
   diff -qr "$release/dist" "$repo/dist" >/dev/null &&
   diff -qr "$release/server" "$repo/server" >/dev/null; then
  echo 'Current release already matches the build.'
else
  release_changed=1
  release=$(mktemp -d "$base/releases/release.XXXXXXXX")
  cp -R -- "$repo/dist" "$repo/server" "$release/"
  chown -R root:root "$release"
  find "$release" -type d -exec chmod 0755 {} +
  find "$release" -type f -exec chmod 0644 {} +
fi
# Inventory and take a verified snapshot before the first role migration.
state=/var/lib/flyingobjects
install -d -o "$app" -g "$app" -m 0700 "$state"
operator=(runuser -u "$app" -- env STATE_DIRECTORY="$state" /usr/bin/python3 -I "$release/server/admin.py")
if ! "${operator[@]}" migrated; then
  "${operator[@]}" inspect
  if (( was_active )); then systemctl stop "$app.service"; fi
  if [[ -f $state/observations.sqlite ]]; then
    /usr/bin/python3 -I "$repo/scripts/alpha-backup.py" "$backup/pre-account-migration.sqlite"
  fi
  if ! "${operator[@]}" ready; then "${operator[@]}" setup; fi
  runuser -u "$app" -- /usr/bin/node --input-type=module -e 'const {openArchive}=await import(process.argv[1]);openArchive(process.argv[2]).close()' "$release/server/archive-db.mjs" "$state"
  "${operator[@]}" migrated || die "Administrator setup incomplete."
  unit_migration=1
else
  unit_migration=0
fi
if (( release_changed )); then
  ln -s "$release" "$release.next"
  mv -Tf "$release.next" "$base/current"
fi
cat >"$backup/new-unit" <<UNIT
$marker
[Unit]
Description=Flying Objects backend
After=network.target

[Service]
Type=simple
User=$app
Group=$app
StateDirectory=flyingobjects
StateDirectoryMode=0700
EnvironmentFile=/etc/flyingobjects/backend.env
WorkingDirectory=$base/current
ExecStart=/usr/bin/node $base/current/server/server.mjs
Restart=on-failure
RestartSec=2
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
CapabilityBoundingSet=
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
UMask=0077

[Install]
WantedBy=multi-user.target
UNIT
unit_changed=0
if ! cmp -s "$backup/new-unit" "$unit"; then
  unit_changed=1
  install -m 0644 "$backup/new-unit" "$unit"
  systemctl daemon-reload
fi
if [[ $was_enabled == 0 ]]; then systemctl enable "$app.service"; fi
if [[ $unit_migration == 1 || $unit_changed == 1 || $release_changed == 1 || $was_active == 0 ]]; then
  systemctl restart "$app.service"
fi
fetch() { curl --noproxy '*' --fail --silent --show-error --max-time 12 "$@"; }
fetch --retry 5 --retry-connrefused "http://127.0.0.1:$port/api/health" >"$backup/health"
[[ $(ss -H -ltn "sport = :$port" | awk '{print $4}') == "127.0.0.1:$port" ]] || die 'Backend must bind exclusively to IPv4 loopback.'
cat >"$backup/http" <<NGINX
$marker
limit_req_zone \$server_name zone=flyingobjects_api_requests:64k rate=30r/s;
limit_conn_zone \$server_name zone=flyingobjects_api_connections:64k;
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    access_log off;
    location ^~ /.well-known/acme-challenge/ { root $challenge; try_files \$uri =404; }
    location / { return 301 https://$domain\$request_uri; }
}
NGINX
inspect_nginx() {
nginx -T >"$backup/active-before" 2>"$backup/validation-before"
# Inspect expanded active includes, including multiline server_name declarations.
python3 - "$backup/active-before" "$domain" "$enabled" "$conf" <<'PY'
import os, re, sys
dump, domain, *allowed = sys.argv[1:]
parts = re.split(r'^# configuration file (.*):$', open(dump).read(), flags=re.M)
for path, body in zip(parts[1::2], parts[2::2]):
    if os.path.realpath(path) in allowed:
        continue
    body = re.sub(r'#[^\n]*', '', body)
    for declaration in re.findall(r'\bserver_name\s+([^;]+);', body):
        names = [n.strip("\042\047").lower().rstrip('.') for n in declaration.split()]
        if domain in names or '.' + domain in names:
            sys.exit('An active server block already declares this domain: ' + path)
PY
}
activate() {
  local stage
  if [[ -L $enabled ]] && cmp -s "$1" "$conf"; then return 0; fi
  if (( ! nginx_changed )); then inspect_nginx; fi
  stage=$(mktemp "${conf}.XXXXXXXX")
  install -m 0644 "$1" "$stage"
  nginx_changed=1
  mv -T "$stage" "$conf"
  if ! exists "$enabled"; then ln -s "$conf" "$enabled"; fi
  nginx -t && systemctl reload nginx || die 'Nginx activation failed.'
}
probe=$(openssl rand -hex 24)
issue_certificate() {
  local -a common=(--agree-tos --cert-name "$domain" -d "$domain")
  local hook='nginx -t && systemctl reload nginx'
  touch "$base/.renewal-test-pending"
  if [[ $bootstrap == dns ]]; then
    echo "Certbot will ask for a temporary TXT record for _acme-challenge.$domain."
    touch "$base/.owns-lineage"
    certbot certonly --manual --preferred-challenges dns "${common[@]}"
  else
    activate "$backup/http"
    running_probe=$(mktemp "$challenge/.well-known/acme-challenge/probe.XXXXXXXX")
    echo "$probe" > "$running_probe"
    chmod 0644 "$running_probe"
    local path="/.well-known/acme-challenge/${running_probe##*/}"
    [[ $(fetch --retry 3 --retry-all-errors --resolve "$domain:80:127.0.0.1" "http://$domain$path") == "$probe" ]] || die 'Origin HTTP challenge route failed.'
    [[ $(fetch --location --proto-redir '=https' "http://$domain$path") == "$probe" ]] || die 'Public HTTP challenge failed. For a proxied hostname, rerun with --dns-bootstrap.'
    touch "$base/.owns-lineage"
    certbot certonly --non-interactive --webroot -w "$challenge" "${common[@]}" --deploy-hook "$hook"
  fi
}
if [[ ! -s $cert/fullchain.pem ]]; then issue_certificate; fi
cat "$backup/http" > "$backup/https"
cat >> "$backup/https" <<NGINX
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name $domain;
    ssl_certificate $cert/fullchain.pem;
    ssl_certificate_key $cert/privkey.pem;
    root $base/current/dist;
    index index.html;
    access_log off;
    location ^~ /.well-known/acme-challenge/ { root $challenge; try_files \$uri =404; }
    location /api/ {
        limit_req zone=flyingobjects_api_requests burst=40 nodelay;
        limit_req_status 429;
        limit_conn flyingobjects_api_connections 32;
        limit_conn_status 429;
        client_max_body_size 8k;
        location = /api/alpha/submissions {
            client_max_body_size 14m;
            proxy_pass http://127.0.0.1:$port;
            proxy_http_version 1.1;
            proxy_request_buffering off;
            proxy_read_timeout 30s;
        }
        proxy_pass http://127.0.0.1:$port;
        proxy_set_header Host localhost;
        proxy_set_header X-Forwarded-For "";
        proxy_set_header X-Real-IP "";
        proxy_connect_timeout 2s;
        proxy_read_timeout 10s;
    }
    location / {
        # Resolve the current release symlink on every static file lookup.
        open_file_cache off;
        try_files \$uri \$uri/ =404;
    }
}
NGINX
activate "$backup/https"
verify_site() {
  local -a options=("$@")
  local attempt
  for attempt in 1 2 3 4 5; do
    fetch "${options[@]}" "https://$domain/?deployment=$probe-$attempt" >"$backup/index-verified"
    if cmp -s "$backup/index-verified" "$release/dist/index.html"; then break; fi
    if (( attempt == 5 )); then
      sha256sum "$release/dist/index.html" "$backup/index-verified" >&2
      die 'HTTPS served a different frontend build.'
    fi
    sleep 1
  done
  fetch "${options[@]}" "https://$domain/api/health" >"$backup/health-verified"
  fetch "${options[@]}" "https://$domain/api/alpha/research" | python3 -c 'import json,sys; assert isinstance(json.load(sys.stdin)["total"],int)'
  python3 - "$backup/health" "$backup/health-verified" <<'PYTHON'
import json, sys
origin, public = (json.load(open(path)) for path in sys.argv[1:])
if origin.get("status") != "ok" or origin != public:
    sys.exit("HTTPS health response does not match the origin.")
PYTHON
}
# systemctl reload signals the master. Old workers can still accept connections
# until the replacement workers have loaded this virtual host and certificate.
wait_for_origin_tls() {
  python3 - "$@" <<'TLS_READY'
import hashlib
import socket
import ssl
import sys
import time
from pathlib import Path

domain, port, leaf, timeout = sys.argv[1:]
expected = ssl.PEM_cert_to_DER_cert(Path(leaf).read_text())
context = ssl.create_default_context()
deadline = time.monotonic() + float(timeout)
while True:
    try:
        with socket.create_connection(("127.0.0.1", int(port)), timeout=2) as sock:
            with context.wrap_socket(sock, server_hostname=domain) as tls:
                served = tls.getpeercert(binary_form=True)
                if served == expected:
                    break
                detail = "different trusted leaf, SHA256 " + hashlib.sha256(served).hexdigest()
    except OSError as error:
        detail = str(error)
    if time.monotonic() >= deadline:
        sys.exit(f"Origin SNI {domain} on loopback port {port} did not become ready: {detail}")
    time.sleep(0.25)
TLS_READY
}
if (( nginx_changed )) || [[ -f $base/.renewal-test-pending ]]; then
  openssl verify -purpose sslserver -verify_hostname "$domain" -untrusted "$cert/chain.pem" "$cert/cert.pem"
  openssl x509 -in "$cert/cert.pem" -noout -checkend 86400
  echo "Waiting for Nginx to serve the issued certificate on loopback for $domain."
  wait_for_origin_tls "$domain" 443 "$cert/cert.pem" 30
  echo 'Checking the origin frontend and backend health.'
  verify_site --resolve "$domain:443:127.0.0.1"
fi
echo 'Checking the public HTTPS frontend and backend health.'
verify_site
if (( nginx_changed )); then
  redirect=$(curl --noproxy '*' -sS --max-time 10 -o /dev/null -w '%{redirect_url}' "http://$domain/")
  [[ $redirect == "https://$domain/" ]] || die 'Public redirect failed.'
fi
# An interrupted first deployment may already have a valid manually issued lineage.
if grep -Eq '^[[:space:]]*authenticator[[:space:]]*=[[:space:]]*manual[[:space:]]*$' "$renew"; then
  touch "$base/.renewal-test-pending"
  cp -p "$renew" "$backup/renewal-before-reconfigure.conf"
  certbot reconfigure --non-interactive --cert-name "$domain" --webroot -w "$challenge" \
    --preferred-challenges http-01 --deploy-hook 'nginx -t && systemctl reload nginx'
fi
if [[ -f $base/.renewal-test-pending ]]; then
  certbot renew --dry-run --cert-name "$domain" --no-random-sleep-on-renew
  rm -- "$base/.renewal-test-pending"
fi
echo "Verified https://$domain/. Automatic certificate renewal is managed by certbot.timer. Backup: $backup"
