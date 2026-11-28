import test from "node:test";
import assert from "node:assert/strict";
import { locationState, validLocation } from "../src/location.ts";
test("stale, invalid and very coarse fixes are excluded", () => {
  const now = Date.now(),
    v = {
      lat: 3,
      lon: 5,
      source: "device",
      alt: null,
      accuracyM: 10,
      timestamp: now,
    };
  assert.ok(validLocation(v));
  assert.equal(validLocation({ ...v, timestamp: now - 86400001 }, now), false);
  assert.equal(validLocation({ ...v, accuracyM: 8000 }), false);
  assert.equal(validLocation({ ...v, lat: NaN }), false);
  assert.ok(
    validLocation({ ...v, source: "manual", timestamp: now - 86400001 }),
  );
});
test("acquisition is deduplicated; refinement cannot override a manual change", async (t) => {
  const calls = [];
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(ok, no, options) {
        calls.push({ ok, no, options });
      },
    },
  });
  t.after(() => {
    delete navigator.geolocation;
    locationState.clear();
  });
  const a = locationState.acquire(),
    b = locationState.acquire();
  assert.equal(a, b);
  assert.equal(calls.length, 1);
  calls[0].ok({
    coords: { latitude: 39, longitude: -83, altitude: null, accuracy: 500 },
    timestamp: Date.now(),
  });
  await a;
  assert.equal(locationState.current.accuracyM, 500);
  assert.equal(calls.length, 2);
  locationState.manual(21, 74, null);
  calls[1].ok({
    coords: { latitude: 38, longitude: -84, altitude: 10, accuracy: 9 },
    timestamp: Date.now(),
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(locationState.current.source, "manual");
  assert.equal(locationState.current.lat, 21);
});
