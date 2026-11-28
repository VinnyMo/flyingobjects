type Fix = {
  lat: number;
  lon: number;
  accuracyM: number | null;
  source: "device" | "manual" | "photo metadata";
};
type AreaFix = Pick<Fix, "lat" | "lon" | "accuracyM">;
async function stateShapes(): Promise<Record<string, number[][][][]>> {
  return (await import("./catalog/us-states.json", { with: { type: "json" } }))
    .default;
}
export async function geographicRegion(fix: AreaFix | null) {
  if (!fix) return null;
  for (const [name, polygons] of Object.entries(await stateShapes()))
    if (compare(fix, polygons) === "Consistent")
      return "United States · " + name;
  return null;
}
export async function regionCheck(fix: Fix | null, region: string) {
  const prefix = "United States · ";
  if (!fix || fix.source === "manual" || !region.startsWith(prefix))
    return "Unavailable";
  const polygons = (await stateShapes())[region.slice(prefix.length)];
  return polygons ? compare(fix, polygons) : "Unavailable";
}
function compare(fix: AreaFix, polygons: number[][][][]) {
  const cos = Math.cos((fix.lat * Math.PI) / 180);
  let inside = false,
    nearest = Infinity;
  for (const polygon of polygons) {
    let enclosed = false;
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const [x, y] = ring[i],
          [u, v] = ring[i - 1];
        if (
          y > fix.lat !== v > fix.lat &&
          fix.lon < ((u - x) * (fix.lat - y)) / (v - y) + x
        )
          enclosed = !enclosed;
        const ax = (x - fix.lon) * cos,
          ay = y - fix.lat,
          dx = (u - x) * cos,
          dy = v - y;
        const t = Math.max(
          0,
          Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)),
        );
        nearest = Math.min(
          nearest,
          Math.hypot(ax + t * dx, ay + t * dy) * 111000,
        );
      }
    }
    inside ||= enclosed;
  }
  if (nearest <= Math.max(3000, fix.accuracyM ?? 0)) return "Near boundary";
  return inside ? "Consistent" : "Different";
}
