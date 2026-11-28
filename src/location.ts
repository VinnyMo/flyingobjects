export type ObserverLocation = {
  lat: number;
  lon: number;
  alt: number | null;
  accuracyM: number | null;
  timestamp: number;
  source: "device" | "manual";
};
const key = "observer-location-v1",
  minute = 60000;
export function validLocation(v: ObserverLocation | null, now = Date.now()) {
  return (
    !!v &&
    Number.isFinite(v.lat) &&
    Math.abs(v.lat) <= 90 &&
    Number.isFinite(v.lon) &&
    Math.abs(v.lon) <= 180 &&
    (v.alt === null || Number.isFinite(v.alt)) &&
    (v.accuracyM === null ||
      (Number.isFinite(v.accuracyM) &&
        v.accuracyM >= 0 &&
        v.accuracyM <= 100000)) &&
    Number.isFinite(v.timestamp) &&
    v.timestamp <= now + 5000 &&
    (v.source === "manual" ||
      (v.source === "device" && now - v.timestamp <= 24 * 60 * minute))
  );
}
let value: ObserverLocation | null = null;
let resumeDevice = false;
try {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  resumeDevice =
    saved?.source === "device" ||
    localStorage.getItem("resume-device-location") === "yes";
  if (validLocation(saved)) value = saved;
  else localStorage.removeItem(key);
} catch {
  /* Storage is optional. */
}
const changes = new EventTarget();
let pending: Promise<void> | undefined,
  generation = 0;
type Attempt =
  | "Finding location"
  | "Location permission denied"
  | "Location acquisition timed out"
  | "Location unavailable";
let attempt: Attempt | null = null,
  lastError: number | null = null,
  duration: number | null = null;
function announce() {
  changes.dispatchEvent(new Event("change"));
}
export function evidenceFix(v: ObserverLocation | null, now = Date.now()) {
  return v &&
    v.source === "device" &&
    validLocation(v, now) &&
    now - v.timestamp <= 300000 &&
    v.accuracyM !== null &&
    v.accuracyM <= 1000
    ? v
    : null;
}
export function locationLabel(v: ObserverLocation | null, now = Date.now()) {
  if (!v) return "Location unavailable";
  if (v.source === "manual") return "Manual location";
  if (now - v.timestamp > 300000) return "Last known location";
  return v.accuracyM === null || v.accuracyM > 1000
    ? "Approximate location"
    : "Location available";
}
export const locationState = {
  get automatic() {
    return resumeDevice;
  },
  get current() {
    return validLocation(value) ? value : null;
  },
  get status() {
    return attempt ?? locationLabel(this.current);
  },
  get diagnostics() {
    return { lastError, duration };
  },
  subscribe(fn: () => void) {
    changes.addEventListener("change", fn);
    return () => changes.removeEventListener("change", fn);
  },
  manual(lat: number, lon: number, alt: number | null) {
    const next: ObserverLocation = {
      lat,
      lon,
      alt,
      accuracyM: null,
      timestamp: Date.now(),
      source: "manual",
    };
    if (!validLocation(next))
      throw Error("Enter a valid latitude and longitude.");
    generation++;
    attempt = null;
    lastError = null;
    pending = undefined;
    save(next);
  },
  clear() {
    generation++;
    attempt = null;
    lastError = null;
    pending = undefined;
    value = null;
    resumeDevice = false;
    try {
      localStorage.removeItem("resume-device-location");
      localStorage.removeItem(key);
    } catch {
      /* optional */
    }
    changes.dispatchEvent(new Event("change"));
  },
  acquire(fresh = false) {
    if (pending) return pending;
    const ticket = ++generation;
    const start = Date.now();
    attempt = "Finding location";
    lastError = null;
    announce();
    pending = fix(false, fresh)
      .catch((e) => {
        if (
          ticket !== generation ||
          e.code === 1 ||
          !navigator.geolocation ||
          (typeof document !== "undefined" && document.hidden)
        )
          throw e;
        return fix(true);
      })
      .then((p) => {
        if (ticket !== generation) return;
        duration = Date.now() - start;
        attempt = null;
        save(p);
        if (
          (typeof document === "undefined" || !document.hidden) &&
          (p.accuracyM! > 150 || Date.now() - p.timestamp > minute)
        )
          void fix(true)
            .then((better) => {
              if (
                ticket === generation &&
                better.timestamp >= p.timestamp &&
                (better.accuracyM! < p.accuracyM! ||
                  Date.now() - p.timestamp > minute)
              )
                save(better);
            })
            .catch(() => {});
      })
      .catch((e) => {
        if (ticket === generation) {
          duration = Date.now() - start;
          lastError = e.code ?? null;
          attempt =
            e.code === 1
              ? "Location permission denied"
              : e.code === 3
                ? "Location acquisition timed out"
                : "Location unavailable";
          announce();
        }
        throw e;
      })
      .finally(() => {
        if (ticket === generation) pending = undefined;
      });
    return pending;
  },
};
function save(v: ObserverLocation) {
  value = v;
  resumeDevice = v.source === "device";
  try {
    if (resumeDevice) localStorage.setItem("resume-device-location", "yes");
    else localStorage.removeItem("resume-device-location");
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* optional */
  }
  changes.dispatchEvent(new Event("change"));
}
function fix(high: boolean, fresh = false): Promise<ObserverLocation> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation)
      return reject(
        Error("Location is unavailable. Enter a location instead."),
      );
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const loc: ObserverLocation = {
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          alt: p.coords.altitude,
          accuracyM: p.coords.accuracy,
          timestamp: p.timestamp,
          source: "device",
        };
        if (!validLocation(loc) || Date.now() - loc.timestamp > 30 * minute)
          return reject(
            Error(
              "Location is too old or uncertain. Try again or enter it manually.",
            ),
          );
        resolve(loc);
      },
      (error) =>
        reject(
          Object.assign(
            Error(
              error.code === 1
                ? "Location access is off. On iPhone, check Settings → Privacy & Security → Location Services → Safari Websites. In Safari, open the page menu → Website Settings → Location. You can also choose a city."
                : error.code === 3
                  ? "Finding your location timed out. Try again near a window or choose a city."
                  : "Your device could not get a position. Check Location Services, retry outdoors, or choose a city.",
            ),
            { code: error.code },
          ),
        ),
      {
        maximumAge: high || fresh ? 0 : 15 * minute,
        enableHighAccuracy: high,
        timeout: high ? 25000 : 10000,
      },
    );
  });
}
export function surveyCell(lat: number, lon: number) {
  return (
    "cell-" + Math.round((lat + 90) * 2) + "-" + Math.round((lon + 180) * 2)
  );
}
