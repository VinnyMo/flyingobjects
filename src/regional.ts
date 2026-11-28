import { locationState, surveyCell } from "./location";
const messages: Record<string, string> = {
  live: "Live",
  delayed: "Delayed snapshot",
  empty: "No aircraft returned",
  "key-missing": "Provider key not configured",
  "rate-limited": "Provider request budget limited",
  "access-denied": "Provider access denied",
  unavailable: "Provider temporarily unavailable",
};
export function regionalView(content: HTMLElement, establish: () => void) {
  const status = document.createElement("p"),
    stats = document.createElement("dl"),
    credit = document.createElement("p"),
    button = document.createElement("button"),
    center = document.createElement("p");
  button.textContent = "Set location";
  button.onclick = establish;
  status.setAttribute("role", "status");
  credit.innerHTML =
    'Regional counts derived from <a href="https://flyitalyadsb.com/">FlyItalyADSB</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>';
  content.append(center, status, button, stats, credit);
  let cell = "";
  let timer = 0,
    current: AbortController | undefined;
  function stop() {
    clearTimeout(timer);
    current?.abort();
  }
  async function refresh() {
    stop();
    const observer = locationState.current;
    button.hidden = !!observer;
    if (!observer) {
      cell = "";
      stats.replaceChildren();
      center.textContent = "";
      status.textContent = "Set your location to see local aircraft counts.";
      return;
    }
    cell = surveyCell(observer.lat, observer.lon);
    center.textContent =
      "Survey center · " +
      Math.round(observer.lat * 2) / 2 +
      "°, " +
      Math.round(observer.lon * 2) / 2 +
      "°";
    if (document.hidden || !content.isConnected) return;
    const task = new AbortController();
    current = task;
    try {
      const r = await fetch("/api/regions/" + cell, {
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
  const unsubscribe = locationState.subscribe(() => {
    const v = locationState.current;
    if (!v || cell !== surveyCell(v.lat, v.lon)) {
      stats.replaceChildren();
      void refresh();
    }
  });
  document.addEventListener("visibilitychange", refresh);
  status.textContent = "Checking feed…";
  void refresh();
  return () => {
    stop();
    unsubscribe();
    document.removeEventListener("visibilitychange", refresh);
  };
}
