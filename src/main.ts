import { locationState } from "./location";
import type { CaptureSky } from "./capture";
import { pendingDraft, session } from "./session";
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
function place(): Place {
  const v = locationState.current;
  return v
    ? { lat: v.lat, lon: v.lon, alt: v.alt ?? 0 }
    : { lat: 45, lon: 9, alt: 0 };
}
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
  sensorTime = 0;
let devicePose: CaptureSky["orientation"] = null;
const captureUI: Parameters<
  typeof import("./capture").createObservationCapture
>[0] = {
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
    location:
      locationState.current &&
      (locationState.current.source === "manual" ||
        Date.now() - locationState.current.timestamp < 300000)
        ? locationState.current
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
};
let camera:
    ReturnType<typeof import("./capture").createObservationCapture> | undefined,
  loadingCamera: Promise<NonNullable<typeof camera>> | undefined;
function getCamera() {
  return (loadingCamera ??= import("./capture")
    .then((m) => (camera = m.createObservationCapture(captureUI)))
    .catch((err) => {
      loadingCamera = undefined;
      throw err;
    }));
}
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
    snapshot = skySnapshot(place(), new Date(now), layers);
    overlayTime = now;
  }
  frameId = requestAnimationFrame(frame);
  const view = [heading, pitch, roll, w, h, pixelRatio, overlayTime].join("/");
  if (view !== regionView && now - regionTime >= 150) {
    el("sky-region").textContent = layers.regions
      ? (regionAt(place(), new Date(now), heading, pitch) ?? "")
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
function settings() {
  show(
    locationState.current ? "Observer location" : "Where are you observing?",
    "location",
  );
  const v = locationState.current;
  content.innerHTML =
    '<p>Your location sets the sky, nearby aircraft and town bearings. Precise coordinates stay on this device.</p><button class="primary" id="acquire">Use my location</button><p id="loc-status" role="status"></p><details id="manual-location"><summary>Enter location manually</summary><form><label>Latitude<input name="lat" type="number" required min="-90" max="90" step="any"></label><label>Longitude<input name="lon" type="number" required min="-180" max="180" step="any"></label><label>Altitude in meters (optional)<input name="alt" type="number" step="any"></label><button>Use this location</button></form></details>';
  const btn = el<HTMLButtonElement>("acquire"),
    msg = el("loc-status"),
    details = el<HTMLDetailsElement>("manual-location");
  btn.onclick = async () => {
    btn.disabled = true;
    msg.textContent = "Finding your location…";
    try {
      await locationState.acquire();
      if (btn.isConnected) panel.close();
    } catch (e) {
      msg.textContent = (e as Error).message;
      details.open = true;
    } finally {
      btn.disabled = false;
    }
  };
  const form = content.querySelector("form")!;
  if (v)
    for (const key of ["lat", "lon", "alt"] as const)
      (form.elements.namedItem(key) as HTMLInputElement).value = String(
        v[key] ?? "",
      );
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = new FormData(form);
    locationState.manual(
      Number(data.get("lat")),
      Number(data.get("lon")),
      data.get("alt") ? Number(data.get("alt")) : null,
    );
    panel.close();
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
  const v = locationState.current;
  el("feed").textContent = v
    ? (v.source === "manual" ? "Manual" : "Location") +
      " · " +
      v.lat.toFixed(1) +
      "°, " +
      v.lon.toFixed(1) +
      "°" +
      (v.source === "device" && Date.now() - v.timestamp > 300000
        ? " · last known"
        : "")
    : "Reference sky";
}
showLocation();
locationState.subscribe(() => {
  overlayTime = 0;
  showLocation();
});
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
el("photo").onclick = () => void getCamera().then((c) => c.photoOptions());
el("layers").onclick = overlaySettings;
el("enable").onclick = () => {
  if (!mobile.matches || stop) return;
  el("enable").hidden = true;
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
    (s) => {
      el("notice").textContent = s;
      if (panel.open && panelType === "calibration")
        el("cal-status").textContent = s;
    },
  );
};
mobile.addEventListener("change", () => {
  manual();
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
const menu = el("primary"),
  toggle = el("menu");
function closeMenu() {
  menu.hidden = true;
  toggle.setAttribute("aria-expanded", "false");
}
toggle.onclick = async () => {
  if (!menu.hidden) {
    closeMenu();
    return;
  }
  menu.hidden = false;
  toggle.setAttribute("aria-expanded", "true");
  const review = menu.querySelector<HTMLAnchorElement>('[href="#moderation"]')!,
    admin = menu.querySelector<HTMLAnchorElement>('[href="#admin"]')!;
  review.hidden = admin.hidden = true;
  try {
    const { role } = await session();
    review.hidden = !["admin", "moderator"].includes(role);
    admin.hidden = role !== "admin";
  } catch {
    /* public links remain usable */
  }
};
menu.onclick = closeMenu;
document.addEventListener("pointerdown", (e) => {
  if (!menu.contains(e.target as Node) && !toggle.contains(e.target as Node))
    closeMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) {
    closeMenu();
    toggle.focus();
  }
});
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

function warmTowns() {
  if (!locationState.current || !["", "#observe"].includes(location.hash))
    return;
  void loadTownCatalog()
    .then(() => {
      overlayTime = 0;
    })
    .catch(() => {
      el("notice").textContent = "Town catalog unavailable.";
    });
}
locationState.subscribe(warmTowns);
warmTowns();
let communityReady: Promise<void> | undefined;
function routeCommunity() {
  if (["", "#observe"].includes(location.hash)) return;
  communityReady ??= import("./community")
    .then(({ setupCommunity }) =>
      setupCommunity(
        () => {
          camera?.stopCamera();
          if (panel.open && panelType !== "location") panel.close();
        },
        () => void getCamera().then((c) => c.openArchive()),
        settings,
        () => {
          if (location.hash !== "#observe") location.hash = "observe";
          setTimeout(() => void getCamera().then((c) => c.photoOptions()), 0);
        },
        calibrate,
        overlaySettings,
        () => !!stop,
        () => {
          if (pendingDraft())
            void getCamera().then((c) => c.resumeSubmission());
        },
      ),
    )
    .catch(() => {
      communityReady = undefined;
      el("notice").textContent = "Could not load this page. Reload to retry.";
    });
}
window.addEventListener("hashchange", routeCommunity);
routeCommunity();
if (!locationState.current) settings();
let lastRefreshAttempt = 0;
function refreshLastFix() {
  const v = locationState.current;
  showLocation();
  if (
    document.hidden ||
    !v ||
    v.source !== "device" ||
    Date.now() - v.timestamp <= 300000 ||
    Date.now() - lastRefreshAttempt < 300000
  )
    return;
  lastRefreshAttempt = Date.now();
  void navigator.permissions
    ?.query({ name: "geolocation" })
    .then((p) => {
      if (p.state === "granted" && locationState.current === v)
        void locationState.acquire().catch(() => {});
    })
    .catch(() => {});
}
refreshLastFix();
window.setInterval(refreshLastFix, 300000);
document.addEventListener("visibilitychange", refreshLastFix);
window.addEventListener("hashchange", () => {
  closeMenu();
  warmTowns();
  cancelAnimationFrame(frameId);
  if (!document.hidden) frameId = requestAnimationFrame(frame);
});
