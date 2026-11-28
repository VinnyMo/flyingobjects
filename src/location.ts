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
        v.accuracyM <= 5000)) &&
    Number.isFinite(v.timestamp) &&
    v.timestamp <= now + 5000 &&
    (v.source === "manual" ||
      (v.source === "device" && now - v.timestamp <= 24 * 60 * minute))
  );
}
let value: ObserverLocation | null = null;
try {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  if (validLocation(saved)) value = saved;
  else localStorage.removeItem(key);
} catch {
  /* Storage is optional. */
}
const changes = new EventTarget();
let pending: Promise<void> | undefined,
  generation = 0;
export const locationState = {
  get current() {
    return validLocation(value) ? value : null;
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
    save(next);
  },
  clear() {
    generation++;
    value = null;
    try {
      localStorage.removeItem(key);
    } catch {
      /* optional */
    }
    changes.dispatchEvent(new Event("change"));
  },
  acquire() {
    if (pending) return pending;
    const ticket = ++generation;
    pending = fix(false)
      .catch((e) => {
        if (e.code === 1 || !navigator.geolocation) throw e;
        return fix(true);
      })
      .then((p) => {
        if (ticket !== generation) return;
        save(p);
        if (p.accuracyM! > 150 || Date.now() - p.timestamp > minute)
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
      .finally(() => {
        pending = undefined;
      });
    return pending;
  },
};
function save(v: ObserverLocation) {
  value = v;
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* optional */
  }
  changes.dispatchEvent(new Event("change"));
}
function fix(high: boolean): Promise<ObserverLocation> {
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
        if (!validLocation(loc) || Date.now() - loc.timestamp > 5 * minute)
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
                ? "Location access is off. Enter your location or allow access in browser settings."
                : "Could not find your location. Try again or enter it manually.",
            ),
            { code: error.code },
          ),
        ),
      {
        maximumAge: high ? 0 : 5 * minute,
        enableHighAccuracy: high,
        timeout: high ? 12000 : 5000,
      },
    );
  });
}
export function surveyCell(lat: number, lon: number) {
  return (
    "cell-" + Math.round((lat + 90) * 2) + "-" + Math.round((lon + 180) * 2)
  );
}
