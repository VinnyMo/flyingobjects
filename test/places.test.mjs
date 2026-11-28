import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { findCities, nearbyName } from "../src/places.ts";

test("local city search and header labels share one cached gazetteer", async (t) => {
  const sample = "Columbus\tOhio\t39.96\t-83\nColumbus\tGeorgia\t32.46\t-84.99\nSão Paulo\tBR\t-23.55\t-46.63";
  const request = t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "/places-v1.tsv.gz");
    return new Response(gzipSync(sample));
  });
  assert.equal((await findCities("Ohio"))[0].name, "Columbus");
  assert.equal((await findCities("sao paulo"))[0].region, "Brazil");
  assert.equal(await nearbyName({ lat: 39.96, lon: -83 }), "Columbus, Ohio");
  assert.equal(await nearbyName({ lat: 40.05, lon: -83 }), "Near Columbus, Ohio");
  assert.equal(await nearbyName({ lat: 0, lon: 0 }), "Remote observing site");
  assert.equal(request.mock.callCount(), 1);
});
