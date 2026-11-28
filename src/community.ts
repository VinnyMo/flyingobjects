import { nearbyName } from "./places";
import { icon } from "./icons";
import { session as getSession, invalidateSession } from "./session";
import { locationState } from "./location";
import { regionalView } from "./regional";
import regions from "../server/regions.json";

const qualities = ["Unassessed", "Low", "Moderate", "High"];
const states = [
  "Awaiting investigation",
  "Possibly identified",
  "Identified",
  "Unidentified",
  "Insufficient evidence",
];
const explanations = [
  "Conventional aircraft",
  "Drone",
  "Balloon",
  "Planet or star",
  "Satellite",
  "Meteor",
  "Atmospheric phenomenon",
  "Optical or camera artifact",
  "Other",
  "Insufficient evidence",
];
interface Case {
  demo: number;
  id: string;
  day: string;
  timeBlock: string;
  region: string;
  constellation: string;
  description: string;
  characteristics: string;
  assessment: string;
  quality: string;
  classification: string;
  visibility: string;
}
interface Detail extends Case {
  evidence?: { method: string; regionCheck: string; duplicates: number };
  history: { day: string; kind: string; note: string }[];
  explanations: { category: string; note: string }[];
  related: { id: string; state: string; reasons: string[] }[];
}
type Group = { label: string; n: number }[];
interface Research {
  total: number;
  states: Group;
  regions: Group;
  constellations: Group;
  frequency: Group;
  quality: Group;
  explanations: Group;
  associations: { a: string; b: string; reason: string }[];
  resolved: Case[];
}
function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function link(text: string, route: string) {
  const a = node("a", text);
  a.href = "#" + route;
  return a;
}
function field(label: string, el: HTMLElement) {
  const l = node("label", label);
  l.append(el);
  return l;
}
function select(items: string[], value?: string) {
  const s = node("select");
  for (const v of items) s.add(new Option(v || "All", v));
  if (value) s.value = value;
  return s;
}
async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/alpha/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Flying-Objects": "1",
          },
          body: JSON.stringify(body),
        },
  );
  const result = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(result.error || "Request unavailable.");
  if (
    body !== undefined &&
    ["session", "staff/redeem", "password"].includes(path)
  )
    invalidateSession();
  return result;
}
function caseLink(c: Case) {
  return link(
    (c.constellation || "Sky observation") + " · " + c.day,
    "case/" + c.id,
  );
}
function listing(parent: HTMLElement, rows: Case[]) {
  for (const c of rows) {
    const article = node("article");
    if (c.visibility === "published") {
      const photo = node("img");
      photo.src = "/api/alpha/cases/" + encodeURIComponent(c.id) + "/image";
      photo.alt = "Submitted observation";
      photo.loading = "lazy";
      article.className = "case-card";
      article.append(photo);
    }
    const identifier = node("small", "Case " + c.id.slice(0, 8));
    identifier.className = "case-id";
    article.append(identifier);
    article.append(
      caseLink(c),
      node(
        "p",
        (c.demo ? "Demonstration · " : "") +
          c.region +
          " · " +
          c.classification +
          " · " +
          c.visibility,
      ),
      node("p", c.description),
    );
    parent.append(article);
  }
}
function filterForm(route: string, params: URLSearchParams) {
  const form = node("form"),
    details = node("details");
  details.append(node("summary", "Search and filters"));
  form.className = "filters";
  for (const [key, title, values] of [
    ["q", "Description or case ID", null],
    ["day", "Observation date", null],
    ["region", "Observer region", regions],
    ["constellation", "Constellation", null],
    ["classification", "Identification status", states],
    ["quality", "Evidence quality", qualities],
  ] as const) {
    const el = values ? select(["", ...values]) : node("input");
    if (el instanceof HTMLInputElement)
      el.type = key === "day" ? "date" : "text";
    el.name = key;
    el.value = params.get(key) || "";
    form.append(field(title, el));
  }
  form.append(node("button", "Apply filters"), link("Clear filters", route));
  form.onsubmit = (e) => {
    e.preventDefault();
    const q = new URLSearchParams();
    new FormData(form).forEach((v, k) => {
      if (v) q.set(k, String(v));
    });
    location.hash = route + "?" + q;
  };
  details.append(form);
  return details;
}
export function setupCommunity(
  leaveSky: () => void,
  archive: () => void,
  establish: () => void,
  photo: () => void,
  calibrate: () => void,
  layers: () => void,
  sensorsActive: () => boolean,
  resume: () => void,
) {
  const workspace = document.getElementById("workspace")!,
    nav = document.getElementById("primary")!;
  let dispose: (() => void) | undefined;
  async function render() {
    dispose?.();
    dispose = undefined;
    const [path, query = ""] = location.hash.slice(1).split("?"),
      route = path || "observe",
      params = new URLSearchParams(query);
    for (const a of nav.querySelectorAll("a")) {
      if (a.hash === "#" + (route.startsWith("case/") ? "cases" : route))
        a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    workspace.hidden = route === "observe";

    document
      .querySelector("main")!
      .classList.toggle("reading", !workspace.hidden);
    if (workspace.hidden) {
      workspace.replaceChildren();
      return;
    }
    leaveSky();
    const sheet = node("div"),
      notice = node("p");
    sheet.className = "archive-sheet";
    sheet.dataset.route = route;
    notice.setAttribute("role", "status");
    workspace.replaceChildren(sheet);
    workspace.scrollTop = 0;
    const head = (title: string) => sheet.append(node("h1", title), notice);
    const action = (label: string, fn: () => void | Promise<void>) => {
      const b = node("button", label);
      b.type = "button";
      b.onclick = async () => {
        b.disabled = true;
        try {
          await fn();
        } catch (e) {
          notice.textContent =
            e instanceof Error ? e.message : "Request failed.";
        } finally {
          b.disabled = false;
        }
      };
      return b;
    };
    const post = async (path: string, body: unknown) => {
      await api(path, body);
      await render();
    };
    try {
      if (route === "aircraft") {
        head("Aircraft");
        const area = node("section");
        sheet.append(area);
        dispose = regionalView(area, establish);
      } else if (route === "cases") {
        head("Unidentified Flying Objects");
        const submit = action("Submit observation", photo);
        submit.className = "primary";
        sheet.append(submit);
        sheet.append(filterForm("cases", params));
        notice.textContent = "Loading observations…";
        const data = await api<{ rows: Case[]; page: number; total: number }>(
          "cases?" + params,
        );
        notice.textContent = "";
        if (data.total)
          sheet.append(
            node(
              "p",
              data.total +
                (data.total === 1
                  ? " published observation"
                  : " published observations"),
            ),
          );
        listing(sheet, data.rows);
        if (!data.rows.length) {
          const empty = node("section");
          empty.className = "empty";
          empty.innerHTML = icon("archive");
          empty.append(
            node(
              "h2",
              params.size
                ? "No matching observations"
                : "No published observations yet",
            ),
            node(
              "p",
              params.size
                ? "Change your filters to search again."
                : "Approved photographs and case files will appear here.",
            ),
          );
          sheet.append(empty);
        }
        for (const [n, text] of [
          [data.page - 1, "Previous"],
          [data.page + 1, "Next"],
        ] as const) {
          if (n < 1 || (n - 1) * 20 >= data.total) continue;
          const q = new URLSearchParams(params);
          q.set("page", String(n));
          sheet.append(link(text, "cases?" + q));
        }
      } else if (route.startsWith("case/")) {
        const id = route.slice(5);
        if (!/^[a-f0-9-]{36}$/.test(id)) throw Error("Invalid case ID.");
        head("Observation case file");
        const [c, session] = await Promise.all([
          api<Detail>("cases/" + id),
          getSession(),
        ]);
        sheet.append(
          node("h2", c.constellation || "Celestial region unavailable"),
          node(
            "p",
            "Observed from " +
              c.region +
              " · " +
              c.day +
              " UTC" +
              (c.timeBlock ? " · " + c.timeBlock + " UTC" : ""),
          ),
          node("p", "Case " + id + " · " + c.visibility),
        );
        if (c.demo)
          sheet.append(
            node(
              "p",
              "Synthetic demonstration · excluded from research statistics",
            ),
          );
        if (c.visibility !== "withdrawn") {
          const img = node("img");
          img.src = "/api/alpha/cases/" + id + "/image";
          img.alt = "Observer-submitted photograph";
          sheet.append(img);
        }
        sheet.append(
          node("p", c.description),
          node("p", c.characteristics),
          node("h2", "Assessment"),
          node("p", c.classification + " · Evidence quality: " + c.quality),
          node("p", c.assessment || "No assessment recorded."),
        );
        for (const e of c.explanations)
          sheet.append(node("p", e.category + " · " + e.note));
        sheet.append(node("h2", "Investigation history"));
        for (const h of c.history)
          sheet.append(node("p", h.day + " · " + h.kind + " · " + h.note));
        if (c.visibility === "published" && session.role !== "guest") {
          const category = select(explanations),
            evidence = node("textarea");
          evidence.maxLength = 1200;
          sheet.append(
            field("Proposed explanation", category),
            field("Supporting evidence or reason for report", evidence),
          );
          for (const kind of ["explanation", "report"])
            sheet.append(
              action(
                kind === "report" ? "Report case" : "Submit explanation",
                async () => {
                  await api("cases/" + id + "/feedback", {
                    kind,
                    category: category.value,
                    note: evidence.value,
                  });
                  notice.textContent = "Received for moderator review.";
                  evidence.value = "";
                },
              ),
            );
        } else if (session.role === "guest")
          sheet.append(
            link(
              "Sign in to propose an explanation or report this case",
              "account",
            ),
          );
        for (const r of c.related) {
          const group = node("article");
          group.append(
            link("Possible related observation", "case/" + r.id),
            node("p", r.state + " · " + r.reasons.join(" · ")),
          );
          if (["admin", "moderator"].includes(session.role))
            for (const state of ["accepted", "rejected"])
              group.append(
                action(
                  state === "accepted"
                    ? "Accept association"
                    : "Reject association",
                  () =>
                    post("cases/" + id + "/associate", { other: r.id, state }),
                ),
              );
          sheet.append(group);
        }
        if (
          ["admin", "moderator"].includes(session.role) &&
          ["published", "pending"].includes(c.visibility)
        ) {
          sheet.append(
            node("h2", "Photo provenance"),
            node(
              "p",
              c.evidence
                ? c.evidence.method +
                    " · Browser-reported location consistency: " +
                    c.evidence.regionCheck +
                    " · Other matching image copies: " +
                    c.evidence.duplicates
                : "Evidence unavailable for this submission.",
            ),
            node(
              "p",
              "Inspect landmarks, lighting, time and independent observations. Browser readings and matching pixels alone cannot establish authenticity.",
            ),
          );
          const classification = select(states, c.classification),
            quality = select(qualities, c.quality),
            summary = node("textarea");
          const demo = node("input");
          demo.type = "checkbox";
          demo.checked = !!c.demo;
          const mismatch = node("input");
          mismatch.type = "checkbox";
          if (c.evidence?.regionCheck === "Different")
            sheet.append(
              field(
                "I reviewed the location discrepancy and recorded my findings in the assessment",
                mismatch,
              ),
            );
          summary.value = c.assessment;
          summary.maxLength = 500;
          sheet.append(
            node("h2", "Moderator review"),
            node(
              "p",
              "Inspect the image and all text for names, landmarks, addresses and precise times or locations before publication.",
            ),
            field("Synthetic demonstration", demo),
            field("Status", classification),
            field("Evidence quality", quality),
            field("Review assessment", summary),
          );
          const approve = c.visibility === "pending";
          sheet.append(
            action(approve ? "Approve publication" : "Save assessment", () =>
              post("cases/" + id + "/moderate", {
                action: approve ? "approve" : "assess",
                demo: demo.checked,
                classification: classification.value,
                quality: quality.value,
                assessment: summary.value,
                reviewMismatch: mismatch.checked && !!summary.value.trim(),
              }),
            ),
            action("Remove from publication", async () => {
              if (confirm("Remove this case from public access?"))
                await post("cases/" + id + "/moderate", { action: "remove" });
            }),
          );
        }
      } else if (route === "moderation") {
        head("Moderation");
        const queue = await api<{
          cases: Case[];
          feedback: {
            id: string;
            case_id: string;
            kind: string;
            category: string;
            note: string;
          }[];
        }>("moderation");
        listing(sheet, queue.cases);
        if (!queue.cases.length && !queue.feedback.length)
          sheet.append(node("p", "The review queue is empty."));
        for (const f of queue.feedback) {
          const entry = node("article");
          entry.append(
            link("Open case", "case/" + f.case_id),
            node("p", f.kind + " · " + f.category + " · " + f.note),
          );
          for (const decision of ["approved", "dismissed"])
            entry.append(
              action(
                decision === "approved" ? "Approve feedback" : "Dismiss",
                () => post("feedback/" + f.id, { decision }),
              ),
            );
          sheet.append(entry);
        }
      } else if (route === "research") {
        head("Research");
        if (locationState.current)
          sheet.append(
            action("Filter by my region", async () => {
              const { geographicRegion } = await import("./provenance");
              const region = await geographicRegion(locationState.current);
              if (region) {
                params.set("region", region);
                location.hash = "research?" + params;
              } else
                notice.textContent =
                  "A regional filter is unavailable for this location.";
            }),
          );
        sheet.append(filterForm("research", params));
        notice.textContent = "Loading research…";
        const data = await api<Research>("research?" + params);
        notice.textContent = "";
        const counts = node("section");
        counts.className = "metrics";
        const resolved =
          data.states.find((s) => s.label === "Identified")?.n || 0;
        for (const [label, n] of [
          ["Published", data.total],
          ["Unresolved", data.total - resolved],
          ["Resolved", resolved],
        ] as const) {
          const item = node("div");
          item.append(node("strong", String(n)), node("span", label));
          counts.append(item);
        }
        sheet.querySelector("h1")!.after(counts);
        if (!data.total) {
          const empty = node("section");
          empty.className = "empty";
          empty.innerHTML = icon("bar-chart-2");
          empty.append(
            node("h2", "Awaiting published observations"),
            node(
              "p",
              "Distributions and historical associations appear as cases are reviewed.",
            ),
          );
          sheet.append(empty);
        }
        for (const [title, rows] of [
          ["Identification status", data.states],
          ["Monthly observations", data.frequency],
          ["Constellations", data.constellations],
          ["Observer regions", data.regions],
          ["Proposed explanations", data.explanations],
          ["Evidence quality", data.quality],
        ] as const) {
          if (!rows.length) continue;
          const group = node("article");
          group.append(node("h2", title));
          for (const row of rows) {
            const line = node("p", (row.label || "Unknown") + " · " + row.n),
              bar = node("progress");
            bar.value = row.n;
            bar.max = Math.max(...rows.map((r) => r.n), 1);
            bar.setAttribute("aria-label", row.label || "Unknown");
            group.append(line, bar);
          }
          if (!rows.length) group.append(node("p", "No published data."));
          sheet.append(group);
        }
        if (data.total)
          sheet.append(
            node("h2", "Reviewed historical associations"),
            node("p", data.associations.length + " reviewed"),
          );
        for (const p of data.associations) {
          const row = node("p");
          row.append(
            link("First case", "case/" + p.a),
            " · ",
            link("Second case", "case/" + p.b),
            " · " + p.reason,
          );
          sheet.append(row);
        }
        if (data.resolved.length) sheet.append(node("h2", "Recently resolved"));
        for (const c of data.resolved) sheet.append(caseLink(c));
      } else if (route === "settings") {
        head("Settings");
        const info = node("p");
        function update() {
          const v = locationState.current;
          info.textContent = v ? "Observing site" : "Location unavailable";
          if (v)
            void nearbyName(v)
              .then((name) => {
                if (locationState.current === v)
                  info.textContent =
                    name +
                    " · " +
                    (v.source === "manual"
                      ? "Chosen location"
                      : "Device location");
              })
              .catch(() => {});
        }
        update();
        dispose = locationState.subscribe(update);
        sheet.append(
          node("h2", "Location"),
          info,
          action("Change or refresh location", establish),
          action("Forget saved location", () => {
            locationState.clear();
          }),
          node("h2", "Display and sky overlays"),
          action("Sky overlays and units", layers),
        );
        sheet.append(node("h2", "Compass and sensors"));
        if (sensorsActive()) sheet.append(action("Align compass", calibrate));
        else
          sheet.append(
            node(
              "p",
              "Enable Sky View in Observe to adjust compass alignment.",
            ),
          );
        sheet.append(
          node("h2", "Privacy and information"),
          link("Privacy and research methodology", "about"),
        );
        const credits = node("a", "Catalog and icon credits");
        credits.href = "/sky-credits.txt";
        sheet.append(credits);
      } else if (route === "admin") {
        head("Administration");
        type AdminView = {
          users: { id: string; username: string | null; role: string }[];
          invites: { id: string; status: string; expires: number }[];
          audit: {
            at: number;
            action: string;
            actor: string;
            target: string;
          }[];
          diagnostics: {
            aircraftRequestsThisMonth: number | null;
            cases: number;
            mediaBytes: number;
            activeSessions: number;
          };
        };
        const data = await api<AdminView>("staff");
        const issued = node("output");
        sheet.append(
          node("h2", "Moderator invitations"),
          action("Generate invitation", async () => {
            const r = await api<{ code: string; id: string }>(
              "staff/invite",
              {},
            );
            issued.textContent =
              "Copy this one-time code and deliver it privately: " + r.code;
            appendInvite(r.id, "open", Date.now() + 86400000);
          }),
          issued,
        );
        function appendInvite(id: string, status: string, expires: number) {
          const row = node("article");
          row.append(
            node(
              "p",
              id + " · " + status + " · " + new Date(expires).toLocaleString(),
            ),
          );
          if (status === "open")
            row.append(
              action("Revoke invitation", () => post("staff/revoke", { id })),
            );
          sheet.append(row);
        }
        for (const inv of data.invites)
          appendInvite(inv.id, inv.status, inv.expires);
        sheet.append(node("h2", "Accounts"));
        for (const u of data.users) {
          const row = node("article");
          row.append(node("p", (u.username ?? u.id) + " · " + u.role));
          if (u.role !== "admin") {
            if (u.role !== "disabled")
              row.append(
                action("Disable account", async () => {
                  if (confirm("Disable this account and sign it out?"))
                    await post("staff/account", { id: u.id, role: "disabled" });
                }),
              );
            if (u.role !== "observer")
              row.append(
                action("Restore observer role", () =>
                  post("staff/account", { id: u.id, role: "observer" }),
                ),
              );
          }
          sheet.append(row);
        }
        sheet.append(
          node("h2", "Operations"),
          node(
            "p",
            data.diagnostics.cases +
              " submissions · " +
              data.diagnostics.mediaBytes +
              " media bytes · " +
              data.diagnostics.activeSessions +
              " sessions · monthly aircraft requests: " +
              (data.diagnostics.aircraftRequestsThisMonth ?? "unavailable"),
          ),
          node("h2", "Recent audit history"),
        );
        for (const a of data.audit)
          sheet.append(
            node(
              "p",
              new Date(a.at).toLocaleString() +
                " · " +
                a.action +
                " · " +
                a.actor +
                " → " +
                a.target,
            ),
          );
      } else if (route === "recover") {
        head("Recover a legacy account");
        const code = node("input");
        code.type = "password";
        code.autocomplete = "off";
        sheet.append(
          field("Operator-issued recovery code", code),
          action("Restore access", async () => {
            await api("session", { code: code.value });
            code.value = "";
            location.hash = "account";
          }),
        );
      } else if (route === "account") {
        head("Account");

        notice.textContent = "Loading account…";
        const s = await getSession();
        notice.textContent = "";
        if (s.role === "guest") {
          const username = node("input"),
            password = node("input"),
            form = node("form"),
            sign = node("button", "Sign in"),
            register = node("button", "Create an account");
          let creating = false;
          register.type = "button";
          sign.className = "primary";
          register.className = "quiet";
          register.onclick = () => {
            creating = !creating;
            sign.textContent = creating ? "Create account" : "Sign in";
            register.textContent = creating
              ? "Back to sign in"
              : "Create an account";
            password.autocomplete = creating
              ? "new-password"
              : "current-password";
            username.focus();
          };
          username.autocomplete = "username";
          username.required = true;
          password.autocomplete = "current-password";
          password.type = "password";
          password.minLength = 12;
          password.maxLength = 128;
          password.required = true;
          form.append(
            field("Username", username),
            field("Password", password),
            sign,
            register,
          );
          form.onsubmit = async (event) => {
            event.preventDefault();
            sign.disabled = register.disabled = true;
            try {
              await api("session", {
                action: creating ? "register" : "login",
                username: username.value,
                password: password.value,
              });
              await render();
              resume();
            } catch (e) {
              notice.textContent = (e as Error).message;
            } finally {
              sign.disabled = register.disabled = false;
            }
          };
          password.placeholder = "12–128 characters";
          const card = node("section");
          card.className = "account-card";
          card.innerHTML = icon("user");
          card.append(
            node("h2", "Welcome, observer."),
            node("p", "Save and share your discoveries."),
            form,
          );
          sheet.append(card, action("Private drafts on this device", archive));
        } else {
          sheet.append(
            node("h2", "Observer profile"),
            node("p", (s.username ?? "Legacy account") + " · " + s.role),
            action("Sign out", () => post("session", { logout: true })),
            node("h2", "Private observations"),
            action("Private drafts on this device", archive),
          );
          const manage = node("details"),
            current = node("input"),
            next = node("input"),
            name = node("input");
          current.type = next.type = "password";
          current.autocomplete = "current-password";
          next.autocomplete = "new-password";
          manage.append(node("summary", "Password and account access"));
          if (s.username) manage.append(field("Current password", current));
          else manage.append(field("Choose username", name));
          manage.append(
            field("New password (12–128 characters)", next),
            action("Save credentials", () =>
              post("password", {
                current: current.value,
                password: next.value,
                username: name.value,
              }),
            ),
            node(
              "p",
              "No email reset is available. Keep your password in a password manager.",
            ),
          );
          sheet.append(manage);
          if (s.role === "observer") {
            const d = node("details"),
              code = node("input");
            code.type = "password";
            d.append(
              node("summary", "Moderator invitation"),
              field("Moderator code", code),
              action("Redeem invitation", () =>
                post("staff/redeem", { code: code.value }),
              ),
            );
            sheet.append(d);
          }
          if (["admin", "moderator"].includes(s.role))
            sheet.append(link("Moderation queue", "moderation"));
          if (s.role === "admin") sheet.append(link("Administration", "admin"));
          sheet.append(node("h2", "My submitted observations"));
          const mine = await api<Case[]>("mine");
          if (!mine.length) sheet.append(node("p", "No submissions yet."));
          for (const c of mine) {
            const row = node("article");
            row.append(caseLink(c), node("p", c.visibility));
            if (c.demo)
              sheet.append(
                node(
                  "p",
                  "Synthetic demonstration · excluded from research statistics",
                ),
              );
            if (c.visibility !== "withdrawn")
              row.append(
                action("Withdraw submission", async () => {
                  if (
                    confirm(
                      "Withdraw this submission and delete its server image?",
                    )
                  )
                    await post("cases/" + c.id + "/withdraw", {});
                }),
              );
            sheet.append(row);
          }
        }
      } else if (route === "about") {
        head("Privacy and research methodology");
        sheet.append(
          node("h2", "Observer privacy"),
          node(
            "p",
            "Your observer location is remembered on this device. Change or forget it in Settings. Original photos, precise coordinates and capture times are stored on this browser. Clearing site data deletes the private archive. Shared devices can expose local records. Only the reviewed submission copy is sent to the server. Server backups may retain withdrawn records.",
          ),
          node("h2", "Submission guidelines"),
          node(
            "p",
            "Submit your own photographs with permission to publish. Check for faces, street signs, reflections and identifying details. Remove personal information from descriptions. A moderator reviews every public submission.",
          ),
          node("h2", "Research methodology"),
          node(
            "p",
            "Public cases use broad observer regions and UTC dates. Optional six-hour blocks help reviewers compare historical reports. A compatible time, region and reported characteristic or constellation suggests a possible association. Reviewers record the evidence for each assessment. An unresolved observation alone provides no evidence of extraordinary activity.",
          ),
        );
      } else throw Error("Page unavailable.");
    } catch (e) {
      if (!notice.isConnected) sheet.append(notice);
      notice.textContent =
        e instanceof TypeError
          ? "Could not connect to the account or archive service. Check your connection and retry."
          : e instanceof Error
            ? e.message
            : "Unable to load this page.";
    }
    if (notice.textContent) sheet.append(action("Retry connection", render));
    const footer = node("footer");
    footer.append(link("Privacy, guidelines and methodology", "about"));
    if (route !== "settings" && route !== "about") sheet.append(footer);
  }
  window.addEventListener("hashchange", () => void render());
  void render();
}
