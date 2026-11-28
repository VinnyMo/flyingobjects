import test from "node:test";
import assert from "node:assert/strict";
import { basis, relative, project, mile, select } from "../src/sky.ts";
const observer = { lat: 0, lon: 0, alt: 0 };
test("WGS84 equatorial arc and curvature", () => {
  const r = relative(observer, { ...observer, lon: 1 });
  assert.ok(Math.abs(r.v[0] - 111313.839) < 0.01);
  assert.ok(Math.abs(r.bearing - 90) < 1e-8);
  assert.ok(Math.abs(r.elevation + 0.5) < 1e-8);
  assert.ok(r.v[2] < -970);
});
test("north and overhead", () => {
  assert.equal(relative(observer, { ...observer, lat: 1 }).bearing, 0);
  const r = relative(observer, { ...observer, alt: 1000 });
  assert.equal(r.elevation, 90);
  assert.equal(r.slant, 1000);
  assert.equal(r.distance, 0);
});
test("perspective camera and moving horizon", () => {
  assert.deepEqual(project([0, 1, 0], basis(0, 0, 0), 100, 200, 200), {
    x: 100,
    y: 100,
  });
  assert.equal(project([0, -1, 0], basis(0, 0, 0), 100, 200, 200), null);
  assert.ok(project([0, 1, 0], basis(0, 25, 0), 100, 200, 200).y > 100);
  assert.ok(project([1, 1, 0], basis(0, 0, 30), 100, 200, 200).y < 100);
});
test("50 statute miles inclusive, nearest five, partial, empty, airborne only", () => {
  const rows = [100, 99, 98, 97, 96, 95, 50, 49].map((n) => ({
    distance: n * mile,
    ground: false,
  }));
  assert.deepEqual(select([...rows, { distance: 0, ground: true }]), [
    rows[7],
    rows[6],
  ]);
  assert.deepEqual(select(rows.slice(0, 6)), rows.slice(1, 6).reverse());
  assert.equal(select(rows.slice(0, 3)).length, 3);
  assert.deepEqual(select([]), []);
});
