import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import express from "express";
import jwt from "jsonwebtoken";
import {ChatGoogle} from "@langchain/google";

test("Mira routes, revises and reopens an owner-scoped plan without provider calls",async t=>{
  Object.assign(process.env,{PLANS_DB:":memory:",PLANS_DATABASE_URL:"",GOOGLE_API_KEY:"test",
    GEMINI_MODEL:"gemini-2.5-flash",JWT_SECRET:"local-fixture-only",SEARCH_SERVICE_URL:"http://inventory.test"});
  const trip={from:"Mumbai",to:"Goa",checkIn:"2032-01-01",checkOut:"2032-01-02",mode:"fly",adults:1};
  t.mock.method(ChatGoogle.prototype,"invoke",async messages=>({
    text:messages[0].content.includes("Extract a trip")?JSON.stringify({...trip,view:"Stays"}):
      "A short break\nSTOP|2032-01-01|09:00|Beach|Breakfast\nSTOP|2032-01-02|10:00|Market|Walk"
  }));
  const realFetch=globalThis.fetch;
  let calls=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url.host,"inventory.test");calls++;
    if(url.pathname==="/search/location")return Response.json({city:url.searchParams.get("city")});
    const query=JSON.parse(options.body);
    const offers=query.kind==="hotel"?[{id:"basic",name:"Inn",amount:1500,rating:3},{id:"deluxe",name:"Deluxe Inn",amount:3000,rating:5}]:
      query.kind==="flight"?[{id:"flight",amount:2000,segments:[{arrival:query.departure+" 12:00"}]}]:[];
    return Response.json({mode:"serpapi",offers});
  });
  const {registerLive}=await import("./live.js");
  const app=express();app.use(express.json());await registerLive(app);
  const server=app.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(()=>server.close());
  const request=async(body,path="",owner="a",status=200)=>{
    const r=await realFetch("http://127.0.0.1:"+server.address().port+"/assistant/plans"+path,{
      method:body?"POST":"GET",body:JSON.stringify(body),headers:{"Content-Type":"application/json",
        Authorization:"Bearer "+jwt.sign({sub:owner},process.env.JWT_SECRET)}});
    assert.equal(r.status,status);return r.json();
  };
  const first=await request({message:"Find hotels in Goa"});
  assert.equal(first.presentation.view,"Stays");
  const {id,revision}=first;
  const previous=calls;
  const edit={message:"Use Inn",id,revision,stayId:"basic"};
  await request({...edit,stayId:"unknown"},"","a",400);
  const next=await request(edit);
  assert.equal(next.choice.hotel.id,"basic");
  assert.equal(next.presentation.previousTotal,7000);
  assert.equal(next.choice.total,5500);
  assert.deepEqual(next.inventory,first.inventory);
  assert.equal(calls,previous);
  await request(edit,"","a",409);
  await request(undefined,"/"+id,"b",404);
  assert.equal((await request(undefined,"/"+id)).choice.hotel.id,"basic");
});
