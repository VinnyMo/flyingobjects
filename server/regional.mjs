// Fixed public survey areas. Visitor coordinates never enter the provider adapter.
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";

export const regions = new Map([
  ["columbus", [39.9612, -82.9988]],
  ["des-moines", [41.5868, -93.625]],
  ["new-york", [40.7128, -74.006]],
  ["phoenix", [33.4484, -112.074]],
  ["nebraska-sandhills", [42.1, -101.3]],
  ["central-rockies", [39.25, -106.3]],
]);

function validPosition(record) {
  return (
    Number.isFinite(record.lat) &&
    Math.abs(record.lat) <= 90 &&
    Number.isFinite(record.lon) &&
    Math.abs(record.lon) <= 180
  );
}
function withinSurveyCircle(record, [latitude, longitude]) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((record.lat - latitude) * rad) / 2) ** 2 +
    Math.cos(latitude * rad) *
      Math.cos(record.lat * rad) *
      Math.sin(((record.lon - longitude) * rad) / 2) ** 2;
  return h <= Math.sin(80.4672 / (2 * 6371.0088)) ** 2;
}
export function summarize(payload, center, received) {
  if (
    !Array.isArray(payload?.ac) ||
    !Number.isFinite(payload.now) ||
    payload.now < 1e9 ||
    payload.now > received / 1000 + 60
  )
    throw Error("schema");
  const result = {
    snapshot: payload.now,
    records: payload.ac.length,
    validPositions: 0,
    airborne: 0,
    airborneWithin50Mi: 0,
    unknownGroundStatus: 0,
    callsigns: 0,
    registrations: 0,
    types: 0,
    medianPositionAgeSeconds: null,
  };
  const ages = [];
  for (const row of payload.ac) {
    if (!row || !validPosition(row)) continue;
    result.validPositions++;
    if (row.alt_baro === "ground") continue;
    if (!Number.isFinite(row.alt_baro)) {
      result.unknownGroundStatus++;
      continue;
    }
    result.airborne++;
    if (withinSurveyCircle(row, center)) result.airborneWithin50Mi++;
    for (const [field, count] of [
      ["flight", "callsigns"],
      ["r", "registrations"],
      ["t", "types"],
    ])
      if (typeof row[field] === "string" && row[field].trim()) result[count]++;
    if (Number.isFinite(row.seen_pos) && row.seen_pos >= 0)
      ages.push(row.seen_pos + Math.max(0, received / 1000 - payload.now));
  }
  ages.sort((a, b) => a - b);
  if (ages.length)
    result.medianPositionAgeSeconds = Math.round(
      (ages[Math.floor((ages.length - 1) / 2)] +
        ages[Math.floor(ages.length / 2)]) /
        2,
    );
  return result;
}

const monthLimit = 270000,
  minuteLimit = 27;
function persist(path, data) {
  writeFileSync(path + ".tmp", JSON.stringify(data), { mode: 0o600 });
  renameSync(path + ".tmp", path);
}
function reserve(path, now) {
  let ledger = { month: "", count: 0, times: [] };
  try {
    ledger = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (
    !Number.isSafeInteger(ledger.count) ||
    ledger.count < 0 ||
    !Array.isArray(ledger.times) ||
    !ledger.times.every(Number.isFinite) ||
    typeof ledger.month !== "string"
  )
    throw Error("quota state");
  const month = new Date(now).toISOString().slice(0, 7);
  if (ledger.month !== month) {
    ledger.month = month;
    ledger.count = 0;
  }
  ledger.times = ledger.times.filter((t) => t > now - 60000);
  if (ledger.times.length >= minuteLimit || ledger.count >= monthLimit)
    return null;
  ledger.count++;
  ledger.times.push(now);
  persist(path, ledger);
  return ledger;
}
function retryDelay(value, now) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  return Math.max(0, (Date.parse(value) || 0) - now);
}

export function surveyCenter(id) {
  if (regions.has(id)) return regions.get(id);
  const m = /^cell-(0|[1-9][0-9]{0,2})-(0|[1-9][0-9]{0,2})$/.exec(id);
  if (!m || Number(m[1]) > 360 || Number(m[2]) > 720) return null;
  return [Number(m[1]) / 2 - 90, Number(m[2]) / 2 - 180];
}
export function regionalProvider({
  key,
  stateDir,
  fetcher = fetch,
  clock = Date.now,
  interval = 10,
}) {
  const cache = new Map(),
    pending = new Map();
  let retryAt = 0,
    failures = 0,
    reason = "unavailable",
    requests = 0,
    hits = 0,
    lastSuccess = null;
  const recentErrors = [];
  async function load(id) {
    const now = clock(),
      center = surveyCenter(id);
    const old = cache.get(id);
    const fallback = (status) =>
      old ? { ...old.report, status, stale: true } : { status };
    if (!key) return { status: "key-missing" };
    if (!stateDir) return { status: "unavailable" };
    if (old && old.expires > now) {
      hits++;
      return now / 1000 - old.report.snapshot > 60
        ? { ...old.report, status: "delayed" }
        : old.report;
    }
    if (now < retryAt) return fallback(reason);
    let ledger;
    try {
      ledger = reserve(join(stateDir, "regional-quota.json"), now);
      if (!ledger) return fallback("rate-limited");
      const [lat, lon] = center;
      const response = await fetcher(
        `https://api.flyitalyadsb.com/v2/lat/${lat}/lon/${lon}/dist/100`,
        {
          headers: { "X-Api-Key": key, "User-Agent": "FlyingObjects/0.1" },
          redirect: "error",
          signal: AbortSignal.timeout(7000),
        },
      );
      if (!response.ok) {
        reason =
          response.status === 429
            ? "rate-limited"
            : response.status === 401 || response.status === 403
              ? "access-denied"
              : "unavailable";
        retryAt = Math.max(
          retryAt,
          clock() + retryDelay(response.headers.get("retry-after"), clock()),
        );
        await response.body?.cancel();
        throw Error(reason);
      }
      const stats = summarize(await response.json(), center, clock());
      const status =
        clock() / 1000 - stats.snapshot > 60
          ? "delayed"
          : stats.records
            ? "live"
            : "empty";
      const report = {
        status,
        ...stats,
        received: clock(),
        latencyMs: clock() - now,
      };
      const end = new Date(now);
      end.setUTCMonth(end.getUTCMonth() + 1, 1);
      end.setUTCHours(0, 0, 0, 0);
      const active =
        1 +
        [...cache].filter(([k, v]) => k !== id && now - v.lastRead < 60000)
          .length;
      const ttl = Math.max(
        10000,
        (Number(interval) || 10) * 1000,
        (active * 60000) / minuteLimit,
        (active * (end.getTime() - now)) /
          Math.max(1, monthLimit - ledger.count),
      );
      if (!cache.has(id) && cache.size >= 96)
        cache.delete(cache.keys().next().value);
      cache.set(id, { report, expires: clock() + ttl, lastRead: now });
      lastSuccess = clock();
      if (clock() >= retryAt) failures = 0;
      return report;
    } catch (error) {
      if (!["access-denied", "rate-limited"].includes(error.message))
        reason = "unavailable";
      failures = Math.min(8, failures + 1);
      retryAt = Math.max(
        retryAt,
        clock() + Math.min(300000, 5000 * 2 ** failures),
      );
      recentErrors.push({ time: clock(), status: reason });
      if (recentErrors.length > 5) recentErrors.shift();
      return fallback(reason);
    } finally {
      if (ledger) {
        try {
          persist(join(stateDir, "regional-diagnostics.json"), {
            lastSuccess,
            lastAttempt: clock(),
            statusAtLastAttempt: clock() < retryAt ? reason : "available",
            lastLatencyMs: cache.get(id)?.report.latencyMs,
            recentErrors,
            cacheHits: hits,
            requests,
            activeRegions: [...cache.values()].filter(
              (v) => clock() - v.lastRead < 60000,
            ).length,
          });
        } catch {
          /* A failed quota reservation always blocks upstream access. */
        }
      }
    }
  }
  return {
    async region(id) {
      if (!surveyCenter(id)) return { status: "unknown-region" };
      requests++;
      const old = cache.get(id);
      if (old) old.lastRead = clock();
      if (pending.has(id)) {
        hits++;
        return pending.get(id);
      }
      const work = load(id).finally(() => pending.delete(id));
      pending.set(id, work);
      return work;
    },
  };
}
