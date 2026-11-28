# Flying Objects public alpha

Alpha 5 opens with location choices and direct camera access. Use the browser fix or choose a city. Advanced location settings accept coordinates and altitude. The menu opens Observe, Aircraft, Unidentified Flying Objects, Research, Account and Settings. Guests can browse and keep private drafts. Registration is needed for public submission.

## Activate this release

See the [camera and iPhone location field guide](CAMERA_LOCATION.md). Run in your own interactive VPS terminal. For an existing alpha 3 installation with its administrator configured, this presentation update uses the routine deployment path. Existing HTTPS, FlyItalyADSB credentials, Nginx and systemd remain in use.

```bash
cd /home/maestro/flyingobjects
sudo bash scripts/deploy.sh
curl -fsS https://flyingobjects.vincentmossman.com/api/health
```

[Account provisioning, recovery and moderator invitations](ACCOUNTS.md) · [Deployment and rollback](DEPLOYMENT.md) · [Archive backups](ALPHA_OPERATIONS.md)

## Develop locally

Use Node 22.13+ and Ubuntu's python3-pil for the server. Run npm ci. Start the API and Vite in separate terminals with a disposable state directory. On the production host choose a separate API port. Vite's proxy uses port 4763 by default. The end-to-end test below automatically chooses unused ports and uses its own archive.

```bash
PORT=4781 STATE_DIRECTORY="$(mktemp -d)" ALPHA_ORIGIN=http://localhost:5173 npm start
DEV_API_PORT=4781 npm run dev -- --port 5173 --strictPort
```

Run npm test, npm run lint, npm run build, /usr/bin/python3 -I test/image_alpha.py and /usr/bin/python3 -I test/alpha_backup.py. With Playwright and Chromium available, run node scripts/check-alpha.mjs against the compiled dist directory. PLAYWRIGHT_MODULE and CHROMIUM_BINARY can point to an existing local installation. The browser test exercises the real submission and moderation endpoints using a disposable database and synthetic photograph.

## Field acceptance

1. On iPhone Safari open Observe, grant location and orientation, turn toward a known town and roll into landscape. Check the center constellation against a known sky reference. Under Layers, switch miles to kilometers and reload.
2. Deny camera permission once, then enable it. Verify capture, preview cropping, shutter behavior and camera shutdown in portrait and landscape.
3. Save a private note and reload. Compare celestial objects. Download the original and confirm the saved image excludes overlays.
4. Review the public preview for visible landmarks and private text. Use a consenting historical observation for production submission. Confirm administrator approval, public case details and filtered research totals. Verify the observer can withdraw their submitted copy.

[Capture and privacy](OBSERVATIONS.md) · [Backup and recovery](ALPHA_OPERATIONS.md) · [Milestone status](ROADMAP.md) · [Deployment](DEPLOYMENT.md)
