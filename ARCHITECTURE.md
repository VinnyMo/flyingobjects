# Architecture

## Observer and camera

Vite bundles TypeScript, Astronomy Engine and small static catalogs. No astronomy or geocoding API runs at view time. Until a site is established, the welcome screen offers location, city selection and direct camera access. The sky uses the system clock. The shared observer store keeps coordinates, ellipsoid altitude, accuracy, timestamp and source on this device. Device fixes can resume for up to 24 hours. Camera capture works without a location. A device fix within five minutes and 1 km uncertainty qualifies for measured photo location. Other available sites remain private contextual information. The client requests a fast cached fix, refines uncertain or older readings, and refreshes stale readings while visible when permission is already granted. Settings can refresh, replace or forget the location. Orientation remains in browser memory. Capturing a private observation saves the available measurements in the browser archive.

Device orientation or manual controls set the camera's forward, right and up axes in east-north-up space. A perspective projection and the local horizontal plane produce the moving horizon. The screen angle participates in roll correction. Compass calibration remains device dependent. The user can correct heading against a landmark with a known true bearing.

## Sky layers

HYG J2000 right ascensions are converted from hours to degrees. The 88 constellation regions are derived from Astronomy Engine's compact B1875 classification table. The catalog builder identifies adjacent cells with different owners, merges contiguous edges and places each label within its region. An inverse rotation for the library's B1875 epoch maps boundaries and labels to J2000. Boundary parallels and meridians are sampled at intervals up to 3°. These outlines are a map of regions; different sky cultures draw different constellation figures.

Every five seconds, and after an observer or overlay change, the client rotates catalog vectors from J2000 into the observer's horizontal frame at the current time. Astronomy Engine returns north-west-up; the renderer uses east-north-up. Sun, Moon and planet vectors use topocentric equatorial positions with aberration. Projected boundary segments are clipped against the geometric horizon and camera near plane. Orientation changes redraw immediately without recalculating the ephemeris. The daytime sky color is deliberate. Terrain occultation, atmospheric refraction, individual stellar proper motion, photorealistic sizes and instrument-grade alignment are outside this viewer's accuracy model.

City labels sit at zero elevation and use the initial great-circle bearing and surface distance on a mean-radius Earth. Nearby labels take priority where text would collide. City markers indicate geographic direction, including when Earth curvature puts the city far beyond physical view.

## Aircraft service

The separate regional traffic panel delegates preset region IDs or half-degree grid cells to the FlyItalyADSB adapter. It shares in-flight requests and summary cache entries, reserves upstream attempts against minute and monthly quotas, and backs off on failures. Data freshness remains visible. Polling stops when the panel closes. The API provides regional summaries and health; individual tracks and device pose are never combined. The nearby list and passive map are future independent surfaces. [Data sources](DATA_SOURCES.md)

## Observation and research

The browser saves originals and precise metadata in IndexedDB. Client-side celestial comparison uses the saved UTC time and view direction. A separately approved public copy contains a broad observer region, date, optional six-hour UTC block, reviewed text and a re-encoded JPEG. The backend processes images in a bounded system Python worker and commits the derivative and case row together in SQLite WAL mode. A per-owner submission nonce makes upload retries idempotent.

Public observer registration uses pseudonymous usernames and salted scrypt password hashes. The server limits concurrent password derivations, registering accounts, sign-in attempts and uploads. SQLite holds invitation and session hashes, case derivatives, review history, feedback and reviewed links. All private reads verify ownership or moderator role. Public queries select approved records, and the research dashboard excludes marked demonstrations. Observation origins have no public filesystem route. SQL filter values use bound parameters. The operator provisions the single administrator locally. Administrators issue hashed, expiring moderator invitations in the staff console. A withdrawal immediately removes the live derivative and case from public queries. Backups require their own retention policy.

Historical proposals compare different submitter accounts, equal region, UTC day and optional six-hour block plus a shared constellation or characteristic. Reviewers inspect the reasons and approve or reject associations. Broad regions, uncalibrated cameras, common words and multiple accounts belonging to one person can produce chance agreements. Regional traffic data does not participate in this calculation.

The first sky screen loads independently of the capture and community bundles. The versioned town catalog loads after location is set in Observe and uses the browser HTTP cache. Public Aircraft receives a half-degree cell. Research can filter by the supported broad region computed locally. Optional publication region defaults to a supported region from the saved observation or to location withheld. Exact coordinates never enter the shared aircraft request. [Account architecture](ACCOUNTS.md)
