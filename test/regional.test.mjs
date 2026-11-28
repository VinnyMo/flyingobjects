import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { regionalProvider, summarize } from "../server/regional.mjs";
const now = Date.UTC(2026, 10, 27),
  center = [39.9612, -82.9988];
const row = {
  lat: center[0],
  lon: center[1],
  alt_baro: 10000,
  seen_pos: 5,
  flight: " X ",
};
const payload = {
  now: now / 1000,
  ac: [
    row,
    { ...row, lat: 41 },
    { ...row, alt_baro: "ground" },
    { ...row, alt_baro: null },
    { ...row, lat: 91 },
    null,
  ],
};
function dir(t) {
  const path = mkdtempSync(join(tmpdir(), "regional-"));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
test("regional aggregate respects position, ground status, units and snapshot time", () => {
  const data = summarize(payload, center, now + 2000);
  assert.equal(data.records, 6);
  assert.equal(data.validPositions, 4);
  assert.equal(data.airborne, 2);
  assert.equal(data.airborneWithin50Mi, 1);
  assert.equal(data.unknownGroundStatus, 1);
  assert.equal(data.medianPositionAgeSeconds, 7);
  assert.equal(data.callsigns, 2);
  assert.throws(() => summarize({ ...payload, now: now }, center, now));
  assert.throws(() => summarize({}, center, now));
});
test("deduplicates a region, rejects arbitrary coordinates, masks errors, obeys retry-after", async (t) => {
  let calls = 0,
    time = now;
  const provider = regionalProvider({
    key: "fixture",
    stateDir: dir(t),
    clock: () => time,
    fetcher: async (url, opts) => {
      calls++;
      assert.equal(opts.headers["X-Api-Key"], "fixture");
      assert.equal(opts.headers["User-Agent"], "FlyingObjects/0.1");
      assert.ok(url.endsWith("/dist/100"));
      return calls === 1
        ? Response.json(payload)
        : new Response("private upstream detail", {
            status: 429,
            headers: { "Retry-After": "120" },
          });
    },
  });
  const get = () => provider.region("columbus");
  const [a, b] = await Promise.all([get(), get()]);
  assert.deepEqual(a, b);
  await get();
  assert.equal(calls, 1);
  assert.equal((await provider.region("1,2")).status, "unknown-region");
  time += 60000;
  const stale = await get();
  assert.equal(stale.status, "rate-limited");
  assert.equal(stale.stale, true);
  time += 60000;
  await get();
  assert.equal(calls, 2);
});
test("authentication, missing key and persistent monthly or minute ceiling", async (t) => {
  const path = dir(t);
  let calls = 0;
  const create = (key) =>
    regionalProvider({
      key,
      stateDir: path,
      clock: () => now,
      fetcher: async () => {
        calls++;
        return new Response(null, { status: 401 });
      },
    });
  assert.equal((await create("").region("phoenix")).status, "key-missing");
  assert.equal(
    (await create("fixture").region("phoenix")).status,
    "access-denied",
  );
  const file = join(path, "regional-quota.json"),
    ledger = JSON.parse(readFileSync(file));
  assert.equal(ledger.count, 1);
  for (const [count, times] of [
    [270000, []],
    [27, Array(27).fill(now)],
  ]) {
    writeFileSync(file, JSON.stringify({ ...ledger, count, times }));
    assert.equal(
      (await create("fixture").region("phoenix")).status,
      "rate-limited",
    );
  }
  assert.equal(calls, 1);
});
