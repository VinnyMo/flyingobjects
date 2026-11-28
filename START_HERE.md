# Flying Objects public alpha

The 0.9.0-alpha.2 release provides Observe, Aircraft, Unidentified Flying Objects and Research. Anyone can browse approved cases. Capture and private investigation work before sign-in. Observers can create a username and password under Account and submissions. Invitations remain available for administrators and existing observers. Self-service password reset is pending. The production health response identifies the activated release.

## Activate this build on the VPS

The checkout owner builds and the administrator activates. Review scripts/deploy.sh. It installs one domain-specific upload rule, checks the system Python JPEG processor and Node SQLite support, reuses the HTTPS certificate and verifies the public build, health and research response. Application-only updates reuse the existing Nginx configuration.

```bash
cd /home/maestro/flyingobjects
npm ci && npm run lint && npm test && npm run build
sudo bash /home/maestro/flyingobjects/scripts/deploy.sh
curl -fsS https://flyingobjects.vincentmossman.com/api/health
```

## First administrator and observers

Run each command in your own interactive terminal after deployment. The invitation is printed once, expires in 24 hours and must be delivered privately. Open **Account and submissions** and enter the invitation. Sessions expire after seven days.

```bash
sudo -u flyingobjects /usr/bin/node /opt/flyingobjects/current/server/alpha-invite.mjs admin
sudo -u flyingobjects /usr/bin/node /opt/flyingobjects/current/server/alpha-invite.mjs observer
```

New invitations create independent accounts. For a returning observer who needs access to an earlier submission, independently verify their identity before issuing an invitation for that account. A public case ID alone is insufficient proof of ownership. Append their case UUID after the role when issuing the invitation. This restores access to all of that account's submissions. From **Account and submissions**, an observer can withdraw a server copy or a moderator can open the review queue. Publication becomes eligible at midnight UTC two dates after the observation date. Test submissions belong in a disposable local archive.

## Develop locally

Use Node 22.13+ and Ubuntu's python3-pil for the server. Run npm ci. Start the API and Vite in separate terminals with a disposable state directory. On the production host choose a separate API port. Vite's proxy uses port 4763 by default. The end-to-end test below automatically chooses unused ports and uses its own archive.

```bash
PORT=4781 STATE_DIRECTORY="$(mktemp -d)" ALPHA_ORIGIN=http://localhost:5173 npm start
DEV_API_PORT=4781 npm run dev -- --port 5173 --strictPort
```

Run npm test, npm run lint, npm run build, /usr/bin/python3 -I test/image_alpha.py and /usr/bin/python3 -I test/alpha_backup.py. With Playwright and Chromium available, run node scripts/check-alpha.mjs against the compiled dist directory. PLAYWRIGHT_MODULE and CHROMIUM_BINARY can point to an existing local installation. The browser test exercises the real submission and moderation endpoints using a disposable database and synthetic photograph.

## Field acceptance

1. On iPhone Safari open Observe, grant location and orientation, turn toward a known town and roll into landscape. Check the center constellation against a known sky reference. Under Sky overlays, switch miles to kilometers and reload.
2. Deny camera permission once, then enable it. Verify capture, preview cropping, shutter behavior and camera shutdown in portrait and landscape.
3. Save a private note and reload. Compare celestial objects. Download the original and confirm the saved image excludes overlays.
4. Review the public preview for visible landmarks and private text. Use a consenting historical observation for production submission. Confirm administrator approval, public case details and filtered research totals. Verify the observer can withdraw their submitted copy.

[Capture and privacy](OBSERVATIONS.md) · [Backup and recovery](ALPHA_OPERATIONS.md) · [Milestone status](ROADMAP.md) · [Deployment](DEPLOYMENT.md)
