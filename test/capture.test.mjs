import assert from "node:assert/strict";
import test from "node:test";
import { celestialRegion, investigateSky } from "../src/local-archive.ts";

const equinox = "2024-03-20T12:07:00Z";
const equator = {
  lat: 0,
  lon: 0,
  alt: null,
  accuracyM: null,
  source: "manual",
};
const zenith = {
  heading: 0,
  pitch: 90,
  roll: 0,
  accuracyDeg: null,
  source: "manual",
  reference: "True north",
};

test("the equatorial noon zenith at the March equinox points into Pisces near the Sun", () => {
  const sky = { location: equator, orientation: zenith };
  assert.equal(celestialRegion(equinox, sky), "Pisces");
  const [first] = investigateSky(equinox, sky);
  assert.equal(first.name, "Sun");
  assert.ok(first.degrees < 1);
});

test("missing observer location or direction yields no estimated region or candidates", () => {
  for (const sky of [
    { location: null, orientation: zenith },
    { location: equator, orientation: null },
  ]) {
    assert.equal(celestialRegion(equinox, sky), null);
    assert.deepEqual(investigateSky(equinox, sky), []);
  }
});
