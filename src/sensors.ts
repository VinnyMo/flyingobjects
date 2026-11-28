const radians = Math.PI / 180;
const degrees = 1 / radians;
const wrap = (angle: number) => ((angle % 360) + 360) % 360;

/**
 * Rotate the rear-facing view axis and screen right/up into East-North-Up
 * with the W3C intrinsic Z-X'-Y'' angles. Screen rotation acts in the device
 * plane, so it affects roll while the viewing direction stays fixed.
 */
export function devicePose(
  alpha: number,
  beta: number,
  gamma: number,
  screenAngle: number,
) {
  const a = alpha * radians,
    b = beta * radians,
    g = gamma * radians;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b);
  const cg = Math.cos(g),
    sg = Math.sin(g);
  const east = -ca * sg - sa * sb * cg;
  const north = -sa * sg + ca * sb * cg;
  const up = -cb * cg;
  const s = screenAngle * radians;
  const rightUp = -Math.cos(s) * cb * sg - Math.sin(s) * sb;
  const topUp = -Math.sin(s) * cb * sg + Math.cos(s) * sb;
  // At zenith/nadir the horizon is invisible and azimuth is degenerate.
  // Choose a level basis using the horizontal screen-right vector.
  const vertical = Math.hypot(east, north) < 1e-8;
  const rightEast =
    Math.cos(s) * (ca * cg - sa * sb * sg) + Math.sin(s) * sa * cb;
  const rightNorth =
    Math.cos(s) * (sa * cg + ca * sb * sg) - Math.sin(s) * ca * cb;
  return {
    heading: wrap(
      (vertical
        ? Math.atan2(-rightNorth, rightEast)
        : Math.atan2(east, north)) * degrees,
    ),
    pitch: Math.atan2(up, Math.hypot(east, north)) * degrees,
    roll: vertical ? 0 : Math.atan2(-rightUp, topUp) * degrees,
  };
}

type SafariReading = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
};
type SensorClass = {
  requestPermission?: (absolute?: boolean) => Promise<string>;
};

export function enableSensors(
  onPose: (
    heading: number,
    pitch: number,
    roll: number,
    accuracy: number | null,
    reference: string,
  ) => void,
  onLocation: (
    lat: number,
    lon: number,
    alt: number | null,
    accuracy: number,
    timestamp: number,
  ) => void,
  onStatus: (message: string) => void,
): () => void {
  if (!window.isSecureContext) {
    onStatus("Sensors require HTTPS. Manual controls are available.");
    return () => {};
  }

  let active = true;
  let locationMessage = "Locating…",
    poseMessage = "Waiting for orientation…",
    lastMessage = "";
  let watch: number | undefined,
    locationTimer: number | undefined,
    poseTimer: number | undefined;
  let lastReading: SafariReading | undefined,
    magneticOffset: number | undefined;
  let absoluteAt = -Infinity;

  function announce() {
    const message = [poseMessage, locationMessage].join(" · ");
    if (active && message !== lastMessage) onStatus(message);
    lastMessage = message;
  }
  function render() {
    const event = lastReading;
    if (
      !active ||
      !event ||
      event.alpha == null ||
      event.beta == null ||
      event.gamma == null
    )
      return;
    const screenAngle =
      screen.orientation?.angle ?? (Number(window.orientation) || 0);
    const pose = devicePose(event.alpha, event.beta, event.gamma, screenAngle);
    let heading = pose.heading;
    if (event.absolute || event.type === "deviceorientationabsolute") {
      poseMessage =
        "Earth-referenced orientation. Check alignment with true north.";
    } else if (event.webkitCompassHeading !== undefined) {
      const compass = event.webkitCompassHeading;
      const accuracy = event.webkitCompassAccuracy;
      const reliable =
        Number.isFinite(compass) &&
        compass >= 0 &&
        compass < 360 &&
        (accuracy === undefined || (accuracy >= 0 && accuracy <= 25));
      // Apple references the native top edge. Acquire yaw with the phone flat,
      // where that edge and the gyroscope's heading have the same azimuth.
      if (reliable && Math.abs(event.beta) < 12 && Math.abs(event.gamma) < 12) {
        magneticOffset = wrap(compass + event.alpha);
      }
      heading = wrap(heading + (magneticOffset ?? 0));
      poseMessage = !reliable
        ? "Compass uncertain. Check manual alignment."
        : magneticOffset === undefined
          ? "Relative heading. Hold phone flat to acquire magnetic north."
          : "Magnetic heading. Align with true north for bearings.";
    } else {
      poseMessage = "Relative heading. Align with a known true bearing.";
    }
    onPose(
      heading,
      pose.pitch,
      pose.roll,
      event.webkitCompassAccuracy != null && event.webkitCompassAccuracy >= 0
        ? event.webkitCompassAccuracy
        : null,
      poseMessage,
    );
    announce();
  }
  function reading(raw: Event) {
    if (!active) return;
    const event = raw as SafariReading;
    if (![event.alpha, event.beta, event.gamma].every(Number.isFinite)) return;
    if (event.absolute || event.type === "deviceorientationabsolute")
      absoluteAt = performance.now();
    else if (performance.now() - absoluteAt < 1500) return;
    lastReading = event;
    window.clearTimeout(poseTimer);
    render();
  }
  function listen(permission: string) {
    if (!active) return;
    if (permission !== "granted") {
      poseMessage = "Orientation denied. Drag to look around.";
      announce();
      return;
    }
    window.addEventListener("deviceorientationabsolute", reading);
    window.addEventListener("deviceorientation", reading);
    screen.orientation?.addEventListener("change", render);
    window.addEventListener("orientationchange", render);
    poseTimer = window.setTimeout(() => {
      poseMessage = "No orientation readings. Drag to look around.";
      announce();
    }, 5000);
  }
  const sensor: SensorClass | undefined = (
    window as Window & { DeviceOrientationEvent?: SensorClass }
  ).DeviceOrientationEvent;
  try {
    // Safari consumes transient activation. Call synchronously before any await.
    if (sensor?.requestPermission)
      void sensor.requestPermission(true).then(listen, () => listen("denied"));
    else if (sensor) listen("granted");
    else poseMessage = "Orientation unavailable. Drag to look around.";
  } catch {
    listen("denied");
  }

  try {
    if (!navigator.geolocation)
      locationMessage = "Location unavailable. Use manual location.";
    else
      watch = navigator.geolocation.watchPosition(
        (position) => {
          if (!active) return;
          const age = Date.now() - position.timestamp;
          const { latitude, longitude, altitude, accuracy } = position.coords;
          if (!Number.isFinite(age) || age < -5000 || age > 60_000) {
            locationMessage = "Location reading expired. Use manual location.";
          } else if (
            ![latitude, longitude, accuracy].every(Number.isFinite) ||
            Math.abs(latitude) > 90 ||
            Math.abs(longitude) > 180 ||
            accuracy < 0 ||
            accuracy > 5000
          ) {
            locationMessage = "Location too uncertain. Use manual location.";
          } else {
            onLocation(
              latitude,
              longitude,
              Number.isFinite(altitude) ? altitude : null,
              accuracy,
              position.timestamp,
            );
            locationMessage = `Location ±${Math.round(accuracy)} m`;
            window.clearTimeout(locationTimer);
            locationTimer = window.setTimeout(
              () => {
                locationMessage = "Last location is over one minute old.";
                announce();
              },
              60_000 - Math.max(0, age),
            );
          }
          announce();
        },
        (error) => {
          window.clearTimeout(locationTimer);
          locationMessage =
            error.code === 1
              ? "Location denied. Use manual location."
              : "Location unavailable. Use manual location.";
          announce();
        },
        { maximumAge: 15_000, timeout: 15_000, enableHighAccuracy: true },
      );
  } catch {
    locationMessage = "Location unavailable. Use manual location.";
  }
  announce();
  return () => {
    active = false;
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    window.clearTimeout(poseTimer);
    window.clearTimeout(locationTimer);
    window.removeEventListener("deviceorientationabsolute", reading);
    window.removeEventListener("deviceorientation", reading);
    screen.orientation?.removeEventListener("change", render);
    window.removeEventListener("orientationchange", render);
  };
}
