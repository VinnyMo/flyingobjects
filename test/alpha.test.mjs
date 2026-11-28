import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import {randomBytes,randomUUID} from "node:crypto";
import {digest} from "../server/archive-db.mjs";

import { alphaService } from "../server/alpha.mjs";
import { dayMs, grant, openArchive } from "../server/archive-db.mjs";

const origin = "https://sky.example";
const region = "United States · Iowa";
const original = Buffer.from("synthetic original with private metadata");
const derivative = Buffer.from("synthetic public derivative");

function publication(changes = {}) {
  return {
    day: "2026-04-10", timeBlock: "18–24", region, constellation: "Orion",
    description: "Synthetic distant light", characteristics: "Steady amber",
    ...changes,
  };
}

function harness(t,options={}) {
  const directory = mkdtempSync(join(tmpdir(), "flyingobjects-test-"));
  const db = openArchive(directory);
  let now = Date.parse("2026-04-12T00:00:00Z");
  const service = alphaService({
    ...options,directory, origin, clock: () => now,
    processor: async bytes => {
      assert.deepEqual(bytes, original);
      return derivative;
    },
  });
  t.after(() => {
    service.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  });

  async function request(route, { cookie = "", body, headers = {}, status = 200 } = {}) {
    const writing = body !== undefined;
    const req = Readable.from(writing ? [Buffer.from(JSON.stringify(body))] : []);
    Object.assign(req, {
      method: writing ? "POST" : "GET", url: "/api/alpha/" + route,
      headers: { cookie, origin, "x-flying-objects": "1", "content-type": "application/json", ...headers },
    });
    const out = new Map();
    let payload;
    const res = {
      statusCode: 200,
      setHeader: (key, value) => out.set(key.toLowerCase(), value),
      end: data => { payload = data; },
    };
    await service.handle(req, res);
    assert.equal(res.statusCode, status, route + " " + String(payload));
    assert.match(out.get("cache-control"), /no-store/);
    return { headers: out, payload: Buffer.isBuffer(payload) ? payload : JSON.parse(payload) };
  }

  async function signIn(role) {
    if(role==="admin"){const id=randomUUID(),token=randomBytes(32).toString("base64url");db.prepare("INSERT INTO accounts VALUES(?,?)").run(id,role);db.prepare("INSERT INTO sessions VALUES(?,?,?)").run(digest(token),id,now+7*dayMs);return {cookie:"__Host-fo_session="+token};}
    const code = grant(db, role, now);
    const { headers, payload } = await request("session", { body: { code } });
    assert.equal(payload.role, role);
    const cookie = headers.get("set-cookie").split(";")[0];
    return { code, cookie, setCookie: headers.get("set-cookie") };
  }

  function submit(cookie, changes = {}, overrides = {}) {
    return request("submissions", {
      cookie, body: { consent: true, publication: publication(changes), photo: original.toString("base64") },
      status: 201, ...overrides,
    });
  }
  return { db, request, signIn, submit, advance: ms => { now += ms; } };
}

test("invitations, session expiration, logout and same-origin controls", async t => {
  const { request, signIn, advance } = harness(t);
  const { cookie, setCookie, code } = await signIn("observer");
  for (const flag of ["__Host-fo_session=", "Secure", "HttpOnly", "SameSite=Strict", "Path=/"])
    assert.ok(setCookie.includes(flag));
  await request("session", { body: { code }, status: 403 });
  await request("mine", { status: 401 });
  await request("mine", { cookie: "other-"+cookie, status:401 });
  await request("mine", { cookie: "ui=dark; "+cookie });
  await request("moderation", { cookie, status: 403 });
  for (const headers of [{ origin: "https://unrelated.example" }, { "x-flying-objects": "" }])
    await request("session", { cookie, headers, body: { logout: true }, status: 403 });
  assert.equal((await request("session", { cookie, body: {} })).payload.role, "observer");
  await request("session", { cookie, body: { logout: true } });
  await request("mine", { cookie, status: 401 });
  const admin = await signIn("admin");
  advance(7 * dayMs);
  await request("moderation", { cookie: admin.cookie, status: 401 });
});

test("publication needs consent, approval and elapsed time; duplicate submission reuses a case", async t => {
  const { db, request, signIn, submit, advance } = harness(t);
  const owner = (await signIn("observer")).cookie;
  const other = (await signIn("observer")).cookie;
  const admin = (await signIn("admin")).cookie;
  const raw = { publication: publication({ day: "2026-04-11" }), photo: original.toString("base64") };
  await submit(owner, {}, { body: raw, status: 400 });
  const body = { ...raw, consent: true, latitude: 12.3456789, rawSensorDetails: "private-fixture" };
  const headers = { "idempotency-key": "fixture-unique-nonce" };
  const first = (await submit(owner, {}, { body, headers })).payload;
  assert.equal(first.status, "pending");
  const route = "cases/" + first.id;
  assert.deepEqual((await submit(owner, {}, { body, headers, status: 200 })).payload, first);
  assert.equal(db.prepare("SELECT count(*) AS n FROM cases").get().n, 1);
  assert.equal((await request("mine", { cookie: owner })).payload[0].id, first.id);
  assert.deepEqual((await request("mine", { cookie: other })).payload, []);
  for (const cookie of ["", other]) {
    await request(route, { cookie, status: 404 });
    await request(route + "/image", { cookie, status: 404 });
  }
  assert.equal((await request("cases")).payload.total, 0);
  assert.equal((await request("research")).payload.total, 0);
  assert.equal((await request("moderation", { cookie: admin })).payload.cases[0].id, first.id);
  const approve = { action: "approve" };
  await request(route + "/moderate", { cookie: owner, body: approve, status: 403 });
  advance(dayMs - 1);
  await request(route + "/moderate", { cookie: admin, body: approve, status: 409 });
  advance(1);
  await request(route + "/moderate", { cookie: admin, body: approve });
  const details = (await request(route)).payload;
  assert.equal(details.region, region);
  assert.equal(details.visibility, "published");
  assert.equal(details.history.length, 1);
  for (const key of ["owner", "photo", "created", "latitude", "rawSensorDetails"])
    assert.equal(Object.hasOwn(details, key), false);
  assert.equal(JSON.stringify(details).includes("private-fixture"), false);
  const image = await request(route + "/image");
  assert.deepEqual(image.payload, derivative);
  assert.equal(image.headers.get("content-type"), "image/jpeg");
  assert.equal((await request("research")).payload.total, 1);
});

test("accepted historical links, approved explanations and published cases alone contribute to research", async t => {
  const { request, signIn, submit } = harness(t);
  const admin = (await signIn("admin")).cookie;
  const owner = (await signIn("observer")).cookie;
  const witness = (await signIn("observer")).cookie;
  async function publish(cookie, changes) {
    const id = (await submit(cookie, changes)).payload.id;
    await request("cases/" + id + "/moderate", { cookie: admin, body: { action: "approve" } });
    return id;
  }
  const a = await publish(owner, {});
  const b = await publish(witness, {});
  await publish(owner, { description: "Second description from the same observer" });
  const route = "cases/" + a;
  const peers = async cookie => (await request(route, { cookie })).payload.related;
  const adminPeers = await peers(admin);
  assert.deepEqual(adminPeers.map(p => p.id), [b]);
  assert.equal(adminPeers[0].state, "proposed");
  assert.ok(adminPeers[0].reasons.some(r => /constellation/i.test(r)));
  assert.deepEqual(await peers(), []);
  const link = route + "/associate";
  await request(link, { cookie: witness, body: { other: b, state: "accepted" }, status: 403 });
  await request(link, { cookie: admin, body: { other: b, state: "rejected" } });
  assert.equal((await peers(admin))[0].state, "rejected");
  assert.deepEqual(await peers(), []);
  await request(link, { cookie: admin, body: { other: b, state: "accepted" } });
  assert.equal((await peers())[0].state, "accepted");
  assert.ok((await request("cases/" + b)).payload.related.some(p => p.id === a));
  const explanation = { kind: "explanation", category: "Meteor", note: "Synthetic explanation" };
  const report = { kind: "report", note: "Private moderation note" };
  await request(route + "/feedback", { body: explanation, status: 401 });
  for (const body of [explanation, report])
    await request(route + "/feedback", { cookie: witness, body, status: 201 });
  assert.deepEqual((await request(route)).payload.explanations, []);
  const queue = (await request("moderation", { cookie: admin })).payload.feedback;
  assert.equal(queue.length, 2);
  for (const row of queue)
    await request("feedback/" + row.id, { cookie: admin, body: { decision: "approved" } });
  const caseFile = (await request(route)).payload;
  assert.deepEqual(caseFile.explanations, [{ category: "Meteor", note: "Synthetic explanation" }]);
  assert.equal(JSON.stringify(caseFile).includes(report.note), false);
  await request(route + "/moderate", { cookie: admin,
    body: { action: "assess", classification: "Identified", quality: "High", assessment: "Reviewed synthetic evidence" } });
  const dashboard = (await request("research")).payload;
  assert.equal(dashboard.total, 3);
  assert.equal(dashboard.associations.length, 1);
  assert.deepEqual(dashboard.explanations, [{ label: "Meteor", n: 1 }]);
  assert.equal(dashboard.resolved[0].id, a);
  await request(route + "/withdraw", { cookie: witness, body: {}, status: 403 });
  await request(route + "/withdraw", { cookie: owner, body: {} });
  await request(route, { status: 404 });
  await request(route + "/image", { cookie: owner, status: 404 });
  assert.equal((await request("research")).payload.total, 2);
  assert.deepEqual((await request("cases/" + b)).payload.related, []);
  assert.deepEqual((await request("research")).payload.associations, []);
  assert.deepEqual((await request("research")).payload.explanations, []);
});

test("paginated public search combines filters across pages", async t => {
  const { request, signIn, submit } = harness(t);
  const admin = (await signIn("admin")).cookie;
  for (let group = 0; group < 3; group++) {
    const owner = (await signIn("observer")).cookie;
    for (let i = 0; i < 8; i++) {
      const id = (await submit(owner, { description: "Pagination fixture " + group + "-" + i })).payload.id;
      await request("cases/" + id + "/moderate", { cookie: admin,
        body: { action: "approve", quality: i === 0 ? "Low" : "Moderate" } });
    }
  }
  const query = new URLSearchParams({
    day: "2026-04-10", region, constellation: "Orion", quality: "Moderate",
    classification: "Awaiting investigation", q: "PAGINATION fixture",
  });
  const pages = await Promise.all([1, 2].map(async page => (await request("cases?" + query + "&page=" + page)).payload));
  assert.deepEqual(pages.map(p => [p.page, p.total, p.rows.length]), [[1, 21, 20], [2, 21, 1]]);
  assert.equal(new Set(pages.flatMap(page => page.rows.map(row => row.id))).size, 21);
  assert.equal((await request("research?" + query)).payload.total, 21);
  query.set("day", "2026-04-09");
  assert.equal((await request("cases?" + query)).payload.total, 0);
});

test("demonstrations are labeled and excluded from research; re-invitation restores ownership", async t=>{
  const {db,request,signIn,submit}=harness(t);
  const owner=(await signIn("observer")).cookie,admin=(await signIn("admin")).cookie;
  const id=(await submit(owner)).payload.id;
  await request("cases/"+id+"/moderate",{cookie:admin,body:{action:"approve",demo:true}});
  assert.equal((await request("cases/"+id)).payload.demo,1);
  assert.equal((await request("research")).payload.total,0);
  await request("session",{cookie:owner,body:{logout:true}});
  const code=grant(db,"observer",Date.parse("2026-04-12T00:00:00Z"),id);
  const login=await request("session",{body:{code}});
  assert.equal((await request("mine",{cookie:login.headers.get("set-cookie").split(";")[0]})).payload[0].id,id);
});

test("the media ceiling survives multiple accounts and withdrawals release space", async t=>{
  const {request,signIn,submit}=harness(t,{storageLimit:derivative.length});
  const owner=(await signIn("observer")).cookie,other=(await signIn("observer")).cookie;
  const id=(await submit(owner)).payload.id;
  await submit(other,{}, {status:507});
  await request("cases/"+id+"/withdraw",{cookie:owner,body:{}});
  await submit(other);
});
test("submissions are rate limited per observer, including unsuccessful attempts",async t=>{
  const {signIn,submit}=harness(t),cookie=(await signIn("observer")).cookie;
  for(let i=0;i<10;i++)await submit(cookie,{}, {body:{consent:false},status:400});
  await submit(cookie,{}, {status:429});
});
test("observers register and return using a password without gaining moderator rights",async t=>{
  const {db,request}=harness(t);
  const credentials={username:"Night_Owl",password:"synthetic-long-password"};
  assert.deepEqual((await request("session")).payload,{role:"guest"});
  await request("session",{body:{...credentials,action:"register",role:"admin"},status:400});
  const result=await request("session",{body:{...credentials,action:"register"}});
  const cookie=result.headers.get("set-cookie").split(";")[0];
  assert.equal((await request("session",{cookie})).payload.role,"observer");
  await request("moderation",{cookie,status:403});
  await request("session",{body:{...credentials,action:"register"},status:409});
  await request("session",{body:{...credentials,action:"login",password:"synthetic-wrong-password"},status:403});
  await request("session",{body:{...credentials,action:"login"}});
  const member=db.prepare("SELECT * FROM members").get();assert.equal(member.username,"night_owl");assert.equal(member.hash.length,32);
});
test("moderators see duplicate and location evidence, and acknowledge a mismatch",async t=>{
  const {request,signIn,submit}=harness(t);const owner=(await signIn("observer")).cookie,admin=(await signIn("admin")).cookie;
  const first=(await submit(owner,{method:"Imported photograph",regionCheck:"Different"})).payload;
  await submit(owner,{method:"Camera frame"});
  const route="cases/"+first.id;
  assert.equal((await request(route,{cookie:admin})).payload.evidence.duplicates,1);
  assert.equal((await request(route,{cookie:owner})).payload.evidence,undefined);
  await request(route+"/moderate",{cookie:admin,body:{action:"approve"},status:409});
  await request(route+"/moderate",{cookie:admin,body:{action:"approve",reviewMismatch:true,assessment:"Manually reviewed region discrepancy."}});
});

test("administrator controls moderator lifecycle, permissions and audit",async t=>{
  const {request,db,signIn,advance}=harness(t);
  const admin=(await signIn("admin")).cookie,observer=(await signIn("observer")).cookie;
  const issue=async()=>(await request("staff/invite",{cookie:admin,body:{}})).payload;
  await request("staff/invite",{cookie:observer,body:{},status:403});
  const revoked=await issue();assert.ok(!JSON.stringify((await request("staff",{cookie:admin})).payload).includes(revoked.code));
  await request("staff/revoke",{cookie:admin,body:{id:revoked.id}});
  const redeem=(code,status=200,cookie=observer)=>request("staff/redeem",{cookie,body:{code},status});
  await redeem(revoked.code,400);await redeem("invalid",400);
  const expired=await issue();advance(dayMs+1);await redeem(expired.code,400);
  const accepted=await issue();await redeem(accepted.code);
  await redeem(accepted.code,400,(await signIn("observer")).cookie);
  await request("moderation",{cookie:observer});
  await request("staff",{cookie:observer,status:403});
  await request("staff/invite",{cookie:observer,body:{},status:403});
  const id=db.prepare("SELECT id FROM accounts WHERE role='moderator'").get().id;
  await request("staff/account",{cookie:admin,body:{id,role:"admin"},status:400});
  await request("staff/account",{cookie:admin,body:{id,role:"observer"}});
  await request("moderation",{cookie:observer,status:401});
  assert.ok((await request("staff",{cookie:admin})).payload.audit.some(a=>a.action==="redeem moderator invitation"));
});
test("password change keeps account and invalidates other sessions",async t=>{
  const {request}=harness(t),user={username:"returner",password:"original-synthetic-password"};
  const signin=async(action)=> (await request("session",{body:{action,...user}})).headers.get("set-cookie").split(";")[0];
  const first=await signin("register"),second=await signin("login");
  await request("password",{cookie:first,body:{current:"wrong",password:"changed-synthetic-password"},status:403});
  await request("password",{cookie:first,body:{current:user.password,password:"changed-synthetic-password"}});
  await request("mine",{cookie:second,status:401});await request("mine",{cookie:first});
  await request("session",{body:{action:"login",...user},status:403});
  user.password="changed-synthetic-password";await signin("login");
});
