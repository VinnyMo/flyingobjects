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
      const token = randomBytes(32).toString("base64url");
      db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
      db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(
        digest(token),
        account,
        now + 7 * dayMs,
      );
      return { token, role: "observer" };
    });
  } finally {
    workers--;
  }
}
