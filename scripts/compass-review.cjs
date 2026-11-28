// Render sensor and transition states against a disposable, synthetic device.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { strict: assert } = require("node:assert");
const [origin, dir] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BINARY,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 402, height: 874 },
      hasTouch: true,
      isMobile: true,
      permissions: ["geolocation", "camera"],
      geolocation: { latitude: 39.96, longitude: -83 },
    });
    await p.addInitScript(() => {
      DeviceOrientationEvent.requestPermission = async () =>
        window.grantMotion || "denied";
      const get = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      navigator.mediaDevices.getUserMedia = async (...args) => {
        await new Promise((r) => setTimeout(r, 600));
        return get(...args);
      };
    });
    const snap = (name) =>
      p.screenshot({ path: dir + "/" + name + ".jpg", quality: 75 });
    await p.goto(origin, { waitUntil: "domcontentloaded" });
    await snap("loading");
    await p.locator("#acquire").click();
    await p.locator("#panel").waitFor({ state: "hidden" });
    await p.locator("#layers").click();
    await snap("layers");
    await p.locator("#close").click();
    await p.locator("#enable").click();
    await p.locator("#enable[aria-pressed=false]").waitFor();
    await p
      .getByText("Motion access is off. You can still drag to explore.", {
        exact: true,
      })
      .waitFor();
    await snap("motion-denied");
    await p.evaluate(() => (window.grantMotion = "granted"));
    await p.locator("#enable").click();
    const pose = () =>
      p.evaluate(() =>
        window.dispatchEvent(
          new DeviceOrientationEvent("deviceorientation", {
            alpha: 30,
            beta: 80,
            gamma: 4,
          }),
        ),
      );
    await pose();
    await p.evaluate(() => (location.hash = "settings"));
    await p
      .getByRole("button", { name: /Calibrate compass|Compass setup/ })
      .click();
    await pose();
    await snap("compass-setup");
    await p.evaluate(() =>
      window.dispatchEvent(
        new DeviceOrientationEvent("deviceorientationabsolute", {
          alpha: 32,
          beta: 82,
          gamma: 1,
          absolute: true,
        }),
      ),
    );
    await p
      .getByText("Compass signal ready. Point your phone toward the sky.")
      .waitFor();
    await p.getByText("Waiting for a compass reading…").waitFor();
    await p.locator("#close").click();
    await p.evaluate(() => (location.hash = "observe"));
    await p.locator("#camera").click();
    await snap("camera-opening");
    await p.getByRole("button", { name: "Close camera" }).click();
    await p.waitForTimeout(650);
    assert.equal(await p.locator("#sky").isVisible(), true);
    await p.locator("#camera").click();
    await p
      .getByRole("button", { name: "Capture observation", exact: true })
      .waitFor();
    await snap("camera-active");
    await p.getByRole("button", { name: "2×", exact: true }).click();
    await snap("zoom");
    await p.getByLabel("Close camera").click();
    assert.equal(await p.locator("#sky").isVisible(), true);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
