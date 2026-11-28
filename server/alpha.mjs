import { staff, audit } from "./staff.mjs";
import { changePassword, memberSession } from "./member.mjs";
import { randomUUID } from "node:crypto";
import { readFileSync, statfsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  openArchive,
  redeem,
  digest,
  transact,
  appendHistory,
  dayMs,
  qualities,
  classifications,
  explanations,
} from "./archive-db.mjs";
import {
  fields,
  historical,
  candidates,
  filters,
  research,
} from "./archive-report.mjs";
const mib = 1024 ** 2;
const blocks = ["", "00–06", "06–12", "12–18", "18–24"];
const bad = (code, message) =>
  Object.assign(new Error(message), { status: code });
function text(value, max, required = false) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw bad(400, "Check the text fields and lengths.");
  return value.trim();
}
function choice(value, allowed) {
  if (!allowed.includes(value)) throw bad(400, "Unsupported selection.");
  return value;
}
async function body(req, limit) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw bad(415, "Use JSON.");
  if (Number(req.headers["content-length"]) > limit)
    throw bad(413, "Submission exceeds the size limit.");
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw bad(413, "Submission exceeds the size limit.");
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || Array.isArray(value) || typeof value !== "object")
      throw Error();
    return value;
  } catch {
    throw bad(400, "Invalid JSON object.");
  }
}
export function cleanImage(bytes) {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "/usr/bin/python3",
      ["-I", fileURLToPath(new URL("./image-alpha.py", import.meta.url))],
      { stdio: ["pipe", "pipe", "ignore"], env: { PATH: "/usr/bin:/bin" } },
    );
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => proc.kill("SIGKILL"), 15000);
    proc.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size > 5 * mib) proc.kill("SIGKILL");
      else chunks.push(chunk);
    });
    proc.on("error", () => {
      clearTimeout(timer);
      reject(bad(503, "Image processor unavailable."));
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code || !size || size > 5 * mib)
        reject(
          bad(422, "Choose a supported photograph within the image limits."),
        );
      else resolve(Buffer.concat(chunks));
    });
    proc.stdin.on("error", () => {});
    proc.stdin.end(bytes);
  });
}
function numberLimit(input, fallback, maximum) {
  const n = Number(input || fallback);
  if (!Number.isSafeInteger(n) || n <= 0 || n > maximum)
    throw Error("Invalid archive storage setting.");
  return n;
}
export function alphaService({
  directory,
  clock = Date.now,
  processor = cleanImage,
  origin = "https://flyingobjects.vincentmossman.com",
  uploadLimit = process.env.ALPHA_UPLOAD_BYTES,
  storageLimit = process.env.ALPHA_MEDIA_BYTES,
}) {
  let db,
    active = 0,
    regions;
  const maxFile = numberLimit(uploadLimit, 10 * mib, 10 * mib),
    budget = numberLimit(storageLimit, 5 * 1024 * mib, 5 * 1024 * mib);
  function throttle(key, max, period, now) {
    const old = db.prepare("SELECT * FROM throttles WHERE key=?").get(key);
    if (old && now - old.start < period && old.n >= max)
      throw bad(429, "Rate limit reached. Try again later.");
    if (old && now - old.start < period)
      db.prepare("UPDATE throttles SET n=n+1 WHERE key=?").run(key);
    else
      db.prepare("INSERT OR REPLACE INTO throttles VALUES(?,?,1)").run(
        key,
        now,
      );
  }
  function getCase(id) {
    const c = db
      .prepare("SELECT " + fields + ",owner FROM cases WHERE id=?")
      .get(id);
    if (!c) throw bad(404, "Case unavailable.");
    return c;
  }
  function capacity(size) {
    const { bavail, bsize } = statfsSync(directory);
    if (
      bavail * bsize < 256 * mib + size * 4 ||
      db
        .prepare("SELECT coalesce(sum(length(photo)),0) AS bytes FROM cases")
        .get().bytes +
        size >
        budget
    )
      throw bad(507, "Archive storage limit reached.");
  }
  return {
    close() {
      db?.close();
    },
    async handle(req, res) {
      const reply = (value, status = 200) => {
        res.statusCode = status;
        res.end(JSON.stringify(value));
      };
      try {
        if (!directory) throw bad(503, "Archive storage is unavailable.");
        db ??= openArchive(directory);
        const url = new URL(req.url, "http://localhost"),
          route = url.pathname.slice("/api/alpha/".length);
        const now = clock(),
          write = req.method === "POST";
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (!write && req.method !== "GET")
          throw bad(405, "Unsupported method.");
        if (
          write &&
          (req.headers.origin !== origin ||
            req.headers["x-flying-objects"] !== "1")
        )
          throw bad(403, "Same-origin confirmation required.");
        const token =
          /(?:^|;\s*)__Host-fo_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(
            req.headers.cookie || "",
          )?.[1];
        const account = token
          ? db
              .prepare(
                "SELECT accounts.*,members.username FROM sessions JOIN accounts ON sessions.account=accounts.id LEFT JOIN members ON members.account=accounts.id WHERE sessions.hash=? AND expires>? AND role!='disabled'",
              )
              .get(digest(token), now)
          : null;
        const reviewer =
          account?.role === "admin" || account?.role === "moderator";
        if (route === "staff" || route.startsWith("staff/")) {
          const input = write ? await body(req, 2048) : null;
          if (route === "staff/redeem")
            throttle("staff-redeem", 60, 60000, now);
          // Re-read privileges after the asynchronous request body.
          const fresh =
            account &&
            db
              .prepare(
                "SELECT accounts.* FROM accounts JOIN sessions ON accounts.id=sessions.account WHERE sessions.hash=? AND expires>?",
              )
              .get(digest(token), now);
          return reply(staff(db, route, fresh, input, now, directory));
        }
        if (route === "password" && write) {
          if (!account) throw bad(401, "Sign in first.");
          throttle("password:" + account.id, 10, 60000, now);
          await changePassword(
            db,
            account.id,
            await body(req, 2048),
            token,
            now,
          );
          return reply({ ok: true });
        }
        if (route === "session" && !write)
          return reply(
            account
              ? { role: account.role, username: account.username }
              : { role: "guest" },
          );
        if (route === "session" && write) {
          const input = await body(req, 2048);
          if (input.logout) {
            if (token)
              db.prepare("DELETE FROM sessions WHERE hash=?").run(
                digest(token),
              );
            res.setHeader(
              "Set-Cookie",
              "__Host-fo_session=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0",
            );
            return reply({ role: "guest" });
          }
          if (!input.code && !input.action)
            return reply({ role: account?.role || "guest" });
          throttle("sign-in", 60, 60000, now);
          if (Object.hasOwn(input, "role"))
            throw bad(400, "Role selection is unavailable.");
          if (input.action === "register") {
            if (account)
              throw bad(409, "Sign out before creating another account.");
            throttle("registration", 100, dayMs, now);
          }
          const session = input.action
            ? await memberSession(
                db,
                {
                  ...input,
                  action: choice(input.action, ["register", "login"]),
                },
                now,
              )
            : redeem(db, text(input.code, 128, true), now);
          if (!session) throw bad(403, "Invalid or expired access code.");
          res.setHeader(
            "Set-Cookie",
            "__Host-fo_session=" +
              session.token +
              "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800",
          );
          return reply({ role: session.role });
        }
        if (!write && route === "cases") {
          const { where, args } = filters(url.searchParams),
            page = Math.max(
              1,
              Math.min(
                10000,
                Number.parseInt(url.searchParams.get("page")) || 1,
              ),
            );
          return reply({
            page,
            total: db
              .prepare("SELECT count(*) AS n FROM cases WHERE " + where)
              .get(...args).n,
            rows: db
              .prepare(
                "SELECT " +
                  fields +
                  " FROM cases WHERE " +
                  where +
                  " ORDER BY day DESC,id LIMIT 20 OFFSET ?",
              )
              .all(...args, (page - 1) * 20),
          });
        }
        if (!write && route === "research")
          return reply(research(db, url.searchParams));
        const match =
          /^cases\/([a-f0-9-]{36})(?:\/(image|feedback|moderate|associate|withdraw))?$/.exec(
            route,
          );
        if (match && !write) {
          const c = getCase(match[1]);
          if (
            c.visibility !== "published" &&
            account?.id !== c.owner &&
            !reviewer
          )
            throw bad(404, "Case unavailable.");
          if (match[2] === "image") {
            const data = db
              .prepare("SELECT photo FROM cases WHERE id=?")
              .get(c.id).photo;
            if (!data) throw bad(404, "Image unavailable.");
            res.setHeader("Content-Type", "image/jpeg");
            res.end(Buffer.from(data));
            return;
          }
          if (match[2]) throw bad(404, "Unknown endpoint.");
          if (reviewer) {
            c.evidence = db
              .prepare(
                "SELECT method,region_check AS regionCheck,(SELECT count(*) FROM photo_evidence e JOIN cases ON cases.id=e.case_id WHERE e.hash=p.hash AND e.case_id!=p.case_id AND photo IS NOT NULL) AS duplicates FROM photo_evidence p WHERE case_id=?",
              )
              .get(c.id);
          }
          delete c.owner;
          return reply({
            ...c,
            history: db
              .prepare(
                "SELECT day,kind,note FROM events WHERE case_id=? ORDER BY id",
              )
              .all(c.id),
            explanations: db
              .prepare(
                "SELECT category,note FROM feedback WHERE case_id=? AND status='approved' AND kind='explanation' ORDER BY created",
              )
              .all(c.id),
            related: candidates(db, c.id, now).filter(
              (r) => reviewer || r.state === "accepted",
            ),
          });
        }
        if (!account)
          throw bad(
            401,
            "Sign in to your observer account or use an invitation.",
          );
        if (route === "mine" && !write)
          return reply(
            db
              .prepare(
                "SELECT " +
                  fields +
                  " FROM cases WHERE owner=? ORDER BY created DESC LIMIT 100",
              )
              .all(account.id),
          );
        if (route === "submissions" && write) {
          const nonce = req.headers["idempotency-key"];
          if (nonce && !/^[A-Za-z0-9-]{10,64}$/.test(nonce))
            throw bad(400, "Invalid submission ID.");
          const existing = () =>
            nonce &&
            db
              .prepare(
                "SELECT id,visibility AS status FROM cases WHERE owner=? AND nonce=?",
              )
              .get(account.id, nonce);
          const found = existing();
          if (found) return reply(found);
          if (active >= 2) throw bad(429, "Photo processing is busy.");
          throttle("upload:" + account.id, 10, dayMs, now);
          throttle("all-uploads", 150, dayMs, now);
          active++;
          try {
            const input = await body(req, Math.ceil(maxFile / 3) * 4 + 16384);
            if (input.consent !== true)
              throw bad(400, "Explicit consent is required.");
            const p = input.publication;
            if (!p || typeof p !== "object")
              throw bad(400, "Missing publication fields.");
            const day = text(p.day, 10, true);
            if (
              !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
              !Number.isFinite(Date.parse(day)) ||
              new Date(day).toISOString().slice(0, 10) !== day ||
              day > new Date(now).toISOString().slice(0, 10)
            )
              throw bad(400, "Invalid observation day.");
            regions ??= JSON.parse(
              readFileSync(new URL("./regions.json", import.meta.url), "utf8"),
            );
            const values = [
              day,
              choice(p.timeBlock || "", blocks),
              choice(p.region, regions),
              text(p.constellation || "", 64),
              text(p.description ?? "", 1200),
              text(p.characteristics || "", 300),
              text(p.assessment || "", 500),
              choice(p.quality || "Unassessed", qualities),
            ];
            if (
              typeof input.photo !== "string" ||
              input.photo.length > Math.ceil(maxFile / 3) * 4 ||
              !/^[A-Za-z0-9+/]+={0,2}$/.test(input.photo)
            )
              throw bad(422, "Invalid image encoding.");
            const bytes = Buffer.from(input.photo, "base64");
            if (bytes.length > maxFile) throw bad(413, "Photo too large.");
            const method = choice(p.method || "Unspecified", [
              "Unspecified",
              "Camera photograph",
              "Camera frame",
              "Imported photograph",
            ]);
            const check = choice(p.regionCheck || "Unavailable", [
              "Unavailable",
              "Consistent",
              "Different",
              "Near boundary",
            ]);
            capacity(0);
            const sanitized = await processor(bytes);
            const result = transact(db, () => {
              const prior = existing();
              if (prior) return prior;
              capacity(sanitized.length);
              const id = randomUUID();
              db.prepare(
                "INSERT INTO cases VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
              ).run(
                id,
                account.id,
                nonce || null,
                now,
                ...values,
                "Awaiting investigation",
                "pending",
                sanitized,
              );
              db.prepare("INSERT INTO photo_evidence VALUES(?,?,?,?)").run(
                id,
                method,
                check,
                digest(sanitized),
              );
              return { id, status: "pending" };
            });
            return reply(result, 201);
          } finally {
            active--;
          }
        }
        if (match && write && match[2] === "feedback") {
          const c = getCase(match[1]);
          if (c.visibility !== "published") throw bad(404, "Case unavailable.");
          throttle("feedback:" + account.id, 20, dayMs, now);
          const input = await body(req, 4096),
            kind = choice(input.kind, ["report", "explanation"]);
          db.prepare("INSERT INTO feedback VALUES(?,?,?,?,?,?,?,?)").run(
            randomUUID(),
            c.id,
            account.id,
            kind,
            kind === "report" ? "Report" : choice(input.category, explanations),
            text(input.note, 1200, true),
            "pending",
            now,
          );
          return reply({ status: "pending" }, 201);
        }
        if (match && write && match[2] === "withdraw") {
          await body(req, 1024);
          const c = getCase(match[1]);
          if (
            c.owner !== account.id &&
            !db
              .prepare(
                "SELECT 1 FROM accounts JOIN sessions ON id=account WHERE role='admin' AND hash=? AND expires>?",
              )
              .get(digest(token), now)
          )
            throw bad(403, "Owner access required.");
          transact(db, () => {
            db.prepare(
              "UPDATE cases SET visibility='withdrawn',photo=NULL WHERE id=?",
            ).run(c.id);
            audit(db, now, account.id, "withdraw", c.id);
          });
          return reply({ status: "withdrawn" });
        }
        if (!reviewer) throw bad(403, "Administrator access required.");
        function checkReviewer() {
          if (
            !db
              .prepare(
                "SELECT 1 FROM accounts JOIN sessions ON id=account WHERE sessions.hash=? AND expires>? AND role IN ('admin','moderator')",
              )
              .get(digest(token), now)
          )
            throw bad(403, "Review access required.");
        }
        if (route === "moderation" && !write)
          return reply({
            cases: db
              .prepare(
                "SELECT " +
                  fields +
                  " FROM cases WHERE visibility='pending' ORDER BY created LIMIT 100",
              )
              .all(),
            feedback: db
              .prepare(
                "SELECT f.id,f.case_id,f.kind,f.category,f.note FROM feedback f JOIN cases c ON c.id=f.case_id WHERE f.status='pending' AND c.visibility='published' ORDER BY f.created LIMIT 100",
              )
              .all(),
          });
        if (match && write && match[2] === "moderate") {
          const input = await body(req, 4096),
            c = getCase(match[1]),
            action = choice(input.action, ["approve", "remove", "assess"]);
          checkReviewer();
          if (
            action === "approve" &&
            (c.visibility !== "pending" || !historical(c.day, now))
          )
            throw bad(
              409,
              "Approve only pending cases after a full UTC day has elapsed after the observation date.",
            );
          if (action === "assess" && c.visibility !== "published")
            throw bad(409, "Assessment requires a public case.");
          if (
            action === "approve" &&
            db
              .prepare(
                "SELECT region_check FROM photo_evidence WHERE case_id=?",
              )
              .get(c.id)?.region_check === "Different" &&
            (input.reviewMismatch !== true ||
              !text(input.assessment ?? "", 500).length)
          )
            throw bad(
              409,
              "Review and acknowledge the reported location discrepancy before approving.",
            );
          const assessment = text(input.assessment ?? c.assessment, 500),
            quality = choice(input.quality ?? c.quality, qualities),
            state = choice(
              input.classification ?? c.classification,
              classifications,
            );
          transact(db, () => {
            db.prepare(
              "UPDATE cases SET visibility=?,classification=?,assessment=?,quality=? WHERE id=?",
            ).run(
              action === "remove" ? "removed" : "published",
              state,
              assessment,
              quality,
              c.id,
            );
            if (input.demo === true)
              db.prepare("INSERT OR IGNORE INTO demonstrations VALUES(?)").run(
                c.id,
              );
            if (input.demo === false)
              db.prepare("DELETE FROM demonstrations WHERE case_id=?").run(
                c.id,
              );
            audit(db, now, account.id, action, c.id);
            appendHistory(
              db,
              c.id,
              action,
              state + (assessment ? " — " + assessment : ""),
              now,
            );
          });
          return reply({ status: "ok" });
        }
        const fb = /^feedback\/([a-f0-9-]{36})$/.exec(route);
        if (write && fb) {
          const input = await body(req, 1024),
            decision = choice(input.decision, ["approved", "dismissed"]);
          checkReviewer();
          const row = db
            .prepare("SELECT * FROM feedback WHERE id=? AND status='pending'")
            .get(fb[1]);
          if (!row) throw bad(404, "Review unavailable.");
          transact(db, () => {
            audit(db, now, account.id, decision, row.id);
            db.prepare("UPDATE feedback SET status=? WHERE id=?").run(
              decision,
              row.id,
            );
            if (decision === "approved" && row.kind === "explanation")
              appendHistory(
                db,
                row.case_id,
                "Explanation reviewed",
                row.category,
                now,
              );
          });
          return reply({ status: decision });
        }
        if (write && match && match[2] === "associate") {
          const input = await body(req, 2048),
            candidate = candidates(db, match[1], now).find(
              (r) => r.id === input.other,
            );
          checkReviewer();
          if (!candidate) throw bad(400, "No eligible historical association.");
          const state = choice(input.state, ["accepted", "rejected"]),
            pair = [match[1], candidate.id].sort();
          transact(db, () => {
            audit(db, now, account.id, "association " + state, pair.join("/"));
            db.prepare(
              "INSERT OR REPLACE INTO associations VALUES(?,?,?,?)",
            ).run(...pair, state, candidate.reasons.join("; "));
          });
          return reply({ status: state });
        }
        throw bad(404, "Unknown endpoint.");
      } catch (error) {
        reply(
          {
            error: error.status
              ? error.message
              : "Archive temporarily unavailable.",
          },
          error.status || 503,
        );
      }
    },
  };
}
