import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { join } from "node:path";

export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export const classifications = [
  "Awaiting investigation",
  "Possibly identified",
  "Identified",
  "Unidentified",
  "Insufficient evidence",
];
export const explanations = [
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
export const qualities = ["Unassessed", "Low", "Moderate", "High"];
export const dayMs = 86400000;
export function openArchive(directory) {
  const db = new DatabaseSync(join(directory, "observations.sqlite"));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,role TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY,role TEXT NOT NULL,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS returning_invites(hash TEXT PRIMARY KEY REFERENCES invites(hash) ON DELETE CASCADE,account TEXT REFERENCES accounts(id));
    CREATE TABLE IF NOT EXISTS members(username TEXT PRIMARY KEY,account TEXT UNIQUE REFERENCES accounts,salt BLOB NOT NULL,hash BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS photo_evidence(case_id TEXT PRIMARY KEY REFERENCES cases,method TEXT NOT NULL,region_check TEXT NOT NULL,hash TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS photo_hash ON photo_evidence(hash);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,account TEXT REFERENCES accounts,expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY,owner TEXT REFERENCES accounts,nonce TEXT,
      created INTEGER NOT NULL,day TEXT NOT NULL,block TEXT NOT NULL,region TEXT NOT NULL, constellation TEXT NOT NULL,
      description TEXT NOT NULL,characteristics TEXT NOT NULL,assessment TEXT NOT NULL,quality TEXT NOT NULL,
      classification TEXT NOT NULL,visibility TEXT NOT NULL,photo BLOB,UNIQUE(owner,nonce));
    CREATE TABLE IF NOT EXISTS demonstrations(case_id TEXT PRIMARY KEY REFERENCES cases(id));
    CREATE INDEX IF NOT EXISTS case_search ON cases(visibility,day,region);
    CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,case_id TEXT REFERENCES cases,day TEXT NOT NULL,kind TEXT NOT NULL,note TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,case_id TEXT REFERENCES cases,author TEXT REFERENCES accounts,
      kind TEXT NOT NULL,category TEXT NOT NULL,note TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS associations(a TEXT REFERENCES cases,b TEXT REFERENCES cases,state TEXT NOT NULL,
      reason TEXT NOT NULL,PRIMARY KEY(a,b));
    CREATE TABLE IF NOT EXISTS staff_invites(id TEXT PRIMARY KEY,hash TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL,status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS throttles(key TEXT PRIMARY KEY,start INTEGER NOT NULL,n INTEGER NOT NULL);
  `);
  return db;
}
export function transact(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export function grant(db, role, now = Date.now(), caseId) {
  if (role !== "observer") throw Error("Invalid role");
  db.prepare("DELETE FROM invites WHERE expires<=?").run(now);
  const code = randomBytes(32).toString("base64url");
  transact(db, () => {
    const owner =
      caseId &&
      db
        .prepare(
          "SELECT accounts.id,accounts.role FROM accounts JOIN cases ON owner=accounts.id WHERE cases.id=?",
        )
        .get(caseId);
    if (caseId && (!owner || owner.role !== role))
      throw Error("Case or account role does not match.");
    db.prepare("INSERT INTO invites VALUES (?,?,?)").run(
      digest(code),
      role,
      now + dayMs,
    );
    if (owner)
      db.prepare("INSERT INTO returning_invites VALUES(?,?)").run(
        digest(code),
        owner.id,
      );
  });
  return code;
}
export function redeem(db, code, now) {
  return transact(db, () => {
    const returning = db
      .prepare("SELECT account FROM returning_invites WHERE hash=?")
      .get(digest(code));
    const invite = db
      .prepare(
        "DELETE FROM invites WHERE hash=? AND role='observer' AND expires>? RETURNING role",
      )
      .get(digest(code), now);
    if (
      !invite ||
      (returning &&
        db
          .prepare("SELECT role FROM accounts WHERE id=?")
          .get(returning.account)?.role !== "observer")
    )
      return null;
    const account = returning?.account || randomUUID(),
      token = randomBytes(32).toString("base64url");
    if (!returning)
      db.prepare("INSERT INTO accounts VALUES (?,?)").run(account, invite.role);
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(now);
    db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(
      digest(token),
      account,
      now + 7 * dayMs,
    );
    return { token, role: invite.role };
  });
}
export function appendHistory(db, id, kind, note, now) {
  db.prepare("INSERT INTO events(case_id,day,kind,note) VALUES (?,?,?,?)").run(
    id,
    new Date(now).toISOString().slice(0, 10),
    kind,
    note,
  );
}
