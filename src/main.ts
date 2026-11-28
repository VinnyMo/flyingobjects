import { formatTownDistance, horizonTowns } from "./towns";
import { navigation } from "./navigation";
import { locationView } from "./location-view";
import { nearbyName } from "./places";
import { icon } from "./icons";
import { locationState, evidenceFix } from "./location";
import { createObservationCapture, type CaptureSky } from "./capture";
import { pendingDraft } from "./session";
import "./style.css";
import {
  enableSensors,
  canReadPosePassively,
  type CompassReference,
} from "./sensors";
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
  pitch =
    (Math.atan(
      innerHeight / (6 * Math.min(innerWidth / 0.91, innerHeight / 1.08)),
    ) *
      180) /
    Math.PI,
  roll = 0,
  correction = 0,
  aligned = false,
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
let cameraPose: CaptureSky["orientation"] = null,
  stopCameraPose: (() => void) | undefined;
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
    document.querySelector("main")!.inert = active;
    stopCameraPose?.();
    stopCameraPose = undefined;
    cameraPose = null;
    if (active && !stop && canReadPosePassively())
      stopCameraPose = enableSensors(
        (a, b, c, accuracyDeg, reference, observedAt) => {
          cameraPose = {
            heading: wrap(a + correction),
            pitch: b,
            roll: c,
            accuracyDeg,
            reference: aligned ? "landmark" : reference,
            source: "device",
            timestamp: observedAt,
          };
        },
        () => {},
      );
    document.querySelector("main")!.classList.toggle("photographing", active);
    cancelAnimationFrame(frameId);
    if (!active) frameId = requestAnimationFrame(frame);
    previousFrame = "";
  },
  skyAtCapture: () => ({
    location: evidenceFix(locationState.current),
    explorationLocation: evidenceFix(locationState.current)
      ? null
      : locationState.current,
    orientation:
      devicePose && Date.now() - sensorTime < 3000
        ? { ...devicePose, timestamp: sensorTime }
        : cameraPose && Date.now() - (cameraPose.timestamp ?? 0) < 3000
          ? cameraPose
          : null,
  }),
};
// Construct the viewfinder before attaching the first Camera action.
const camera = createObservationCapture(captureUI);
const compass = (a: number) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(wrap(a) / 45) % 8];
function resize() {
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  pixelRatio = Math.min(2, devicePixelRatio);
  previousFrame = "";
  canvas.width = Math.round(w * pixelRatio);
  canvas.height = Math.round(h * pixelRatio);
}
new ResizeObserver(resize).observe(canvas);
let previousFrame = "",
  regionTime = 0,
  regionView = "";
const theme = getComputedStyle(document.documentElement);
const skyColors = {
  zenith: theme.getPropertyValue("--zenith").trim(),
  horizon: theme.getPropertyValue("--horizon").trim(),
  terrain: theme.getPropertyValue("--terrain").trim(),
};
function frame() {
  if (outside || document.hidden || !el("workspace").hidden) return;
  if (!w || !h) resize();
  const now = Date.now();
  if (
    locationState.current &&
    (!snapshot || Math.abs(now - overlayTime) >= 5000)
  ) {
    snapshot = skySnapshot(place(), new Date(now), layers);
    overlayTime = now;
  }
  frameId = requestAnimationFrame(frame);
  const view = [heading, pitch, roll, w, h, pixelRatio, overlayTime].join("/");
  if (view !== regionView && now - regionTime >= 150) {
    el("sky-region").textContent =
      locationState.current && layers.regions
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
  sky.addColorStop(0, skyColors.zenith);
  sky.addColorStop(0.7, skyColors.horizon);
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
    ctx.fillStyle = skyColors.terrain;
    ctx.beginPath();
    ground.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  if (edge.length === 2) {
    ctx.strokeStyle = "#a1bcad";
    ctx.lineWidth = 1;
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
  if (locationState.current && snapshot)
    drawOverlays(ctx, snapshot, b, f, w, h, unit);
  el("heading").textContent =
    compass(heading) +
    " " +
    String(Math.round(wrap(heading)) % 360).padStart(3, "0") +
    "°";
}
function show(title: string, type: string) {
  panel.classList.remove("photo-review");
  content.classList.remove("choosing");
  panel.classList.remove("welcome");
  panelType = type;
  el("title").textContent = title;
  if (!panel.open) panel.showModal();
}
function settings(initial = false) {
  show(initial ? "Welcome" : "Observer location", "location");
  locationView(panel, content, initial, () => {
    if (location.hash && location.hash !== "#observe")
      location.hash = "observe";
    panel.close();
    void camera.startCamera();
  });
}
panel.addEventListener("cancel", (e) => {
  if (panel.classList.contains("welcome") && !locationState.current)
    e.preventDefault();
});
panel.addEventListener("close", () => {
  if (!panel.open) {
    panel.classList.remove("welcome");
    content.classList.remove("choosing");
  }
});
for (const item of document.querySelectorAll<HTMLElement>("[data-icon]"))
  item.insertAdjacentHTML("afterbegin", icon(item.dataset.icon!));
navigation();
let reference: CompassReference | undefined;
let motionFailure = "";
let toastTimer: number;
function toast(message: string) {
  clearTimeout(toastTimer);
  el("notice").textContent = message;
  toastTimer = window.setTimeout(() => {
    if (el("notice").textContent === message) el("notice").textContent = "";
  }, 4200);
}
function manual() {
  stop?.();
  stop = undefined;
  devicePose = null;
  reference = undefined;
  el("enable").removeAttribute("aria-busy");
  el("enable").setAttribute("aria-pressed", "false");
  el("compass-help").hidden = true;
  el("notice").textContent = "";
}
function showLocation() {
  const v = locationState.current;
  const feed = el("feed");
  if (!v) {
    feed.textContent =
      locationState.status === "Location unavailable"
        ? "Set your location"
        : locationState.status + " · Set location";
    return;
  }
  void nearbyName(v)
    .then((name) => {
      if (v === locationState.current)
        feed.textContent =
          name +
          (locationState.status === "Location available"
            ? ""
            : " · " + locationState.status);
    })
    .catch(() => {
      if (v === locationState.current) feed.textContent = "Observing site";
    });
}
el("feed").onclick = () => settings();
showLocation();
locationState.subscribe(() => {
  overlayTime = 0;
  showLocation();
});
function updateCompass() {
  if (!panel.open || panelType !== "calibration") return;
  const fresh = !!devicePose && Date.now() - sensorTime <= 3000;
  const uncertain =
    reference === "uncertain" || (devicePose?.accuracyDeg ?? 0) > 25;
  const ready =
    fresh &&
    !uncertain &&
    (aligned || reference === "earth" || reference === "magnetic");
  const status =
    !stop || !fresh
      ? motionFailure || "Waiting for compass"
      : uncertain || !ready
        ? "Compass may be inaccurate"
        : "Compass reading available";
  if (el("cal-status").textContent !== status)
    el("cal-status").textContent = status;
  el("cal-motion").hidden = !!stop;
  el("cal-recovery").hidden = ready;
  el("cal-reading").textContent = fresh ? Math.round(heading) + "°" : "—";
}
let compassRefresh: number;
panel.addEventListener("close", () => window.clearInterval(compassRefresh));
function calibrate() {
  window.clearInterval(compassRefresh);
  compassRefresh = window.setInterval(updateCompass, 1000);
  show("Compass setup", "calibration");
  content.innerHTML = `<svg class="compass-guide" viewBox="0 0 160 70" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M54 49l30-27q2-2 5-1l26 9q4 1 1 4L87 61q-2 2-5 1l-27-9q-4-1-1-4Z"/><path d="M45 46c-21-13-3-32 28-35m-7-4 8 4-6 6M119 44c14-7 18-15 11-21" stroke-linecap="round"/></svg><p id="cal-status" role="status"></p>
    <button id="cal-motion">Enable Motion</button>
    <div id="cal-recovery"><p class="compass-step">${icon("smartphone")}Hold your phone flat and slowly turn.</p>
    <p class="compass-step">${icon("compass")}Move away from magnets or large metal objects.</p>
    <p class="compass-step">${icon("activity")}If the direction still seems off, gently move your phone in a figure eight.</p></div>
    <details><summary>Advanced alignment</summary><p>True bearing is a direction measured clockwise from geographic north. North is 0°, east is 90°, south is 180° and west is 270°. Point toward a landmark whose bearing you know.</p>
    <p>Current bearing <output id="cal-reading"></output></p><label>Landmark bearing (degrees)<input id="cal-bearing" type="number" min="0" max="359.9" step="any"></label>
    <button id="cal-apply">Align to landmark</button><p id="cal-error" role="status"></p></details><button id="cal-done" class="primary">Done</button> <button id="cal-skip" class="quiet">Skip</button>`;
  el("cal-done").onclick = el("cal-skip").onclick = () => panel.close();
  updateCompass();
  el("cal-motion").onclick = () => {
    el("enable").click();
    updateCompass();
  };
  el("cal-apply").onclick = () => {
    const input = el<HTMLInputElement>("cal-bearing");
    if (
      !devicePose ||
      Date.now() - sensorTime > 3000 ||
      !Number.isFinite(input.valueAsNumber) ||
      !input.validity.valid
    ) {
      el("cal-error").textContent =
        "Turn on Motion, wait for a reading and enter a bearing.";
      return;
    }
    correction = wrap(correction + input.valueAsNumber - heading + 180) - 180;
    aligned = true;
    heading = input.valueAsNumber;
    devicePose = { ...devicePose, heading, reference: "landmark" };
    el("compass-help").hidden = true;
    panel.close();
    toast("Compass aligned.");
  };
}
el("compass-help").onclick = calibrate;
el("camera").onclick = () => void camera.startCamera();
el("layers").onclick = overlaySettings;
let followHintShown = false;
try {
  followHintShown = !!localStorage.getItem("follow-hint");
} catch {
  /* optional */
}
function showMotionHint() {
  followHintShown = true;
  toast("Move your phone to look around.");
  try {
    localStorage.setItem("follow-hint", "1");
  } catch {
    /* optional */
  }
}
el("enable").onclick = () => {
  if (stop) {
    manual();
    return;
  }
  motionFailure = "";
  el("enable").setAttribute("aria-busy", "true");
  stop = enableSensors(
    (a, b, c, accuracyDeg, reading, observedAt) => {
      el("enable").removeAttribute("aria-busy");
      el("enable").setAttribute("aria-pressed", "true");
      if (!followHintShown) showMotionHint();
      reference = reading;
      heading = wrap(a + correction);
      pitch = b;
      roll = c;
      sensorTime = observedAt;
      devicePose = {
        heading,
        pitch,
        roll,
        accuracyDeg,
        reference: aligned ? "landmark" : reading,
        source: "device",
      };
      el("compass-help").hidden =
        reading !== "uncertain" &&
        (accuracyDeg ?? 0) <= 25 &&
        (aligned || reading === "earth" || reading === "magnetic");
      updateCompass();
    },
    (status) => {
      if (status === "waiting" || status === "reading") return;
      queueMicrotask(() => {
        manual();
        const message =
          status === "denied"
            ? "Motion access is off. You can still drag to look around."
            : "Motion is unavailable. You can still drag to explore.";
        motionFailure = message;
        toast(message);
        updateCompass();
        if (panel.open && panelType === "calibration")
          el("cal-status").textContent = message;
      });
    },
  );
};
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
    label.className = "overlay-row";
    label.append(layerNames[key], input);
    content.append(label);
  }
  const units = document.createElement("select"),
    label = document.createElement("label");
  units.add(new Option("Miles", "mi"));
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
  const landmarks = locationState.current ? horizonTowns(place()) : [];
  const places = document.createElement("details"),
    summary = document.createElement("summary");
  summary.textContent = "Nearby landmark bearings";
  places.append(summary);
  if (landmarks.length) {
    for (const c of landmarks) {
      const p = document.createElement("p");
      p.textContent =
        c.name +
        " · " +
        Math.round(c.bearing) +
        "° · " +
        formatTownDistance(c.km, unit);
      places.append(p);
    }
  } else places.append("No landmark bearings in this view.");
  content.append(places);
  const note = document.createElement("p");
  note.innerHTML =
    'Celestial positions include daylight. City labels indicate great-circle directions. Bright stars adapted from <a href="https://github.com/astronexus/HYG-Database">HYG</a> (<a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>). <a href="/sky-credits.txt">Catalog credits</a>';
  content.append(note);
}
let noticeTimer = 0;
new MutationObserver(() => {
  clearTimeout(noticeTimer);
  if (el("notice").textContent)
    noticeTimer = window.setTimeout(() => {
      el("notice").textContent = "";
    }, 6500);
}).observe(el("notice"), { childList: true });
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
          el("notice").textContent = "";
          if (panel.open && panelType !== "location") panel.close();
        },
        () => void camera.openArchive(),
        settings,
        () => {
          if (location.hash !== "#observe") location.hash = "observe";
          setTimeout(() => camera.photoOptions(), 0);
        },
        calibrate,
        overlaySettings,
        () => {
          if (pendingDraft()) void camera.resumeSubmission();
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
if (!locationState.current) settings(true);
let lastRefreshAttempt = 0;
function refreshLastFix() {
  const v = locationState.current;
  showLocation();
  if (
    document.hidden ||
    !locationState.automatic ||
    (v !== null && Date.now() - v.timestamp <= 60000) ||
    Date.now() - lastRefreshAttempt < 60000
  )
    return;
  lastRefreshAttempt = Date.now();
  const refresh = () => {
    if (
      !document.hidden &&
      locationState.automatic &&
      locationState.current === v
    )
      void locationState
        .acquire(true)
        .then(() => {
          if (
            panel.open &&
            panel.classList.contains("welcome") &&
            locationState.current &&
            !content.classList.contains("choosing")
          )
            panel.close();
        })
        .catch(() => {});
  };
  if (typeof navigator.permissions?.query !== "function") {
    refresh();
    return;
  }
  void navigator.permissions
    .query({ name: "geolocation" })
    .then((p) => {
      if (p.state === "granted") refresh();
    })
    .catch(refresh);
}
refreshLastFix();
window.addEventListener("pageshow", refreshLastFix);
window.setInterval(refreshLastFix, 300000);
document.addEventListener("visibilitychange", refreshLastFix);
window.addEventListener("hashchange", () => {
  warmTowns();
  cancelAnimationFrame(frameId);
  if (!document.hidden) frameId = requestAnimationFrame(frame);
});
