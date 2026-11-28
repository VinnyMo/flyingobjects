import type { Observation } from "./local-archive";
import { basis, rad } from "./sky";
import {
  skySnapshot,
  drawOverlays,
  defaultLayers,
  layerNames,
  loadTownCatalog,
} from "./overlays";
export function usableDirection(
  o: Observation["sky"]["orientation"],
  t: number,
) {
  return !(
    !o ||
    o.source !== "device" ||
    ![o.heading, o.pitch, o.roll, o.timestamp].every(Number.isFinite) ||
    Math.abs(t - o.timestamp!) > 3000 ||
    !(
      o.reference === "earth" ||
      o.reference === "landmark" ||
      /Earth-referenced|true north|true bearing/i.test(o.reference)
    ) ||
    (/relative|magnetic/i.test(o.reference) &&
      !o.reference.includes("User heading correction")) ||
    (o.accuracyDeg !== null && (o.accuracyDeg < 0 || o.accuracyDeg > 25))
  );
}
export function annotationReason(note: Observation) {
  const c = note.camera.composition,
    l = note.sky.location,
    o = note.sky.orientation,
    t = Date.parse(note.utc);
  if (!Number.isFinite(t) || !c || note.camera.method === "Imported photograph")
    return "This photo has no recorded camera geometry.";
  if (
    !l ||
    l.source !== "device" ||
    !Number.isFinite(l.timestamp) ||
    Math.abs(t - l.timestamp!) > 300000 ||
    !Number.isFinite(l.lat) ||
    !Number.isFinite(l.lon) ||
    !Number.isFinite(l.accuracyM) ||
    l.accuracyM === null ||
    l.accuracyM < 0 ||
    l.accuracyM > 1000
  )
    return "A recent measured location is missing.";
  if (!usableDirection(o, t))
    return "A reliable capture-time direction is missing.";
  if (
    c.facing !== "environment" ||
    !c.effectiveHorizontalFov ||
    c.effectiveHorizontalFov <= 0 ||
    c.effectiveHorizontalFov >= 180 ||
    !Number.isFinite(c.screenAngle)
  )
    return "Camera direction or horizontal field of view was unavailable.";
  return null;
}
export function photoReview(note: Observation, image: HTMLImageElement) {
  const root = document.createElement("section"),
    stage = document.createElement("div"),
    caption = document.createElement("p"),
    c = note.camera.composition;
  stage.className = "photo-stage";
  stage.append(image);
  root.append(stage, caption);
  if (c) {
    const crop = c.crop,
      aspect = (c.frameWidth * crop.width) / (c.frameHeight * crop.height);
    stage.style.aspectRatio = String(aspect);
    stage.style.width = "min(100%, " + aspect * 58 + "dvh)";
    stage.classList.add("composed");
    Object.assign(image.style, {
      width: 100 / crop.width + "%",
      height: 100 / crop.height + "%",
      left: (-100 * crop.x) / crop.width + "%",
      top: (-100 * crop.y) / crop.height + "%",
    });
  }
  const reason = annotationReason(note);
  if (reason || !c) {
    caption.textContent = "Spatial annotations unavailable. " + reason;
    return root;
  }
  caption.textContent = "Approximate capture-time alignment.";
  const overlay = document.createElement("canvas"),
    line = document.createElement("span"),
    slider = document.createElement("input");
  overlay.className = "annotation";
  line.className = "divider";
  line.innerHTML = "<b aria-hidden=true>↔</b>";
  slider.type = "range";
  slider.min = "0";
  slider.max = "100";
  slider.value = "50";
  slider.className = "wipe";
  slider.setAttribute("aria-label", "Photo comparison divider");
  const set = (n: string) => {
    slider.value = n;
    stage.style.setProperty("--wipe", n + "%");
    slider.setAttribute("aria-valuetext", n + "% original");
  };
  slider.oninput = () => set(slider.value);
  set("50");
  stage.append(overlay, line, slider);
  const choices = document.createElement("div");
  for (const [name, n] of [
    ["Original", "100"],
    ["Annotated", "0"],
  ]) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => set(n);
    choices.append(b);
  }
  root.append(choices);
  const layers = { ...defaultLayers },
    options = document.createElement("details");
  options.innerHTML = "<summary>Annotation layers</summary>";
  root.append(options);
  function draw() {
    const w = (overlay.width = 800),
      h = (overlay.height = Math.max(
        1,
        Math.min(3200, Math.round((w * c!.viewportHeight) / c!.viewportWidth)),
      ));
    const l = note.sky.location!,
      o = note.sky.orientation!;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    const snapshot = skySnapshot(
      { lat: l.lat, lon: l.lon, alt: l.alt ?? 0 },
      new Date(note.utc),
      layers,
    );
    drawOverlays(
      ctx,
      snapshot,
      basis(o.heading, o.pitch, o.roll),
      w / (2 * Math.tan((c!.effectiveHorizontalFov! * rad) / 2)),
      w,
      h,
      "mi",
      false,
    );
  }
  for (const k of Object.keys(layers) as (keyof typeof layers)[]) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.checked = layers[k];
    input.onchange = () => {
      layers[k] = input.checked;
      draw();
    };
    label.append(input, layerNames[k]);
    options.append(label);
  }
  draw();
  void loadTownCatalog()
    .then(() => {
      if (root.isConnected) draw();
    })
    .catch(() => {});
  return root;
}
