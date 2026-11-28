import { session } from "./session";
import { icon } from "./icons";
export function navigation() {
  const drawer = document.querySelector<HTMLDialogElement>("#drawer")!,
    menu = document.querySelector<HTMLElement>("#primary")!,
    toggle = document.querySelector<HTMLButtonElement>("#menu")!;
  for (const [route, label, glyph] of [
    ["observe", "Observe", "compass"],
    ["aircraft", "Aircraft", "navigation"],
    ["cases", "Unidentified Flying Objects", "archive"],
    ["research", "Research", "bar-chart-2"],
    ["account", "Account", "user"],
    ["settings", "Settings", "settings"],
    ["moderation", "Moderation", "shield"],
    ["admin", "Administration", "key"],
  ]) {
    const a = document.createElement("a");
    a.href = "#" + route;
    a.innerHTML = icon(glyph);
    a.append(label);
    a.hidden = ["admin", "moderation"].includes(route);
    menu.append(a);
  }
  const close = () => {
    if (drawer.open) drawer.close();
  };
  toggle.onclick = async () => {
    if (drawer.open) return;
    if (!history.state?.foDrawer)
      history.pushState(
        { ...history.state, foDrawer: true },
        "",
        location.href,
      );
    drawer.showModal();
    toggle.setAttribute("aria-expanded", "true");
    const route = (location.hash.slice(1).split("?")[0] || "observe").replace(
      /^case\/.*/,
      "cases",
    );
    for (const a of menu.querySelectorAll("a")) {
      if (a.hash === "#" + route) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    const moderator = menu.querySelector<HTMLAnchorElement>(
        '[href="#moderation"]',
      )!,
      admin = menu.querySelector<HTMLAnchorElement>('[href="#admin"]')!;
    moderator.hidden = admin.hidden = true;
    try {
      const { role } = await session();
      moderator.hidden = !(role === "moderator" || role === "admin");
      admin.hidden = role !== "admin";
    } catch {
      /* Guest navigation stays available offline. */
    }
  };
  const dismiss = () => {
    if (history.state?.foDrawer) history.back();
    else close();
  };
  drawer.querySelector("button")!.onclick = dismiss;
  drawer.oncancel = (e) => {
    e.preventDefault();
    dismiss();
  };
  menu.addEventListener("click", (event) => {
    const a = (event.target as Element).closest("a");
    if (!a || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    if (location.href === a.href) {
      dismiss();
      return;
    }
    const oldURL = location.href;
    history.replaceState(null, "", a.href);
    close();
    window.dispatchEvent(
      new HashChangeEvent("hashchange", { oldURL, newURL: a.href }),
    );
  });
  window.addEventListener("popstate", close);
  drawer.onclick = (e) => {
    if (e.target === drawer && e.clientX < drawer.getBoundingClientRect().left)
      dismiss();
  };
  drawer.onclose = () => {
    toggle.setAttribute("aria-expanded", "false");
    toggle.focus({ preventScroll: true });
  };
  window.addEventListener("hashchange", close);
}
