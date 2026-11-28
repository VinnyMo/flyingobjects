type Range = { min: number; max: number; step?: number };
export type CameraSettings = MediaTrackSettings & {
  zoom?: number;
  horizontalFieldOfView?: number;
  fieldOfView?: number;
  focusMode?: string;
  exposureMode?: string;
};
export function previewCrop(
  sw: number,
  sh: number,
  vw: number,
  vh: number,
  zoom: number,
) {
  const fit = Math.max(vw / sw, vh / sh) * zoom;
  const width = vw / (fit * sw),
    height = vh / (fit * sh);
  return { x: (1 - width) / 2, y: (1 - height) / 2, width, height };
}
export function cameraZoom(
  track: MediaStreamTrack,
  video: HTMLVideoElement,
  host: HTMLElement,
) {
  let range: Range | undefined;
  const settings = () => track.getSettings() as CameraSettings;
  try {
    const r = (track.getCapabilities?.() as { zoom?: Range })?.zoom;
    if (
      r &&
      Number.isFinite(r.min) &&
      Number.isFinite(r.max) &&
      r.min > 0 &&
      r.max > r.min &&
      Number.isFinite(settings().zoom) &&
      typeof track.applyConstraints === "function"
    )
      range = r;
  } catch {
    /* unsupported */
  }
  let factor = range ? settings().zoom! : 1,
    active = true,
    queued: number | undefined,
    updating = false;
  const input = document.createElement("input"),
    label = document.createElement("label"),
    presets = document.createElement("div"),
    caption = document.createElement("span");
  input.type = "range";
  input.setAttribute("aria-label", "Zoom");
  label.append(caption, input);
  host.replaceChildren(label, presets);
  const bounds = () => range ?? { min: 1, max: 4, step: 0.05 };
  const quantize = (n: number) => {
    const { min, max, step } = bounds();
    const v = step && step > 0 ? min + Math.round((n - min) / step) * step : n;
    return Number(Math.min(max, Math.max(min, v)).toFixed(4));
  };
  function paint() {
    const { min, max, step } = bounds();
    input.min = String(min);
    input.max = String(max);
    input.step = step && step > 0 ? String(step) : "any";
    input.value = String(factor);
    caption.textContent =
      (range ? "Camera zoom" : "Digital zoom") +
      " · " +
      Number(factor.toFixed(2)) +
      "×";
    video.style.transform = range ? "" : "scale(" + factor + ")";
  }
  function buttons() {
    presets.replaceChildren();
    for (const n of new Set([quantize(1), quantize(2), quantize(4)])) {
      const b = document.createElement("button");
      b.textContent = n + "×";
      b.onclick = () => void set(n);
      presets.append(b);
    }
  }
  async function set(n: number) {
    queued = quantize(n);
    if (updating) return;
    updating = true;
    try {
      while (active && queued !== undefined) {
        const value = queued;
        queued = undefined;
        if (range) {
          try {
            await track.applyConstraints({
              advanced: [{ zoom: value } as MediaTrackConstraintSet],
            });
            if (!active) return;
            const actual = settings().zoom;
            if (
              !Number.isFinite(actual) ||
              Math.abs(actual! - value) > Math.max(0.01, (range.step ?? 0) / 2)
            )
              throw Error();
            factor = actual!;
          } catch {
            if (!active) return;
            range = undefined;
            factor = 1;
            buttons();
          }
        } else factor = value;
        if (active) paint();
      }
    } finally {
      updating = false;
    }
  }
  input.oninput = () => void set(input.valueAsNumber);
  buttons();
  paint();
  void set(quantize(1));
  const points = new Map<number, PointerEvent>();
  let initial = 1,
    start = 1;
  const distance = () => {
    const [a, b] = points.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  video.onpointerdown = (e) => {
    video.setPointerCapture(e.pointerId);
    points.set(e.pointerId, e);
    if (points.size === 2) {
      initial = distance();
      start = factor;
    }
  };
  video.onpointermove = (e) => {
    if (!points.has(e.pointerId)) return;
    points.set(e.pointerId, e);
    if (points.size === 2 && initial > 0)
      void set((start * distance()) / initial);
  };
  video.onpointerup = video.onpointercancel = (e) => {
    points.delete(e.pointerId);
  };
  return {
    get digital() {
      return range ? 1 : factor;
    },
    get method() {
      return range ? ("camera" as const) : ("digital" as const);
    },
    get factor() {
      return factor;
    },

    get range() {
      return range ? { ...range } : null;
    },
    stop() {
      active = false;
      video.style.transform = "";
      video.onpointerdown =
        video.onpointermove =
        video.onpointerup =
        video.onpointercancel =
          null;
      host.replaceChildren();
    },
  };
}
