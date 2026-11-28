import { browserFix, surveyCell } from "./location";
const areas = {
  columbus: "Columbus, Ohio",
  "des-moines": "Des Moines, Iowa",
  "new-york": "New York City",
  phoenix: "Phoenix, Arizona",
  "nebraska-sandhills": "Nebraska Sandhills",
  "central-rockies": "Colorado Rockies",
};
const messages: Record<string, string> = {
  live: "Live",
  delayed: "Delayed snapshot",
  empty: "No aircraft returned",
  "key-missing": "Provider key not configured",
  "rate-limited": "Provider request budget limited",
  "access-denied": "Provider access denied",
  unavailable: "Provider temporarily unavailable",
};
export function regionalView(
  content: HTMLElement,
  dialog?: HTMLDialogElement,
  observer?: { lat: number; lon: number },
) {
  const selector = document.createElement("select"),
    label = document.createElement("label");
  label.textContent = "Aircraft survey area";
  const local = document.createElement("button");
  local.textContent = "Use my location";
  selector.add(new Option("Choose an area", ""));
  function chooseCell(lat: number, lon: number) {
    const id = surveyCell(lat, lon);
    for (const opt of [...selector.options])
      if (opt.value.startsWith("cell-")) opt.remove();
    selector.add(
      new Option(
        "Local area · survey centered at " +
          Math.round(lat * 2) / 2 +
          "°, " +
          Math.round(lon * 2) / 2 +
          "°",
        id,
      ),
    );
    selector.value = id;
  }
  for (const [id, name] of Object.entries(areas))
    selector.add(new Option(name, id));
  label.append(selector);
  const status = document.createElement("p"),
    stats = document.createElement("dl"),
    credit = document.createElement("p");
  status.setAttribute("role", "status");
  credit.innerHTML =
    'Regional counts derived from <a href="https://flyitalyadsb.com/">FlyItalyADSB</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>';
  const note = document.createElement("p");
  note.textContent =
    "Nearby aircraft counts use a shared half-degree grid. Only the grid cell is sent.";
  content.replaceChildren(local, label, note, status, stats, credit);
  if (observer) chooseCell(observer.lat, observer.lon);
  let selection = 0;
  local.onclick = async () => {
    const request = ++selection;
    local.disabled = true;
    try {
      const fix = await browserFix();
      if (request !== selection || !selector.isConnected) return;
      chooseCell(fix.coords.latitude, fix.coords.longitude);
      stats.replaceChildren();
      await refresh();
    } catch (e) {
      status.textContent = (e as Error).message;
    } finally {
      local.disabled = false;
    }
  };
  let timer = 0,
    current: AbortController | undefined;
  function stop() {
    clearTimeout(timer);
    current?.abort();
  }
  async function refresh() {
    stop();
    if (!selector.value) {
      status.textContent = "Choose your location or a survey area.";
      return;
    }
    if (document.hidden || (dialog && !dialog.open) || !selector.isConnected)
      return;
    const task = new AbortController();
    current = task;
    try {
      const r = await fetch("/api/regions/" + selector.value, {
        signal: task.signal,
      });
      if (!r.ok) throw Error();
      const data = await r.json();
      if (task.signal.aborted) return;
      status.textContent =
        (messages[data.status] ?? messages.unavailable) +
        (data.stale ? " · showing last snapshot" : "");
      stats.replaceChildren();
      if (Number.isFinite(data.snapshot)) {
        for (const [k, v] of Object.entries({
          Snapshot: new Date(data.snapshot * 1000).toLocaleTimeString(),
          "Airborne within 50 mi": data.airborneWithin50Mi,
          "Valid positions within 100 km": data.validPositions,
          "Records within 100 km": data.records,
        })) {
          const dt = document.createElement("dt"),
            dd = document.createElement("dd");
          dt.textContent = k;
          dd.textContent = String(v);
          stats.append(dt, dd);
        }
      }
    } catch {
      if (!task.signal.aborted) {
        status.textContent = messages.unavailable;
        stats.replaceChildren();
      }
    } finally {
      if (!task.signal.aborted) timer = window.setTimeout(refresh, 10000);
    }
  }
  selector.onchange = () => {
    selection++;
    status.textContent = "Checking feed…";
    stats.replaceChildren();
    void refresh();
  };
  document.addEventListener("visibilitychange", refresh);
  const dispose = () => {
    stop();
    document.removeEventListener("visibilitychange", refresh);
  };
  dialog?.addEventListener("close", dispose, { once: true });
  status.textContent = "Checking feed…";
  void refresh();
  if (!observer && navigator.permissions)
    void navigator.permissions
      .query({ name: "geolocation" })
      .then((p) => {
        if (
          p.state === "granted" &&
          selection === 0 &&
          local.isConnected &&
          !document.hidden
        )
          local.click();
      })
      .catch(() => {
        /* The location button also works without Permissions API support. */
      });
  return dispose;
}
