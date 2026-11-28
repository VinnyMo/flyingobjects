# Data sources

Documentation checked 27 November 2026 (America/New_York). The only external aircraft source used by the regional view is FlyItalyADSB. The operator’s six-region authenticated production check returned live data for every region. It counted 204 records with valid positions, including 167 airborne and 145 airborne within 50 miles of their respective survey centers. Response latency ranged from 155 to 622 ms. These counts describe that snapshot.

## Regional traffic

The service sends GET requests to the v2 latitude/longitude/radius endpoint with decimal degrees and a radius in kilometers. It uses X-Api-Key and the User-Agent FlyingObjects/0.1. Each response contains a Unix epoch time in seconds and an ac array. The service discards individual records after counting them. These measurements use the aircraft endpoint, independently of the provider's public coverage statistics. [API](https://flyitalyadsb.com/data/api/) · [Endpoint reference](https://flyitalyadsb.com/data/api/docs/endpoints/) · [Provider repository](https://github.com/flyitalyadsb/adsb-api)

The local view rounds observer coordinates to a half-degree grid before contacting the backend. Each cell uses a shared 100 km aggregate survey. Six preset circles cover Columbus, Des Moines, New York City, Phoenix, the Nebraska Sandhills and the central Colorado Rockies. The count within 50 statute miles uses a spherical distance relative to the survey center. The report counts a positioned record with numeric barometric altitude as airborne and excludes the ground sentinel. Records with missing barometric altitude have unknown ground status. Metadata counts describe airborne reports with a nonblank value. Median observation age includes seen_pos and the age of the source snapshot at receipt. Empty regions and missing fields are meaningful results. Receiver coverage, terrain, transmitter equipment and reporting delay affect the sample.

FlyItalyADSB publishes a 30/minute and 300,000/month free allowance and a 500 km radius cap. The app reserves at most 27 requests in a rolling minute and 270,000 attempts per UTC calendar month. Use a dedicated free key. The ledger measures this server's attempts, including failures. Every viewer of the same region shares the cache. A survey run costs at most six requests; one region continuously refreshed every ten seconds would use 267,840 in 31 days before adaptive throttling. There are no paid integrations. [Limits](https://flyitalyadsb.com/data/api/docs/limits-and-errors/) · [Application caching](https://flyitalyadsb.com/data/products/apps/)

The displayed counts are derived from FlyItalyADSB and licensed under CC BY-SA 4.0. The regional view credits the provider and links the license. The original software is MIT-licensed. FlyItalyADSB permits caching for the product's users and restricts redistribution as a real-time feed for others. The public endpoint accepts validated half-degree grid identifiers and six presets and returns counts. [Terms](https://flyitalyadsb.com/terms/) · [Data license](https://creativecommons.org/licenses/by-sa/4.0/)

## Operator setup

On this VPS, use the existing root-owned mode-0600 systemd environment file. Edit it interactively:

```bash
sudoedit /etc/flyingobjects/backend.env
```

Enter FLYITALYADSB_API_KEY followed by an equals sign and the key on one line. Preserve other settings. systemd injects the value into the service process. For this update run:

```bash
cd /home/maestro/flyingobjects
sudo bash scripts/deploy.sh && bash scripts/check-regions.sh
```

For a later key-only change, restart flyingobjects.service after saving the file. The verification script queries the local application and prints one aggregate JSON report per region. It exits successfully only if all six regions return provider snapshots and at least one contains valid positions. Inspect snapshot time and status separately for freshness. Run the private report after at least one upstream attempt:

```bash
sudo -u flyingobjects /usr/bin/python3 /opt/flyingobjects/current/server/regional-status.py
```

The report reads only the service's private state. Cache and latency diagnostics are sampled at upstream completion; counters survive restarts. Raw responses, aircraft identifiers and visitor locations are never written by this adapter. No administrative HTTP endpoint is exposed.

## Astronomy and geographic catalogs

- Astronomy Engine 2.1.19 (Don Cross, MIT) supplies the ephemeris, precession/nutation rotations and the constellation region table. The B1875 boundary convention follows the IAU subdivision of the sky. Shipped geometry and interior label anchors are generated from the pinned package. [Astronomy Engine](https://github.com/cosinekitty/astronomy) · [Boundary definitions](https://pbarbier.com/constellations/boundaries.html)
- HYG v4.0 (David Nash / Astronexus, CC BY-SA 4.0) supplies 291 stellar positions through visual magnitude 3.5, excluding the Sun. The bundled stars.json is an adapted catalog with the same license. [HYG data and license](https://github.com/astronexus/HYG-Database/tree/main/hyg/CURRENT)
- GeoNames cities1000 supplies 172,108 populated places worldwide in the November 27, 2026 snapshot. It includes smaller towns and some administrative seats. Names and rounded coordinates are served as one compressed, local file under CC BY 4.0. Latitude indexing and great-circle distance limit labels to 100 statute miles. To keep the horizon legible we prioritize the nearest place in each 7.5° bearing sector and suppress overlapping labels. Settlement coverage and accuracy vary. Natural Earth’s 243 public-domain city centers provide a fallback during loading. [GeoNames data and terms](https://www.geonames.org/export/) · [Natural Earth terms](https://www.naturalearthdata.com/about/terms-of-use/)
- Stellarium's team provides the Modern sky culture's conventional line patterns. The 219 polylines for the 88 constellations were joined to Hipparcos identifiers in HYG v4.0 and exported in J2000 coordinates. The resulting figures.json is CC BY-SA 4.0. The official region at the view center is calculated independently using Astronomy Engine, including between the decorative lines. [Modern sky culture, credits and license](https://github.com/Stellarium/stellarium/tree/master/skycultures/modern) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

After npm ci, scripts/build-sky-catalog.py takes the HYG v4.0 compressed CSV and Natural Earth ne_110m_populated_places_simple GeoJSON to generate the original three catalogs. To regenerate the regional gazetteer and constellation figure assets, run `python3 scripts/build-reference-catalog.py cities1000.zip index.json hygdata_v40.csv.gz` with the [GeoNames archive](https://download.geonames.org/export/dump/cities1000.zip), [Stellarium Modern index](https://raw.githubusercontent.com/Stellarium/stellarium/master/skycultures/modern/index.json), and HYG v4.0 CSV. The input archives can change upstream. The Git revision records the shipped outputs. Redistribute the [catalog notices](public/sky-credits.txt) with the build.

## Historical research on the free tier

FlyItalyADSB documents seven days of tracks retrievable by aircraft identifier and date. The separate historical overflight search by location and time starts on Starter. Today's trace can be live, so a completed-day review is a better fit. The free tier can support review of an already known candidate inside the lookback window. It does not provide a general historical location search for an unknown observation. This was a documentation review; no historical API calls or paid upgrades were made. [Tracks and overflights](https://flyitalyadsb.com/data/api/docs/history/)

The terms allow product caching and publish data under CC BY-SA 4.0. The seven-day limit governs API retrieval. We found no specific retention period for a private per-case excerpt in the cited terms. Before introducing durable raw-data archives or public evidence extracts, settle the intended retention and sharing model with the provider, preserve attribution and derivative-data licensing, and account for coverage gaps. This release retains no historical aircraft archive. [Provider terms, sections 3, 5 and 6](https://flyitalyadsb.com/terms/)

Location consistency uses simplified Natural Earth 1:50m U.S. administrative boundaries. Coordinates stay on the device. A 3 km minimum boundary tolerance accounts for map generalization. Other regions show unavailable. [Source](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_1_states_provinces.geojson) · [Public-domain terms](https://www.naturalearthdata.com/about/terms-of-use/)

## Offline city labels and interface assets

The welcome screen and header share a browser-cached GeoNames gazetteer. The index includes U.S. cities1000 entries and international places with at least 15,000 residents or national-capital status. Search uses city, U.S. state or country names. Beyond 3 km the nearest place is prefixed with “Near”; beyond 160 km the site is labeled remote. This lookup sends no observer coordinates to a geocoder. Build the index using scripts/build-place-index.py with the existing GeoNames snapshot. Attribution is in public/sky-credits.txt. The Feather outline icons and their MIT license are bundled locally.
