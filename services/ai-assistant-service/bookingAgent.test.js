import test from "node:test";
import assert from "node:assert/strict";
import {checkout,failure} from "./bookingAgent.js";

const item={itemId:"flight",itemType:"FLIGHT",tripLeg:"Outbound",expectedTotalInr:1000};
const traveler={name:"Test Guest",email:"guest@example.test"};
const quote=async()=>({totalPriceInr:1100});
const decision=review=>({tripId:review.tripId,total:review.total,approved:true});

test("price increases require explicit approval of the new total, and retries reuse the same holds",async()=>{
  let writes=0;
  const agent=checkout([item],traveler,{quote,async reserve(items,group){
    writes++;
    assert.equal(group.travelerName,traveler.name);
    assert.equal(items[0].expectedTotalInr,1100);
    return [{id:"held",tripId:group.tripId,tripLeg:"Outbound",itemId:item.itemId,totalPriceInr:1100}];
  }});
  const review=await agent.prepare();
  assert.equal(review.total,1100);
  const body=decision(review);
  for(const change of [{approved:false},{total:1000},{tripId:"stale"}])
    await assert.rejects(agent.approve({...body,...change}),{status:409});
  assert.equal(writes,0);
  const first=await agent.approve(body);
  assert.deepEqual(first.ids,["held"]);
  assert.deepEqual(await agent.approve(body),first);
  assert.equal(writes,1);
});

test("expired quotes and unavailable inventory cannot create holds",async()=>{
  let time=0;
  const agent=checkout([item],traveler,{quote},()=>time);
  const review=await agent.prepare();
  time=120001;
  await assert.rejects(agent.approve(decision(review)),{status:409});
  const full=checkout([item],traveler,{quote:async()=>{throw failure(409,"Sold out");}});
  await assert.rejects(full.prepare(),{status:409});
});

test("recover a lost commit response by group without a second reservation",async()=>{
  let writes=0;
  const agent=checkout([item],traveler,{quote,
    async reserve(){writes++;throw new Error("timeout");},
    async reconcile(tripId){return [{tripId,id:"found",itemId:item.itemId,tripLeg:"Outbound",totalPriceInr:1100}];}
  });
  const result=await agent.approve(decision(await agent.prepare()));
  assert.deepEqual(result.ids,["found"]);
  assert.equal(writes,1);
});

test("price drift at commit is surfaced without accepting a new amount",async()=>{
  const agent=checkout([item],traveler,{quote,async reserve(){throw failure(409,"Price changed");}});
  await assert.rejects(agent.approve(decision(await agent.prepare())),{status:409});
});