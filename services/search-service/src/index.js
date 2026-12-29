import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import prisma from "./db.js";
import {searchTrip} from "./tripSearch.js";
import { matchInventory } from "./inventoryIndex.js";
import {requireServiceToken} from "../../shared/internalAuth.mjs";

dotenv.config();

const requireBookingService = requireServiceToken("INVENTORY_SERVICE_TOKEN");

const app = express();
const PORT = process.env.PORT || 4002;

app.use(express.json());

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "search-service" });
});

const searchQuerySchema = z.object({
  destination: z.string().trim().min(1, "destination is required"),
  maxFlightPrice: z.coerce.number().positive().optional(),
  maxHotelPrice: z.coerce.number().positive().optional(),
});

app.get(
  "/search",
  asyncHandler(async (req, res) => {
    const parsed = searchQuerySchema.safeParse(req.query);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { destination, maxFlightPrice, maxHotelPrice } = parsed.data;
    let match;
    let searchMode = "fuzzy";
    try {
      match = await matchInventory(parsed.data);
    } catch (err) {
      searchMode = "exact";
      console.warn("Using exact destination search:", err.message);
    }
    const city = match?.city ?? destination;

    const [flights, hotels] = await Promise.all([
      prisma.flight.findMany({
        where: {
          destinationCity: { equals: city, mode: "insensitive" },
          ...(match && { id: { in: match.flights } }),
          departureTime: { gt: new Date() },
          ...(maxFlightPrice ? { priceInr: { lte: maxFlightPrice } } : {}),
        },
        orderBy: [{ priceInr: "asc" }, { departureTime: "asc" }, { id: "asc" }],
      }),
      prisma.hotel.findMany({
        where: {
          city: { equals: city, mode: "insensitive" },
          ...(match && { id: { in: match.hotels } }),
          ...(maxHotelPrice ? { pricePerNightInr: { lte: maxHotelPrice } } : {}),
        },
        orderBy: { pricePerNightInr: "asc" },
      }),
    ]);

    res.json({ destination: city, flights, hotels, searchMode });
  }),
);

app.get("/search/trip",asyncHandler(searchTrip));

const reserveSchema = z.object({
  quantity: z.coerce.number().int().positive(),
  expectedVersion: z.coerce.number().int().nonnegative().optional(),
});

async function reserveInventory({ model, id, quantity, availabilityField, where = {} }) {
  const updated = await model.updateMany({
    where: { id, [availabilityField]: { gte: quantity }, ...where },
    data: { [availabilityField]: { decrement: quantity }, version: { increment: 1 } },
  });

  if (updated.count === 0) {
    const current = await model.findUnique({ where: { id } });
    if (!current) return { error: "not_found" };
    return { error: "unavailable", current };
  }

  return { item: await model.findUnique({ where: { id } }) };
}

app.patch(
  "/internal/flights/:id/reserve",
  requireBookingService,
  asyncHandler(async (req, res) => {
    const parsed = reserveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const result = await reserveInventory({
      model: prisma.flight,
      id: req.params.id,
      availabilityField: "seatsAvailable",
      where: { departureTime: { gt: new Date() } },
      ...parsed.data,
    });

    if (result.error === "not_found") return res.status(404).json({ error: "flight not found" });
    if (result.error === "unavailable") {
      if (result.current.departureTime.getTime() <= Date.now()) {
        return res.status(409).json({ error: "flight has departed" });
      }
      return res.status(409).json({ error: "not enough seats available", seatsAvailable: result.current.seatsAvailable });
    }

    res.json({ flight: result.item });
  }),
);

app.patch(
  "/internal/hotels/:id/reserve",
  requireBookingService,
  asyncHandler(async (req, res) => {
    const parsed = reserveSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const result = await reserveInventory({
      model: prisma.hotel,
      id: req.params.id,
      availabilityField: "roomsAvailable",
      ...parsed.data,
    });

    if (result.error === "not_found") return res.status(404).json({ error: "Hotel not found" });
    if (result.error === "unavailable") {
      return res.status(409).json({ error: "Not enough rooms available", roomsAvailable: result.current.roomsAvailable });
    }

    res.json({ hotel: result.item });
  }),
);

const itemLookupSchema = z.object({
  flightIds: z.array(z.string()),
  hotelIds: z.array(z.string()),
});

app.post(
  "/internal/item-names",
  requireBookingService,
  asyncHandler(async (req, res) => {
    const parsed = itemLookupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid item IDs" });
    }

    const { flightIds, hotelIds } = parsed.data;

    const [flights, hotels] = await Promise.all([
      prisma.flight.findMany({
        where: { id: { in: flightIds } },
        select: { id: true, airline: true, flightNumber: true },
      }),
      prisma.hotel.findMany({
        where: { id: { in: hotelIds } },
        select: { id: true, name: true },
      }),
    ]);

    return res.json({
      flights: Object.fromEntries(
        flights.map((f) => [f.id, `${f.airline} · ${f.flightNumber}`]),
      ),
      hotels: Object.fromEntries(hotels.map((h) => [h.id, h.name])),
    });
  }),
);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "something went wrong!" });
});

app.listen(PORT, () => {
  console.log("search-service listening on port " + PORT);
});
