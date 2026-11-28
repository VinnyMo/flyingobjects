import test from "node:test";
import assert from "node:assert/strict";
import { photoLocation } from "../src/photo-gps.ts";
import { regionCheck } from "../src/provenance.ts";
import { surveyCenter } from "../server/regional.mjs";
import { surveyCell } from "../src/location.ts";
test("survey keys carry a bounded coarse center", () => {
  assert.deepEqual(surveyCenter(surveyCell(39.9612, -82.9988)), [40, -83]);
  for (const id of [
    "cell-361-3",
    "cell-5-721",
    "cell-00-00",
    "39.9612,-82.9988",
  ])
    assert.equal(surveyCenter(id), null);
});
test("US region evidence distinguishes mismatch, coverage gaps and manual fixes", async () => {
  const fix = { lat: 39.9612, lon: -82.9988, accuracyM: 50, source: "device" };
  assert.equal(await regionCheck(fix, "United States · Ohio"), "Consistent");
  assert.equal(await regionCheck(fix, "United States · Iowa"), "Different");
  assert.equal(
    await regionCheck({ ...fix, source: "manual" }, "United States · Ohio"),
    "Unavailable",
  );
  assert.equal(await regionCheck(null, "Western Europe"), "Unavailable");
});
test("reads embedded GPS coordinates with hemisphere, rejects broken metadata", async () => {
  const t = Buffer.alloc(136);
  t.write("MM");
  t.writeUInt16BE(42, 2);
  t.writeUInt32BE(8, 4);
  t.writeUInt16BE(1, 8);
  function tag(p, id, type, n) {
    t.writeUInt16BE(id, p);
    t.writeUInt16BE(type, p + 2);
    t.writeUInt32BE(n, p + 4);
  }
  tag(10, 0x8825, 4, 1);
  t.writeUInt32BE(26, 18);
  t.writeUInt16BE(4, 26);
  tag(28, 1, 2, 2);
  t.write("N", 36);
  tag(40, 2, 5, 3);
  t.writeUInt32BE(80, 48);
  tag(52, 3, 2, 2);
  t.write("W", 60);
  tag(64, 4, 5, 3);
  t.writeUInt32BE(104, 72);
  [40, 0, 0, 83, 0, 0].forEach((v, i) => {
    t.writeUInt32BE(v, 80 + i * 8);
    t.writeUInt32BE(1, 84 + i * 8);
  });
  const h = Buffer.from([255, 216, 255, 225, 0, 0, 69, 120, 105, 102, 0, 0]);
  h.writeUInt16BE(t.length + 8, 4);
  const read = () => photoLocation(new Blob([h, t]));
  assert.deepEqual(await read(), {
    lat: 40,
    lon: -83,
    alt: null,
    accuracyM: null,
    source: "photo metadata",
  });
  t.writeUInt32BE(0xffffffff, 48);
  assert.equal(await read(), null);
});

test("import rejects disguised files before browser decoding", async () => {
  const { validateStill } = await import("../src/photo-gps.ts");
  await assert.rejects(
    validateStill(new Blob(["<svg></svg>"], { type: "image/png" })),
    /still JPEG or PNG/,
  );
});
