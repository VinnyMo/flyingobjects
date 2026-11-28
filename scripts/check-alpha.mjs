// Run against dist/ with synthetic browser media and a disposable SQLite archive.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, extname, resolve, sep } from "node:path";
import { alphaService } from "../server/alpha.mjs";
import { grant, openArchive, dayMs } from "../server/archive-db.mjs";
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
      region() {
        throw Error("Unexpected upstream survey");
      },
    },
  });
  const db = openArchive(directory);
  const observer = grant(db, "observer", now);
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BINARY || undefined,
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  });
  const page = await browser.newPage({
    viewport: { width: 430, height: 932 },
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.getByRole("button", { name: "View options" }).click();
  await page.getByRole("button", { name: "Sky overlays" }).click();
  const units = page.getByLabel("Town distance units");
  assert.equal(await units.inputValue(), "mi");
  await units.selectOption("km");
  await page.getByLabel("Close panel").click();
  await page.getByRole("button", { name: "View options" }).click();
  await page.getByRole("button", { name: "Open rear camera" }).click();
  await page.getByRole("button", { name: "Capture observation" }).click();
  await page.getByLabel("Private description").fill("Synthetic private note");
  await page.getByRole("button", { name: "Save privately" }).click();
  await page.getByText("Saved in this browser.").waitFor();
  await page.getByRole("button", { name: "Prepare public submission" }).click();
  await page
    .getByLabel("Approximate observer region")
    .selectOption("United States · Ohio");
  await page
    .getByLabel("Public description")
    .fill("Synthetic browser acceptance photograph.");
  await page.getByLabel("I approve this image").check();
  await page.getByText("Submit for moderation").click();
  await page.getByLabel("Observer invitation code").fill(observer);
  await page.getByText("Submit for moderation").click();
  await page.getByText("Submitted for moderator review.").waitFor();
  const count = () =>
    db
      .prepare("SELECT count(*) AS n FROM cases WHERE visibility='published'")
      .get().n;
  assert.equal(count(), 0);
  now += 3 * dayMs;
  const admin = grant(db, "admin", now);
  const review = await browser.newPage();
  await review.goto(origin + "/#account");
  await review.getByLabel("One-time invitation").fill(admin);
  await review.getByRole("button", { name: "Sign in", exact: true }).click();
  await review.getByText("Moderation queue").click();
  await review.locator("article a").first().click();
  await review
    .getByLabel("Review assessment")
    .fill("Synthetic acceptance fixture.");
  await review.getByText("Approve publication").click();
  await review.getByText("Save assessment").waitFor();
  assert.equal(count(), 1);
  const guest = await browser.newPage();
  await guest.goto(origin + "/#cases");
  await guest.locator("article a").first().click();
  await guest
    .getByText("Synthetic browser acceptance photograph.", { exact: true })
    .waitFor();
  assert.ok(
    await guest.locator("#workspace img").evaluate(async (i) => {
      await i.decode();
      return i.naturalWidth > 0;
    }),
  );
  await guest.getByRole("link", { name: "Research", exact: true }).click();
  await guest
    .getByRole("heading", { name: "1 published observations" })
    .waitFor();
  assert.deepEqual(errors, []);
  if (process.env.CHECK_WEBKIT === "1") {
    const safari = await webkit.launch();
    try {
      const mobile = await safari.newPage({
        viewport: { width: 430, height: 932 },
        isMobile: true,
        hasTouch: true,
      });
      const pageErrors = [];
      mobile.on("pageerror", (e) => pageErrors.push(e.message));
      await mobile.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          throw new DOMException("Denied", "NotAllowedError");
        };
      });
      await mobile.goto(origin);
      await mobile.getByRole("button", { name: "View options" }).click();
      await mobile.getByRole("button", { name: "Open rear camera" }).click();
      await mobile.waitForFunction(
        () => document.getElementById("notice").textContent.length > 0,
      );
      await mobile.getByRole("link", { name: "Research", exact: true }).click();
      await mobile
        .getByRole("heading", { name: "1 published observations" })
        .waitFor();
      assert.deepEqual(pageErrors, []);
      console.log(
        "PASS mobile-width WebKit camera denial and public research navigation",
      );
    } finally {
      await safari.close();
    }
  }
  db.close();
  alpha.close();
  console.log(
    "PASS real browser camera fixture → private save → reviewed JPEG upload → historical moderation → public case → research count",
  );
} finally {
  await browser?.close();
  server.closeAllConnections();
  server.close();
  await rm(directory, { recursive: true, force: true });
}
