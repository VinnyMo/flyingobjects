import { cameraZoom, previewCrop, type CameraSettings } from "./camera-zoom";
import { photoReview, usableDirection } from "./photo-review";
import { icon } from "./icons";
import { nearbyName } from "./places";
import {
  pendingDraft,
  setPendingDraft,
  session as currentSession,
} from "./session";
import { photoLocation, validateStill } from "./photo-gps";
import { geographicRegion, regionCheck } from "./provenance";
import "./capture.css";
import regions from "../server/regions.json";
import {
  celestialRegion,
  createDraft,
  deleteDraft,
  getPhoto,
  investigateSky,
  listNotes,
  MAX_PHOTO_BYTES,
  observationStates,
  updateNote,
} from "./local-archive";
import type { CaptureSky, Observation } from "./local-archive";
export type { CaptureSky } from "./local-archive";

type Integration = {
  canvas: HTMLCanvasElement;
  panel: HTMLDialogElement;
  content: HTMLElement;
  showPanel: (title: string) => void;
  skyAtCapture: () => CaptureSky;
  onCameraChange: (active: boolean) => void;
  notify: (message: string) => void;
};
type StillCamera = Window & {
  ImageCapture?: new (track: MediaStreamTrack) => {
    takePhoto(): Promise<Blob>;
  };
};
function tag<K extends keyof HTMLElementTagNameMap>(name: K, text = "") {
  const node = document.createElement(name);
  node.textContent = text;
  return node;
}
function details(title: string, pairs: Record<string, string>) {
  const group = tag("details"),
    list = tag("dl");
  group.append(tag("summary", title), list);
  for (const [k, v] of Object.entries(pairs))
    list.append(tag("dt", k), tag("dd", v));
  return group;
}
function button(
  text: string,
  action: () => void | Promise<void>,
  error: (e: unknown) => void,
) {
  const b = tag("button", text);
  b.type = "button";
  b.onclick = async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await action();
    } catch (e) {
      error(e);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
function field(label: string, node: HTMLElement) {
  const wrapper = tag("label", label);
  wrapper.append(node);
  return wrapper;
}
function select(values: readonly string[], value: string) {
  const el = tag("select");
  for (const v of values) {
    const opt = tag("option", v || "Choose a region");
    opt.value = v;
    el.append(opt);
  }
  el.value = value;
  return el;
}
function textArea(value: string, max: number) {
  const el = tag("textarea");
  el.maxLength = max;
  el.value = value;
  el.rows = 3;
  return el;
}
async function jpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("Image encoding failed.")),
      "image/jpeg",
      0.89,
    ),
  );
}
async function previewImage(photo: Blob) {
  const url = URL.createObjectURL(photo);
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () =>
        no(Error("This browser cannot decode that photograph."));
      img.src = url;
    });
    return { img, url };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
async function derivative(photo: Blob) {
  const { img, url } = await previewImage(photo);
  try {
    const ratio = Math.min(
      1,
      1600 / Math.max(img.naturalWidth, img.naturalHeight),
    );
    const canvas = tag("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image processing unavailable.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await jpeg(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}
async function encode(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Could not read the selected image."));
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]);
    reader.readAsDataURL(blob);
  });
}
async function api(path: string, body: unknown, key?: string) {
  const r = await fetch("/api/alpha/" + path, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-Flying-Objects": "1",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    body: JSON.stringify(body),
  });
  const result = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      typeof result.error === "string"
        ? result.error
        : "Request failed. Please try again.",
    );
  return result;
}
function publicBlock(utc: string) {
  return ["00–06", "06–12", "12–18", "18–24"][
    Math.floor(new Date(utc).getUTCHours() / 6)
  ];
}
function errorMessage(e: unknown) {
  if (e instanceof TypeError && /fetch|network|load failed/i.test(e.message))
    return "Couldn’t connect. Try again.";
  if (typeof e === "string") return e;
  return e instanceof Error
    ? e.message
    : "The operation could not be completed.";
}

// Keep decoding live behind the opaque opening surface; abort every pending callback on exit.
function decodedFrame(video: HTMLVideoElement, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let frame = 0,
      raf = 0;
    const finish = (error?: Error) => {
      if (frame) video.cancelVideoFrameCallback(frame);
      cancelAnimationFrame(raf);
      clearTimeout(deadline);
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve();
    };
    const cancel = () => finish(new Error("Camera closed."));
    const deadline = window.setTimeout(
      () =>
        finish(
          new Error("No camera frame arrived. Try again or import a photo."),
        ),
      10000,
    );
    signal.addEventListener("abort", cancel, { once: true });
    const fallback = () => {
      if (video.videoWidth && video.videoHeight && video.readyState >= 2)
        finish();
      else raf = requestAnimationFrame(fallback);
    };
    if (typeof video.requestVideoFrameCallback === "function")
      frame = video.requestVideoFrameCallback(() => finish());
    else fallback();
  });
}
/** Owns the camera stream, private browser archive and explicit moderated-submission UI. */
export function createObservationCapture(ui: Integration) {
  const shell = tag("section");
  shell.id = "viewfinder";
  shell.setAttribute("aria-label", "Camera");
  shell.dataset.state = "closed";
  shell.hidden = true;
  let frameWait: AbortController | undefined;
  const video = tag("video");
  video.className = "outside-video";
  video.playsInline = true;
  video.autoplay = true;
  video.muted = true;
  video.setAttribute("aria-label", "Rear camera preview");
  const controls = tag("div");
  controls.className = "outside-controls";
  controls.hidden = true;
  const zoomHost = tag("div");
  zoomHost.className = "zoom-controls";
  let zoom: ReturnType<typeof cameraZoom> | undefined;
  let stream: MediaStream | null = null,
    sequence = 0,
    busy = false,
    page = 0;
  let frameUrl: string | null = null;
  let previewUrl: string | null = null;
  function revoke() {
    if (frameUrl) {
      URL.revokeObjectURL(frameUrl);
      frameUrl = null;
    }
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
  }
  const status = tag("p");
  status.setAttribute("role", "status");
  const error = (e: unknown) => {
    status.textContent = errorMessage(e);
    ui.notify(errorMessage(e));
  };
  function begin(title: string) {
    page++;
    revoke();
    status.textContent = "";
    ui.panel.classList.remove("photo-review");
    ui.showPanel(title);
    ui.content.replaceChildren(status);
    return page;
  }
  ui.panel.addEventListener("close", () => {
    if (!ui.panel.open) {
      ui.panel.classList.remove("photo-review");
      if (shell.hidden) shell.dataset.state = "closed";
      page++;
      revoke();
    }
  });
  shell.append(video, controls);
  document.body.append(shell);
  function stopCamera() {
    sequence++;
    frameWait?.abort();
    frameWait = undefined;
    shell.dataset.state = "closed";
    shell.hidden = true;
    shutter.disabled = true;
    zoom?.stop();
    zoom = undefined;
    const live = stream;
    stream = null;
    for (const track of live?.getTracks() ?? []) track.stop();
    video.srcObject = null;
    controls.hidden = true;
    video.hidden = true;
    if (live || controls.classList.contains("opening")) {
      controls.classList.remove("opening");
      ui.onCameraChange(false);
      if (document.querySelector("#hud")?.getClientRects().length)
        document.getElementById("camera")?.focus();
    }
  }
  video.hidden = true;
  window.addEventListener("pagehide", stopCamera);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopCamera();
  });
  async function startCamera() {
    if (stream || controls.classList.contains("opening")) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      shell.dataset.state = "error";
      photoOptions();
      error(
        Error(
          "Camera access requires HTTPS and a supported browser. You can import a JPEG or PNG.",
        ),
      );
      return;
    }
    const ticket = ++sequence;
    ui.panel.close();
    shell.dataset.state = "opening";
    shell.hidden = false;
    shutter.disabled = true;
    controls.hidden = false;
    controls.classList.add("opening");
    ui.onCameraChange(true);
    ui.notify("");
    close.focus();
    try {
      const live = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (ticket !== sequence || document.hidden) {
        live.getTracks().forEach((t) => t.stop());
        return;
      }
      const track = live.getVideoTracks()[0];
      if (!track || track.getSettings().facingMode === "user") {
        live.getTracks().forEach((t) => t.stop());
        throw Error("A rear-facing camera is unavailable.");
      }
      stream = live;
      video.hidden = false;
      video.srcObject = live;
      frameWait = new AbortController();
      const signal = frameWait.signal;
      await Promise.all([decodedFrame(video, signal), video.play()]);
      if (ticket !== sequence) return;
      track.addEventListener(
        "ended",
        () => {
          if (stream === live) {
            stopCamera();
            ui.notify("Camera disconnected.");
          }
        },
        { once: true },
      );
      zoom = cameraZoom(track, video, zoomHost);
      shell.dataset.state = "ready";
      shutter.disabled = false;
      controls.classList.remove("opening");
      shutter.focus();
      ui.notify("");
    } catch (e) {
      if (ticket !== sequence) return;
      stopCamera();
      shell.dataset.state = "error";
      photoOptions();
      error(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "Camera permission denied. Allow camera in browser settings or import a JPEG or PNG."
          : errorMessage(e),
      );
    }
  }
  async function capture() {
    if (busy || !stream || shell.dataset.state !== "ready") return;
    shell.dataset.state = "capturing";
    shutter.disabled = true;
    busy = true;
    const ticket = sequence;
    try {
      const track = stream.getVideoTracks()[0],
        utc = new Date().toISOString(),
        sky = structuredClone(ui.skyAtCapture());
      if (!zoom) return;
      const cameraSettings = track.getSettings() as CameraSettings;
      const fw = video.videoWidth,
        fh = video.videoHeight,
        vw = video.clientWidth,
        vh = video.clientHeight;
      if (!fw || !fh || !vw || !vh)
        throw Error("Camera is starting. Try the shutter again.");
      const canvas = tag("canvas");
      canvas.width = fw;
      canvas.height = fh;
      const context = canvas.getContext("2d");
      if (!context) throw Error("Frame capture unavailable.");
      context.drawImage(video, 0, 0);
      const crop = previewCrop(fw, fh, vw, vh, zoom.digital);
      const hfov = cameraSettings.horizontalFieldOfView;
      const horizontalFov =
        typeof hfov === "number" && hfov > 0 && hfov < 180 ? hfov : null;
      const composition = {
        frameWidth: fw,
        frameHeight: fh,
        viewportWidth: vw,
        viewportHeight: vh,
        screenAngle: screen.orientation?.angle ?? window.orientation ?? null,
        crop,
        separateFrame: false,
        method: zoom.method,
        factor:
          zoom.method === "camera"
            ? (cameraSettings.zoom ?? zoom.factor)
            : zoom.factor,
        zoomRange: zoom.range,
        hardwareZoom: cameraSettings.zoom ?? null,
        horizontalFov,
        effectiveHorizontalFov:
          horizontalFov === null
            ? null
            : (2 *
                Math.atan(
                  Math.tan((horizontalFov * Math.PI) / 360) * crop.width,
                ) *
                180) /
              Math.PI,
        facing: cameraSettings.facingMode ?? null,
        focus: cameraSettings.focusMode ?? null,
        exposure: cameraSettings.exposureMode ?? null,
      };
      const Camera = (window as StillCamera).ImageCapture;
      let original: Blob | undefined;
      if (Camera) {
        try {
          original = await new Camera(track).takePhoto();
        } catch {
          /* Some platforms expose ImageCapture without still capture. */
        }
      }
      if (ticket !== sequence) return;
      let method: Observation["camera"]["method"] = "Camera photograph";
      const frame = await jpeg(canvas);
      if (!original || original.size > MAX_PHOTO_BYTES) {
        method = "Camera frame";
        original = frame;
      }
      composition.separateFrame = method === "Camera photograph";
      if (ticket !== sequence) return;
      if (!original.size || original.size > MAX_PHOTO_BYTES)
        throw Error(
          "Photo exceeds 10 MB or is empty. Choose a lower-resolution camera setting.",
        );
      const preview = await previewImage(original);
      const width = preview.img.naturalWidth,
        height = preview.img.naturalHeight;
      URL.revokeObjectURL(preview.url);
      if (ticket !== sequence) return;
      const fov = cameraSettings.fieldOfView;
      const note: Observation = {
        id: crypto.randomUUID(),
        utc,
        sky,
        camera: {
          method,
          composition,
          width,
          height,
          fieldOfView: Number.isFinite(fov) ? fov! : null,
        },
        constellation: usableDirection(sky.orientation, Date.parse(utc))
          ? celestialRegion(utc, sky)
          : null,
        description: "",
        characteristics: "",
        assessment: "",
        state: "Draft",
      };
      await createDraft(
        note,
        original,
        composition.separateFrame ? frame : undefined,
      );
      if (ticket !== sequence) return;
      stopCamera();
      await review(note);
    } catch (e) {
      error(e);
    } finally {
      busy = false;
      if (ticket === sequence && stream) {
        shell.dataset.state = "ready";
        shutter.disabled = false;
      }
    }
  }
  const shutter = button("Capture observation", capture, error);
  shutter.className = "shutter";
  shutter.setAttribute("aria-label", "Capture observation");
  shutter.textContent = "";
  const close = button("Close camera", stopCamera, error);
  close.className = "exit-camera";
  close.setAttribute("aria-label", "Close camera");
  close.innerHTML = icon("x");
  const importer = button(
    "Import photograph",
    () => {
      stopCamera();
      photoOptions();
      const d = ui.content.querySelector("details");
      if (d) d.open = true;
    },
    error,
  );
  importer.className = "camera-import";
  importer.setAttribute("aria-label", "Import photograph");
  importer.innerHTML = icon("image");
  const opening = tag("p", "Opening camera…");
  opening.className = "camera-opening";
  opening.setAttribute("role", "status");
  controls.append(close, opening, zoomHost, shutter, importer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !controls.hidden) stopCamera();
  });
  async function openArchive() {
    stopCamera();
    const ticket = begin("Private observations");
    const notes = await listNotes();
    if (ticket !== page) return;
    const intro = tag(
      "p",
      "Original photographs and precise measurements stay in this browser. Clearing website data removes this archive.",
    );
    ui.content.append(intro);
    if (!notes.length) ui.content.append(tag("p", "No saved observations."));
    for (const note of notes.sort((a, b) => b.utc.localeCompare(a.utc))) {
      const b = button(
        new Date(note.utc).toLocaleString() + " · " + note.state,
        () => review(note),
        error,
      );
      b.className = "row";
      ui.content.append(b);
    }
  }
  async function review(note: Observation) {
    shell.dataset.state = "review";
    const ticket = begin("Observation");
    ui.panel.classList.add("photo-review");
    const blob = await getPhoto(note.id);
    if (ticket !== page) return;
    if (!blob) throw Error("The original photograph is unavailable.");
    const image = tag("img");
    previewUrl = URL.createObjectURL(blob);
    image.src = previewUrl;
    image.alt = "Original observation photograph";
    image.className = "observation-photo";
    const download = tag("a", "Download private original");
    download.href = previewUrl;
    download.download =
      "observation-" +
      note.id +
      ({ "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" }[
        blob.type
      ] ?? "");
    if (note.camera.composition?.separateFrame) {
      const frame = await getPhoto(note.id + "/frame");
      if (ticket !== page) return;
      if (frame) {
        frameUrl = URL.createObjectURL(frame);
        image.src = frameUrl;
        image.alt = "Recorded shutter composition";
      } else throw Error("The saved preview frame is unavailable.");
    }
    const comparison = photoReview(note, image);
    const later = textArea(note.laterContext ?? "", 300);
    const loc = note.sky.location,
      pose = note.sky.orientation;
    const desc = textArea(note.description, 2400),
      traits = textArea(note.characteristics, 300),
      assessment = textArea(note.assessment, 500),
      state = select(observationStates, note.state);
    async function save() {
      const next = {
        ...note,
        laterContext: later.value.trim(),
        description: desc.value.trim(),
        characteristics: traits.value.trim(),
        assessment: assessment.value.trim(),
        state: state.value as Observation["state"],
      };
      await updateNote(next);
      Object.assign(note, next);
    }
    const astro = tag("div");
    const investigate = button(
      "Compare celestial objects",
      () => {
        const candidates = investigateSky(note.utc, note.sky);
        astro.replaceChildren();
        if (!candidates.length) {
          astro.append(
            tag(
              "p",
              "Location and viewing direction are needed for a sky comparison.",
            ),
          );
          return;
        }
        astro.append(
          tag(
            "p",
            "Nearby in the recorded sky: " +
              candidates.map((c) => c.name).join(", ") +
              ". These are possible explanations.",
          ),
        );
        const list = tag("ul");
        for (const c of candidates)
          list.append(tag("li", c.name + " · " + c.degrees.toFixed(1) + "°"));
        const angles = tag("details");
        angles.append(tag("summary", "Angular distances"), list);
        astro.append(
          angles,
          tag(
            "p",
            "Historical aircraft review is manual. Record the source, time window and uncertainty in your assessment.",
          ),
        );
      },
      error,
    );
    const meta = tag("p");
    meta.className = "photo-meta";
    const describe = (site: string) => {
      meta.textContent = [
        new Date(note.utc).toUTCString(),
        site,
        note.constellation,
      ]
        .filter(Boolean)
        .join(" · ");
    };
    describe(loc ? "Observer location recorded" : "Location unavailable");
    const area = loc ?? note.sky.explorationLocation;
    if (area)
      void nearbyName(area)
        .then((name) =>
          describe(
            loc
              ? name
              : (area.source === "manual"
                  ? "Chosen area · "
                  : "Last reported area · ") + name,
          ),
        )
        .catch(() => {});
    ui.content.append(
      comparison,
      meta,
      details("Advanced details", {
        ...(note.camera.composition
          ? {
              Zoom:
                note.camera.composition.method +
                " · " +
                note.camera.composition.factor +
                "×",
              "Preview frame":
                note.camera.composition.frameWidth +
                " × " +
                note.camera.composition.frameHeight,
              "Displayed crop (fraction of frame)": Object.entries(
                note.camera.composition.crop,
              )
                .map(([k, v]) => k + " " + v.toFixed(3))
                .join(" · "),
              "Screen rotation":
                note.camera.composition.screenAngle === null
                  ? "Unavailable"
                  : note.camera.composition.screenAngle + "°",
              "Effective horizontal field":
                note.camera.composition.effectiveHorizontalFov === null
                  ? "Unavailable"
                  : note.camera.composition.effectiveHorizontalFov.toFixed(1) +
                    "°",
              "Focus / exposure": [
                note.camera.composition.focus ?? "Unavailable",
                note.camera.composition.exposure ?? "Unavailable",
              ].join(" / "),
              "Capture fix time": loc?.timestamp
                ? new Date(loc.timestamp).toISOString()
                : "Unavailable",
            }
          : {}),
        "Observation UTC": note.utc,
        ...(note.sky.explorationLocation
          ? {
              "Exploration location (context only)":
                note.sky.explorationLocation.source +
                " · ±" +
                (note.sky.explorationLocation.accuracyM ?? "unknown") +
                " m · " +
                (note.sky.explorationLocation.timestamp
                  ? new Date(
                      note.sky.explorationLocation.timestamp,
                    ).toISOString()
                  : "time unavailable"),
            }
          : {}),
        "Capture source":
          note.camera.method +
          " · " +
          note.camera.width +
          " × " +
          note.camera.height,
        "Observer location": loc
          ? loc.lat.toFixed(5) +
            "°, " +
            loc.lon.toFixed(5) +
            "° (" +
            loc.source +
            ")"
          : "Unavailable",
        "Location accuracy":
          loc?.accuracyM != null
            ? "±" + Math.round(loc.accuracyM) + " m"
            : "Unavailable",
        "Observer altitude":
          loc?.alt != null ? loc.alt.toFixed(0) + " m" : "Unavailable",
        "View orientation": pose
          ? [pose.heading, pose.pitch, pose.roll]
              .map((n) => n.toFixed(1) + "°")
              .join(" / ") +
            " (heading / pitch / roll, " +
            pose.source +
            ", " +
            pose.reference +
            ")"
          : "Unavailable",
        "Heading accuracy":
          pose?.accuracyDeg != null
            ? "±" + pose.accuracyDeg.toFixed(1) + "°"
            : "Unavailable",
        "Camera field of view":
          note.camera.fieldOfView === null
            ? "Unavailable"
            : note.camera.fieldOfView.toFixed(1) + "° (device reported)",
        "Estimated celestial region": note.constellation ?? "Unavailable",
      }),
      field("Private description", desc),
      field("Object characteristics", traits),
      field("Investigation state", state),
      field("Private assessment and evidence", assessment),
      investigate,
      astro,
    );
    const saveButton = button(
      "Save observation",
      async () => {
        if (state.value === "Draft") state.value = "Saved";
        await save();
        status.textContent = "Saved privately on this device.";
        const account = tag("a", "Account for public submissions");
        account.href = "#account";
        account.onclick = () => ui.panel.close();
        status.append(" ", account);
      },
      error,
    );
    saveButton.className = "primary";
    const investigation = tag("details");
    investigation.append(tag("summary", "Possible explanations"));
    for (const child of [
      traits.parentElement,
      state.parentElement,
      assessment.parentElement,
      investigate,
      astro,
    ])
      if (child) investigation.append(child);
    const measurements = Array.from(
      ui.content.querySelectorAll("details"),
    ).find(
      (d) => d.querySelector("summary")?.textContent === "Advanced details",
    );
    measurements?.append(download);
    if (!loc) {
      const group = tag("details");
      group.append(
        tag("summary", "Add missing location context"),
        field("Location recalled later (private)", later),
      );
      measurements?.append(group);
    }
    ui.content.append(saveButton);
    if (note.receipt)
      ui.content.append(tag("p", "Submitted for review · " + note.receipt));
    else
      ui.content.append(
        button(
          "Submit for review",
          async () => {
            await save();
            await publication(note, blob);
          },
          error,
        ),
      );
    ui.content.append(
      button(
        "Retake or replace",
        async () => {
          await save();
          photoOptions();
        },
        error,
      ),
      investigation,
      button("Private archive", openArchive, error),
      button(
        "Delete private observation",
        async () => {
          if (
            !window.confirm(
              "Delete this original photograph and private record from this browser?",
            )
          )
            return;
          await deleteDraft(note.id);
          await openArchive();
        },
        error,
      ),
    );
    if (measurements) ui.content.append(measurements);
  }
  function photoOptions() {
    const ticket = begin("Photograph an observation");
    const file = tag("input");
    file.type = "file";
    file.accept = "image/jpeg,image/png";
    const when = tag("input");
    when.type = "datetime-local";
    when.required = true;
    const cameraButton = button("Use rear camera", startCamera, error);
    cameraButton.className = "primary photo-action";
    cameraButton.insertAdjacentHTML("afterbegin", icon("camera"));
    const imported = tag("details"),
      summary = tag("summary", "Import a photograph");
    summary.insertAdjacentHTML("afterbegin", icon("image"));
    imported.append(summary);
    ui.content.append(cameraButton, imported);
    imported.append(
      field("Original JPEG or PNG · up to 10 MiB", file),
      field("Observation date and time (UTC)", when),
      tag(
        "p",
        "Use the original capture time in UTC. Embedded photo coordinates stay private.",
      ),
      button(
        "Review imported photograph",
        async () => {
          const blob = file.files?.[0],
            date = new Date(when.value + "Z");
          if (
            !blob ||
            !["image/jpeg", "image/png"].includes(blob.type) ||
            !blob.size ||
            blob.size > MAX_PHOTO_BYTES
          )
            throw Error("Choose a JPEG or PNG up to 10 MiB.");
          if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now())
            throw Error("Enter the observation time in UTC, in the past.");
          await validateStill(blob);
          const preview = await previewImage(blob);
          const note: Observation = {
            id: crypto.randomUUID(),
            utc: date.toISOString(),
            sky: { location: await photoLocation(blob), orientation: null },
            camera: {
              method: "Imported photograph",
              width: preview.img.naturalWidth,
              height: preview.img.naturalHeight,
              fieldOfView: null,
            },
            constellation: null,
            description: "",
            characteristics: "",
            assessment: "",
            state: "Draft",
          };
          URL.revokeObjectURL(preview.url);
          if (page !== ticket) return;
          await createDraft(note, blob);
          await review(note);
        },
        error,
      ),
    );
    ui.content.append(button("My private observations", openArchive, error));
  }
  async function publication(note: Observation, original: Blob) {
    const ticket = begin("Public submission preview");
    const clean = await derivative(original);
    if (ticket !== page) return;
    const img = tag("img");
    img.className = "observation-photo";
    img.alt = "Public photograph preview";
    previewUrl = URL.createObjectURL(clean);
    img.src = previewUrl;
    const draft = note.publicDraft;
    const suggestedRegion =
      draft?.region ??
      (await geographicRegion(note.sky.location).catch(() => null));
    if (ticket !== page) return;
    const region = select(
        ["", ...regions],
        suggestedRegion ?? "Location withheld",
      ),
      desc = textArea(draft?.description ?? "", 1200),
      chars = textArea(draft?.characteristics ?? "", 300),
      assess = textArea(draft?.assessment ?? "", 500);
    const quality = select(
      ["Unassessed", "Low", "Moderate", "High"],
      draft?.quality ?? "Unassessed",
    );
    const consent = tag("input");
    consent.type = "checkbox";
    const shareTime = tag("input");
    shareTime.type = "checkbox";
    const day = note.utc.slice(0, 10),
      block = publicBlock(note.utc);
    shareTime.checked = draft?.shareTime ?? false;
    const form = tag("form");
    region.required = true;

    consent.required = true;
    form.append(
      img,
      tag(
        "p",
        "Only the preview image and the fields below will be sent. Check visible landmarks, faces, signs and your public wording before sharing.",
      ),
      details("Public observation details", {
        "Observation date (UTC)": day,
        "Estimated constellation": note.constellation ?? "Unavailable",
      }),
      field("Approximate observer region", region),
      field("Public description", desc),
      field("Public object characteristics (optional)", chars),
      field("Public identification assessment (optional)", assess),
      field("Evidence quality", quality),
      field("Include broad observation time (" + block + " UTC)", shareTime),

      field(
        "I approve this image and these fields for public display after moderator review.",
        consent,
      ),
    );
    const evidence = tag("p");
    let comparison = 0;
    const updateEvidence = async () => {
      const version = ++comparison;
      const check = await regionCheck(note.sky.location, region.value).catch(
        () => "Unavailable",
      );
      if (version === comparison)
        evidence.textContent =
          note.camera.method + " · Location consistency: " + check;
    };
    region.addEventListener("change", () => void updateEvidence());
    void updateEvidence();
    form.append(evidence);
    if (note.description)
      form.append(
        button(
          "Use private description in public preview",
          () => {
            desc.value = note.description.slice(0, 1200);
          },
          error,
        ),
      );
    async function authenticate() {
      note.publicDraft = {
        region: region.value,
        description: desc.value,
        characteristics: chars.value,
        assessment: assess.value,
        quality: quality.value,
        shareTime: shareTime.checked,
      };
      await updateNote(note);
      setPendingDraft(note.id);
      ui.panel.close();
      location.hash = "account";
    }
    const publish = tag("button", "Submit for moderation");
    publish.type = "submit";
    publish.className = "primary";
    form.append(
      publish,
      button("Back to private review", () => review(note), error),
    );
    const extra = tag("details");
    extra.append(tag("summary", "Optional sharing details"));
    for (const input of [chars, assess, quality, shareTime])
      if (input.parentElement) extra.append(input.parentElement);
    form.insertBefore(extra, consent.parentElement);
    ui.content.append(form);
    publish.disabled = true;
    const role = await currentSession().catch(() => null);
    if (ticket !== page) return;
    if (role?.role === "guest") {
      consent.required = false;
      consent.parentElement!.hidden = true;
      publish.textContent = "Sign in to submit";
    }
    publish.disabled = false;
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (publish.disabled || !form.reportValidity()) return;
      publish.disabled = true;
      try {
        const session = await fetch("/api/alpha/session");
        if (!session.ok)
          throw Error("Account service unavailable. Your draft is saved.");
        if ((await session.json()).role === "guest") {
          await authenticate();
          return;
        }
        consent.required = true;
        consent.parentElement!.hidden = false;
        if (!consent.checked) throw Error("Confirm the publication preview.");
        const result = await api(
          "submissions",
          {
            photo: await encode(clean),
            consent: true,
            publication: {
              day,
              method: note.camera.method,
              regionCheck: await regionCheck(
                note.sky.location,
                region.value,
              ).catch(() => "Unavailable"),
              region: region.value,
              constellation: note.constellation ?? "Unknown",
              description: desc.value.trim(),
              characteristics: chars.value.trim(),
              assessment: assess.value.trim(),
              quality: quality.value,
              timeBlock: shareTime.checked ? block : "",
            },
          },
          note.id,
        );
        if (typeof result.id !== "string" || !result.id)
          throw Error("Server did not return a submission receipt.");
        note.receipt = result.id;
        delete note.publicDraft;
        await updateNote(note);
        if (ticket === page) {
          await review(note);
          status.textContent = "Submitted for moderator review.";
        }
      } catch (e) {
        if (ticket === page) error(e);
      } finally {
        publish.disabled = false;
      }
    };
  }
  return {
    async resumeSubmission() {
      const id = pendingDraft();
      if (!id) return;
      const note = (await listNotes()).find((n) => n.id === id),
        blob = await getPhoto(id);
      if (note && blob && !note.receipt) {
        await publication(note, blob);
      }
      setPendingDraft(null);
    },
    photoOptions,
    startCamera,
    stopCamera,
    capture,
    openArchive: () => openArchive().catch(error),
    isActive: () => stream !== null,
  };
}
