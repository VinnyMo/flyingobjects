import { locationState } from "./location";
import { findCities, cityName } from "./places";
import { icon } from "./icons";
export function locationView(
  panel: HTMLDialogElement,
  content: HTMLElement,
  initial: boolean,
  openCamera: () => void,
) {
  panel.classList.toggle("welcome", initial);
  const done = () => panel.close();
  content.innerHTML =
    (initial
      ? '<div class="welcome-id"><img src="/orbit.svg" alt=""><h1>Flying Objects</h1><p>Observe. Document. Discover.</p></div>'
      : "") +
    '<div class="location-actions"><p class="invitation">Explore the sky above you.</p><button id="acquire" class="primary">' +
    icon("map-pin") +
    'Use my location</button><button id="picker" class="quiet">Choose a city</button><p id="loc-status" role="status"></p><section id="city-picker" hidden><label>City or state<input type="search" placeholder="Search cities and states" autocomplete="off"></label><div id="city-results" aria-live="polite"></div></section></div>' +
    '<details id="manual-location"><summary>Advanced location settings</summary><form><label>Latitude<input name="lat" type="number" required min="-90" max="90" step="any"></label><label>Longitude<input name="lon" type="number" required min="-180" max="180" step="any"></label><label>Altitude in meters (optional)<input name="alt" type="number" step="any"></label><button>Use this location</button></form></details>' +
    (initial
      ? '<button class="quiet" id="skip-location">Continue without location</button><button class="quiet" id="quick-camera">Open camera</button><p class="welcome-foot">No account required to explore.</p>'
      : "");
  const $ = <T extends HTMLElement>(s: string) => content.querySelector<T>(s)!;
  const acquire = $<HTMLButtonElement>("#acquire"),
    msg = $("#loc-status"),
    picker = $("#city-picker"),
    input = $<HTMLInputElement>("input[type=search]"),
    results = $("#city-results");
  $("#manual-location").hidden = initial;
  function openPicker() {
    $("#manual-location").hidden = initial;
    picker.hidden = false;
    content.classList.add("choosing");
    input.focus();
  }
  $("#picker").onclick = openPicker;
  input.oninput = async () => {
    const q = input.value;
    results.replaceChildren();
    if (q.trim().length < 2) return;
    try {
      const list = await findCities(q);
      if (q !== input.value) return;
      results.replaceChildren();
      for (const c of list) {
        const b = document.createElement("button");
        b.textContent = cityName(c);
        b.onclick = () => {
          locationState.manual(c.lat, c.lon, null);
          done();
        };
        results.append(b);
      }
      if (!list.length)
        results.textContent = "No matching cities. Try another city or state.";
    } catch (e) {
      results.textContent = (e as Error).message;
    }
  };
  acquire.onclick = async () => {
    acquire.disabled = true;
    msg.textContent = "Finding your location…";
    try {
      await locationState.acquire();
      if (acquire.isConnected) done();
    } catch (e) {
      msg.textContent = (e as Error).message;
      acquire.textContent = "Retry location";
      openPicker();
    } finally {
      acquire.disabled = false;
    }
  };
  if (initial) {
    $("#quick-camera").onclick = openCamera;
    $("#skip-location").onclick = done;
  }
  const diagnostics = document.createElement("details");
  diagnostics.innerHTML = "<summary>Location diagnostics</summary><p></p>";
  const refresh = async () => {
    if (!diagnostics.open) return;
    let permission = "Not reported";
    try {
      permission = (await navigator.permissions.query({ name: "geolocation" }))
        .state;
    } catch {
      /* Safari versions vary */
    }
    const d = locationState.diagnostics,
      v = locationState.current;
    diagnostics.querySelector("p")!.textContent = [
      locationState.status,
      "Secure connection " + (isSecureContext ? "yes" : "no"),
      "Geolocation " + (navigator.geolocation ? "available" : "unavailable"),
      "Permission " + permission,
      "Last error " + (d.lastError ?? "none"),
      "Duration " +
        (d.duration === null
          ? "unknown"
          : Math.round(d.duration / 1000) + " s"),
      v
        ? "Source " +
          v.source +
          " · fix age " +
          Math.max(0, Math.round((Date.now() - v.timestamp) / 1000)) +
          " s · accuracy " +
          (v.accuracyM === null ? "unknown" : Math.round(v.accuracyM) + " m")
        : "No stored fix",
    ].join(" · ");
  };
  diagnostics.ontoggle = refresh;
  $("#manual-location").append(diagnostics);
  const form = content.querySelector("form");
  if (form) {
    const v = locationState.current;
    if (v)
      for (const k of ["lat", "lon", "alt"] as const)
        (form.elements.namedItem(k) as HTMLInputElement).value = String(
          v[k] ?? "",
        );
    form.onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(form);
      locationState.manual(
        Number(data.get("lat")),
        Number(data.get("lon")),
        data.get("alt") ? Number(data.get("alt")) : null,
      );
      done();
    };
  }
}
