import test from "node:test";
import assert from "node:assert/strict";
import {noteDestination,popular} from "./src/trends.js";
import {googleOffers} from "./src/duffel.js";
import {providerPool} from "./src/providerPool.js";
import {distance,optimize} from "../../frontend/src/route.js";
import {readTicket} from "../../frontend/src/ticket.js";
import {indianRail} from "../../frontend/src/rail.js";

test("trends only include repeated featured city searches in the current window",()=>{
  const query={kind:"flight",destination:"Goa, IN"};
  for(let i=0;i<3;i++){
    noteDestination({...query,destination:"other"},0);
    noteDestination({...query,bookingToken:"x"},0);
  }
  assert.deepEqual(popular(0),[]);
  for(let i=0;i<3;i++)noteDestination(query,0);
  assert.deepEqual(popular(0),["Goa"]);
  assert.deepEqual(popular(86400000),[]);
});

test("cache joins identical requests, isolates keys, expires and resets quotas at UTC midnight",async()=>{
  let now=0,calls=0;
  const pool=providerPool(()=>now);
  const search=(key="a")=>pool("primary",key,{kind:"hotel"},2,async()=>[++calls]);
  assert.deepEqual(await Promise.all([search(),search()]).then(rows=>rows.map(r=>r.offers)),[[1],[1]]);
  assert.equal((await search()).cached,true);
  assert.deepEqual((await search("b")).offers,[2]);
  now=301000;
  await assert.rejects(search(),{status:429});
  now=86400000;
  assert.deepEqual((await search()).offers,[3]);
});

test("failed searches and seller requests are never replayed from cache",async()=>{
  let count=0;
  const pool=providerPool();
  const run=input=>pool("p","k",input,10,async()=>{if(!count++) throw new Error("down");return [count];});
  await assert.rejects(run({}));
  assert.deepEqual((await run({})).offers,[2]);
  await run({bookingToken:"xyz"});
  assert.deepEqual((await run({bookingToken:"xyz"})).offers,[4]);
});

test("SearchAPI backs up flights and hotels without forwarding SerpApi tokens",async t=>{
  const date="2030-03-05";
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    if(url.hostname==="serpapi.com")return new Response(null,{status:429});
    assert.equal(url.hostname,"www.searchapi.io");
    assert.equal(opts.headers.Authorization,"Bearer secondary");
    assert.equal(url.searchParams.get("currency"),"INR");
    if(url.searchParams.get("engine")==="google_hotels")return Response.json({properties:[
      {name:"Inn",total_price:{extracted_price:3000},rating:4.1,link:"javascript:alert()"}]});
    assert.equal(url.searchParams.get("flight_type"),"one_way");
    return Response.json({best_flights:[{price:2000,flights:[{airline:"Air",flight_number:"AB 12",
      departure_airport:{id:"BOM",date,time:"10:00"},arrival_airport:{id:"GOI",date,time:"11:00"}}]}]});
  });
  const input={kind:"flight",origin:"Mumbai",destination:"Goa",departure:date};
  const data=await googleOffers(input,"primary","secondary");
  assert.equal(data.provider,"searchapi");
  assert.equal(data.offers[0].segments[0].arrival,date+" 11:00");
  await assert.rejects(googleOffers({...input,bookingToken:"seller"},"primary","secondary"),/quota/);
  const stay=await googleOffers({kind:"hotel",destination:"Goa",checkIn:date,checkOut:"2030-03-08"},"primary","secondary");
  assert.equal(stay.offers[0].amount,3000);
  assert.equal(stay.offers[0].nightly,false);
  assert.match(stay.offers[0].link,/^https:/);
});

test("Indian rail search uses local stops and hides trains that do not run",async t=>{
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.deepEqual(JSON.parse(options.body),{from:"CSMT",to:"MAO",date:"2030-01-02"});
    const train={number:"12345",dep_time:"10:00",arr_time:"13:00",from_stop:{stn_code:"LTT",dep_time:600},to_stop:{stn_code:"MAO",arr_time:780}};
    return Response.json({trains:[train,{...train,runs_today:false}]});
  });
  const {trains}=await indianRail("Mumbai","Goa","2030-01-02");
  assert.equal(trains.length,1);
  assert.equal(trains[0].minutes,180);
  assert.equal(trains[0].from,"LTT");
});

test("route improves distance and preserves endpoints and original order",()=>{
  const points=[0,2,1,3].map(lon=>({coordinates:[12,lon]}));
  const best=optimize(points);
  assert.ok(distance(best)<distance(points));
  assert.deepEqual(best,[points[0],points[2],points[1],points[3]]);
});

test("import reads single calendar events and labeled text and masks identifiers",()=>{
  const ticket=readTicket("BEGIN:VEVENT\r\nSUMMARY:Hotel\r\nLOCATION:Panaji\r\nDTSTART;VALUE=DATE:20300305\r\nDTEND:20300308\r\nEND:VEVENT");
  assert.equal(ticket.date,"2030-03-05");
  assert.equal(ticket.end,"2030-03-08");
  assert.equal(ticket.category,"Hotel");
  assert.equal(readTicket("Train: Express\nPNR: 1234567890").suffix,"7890");
  assert.throws(()=>readTicket("BEGIN:VEVENT\nBEGIN:VEVENT"));
});
