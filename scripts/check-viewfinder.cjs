// A disposable synthetic video source keeps permission, optics and timing controllable.
const { chromium, webkit } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const [origin, output] = process.argv.slice(2);
async function run(engine, binary, name) {
  const browser = await engine.launch({
    executablePath: binary,
    ...(engine === chromium
      ? {
          args: [
            "--use-fake-device-for-media-stream",
            "--use-fake-ui-for-media-stream",
          ],
        }
      : {}),
  });
  const records = [];
  try {
    const p = await browser.newPage({
      viewport: { width: 440, height: 956 },
      hasTouch: true,
      isMobile: true,
      reducedMotion: "reduce",
    });
    p.setDefaultTimeout(15000);
    await p.context().grantPermissions(["camera"]);
    await p.addInitScript(() => {
      window.fixture = { delay: 0, hardware: false, deny: false, tracks: [] };
      const get = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      const fake = async () => {
        const cfg = window.fixture;
        await new Promise((r) => setTimeout(r, cfg.delay));
        if (cfg.deny) throw new DOMException("Denied", "NotAllowedError");
        const stream = await get({
          audio: false,
          video: { width: 640, height: 480 },
        });
        const track = stream.getVideoTracks()[0];
        cfg.tracks.push(track);
        let zoom = 1;
        track.getCapabilities = () =>
          cfg.hardware ? { zoom: { min: 1, max: 3, step: 0.5 } } : {};
        track.applyConstraints = async (c) => {
          zoom = c.advanced[0].zoom;
        };
        track.getSettings = () => ({
          facingMode: "environment",
          width: 640,
          height: 480,
          ...(cfg.hardware ? { zoom } : {}),
        });
        return stream;
      };
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: { getUserMedia: fake },
      });
    });
    await p.goto(origin);
    await p.getByText("Continue without location", { exact: true }).click();
    const shot = async (label) => {
      if (output)
        await p.screenshot({
          path: output + "/" + name + "-" + label + ".jpg",
          quality: 74,
        });
    };
    for (const [delay, hardware, rotate] of [
      [0, false, false],
      [250, true, false],
      [1000, false, true],
      [3000, true, false],
    ]) {
      await p.setViewportSize({ width: 440, height: 956 });
      const start = await p.evaluate(
        ({ delay, hardware }) => {
          Object.assign(fixture, { delay, hardware });
          const shell = document.querySelector("#viewfinder"),
            v = shell.querySelector("video"),
            t = performance.now();
          const rect = (e) => {
            const r = e.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height];
          };
          const log = (window.samples = []);
          document.querySelector("#camera").click();
          function sample() {
            const viewport = [
              0,
              0,
              visualViewport.width,
              visualViewport.height,
            ];
            log.push({
              ms: Math.round(performance.now() - t),
              state: shell.dataset.state,
              r: rect(shell),
              v: rect(v),
              opacity: +getComputedStyle(v).opacity,
              masked:
                getComputedStyle(shell.querySelector(".outside-controls"))
                  .backgroundColor === "rgb(8, 13, 20)",
              viewport,
              decoded: v.readyState >= 2 && v.videoWidth > 0,
            });
            if (shell.dataset.state === "opening")
              requestAnimationFrame(sample);
          }
          sample();
          return log[0];
        },
        { delay, hardware },
      );
      assert.equal(start.state, "opening");
      assert.equal(start.masked, true);
      if (delay === 3000) await shot("opening");
      if (rotate) await p.setViewportSize({ width: 956, height: 440 });
      if (delay === 3000) {
        await p.waitForTimeout(500);
        await shot("waiting");
      }
      try {
        await p.locator('#viewfinder[data-state="ready"]').waitFor();
      } catch (e) {
        console.error(
          name,
          delay,
          await p.evaluate(() => ({
            state: document.querySelector("#viewfinder").dataset.state,
            ready: document.querySelector("video").readyState,
            paused: document.querySelector("video").paused,
            error: document.querySelector("#content [role=status]")
              ?.textContent,
            frames: samples.length,
          })),
        );
        throw e;
      }
      await p.waitForFunction(() => samples.at(-1).state === "ready");
      const samples = await p.evaluate(() => window.samples);
      let maxError = 0;
      for (const s of samples) {
        for (const r of [s.r, ...(!s.masked && s.opacity > 0 ? [s.v] : [])])
          maxError = Math.max(
            maxError,
            ...r.map((n, i) => Math.abs(n - s.viewport[i])),
          );
        if (!s.masked && s.opacity > 0) assert.ok(s.decoded);
      }
      assert.ok(
        maxError <= 1,
        JSON.stringify(
          samples.find((s) =>
            s.r.some((v, i) => Math.abs(v - s.viewport[i]) > 1),
          ),
        ),
      );
      assert.equal(
        await p
          .locator("#viewfinder")
          .evaluate((s) => s.parentElement === document.body),
        true,
      );
      const slider = p.getByRole("slider", { name: "Zoom", exact: true }),
        rail = await slider.boundingBox(),
        shutter = await p.getByLabel("Capture observation").boundingBox(),
        size = p.viewportSize();
      assert.ok(
        rail.height > rail.width &&
          rail.width >= 44 &&
          rail.x + rail.width > size.width - 28 &&
          rail.x > shutter.x + shutter.width,
      );
      const setByMouse = async (from, to) => {
        const x = rail.x + rail.width / 2;
        await p.mouse.move(x, rail.y + from * rail.height);
        await p.mouse.down();
        await p.mouse.move(x, rail.y + to * rail.height, { steps: 10 });
        await p.mouse.up();
        return Number(await slider.inputValue());
      };
      const prefix =
        (hardware ? "hardware" : "digital") +
        (rotate ? "-landscape" : "-portrait");
      await shot(prefix + "-min");
      const mid = await setByMouse(0.95, 0.5);
      assert.ok(mid > 1);
      await shot(prefix + "-mid");
      const max = await setByMouse(0.5, 0.01);
      assert.equal(max, hardware ? 3 : 4);
      await shot(prefix + "-max");
      const low = await setByMouse(0.02, 0.97);
      assert.ok(low < mid);
      assert.equal(
        await p.locator(".zoom-controls span").innerText(),
        low + "×",
      );
      let pinchValue;
      if (engine === chromium) {
        const cdp = await p.context().newCDPSession(p);
        const y = Math.round(size.height / 2),
          x = Math.round(size.width / 3);
        for (const [type, points] of [
          [
            "touchStart",
            [
              { x: x - 20, y },
              { x: x + 20, y },
            ],
          ],
          [
            "touchMove",
            [
              { x: x - 40, y },
              { x: x + 40, y },
            ],
          ],
          ["touchEnd", []],
        ]) {
          await cdp.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: points,
          });
        }
        await cdp.detach();
        pinchValue = Number(await slider.inputValue());
        assert.ok(pinchValue > low);
        assert.equal(
          await p.locator(".zoom-controls span").innerText(),
          pinchValue + "×",
        );
      }
      records.push({
        delayMs: delay,
        method: hardware ? "camera" : "digital",
        first: start.r,
        last: samples.at(-1).r,
        readyMs: samples.at(-1).ms,
        frames: samples.length,
        maxEdgeErrorPx: maxError,
        rail,
        shutter,
        dragValues: [mid, max, low],
        pinchValue,
      });
      await p.getByLabel("Close camera").click();
      await p.waitForFunction(() => {
        const sky=document.querySelector("#sky");
        return sky.width && sky.height && sky.getContext("2d").getImageData(8,8,1,1).data[3] === 255;
      });
      await shot("closed");
    }
    await p.evaluate(() => (fixture.delay = 250));
    await p.locator("#camera").click();
    await p.getByLabel("Close camera").click();
    await p.waitForTimeout(500);
    assert.ok(
      await p.evaluate(() =>
        fixture.tracks.every((t) => t.readyState === "ended"),
      ),
    );
    await p.evaluate(() => (fixture.deny = true));
    await p.locator("#camera").click();
    await p
      .locator("#content")
      .getByText(/Camera permission denied/)
      .waitFor();
    assert.equal(await p.locator("#viewfinder").isVisible(), false);
    if (output)
      fs.writeFileSync(
        output + "/" + name + ".json",
        JSON.stringify(records, null, 2) + "\n",
      );
    console.log(
      name,
      JSON.stringify(
        records.map((r) => [r.delayMs, r.frames, r.readyMs, r.maxEdgeErrorPx]),
      ),
    );
  } finally {
    await browser.close();
  }
}
(async () => {
  if (output) fs.mkdirSync(output, { recursive: true });
  await run(chromium, process.env.CHROMIUM_BINARY, "chromium");
  if (process.env.CHECK_WEBKIT === "1")
    await run(webkit, process.env.WEBKIT_BINARY, "webkit");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
