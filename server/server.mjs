import { alphaService } from "./alpha.mjs";
import { regionalProvider } from "./regional.mjs";
import { createServer } from "node:http";
import { existsSync, realpathSync } from "node:fs";

export function makeServer({
  refresh = 10,
  alpha = alphaService({
    directory: process.env.STATE_DIRECTORY,
    origin: process.env.ALPHA_ORIGIN,
  }),
  regional = regionalProvider({
    key: process.env.FLYITALYADSB_API_KEY,
    stateDir: process.env.STATE_DIRECTORY,
    interval: refresh,
  }),
} = {}) {
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (req.url.startsWith("/api/alpha/")) return alpha.handle(req, res);
    if (req.method !== "GET") {
      res.writeHead(405, { Allow: "GET" });
      return res.end("{}");
    }
    if (req.url === "/api/health")
      return res.end(
        '{"status":"ok","version":"0.9.0-alpha.1","regionalProvider":"FlyItalyADSB"}',
      );
    if (req.url.startsWith("/api/regions/")) {
      const report = await regional.region(
        req.url.slice("/api/regions/".length),
      );
      if (report.status === "unknown-region") res.statusCode = 404;
      return res.end(JSON.stringify(report));
    }
    res.writeHead(404);
    res.end("{}");
  }).on("close", () => alpha.close());
}
// systemd invokes the entry point through the current release symlink.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === import.meta.filename)
  makeServer({ refresh: process.env.REFRESH_SECONDS }).listen(
    Number(process.env.PORT || 4763),
    "127.0.0.1",
  );
