export type Session = {
  role: "guest" | "observer" | "moderator" | "admin";
  username?: string | null;
};
let pending: Promise<Session> | undefined,
  until = 0;
export function invalidateSession() {
  pending = undefined;
  until = 0;
}
export function session() {
  if (!pending || Date.now() >= until) {
    until = Date.now() + 30000;
    pending = fetch("/api/alpha/session")
      .then(async (r) => {
        if (!r.ok) throw Error("Account service unavailable.");
        return (await r.json()) as Session;
      })
      .catch((e) => {
        invalidateSession();
        throw e;
      });
  }
  return pending;
}

window.addEventListener("pageshow", invalidateSession);

let draftId: string | null = null;
export function pendingDraft() {
  try {
    return sessionStorage.getItem("pendingObservation") || draftId;
  } catch {
    return draftId;
  }
}
export function setPendingDraft(id: string | null) {
  draftId = id;
  try {
    if (id) sessionStorage.setItem("pendingObservation", id);
    else sessionStorage.removeItem("pendingObservation");
  } catch {
    /* Memory fallback on restricted browsers. */
  }
}
