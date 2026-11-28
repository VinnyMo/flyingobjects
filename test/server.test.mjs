import test from 'node:test';
import assert from 'node:assert/strict';
import {makeServer} from '../server/server.mjs';
test('regional traffic is independent of sky orientation', async t=>{
  const regional={region:async id=>({status:id==="columbus"?"live":"unknown-region"})};
  const server=makeServer({regional});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url="http://127.0.0.1:"+server.address().port;
  assert.equal((await fetch(url+"/api/sky")).status,404);
  assert.deepEqual(await (await fetch(url+"/api/regions/columbus")).json(),{status:"live"});
  assert.equal((await fetch(url+"/api/health",{method:"POST"})).status,405);
});
