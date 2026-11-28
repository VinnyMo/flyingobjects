export type Vec = [number, number, number];
export type Place = { lat: number; lon: number; alt: number };
export type Track = {
  id: string;
  type: string;
  course: number;
  range: number;
  altitude: number;
  speed: number;
  heading: number;
  rate: number;
  ground: boolean;
};
export const rad = Math.PI / 180,
  mile = 1609.344;
export const wrap = (a: number) => ((a % 360) + 360) % 360;
export const dot = (a: Vec, b: Vec) => a.reduce((v, n, i) => v + n * b[i], 0);
export function surface(a: Place, b: Place) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}
function ecef(p: Place): Vec {
  const phi = p.lat * rad,
    lam = p.lon * rad,
    e2 = 6.6943799901413165e-3;
  const n = 6378137 / Math.sqrt(1 - e2 * Math.sin(phi) ** 2);
  return [
    (n + p.alt) * Math.cos(phi) * Math.cos(lam),
    (n + p.alt) * Math.cos(phi) * Math.sin(lam),
    (n * (1 - e2) + p.alt) * Math.sin(phi),
  ];
}
export function relative(a: Place, b: Place) {
  const p = ecef(a),
    q = ecef(b),
    [x, y, z] = q.map((n, i) => n - p[i]),
    l = a.lon * rad,
    f = a.lat * rad;
  const v: Vec = [
    -Math.sin(l) * x + Math.cos(l) * y,
    -Math.sin(f) * Math.cos(l) * x -
      Math.sin(f) * Math.sin(l) * y +
      Math.cos(f) * z,
    Math.cos(f) * Math.cos(l) * x +
      Math.cos(f) * Math.sin(l) * y +
      Math.sin(f) * z,
  ];
  return {
    v,
    distance: surface(a, b),
    slant: Math.hypot(...v),
    bearing: wrap(Math.atan2(v[0], v[1]) / rad),
    elevation: Math.atan2(v[2], Math.hypot(v[0], v[1])) / rad,
    relativeAltitude: b.alt - a.alt,
  };
}
export function destination(
  a: Place,
  course: number,
  meters: number,
  alt: number,
): Place {
  const d = meters / 6371008.8,
    b = course * rad,
    f = a.lat * rad;
  const lat = Math.asin(
    Math.min(
      1,
      Math.max(
        -1,
        Math.sin(f) * Math.cos(d) + Math.cos(f) * Math.sin(d) * Math.cos(b),
      ),
    ),
  );
  return {
    lat: lat / rad,
    lon:
      wrap(
        a.lon +
          Math.atan2(
            Math.sin(b) * Math.sin(d) * Math.cos(f),
            Math.cos(d) - Math.sin(f) * Math.sin(lat),
          ) /
            rad +
          180,
      ) - 180,
    alt,
  };
}
export function select<T extends { distance: number; ground: boolean }>(
  rows: T[],
) {
  const valid = rows
    .filter((r) => !r.ground && Number.isFinite(r.distance) && r.distance >= 0)
    .sort((a, b) => a.distance - b.distance);
  const near = valid.filter((r) => r.distance <= 50 * mile);
  return near.length ? near : valid.slice(0, 5);
}
export function basis(
  heading: number,
  pitch: number,
  roll: number,
): [Vec, Vec, Vec] {
  const h = heading * rad,
    p = pitch * rad,
    r = roll * rad;
  const forward: Vec = [
    Math.sin(h) * Math.cos(p),
    Math.cos(h) * Math.cos(p),
    Math.sin(p),
  ];
  const level: Vec = [Math.cos(h), -Math.sin(h), 0],
    up: Vec = [
      -Math.sin(h) * Math.sin(p),
      -Math.cos(h) * Math.sin(p),
      Math.cos(p),
    ];
  const right: Vec = [0, 0, 0],
    vertical: Vec = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    right[i] = level[i] * Math.cos(r) - up[i] * Math.sin(r);
    vertical[i] = up[i] * Math.cos(r) + level[i] * Math.sin(r);
  }
  return [right, vertical, forward];
}
export function project(
  v: Vec,
  b: [Vec, Vec, Vec],
  f: number,
  w: number,
  h: number,
) {
  const depth = dot(v, b[2]);
  return depth <= 0
    ? null
    : {
        x: w / 2 + (f * dot(v, b[0])) / depth,
        y: h / 2 - (f * dot(v, b[1])) / depth,
      };
}
