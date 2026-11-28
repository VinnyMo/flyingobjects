import {
  AstroTime,
  Body,
  Constellation,
  Equator,
  EquatorFromVector,
  Observer,
  RotateVector,
  Rotation_HOR_EQJ,
  Vector,
} from "astronomy-engine";
import stars from "./catalog/stars.json" with { type: "json" };

export type CaptureSky = {
  explorationLocation?: CaptureSky["location"];
  location: {
    timestamp?: number;
    lat: number;
    lon: number;
    alt: number | null;
    accuracyM: number | null;
    source: "device" | "manual" | "photo metadata";
  } | null;
  orientation: {
    timestamp?: number;
    heading: number;
    pitch: number;
    roll: number;
    accuracyDeg: number | null;
    source: "device" | "manual";
    reference: string;
  } | null;
};
export const observationStates = [
  "Draft",
  "Saved",
  "Awaiting investigation",
  "Possibly identified",
  "Identified",
  "Unidentified",
  "Insufficient evidence",
] as const;
export type Observation = {
  id: string;
  utc: string;
  sky: CaptureSky;
  camera: {
    method: "Camera photograph" | "Camera frame" | "Imported photograph";
    width: number;
    height: number;
    fieldOfView: number | null;
    composition?: {
      frameWidth: number;
      frameHeight: number;
      viewportWidth: number;
      viewportHeight: number;
      screenAngle: number | null;
      crop: { x: number; y: number; width: number; height: number };
      separateFrame: boolean;
      method: "camera" | "digital";
      factor: number;
      hardwareZoom: number | null;
      zoomRange: { min: number; max: number; step?: number } | null;
      horizontalFov: number | null;
      effectiveHorizontalFov: number | null;
      facing: string | null;
      focus: string | null;
      exposure: string | null;
    };
  };
  constellation: string | null;
  description: string;
  characteristics: string;
  assessment: string;
  state: (typeof observationStates)[number];
  laterContext?: string;
  receipt?: string;
  publicDraft?: {
    region: string;
    description: string;
    characteristics: string;
    assessment: string;
    quality: string;
    shareTime: boolean;
  };
};
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

function viewDirection(utc: string, sky: CaptureSky) {
  if (!sky.location || !sky.orientation) return null;
  const time = new AstroTime(new Date(utc));
  const eye = new Observer(
    sky.location.lat,
    sky.location.lon,
    sky.location.alt ?? 0,
  );
  const az = (sky.orientation.heading * Math.PI) / 180,
    alt = (sky.orientation.pitch * Math.PI) / 180;
  // Astronomy Engine uses north, west and up for horizontal vectors.
  const direction = new Vector(
    Math.cos(az) * Math.cos(alt),
    -Math.sin(az) * Math.cos(alt),
    Math.sin(alt),
    time,
  );
  const vector = RotateVector(Rotation_HOR_EQJ(time, eye), direction);
  return { time, eye, vector };
}

export function celestialRegion(utc: string, sky: CaptureSky): string | null {
  const view = viewDirection(utc, sky);
  if (!view) return null;
  const eq = EquatorFromVector(view.vector);
  return Constellation(eq.ra, eq.dec).name.replace(/^Antila$/, "Antlia");
}

export function investigateSky(utc: string, sky: CaptureSky) {
  const view = viewDirection(utc, sky);
  if (!view) return [];
  const { time, eye, vector } = view;
  const candidates: { name: string; degrees: number }[] = [];
  function compare(name: string, x: number, y: number, z: number) {
    const cosine =
      (x * vector.x + y * vector.y + z * vector.z) / Math.hypot(x, y, z);
    const degrees =
      (Math.acos(Math.min(1, Math.max(-1, cosine))) * 180) / Math.PI;
    candidates.push({ name, degrees });
  }
  for (const body of [
    Body.Sun,
    Body.Moon,
    Body.Mercury,
    Body.Venus,
    Body.Mars,
    Body.Jupiter,
    Body.Saturn,
    Body.Uranus,
    Body.Neptune,
  ]) {
    const v = Equator(body, time, eye, false, true).vec;
    compare(body, v.x, v.y, v.z);
  }
  for (const [longitude, latitude, magnitude, name] of stars) {
    if (!name || Number(magnitude) > 2) continue;
    const a = (Number(longitude) * Math.PI) / 180,
      d = (Number(latitude) * Math.PI) / 180;
    compare(
      String(name),
      Math.cos(a) * Math.cos(d),
      Math.sin(a) * Math.cos(d),
      Math.sin(d),
    );
  }
  return candidates.sort((a, b) => a.degrees - b.degrees).slice(0, 3);
}

let opening: Promise<IDBDatabase> | undefined;
function database() {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("flyingobjects-private-observations", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("notes", { keyPath: "id" });
      req.result.createObjectStore("photos");
    };
    req.onerror = () => {
      opening = undefined;
      reject(req.error);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
  });
  return opening;
}
async function read<T>(
  store: string,
  query: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const req = query(db.transaction(store, "readonly").objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function write(fn: (tx: IDBTransaction) => void) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["notes", "photos"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(
        tx.error ?? new Error("The browser could not save this observation."),
      );
    fn(tx);
  });
}
export async function createDraft(
  note: Observation,
  original: Blob,
  frame?: Blob,
) {
  if (!original.size || original.size > MAX_PHOTO_BYTES)
    throw Error("The original exceeds the 10 MB limit or is empty.");
  await write((tx) => {
    tx.objectStore("notes").add(note);
    tx.objectStore("photos").add(original, note.id);
    if (frame) tx.objectStore("photos").add(frame, note.id + "/frame");
  });
}
export async function updateNote(note: Observation) {
  await write((tx) => {
    const store = tx.objectStore("notes");
    const req = store.get(note.id);
    req.onsuccess = () => {
      if (!req.result) {
        tx.abort();
        return;
      }
      store.put({ ...note, receipt: note.receipt ?? req.result.receipt });
    };
  });
}
export const listNotes = () => read<Observation[]>("notes", (s) => s.getAll());
export const getPhoto = (id: string) =>
  read<Blob | undefined>("photos", (s) => s.get(id));
export async function deleteDraft(id: string) {
  await write((tx) => {
    tx.objectStore("notes").delete(id);
    tx.objectStore("photos").delete(id);
    tx.objectStore("photos").delete(id + "/frame");
  });
}
