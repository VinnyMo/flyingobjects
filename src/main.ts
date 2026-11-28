import { formatTownDistance, horizonTowns } from "./towns";
import { navigation } from "./navigation";
import { locationView } from "./location-view";
import { nearbyName } from "./places";
import { icon } from "./icons";
import { locationState, evidenceFix } from "./location";
import type { CaptureSky } from "./capture";
import { pendingDraft } from "./session";
import "./style.css";
import { enableSensors, canReadPosePassively } from "./sensors";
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
            reference: correction
              ? reference + " · User heading correction"
              : reference,
            source: "device",
            timestamp: observedAt,
          };
        },
        () => {},
      );
    document.querySelector("main")!.classList.toggle("photographing", active);
    cancelAnimationFrame(frameId);
    if (!active) frameId = requestAnimationFrame(frame);
    el("virtual").setAttribute("aria-pressed", String(!active));
    el("camera").setAttribute("aria-pressed", String(active));
    el("photo").setAttribute(
      "aria-label",
      active ? "Capture observation" : "Photograph",
    );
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
  if (outside || document.hidden || !el("workspace").hidden) return;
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
  sky.addColorStop(0, "#1B4770");
  sky.addColorStop(0.7, "#85B6D6");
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
    ctx.fillStyle = "#38594B";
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
  drawOverlays(ctx, snapshot, b, f, w, h, unit);
  el("heading").textContent =
    compass(heading) +
    " · " +
    String(Math.round(wrap(heading)) % 360).padStart(3, "0") +
    "°";
}
function show(title: string, type: string) {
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
    void getCamera().then((c) => c.startCamera());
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
const mobile = matchMedia("(pointer: coarse) and (hover: none)");
el("enable").hidden = !mobile.matches;
el("align").hidden = mobile.matches;

function manual() {
  stop?.();
  stop = undefined;
  devicePose = null;
  el("enable").setAttribute("aria-pressed", "false");
  el("enable").setAttribute("aria-label", "Follow phone");
  el("follow-label").textContent = "Follow phone";
  el("mode").textContent = "Manual view · Drag to explore";
  el("enable").hidden = !mobile.matches;
  el("align").hidden = mobile.matches;
  el("notice").textContent = "";
}
function showLocation() {
  const v = locationState.current;
  const feed = el("feed");
  if (!v) {
    feed.textContent = locationState.status + " · Set location";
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
function calibrate() {
  show("Calibrate compass", "calibration");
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
el("photo").onclick = () =>
  void getCamera().then((c) => (c.isActive() ? c.capture() : c.photoOptions()));
el("camera").onclick = () => void getCamera().then((c) => c.startCamera());
el("virtual").onclick = () => camera?.stopCamera();
el("align").onclick = () => {
  if (stop) {
    calibrate();
    return;
  }
  show("Compass alignment", "compass-help");
  content.innerHTML = mobile.matches
    ? "<p>Follow phone to align the compass to a landmark.</p>"
    : "<p>Drag the sky or use the arrow keys to set your viewing direction.</p>";
  if (mobile.matches) {
    const b = document.createElement("button");
    b.textContent = "Follow phone";
    b.onclick = () => {
      panel.close();
      el("enable").click();
    };
    content.append(b);
  }
};

el("layers").onclick = overlaySettings;
let followHintShown = false;
try {
  followHintShown = !!localStorage.getItem("follow-hint");
} catch {
  /* optional */
}
el("enable").onclick = () => {
  if (stop) {
    manual();
    return;
  }
  if (!mobile.matches) return;
  el("enable").setAttribute("aria-pressed", "true");
  el("enable").setAttribute("aria-label", "Following phone");
  el("follow-label").textContent = "Following phone";
  let failed = false;
  stop = enableSensors(
    (a, b, c, accuracyDeg, reference, observedAt) => {
      heading = wrap(a + correction);
      pitch = b;
      roll = c;
      sensorTime = observedAt;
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
      el("mode").textContent = "Following phone";
    },
    (s) => {
      if (/denied|unavailable|no orientation readings/i.test(s)) {
        failed = true;
        queueMicrotask(() => {
          if (failed) {
            manual();
            el("notice").textContent = s;
          }
        });
      }
      if (!outside && el("workspace").hidden)
        el("notice").textContent = s.startsWith("Earth-referenced") ? "" : s;
      if (panel.open && panelType === "calibration")
        el("cal-status").textContent = s;
    },
  );
  if (!followHintShown) {
    followHintShown = true;
    el("notice").textContent = "Move your phone to explore the sky.";
    try {
      localStorage.setItem("follow-hint", "1");
    } catch {
      /* optional */
    }
  }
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
