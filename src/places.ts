import { surface } from "./sky.ts";
type City = {
  name: string;
  region: string;
  lat: number;
  lon: number;
  search: string;
};
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
let pending: Promise<City[]> | undefined;
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
async function cities() {
  if (!pending)
    pending = (async () => {
      const r = await fetch("/places-v1.tsv.gz", { cache: "force-cache" });
      if (!r.ok)
        throw Error("City catalog unavailable. Retry or use coordinates.");
      const bytes = new Uint8Array(await r.arrayBuffer());
      const stream = new Blob([bytes]).stream();
      const body = await new Response(
        bytes[0] === 31
          ? stream.pipeThrough(new DecompressionStream("gzip"))
          : stream,
      ).text();
      const regions = new Map<string, string>();
      return body.split("\n").map((line) => {
        const [name, key, a, b] = line.split("\t");
        if (!regions.has(key))
          regions.set(key, key.length === 2 ? regionNames.of(key) || key : key);
        const region = regions.get(key)!;
        return {
          name,
          region,
          lat: Number(a),
          lon: Number(b),
          search: normalize(name + " " + region),
        };
      });
    })().catch((err) => {
      pending = undefined;
      throw err;
    });
  return pending;
}
export const cityName = (c: City) => c.name + ", " + c.region;
export async function findCities(query: string) {
  const q = normalize(query.trim().replace(/,/g, ""));
  if (q.length < 2) return [];
  const result: City[] = [];
  for (const c of await cities())
    if (c.search.includes(q)) {
      result.push(c);
      if (result.length === 8) break;
    }
  return result;
}
let last: { key: string; label: Promise<string> } | undefined;
export function nearbyName(p: { lat: number; lon: number }) {
  const key = p.lat + "/" + p.lon;
  if (last?.key === key) return last.label;
  const label = cities().then((rows) => {
    let best: City | undefined,
      dist = 160000;
    for (const c of rows) {
      if (Math.abs(c.lat - p.lat) > 1.5) continue;
      const d = surface({ ...p, alt: 0 }, { ...c, alt: 0 });
      if (d < dist) {
        best = c;
        dist = d;
      }
    }
    return best
      ? (dist > 3000 ? "Near " : "") + cityName(best)
      : "Remote observing site";
  });
  last = { key, label };
  void label.catch(() => {
    if (last?.key === key) last = undefined;
  });
  return label;
}
