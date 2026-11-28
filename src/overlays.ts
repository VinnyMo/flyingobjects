import {
  AstroTime,
  Vector,
  Constellation,
  EquatorFromVector,
  Rotation_HOR_EQJ,
  Body,
  Equator,
  Observer,
  RotateVector,
  Rotation_EQD_EQJ,
  Rotation_EQJ_HOR,
  Spherical,
  VectorFromSphere,
} from "astronomy-engine";
import type { RotationMatrix } from "astronomy-engine";
import stars from "./catalog/stars.json" with { type: "json" };
import regions from "./catalog/regions.json" with { type: "json" };
import figures from "./catalog/figures.json" with { type: "json" };
import { cardinal, formatTownDistance, horizonTowns } from "./towns.ts";
import type { DistanceUnit } from "./towns.ts";
export type { DistanceUnit } from "./towns.ts";
export { cityDirection, loadTownCatalog } from "./towns.ts";
import { dot, project, rad } from "./sky.ts";
import type { Place, Vec } from "./sky.ts";

export const layerNames = {
  figures: "Constellation figures",
  regions: "Constellation boundaries and names",
  stars: "Bright stars",
  planets: "Planets",
  sun: "Sun",
  moon: "Moon",
  cities: "Town and city bearings (100 miles)",
};
export type Layers = Record<keyof typeof layerNames, boolean>;
export const defaultLayers: Layers = {
  figures: true,
  regions: true,
  stars: true,
  planets: true,
  sun: true,
  moon: true,
  cities: true,
};
const epoch = new AstroTime(0);
const toJ2000 = Rotation_EQD_EQJ(new AstroTime(-45655.74141261017));
function equatorial(lon: number, lat: number, b1875 = false) {
  const v = VectorFromSphere(new Spherical(lat, lon, 1), epoch);
  return b1875 ? RotateVector(toJ2000, v) : v;
}
function enu(rotation: RotationMatrix, v: Vector): Vec {
  const r = RotateVector(rotation, v);
  return [-r.y, r.x, r.z]; // Astronomy Engine's horizontal axes are north, west, up.
}
const boundaries = regions.edges.map(([a, d, b, e]) => {
  const n = Math.max(
    1,
    Math.ceil(Math.max(Math.abs(b - a), Math.abs(e - d)) / 3),
  );
  return Array.from({ length: n + 1 }, (_, i) =>
    equatorial(a + ((b - a) * i) / n, d + ((e - d) * i) / n, true),
  );
});
const names = regions.labels.map(([name, a, d]) => ({
  name: String(name),
  v: equatorial(Number(a), Number(d), true),
}));
const catalog = stars.map(([a, d, mag, name]) => ({
  v: equatorial(Number(a), Number(d)),
  mag: Number(mag),
  name: String(name),
}));

const paths = figures.map((path) => path.map(([a, d]) => equatorial(a, d)));
export function regionAt(
  place: Place,
  date: Date,
  heading: number,
  pitch: number,
): string | null {
  if (
    !Number.isFinite(heading) ||
    !Number.isFinite(pitch) ||
    pitch < 0 ||
    pitch > 90
  )
    return null;
  const t = new AstroTime(date),
    alt = pitch * rad,
    az = heading * rad;
  const direction = new Vector(
    Math.cos(alt) * Math.cos(az),
    -Math.cos(alt) * Math.sin(az),
    Math.sin(alt),
    t,
  );
  const eq = EquatorFromVector(
    RotateVector(
      Rotation_HOR_EQJ(t, new Observer(place.lat, place.lon, place.alt)),
      direction,
    ),
  );
  const region = Constellation(eq.ra, eq.dec);
  return region.symbol === "Ant" ? "Antlia" : region.name;
}
export function skySnapshot(place: Place, date: Date, layers: Layers) {
  const eye = new Observer(place.lat, place.lon, place.alt),
    rot = Rotation_EQJ_HOR(date, eye);
  const bodies = [
    Body.Sun,
    Body.Moon,
    Body.Mercury,
    Body.Venus,
    Body.Mars,
    Body.Jupiter,
    Body.Saturn,
    Body.Uranus,
    Body.Neptune,
  ]
    .filter((body) =>
      body === Body.Sun
        ? layers.sun
        : body === Body.Moon
          ? layers.moon
          : layers.planets,
    )
    .map((name) => ({
      name,
      v: enu(rot, Equator(name, date, eye, false, true).vec),
    }))
    .map(({ name, v }) => ({
      name,
      v: v.map((n) => n / Math.hypot(...v)) as Vec,
    }));
  return {
    bodies,
    stars: layers.stars ? catalog.map((s) => ({ ...s, v: enu(rot, s.v) })) : [],
    names: layers.regions ? names.map((s) => ({ ...s, v: enu(rot, s.v) })) : [],
    edges: layers.regions
      ? boundaries.map((edge) => edge.map((v) => enu(rot, v)))
      : [],
    figures: layers.figures
      ? paths.map((line) => line.map((v) => enu(rot, v)))
      : [],
    cities: layers.cities ? horizonTowns(place) : [],
  };
}
type Camera = [Vec, Vec, Vec];
function clip(a: Vec, b: Vec, da: number, db: number): [Vec, Vec] | null {
  if (da < 0 && db < 0) return null;
  if (da >= 0 && db >= 0) return [a, b];
  const t = da / (da - db),
    cross = a.map((x, i) => x + (b[i] - x) * t) as Vec;
  return da < 0 ? [cross, b] : [a, cross];
}
export function drawOverlays(
  ctx: CanvasRenderingContext2D,
  data: ReturnType<typeof skySnapshot>,
  camera: Camera,
  f: number,
  w: number,
  h: number,
  unit: DistanceUnit = "mi",
  hud = true,
) {
  const screen = (v: Vec) => project(v, camera, f, w, h);
  const visible = (v: Vec) => {
    if (v[2] < 0) return null;
    const p = screen(v);
    return p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h ? p : null;
  };
  ctx.save();
  function strokes(edges: Vec[][], color: string) {
    ctx.beginPath();
    for (const edge of edges)
      for (let i = 1; i < edge.length; i++) {
        const a = edge[i - 1],
          b = edge[i];
        const above = clip(a, b, a[2], b[2]);
        if (!above) continue;
        const front = clip(
          ...above,
          dot(above[0], camera[2]) - 0.02,
          dot(above[1], camera[2]) - 0.02,
        );
        if (!front) continue;
        const p = screen(front[0])!,
          q = screen(front[1])!;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
      }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  strokes(data.edges, "rgba(230,245,255,.18)");
  strokes(data.figures, "rgba(255,242,201,.60)");
  const labels: { x: number; y: number; width: number }[] = [];
  function label(text: string, x: number, y: number, color: string) {
    const width = ctx.measureText(text).width;
    if (
      x - width / 2 < 1 ||
      x + width / 2 > w - 1 ||
      y < (hud ? 108 : 12) ||
      y > h - 12 ||
      (hud &&
        (h < 480 && w > h
          ? x + width / 2 > w - 236 && y > h - 185
          : Math.abs(x - w / 2) < 170 + width / 2 && y > h - 142)) ||
      labels.some(
        (l) =>
          Math.abs(x - l.x) < (width + l.width) / 2 + 6 &&
          Math.abs(y - l.y) < 15,
      )
    )
      return;
    labels.push({ x, y, width });
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(20,48,64,.7)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    return true;
  }
  ctx.textAlign = "center";
  ctx.font = "600 12px system-ui";
  for (const s of data.stars) {
    const p = visible(s.v);
    if (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.8, 2.1 - s.mag * 0.4), 0, 2 * Math.PI);
      ctx.fillStyle = "#fff";
      ctx.fill();
    }
  }
  for (const body of data.bodies) {
    const p = visible(body.v);
    if (!p) continue;
    const major = body.name === Body.Sun || body.name === Body.Moon;
    ctx.beginPath();
    ctx.arc(p.x, p.y, major ? 5 : 3, 0, 2 * Math.PI);
    ctx.fillStyle = body.name === Body.Sun ? "#ffdc73" : "#fff1d5";
    ctx.fill();
    label(body.name, p.x, p.y - 9, "#fff5d6");
  }
  ctx.font = "500 11px system-ui";
  ctx.letterSpacing = "1px";
  for (const s of data.names) {
    const p = visible(s.v);
    if (p) label(s.name.toUpperCase(), p.x, p.y, "#e5f4ff");
  }
  ctx.letterSpacing = "0px";
  ctx.font = "500 12px system-ui";
  for (const c of data.cities) {
    const p = visible(c.v);
    if (!p) continue;
    const length = Math.hypot(camera[0][2], camera[1][2]);
    if (length < 0.001) continue;
    const offset = h < 640 ? 32 : 48;
    const dx = -camera[0][2] / length,
      dy = camera[1][2] / length;
    if (
      label(
        c.name +
          " · " +
          formatTownDistance(c.km, unit) +
          " " +
          cardinal(c.bearing),
        p.x + dx * offset,
        p.y + dy * offset + 4,
        "#e1ebf4",
      )
    ) {
      ctx.beginPath();
      ctx.moveTo(p.x + dx * (offset - 14), p.y + dy * (offset - 14));
      ctx.lineTo(p.x + dx * 4, p.y + dy * 4);
      ctx.lineTo(p.x + dx * 10 - dy * 3, p.y + dy * 10 + dx * 3);
      ctx.moveTo(p.x + dx * 4, p.y + dy * 4);
      ctx.lineTo(p.x + dx * 10 + dy * 3, p.y + dy * 10 - dx * 3);
      ctx.strokeStyle = "#adc2b4";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  for (const s of data.stars) {
    if (s.mag > 1.2 || !s.name) continue;
    const p = visible(s.v);
    if (p) label(s.name, p.x, p.y - 8, "#fff");
  }
  ctx.restore();
}
