import { regionalView } from "./regional";
import "./style.css";
import { enableSensors } from "./sensors";
import {
  basis,
  destination,
  mile,
  project,
  rad,
  relative,
  select,
  wrap,
} from "./sky";
import type { Place, Track } from "./sky";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("sky"),
  ctx = canvas.getContext("2d")!,
  panel = el<HTMLDialogElement>("panel"),
  content = el("content");
let observer: Place = { lat: 45, lon: 9, alt: 0 },
  anchor = { ...observer },
  manualLocation = false;
let heading = 0,
  pitch = 9,
  roll = 0,
  correction = 0,
  stop: (() => void) | undefined;
let demoEnabled = false;
let tracks: Track[] = [],
  timestamp = 0,
  refresh = 10000,
  selection = "",
  failed = false;
let timer = 0,
  controller: AbortController | undefined,
  panelType = "",
  frameId = 0;
let w = 0,
  h = 0,
  pixelRatio = 0;
const compass = (a: number) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(wrap(a) / 45) % 8];
function resize() {
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  pixelRatio = Math.min(2, devicePixelRatio);
  canvas.width = Math.round(w * pixelRatio);
  canvas.height = Math.round(h * pixelRatio);
}
new ResizeObserver(resize).observe(canvas);
function positioned() {
  const elapsed = Math.min(10, Math.max(0, (Date.now() - timestamp) / 1000));
  return select(
    tracks.map((t) => {
      const initial = destination(
        anchor,
        t.course,
        t.range * mile,
        t.altitude * 0.3048,
      );
      const pos = destination(
        initial,
        t.heading,
        t.speed * 0.514444 * elapsed,
        initial.alt + (t.rate * 0.3048 * elapsed) / 60,
      );
      return { ...t, ...relative(observer, pos) };
    }),
  );
}
type Row = ReturnType<typeof positioned>[number];
let rows: Row[] = [],
  last = 0;
const markers = new Map<string, HTMLButtonElement>();
function updateData() {
  rows = positioned();
  const ids = new Set(rows.map((r) => r.id));
  for (const [id, node] of markers)
    if (!ids.has(id)) {
      node.remove();
      markers.delete(id);
    }
  for (const row of rows)
    if (!markers.has(row.id)) {
      const b = document.createElement("button");
      b.className = "marker";
      b.ariaLabel = "Inspect " + row.id;
      const label = document.createElement("span");
      label.textContent = row.id;
      b.append("✈", label);
      b.onclick = () => details(row.id);
      el("markers").append(b);
      markers.set(row.id, b);
    }
  const age = (Date.now() - timestamp) / 1000;
  el("feed").textContent = !demoEnabled ? "Compass" : timestamp
    ? failed || age > (refresh / 1000) * 2
      ? "Simulated · stale"
      : "● Simulated"
    : failed ? "Demo unavailable" : "Loading demo…";
  if (panel.open && panelType === "details") details(selection);
  if (panel.open && panelType === "list") list(false);
}
function frame(now: number) {
  if (document.hidden) return;
  if (!w || !h) resize();
  if (now - last >= 250 || !last) {
    updateData();
    last = now;
  }
  ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  const b = basis(heading, pitch, roll),
    f = Math.min(w / 0.91, h / 1.08);
  // World-up dotted with a pixel ray gives a linear horizon half-plane.
  const nx = b[0][2],
    ny = -b[1][2],
    c = b[2][2] * f - (nx * w) / 2 - (ny * h) / 2;
  const corners = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#468cb6");
  sky.addColorStop(1, "#ccedf0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const ground: number[][] = [],
    edge: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i],
      d = corners[(i + 1) % 4],
      s = nx * a[0] + ny * a[1] + c,
      t = nx * d[0] + ny * d[1] + c;
    if (s <= 0) ground.push(a);
    if (s > 0 !== t > 0) {
      const k = s / (s - t),
        p = [a[0] + k * (d[0] - a[0]), a[1] + k * (d[1] - a[1])];
      ground.push(p);
      edge.push(p);
    }
  }
  if (ground.length) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#a7c496");
    grad.addColorStop(1, "#548775");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ground.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  if (edge.length === 2) {
    ctx.strokeStyle = "#e1efd4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(edge[0][0], edge[0][1]);
    ctx.lineTo(edge[1][0], edge[1][1]);
    ctx.stroke();
  }
  ctx.fillStyle = "#193c4b";
  ctx.font = "bold 12px monospace";
  ctx.textAlign = "center";
  for (let a = 0; a < 360; a += 15) {
    const p = project([Math.sin(a * rad), Math.cos(a * rad), 0], b, f, w, h);
    if (p) ctx.fillText(a % 45 === 0 ? compass(a) : "·", p.x, p.y - 6);
  }
  const labels: { x: number; y: number }[] = [];
  for (const row of [...rows].sort(
    (a, b) => Number(b.id === selection) - Number(a.id === selection),
  )) {
    const p = project(row.v, b, f, w, h),
      node = markers.get(row.id)!;
    node.hidden =
      !p ||
      row.elevation < 0 ||
      p.x < 8 ||
      p.x > w - 8 ||
      p.y < 8 ||
      p.y > h - 8;
    if (p && !node.hidden) {
      node.style.left = p.x + "px";
      node.style.top = p.y + "px";
      node.classList.toggle("active", row.id === selection);
      const overlaps = labels.some(
        (l) => Math.abs(l.x - p.x) < 75 && Math.abs(l.y - p.y) < 32,
      );
      (node.lastElementChild as HTMLElement).hidden = overlaps;
      if (!overlaps) labels.push(p);
    }
  }
  el("heading").textContent =
    String(Math.round(wrap(heading)) % 360).padStart(3, "0") +
    "° " +
    compass(heading);
  frameId = requestAnimationFrame(frame);
}
async function poll() {
  window.clearTimeout(timer);
  controller?.abort();
  controller = undefined;
  if (!demoEnabled || document.hidden) return;
  const request = new AbortController();
  controller = request;
  const timeout = window.setTimeout(() => request.abort(), 7000);
  try {
    const r = await fetch("/api/sky", { signal: request.signal });
    if (!r.ok) throw Error();
    const data = await r.json();
    if (
      data.source !== "simulated" ||
      !Number.isFinite(data.time) ||
      !Array.isArray(data.tracks)
    )
      throw Error();
    if (controller !== request) return;
    tracks = data.tracks;
    timestamp = data.time;
    refresh = Math.max(2000, Math.min(300000, Number(data.refreshMs) || 10000));
    failed = false;
  } catch {
    if (controller === request) failed = true;
  } finally {
    clearTimeout(timeout);
    if (controller === request && !document.hidden) {
      updateData();
      timer = window.setTimeout(
        poll,
        failed ? Math.max(refresh, 30000) : refresh,
      );
    }
  }
}
function show(title: string, type: string) {
  panelType = type;
  el("title").textContent = title;
  if (!panel.open) panel.showModal();
}
function list(open = true) {
  if (open) show("Nearby aircraft", "list");
  const note = document.createElement("p");
  const outside = rows.length && rows[0].distance > 50 * mile;
  note.textContent = outside
    ? "None within 50 mi. Showing the nearest " +
      rows.length +
      " available in this simulation."
    : rows.length
      ? rows.length + " simulated aircraft within 50 mi."
      : "No aircraft available in the exhibit.";
  if (
    !open &&
    content.dataset.list ===
      rows
        .map(
          (r) =>
            r.id + Math.round(r.distance / mile) + markers.get(r.id)?.hidden,
        )
        .join()
  )
    return;
  content.dataset.list = rows
    .map(
      (r) => r.id + Math.round(r.distance / mile) + markers.get(r.id)?.hidden,
    )
    .join();
  content.replaceChildren(note);
  for (const r of rows) {
    const b = document.createElement("button");
    b.className = "row";
    b.textContent = r.id + " · " + (r.distance / mile).toFixed(1) + " mi";
    const s = document.createElement("small");
    s.textContent =
      r.elevation < 0
        ? "Below horizon"
        : markers.get(r.id)?.hidden
          ? "Off screen"
          : "In view";
    b.append(s);
    b.onclick = () => details(r.id);
    content.append(b);
  }
}
function details(id: string) {
  const r = rows.find((t) => t.id === id);
  if (!r) {
    list();
    return;
  }
  selection = id;
  show(r.id, "details");
  const dl = document.createElement("dl");
  for (const [k, v] of Object.entries({
    Data: "Simulated",
    Aircraft: r.type,
    Registration: "Unavailable",
    Altitude: r.altitude.toLocaleString() + " ft geometric",
    "Ground speed": r.speed + " kt",
    Track: Math.round(r.heading) + "° true",
    "Vertical rate": r.rate + " ft/min",
    "Ground distance":
      (r.distance / mile).toFixed(1) +
      " mi" +
      (r.distance > 50 * mile ? " · outside radius" : ""),
    "Slant distance": (r.slant / mile).toFixed(1) + " mi",
    Bearing: r.bearing.toFixed(1) + "° true",
    Elevation: r.elevation.toFixed(1) + "°",
    "Relative altitude": Math.round(r.relativeAltitude / 0.3048) + " ft",
    "Position age":
      Math.max(0, Math.floor((Date.now() - timestamp) / 1000)) + " s",
  })) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = k;
    dd.textContent = v;
    dl.append(dt, dd);
  }
  if (content.querySelector("dl")) {
    content.querySelector("dl")!.replaceWith(dl);
    return;
  }
  const back = document.createElement("button");
  back.textContent = "Aircraft list";
  back.onclick = () => list();
  content.replaceChildren(dl, back);
}
function settings() {
  show("Observer settings", "settings");
  content.innerHTML =
    '<p>Demo tracks start around your first observer position. Move the observer to explore distance and curvature. Coordinates stay in this tab.</p><form><label>Latitude (degrees)<input name="lat" type="number" min="-90" max="90" step="any" required></label><label>Longitude (degrees)<input name="lon" type="number" min="-180" max="180" step="any" required></label><label>Ellipsoid altitude (m)<input name="alt" type="number" min="-500" max="10000" step="any" required></label><label>True heading correction (degrees)<input name="offset" type="number" min="-360" max="360" step="any" required></label><button class="primary">Apply settings</button></form>';
  const form = content.querySelector("form")!;
  for (const [k, v] of Object.entries({ ...observer, offset: correction }))
    (form.elements.namedItem(k) as HTMLInputElement).value = String(v);
  form.onsubmit = (e) => {
    e.preventDefault();
    const val = (k: string) => Number(new FormData(form).get(k));
    observer = { lat: val("lat"), lon: val("lon"), alt: val("alt") };
    manualLocation = true;
    if (!anchored) { anchor = {...observer}; anchored = true; }
    const offset = val("offset");
    heading = wrap(heading + offset - correction);
    correction = offset;
    panel.close();
    updateData();
    el("notice").textContent = "Manual location applied.";
  };
}
const mobile = matchMedia("(pointer: coarse) and (hover: none)");
el("enable").hidden = !mobile.matches;

function manual() {
  stop?.();
  stop = undefined;
  roll = 0;
  el("mode").textContent = "Manual view · Drag to explore";
  el("enable").hidden = !mobile.matches;
  el("notice").textContent = "";
}
let anchored = false;
el("enable").onclick = () => {
  if (!mobile.matches || stop) return;
  el("enable").hidden = true;
  stop = enableSensors(
    (a, b, c) => {
      heading = wrap(a + correction);
      pitch = b;
      roll = c;
      el("mode").textContent = "Sensor view";
    },
    (lat, lon, alt) => {
      if (!manualLocation) {
        observer = { lat, lon, alt: alt ?? 0 };
        if (!anchored) {
          anchor = { ...observer };
          anchored = true;
        }
      }
    },
    (s) => {
      el("notice").textContent = s;
    },
  );
};
mobile.addEventListener("change", () => {
  manual();
  if (panel.open && panelType === "options") options();
});
function options() {
  show("View options", "options");
  content.replaceChildren();
  function action(label: string, run: () => void) {
    const button = document.createElement("button");
    button.className = "row";
    button.textContent = label;
    button.onclick = run;
    content.append(button);
  }
  if (demoEnabled) action("Simulated aircraft", () => list());
  action("Regional traffic", () => { show("Regional traffic", "regional"); regionalView(content, panel); });
  action(demoEnabled ? "End simulated demo" : "Start simulated demo", () => {
    demoEnabled = !demoEnabled;
    tracks = [];
    timestamp = 0;
    failed = false;
    selection = "";
    void poll();
    updateData();
    panel.close();
  });
  action("Observer settings", settings);
  if (stop) action("Use manual view", () => { manual(); panel.close(); });
}
el("menu").onclick = options;
el("close").onclick = () => panel.close();
let drag: { x: number; y: number } | undefined;
canvas.onpointerdown = (e) => {
  manual();
  canvas.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY };
};
canvas.onpointermove = (e) => {
  if (drag) {
    heading = wrap(heading + (drag.x - e.clientX) * 0.17);
    pitch = Math.min(89, Math.max(-89, pitch + (e.clientY - drag.y) * 0.17));
    drag = { x: e.clientX, y: e.clientY };
  }
};
canvas.onpointerup = canvas.onpointercancel = () => {
  drag = undefined;
};
canvas.onkeydown = (e) => {
  if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key))
    return;
  e.preventDefault();
  manual();
  heading = wrap(
    heading + (e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0),
  );
  pitch = Math.max(
    -89,
    Math.min(
      89,
      pitch + (e.key === "ArrowUp" ? 5 : e.key === "ArrowDown" ? -5 : 0),
    ),
  );
};
document.addEventListener("visibilitychange", () => {
  cancelAnimationFrame(frameId);
  void poll();
  if (!document.hidden) frameId = requestAnimationFrame(frame);
});
frameId = requestAnimationFrame(frame);
