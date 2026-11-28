import { readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { digest, dayMs, transact } from "./archive-db.mjs";
export function audit(db, now, actor, action, target) {
  db.prepare("INSERT INTO audit(at,actor,action,target) VALUES(?,?,?,?)").run(
    now,
    actor,
    action,
    target,
  );
}
const fail = (status, message) => {
  throw Object.assign(Error(message), { status });
};
export function staff(db, route, account, input, now, directory) {
  if (!account) fail(401, "Sign in first.");
  if (route === "staff/redeem" && input) {
    if (account.role !== "observer" || typeof input.code !== "string")
      fail(403, "An observer account is required.");
    return transact(db, () => {
      const invite = db
        .prepare(
          "UPDATE staff_invites SET status='used' WHERE hash=? AND expires>? AND status='open' RETURNING id",
        )
        .get(digest(input.code), now);
      if (!invite)
        fail(400, "Invitation invalid, expired, revoked or already used.");
      db.prepare("UPDATE accounts SET role='moderator' WHERE id=?").run(
        account.id,
      );
      audit(db, now, account.id, "redeem moderator invitation", invite.id);
      return { role: "moderator" };
    });
  }
  if (account.role !== "admin") fail(403, "Administrator access required.");
  if (!input && route === "staff") {
    let aircraftRequestsThisMonth = null;
    try {
      const ledger = JSON.parse(
        readFileSync(join(directory, "regional-quota.json"), "utf8"),
      );
      if (
        ledger.month === new Date(now).toISOString().slice(0, 7) &&
        Number.isSafeInteger(ledger.count)
      )
        aircraftRequestsThisMonth = ledger.count;
    } catch {
      /* No upstream sample. */
    }
    return {
      users: db
        .prepare(
          "SELECT id,role,username FROM accounts LEFT JOIN members ON id=account ORDER BY username,id",
        )
        .all(),
      invites: db
        .prepare(
          "SELECT id,expires,CASE WHEN status='open' AND expires<=? THEN 'expired' ELSE status END AS status FROM staff_invites ORDER BY expires DESC LIMIT 100",
        )
        .all(now),
      audit: db
        .prepare(
          "SELECT at,actor,action,target FROM audit ORDER BY id DESC LIMIT 100",
        )
        .all(),
      diagnostics: {
        aircraftRequestsThisMonth,
        cases: db.prepare("SELECT count(*) AS n FROM cases").get().n,
        mediaBytes: db
          .prepare("SELECT coalesce(sum(length(photo)),0) AS n FROM cases")
          .get().n,
        activeSessions: db
          .prepare("SELECT count(*) AS n FROM sessions WHERE expires>?")
          .get(now).n,
      },
    };
  }
  if (input && route === "staff/invite") {
    const code = randomBytes(32).toString("base64url"),
      id = randomUUID();
    transact(db, () => {
      db.prepare("INSERT INTO staff_invites VALUES(?,?,?,'open')").run(
        id,
        digest(code),
        now + dayMs,
      );
      audit(db, now, account.id, "issue moderator invitation", id);
    });
    return { code, id };
  }
  if (input && route === "staff/revoke") {
    return transact(db, () => {
      if (
        !db
          .prepare(
            "UPDATE staff_invites SET status='revoked' WHERE id=? AND status='open'",
          )
          .run(String(input.id)).changes
      )
        fail(409, "Invitation unavailable.");
      audit(db, now, account.id, "revoke invitation", input.id);
      return { ok: true };
    });
  }
  if (input && route === "staff/account") {
    if (!["disabled", "observer"].includes(input.role))
      fail(400, "Unsupported role change.");
    return transact(db, () => {
      if (
        !db
          .prepare("UPDATE accounts SET role=? WHERE id=? AND role!='admin'")
          .run(input.role, String(input.id)).changes
      )
        fail(403, "This account cannot be changed.");
      db.prepare("DELETE FROM sessions WHERE account=?").run(input.id);
      audit(db, now, account.id, "set role " + input.role, input.id);
      return { ok: true };
    });
  }
  fail(404, "Unknown staff action.");
}
