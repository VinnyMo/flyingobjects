import { browserFix } from "./location";
import { createObservationCapture, type CaptureSky } from "./capture";
import { setupCommunity } from "./community";
import "./style.css";
import { enableSensors } from "./sensors";
import { basis, project, rad, wrap } from "./sky";
import type { Place } from "./sky";
import {
  defaultLayers,
  drawOverlays,
  loadTownCatalog,
  regionAt,
  layerNames,
  skySnapshot,
} from "./overlays";
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("sky"),
  ctx = canvas.getContext("2d")!,
  panel = el<HTMLDialogElement>("panel"),
  content = el("content");
let observer: Place = { lat: 45, lon: 9, alt: 0 },
  locationSource = "Reference location",
  manualLocation = false;
let heading = 0,
  pitch = 9,
  roll = 0,
  correction = 0,
  stop: (() => void) | undefined;
let panelType = "",
  frameId = 0;
let unit: "mi" | "km" = "mi";
try {
  if (localStorage.getItem("distanceUnit") === "km") unit = "km";
} catch {
  /* private browser */
}
const layers = { ...defaultLayers };
let overlayTime = 0,
  snapshot: ReturnType<typeof skySnapshot>;
let w = 0,
  h = 0,
  pixelRatio = 0;
let outside = false,
  sensorTime = 0,
  locationTime = 0;
let deviceLocation: CaptureSky["location"] = null,
  devicePose: CaptureSky["orientation"] = null;
const capture = createObservationCapture({
  canvas,
  panel,
  content,
  showPanel: (title) => show(title, "capture"),
  notify: (message) => {
    el("notice").textContent = message;
  },
  onCameraChange: (active) => {
    outside = active;
    previousFrame = "";
  },
  skyAtCapture: () => ({
    location: manualLocation
      ? { ...observer, accuracyM: null, source: "manual" }
      : Date.now() - locationTime <= 60000
        ? deviceLocation
        : null,
    orientation: devicePose
      ? Date.now() - sensorTime < 10000
        ? devicePose
        : null
      : {
          heading,
          pitch,
          roll,
          source: "manual",
          accuracyDeg: null,
          reference: "Manual view bearing",
        },
  }),
});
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
let previousFrame = "",
  regionTime = 0,
  regionView = "";
function frame() {
  if (document.hidden || !el("workspace").hidden) return;
  if (!w || !h) resize();
  const now = Date.now();
  if (!snapshot || Math.abs(now - overlayTime) >= 5000) {
    snapshot = skySnapshot(observer, new Date(now), layers);
    overlayTime = now;
  }
  frameId = requestAnimationFrame(frame);
  const view = [heading, pitch, roll, w, h, pixelRatio, overlayTime].join("/");
  if (view !== regionView && now - regionTime >= 150) {
    el("sky-region").textContent = layers.regions
      ? (regionAt(observer, new Date(now), heading, pitch) ?? "")
      : "";
    regionView = view;
    regionTime = now;
  }
  if (view === previousFrame) return;
  previousFrame = view;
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
  if (outside) ctx.clearRect(0, 0, w, h);
  else ctx.fillRect(0, 0, w, h);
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
  if (!outside && ground.length) {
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
  drawOverlays(ctx, snapshot, b, f, w, h, unit);
  el("heading").textContent =
    String(Math.round(wrap(heading)) % 360).padStart(3, "0") +
    "° " +
    compass(heading);
}
function show(title: string, type: string) {
  panelType = type;
  el("title").textContent = title;
  if (!panel.open) panel.showModal();
}
async function locate() {
  el("notice").textContent = "Requesting browser location…";
  try {
    const fix = await browserFix(),
      {
        latitude: lat,
        longitude: lon,
        altitude: alt,
        accuracy: accuracyM,
      } = fix.coords;
    manualLocation = false;
    observer = { lat, lon, alt: alt ?? 0 };
    deviceLocation = { lat, lon, alt, accuracyM, source: "device" };
    locationTime = fix.timestamp;
    overlayTime = 0;
    locationSource = "Device location";
    showLocation();
    if (panel.open && panelType === "settings") panel.close();
    el("notice").textContent =
      "Location updated · ±" + Math.round(accuracyM) + " m";
  } catch (e) {
    el("notice").textContent = (e as Error).message;
    if (panel.open && panelType === "settings")
      content.prepend(document.createTextNode((e as Error).message));
  }
}
function settings() {
  show("Observer settings", "settings");
  content.innerHTML =
    '<p>The sky uses the current time and these observer coordinates. Captured observations can retain these coordinates in your private browser archive.</p><form><label>Latitude (degrees)<input name="lat" type="number" min="-90" max="90" step="any" required></label><label>Longitude (degrees)<input name="lon" type="number" min="-180" max="180" step="any" required></label><label>Ellipsoid altitude (m)<input name="alt" type="number" min="-500" max="10000" step="any" required></label><label>True heading correction (degrees)<input name="offset" type="number" min="-360" max="360" step="any" required></label><button class="primary">Apply settings</button></form>';
  const request = document.createElement("button");
  request.textContent = "Use browser location";
  request.onclick = () => void locate();
  content.prepend(request);
  const form = content.querySelector("form")!;
  for (const [k, v] of Object.entries({ ...observer, offset: correction }))
    (form.elements.namedItem(k) as HTMLInputElement).value = String(v);
  form.onsubmit = (e) => {
    e.preventDefault();
    const val = (k: string) => Number(new FormData(form).get(k));
    observer = { lat: val("lat"), lon: val("lon"), alt: val("alt") };
    manualLocation = true;
    locationSource = "Manual location";
    const offset = val("offset");
    heading = wrap(heading + offset - correction);
    correction = offset;
    panel.close();
    overlayTime = 0;
    showLocation();
    el("notice").textContent = "Manual location applied.";
  };
}
const mobile = matchMedia("(pointer: coarse) and (hover: none)");
el("enable").hidden = !mobile.matches;

function manual() {
  stop?.();
  stop = undefined;
  devicePose = null;
  roll = 0;
  el("mode").textContent = "Manual view · Drag to explore";
  el("enable").hidden = !mobile.matches;
  el("notice").textContent = "";
}
function showLocation() {
  el("feed").textContent =
    locationSource +
    " · " +
    observer.lat.toFixed(1) +
    "°, " +
    observer.lon.toFixed(1) +
    "°";
}
showLocation();
function calibrate() {
  show("Align your compass", "calibration");
  content.innerHTML =
    '<p>Hold the phone flat and slowly turn until a heading appears. Then raise it and point straight toward a landmark with a known true bearing.</p><output id="cal-reading"></output><label>Landmark true bearing (degrees)<input id="cal-bearing" type="number" min="0" max="359.9" step="any" placeholder="0 for true north"></label><button id="cal-apply">Align to landmark</button> <button id="cal-skip">Continue without adjustment</button><p id="cal-status" role="status"></p>';
  el("cal-skip").onclick = () => panel.close();
  el("cal-apply").onclick = () => {
    const input = el<HTMLInputElement>("cal-bearing"),
      target = input.valueAsNumber;
    if (
      !devicePose ||
      Date.now() - sensorTime > 3000 ||
      !Number.isFinite(target) ||
      !input.validity.valid
    ) {
      el("cal-status").textContent =
        "Wait for a fresh sensor heading and enter the landmark bearing.";
      return;
    }
    correction = wrap(correction + target - heading + 180) - 180;
    heading = target;
    devicePose = {
      ...devicePose,
      heading,
      reference: "User aligned to a known true bearing",
    };
    panel.close();
    el("notice").textContent = "Heading aligned to landmark.";
  };
}
el("photo").onclick = () => capture.photoOptions();
el("locate").onclick = () => void locate();
el("locate").hidden = mobile.matches;
el("enable").onclick = () => {
  if (!mobile.matches || stop) return;
  el("enable").hidden = true;
  calibrate();
  stop = enableSensors(
    (a, b, c, accuracyDeg, reference) => {
      heading = wrap(a + correction);
      pitch = b;
      roll = c;
      sensorTime = Date.now();
      devicePose = {
        heading,
        pitch,
        roll,
        accuracyDeg,
        reference: correction
          ? reference +
            " · User heading correction " +
            Math.round(correction) +
            "°"
          : reference,
        source: "device",
      };
      if (panel.open && panelType === "calibration")
        el("cal-reading").textContent =
          "Heading " +
          Math.round(heading) +
          "° · " +
          reference +
          (accuracyDeg === null ? "" : " · ±" + accuracyDeg + "°");
      el("mode").textContent = "Sensor view";
    },
    (lat, lon, alt, accuracyM, timestamp) => {
      if (!manualLocation) {
        observer = { lat, lon, alt: alt ?? 0 };
        deviceLocation = { lat, lon, alt, accuracyM, source: "device" };
        locationTime = timestamp;
        overlayTime = 0;
        locationSource = "Device location";
        showLocation();
      }
    },
    (s) => {
      el("notice").textContent = s;
      if (panel.open && panelType === "calibration")
        el("cal-status").textContent = s;
    },
  );
};
mobile.addEventListener("change", () => {
  el("locate").hidden = mobile.matches;
  manual();
  if (panel.open && panelType === "options") options();
});
function overlaySettings() {
  show("Sky overlays", "overlays");
  content.replaceChildren();
  for (const key of Object.keys(layerNames) as (keyof typeof layers)[]) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.checked = layers[key];
    input.onchange = () => {
      layers[key] = input.checked;
      overlayTime = 0;
    };
    label.append(input, layerNames[key]);
    content.append(label);
  }
  const units = document.createElement("select"),
    label = document.createElement("label");
  units.add(new Option("Statute miles", "mi"));
  units.add(new Option("Kilometers", "km"));
  units.value = unit;
  label.append("Town distance units", units);
  content.append(label);
  units.onchange = () => {
    unit = units.value === "km" ? "km" : "mi";
    overlayTime = 0;
    try {
      localStorage.setItem("distanceUnit", unit);
    } catch {
      /* optional preference */
    }
  };
  const note = document.createElement("p");
  note.innerHTML =
    'Celestial positions include daylight. City labels indicate great-circle directions. Bright stars adapted from <a href="https://github.com/astronexus/HYG-Database">HYG</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>). <a href="/sky-credits.txt">Catalog credits</a>';
  content.append(note);
}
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
  action("Sky overlays", overlaySettings);
  if (stop) action("Align compass", calibrate);
  action("Open rear camera", () => {
    panel.close();
    void capture.startCamera().catch(() => {
      el("notice").textContent = "Camera unavailable.";
    });
  });
  action("Private observations", () => void capture.openArchive());
  action("Account and submissions", () => {
    panel.close();
    location.hash = "account";
  });
  action("Observer settings", settings);
  if (stop)
    action("Use manual view", () => {
      manual();
      panel.close();
    });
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
  overlayTime = 0;
  if (!document.hidden) frameId = requestAnimationFrame(frame);
});
frameId = requestAnimationFrame(frame);

void loadTownCatalog()
  .then(() => {
    overlayTime = 0;
  })
  .catch(() => {
    el("notice").textContent = "Town catalog unavailable.";
  });

setupCommunity(
  () => {
    capture.stopCamera();
    if (stop) manual();
    if (panel.open) panel.close();
  },
  () => void capture.openArchive(),
  () =>
    manualLocation || (deviceLocation && Date.now() - locationTime < 60000)
      ? observer
      : undefined,
  () => {
    if (location.hash !== "#observe") {
      window.addEventListener("hashchange", () => capture.photoOptions(), {
        once: true,
      });
      location.hash = "observe";
    } else capture.photoOptions();
  },
);

window.addEventListener("hashchange", () => {
  cancelAnimationFrame(frameId);
  if (el("workspace").hidden && !document.hidden)
    frameId = requestAnimationFrame(frame);
});
