# Changelog

## 0.9.0-alpha.7

- Camera opens synchronously into a fixed viewport. The first decoded frame reveals the preview. Capture, close, cancellation and import reuse that surface.
- A physically vertical zoom rail works with pinch and camera-controlled or digital magnification. The shutter stays centered in landscape.
- Observe has a circular Camera dock, reading-driven Motion state, guided compass setup and a location-free entry. Photo review puts the private image and save action first. Archive, account, settings, regional counts and research share the darker shell.
- [Viewport comparisons, camera sequence and measurements](design-review/premium/README.md).

- The existing test domain can receive routine app updates without interactive sudo after a one-time owner setup. Publishing validates the build and public health and uses Git history for subsequent code reversions.

## 0.9.0-alpha.6

- Observe has three labeled controls: Layers, Camera and Motion. Camera opens directly with an immediate, cancelable loading view and an import option.
- Motion keeps its name when selected. A temporary hint introduces movement and a denial returns the visitor to drag navigation.
- Settings includes illustrated Compass setup, reading-based guidance and optional advanced landmark alignment. New drafts record compact compass reference codes. Older drafts retain their original review behavior.
- Chromium visual review includes five viewport sizes and private, public and reviewer journeys using disposable records. [Screenshots and design notes](design-review/POLISH.md)

## 0.9.0-alpha.5

- Added direct guest camera access, a clear preview, device-aware zoom, digital pinch zoom and private shutter-composition review.
- Added optional approximate capture-time annotation comparison with per-layer controls. Older and uncalibrated photos retain ordinary review.
- Separated approximate and last-known exploration locations from measured photographic locations, added actionable diagnostics and improved foreground refresh. Renamed the stateful orientation control Follow phone.
- Added isolated camera, zoom, comparison and location reliability browser checks. No account or server archive migration is needed.

## 0.9.0-alpha.4

- Replaced first-visit modal with a full-screen welcome and local city/state search. The shared header names the observing site, and a keyboard-accessible navigation drawer serves all routes.
- Redesigned the sky, compass, town pointers and shutter controls. Small screens have a shorter landmark pointer and landscape has a side-positioned camera deck. Real photos and imported images retain the private review and consent workflow.
- Updated regional aircraft summaries, archive case cards, research statistics, account forms, settings and camera sheets. The alpha 3 role and database schema are retained.
- Added a read-only visual review across five viewports and documented the local GeoNames place index and MIT-licensed Feather icons.

## 0.9.0-alpha.3

- Unified location onboarding, cached fixes, settings, local aircraft counts and navigation. Orientation and camera requests follow their own user actions.
- Added guest draft resumption after sign-in, optional public descriptions and sharing details, and lazy-loaded capture and community screens.
- Added one backend-provisioned administrator, moderator invitations for existing accounts, self-service password changes, role management and a private audit log. The first deployment inventories roles and verifies a database backup before migration.


## 0.9.0-alpha.2

- Added self-service observer accounts, desktop browser location, live compass calibration, ground-side town labels with bearing arrows and local area aircraft counts.
- Added visible camera and photo import entry points. Moderator evidence includes capture method, local GPS-to-state consistency and exact duplicate checks on processed images. Location discrepancies require a written review.


## 0.9.0-alpha.1 — 2026-11-27

- Extended v0.2 with 172,108 towns and cities, a strict 100-statute-mile horizon, miles/kilometers preferences and 219 constellation paths.
- Added v0.3 camera capture and v0.4 persistent private browser archives, metadata review, original download and saved-time celestial investigation.
- Added v0.5 consent-based case publication and v0.6 invite-only submissions, moderator decisions, reports, explanations and withdrawal.
- Added v0.7 historical association review and v0.8 filtered research statistics. Synthetic demonstrations are labeled and excluded from research.
- Added v0.9 bounded JPEG processing, upload limits, recovery tooling, a private SQLite store, origin-checked sessions, production health checks and a full synthetic browser acceptance workflow.

## Earlier changes

- Fixed stale static files after atomic deployment and rollback on hosts with Nginx open-file caching.

- Pivoted Virtual Sky to daylight astronomy and geographic observation. Added IAU regions, bright stars, solar-system bodies, geographic city labels, and six visibility controls. Retired the fictional-flight feed. Kept the FlyItalyADSB regional panel independent.

- Made simulated flights opt-in. Opening the sky or enabling phone sensors now starts in compass mode.

- App-only releases skip Nginx configuration validation and reload when the enabled virtual host matches. Public HTTPS build and health checks still run.

- Added FlyItalyADSB regional traffic summaries, a six-region verification command, private quota accounting and an operator diagnostic report. Individual sky tracks continue to use the simulator.

- Routine releases reuse the installed TLS certificate and skip Certbot renewal simulations. Initial certificate setup still tests unattended renewal and retries an interrupted check.

- Simplified the sky controls. Phones show a single sensor activation action and desktop uses manual navigation. Secondary controls are in the hamburger menu.

- Wait for Nginx workers to serve the issued certificate after a reload, and report origin and public HTTPS checks separately.

- Added one-time DNS certificate bootstrap for proxied domains with strict origin TLS and automatic webroot renewal after activation.

- Fixed backend startup through the deployed current-release symlink. Added a process-level readiness regression test.

## 0.1.0 — 2026-11-27

- Added a mobile virtual sky, phone orientation and manual navigation.
- Added simulated airborne tracks, observer-relative WGS84 geometry, a 50-mile filter, nearest-five fallback and accessible aircraft details.
- Added a same-origin synthetic feed with shared cached snapshots and failure backoff.
- Added tests, GitHub validation and an operator-run systemd, Nginx and Certbot deployment with rollback.
- Documented external data licensing, key storage, calibration and physical-device acceptance.
