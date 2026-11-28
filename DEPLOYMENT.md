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

Before modifying a virtual host the script inspects the full active Nginx configuration. It checks timer state and DNS, rejects unmanaged project paths, and serializes deployments with a lock. It installs the reviewed build and backend in a root-owned release under `/opt/flyingobjects/releases`. Nginx serves only the frontend. A dedicated system user runs Node on 127.0.0.1:4763. The systemd manager reads optional environment settings from `/etc/flyingobjects/backend.env` (root, 0600). Client locations should stay on the device. The dedicated virtual host disables access logs and inherits site-wide security headers. Its API shares a 30 requests/second budget across callers, allows a burst of 40 requests, and accepts up to 32 simultaneous requests. Excess traffic receives HTTP 429. The limits use the server name as the key, so they work behind a proxy without collecting client addresses.

On first installation the script enables the dedicated HTTP challenge route, fetches a random test value through public DNS, then requests a certificate with Certbot's webroot authenticator. Renewal uses that same challenge directory and a deploy hook validates and reloads Nginx. The script checks the origin TLS chain and hostname, public frontend bytes and backend health, HTTP redirection, and, during initial certificate setup, a certificate-specific renewal dry run. The dry run uses Let's Encrypt staging and needs outbound network access. The application uses the host's existing Nginx and TLS policies.

### First issuance behind Cloudflare

If the HTTP challenge redirects to HTTPS and Cloudflare returns 526, start the deployment in an interactive terminal with the one-time DNS option:

```bash
sudo bash /home/maestro/flyingobjects/scripts/deploy.sh --dns-bootstrap
```

Certbot pauses and displays a TXT name and value. In the Cloudflare DNS records for vincentmossman.com, add a TXT record named `_acme-challenge.flyingobjects` with exactly the displayed value. Check publication from another terminal with `dig +short TXT _acme-challenge.flyingobjects.vincentmossman.com @1.1.1.1`. Once the value is visible, continue the Certbot prompt. Remove just that TXT value after issuance. This procedure works with the hostname proxied and Full (strict) enabled.

The script validates the issued certificate against the system trust store and hostname, signals Nginx to reload, and waits up to 30 seconds for a fresh loopback connection with the correct SNI to return that exact certificate. It then verifies the origin and public site, then asks Certbot to test and save unattended HTTP webroot renewal. A separate renewal dry run verifies the saved configuration. On retry, an existing project-owned certificate is reused and an unfinished switch from manual issuance is resumed. A failed renewal check leaves deployment incomplete.

## Updates

Routine changes go directly to the existing HTTPS domain. The operator runs the following **once** on the managed VPS, after reviewing the script.

```bash
sudo bash /home/maestro/flyingobjects/scripts/enable-app-publishing.sh
```

Setup connects the existing release pointer to a directory writable by maestro. A polkit rule permits that account to restart exactly `flyingobjects.service`. Systemd continues to run the backend as the dedicated unprivileged service account. Application publishing carries the ability to change code that uses the application's private data and API key. Host configuration, certificate files and the protected environment file stay under their existing ownership.

After pushing a change to main, run as maestro:

```bash
cd /home/maestro/flyingobjects
bash scripts/update.sh
```

The updater fast-forwards a clean checkout, runs lint, tests and the build, then atomically activates the application. It checks the public frontend against the local build, compares the origin and public health responses and checks the public research API. A failed check restores the previous files and restarts the service. A successful update discards the previous disposable application build. To undo a published change, revert it in Git, push main and run the updater. Git covers application code. The database, private photographs and credentials live separately; the existing archive backup procedure still applies.

Infrastructure changes use the owner-run `scripts/deploy.sh`. If that script replaces the release pointer, rerun the one-time enable command. Both paths share a lock during activation.

When the enabled virtual host already matches the generated configuration, routine releases skip the Nginx configuration dump, syntax test, reload and dedicated origin TLS probe. The release still checks the loopback backend, public build and public HTTPS health. Static file lookups resolve the current release symlink on each request. Deployment verification requires an exact frontend byte match and reports both hashes on a persistent mismatch. Routine releases reuse the installed certificate and skip the renewal simulation. The active Certbot timer handles scheduled renewal. An interrupted initial renewal test resumes on the next deployment.

Review infrastructure changes before executing the privileged script. The service points to one release through an atomically replaced symlink. Updates keep the current HTTPS virtual host active while checking the ACME path.

## Recovery and verification

A failing deployment restores its previous release pointer, unit, enabled-site entry and Nginx file, then validates and reloads the restored configuration. Interrupted runs that receive INT or TERM use the same rollback path. Successful certificate issuance, a new service user, and unreferenced release directories survive rollback so the next attempt can reuse them. A killed process or power loss can require manual recovery. Root-only snapshots under `/var/backups/flyingobjects/deploy.*` include the previous managed files and a private copy of active Nginx configuration. Keep snapshots on the server. Review obsolete backups and releases over time.

```bash
systemctl status flyingobjects.service certbot.timer
curl -fsS http://127.0.0.1:4763/api/health
curl -fsS https://flyingobjects.vincentmossman.com/api/health
curl -I https://flyingobjects.vincentmossman.com/
```

## Public alpha activation

The release preflight checks system Node for SQLite and system Python for Pillow. Only the submission route accepts a 14 MiB JSON envelope, including base64 overhead. Other API requests have an 8 KiB limit. The existing domain-wide rate and connection limits cover uploads. Deployment verifies the public research endpoint in addition to the frontend and backend health. The SQLite database is initialized in the private systemd state directory on first archive access. Rollback restores the previous code and managed Nginx files. Archive backups are separate from deployment backups. [Archive operations](ALPHA_OPERATIONS.md)

## Alpha 3 account migration

Deploy interactively. The release inventories the live role counts, backs up the database before account migration, provisions the single administrator and verifies the new schema before restarting the service. The backend is briefly offline during the one-time backup and credential prompt. Other virtual hosts remain online. If activation fails after a committed migration, the deployment rollback restores the earlier program and configuration. The private pre-migration snapshot is available for operator-controlled data recovery. Review any subsequent writes before restoring a snapshot. [Provisioning and recovery](ACCOUNTS.md)
