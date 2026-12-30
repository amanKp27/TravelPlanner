import {monitor} from "../../shared/monitor.mjs";
import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import { reserve, reserveItinerary } from "./reserve.js";
import { prisma } from "./db.js";
import { registerLifecycle, release, queueRefunds } from "./lifecycle.js";
import { requireAuth } from "./requireAuth.js";
import {requireServiceToken} from "../../shared/internalAuth.mjs";

dotenv.config();

const requirePaymentService = requireServiceToken("BOOKING_SERVICE_TOKEN");

const app = express();
monitor(app,"booking-service");
const PORT = process.env.PORT || 4003;
const SEARCH_SERVICE_URL =
  process.env.SEARCH_SERVICE_URL || "http://localhost:4002";

app.use(express.json());
registerLifecycle(app, requireAuth);

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "booking-service" });
});

const bookingSchema = z.object({
  itemType: z.enum(["FLIGHT", "HOTEL"]),
  itemId: z.string().min(1),
  quantity: z.coerce.number().int().positive(),
  checkIn: z.iso.date().optional(), checkOut: z.iso.date().optional(),
  requestId: z.uuid().optional(), expectedTotalInr: z.number().nonnegative().optional(),
}).refine(v => v.itemType === "HOTEL" || (!v.checkIn && !v.checkOut), "Stay dates apply only to hotels");

app.post("/bookings/itinerary", requireAuth, asyncHandler(async (req, res) => {
  const meta = z.object({tripId:z.uuid(),travelerName:z.string().trim().min(1).max(100),
    travelerEmail:z.email().max(254)}).optional().safeParse(req.body?.group);
  if (!meta.success) return res.status(400).json({error:"Check the traveler name and contact email."});
  const schema=meta.data ? bookingSchema.safeExtend({tripLeg:z.enum(["Outbound","Stay","Return"])})
    .refine(i=>(i.itemType==="HOTEL")===(i.tripLeg==="Stay")) : bookingSchema;
  const parsed = z.array(schema).min(1).max(3).safeParse(req.body?.items);
  if (!parsed.success || parsed.data.some(i => !i.requestId || i.quantity !== 1 || i.expectedTotalInr == null)) {
    return res.status(400).json({ error: "Each reservation requires an approved price and reference." });
  }
  if (meta.data && (new Set(parsed.data.map(i=>i.tripLeg)).size!==parsed.data.length ||
      new Set(parsed.data.map(i=>i.requestId)).size!==parsed.data.length))
    return res.status(400).json({error:"Choose each leg only once."});
  const { status, ...body } = await reserveItinerary(req.user.id, parsed.data,meta.data);
  res.status(status).json(body);
}));

app.post("/bookings/quote", asyncHandler(async (req, res) => {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { status, ...body } = await reserve(null, parsed.data, { quoteOnly: true });
  res.status(status).json(body);
}));

app.post(
  "/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = bookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { status, ...body } = await reserve(req.user.id, parsed.data);
    return res.status(status).json(body);
  }),
);

app.get(
  "/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const bookings = await prisma.booking.findMany({
      where: { userId: req.user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        tripId:true,tripLeg:true,travelerName:true,travelerEmail:true,
        itemType: true,
        itemId: true,
        quantity: true,
        totalPriceInr: true, checkIn: true, checkOut: true, unitPriceInr: true,
        status: true,
        holdUntil: true, cancelReason: true, refunds: { select: { state:true, reference:true } },
        createdAt: true,
      },
    });

    if (bookings.length === 0) {
      return res.json({ bookings: [] });
    }

    const flightIds = new Set();
    const hotelIds = new Set();

    for (const booking of bookings) {
      const ids = booking.itemType === "FLIGHT" ? flightIds : hotelIds;
      ids.add(booking.itemId);
    }

    let names = { flights: {}, hotels: {} };

    try {
      const response = await fetch(`${SEARCH_SERVICE_URL}/internal/item-names`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-service-token": process.env.INVENTORY_SERVICE_TOKEN,
        },
        body: JSON.stringify({
          flightIds: [...flightIds],
          hotelIds: [...hotelIds],
        }),
        signal: AbortSignal.timeout(3000),
      });

      if (!response.ok) {
        throw new Error(`Search service returned HTTP ${response.status}`);
      }

      names = await response.json();
    } catch (err) {
      // The saved booking is still available if its display name cannot load.
      console.warn("Could not load booking item names:", err.message);
    }

    const payments = await prisma.$queryRaw`
      SELECT DISTINCT ON ("bookingId") "bookingId", status::text AS status
      FROM payment.payments WHERE "userId" = ${req.user.id}
      ORDER BY "bookingId", (status::text = 'SUCCEEDED') DESC, "createdAt" DESC
    `.catch(err => {
      console.warn("Payment history unavailable", err.message);
      return null;
    });
    const statuses = new Map(payments?.map(p => [p.bookingId, p.status]));
    return res.json({
      bookings: bookings.map((booking) => ({
        ...booking,
        paymentStatus: statuses.get(booking.id) ?? (payments ? "UNPAID" : "UNKNOWN"),
        flight: names.schedules?.[booking.itemId] ?? null,
        itemName:
          (booking.itemType === "FLIGHT"
            ? names.flights[booking.itemId]
            : names.hotels[booking.itemId]) ?? null,
      })),
    });
  }),
);

app.get(
  "/bookings/:id",
  requireAuth,
  asyncHandler(async (req,res) => {
    const booking = await prisma.booking.findFirst({
      where:{
        id:req.params.id,
        userId:req.user.id,
      },
    });

    if(!booking){
      return res.status(404).json({error : "booking not found"});
    }

    return res.json({booking});
  }),
);

app.patch(
  "/internal/bookings/:id/confirm",
  requirePaymentService,
  asyncHandler(async (req, res) => {
    const id = req.params.id;

    const booking = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM booking.bookings WHERE id=${id} FOR UPDATE`;
      const prior = await tx.booking.findUnique({where:{id}});
      if (prior?.status === "CANCELLED") {
        await queueRefunds(tx,id);
        return prior;
      }
      if (prior?.status === "PENDING" && prior.holdUntil && prior.holdUntil <= new Date()) {
        return release(tx,prior,"EXPIRED");
      }
      const changed = await tx.booking.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "CONFIRMED", holdUntil: null },
      });
      const current = await tx.booking.findUnique({ where: { id } });

      if (changed.count === 1) {
        const hasSchedule = current.itemType === "FLIGHT" &&
          (await tx.$queryRaw`SELECT to_regclass('search.flights') IS NOT NULL AS present`)[0].present;
        const [flight] = hasSchedule ? await tx.$queryRaw`
          SELECT "flightNumber", "departureTime", "arrivalTime", origin, destination
          FROM search.flights WHERE id = ${current.itemId}
        ` : [];
        await tx.outboxEvent.create({
          data: {
            eventType: "BookingConfirmed",
            bookingId: id,
            payload: {
              bookingId: id,
              ...(current.tripId && {tripId:current.tripId,tripLeg:current.tripLeg}),
              userId: current.userId,
              itemType: current.itemType,
              itemId: current.itemId,
              quantity: current.quantity,
              totalPriceInr: current.totalPriceInr,
              ...(flight && { flight: { ...flight, departureTime: flight.departureTime.toISOString(), arrivalTime: flight.arrivalTime.toISOString() } }),
              ...(current.checkIn && { checkIn: current.checkIn.toISOString().slice(0,10), checkOut: current.checkOut.toISOString().slice(0,10) }),
            },
          },
        });
      }

      return current;
    });

    if(!booking){
      return res.status(404).json({error:"booking not found"});
    }

    if(booking.status!=="CONFIRMED"){
      return res.status(409).json({
        error:`booking is ${booking.status}, cannot confirm`,
      });
    }

    return res.json({booking});
  }),
);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "something went wrong" });
});

app.listen(PORT, process.env.INTERNAL_HOST, () => {
  console.log("booking service listening on port " + PORT);
});
