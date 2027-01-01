import {test} from "node:test";
import assert from "node:assert/strict";
import {groupStays} from "./research.js";

const trip={to:"Goa",checkIn:"2030-05-05",checkOut:"2030-05-07"};
test("nine travelers use three rooms and only one identical lookup",async()=>{
  let calls=0;
  const [hotel]=await groupStays({...trip,adults:9},async q=>{
    calls++;
    assert.equal(q.adults,3);
    return [{id:"0",name:"Beach",nightly:true,amount:1500}];
  });
  assert.equal(calls,1);
  assert.equal(hotel.rooms,3);
  assert.equal(hotel.amount,9000);
  assert.equal(hotel.nightly,false);
});
test("group rates include child ages, reject unmatched hotels and require an adult per room",async()=>{
  const searches=[];
  const offers=await groupStays({...trip,adults:3,childAges:[5,7]},async q=>{
    searches.push(q);
    return [{id:"inn",name:"Inn",amount:q.adults*1000},{id:"1",name:"Other",amount:200}];
  });
  assert.equal(offers.length,1);
  assert.equal(offers[0].amount,3000);
  assert.deepEqual(searches.map(q=>q.childAges).sort(),["5","7"]);
  assert.deepEqual(await groupStays({...trip,adults:1,childAges:[2,3,4,5]},async()=>{throw Error("unexpected lookup");}),[]);
});
