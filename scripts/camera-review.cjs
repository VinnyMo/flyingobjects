const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const [origin, phase] = process.argv.slice(2);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BINARY,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    for (const [width, height] of [
      [402, 874],
      [874, 402],
      [1440, 900],
    ]) {
      const p = await browser.newPage({
        viewport: { width, height },
        hasTouch: width !== 1440,
        geolocation: { latitude: 39.96, longitude: -83 },
        permissions: ["geolocation", "camera"],
      });
      p.setDefaultTimeout(8000);
      await p.route("**/api/**", (r) =>
        r.request().method() === "GET"
          ? r.fulfill({ json: { role: "guest" } })
          : r.abort(),
      );
      const dir = "design-review/camera-" + phase + "/" + width + "x" + height;
      if (phase !== "check") fs.mkdirSync(dir, { recursive: true });
      const snap = (name) =>
        phase === "check"
          ? Promise.resolve()
          : p.screenshot({ path: dir + "/" + name + ".png" });
      const candidate = phase !== "before",
        hardware = width === 1440,
        annotated = width === 874;
      if (candidate)
        await p.addInitScript(
          ({ hardware, annotated }) => {
            Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
              configurable: true,
              value: async () => "granted",
            });
            const get = navigator.mediaDevices.getUserMedia.bind(
              navigator.mediaDevices,
            );
            navigator.mediaDevices.getUserMedia = async (constraints) => {
              if (constraints.audio !== false)
                throw Error("Unexpected audio request");
              const stream = await get(constraints),
                track = stream.getVideoTracks()[0];
              window.testTrack = track;
              const settings = track.getSettings.bind(track);
              let zoom = 1;
              track.getCapabilities = () =>
                hardware ? { zoom: { min: 1, max: 3, step: 0.5 } } : {};
              track.applyConstraints = async (c) => {
                if (!hardware) throw Error();
                zoom = c.advanced[0].zoom;
              };
              track.getSettings = () => ({
                ...settings(),
                facingMode: "environment",
                ...(hardware ? { zoom } : {}),
                ...(annotated ? { horizontalFieldOfView: 64 } : {}),
              });
              return stream;
            };
          },
          { hardware, annotated },
        );
      await p.goto(origin);
      assert.ok(await p.evaluate(() => isSecureContext));
      console.log(
        "Geolocation allowed by policy:",
        await p.evaluate(() =>
          document.featurePolicy?.allowsFeature("geolocation"),
        ),
      );
      await p.locator("#acquire").waitFor();
      await snap("welcome");
      if (!candidate || annotated) {
        await p.locator("#acquire").click();
        await p.locator("#panel").waitFor({ state: "hidden" });
        if (annotated && candidate) {
          await p.locator("#enable").click();
          await p.evaluate(() =>
            window.dispatchEvent(
              new DeviceOrientationEvent("deviceorientationabsolute", {
                alpha: 18,
                beta: 95,
                gamma: 0,
                absolute: true,
              }),
            ),
          );
          await p
            .getByRole("button", { name: "Motion", pressed: true })
            .click();
          await p
            .getByRole("button", { name: "Motion", pressed: false })
            .click();
        }
        await p.locator("#camera").click();
      } else
        await p
          .getByRole("button", { name: "Open camera", exact: true })
          .click();
      await p
        .getByRole("button", { name: "Capture observation", exact: true })
        .waitFor();
      if (candidate) {
        assert.equal(await p.locator("#sky").isVisible(), false);
        assert.equal(await p.locator(".app-header").isVisible(), false);
        await p.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
        await p
          .locator(
            'input[aria-valuetext="' +
              (hardware ? "Camera zoom" : "Digital zoom") +
              ' · 2×"]',
          )
          .waitFor();
        if (annotated) {
          const cdp = await p.context().newCDPSession(p);
          for (const [type, points] of [
            [
              "touchStart",
              [
                { x: 130, y: 170 },
                { x: 200, y: 170 },
              ],
            ],
            [
              "touchMove",
              [
                { x: 100, y: 170 },
                { x: 230, y: 170 },
              ],
            ],
            ["touchEnd", []],
          ]) {
            await cdp.send("Input.dispatchTouchEvent", {
              type,
              touchPoints: points,
            });
          }
          assert.ok(
            Number(await p.getByLabel("Zoom", { exact: true }).inputValue()) >
              2,
          );
          await p.getByRole("slider", { name: "Zoom", exact: true }).fill("2");
          await p.evaluate(() =>
            window.dispatchEvent(
              new DeviceOrientationEvent("deviceorientationabsolute", {
                alpha: 18,
                beta: 95,
                gamma: 0,
                absolute: true,
              }),
            ),
          );
        }
      }
      await snap("camera");
      await p
        .getByRole("button", { name: "Capture observation", exact: true })
        .click();
      await p.getByLabel("Private description").waitFor();
      if (candidate) {
        assert.equal(
          await p.evaluate(() => window.testTrack.readyState),
          "ended",
        );
        const record = await p.evaluate(async () => {
          const db = await new Promise((ok) => {
            const req = indexedDB.open("flyingobjects-private-observations");
            req.onsuccess = () => ok(req.result);
          });
          const read = (store, method, ...args) =>
            new Promise((ok) => {
              const r = db
                .transaction(store)
                .objectStore(store)
                [method](...args);
              r.onsuccess = () => ok(r.result);
            });
          const [note] = await read("notes", "getAll");
          const blob = await read("photos", "get", note.id),
            im = await createImageBitmap(blob);
          const result = { note, width: im.width, height: im.height };
          im.close();
          db.close();
          return result;
        });
        const c = record.note.camera.composition;
        assert.equal(c.method, hardware ? "camera" : "digital");
        assert.equal(c.factor, 2);
        assert.equal(record.width, record.note.camera.width);
        assert.equal(record.height, record.note.camera.height);
        assert.ok(c.crop.width <= 1 && c.crop.height <= 1);
        if (!hardware)
          assert.ok(c.crop.width <= 0.501 && c.crop.height <= 0.501);
        if (annotated) {
          const wipe = p.getByRole("slider", {
            name: "Photo comparison divider",
          });
          await wipe.waitFor();
          const geometry = () =>
            p.locator(".photo-stage").evaluate((s) => {
              const a = s.getBoundingClientRect(),
                b = s.querySelector("img").getBoundingClientRect();
              return [b.x - a.x, b.y - a.y, b.width, b.height];
            });
          const box = await geometry();
          await wipe.focus();
          await wipe.press("ArrowRight");
          assert.equal(await wipe.inputValue(), "51");
          const stage = await wipe.boundingBox();
          await p.mouse.click(
            stage.x + stage.width * 0.7,
            stage.y + stage.height / 2,
          );
          assert.ok(Number(await wipe.inputValue()) > 50);
          await p.touchscreen.tap(
            stage.x + stage.width * 0.3,
            stage.y + stage.height / 2,
          );
          assert.ok(Number(await wipe.inputValue()) < 50);
          await p
            .getByRole("button", { name: "Original", exact: true })
            .click();
          assert.equal(await wipe.inputValue(), "100");
          await p
            .getByRole("button", { name: "Annotated", exact: true })
            .click();
          assert.equal(await wipe.inputValue(), "0");
          assert.deepEqual(await geometry(), box);
          await wipe.focus();
          await wipe.press("Home");
          await wipe.press("End");
          await p.mouse.click(
            stage.x + stage.width / 2,
            stage.y + stage.height / 2,
          );
        } else {
          assert.equal(record.note.sky.location, null);
          await p.getByText(/Spatial annotations unavailable/).waitFor();
        }
      }
      await snap("review");
      if (candidate && hardware) {
        await p.getByRole("button", { name: "Close panel" }).click();
        await p.locator("#camera").click();
        await p.locator('input[aria-valuetext="Camera zoom · 1×"]').waitFor();
        await p.getByRole("button", { name: "Close camera" }).click();
        assert.equal(await p.evaluate(() => testTrack.readyState), "ended");
        await p.locator("#sky").waitFor();
        await p.evaluate(async () => {
          const db = await new Promise((ok) => {
            const r = indexedDB.open("flyingobjects-private-observations");
            r.onsuccess = () => ok(r.result);
          });
          await new Promise((ok) => {
            const tx = db.transaction("notes", "readwrite"),
              s = tx.objectStore("notes"),
              r = s.openCursor();
            r.onsuccess = () => {
              const n = r.result.value;
              delete n.camera.composition;
              n.description = "Older local photo";
              s.put(n);
            };
            tx.oncomplete = ok;
          });
          db.close();
        });
        await p.evaluate(() => (location.hash = "account"));
        await p
          .getByRole("button", { name: "Private drafts on this device" })
          .click();
        await p.locator("#content button.row").first().click();
        await p.getByText(/no recorded camera geometry/).waitFor();
        assert.equal(
          await p.getByLabel("Private description").inputValue(),
          "Older local photo",
        );
      }
      await p.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
