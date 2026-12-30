import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {monitor} from "../services/shared/monitor.mjs";

test("telemetry requires service credentials and omits user data",async t=>{
  const express=createRequire(new URL("../services/gateway/package.json",import.meta.url))("express");
  const app=express();
  process.env.OPS_TOKEN="test-only";
  monitor(app,"gateway");
  app.get("/bookings/:id",(_req,res)=>res.sendStatus(503));
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(()=>server.close());
  const base="http://127.0.0.1:"+server.address().port;
  const request=await fetch(base+"/bookings/private-id?name=traveler",{headers:{authorization:"Bearer private-token","x-request-id":"untrusted"}});
  const url=base+"/internal/telemetry";
  assert.equal((await fetch(url)).status,401);
  const result=await (await fetch(url,{headers:{"x-service-token":"test-only"}})).json();
  assert.equal(result.errors,1);
  assert.equal(result.recent[0].id,request.headers.get("x-request-id"));
  assert.equal(result.recent[0].path,"bookings");
  assert.doesNotMatch(JSON.stringify(result),/private|traveler|untrusted|test-only/);
});
