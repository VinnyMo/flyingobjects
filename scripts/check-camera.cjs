const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
    executablePath: process.env.CHROMIUM_BINARY || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 430, height: 932 },
    });
    const origin = "http://127.0.0.1:4789";
    await page.route("**/capture-qa", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: `<button id=start>Start</button><button id=archive>Archive</button><canvas id=sky></canvas><dialog id=panel><h2></h2><div id=content></div></dialog><output></output><script type=module>import {createObservationCapture} from "/src/capture.ts";window.cap=createObservationCapture({canvas:sky,panel,content,showPanel(t){panel.querySelector('h2').textContent=t;panel.showModal()},skyAtCapture(){return {location:{lat:39.75121,lon:-83.951,alt:null,accuracyM:19,source:'device'},orientation:{heading:5,pitch:35,roll:0,accuracyDeg:8,source:'device',reference:'True north'}}},onCameraChange(){},notify(t){document.querySelector('output').textContent=t}});start.onclick=cap.startCamera;archive.onclick=cap.openArchive;</script>`,
      }),
    );
    let body,
      sessions = [];
    await page.route("**/api/alpha/*", async (r) => {
      const data = r.request().postDataJSON();
      assert.equal(r.request().headers()["x-flying-objects"], "1");
      if (r.request().url().endsWith("/session")) {
        sessions.push(data);
        await r.fulfill({
          json: { role: data.code === "sample" ? "observer" : "guest" },
        });
      } else {
        body = data;
        await r.fulfill({ json: { id: "synthetic-qa", status: "pending" } });
      }
    });
    await page.goto(origin + "/capture-qa");
    await page.waitForFunction(() => !!window.cap);
    await page.click("#start");
    await page.getByRole("button", { name: "Capture observation" }).click();
    await page
      .getByLabel("Private description")
      .fill("precise private observation");
    await page.getByRole("button", { name: "Save privately" }).click();
    await page.getByText("Saved in this browser.").waitFor();
    assert.equal(await page.evaluate(() => window.cap.isActive()), false);
    await page.reload();
    await page.waitForFunction(() => !!window.cap);
    await page.click("#archive");
    await page.getByRole("button", { name: /· Saved/ }).click();
    assert.equal(
      await page.getByLabel("Private description").inputValue(),
      "precise private observation",
    );
    await page
      .getByRole("button", { name: "Compare celestial objects" })
      .click();
    assert.equal(await page.locator("#content ul li").count(), 3);
    await page
      .getByRole("button", { name: "Prepare public submission" })
      .click();
    await page
      .getByLabel("Approximate observer region")
      .selectOption("United States · Ohio");
    await page
      .getByLabel("Public description")
      .fill("A synthetic camera test.");
    await page.getByLabel("I approve this image").check();
    await page.getByText("Submit for moderation").click();
    await page.getByLabel("Observer invitation code").fill("sample");
    await page.getByText("Submit for moderation").click();
    await page.getByText("Submitted for moderator review.").waitFor();
    assert.deepEqual(sessions, [{}, { code: "sample" }]);
    assert.deepEqual(Object.keys(body).sort(), [
      "consent",
      "photo",
      "publication",
    ]);
    assert.equal(body.publication.timeBlock, "");
    assert.ok(!JSON.stringify(body.publication).includes("39.75121"));
    assert.ok(!JSON.stringify(body.publication).includes("precise private"));
    const jpeg = Buffer.from(body.photo, "base64");
    assert.equal(jpeg.readUInt16BE(0), 0xffd8);
    assert.equal(jpeg.includes(Buffer.from("Exif\0\0")), false);
    page.once("dialog", (d) => d.accept());
    await page
      .getByRole("button", { name: "Delete private observation" })
      .click();
    await page.getByText("No saved observations.").waitFor();
    console.log(
      "PASS simulated camera capture, private persistence across reload, celestial review, explicit opt-in, session challenge, sanitized public payload and local delete",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
