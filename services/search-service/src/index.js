import {monitor} from "../../shared/monitor.mjs";
import express from "express";
import {popular} from "./trends.js";
import { supplier } from "./duffel.js";
import { suggest, resolvePlace, ensureRoute, ensureStays } from "./catalog.js";
import dotenv from "dotenv";
import { z } from "zod";
import prisma from "./db.js";
import {searchTrip} from "./tripSearch.js";
import { availableHotels, todayInIndia, dayMs } from "../../shared/stays.mjs";
import { matchInventory } from "./inventoryIndex.js";
import {requireServiceToken} from "../../shared/internalAuth.mjs";

dotenv.config();

const requireBookingService = requireServiceToken("INVENTORY_SERVICE_TOKEN");

const app = express();
monitor(app,"search-service");
const PORT = process.env.PORT || 4002;

app.use(express.json());

app.get("/search/popular",(_req,res)=>res.json({cities:popular()}));
app.get("/search/destinations", suggest);
app.get("/search/location", asyncHandler(async (req, res) => {
  const input = z.string().trim().min(1).max(120).safeParse(req.query.city);
  if (!input.success) return res.status(400).json({ error: "Choose a city." });
  const place = await resolvePlace(input.data);
  if (!place) return res.status(404).json({ error: "City unavailable." });
  res.json(place);
}));
app.get("/search/supplier", supplier);
app.post("/search/supplier", supplier);

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "search-service" });
});

function adjacentSwap(a,b) {
  if(a.length!==b.length || a.length<3)return false;
  for(let i=0;i<a.length-1;i++){
    if(a[i]!==b[i])return a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2);
  }
  return false;
}

const searchQuerySchema = z.object({
  destination: z.string().trim().max(120).min(1, "destination is required"),
  origin: z.string().min(1).max(120).toUpperCase().optional(), departure: z.iso.date().optional(),
  checkIn: z.iso.date().optional(), checkOut: z.iso.date().optional(),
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
    const { origin, departure, checkIn, checkOut } = parsed.data;
    if ((checkIn || checkOut) && (!checkIn || !checkOut || checkIn < todayInIndia() || checkOut <= checkIn))
      return res.status(400).json({ error: "Choose valid stay dates." });
    if (departure && departure < todayInIndia()) return res.status(400).json({ error: "Choose a future departure." });
    const midnight = departure && Date.parse(departure + "T00:00:00+05:30");
    let match;
    let searchMode = "fuzzy";
    try {
      if(process.env.COMPACT_STACK) {
        const cities=await prisma.$queryRaw`SELECT DISTINCT city FROM search.hotels LIMIT 2000`;
        const city=cities.find(row=>row.city.toLowerCase()===destination.toLowerCase()) ??
          cities.find(row=>adjacentSwap(row.city.toLowerCase(),destination.toLowerCase()));
        if(city) match={city:city.city};
      } else match = await matchInventory(parsed.data);
    } catch (err) {
      searchMode = "exact";
      console.warn("Using exact destination search:", err.message);
    }
    const [source, target] = await Promise.all([resolvePlace(origin), resolvePlace(destination)]);
    const place = !destination.includes(",") && match && (!target || destination.toLowerCase() === "gao")
      ? await resolvePlace(match.city) : target;
    const city = place?.city ?? match?.city ?? destination;
    if (departure && source && place && source.city === place.city) {
      return res.status(400).json({ error: "Choose two different cities." });
    }
    await Promise.all([
      ensureRoute(source, place, departure),
      checkIn && ensureStays(place),
    ]);
    const route = departure && source?.code && place?.code;


    const [flights, hotels] = await Promise.all([
      prisma.flight.findMany({
        where: {
          ...(route ? { destination: place.code } : { destinationCity: { equals: city, mode: "insensitive" } }),
          ...(origin && { origin: source?.code ?? origin }),
          departureTime: departure ? { gt: new Date(), gte: new Date(midnight), lt: new Date(midnight + dayMs) } : { gt: new Date() },
          ...(maxFlightPrice ? { priceInr: { lte: maxFlightPrice } } : {}),
        },
        orderBy: [{ priceInr: "asc" }, { departureTime: "asc" }, { id: "asc" }],
      }),
      prisma.hotel.findMany({
        where: {
          city: { equals: city, mode: "insensitive" },
          ...(maxHotelPrice ? { pricePerNightInr: { lte: maxHotelPrice } } : {}),
        },
        orderBy: { pricePerNightInr: "asc" },
      }),
    ]);

    const stays = checkIn ? (await availableHotels(prisma, hotels, checkIn, checkOut)).filter(h => h.roomsAvailable > 0) : hotels;
    res.json({ destination: city, flights, hotels: stays, searchMode, originCode: source?.code, destinationCode: place?.code });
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
  (_req, res) => res.status(410).json({ error: "Reserve dated hotel stays through POST /bookings." }),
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
        select: { id: true, airline: true, flightNumber: true, origin: true, destination: true, departureTime: true, arrivalTime: true },
      }),
      prisma.hotel.findMany({
        where: { id: { in: hotelIds } },
        select: { id: true, name: true },
      }),
    ]);

    return res.json({
      schedules: Object.fromEntries(flights.map(f => [f.id, f])),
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

app.listen(PORT, process.env.INTERNAL_HOST, () => {
  console.log("search-service listening on port " + PORT);
});
