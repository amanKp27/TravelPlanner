import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {setTimeout as sleep} from "node:timers/promises";

const gateway=process.env.GATEWAY_URL || "http://localhost:4000";
const ops=process.env.OPS_URL || "http://127.0.0.1:4010";
async function request(path,token,body,status=200){
  const response=await fetch(gateway+path,{method:body?"POST":"GET",
    headers:{"Content-Type":"application/json",...(token && {Authorization:"Bearer "+token})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,status,path+" HTTP "+response.status);
  return response.json();
}
async function account(){
  const session=await request("/signup",null,{email:randomUUID()+"@example.test",password:randomUUID()},201);
  assert.ok(session.token);
  return session.token;
}
test("review links are account-bound and leave booking history empty",async()=>{
  await request("/bookings","invalid",undefined,401);
  const owner=await account();
  const other=await account();
  const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  // Keep generated fares out of the concurrent Goa search snapshot.
  const plan=await request("/assistant/options",owner,{from:"Mumbai",to:"Delhi",checkIn:date(14),checkOut:date(17),railOnly:false});
  const path="/assistant/options/"+plan.chatId;
  await request(path,other,undefined,404);
  const reviewed=await request(path,owner);
  assert.ok(reviewed.proposal.parts.length);
  assert.deepEqual(reviewed.proposal,plan.proposal);
  assert.deepEqual((await request("/bookings",owner)).bookings,[]);
});
test("operations reports all backends and receives correlated requests",async()=>{
  const response=await fetch(gateway+"/bookings");
  assert.equal(response.status,401);
  const id=response.headers.get("x-request-id");
  assert.ok(id);
  for(let attempt=0;attempt<12;attempt++){
    const {services,recent}=await (await fetch(ops+"/data")).json();
    if(services.length===7 && services.every(s=>s.status==="ready") && recent.some(e=>e.id===id))return;
    await sleep(1000);
  }
  assert.fail("Missing service health or gateway request in dashboard");
});
