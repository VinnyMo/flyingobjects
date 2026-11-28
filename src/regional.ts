import { nearbyName } from "./places";
import { locationState, surveyCell } from "./location";
const messages: Record<string, string> = {
  live: "Live",
  delayed: "Delayed snapshot",
  empty: "No aircraft returned",
  "key-missing": "Feed unavailable",
  "rate-limited": "Updates paused",
  "access-denied": "Feed unavailable",
  unavailable: "Aircraft data temporarily unavailable",
};
export function regionalView(content: HTMLElement, establish: () => void) {
  const status = document.createElement("p"),
    stats = document.createElement("dl"),
    credit = document.createElement("p"),
    updated = document.createElement("p"),
    button = document.createElement("button"),
    center = document.createElement("p");
  button.textContent = "Set location";
  button.onclick = establish;
  status.setAttribute("role", "status");
  credit.innerHTML =
    'Regional counts derived from <a href="https://flyitalyadsb.com/">FlyItalyADSB</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>';
  content.className = "regional";
  credit.className = "credit";
  content.append(center, status, button, stats, updated, credit);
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
      updated.textContent = "";
      center.textContent = "";
      status.textContent = "Set your location to see local aircraft counts.";
      return;
    }
    cell = surveyCell(observer.lat, observer.lon);
    center.textContent = "Observer region";
    void nearbyName(observer)
      .then((name) => {
        if (observer === locationState.current) center.textContent = name;
      })
      .catch(() => {});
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
      updated.textContent = "";
      if (Number.isFinite(data.snapshot)) {
        const number = document.createElement("dd"),
          title = document.createElement("dt");
        title.textContent = "Reported airborne within 50 mi of the regional center";
        number.textContent = Number.isFinite(data.airborneWithin50Mi)
          ? String(data.airborneWithin50Mi)
          : "—";
        updated.textContent =
          "Updated " + new Date(data.snapshot * 1000).toLocaleString();
        stats.append(title, number);
      }
    } catch {
      if (!task.signal.aborted) {
        status.textContent = messages.unavailable;
        stats.replaceChildren();
        updated.textContent = "";
      }
    } finally {
      if (!task.signal.aborted) timer = window.setTimeout(refresh, 10000);
    }
  }
  const unsubscribe = locationState.subscribe(() => {
    const v = locationState.current;
    if (!v || cell !== surveyCell(v.lat, v.lon)) {
      stats.replaceChildren();
      updated.textContent = "";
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
