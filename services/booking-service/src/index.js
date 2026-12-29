import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import { prisma } from "./db.js";
import { requireAuth } from "./requireAuth.js";
import {requireServiceToken} from "../../shared/internalAuth.mjs";

dotenv.config();

const requirePaymentService = requireServiceToken("BOOKING_SERVICE_TOKEN");

const app = express();
const PORT = process.env.PORT || 4003;
const SEARCH_SERVICE_URL =
  process.env.SEARCH_SERVICE_URL || "http://localhost:4002";

app.use(express.json());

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
});

app.post(
  "/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = bookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { itemType, itemId, quantity } = parsed.data;
    const path = itemType === "FLIGHT" ? "flights" : "hotels";

    let reserveRes;

    try {
      reserveRes = await fetch(
        `${SEARCH_SERVICE_URL}/internal/${path}/${encodeURIComponent(itemId)}/reserve`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "x-service-token": process.env.INVENTORY_SERVICE_TOKEN },
          body: JSON.stringify({ quantity }),
        },
      );
    } catch {
      return res.status(503).json({
        error: "could not reach search-service to check availability",
      });
    }

    const reservedBody = await reserveRes.json();
    if (!reserveRes.ok) {
      return res.status(reserveRes.status).json(reservedBody);
    }

    const item = reservedBody.flight ?? reservedBody.hotel;
    const unitPrice =
      itemType === "FLIGHT" ? item.priceInr : item.pricePerNightInr;

    const booking = await prisma.booking.create({
      data: {
        userId: req.user.id,
        itemType,
        itemId,
        quantity,
        totalPriceInr: unitPrice * quantity,
      },
    });

    res.status(201).json({ booking });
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
        itemType: true,
        itemId: true,
        quantity: true,
        totalPriceInr: true,
        status: true,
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

    return res.json({
      bookings: bookings.map((booking) => ({
        ...booking,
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
      const changed = await tx.booking.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "CONFIRMED" },
      });
      const current = await tx.booking.findUnique({ where: { id } });

      if (changed.count === 1) {
        await tx.outboxEvent.create({
          data: {
            eventType: "BookingConfirmed",
            bookingId: id,
            payload: {
              bookingId: id,
              userId: current.userId,
              itemType: current.itemType,
              itemId: current.itemId,
              quantity: current.quantity,
              totalPriceInr: current.totalPriceInr,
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

app.listen(PORT, () => {
  console.log("booking service listening on port " + PORT);
});
