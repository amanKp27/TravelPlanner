import test from "node:test";
import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import {stopDetails} from "../frontend/src/stopDetails.js";

const describe=(place,notes,research)=>stopDetails({place,notes},"Singapore","2027-01-06",research);
test("venue names select the longest match, image and hours for the local day",()=>{
  const place=describe("Explore Fort Canning Park","Visit the gardens",{places:[
    {name:"Canning Park",photo:"other"},
    {name:"Fort Canning Park",photo:"park",hours:{wednesday:"Open 24 hours"}}
  ]});
  assert.equal(place.photo,"park");
  assert.equal(place.hours,"Open 24 hours");
  assert.equal(describe("Hotel Luna","Check-in",{hotels:[{name:"Hotel Luna",gallery:["room"]}]}).photo,"room");
  assert.equal(describe("Parkside","Visit",{places:[{name:"Park",photo:"other"}]}).photo,undefined);
});
test("flight stops keep their own airport and use different activity images",()=>{
  const stops=[describe("Delhi (DEL)","Depart"),describe("Bangkok (BKK)","Transit at airport"),describe("Singapore (SIN)","Arrive at Changi")];
  assert.deepEqual(stops.map(s=>s.category),["Departure","Transit","Arrival"]);
  assert.equal(new URL(stops[1].mapUrl).searchParams.get("query"),"Bangkok (BKK) airport");
  assert.equal(new Set(stops.map(s=>s.asset)).size,3);
  for(const s of [...stops,describe("Unknown venue","Visit")])
    assert.ok(existsSync(new URL("../frontend/public/stops/"+s.asset+".jpg",import.meta.url)));
});