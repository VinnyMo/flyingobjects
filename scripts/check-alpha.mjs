// Run against dist/ with synthetic browser media and a disposable SQLite archive.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, extname, resolve, sep } from "node:path";
import { alphaService } from "../server/alpha.mjs";
import { spawnSync } from "node:child_process";
import { openArchive, dayMs } from "../server/archive-db.mjs";
import { makeServer } from "../server/server.mjs";
const { chromium, webkit } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const directory = await mkdtemp(join(tmpdir(), "flyingobjects-browser-"));
let backend, browser;
const root = resolve("dist");
const server = createServer(async (req, res) => {
  if (req.url.startsWith("/api/")) return backend.emit("request", req, res);
  const pathname = new URL(req.url, "http://localhost").pathname;
  const file = resolve(
    root,
    "." + (pathname === "/" ? "/index.html" : pathname),
  );
  if (!file.startsWith(root + sep)) {
    res.writeHead(404);
    return res.end();
  }
  try {
    const bytes = await readFile(file);
    res.setHeader(
      "Content-Type",
      { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" }[
        extname(file)
      ] || "application/octet-stream",
    );
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let now = Date.now();
  const alpha = alphaService({ directory, origin, clock: () => now });
  backend = makeServer({
    alpha,
    regional: {
      region(id) {
        if (id === "cell-260-194")
          return {
            status: "live",
            snapshot: now / 1000,
            airborneWithin50Mi: 5,
            validPositions: 6,
            records: 6,
          };
        throw Error("Unexpected upstream survey");
      },
    },
  });
  const db = openArchive(directory);
  const provision = spawnSync("/usr/bin/python3", [
    "-I",
    "-c",
    "import runpy,sqlite3,sys; a=runpy.run_path('server/admin.py'); a['provision'](sqlite3.connect(sys.argv[1]),'fixture_admin','synthetic-operator-password')",
    join(directory, "observations.sqlite"),
  ]);
  assert.equal(provision.status, 0, provision.stderr.toString());
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BINARY || undefined,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  async function shot(p, name) {
    if (
      process.env.DESIGN_SHOTS &&
      [
        "moderator",
        "private-archive",
        "case-details",
        "observer-account",
      ].includes(name)
    ) {
      const saved = p.viewportSize();
      for (const [width, height] of [
        [440, 956],
        [402, 874],
        [390, 844],
        [320, 568],
        [956, 440],
        [1440, 900],
      ]) {
        await p.setViewportSize({ width, height });
        await p.screenshot({
          path: join(
            process.env.DESIGN_SHOTS,
            "..",
            width + "x" + height,
            name + ".jpg",
          ),
          quality: 72,
        });
      }
      await p.setViewportSize(saved);
    }
    if (process.env.DESIGN_SHOTS)
      await p.screenshot({
        path: join(process.env.DESIGN_SHOTS, name + ".jpg"),
        quality: 72,
      });
  }
  async function nav(p, name) {
    await p.getByRole("button", { name: "Menu", exact: true }).click();
    await p
      .locator("#primary")
      .getByRole("link", { name, exact: true })
      .click();
  }
  async function manual(p) {
    const picker = p.getByLabel("City or state");
    if (!(await picker.isVisible()))
      await p.getByRole("button", { name: "Choose a city" }).click();
    await picker.fill("Columbus Ohio");
    await p
      .locator("#city-results")
      .getByRole("button", { name: "Columbus, Ohio", exact: true })
      .click();
  }
  async function credentials(p, user, pw, create = false) {
    if (create)
      await p.getByRole("button", { name: "Create an account" }).click();
    await shot(p, create ? "registration" : "sign-in");
    await p.getByLabel("Username", { exact: true }).fill(user);
    await p.getByLabel("Password", { exact: true }).fill(pw);
    await p
      .getByRole("button", {
        name: create ? "Create account" : "Sign in",
        exact: true,
      })
      .click();
  }
  const profile = {
    viewport: { width: 430, height: 932 },
    isMobile: true,
    hasTouch: true,
  };
  const desktop = await browser.newPage();
  await desktop.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_ok, no) => no({ code: 1 }) },
    });
  });
  await desktop.goto(origin + "/#account");
  await desktop
    .getByRole("button", { name: "Use my location", exact: true })
    .click();
  await desktop.getByText(/Location access is off/).waitFor();
  await shot(desktop, "permission-denied");
  await manual(desktop);
  await credentials(
    desktop,
    "field_observer",
    "synthetic-field-password",
    true,
  );
  await desktop.getByText("field_observer · observer").waitFor();
  await shot(desktop, "observer-account");
  const page = await browser.newPage({
    ...profile,
    permissions: ["geolocation"],
    geolocation: { latitude: 39.9612, longitude: -82.9988, accuracy: 12 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const original = navigator.geolocation.getCurrentPosition.bind(
      navigator.geolocation,
    );
    navigator.geolocation.getCurrentPosition = (...args) => {
      sessionStorage.setItem(
        "fix-count",
        String(Number(sessionStorage.getItem("fix-count")) + 1),
      );
      original(...args);
    };
    Object.defineProperty(DeviceOrientationEvent, "requestPermission", {
      value: async () => "granted",
      configurable: true,
    });
  });
  await page.goto(origin);
  await page
    .getByRole("button", { name: "Use my location", exact: true })
    .click();
  await page.waitForFunction(() => !document.querySelector("#panel").open);
  await shot(page, "manual");
  await page.reload();
  assert.equal(await page.locator("#panel").evaluate((d) => d.open), false);
  await nav(page, "Aircraft");
  await page.getByText("Live", { exact: true }).waitFor();
  assert.equal(await page.locator("#workspace select").count(), 0);
  await nav(page, "Observe");
  await page.getByRole("button", { name: "Motion" }).click();
  assert.equal(await page.locator("#panel").evaluate((d) => d.open), false);
  await page.evaluate(() =>
    window.dispatchEvent(
      new DeviceOrientationEvent("deviceorientation", {
        alpha: 0,
        beta: 90,
        gamma: 0,
        absolute: true,
      }),
    ),
  );
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("fix-count")),
    "1",
  );
  await shot(page, "motion");
  await page.getByRole("button", { name: "Camera", exact: true }).click();
  await shot(page, "photo-opening");
  await page.getByRole("button", { name: "Capture observation" }).waitFor();
  await shot(page, "photo-active");
  await page.getByRole("button", { name: "Capture observation" }).click();
  await page
    .getByLabel("Private description")
    .fill("Private synthetic field note");
  await shot(page, "private-review");
  await page.getByRole("button", { name: "Save observation" }).click();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await page
    .getByLabel("Approximate observer region")
    .selectOption("United States · Ohio");
  await page
    .getByLabel("Public description")
    .fill("Public synthetic observation.");
  await shot(page, "submission-preview");
  await page.getByRole("button", { name: "Sign in to submit" }).click();
  await credentials(page, "field_observer", "synthetic-field-password");
  await page.getByLabel("Public description").waitFor();
  assert.equal(
    await page.getByLabel("Public description").inputValue(),
    "Public synthetic observation.",
  );
  assert.equal(
    await page.getByLabel("I approve this image").isChecked(),
    false,
  );
  await page.getByLabel("I approve this image").check();
  await page.getByText("Submit for moderation").click();
  await page.getByText("Submitted for moderator review.").waitFor();
  await page.getByLabel("Close panel").click();
  assert.equal(
    db
      .prepare("SELECT count(*) AS n FROM cases WHERE visibility='published'")
      .get().n,
    0,
  );
  now += 3 * dayMs;
  const reviewer = await browser.newPage();
  await reviewer.goto(origin + "/#account");
  await manual(reviewer);
  await credentials(reviewer, "fixture_admin", "synthetic-operator-password");
  await reviewer.getByText("fixture_admin · admin").waitFor();
  await nav(reviewer, "Administration");
  await shot(reviewer, "admin");
  await reviewer.getByRole("button", { name: "Generate invitation" }).click();
  const issuedCode = reviewer
    .locator("#workspace output")
    .filter({ hasText: "Copy this one-time code" });
  await issuedCode.waitFor();
  const code = (await issuedCode.innerText()).split(": ").pop();
  await nav(desktop, "Account");
  await desktop.getByText("Moderator invitation", { exact: true }).click();
  await desktop.getByLabel("Moderator code").fill(code);
  await desktop.getByRole("button", { name: "Redeem invitation" }).click();
  await desktop.getByText("field_observer · moderator").waitFor();
  await desktop.getByRole("button", { name: "Menu", exact: true }).click();
  assert.equal(
    await desktop.locator('#primary a[href="#admin"]').isVisible(),
    false,
  );
  await desktop
    .locator("#primary")
    .getByRole("link", { name: "Moderation", exact: true })
    .click();
  await desktop.locator("article a").first().click();
  await desktop
    .getByLabel("Review assessment")
    .fill("Synthetic acceptance fixture.");
  await shot(desktop, "moderator");
  await desktop.getByText("Approve publication").click();
  await desktop.getByText("Save assessment").waitFor();
  await nav(reviewer, "Moderation");
  await reviewer.getByText(/empty/i).waitFor();
  await nav(page, "Research");
  await page.locator(".metrics strong").first().waitFor();
  assert.equal(
    await page.locator(".metrics strong").first().textContent(),
    "1",
  );
  await nav(page, "UFO Archive");
  await page.locator("article a").first().click();
  assert.ok(
    await page.locator("#workspace img").evaluate(async (i) => {
      await i.decode();
      return i.naturalWidth > 0;
    }),
  );
  await shot(page, "case-details");
  await nav(desktop, "Observe");
  await desktop.getByRole("button", { name: "Camera", exact: true }).click();
  await desktop
    .getByRole("button", { name: "Import photograph", exact: true })
    .click();
  const sample = await desktop.evaluate(
    () => document.createElement("canvas").toDataURL("image/png").split(",")[1],
  );
  await desktop.getByLabel("Original JPEG or PNG").setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from(sample, "base64"),
  });
  await desktop
    .getByLabel("Observation date and time")
    .fill("2025-01-02T03:04");
  await desktop
    .getByRole("button", { name: "Review imported photograph" })
    .click();
  await desktop.getByRole("button", { name: "Submit for review" }).click();
  await desktop.getByLabel("I approve this image").check();
  await desktop.getByText("Submit for moderation").click();
  await desktop.getByText("Submitted for moderator review.").waitFor();
  assert.deepEqual(errors, []);
  await desktop.getByLabel("Close panel").click();
  await desktop.route("**/api/alpha/research*", (r) => r.abort());
  await nav(desktop, "Research");
  await desktop.getByRole("button", { name: "Retry connection" }).waitFor();
  await shot(desktop, "network-error");
  await nav(page, "Account");
  await page
    .getByRole("button", { name: "Private drafts on this device" })
    .click();
  await page.locator("#content button.row").first().waitFor();
  await shot(page, "private-archive");
  if (process.env.CHECK_WEBKIT === "1") {
    const safari = await webkit.launch({
      executablePath: process.env.WEBKIT_BINARY || undefined,
    });
    try {
      const p = await safari.newPage(profile);
      await p.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException("Denied", "NotAllowedError");
        };
      });
      await p.goto(origin);
      await manual(p);
      await p.getByRole("button", { name: "Camera", exact: true }).click();
      await p
        .locator("#content")
        .getByText(/Camera permission denied/)
        .waitFor();
      await p.getByLabel("Close panel").click();
      await nav(p, "Account");
      await p.getByRole("button", { name: "Create an account" }).waitFor();
      console.log(
        "PASS mobile-width WebKit manual onboarding, camera denial and guest account",
      );
    } finally {
      await safari.close();
    }
  }
  db.close();
  alpha.close();
  console.log(
    "PASS initial and returning location, local aircraft, denied-location fallback, guest draft and login resumption, registration, moderator invitation, role checks, historical publication, optional-description import and network failure",
  );
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await rm(directory, { recursive: true, force: true });
}
