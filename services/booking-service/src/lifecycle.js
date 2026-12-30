import { prisma } from "./db.js";
import { todayInIndia } from "../../shared/stays.mjs";

export async function queueRefunds(tx, id) {
  await tx.$executeRaw`
    INSERT INTO booking.refunds ("paymentId","bookingId")
    SELECT id,"bookingId" FROM payment.payments WHERE "bookingId"=${id} AND status='SUCCEEDED'
    ON CONFLICT DO NOTHING`;
}

export async function release(tx, booking, reason) {
  if (booking.status === "CANCELLED") return booking;
  if (booking.itemType === "FLIGHT") {
    const count = await tx.$executeRaw`UPDATE search.flights SET "seatsAvailable"="seatsAvailable"+${booking.quantity},
      version=version+1 WHERE id=${booking.itemId}`;
    if (!count) throw new Error("Missing flight inventory");
  }
  // Dated stays are counted from active bookings. Only legacy stays deducted rooms directly.
  if (booking.itemType === "HOTEL" && !booking.checkIn) {
    const count = await tx.$executeRaw`UPDATE search.hotels SET "roomsAvailable"="roomsAvailable"+${booking.quantity},
      version=version+1 WHERE id=${booking.itemId}`;
    if (!count) throw new Error("Missing hotel inventory");
  }
  const result = await tx.booking.update({where:{id:booking.id},data:{status:"CANCELLED",cancelReason:reason}});
  await queueRefunds(tx,booking.id);
  return result;
}

export async function cancel(userId,id) {
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM booking.bookings WHERE id=${id} AND "userId"=${userId} FOR UPDATE`;
    const b = await tx.booking.findFirst({where:{id,userId}});
    if (!b) return {status:404,error:"Booking not found."};
    if (b.status === "CANCELLED") return {status:200,booking:b};
    if (b.status === "CONFIRMED") {
      const future = b.itemType === "HOTEL" ? b.checkIn?.toISOString().slice(0,10)>todayInIndia()
        : (await tx.$queryRaw`SELECT id FROM search.flights WHERE id=${b.itemId} AND "departureTime">now() AT TIME ZONE 'UTC'`).length;
      if (!future) return {status:409,error:"Confirmed stays must be cancelled before check-in day and flights before departure."};
      const paid = await tx.$queryRaw`SELECT id FROM payment.payments WHERE "bookingId"=${id} AND status='SUCCEEDED' AND "gatewayReference" IS NOT NULL`;
      if (!paid.length) return {status:409,error:"This booking has no refundable provider payment."};
    }
    return {status:200,booking:await release(tx,b,"TRAVELER")};
  });
}

export async function expire() {
  const due = await prisma.booking.findMany({where:{status:"PENDING",holdUntil:{lte:new Date()}},take:100,select:{id:true}});
  for (const {id} of due) {
    await prisma.$transaction(async tx=>{
      const rows = await tx.$queryRaw`SELECT id FROM booking.bookings WHERE id=${id}
        AND status='PENDING' AND "holdUntil" <= now() AT TIME ZONE 'UTC' FOR UPDATE SKIP LOCKED`;
      if (rows.length) await release(tx,await tx.booking.findUnique({where:{id}}),"EXPIRED");
    }).catch(err=>console.error("Could not release hold",id,err.message));
  }
}

export function registerLifecycle(app, auth) {
  const admin = user => (process.env.ADMIN_USER_IDS ?? "").split(",").map(s=>s.trim()).includes(user.id);
  app.get("/bookings/access",auth,(req,res)=>res.json({admin:admin(req.user)}));
  app.get("/bookings/analytics",auth,async(req,res)=>{
    if (!admin(req.user)) return res.status(403).json({error:"Administrator access required."});
    const rows = await prisma.$queryRaw`
      SELECT (b."createdAt"+interval '5 hours 30 minutes')::date AS day,b."itemType"::text AS kind,b.status::text AS status,
        count(*)::int AS count,coalesce(sum(p.received),0)::float AS gross,
        coalesce(sum(p.returned),0)::float AS refunded,coalesce(sum(p.outstanding),0)::float AS outstanding
      FROM booking.bookings b LEFT JOIN (
        SELECT p."bookingId",sum(p."amountInr") received,
          sum(p."amountInr") FILTER (WHERE r.state='PROCESSED') returned,
          sum(p."amountInr") FILTER (WHERE r.state IS NOT NULL AND r.state!='PROCESSED') outstanding
        FROM payment.payments p LEFT JOIN booking.refunds r ON r."paymentId"=p.id
        WHERE p.status='SUCCEEDED' GROUP BY p."bookingId"
      ) p ON p."bookingId"=b.id GROUP BY 1,2,3 ORDER BY 1 DESC`;
    res.json({rows});
  });
  app.post("/bookings/:id/cancel",auth,async(req,res)=>{
    const {status,...body}=await cancel(req.user.id,req.params.id);
    res.status(status).json(body);
  });
  app.post("/bookings/trips/:id/release",auth,async(req,res)=>{
    const count=await prisma.$transaction(async tx=>{
      const rows=await tx.$queryRaw`SELECT b.id FROM booking.bookings b WHERE b."userId"=${req.user.id}
        AND b."tripId"=${req.params.id} AND b.status='PENDING'
        AND NOT EXISTS (SELECT 1 FROM payment.payments p WHERE p."bookingId"=b.id AND p.status='SUCCEEDED')
        ORDER BY b."itemId" FOR UPDATE`;
      for (const {id} of rows) await release(tx,await tx.booking.findUnique({where:{id}}),"TRAVELER");
      return rows.length;
    });
    res.json({released:count});
  });
  async function tick() {
    try { await expire(); } catch(err) {console.error("Hold expiry unavailable",err.message);}
    setTimeout(tick,15000).unref();
  }
  tick();
}
