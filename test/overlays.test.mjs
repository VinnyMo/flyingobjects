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
test("constellation figures rotate with the observer and above-horizon labels identify their actual regions", async () => {
  const { regionAt } = await import("../src/overlays.ts");
  const sky = skySnapshot(site, date, defaultLayers);
  assert.equal(sky.figures.length, 219);
  for (const {
    name,
    v: [e, n, u],
  } of sky.names.filter((label) => label.v[2] > 0)) {
    assert.equal(
      regionAt(
        site,
        date,
        (Math.atan2(e, n) * 180) / Math.PI,
        (Math.asin(u) * 180) / Math.PI,
      ),
      name,
    );
  }
  assert.equal(regionAt(site, date, 0, -1), null);
});
test("worldwide gazetteer includes smaller communities and only labels local settlements", async () => {
  const { readFileSync } = await import("node:fs");
  const { gunzipSync } = await import("node:zlib");
  const { horizonTowns, cardinal, formatTownDistance } =
    await import("../src/towns.ts");
  const towns = gunzipSync(
    readFileSync(new URL("../public/towns-v1.tsv.gz", import.meta.url)),
  )
    .toString()
    .trimEnd()
    .split("\n")
    .map((row) => {
      const [lat, lon, name] = row.split("\t");
      return [Number(lat), Number(lon), name];
    });
  assert.ok(towns.length > 150000);
  for (const [lat, lon] of [
    [41.6, -93.6],
    [-43.5, 172.6],
    [13, 80],
  ]) {
    const found = horizonTowns({ lat, lon, alt: 0 }, towns);
    assert.ok(found.length > 10 && found.every((t) => t.km <= 160.9344));
  }
  const dateline = { lat: 0, lon: 179.9, alt: 0 };
  assert.deepEqual(
    horizonTowns(dateline, [
      [0, -179.1, "Local"],
      [0, -178.6, "Distant"],
    ]).map((c) => c.name),
    ["Local"],
  );
  assert.equal(formatTownDistance(160.9344), "100 mi");
  assert.equal(formatTownDistance(160.9344, "km"), "161 km");
  assert.equal(cardinal(348.75), "N");
});
