import test from "node:test";
import assert from "node:assert/strict";
import { skySnapshot, cityDirection, defaultLayers } from "../src/overlays.ts";
import {
  AstroTime,
  Constellation,
  Rotation_HOR_EQJ,
  RotateVector,
  Vector,
  EquatorFromVector,
  Observer,
} from "astronomy-engine";
const date = new Date("2024-03-20T12:00:00Z"),
  site = { lat: 0, lon: 0, alt: 0 };
test("equinox Greenwich noon Sun near zenith, midnight below horizon", () => {
  const sky = skySnapshot(site, date, defaultLayers);
  assert.ok(sky.bodies.find((b) => b.name === "Sun").v[2] > 0.995);
  const night = skySnapshot(site, new Date(+date + 43200000), defaultLayers);
  assert.ok(night.bodies.find((b) => b.name === "Sun").v[2] < -0.995);
  assert.equal(sky.bodies.length, 9);
  assert.ok(sky.stars.length > 250 && sky.edges.length > 500);
});
test("all 88 label positions map back into their IAU regions", () => {
  const time = new AstroTime(date),
    rot = Rotation_HOR_EQJ(time, new Observer(0, 0, 0));
  const labels = skySnapshot(site, date, defaultLayers).names;
  assert.equal(labels.length, 88);
  for (const {
    name,
    v: [e, n, u],
  } of labels) {
    const eq = EquatorFromVector(RotateVector(rot, new Vector(n, -e, u, time)));
    const region = Constellation(eq.ra, eq.dec);
    assert.equal(region.symbol === "Ant" ? "Antlia" : region.name, name);
  }
});
test("observer change reverses Sun altitude and disabling layers empties each collection", () => {
  const sky = skySnapshot({ ...site, lon: 180 }, date, defaultLayers);
  assert.ok(sky.bodies.find((b) => b.name === "Sun").v[2] < -0.995);
  const hidden = skySnapshot(
    site,
    date,
    Object.fromEntries(Object.keys(defaultLayers).map((k) => [k, false])),
  );
  for (const group of Object.values(hidden)) assert.equal(group.length, 0);
});
test("city horizon uses initial geographic bearing and surface distance across dateline", () => {
  const c = cityDirection({ ...site, lon: 179 }, 0, -179);
  assert.ok(Math.abs(c.bearing - 90) < 1e-6);
  assert.ok(Math.abs(c.km - 222.39) < 0.1);
  assert.equal(c.v[2], 0);
});
