// Explicit local integration check. Uses a private flight and removes only its own fixtures.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {once} from "node:events";
import express from "express";
import {prisma} from "./src/db.js";
import {reserve,reserveItinerary} from "./src/reserve.js";
import {cancel,expire,registerLifecycle,queueRefunds,release} from "./src/lifecycle.js";

const id=randomUUID(), owner=randomUUID();
const input={itemType:"FLIGHT",itemId:id,quantity:1};
const seats=async()=> (await prisma.$queryRaw`SELECT "seatsAvailable" AS n FROM search.flights WHERE id=${id}`)[0].n;
const app=express();
process.env.ADMIN_USER_IDS=owner;
registerLifecycle(app,(req,res,next)=>{req.user={id:owner};next();});
const server=app.listen(0,"127.0.0.1");
await once(server,"listening");
try{
  const response=await fetch("http://127.0.0.1:"+server.address().port+"/bookings/analytics");
  assert.equal(response.status,200);
  assert.ok(Array.isArray((await response.json()).rows));
  console.log("Admin analytics returned aggregates");
  await prisma.$executeRaw`INSERT INTO search.flights
    (id,airline,"flightNumber",origin,destination,"destinationCity","departureTime","arrivalTime","priceInr","seatsAvailable")
    VALUES (${id},'Lifecycle fixture','FIX-01','ZZZ','ZZY','Fixture',now()+interval '5 days',now()+interval '6 days',1200,1)`;
  const {booking}=await reserve(owner,input);
  assert.equal(await seats(),0);
  assert.ok(booking.holdUntil>new Date());
  assert.equal((await cancel(randomUUID(),booking.id)).status,404);
  await Promise.all([cancel(owner,booking.id),cancel(owner,booking.id)]);
  assert.equal(await seats(),1);
  const second=(await reserve(owner,input)).booking;
  await prisma.booking.update({where:{id:second.id},data:{holdUntil:new Date(0)}});
  await Promise.all([expire(),expire()]);
  assert.equal(await seats(),1);
  assert.equal((await prisma.booking.findUnique({where:{id:second.id}})).cancelReason,"EXPIRED");
  console.log("Ownership, concurrent cancellation, expiry and exact seat release passed");
  const group={tripId:randomUUID(),travelerName:"Test",travelerEmail:"guest@example.test"};
  const outbound={...input,tripLeg:"Outbound",expectedTotalInr:1200,requestId:randomUUID()};
  const missing={...outbound,itemId:id+"z",tripLeg:"Return",requestId:randomUUID()};
  const failed=await reserveItinerary(owner,[outbound,missing],group);
  assert.equal(failed.status,404);
  assert.equal(await seats(),1);
  assert.equal(await prisma.booking.count({where:{tripId:group.tripId}}),0);
  const attempts=await Promise.all([1,2].map(()=>reserveItinerary(owner,[outbound],group)));
  assert.equal(attempts[0].bookings[0].id,attempts[1].bookings[0].id);
  assert.equal(await seats(),0);
  const mismatch=await reserveItinerary(owner,[{...outbound,expectedTotalInr:25}],group);
  assert.equal(mismatch.status,409);
  await cancel(owner,attempts[0].bookings[0].id);
  assert.equal(await seats(),1);
  console.log("Batch rollback, simultaneous retries and changed approval rejection passed");
  // Roll back the synthetic capture and refund before any worker can see them.
  await assert.rejects(prisma.$transaction(async tx=>{
    const paid=await tx.booking.create({data:{userId:owner,itemType:"HOTEL",itemId:id,
      checkIn:new Date("2035-01-01"),checkOut:new Date("2035-01-02"),totalPriceInr:800,status:"CONFIRMED"}});
    const key=randomUUID();
    await tx.$executeRaw`INSERT INTO payment.payments
      (id,"userId","bookingId","idempotencyKey","amountInr",status,"gatewayReference")
      VALUES (${key},${owner},${paid.id},${key},800,'SUCCEEDED','fixture')`;
    await release(tx,paid,"TRAVELER");
    await queueRefunds(tx,paid.id);
    assert.equal(await tx.refund.count({where:{bookingId:paid.id,state:"REQUESTED"}}),1);
    throw new Error("rollback synthetic refund");
  }),/rollback synthetic refund/);
  console.log("Repeated refund requests queued once and rolled back");
}finally{
  server.close();
  await prisma.booking.deleteMany({where:{itemId:id,userId:owner}});
  await prisma.$executeRaw`DELETE FROM search.flights WHERE id=${id}`;
  await prisma.$disconnect();
}
