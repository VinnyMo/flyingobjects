/* Read-only visual QA. All archive, account and regional API responses are fixtures. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const fs = require("node:fs");
const path = require("node:path");
const [origin, phase] = process.argv.slice(2);
const root = path.join("design-review", phase);
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BINARY,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  try {
    for (const [width, height] of [
      [440, 956],
      [402, 874],
      [390, 844],
      [320, 568],
      [1440, 900],
      [956, 440],
    ]) {
      const dir = path.join(root, width + "x" + height);
      fs.mkdirSync(dir, { recursive: true });
      const ctx = await browser.newContext({
        viewport: { width, height },
        isMobile: width !== 1440,
        hasTouch: width !== 1440,
        geolocation: { latitude: 39.9612, longitude: -82.9988 },
        permissions: ["geolocation", "camera"],
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(7000);
      await page.route("**/api/**", (r) => {
        const url = r.request().url();
        if (r.request().method() !== "GET") return r.abort();
        let json = { role: "guest" };
        if (url.includes("/regions/"))
          json = {
            status: "live",
            snapshot: Date.now() / 1000,
            airborneWithin50Mi: 12,
            validPositions: 15,
            records: 15,
          };
        if (url.includes("/cases?")) json = { rows: [], page: 1, total: 0 };
        if (url.includes("/research?"))
          json = {
            total: 0,
            states: [],
            frequency: [],
            constellations: [],
            regions: [],
            explanations: [],
            quality: [],
            associations: [],
            resolved: [],
          };
        return r.fulfill({ json });
      });
      async function snap(name) {
        await page.waitForTimeout(130);
        if (
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          )
        )
          throw Error("Horizontal overflow " + name);
        await page.screenshot({ path: path.join(dir, name + ".png") });
      }
      await page.goto(origin);
      await page.locator("#acquire").waitFor();
      await snap("01-first-visit");
      const city = page.getByText("Choose a city", { exact: true });
      if (await city.count()) {
        await city.click();
        await page.getByLabel("City or state").fill("Columbus");
        await page.locator("#city-results button").first().waitFor();
      } else await page.locator("#manual-location summary").click();
      await snap("02-location");
      await page.locator("#acquire").click();
      await page.locator("#panel").waitFor({ state: "hidden" });
      await page.waitForTimeout(350);
      await snap("03-observe");
      await page.reload();
      await page.locator("#camera").waitFor();
      await snap("03-returning");
      await page.locator("#menu").click();
      await snap("04-menu");
      await page.keyboard.press("Escape");
      await page.locator("#primary").waitFor({ state: "hidden" });
      for (const [hash, name] of [
        ["aircraft", "05-aircraft"],
        ["cases", "06-archive"],
        ["research", "07-research"],
        ["account", "08-account"],
        ["settings", "09-settings"],
      ]) {
        await page.evaluate((h) => (location.hash = h), hash);
        await page.locator("#workspace h1").waitFor();
        await snap(name);
      }
      await page.getByRole("button", { name: "Compass setup" }).click();
      await snap("09-compass");
      await page.locator("#close").click();
      await page.evaluate(() => (location.hash = "observe"));
      await page.locator("#camera").click();
      await snap("10-opening");
      await page.getByRole("button", { name: "Capture observation" }).waitFor();
      await snap("10-camera");
      await page
        .getByRole("button", { name: "Import photograph", exact: true })
        .click();
      await page
        .locator("#content input[type=file]")
        .waitFor({ state: "attached" });
      await snap("10-photograph");
      // A generated test pattern remains private to this disposable browser context.
      const png = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 640;
        c.height = 400;
        const g = c.getContext("2d");
        g.fillStyle = "#436b86";
        g.fillRect(0, 0, 640, 400);
        g.fillStyle = "#314e42";
        g.fillRect(0, 282, 640, 118);
        g.fillStyle = "#d9e5ec";
        g.fillRect(300, 155, 40, 2);
        return c.toDataURL().split(",")[1];
      });
      const importRow = page
        .locator("#content summary")
        .filter({ hasText: "Import a photograph" });
      if (
        (await importRow.count()) &&
        !(await page.locator("#content input[type=file]").isVisible())
      )
        await importRow.click();
      await page.locator("#content input[type=file]").setInputFiles({
        name: "fixture.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
      await page
        .locator("#content input[type=datetime-local]")
        .fill("2026-01-12T15:00");
      await page
        .getByText("Review imported photograph", { exact: true })
        .click();
      await page.locator("img.observation-photo").waitFor();
      await snap("11-review");
      if (phase === "after") {
        await page.getByRole("button", { name: "Close panel" }).click();
        if (width !== 1440) {
          await page.evaluate(() =>
            Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
              configurable: true,
              value: async () => "granted",
            }),
          );
          await page.locator("#enable").click();
          await page.evaluate(() =>
            window.dispatchEvent(
              new DeviceOrientationEvent("deviceorientationabsolute", {
                alpha: 45,
                beta: 102,
                gamma: 12,
                absolute: true,
              }),
            ),
          );
          await page.waitForFunction(
            () =>
              document.querySelector("#enable").getAttribute("aria-pressed") ===
              "true",
          );
          await snap("12-sensor-view");
        }
        await page.locator("#menu").click();
        await page.goBack();
        await page.locator("#drawer").waitFor({ state: "hidden" });
        await page.route("**/api/alpha/cases?*", (r) =>
          r.fulfill({
            json: {
              page: 1,
              total: 1,
              rows: [
                {
                  id: "66600000-0000-4000-8000-000000000000",
                  demo: 1,
                  constellation: "Ursa Major",
                  day: "2026-01-12",
                  region: "United States · Ohio",
                  classification: "Unidentified",
                  visibility: "published",
                  description: "Synthetic review fixture.",
                },
              ],
            },
          }),
        );
        await page.route("**/api/alpha/cases/*/image", (r) =>
          r.fulfill({
            contentType: "image/png",
            body: Buffer.from(png, "base64"),
          }),
        );
        await page.evaluate(() => (location.hash = "cases"));
        await page.locator(".case-card img").waitFor();
        await snap("13-fixture-case");
      }
      await ctx.close();
      console.log(phase, width, height);
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
