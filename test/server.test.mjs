import test from "node:test";
import assert from "node:assert/strict";
import { makeServer, simulatedSnapshot } from "../server/server.mjs";
async function open(t, provider) {
  const server = makeServer({ provider });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port;
}
test("one snapshot shared across concurrent clients, no observer inputs", async (t) => {
  let calls = 0;
  const url = await open(t, (...args) => {
    calls++;
    return simulatedSnapshot(...args);
  });
  const data = await Promise.all(
    Array.from({ length: 20 }, async () =>
      (await fetch(url + "/api/sky")).json(),
    ),
  );
  assert.equal(calls, 1);
  assert.equal(data[0].source, "simulated");
  assert.deepEqual(data[0], data[19]);
  assert.equal((await fetch(url + "/api/sky?lat=0")).status, 404);
  assert.equal((await fetch(url + "/api/sky", { method: "POST" })).status, 405);
  assert.equal((await (await fetch(url + "/api/health")).json()).status, "ok");
});
test("provider failure returns unavailable without details and throttles retries", async (t) => {
  let calls = 0;
  const url = await open(t, () => {
    calls++;
    throw Error("private provider detail");
  });
  for (let i = 0; i < 2; i++) {
    const r = await fetch(url + "/api/sky");
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { source: "unavailable" });
  }
  assert.equal(calls, 1);
});

test("expired data survives provider failure and retries back off", async t => {
  let time=100000, calls=0
  const server=makeServer({clock:()=>time,refresh:2,provider:(...args)=>{
    if(++calls>1) throw new Error("mock authentication failure")
    return simulatedSnapshot(...args)
  }})
  await new Promise(done=>server.listen(0,"127.0.0.1",done))
  t.after(()=>new Promise(done=>server.close(done)))
  const get=async()=>(await fetch("http://127.0.0.1:"+server.address().port+"/api/sky")).json()
  const first=await get()
  time+=2000;assert.deepEqual(await get(),first);assert.equal(calls,2)
  time+=3999;await get();assert.equal(calls,2)
  time+=1;await get();assert.equal(calls,3)
})
