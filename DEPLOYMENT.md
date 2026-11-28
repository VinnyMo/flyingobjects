# Origin deployment

Build as the owner of the Git checkout. Ubuntu needs an active Nginx installation that includes `/etc/nginx/sites-enabled/*`, systemd, the Certbot CLI and active enabled `certbot.timer`, an existing registered Let's Encrypt account, Python 3, OpenSSL, curl and a system Node installation at `/usr/bin/node`. Use Node 22.13 or later for development. The server needs public HTTP and HTTPS connectivity. Existing DNS can be direct or proxied.

```bash
cd /home/maestro/flyingobjects
npm ci
npm run lint
npm test
npm run build
less scripts/deploy.sh
sudo bash /home/maestro/flyingobjects/scripts/deploy.sh
```

The script inspects the full active Nginx configuration, checks timer state and DNS, rejects unmanaged project paths, and serializes deployments with a lock. It installs the reviewed build and backend in a root-owned release under `/opt/flyingobjects/releases`. Nginx serves only the frontend. A dedicated system user runs Node on 127.0.0.1:4763. The systemd manager reads optional environment settings from `/etc/flyingobjects/backend.env` (root, 0600). Client locations should stay on the device. The dedicated virtual host disables access logs and inherits site-wide security headers. Its API shares a 30 requests/second budget across callers, allows a burst of 40 requests, and accepts up to 32 simultaneous requests. Excess traffic receives HTTP 429. The limits use the server name as the key, so they work behind a proxy without collecting client addresses.

On first installation the script enables the dedicated HTTP challenge route, fetches a random test value through public DNS, then requests a certificate with Certbot's webroot authenticator. Renewal uses that same challenge directory and a deploy hook validates and reloads Nginx. The script checks the origin TLS chain and hostname, public frontend bytes and backend health, HTTP redirection, and a certificate-specific renewal dry run. The dry run uses Let's Encrypt staging and needs outbound network access. The application uses the host's existing Nginx and TLS policies.

If the public challenge probe fails, inspect DNS, Cloudflare HTTP redirect/cache rules, SSL mode and origin routing for this hostname. A proxy forcing HTTPS upstream before the origin has a usable certificate can prevent initial issuance. First let the script install and test its HTTP challenge location. An initial redirect may come from the default origin server and disappear once Nginx selects the dedicated hostname. If the probe still fails and the origin accepts direct HTTP, temporarily set only the flyingobjects DNS record to DNS-only in Cloudflare, wait for that answer to propagate, and rerun the script. Restore proxying after issuance and verify the public site again. Keep other hosts' proxy and TLS settings intact. An existing domain-specific certificate or config outside this project's managed paths requires owner review. The script exits before taking ownership of those files.

## Updates

```bash
cd /home/maestro/flyingobjects
./scripts/update.sh
sudo bash /home/maestro/flyingobjects/scripts/deploy.sh
```

The updater fast-forwards a clean main checkout from origin and validates it. Review changes from GitHub before executing the privileged script. The service points to one release through an atomically replaced symlink. Updates keep the current HTTPS virtual host active while checking the ACME path.

## Recovery and verification

A failing deployment restores its previous release pointer, unit, enabled-site entry and Nginx file, then validates and reloads the restored configuration. Interrupted runs that receive INT or TERM use the same rollback path. Successful certificate issuance, a new service user, and unreferenced release directories survive rollback so the next attempt can reuse them. A killed process or power loss can require manual recovery. Root-only snapshots under `/var/backups/flyingobjects/deploy.*` include the previous managed files and a private copy of active Nginx configuration. Keep snapshots on the server. Review obsolete backups and releases over time.

```bash
systemctl status flyingobjects.service certbot.timer
curl -fsS http://127.0.0.1:4763/api/health
curl -fsS https://flyingobjects.vincentmossman.com/api/health
curl -I https://flyingobjects.vincentmossman.com/
```
