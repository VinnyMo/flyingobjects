import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";

test("deployed entry point serves health through the current release symlink", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "flyingobjects-launch-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const current = join(root, "current");
  await symlink(new URL("../", import.meta.url), current, "dir");

  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));

  const child = spawn(process.execPath, [join(current, "server/server.mjs")], {
    cwd: current,
    env: { ...process.env, PORT: String(port) },
    stdio: "inherit",
  });
  const exit = once(child, "exit");
  t.after(async () => {
    child.kill();
    await exit;
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    assert.equal(
      child.exitCode,
      null,
      "entry point exited before serving health",
    );
    let response;
    try {
      response = await fetch("http://127.0.0.1:" + port + "/api/health");
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") throw error;
      await delay(50);
      continue;
    }
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      status: "ok",
      version: "0.9.0-alpha.1",
      regionalProvider: "FlyItalyADSB",
    });
    return;
  }
  assert.fail("backend failed to become ready");
});
