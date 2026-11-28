import assert from "node:assert/strict";
import test from "node:test";
import { devicePose, enableSensors } from "../src/sensors.ts";

function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-7,
    `${actual} differs from ${expected}`,
  );
}
test("upright phone faces north, then west after positive alpha rotation", () => {
  const north = devicePose(0, 90, 0, 0);
  close(north.heading, 0);
  close(north.pitch, 0);
  close(north.roll, 0);
  close(devicePose(90, 90, 0, 0).heading, 270);
});
test("tilting up, screen rotation and flat device use correct camera axes", () => {
  close(devicePose(0, 120, 0, 0).pitch, 30);
  close(devicePose(0, 90, 0, 90).roll, 90);
  close(devicePose(0, 90, 0, 270).roll, -90);
  close(devicePose(0, 0, 0, 0).pitch, -90);
  close(devicePose(0, 180, 0, 0).pitch, 90);
});
test("secure-context, missing sensor and explicit denial fallbacks", async (t) => {
  const win = Object.assign(new EventTarget(), {
    isSecureContext: false,
    clearTimeout,
    setTimeout,
  });
  // Node exposes navigator via a configurable getter.
  for (const [name, value] of Object.entries({
    window: win,
    screen: {},
    navigator: {},
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  let status;
  const start = () =>
    enableSensors(assert.fail, (message) => {
      status = message;
    });
  start()();
  assert.match(status, /HTTPS/);
  win.isSecureContext = true;
  start()();
  assert.match(status, /Orientation unavailable/);
  let requested = false,
    cleared = false;
  win.DeviceOrientationEvent = {
    requestPermission() {
      requested = true;
      return Promise.resolve("denied");
    },
  };
  navigator.geolocation = {
    watchPosition(_success, fail) {
      fail({ code: 1 });
      return 0;
    },
    clearWatch(id) {
      assert.equal(id, 0);
      cleared = true;
    },
  };
  const stop = start();
  assert.ok(requested, "permission requested in calling gesture");
  await Promise.resolve();
  assert.match(status, /Orientation denied/);
  stop();
  assert.equal(cleared,false);
});
