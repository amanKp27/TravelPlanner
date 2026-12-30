import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const base = process.env.GATEWAY_URL || "http://127.0.0.1:18100";
async function request(path,token,body,method=body?"POST":"GET",expected=200) {
  const response = await fetch(base+path,{
    method,signal:AbortSignal.timeout(25000),
    headers:{"Content-Type":"application/json",...(token && {Authorization:"Bearer "+token})},
    body:JSON.stringify(body)
  });
  assert.equal(response.status,expected,path+" HTTP "+response.status);
  return response.json();
}

test("single-host deployment serves the app, protects private routes and isolates trip data",async()=>{
  assert.equal((await request("/health")).service,"gateway");
  assert.match(await (await fetch(base+"/")).text(),/id="root"/);
  for(const path of ["/internal/telemetry","/.env","/ops"])assert.equal((await fetch(base+path)).status,404);
  const create=async()=> (await request("/signup",null,{email:randomUUID()+"@example.test",password:randomUUID()},"POST",201)).token;
  const [owner,guest]=await Promise.all([create(),create()]);
  const root="/assistant/tools";
  await request("/assistant/preferences",owner,{details:"quiet beach"},"PUT");
  assert.equal((await request("/assistant/plans",owner)).preferences,"quiet beach");
  assert.equal((await request("/assistant/plans",guest)).preferences,"");
  const item=await request(root,owner,{kind:"destination",name:"Jaipur"},"POST",201);
  assert.equal((await request(root,guest)).entries.length,0);
  assert.equal((await request(root,owner)).entries[0].id,item.id);
  await request(root+"/entries/"+item.id,owner,undefined,"DELETE");
  const suggestions=await request("/search/destinations?q=singap");
  assert.ok(suggestions.destinations.includes("Singapore, SG"));
  const day=n=>new Date(Date.now()+86400000*n).toISOString().slice(0,10);
  const proposal=await request("/assistant/options",owner,{from:"Mumbai",to:"Singapore",checkIn:day(22),checkOut:day(25),railOnly:false});
  assert.ok(proposal.proposal.parts.length);
  await request("/assistant/options/"+proposal.chatId,guest,undefined,"GET",404);
  assert.deepEqual((await request("/bookings",owner)).bookings,[]);
});
