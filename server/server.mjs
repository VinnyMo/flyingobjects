import { regionalProvider } from "./regional.mjs";
import { createServer } from "node:http";
import { existsSync, realpathSync } from "node:fs";

// Fictional directions and ranges only. The browser places this exhibit around its observer.
const catalog = [
  ["SKY 204", "Airliner", 7, 14, 17500, 400],
  ["ARC 716", "Turboprop", 339, 22, 11500, -200],
  ["FIN 083", "Light aircraft", 39, 9, 4500, 0],
  ["ORB 552", "Airliner", 176, 43, 32000, 0],
  ["ELM 319", "Glider", 275, 7, 2900, 90],
  ["JET 901", "Business jet", 90, 91, 38000, -600],
];
export function simulatedSnapshot(now, interval) {
  const time = Math.floor(now / interval) * interval;
  return {
    source: "simulated",
    time,
    refreshMs: interval,
    tracks: catalog.map(([id, type, course, range, altitude, rate], i) => ({
      id,
      type,
      course: course + 2 * Math.sin(time / 140000 + i),
      range,
      altitude: Math.round(altitude + rate * 2 * Math.sin(time / 120000 + i)),
      speed: Math.round(
        Math.abs(
          (((2 * Math.cos(time / 140000 + i) * Math.PI) / 180 / 140) *
            range *
            1609.344) /
            0.514444,
        ),
      ),
      heading:
        (course +
          2 * Math.sin(time / 140000 + i) +
          (Math.cos(time / 140000 + i) >= 0 ? 90 : 270)) %
        360,
      rate: Math.round(rate * Math.cos(time / 120000 + i)),
      ground: false,
    })),
  };
}
export function makeServer({
  refresh = 10,
  provider = simulatedSnapshot,
  regional = regionalProvider({key:process.env.FLYITALYADSB_API_KEY, stateDir:process.env.STATE_DIRECTORY, interval:refresh}),
  clock = Date.now,
} = {}) {
  const interval = Math.min(300, Math.max(2, Number(refresh) || 10)) * 1000;
  let cache,
    expires = 0, failures = 0;
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (req.method !== "GET") {
      res.writeHead(405, { Allow: "GET" });
      return res.end("{}");
    }
    if (req.url === "/api/health")
      return res.end('{"status":"ok","source":"simulated"}');
    if (req.url.startsWith("/api/regions/")) {
      const report = await regional.region(req.url.slice("/api/regions/".length));
      if(report.status === "unknown-region") res.statusCode=404;
      return res.end(JSON.stringify(report));
    }
    if (req.url !== "/api/sky") {
      res.writeHead(404);
      return res.end("{}");
    }
    if (clock() >= expires) {
      try {
        cache = JSON.stringify(provider(clock(), interval));
        failures = 0;
        expires = clock() + interval;
      } catch {
        failures = Math.min(6, failures + 1);
        expires = clock() + Math.min(300000, interval * 2 ** failures);
      }
    }
    if (!cache) {
      res.writeHead(503);
      return res.end('{"source":"unavailable"}');
    }
    res.end(cache);
  });
}
// systemd invokes the entry point through the current release symlink.
const entry = process.argv[1];
if (entry && existsSync(entry) && realpathSync(entry) === import.meta.filename)
  makeServer({ refresh: process.env.REFRESH_SECONDS }).listen(
    Number(process.env.PORT || 4763),
    "127.0.0.1",
  );
