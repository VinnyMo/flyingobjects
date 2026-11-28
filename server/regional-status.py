#!/usr/bin/env python3
"""Display service-owned aggregate counters. Run on the VPS as an administrator."""
from datetime import datetime, timezone
import json
from pathlib import Path
import time

state = Path("/var/lib/flyingobjects")
def load(name):
    try:
        return json.loads((state / name).read_text())
    except FileNotFoundError:
        return {}

ledger = load("regional-quota.json")
metrics = load("regional-diagnostics.json")
now = time.time() * 1000
used = ledger.get("count", 0) if ledger.get("month") == datetime.now(timezone.utc).strftime("%Y-%m") else 0
print(json.dumps({
    **metrics,
    "requestsLast60Seconds": sum(t > now - 60000 for t in ledger.get("times", [])),
    "reservedCallsThisMonth": used,
    "remainingOperationalAllowance": max(0, 270000 - used),
    "cacheHitFractionAtLastSample": metrics.get("cacheHits", 0) / max(1, metrics.get("requests", 0))
}, indent=2))
