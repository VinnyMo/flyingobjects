// Disposable Chromium profiles exercise denied permissions, coarse fixes and travel.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
(async () => {
  const origin = process.argv[2],
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_BINARY,
    });
  try {
    for (const scenario of [
      "denied",
      "timeout",
      "unavailable",
      "approximate",
      "returning",
      "manual",
    ]) {
      const page = await browser.newPage();
      await page.addInitScript((s) => {
        window.calls = [];
        if (s === "returning" || s === "manual")
          localStorage.setItem(
            "observer-location-v1",
            JSON.stringify({
              lat: 10,
              lon: 10,
              source: s === "manual" ? "manual" : "device",
              alt: null,
              timestamp: Date.now() - 600000,
              accuracyM: 100,
            }),
          );
        Object.defineProperty(navigator, "permissions", {
          configurable: true,
          value: { query: async () => ({ state: "granted" }) },
        });
        if (s === "approximate")
          Storage.prototype.setItem = function () {
            throw new DOMException("Private storage", "QuotaExceededError");
          };
        Object.defineProperty(navigator, "geolocation", {
          configurable: true,
          value: {
            getCurrentPosition(ok, no, options) {
              window.calls.push(options);
              if (["timeout", "denied", "unavailable"].includes(s)) {
                no({ code: s === "timeout" ? 3 : s === "unavailable" ? 2 : 1 });
                return;
              }
              ok({
                coords: {
                  latitude: 39.96,
                  longitude: -83,
                  altitude: null,
                  accuracy: s === "approximate" ? 9000 : 80,
                },
                timestamp: Date.now(),
              });
            },
          },
        });
      }, scenario);
      await page.goto(origin);
      if (scenario === "manual") {
        await page
          .locator("#feed")
          .filter({ hasText: /Manual location/ })
          .waitFor();
        assert.equal(await page.evaluate(() => calls.length), 0);
      } else if (scenario === "returning") {
        await page.waitForFunction(
          () =>
            window.calls.length > 0 &&
            localStorage.getItem("observer-location-v1").includes("39.96"),
        );
        assert.equal(await page.evaluate(() => calls[0].maximumAge), 0);
        assert.equal(await page.locator("#panel").isVisible(), false);
      } else {
        await page.locator("#acquire").click();
        if (scenario === "approximate") {
          await page.locator("#panel").waitFor({ state: "hidden" });
          await page
            .getByRole("button", { name: /Approximate location/ })
            .waitFor();
        } else {
          await page
            .locator("#loc-status")
            .filter({
              hasText:
                scenario === "timeout"
                  ? /timed out/
                  : scenario === "unavailable"
                    ? /could not get a position/
                    : /Safari Websites/,
            })
            .waitFor();
          await page.getByRole("button", { name: "Retry location" }).waitFor();
          await page.getByLabel("City or state").fill("Columbus Ohio");
          await page
            .getByRole("button", { name: "Columbus, Ohio", exact: true })
            .click();
          await page.locator("#panel").waitFor({ state: "hidden" });
        }
      }
      await page.close();
      console.log("PASS location", scenario);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
