# Data sources

Documentation checked 27 November 2026 (America/New_York). The only external aircraft source used by the regional view is FlyItalyADSB. The operator’s six-region authenticated production check returned live data for every region. It counted 204 records with valid positions, including 167 airborne and 145 airborne within 50 miles of their respective survey centers. Response latency ranged from 155 to 622 ms. These counts describe that snapshot.

## Regional traffic

The service sends GET requests to the v2 latitude/longitude/radius endpoint with decimal degrees and a radius in kilometers. It uses X-Api-Key and the User-Agent FlyingObjects/0.1. Each response contains a Unix epoch time in seconds and an ac array. The service discards individual records after counting them. These measurements use the aircraft endpoint, independently of the provider's public coverage statistics. [API](https://flyitalyadsb.com/data/api/) · [Endpoint reference](https://flyitalyadsb.com/data/api/docs/endpoints/) · [Provider repository](https://github.com/flyitalyadsb/adsb-api)

Six fixed 100 km survey circles cover Columbus, Des Moines, New York City, Phoenix, the Nebraska Sandhills and the central Colorado Rockies. The count within 50 statute miles uses a spherical distance relative to the survey center. The report counts a positioned record with numeric barometric altitude as airborne and excludes the ground sentinel. Records with missing barometric altitude have unknown ground status. Metadata counts describe airborne reports with a nonblank value. Median observation age includes seen_pos and the age of the source snapshot at receipt. Empty regions and missing fields are meaningful results. Receiver coverage, terrain, transmitter equipment and reporting delay affect the sample.

FlyItalyADSB publishes a 30/minute and 300,000/month free allowance and a 500 km radius cap. The app reserves at most 27 requests in a rolling minute and 270,000 attempts per UTC calendar month. Use a dedicated free key. The ledger measures this server's attempts, including failures. Every viewer of the same region shares the cache. A survey run costs at most six requests; one region continuously refreshed every ten seconds would use 267,840 in 31 days before adaptive throttling. There are no paid integrations. [Limits](https://flyitalyadsb.com/data/api/docs/limits-and-errors/) · [Application caching](https://flyitalyadsb.com/data/products/apps/)

The displayed counts are derived from FlyItalyADSB and licensed under CC BY-SA 4.0. The regional view credits the provider and links the license. The original software is MIT-licensed. FlyItalyADSB permits caching for the product's users and restricts redistribution as a real-time feed for others. The public endpoint accepts six region identifiers and returns counts. [Terms](https://flyitalyadsb.com/terms/) · [Data license](https://creativecommons.org/licenses/by-sa/4.0/)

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
