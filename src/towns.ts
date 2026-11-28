import cities from "./catalog/cities.json" with { type: "json" };
import { mile, rad, surface, wrap } from "./sky.ts";
import type { Place, Vec } from "./sky.ts";

type Town = [number, number, string];
export type DistanceUnit = "mi" | "km";
let rows: Town[] = cities
  .map(([name, lat, lon]): Town => [Number(lat), Number(lon), String(name)])
  .sort((a, b) => a[0] - b[0]);
let loading: Promise<void> | undefined;

export async function loadTownCatalog() {
  if (!loading)
    loading = (async () => {
      const response = await fetch("/towns-v1.tsv.gz",{cache:"force-cache"});
      if (!response.ok) throw new Error("Town catalog unavailable");
      const bytes = new Uint8Array(await response.arrayBuffer());
      const stream = new Blob([bytes]).stream();
      const plain =
        bytes[0] === 0x1f && bytes[1] === 0x8b
          ? stream.pipeThrough(new DecompressionStream("gzip"))
          : stream;
      const data = await new Response(plain).text();
      const catalog: Town[] = [];
      for (const line of data.trimEnd().split("\n")) {
        const [a, b, name] = line.split("\t");
        const lat = Number(a),
          lon = Number(b);
        if (
          !name ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180 ||
          (catalog.length && lat < catalog[catalog.length - 1][0])
        )
          throw new Error("Invalid town catalog");
        catalog.push([lat, lon, name]);
      }
      if (!catalog.length) throw new Error("Empty town catalog");
      rows = catalog;
    })().catch((error) => {
      loading = undefined;
      throw error;
    });
  await loading;
}
export function formatTownDistance(km: number, unit: DistanceUnit = "mi") {
  const distance = unit === "mi" ? (km * 1000) / mile : km;
  return (
    (distance < 1
      ? distance.toFixed(1)
      : Math.round(distance).toLocaleString()) +
    " " +
    unit
  );
}
export function cardinal(bearing: number) {
  return [
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
  ][Math.round(wrap(bearing) / 22.5) % 16];
}
export function cityDirection(from: Place, lat: number, lon: number) {
  const dl = (lon - from.lon) * rad,
    a = from.lat * rad,
    b = lat * rad;
  const az = Math.atan2(
    Math.sin(dl) * Math.cos(b),
    Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl),
  );
  return {
    bearing: wrap(az / rad),
    km: surface(from, { lat, lon, alt: 0 }) / 1000,
    v: [Math.sin(az), Math.cos(az), 0] as Vec,
  };
}
export function horizonTowns(place: Place, catalog: Town[] = rows) {
  // Sorted latitude rows bound the search even near the poles or dateline.
  let lo = 0,
    hi = catalog.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (catalog[mid][0] < place.lat - 1.45) lo = mid + 1;
    else hi = mid;
  }
  const sectors = new Map<
    number,
    ReturnType<typeof cityDirection> & { name: string }
  >();
  for (
    let i = lo;
    i < catalog.length && catalog[i][0] <= place.lat + 1.45;
    i++
  ) {
    const [lat, lon, name] = catalog[i],
      d = cityDirection(place, lat, lon);
    if (d.km < 0.001 || d.km > (100 * mile) / 1000) continue;
    const sector = Math.floor(d.bearing / 7.5),
      prior = sectors.get(sector);
    if (!prior || d.km < prior.km) sectors.set(sector, { name, ...d });
  }
  return [...sectors.values()].sort((a, b) => a.km - b.km);
}
