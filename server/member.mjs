import { randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { dayMs, digest, transact } from "./archive-db.mjs";
const derive = promisify(scrypt);
let workers = 0;
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
export async function memberSession(db, input, now) {
  const username =
    typeof input.username === "string"
      ? input.username.trim().toLowerCase()
      : "";
  if (!/^[a-z0-9_]{3,32}$/.test(username))
    fail(400, "Use 3–32 letters, digits or underscores for the username.");
  if (
    typeof input.password !== "string" ||
    input.password.length < 12 ||
    input.password.length > 128
  )
    fail(400, "Use a password between 12 and 128 characters.");
  if (workers >= 2) fail(429, "Sign-in is busy. Please try again.");
  workers++;
  try {
    const register = input.action === "register";
    const existing = db
      .prepare("SELECT * FROM members WHERE username=?")
      .get(username);
    const salt = register || !existing ? randomBytes(16) : existing.salt;
    const hash = await derive(input.password, salt, 32);
    if (!register && (!existing || !timingSafeEqual(hash, existing.hash)))
      fail(403, "Incorrect username or password.");
    return transact(db, () => {
      let account = existing?.account;
      if (register) {
        if (db.prepare("SELECT 1 FROM members WHERE username=?").get(username))
          fail(409, "Choose a different username.");
        account = randomUUID();
        db.prepare("INSERT INTO accounts VALUES(?,'observer')").run(account);
        db.prepare("INSERT INTO members VALUES(?,?,?,?)").run(
          username,
          account,
          salt,
          hash,
        );
      }
      const member = db
        .prepare("SELECT role FROM accounts WHERE id=?")
        .get(account);
      if (
        member.role === "disabled" ||
        (!register &&
          !timingSafeEqual(
            existing.hash,
            db.prepare("SELECT hash FROM members WHERE account=?").get(account)
              .hash,
          ))
      )
        fail(403, "Sign-in unavailable.");
      const token = randomBytes(32).toString("base64url");
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(token),
        account,
        now + 7 * dayMs,
      );
      return { token, role: member.role };
    });
  } finally {
    workers--;
  }
}

export async function changePassword(db, account, input, token, now) {
  if (
    typeof input.password !== "string" ||
    input.password.length < 12 ||
    input.password.length > 128
  )
    fail(400, "Use 12–128 characters for your new password.");
  const old = db.prepare("SELECT * FROM members WHERE account=?").get(account);
  if (workers >= 2) fail(429, "Try again shortly.");
  workers++;
  try {
    if (
      old &&
      (typeof input.current !== "string" ||
        input.current.length > 128 ||
        !timingSafeEqual(await derive(input.current, old.salt, 32), old.hash))
    )
      fail(403, "Current password is incorrect.");
    const salt = randomBytes(16),
      hash = await derive(input.password, salt, 32);
    transact(db, () => {
      if (
        !db
          .prepare(
            "SELECT 1 FROM sessions WHERE hash=? AND account=? AND expires>?",
          )
          .get(digest(token), account, now)
      )
        fail(401, "Sign in again.");
      if (old) {
        if (
          !db
            .prepare(
              "UPDATE members SET salt=?,hash=? WHERE account=? AND hash=?",
            )
            .run(salt, hash, account, old.hash).changes
        )
          fail(409, "Credentials changed. Sign in again.");
      } else {
        const name = String(input.username || "")
          .trim()
          .toLowerCase();
        if (
          !/^[a-z0-9_]{3,32}$/.test(name) ||
          db
            .prepare("SELECT 1 FROM members WHERE username=? OR account=?")
            .get(name, account)
        )
          fail(409, "Choose an available username.");
        db.prepare("INSERT INTO members VALUES(?,?,?,?)").run(
          name,
          account,
          salt,
          hash,
        );
      }
      db.prepare("DELETE FROM sessions WHERE account=? AND hash!=?").run(
        account,
        digest(token),
      );
    });
  } finally {
    workers--;
  }
}
