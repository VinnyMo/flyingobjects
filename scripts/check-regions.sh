#!/usr/bin/env bash
# Operator check against the local application's shared cache and budget.
set -eu
python3 - <<'PY'
import json, urllib.request, sys
regions = ("columbus","des-moines","new-york","phoenix","nebraska-sandhills","central-rockies")
print("Source: FlyItalyADSB https://flyitalyadsb.com/ · derived counts · https://creativecommons.org/licenses/by-sa/4.0/")
valid = False
success = True
for region in regions:
    try:
        with urllib.request.urlopen("http://127.0.0.1:4763/api/regions/" + region,timeout=12) as r:
            report=json.load(r)
    except (OSError, ValueError):
        report={"status":"unavailable"}
    print(json.dumps({"region":region, **report}), flush=True)
    good = report.get("status") in ("live","empty","delayed") and not report.get("stale")
    success &= good
    valid |= good and report.get("validPositions",0)>0
sys.exit(0 if valid and success else 1)
PY
