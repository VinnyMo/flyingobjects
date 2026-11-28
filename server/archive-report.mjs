import { dayMs } from "./archive-db.mjs";
export const fields =
  "id,day,block AS timeBlock,region,constellation,description,characteristics,assessment,quality,classification,visibility,EXISTS(SELECT 1 FROM demonstrations WHERE case_id=cases.id) AS demo";
export function historical(day, now) {
  return Date.parse(day + "T00:00:00Z") + 2 * dayMs <= now;
}
function words(text) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
}
export function associationReasons(a, b, now) {
  if (
    a.demo ||
    b.demo ||
    a.id === b.id ||
    a.owner === b.owner ||
    a.visibility !== "published" ||
    b.visibility !== "published" ||
    !historical(a.day, now) ||
    !historical(b.day, now) ||
    a.region === "Location withheld" || a.region !== b.region ||
    a.day !== b.day ||
    !a.timeBlock ||
    a.timeBlock !== b.timeBlock
  )
    return [];
  const sameSky =
    a.constellation &&
    a.constellation === b.constellation &&
    !["unknown", "unavailable", "undetermined"].includes(
      a.constellation.toLowerCase(),
    );
  const other = words(b.characteristics);
  const shared = [...words(a.characteristics)].filter((w) => other.has(w));
  if (!sameSky && !shared.length) return [];
  return [
    "Same broad observer region",
    "Same UTC day and six-hour block",
    ...(sameSky ? ["Same reported constellation"] : []),
    ...(shared.length
      ? ["Shared reported characteristics: " + shared.slice(0, 3).join(", ")]
      : []),
  ];
}
export function candidates(db, id, now) {
  const a = db
    .prepare("SELECT " + fields + ",owner FROM cases WHERE id=?")
    .get(id);
  if (!a || a.visibility !== "published") return [];
  const rows = db
    .prepare(
      "SELECT " +
        fields +
        ",owner FROM cases WHERE visibility='published' AND day=? AND region=? AND block=? AND id!=? AND owner!=? ORDER BY EXISTS(SELECT 1 FROM associations WHERE (a=cases.id AND b=?) OR (b=cases.id AND a=?)) DESC,id LIMIT 250",
    )
    .all(a.day, a.region, a.timeBlock, id, a.owner, id, id);
  return rows.flatMap((b) => {
    const reasons = associationReasons(a, b, now),
      pair = [id, b.id].sort();
    if (!reasons.length) return [];
    const review = db
      .prepare("SELECT state FROM associations WHERE a=? AND b=?")
      .get(...pair);
    return [{ id: b.id, reasons, state: review?.state || "proposed" }];
  });
}
export function filters(params) {
  const parts = ["visibility='published'"],
    args = [];
  for (const field of [
    "day",
    "region",
    "constellation",
    "quality",
    "classification",
  ]) {
    const v = params.get(field);
    if (v) {
      parts.push(field + "=?");
      args.push(v.slice(0, 100));
    }
  }
  const q = params.get("q")?.trim();
  if (q) {
    parts.push("(instr(lower(description),lower(?))>0 OR id=?)");
    args.push(q.slice(0, 120), q.slice(0, 120));
  }
  return { where: parts.join(" AND "), args };
}
export function research(db, params) {
  const selected = filters(params);
  const real = "id NOT IN (SELECT case_id FROM demonstrations)",
    where = selected.where + " AND " + real,
    args = selected.args;
  const groups = (field) =>
    db
      .prepare(
        "SELECT " +
          field +
          " AS label,count(*) AS n FROM cases WHERE " +
          where +
          " GROUP BY " +
          field +
          " ORDER BY n DESC,label LIMIT 100",
      )
      .all(...args);
  const total = db
    .prepare("SELECT count(*) AS n FROM cases WHERE " + where)
    .get(...args).n;
  const associations = db
    .prepare(
      `SELECT a,b,reason FROM associations WHERE state='accepted'
    AND a IN (SELECT id FROM cases WHERE visibility='published' AND ${real}) AND b IN (SELECT id FROM cases WHERE visibility='published' AND ${real}) AND (a IN (SELECT id FROM cases WHERE ${where}) OR b IN (SELECT id FROM cases WHERE ${where})) LIMIT 100`,
    )
    .all(...args, ...args);
  return {
    total,
    states: groups("classification"),
    frequency: groups("substr(day,1,7)"),
    regions: groups("region"),
    constellations: groups("constellation"),
    quality: groups("quality"),
    associations,
    explanations: db
      .prepare(
        `SELECT category AS label,count(*) AS n FROM feedback WHERE kind='explanation' AND status='approved' AND case_id IN (SELECT id FROM cases WHERE ${where}) GROUP BY category ORDER BY n DESC`,
      )
      .all(...args),
    resolved: db
      .prepare(
        `SELECT id,day,constellation,assessment FROM cases WHERE ${where} AND classification='Identified'
       ORDER BY (SELECT max(events.id) FROM events WHERE case_id=cases.id) DESC LIMIT 10`,
      )
      .all(...args),
  };
}
